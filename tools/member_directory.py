"""Read-only member directory for the loopback development server."""

import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from yoriai_playtest import RoomError, verify_member

PATH = "/__member-directory/"
DATABASE = "projects/numkprob-portfolio/databases/(default)/documents"
BASE = "https://firestore.googleapis.com/v1/" + DATABASE
PAGE_SIZE = 30


def firestore(action, payload, token):
    request = Request(
        BASE + ":" + action,
        data=json.dumps(payload).encode(),
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
    )
    with urlopen(request, timeout=10) as response:
        return json.load(response)


def load_page(after, token, read=firestore):
    query = {
        "from": [{"collectionId": "members"}],
        "select": {"fields": [{"fieldPath": "number"}]},
        "where": {"fieldFilter": {"field": {"fieldPath": "number"},
                                 "op": "GREATER_THAN", "value": {"integerValue": str(after)}}},
        "orderBy": [{"field": {"fieldPath": "number"}, "direction": "ASCENDING"}],
        "limit": PAGE_SIZE + 1,
    }
    documents = [row["document"] for row in read("runQuery", {"structuredQuery": query}, token)
                 if "document" in row]
    members = [(int(doc["fields"]["number"]["integerValue"]), doc["name"].rsplit("/", 1)[-1])
               for doc in documents[:PAGE_SIZE]]
    if not members:
        return {"members": [], "next": None}

    payload = {
        "documents": [DATABASE + "/profiles/" + uid for _, uid in members],
        "mask": {"fieldPaths": ["nickname", "avatar"]},
    }
    profiles = {row["found"]["name"].rsplit("/", 1)[-1]: row["found"].get("fields", {})
                for row in read("batchGet", payload, token) if "found" in row}
    directory = []
    for number, uid in members:
        fields = profiles.get(uid, {})
        directory.append({
            "number": number,
            "nickname": fields.get("nickname", {}).get("stringValue", ""),
            "avatar": fields.get("avatar", {}).get("stringValue", ""),
        })
    return {"members": directory, "next": members[-1][0] if len(documents) > PAGE_SIZE else None}


def respond(handler, authorize=verify_member, read=load_page):
    try:
        if (not handler.server.playtest_host
                or handler.headers.get("Origin") not in handler.server.playtest_origin
                or handler.headers.get_content_type() != "application/json"):
            raise RoomError(403, "作業PCのマイページから開いてください。")
        size = int(handler.headers.get("Content-Length", "0"))
        if not 0 < size <= 1024:
            raise ValueError()
        data = json.loads(handler.rfile.read(size))
        if not isinstance(data, dict):
            raise ValueError()
        after = data.get("after", 0)
        if type(after) is not int or not 0 <= after <= 99999:
            raise ValueError()
        authorization = handler.headers.get("Authorization", "")
        if not authorization.startswith("Bearer ") or not authorize(data.get("uid"), authorization[7:]):
            raise RoomError(403, "No.99999 でログインしてください。")
        token = os.environ.get("PORTFOLIO_MEMBER_DIRECTORY_TOKEN", "").strip()
        if not token:
            raise RoomError(503, "作業版サーバーに一覧用の読み取り認証が設定されていません。")
        payload = read(after, token)
        status = 200
    except RoomError as exc:
        status, payload = exc.status, {"message": exc.message}
    except (ValueError, UnicodeError):
        status, payload = 400, {"message": "要求を読み取れませんでした。"}
    except (HTTPError, URLError, TimeoutError, KeyError, TypeError):
        status, payload = 502, {"message": "会員一覧を取得できません。作業版サーバーの認証と接続を確認してください。"}

    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)