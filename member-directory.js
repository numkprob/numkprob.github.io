import {serial} from './membership.js';
import {showAvatar} from './profiles.js';

export function mountMemberDirectory(section,user,active) {
  const details = section.querySelector('details');
  const list = details.querySelector('ul');
  const status = details.querySelector('[role=status]');
  const more = details.querySelector('button');
  details.open = false;
  details.hidden = !user;
  list.replaceChildren();
  status.textContent = '';
  more.hidden = true;
  more.disabled = false;
  more.onclick = details.ontoggle = null;
  if (!user) return;

  let after = 0, busy = false, loaded = false;
  async function load() {
    if (!active() || busy) return;
    busy = more.disabled = true;
    status.textContent = '会員一覧を読み込み中…';
    try {
      const token = await user.getIdToken();
      if (!active()) return;
      const response = await fetch('./__member-directory/',{
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({uid:user.uid,after}),
      });
      let result;
      try { result = await response.json(); } catch {
        throw Error('一覧に対応した作業版サーバーを起動してください。');
      }
      if (!response.ok) throw Error(result.message);
      if (!active()) return;
      for (const member of result.members) {
        const item = document.createElement('li');
        const image = document.createElement('img');
        image.alt = '';
        image.width = image.height = 32;
        showAvatar(image,member.avatar);
        const number = document.createElement('strong');
        number.textContent = serial(member.number);
        item.append(image,number);
        if (member.nickname) {
          const name = document.createElement('span');
          name.textContent = member.nickname;
          item.append(name);
        }
        list.append(item);
      }
      loaded = true;
      after = result.next;
      more.hidden = after === null;
      more.textContent = 'さらに表示';
      status.textContent = list.children.length ? '' : '会員が見つかりませんでした。';
    } catch (error) {
      if (!active()) return;
      status.textContent = error.message;
      more.hidden = false;
      more.textContent = '再試行';
    } finally {
      busy = false;
      if (active()) more.disabled = false;
    }
  }
  more.onclick = load;
  details.ontoggle = () => { if (details.open && !loaded) void load(); };
}