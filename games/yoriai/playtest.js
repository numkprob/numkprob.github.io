import { phones } from '../issho/together.js'
import { observePlaytestAccount } from '../_shared/playtest-account.js'

const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
const rawKey = new URLSearchParams(location.hash.slice(1)).get('room')
const key = /^[\w-]{24}$/.test(rawKey ?? '') ? rawKey : null
const resumeKey = 'yoriai.playtest.' + key
const card = document.querySelector('#card')
const heading = document.querySelector('#heading')
const detail = document.querySelector('#detail')
const status = document.querySelector('#status')
document.querySelector('#back').hidden = !local
let room, admin, generation = 0, creating = false

function add(parent,tag,text,style) {
  const element = document.createElement(tag)
  if (style) element.className = style
  element.textContent = text
  parent.append(element)
  return element
}
function show(title,sub = '') {
  generation++
  heading.textContent = title
  detail.textContent = sub
  detail.hidden = !sub
  card.replaceChildren()
  status.textContent = ''
}
async function run(action) {
  try {
    await action()
  } catch (error) {
    status.textContent = error.message
  }
}
function button(text,action,style) {
  const element = add(card,'button',text,style)
  element.addEventListener('click',async()=>{
    element.disabled = true
    await run(action)
    if (element.isConnected) element.disabled = false
  })
  return element
}
async function request(action,body,bearer) {
  const headers = {'Content-Type':'application/json'}
  if (bearer) headers.Authorization = 'Bearer ' + bearer
  const response = await fetch('../../__yoriai/' + action,{
    method:'POST',headers,body:JSON.stringify(body),cache:'no-store',
  })
  let data
  try {
    data = await response.json()
  } catch {
    throw Error('検証ルーム対応の作業版サーバーを起動してください。')
  }
  if (!response.ok) {
    const error = Error(data.message)
    if ([403,404].includes(response.status)) error.code = 'permission-denied'
    throw error
  }
  return data
}
const call = (action,extra = {}) => request(action,{key:room.key,token:room.token,...extra})
const active = () => {
  const current = generation
  return () => current === generation
}
function home() {
  if (room && admin) return lobby()
  show('検証ルーム','せーので、どっち？')
  if (!admin) {
    add(card,'p','作業版のマイページで No.99999 にログインしてください。')
    const account = add(card,'a','マイページへ')
    account.href = '../../account.html'
    return
  }
  button('検証ルームを作る',async()=>{
    if (creating) return
    creating = true
    const owner = admin
    try {
      const created = await request('create',{uid:owner.uid},await owner.token())
      if (admin !== owner) {
        await request('close',{key:created.key,token:created.token})
        return
      }
      room = created
      await lobby()
    } finally {
      creating = false
    }
  },'b')
}
function inviteLink() {
  const url = new URL(location.pathname,room.guestOrigin ?? location.origin)
  url.hash = new URLSearchParams({room:room.key})
  if (!room.guestOrigin) add(card,'p','別端末で試すには、作業版サーバーを --yoriai-lan 付きで起動してください。')
  const input = add(card,'input','')
  input.value = url.href
  input.readOnly = true
  input.setAttribute('aria-label','参加リンク')
  button('参加リンクをコピー',async()=>{
    try {
      await navigator.clipboard.writeText(input.value)
      status.textContent = 'コピーしました。'
    } catch {
      input.focus()
      input.select()
      status.textContent = '選択したリンクをコピーしてください。'
    }
  },'secondary')
}
async function lobby() {
  show('検証ルーム','せーので、どっち？')
  const current = active()
  const lineup = add(card,'p','参加端末を確認中…')
  const first = await call('state')
  if (!current()) return
  if (first.host) {
    if (!first.session) {
      inviteLink()
      const label = add(card,'label','開始場面')
      const select = add(label,'select','')
      for (const [value,text] of [['vote','投票直前'],['results','結果発表']]) {
        add(select,'option',text).value = value
      }
      button('選んだ場面から開始',async()=>{
        await call('start',{stage:select.value})
        await openGame(await call('state'))
      },'b')
    } else button('プレイに戻る',()=>openGame(first),'b')
    button('検証ルームを閉じる',async()=>{
      await call('close')
      room = null
      home()
    },'secondary')
  }
  async function watch(state) {
    if (!current()) return
    lineup.textContent = Object.values(state.people).join(' ・ ')
    if (state.session && !state.host) return openGame(state)
    if (!state.session) setTimeout(async()=>{
      if (!current()) return
      await run(async()=>watch(await call('state')))
    },1500)
  }
  await watch(first)
}

const stamp = ms => ({
  seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000)*1000000,
  isEqual: other => other?.toMillis() === ms,
  toDate: () => new Date(ms), toMillis: () => ms,
})

async function openGame(initial) {
  const joined = Object.fromEntries(Object.keys(initial.people).map(uid=>[uid,stamp(0)]))
  const group = {name:'検証ルーム',kind:'friends',people:initial.people,joined}
  let started
  const store = {
    uid:room.uid,
    read:async()=>group,
    async session() {
      const {session:s} = await call('state')
      if (!s) return
      started = s.started
      return {...s,joined,started:stamp(s.started),shown:s.shown ? stamp(s.shown) : null}
    },
    vote:(_,s,choice)=>call('vote',{started:s.started.toMillis(),choice}),
    reveal:(_,s)=>call('reveal',{started:s.started.toMillis()}),
    results:(_,s)=>call('results',{started:s.started.toMillis()}),
    begin:()=>call('next',{started}),
  }
  const ui = {
    store,card,show,add,active,run,
    button:(text,action,style)=>button(text !== 'グループへ戻る' ? text :
      initial.host ? '検証ルームへ戻る' : 'プレイを中断する',action,style),
    name:(uid,people)=>people[uid],
    selectPlayers:()=>()=>Object.keys(group.people),
    room:async()=>{
      if (initial.host) return lobby()
      show('検証ルームから退出しました')
      button('プレイに戻る',async()=>openGame(await call('state')))
    },
  }
  await phones(ui,group)

}

window.addEventListener('hashchange',()=>location.reload())

if (key) {
  show('検証ルームに参加','せーので、どっち？')
  let saved
  try { saved = JSON.parse(sessionStorage.getItem(resumeKey)) } catch {}
  button(saved ? 'この端末で再開' : 'この端末で参加',async()=>{
    if (saved) {
      room = saved
    } else {
      room = await request('join',{key})
      // Save only this tab's temporary seat, never its answer or result.
      try { sessionStorage.setItem(resumeKey,JSON.stringify(room)) } catch {}
    }
    await lobby()
  },'b')
} else if (local) {
  show('検証ルーム','ログインを確認中')
  observePlaytestAccount((uid,token)=>{
    if (!uid && room) {
      void call('close').catch(()=>{})
      room = null
    }
    admin = uid ? {uid,token} : null
    home()
  })
} else show('検証ルーム','作業版の招待リンクから参加してください。')