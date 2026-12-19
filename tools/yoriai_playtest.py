"""Volatile LAN rooms for the local YORIAI playtest. No Firestore writes."""

import json
from copy import deepcopy
import re
from http import HTTPStatus
from secrets import token_urlsafe
from threading import Lock
from time import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

API = "/__yoriai/"
PAGE = "/games/yoriai/playtest.html"
LAN_FILES = {
    PAGE, "/games/yoriai/style.css", "/games/yoriai/playtest.js",
    "/games/_shared/playtest-account.js", "/account.js",
    "/games/issho/together.js", "/games/issho/topics.js", "/games/issho/extra-topics.js",
}
TTL = 30 * 60


class RoomError(Exception):
    def __init__(self, status, message):
        self.status = status
        self.message = message


def verify_member(uid, token):
    if not isinstance(uid, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", uid):
        return False
    if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_.-]{1,4096}", token):
        return False
    # The existing members rule verifies the Google principal and restricts
    # access to its own UID. Firebase validates the token on this read.
    endpoint = ("https://firestore.googleapis.com/v1/projects/numkprob-portfolio"
                f"/databases/(default)/documents/members/{uid}")
    request = Request(endpoint, headers={"Authorization": "Bearer " + token})
    try:
        with urlopen(request, timeout=8) as response:
            record = json.load(response)
    except HTTPError as exc:
        if exc.code in (401, 403, 404):
            return False
        raise RoomError(HTTPStatus.BAD_GATEWAY, "会員番号を確認できませんでした。") from exc
    except (URLError, TimeoutError, ValueError) as exc:
        raise RoomError(HTTPStatus.BAD_GATEWAY, "会員番号を確認できませんでした。") from exc
    return record.get("fields", {}).get("number", {}).get("integerValue") == "99999"


class Rooms:
    def __init__(self, guest_origin=None, verify=verify_member):
        self.guest_origin = guest_origin
        self.verify = verify
        self.rooms = {}
        self.lock = Lock()

    def dispatch(self, action, data, *, local_host, authorization=""):
        if action == "create":
            if not local_host or not self.verify(data.get("uid"), authorization.removeprefix("Bearer ")):
                raise RoomError(403, "作業PCで No.99999 にログインしてください。")
        with self.lock:
            now = int(time() * 1000)
            self.rooms = {key: room for key, room in self.rooms.items() if room["expires"] > now}
            return deepcopy(self.update(action, data, now))

    def update(self, action, data, now):
        if action == "create":
            if len(self.rooms) >= 16:
                raise RoomError(409, "検証ルームを閉じてから作り直してください。")
            key = token_urlsafe(18)
            token = token_urlsafe(24)
            self.rooms[key] = {
                "expires": now + TTL * 1000, "host": token,
                "players": {token: "p1"}, "session": None, "votes": {},
            }
            return {"key": key, "token": token, "uid": "p1", "guestOrigin": self.guest_origin}

        key, token = data.get("key"), data.get("token")
        room = self.rooms.get(key) if isinstance(key, str) else None
        if not room:
            raise RoomError(404, "検証ルームが見つかりません。終了したか、有効時間が過ぎました。")
        players = room["players"]
        if action == "join":
            if room["session"] or len(players) >= 8:
                raise RoomError(409, "開始済みか満員です。新しい検証ルームに参加してください。")
            token = token_urlsafe(24)
            uid = "p" + str(len(players) + 1)
            players[token] = uid
            return {"key": key, "token": token, "uid": uid}

        uid = players.get(token) if isinstance(token, str) else None
        if not uid:
            raise RoomError(403, "招待リンクから参加してください。")
        host = token == room["host"]
        session = room["session"]

        if action == "state":
            people = {player: "端末 " + player[1:] for player in players.values()}
            return {"people": people, "host": host, "session": session}
        if action == "close" and host:
            del self.rooms[key]
            return {}
        if action == "start" and host and not session:
            if len(players) < 2:
                raise RoomError(409, "別の端末が参加してから開始してください。")
            stage = data.get("stage")
            if stage not in ("vote", "results"):
                raise RoomError(400, "開始場面を選んでください。")
            self.start_round(room, now, stage == "results")
            return {}
        if not session or data.get("started") != session["started"]:
            raise RoomError(409, "お題が変わりました。現在のお題を表示してください。")
        if action == "results" and session["shown"]:
            return [{"id": player, "choice": choice} for player, choice in room["votes"].items()]
        if action == "next" and (session["shown"] or now - session["started"] >= 600000):
            if session["shown"] and now - session["shown"] < 10000:
                raise RoomError(409, "結果発表から10秒後に次へ進めます。")
            self.start_round(room, now, False)
            return {}
        if action == "vote" and not session["shown"]:
            choice = data.get("choice")
            if choice not in ("A", "B", "pass") or uid in room["votes"]:
                raise RoomError(409, "このお題は回答済みか、回答を受け付けられません。")
            room["votes"][uid] = choice
            session["ready"][uid] = session["started"]
            return {}
        if action == "reveal" and not session["shown"]:
            if len(room["votes"]) < len(players) and now - session["started"] < 60000:
                raise RoomError(409, "全員の送信か、開始から1分後に発表できます。")
            session["shown"] = now
            return {}
        raise RoomError(409, "現在の場面ではこの操作はできません。")

    @staticmethod
    def start_round(room, now, results):
        players = list(room["players"].values())
        votes = {uid: "A" if i % 2 == 0 else "B" for i, uid in enumerate(players)} if results else {}
        room["votes"] = votes
        # Use a fixed question so devices always start with the same fixture.
        room["session"] = {"question": 0, "started": now, "shown": now if results else None,
                           "ready": dict.fromkeys(votes, now), "players": players}


def respond(handler, action):
    try:
        size = int(handler.headers.get("Content-Length", "0"))
        origin = handler.headers.get("Origin")
        if origin not in handler.server.playtest_origin or handler.headers.get_content_type() != "application/json":
            raise RoomError(403, "検証ルームの画面から操作してください。")
        if not 0 < size <= 2048:
            raise RoomError(400, "要求を読み取れませんでした。")
        data = json.loads(handler.rfile.read(size))
        if not isinstance(data, dict):
            raise ValueError("object required")
        result = handler.server.playtest_rooms.dispatch(
            action, data, local_host=handler.server.playtest_host,
            authorization=handler.headers.get("Authorization", ""),
        )
        status = 200
    except (ValueError, UnicodeError):
        status, result = 400, {"message": "要求を読み取れませんでした。"}
    except RoomError as exc:
        status, result = exc.status, {"message": exc.message}
    body = json.dumps(result, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Referrer-Policy", "no-referrer")
    handler.end_headers()
    handler.wfile.write(body)