import {observeAccount} from '../../account.js'
import {groupStore} from './group-store.js'
import {topics,kinds,tally,sameMembers} from './topics.js'
import {predict,phones} from './together.js'
import {mountAlbum} from './album.js'

const date = stamp=>stamp.toDate().toLocaleString('ja-JP')

function add(parent,tag,text,style='') {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = style
  parent.append(node)
  return node
}

function link(parent,text,href) {
  add(parent,'a',text).href = href
}

export async function start(card) {
  document.querySelector('nav a').textContent = '← 通常モード'
  document.querySelector('nav a').href = './'
  let version = 0
  window.addEventListener('pagehide',()=>{ version++; card.replaceChildren() })
  window.addEventListener('pageshow',event=>{ if (event.persisted) location.reload() })
  await observeAccount(async (user,app,active)=>{
    const current = ++version
    const live = ()=>current===version && active()
    card.replaceChildren()
    if (!user) {
      add(card,'h1','いつものメンバーで')
      add(card,'p','共通アカウントでログインすると、グループを作ったり、届いた招待を確認できます。')
      link(card,'登録・ログインへ','../../account.html')
      return
    }
    add(card,'p','グループを確認中…')
    try {
      const store = await groupStore(user,app,live)
      if (live()) await mountGroups(card,store,live)
    } catch {
      if (live()) card.textContent = 'アカウントを確認できません。再読み込みしてください。'
    }
  })
}

export function mountGroups(card,store,live) {
  const {uid} = store
  const nicknames = new Map()
  async function loadNames(ids) {
    nicknames.clear()
    await Promise.all([...new Set(ids)].filter(Boolean).map(async id=>{
      try { nicknames.set(id,await store.nickname(id)) }
      catch { nicknames.delete(id) } // Non-friends cannot read each other's profile.
    }))
  }
  function name(id,people) {
    const nickname = nicknames.get(id)
    const ids = Object.keys(people).sort((a,b)=>people[a]-people[b])
    if (!nickname) return id===uid ? 'あなた' : 'プレイヤー'+(ids.indexOf(id)+1)
    const same = ids.filter(key=>nicknames.get(key)===nickname)
    return same.length>1 ? nickname+'（'+(same.indexOf(id)+1)+'）' : nickname
  }
  const names = people=>Object.keys(people).map(id=>name(id,people)).join(' ・ ')
  let busy = false
  let page = 0
  function show(title,detail='') {
    if (!live()) throw Error('Session changed')
    card.replaceChildren()
    page++
    const heading = add(card,'h1',title)
    heading.tabIndex = -1
    heading.focus()
    if (detail) add(card,'p',detail)
  }
  async function run(action) {
    if (!live() || busy) return
    busy = true
    card.setAttribute('aria-busy','true')
    try {
      await action()
    } catch {
      if (live()) {
        show('更新できませんでした','通信状況や参加状態、招待の重複を確認してください。')
        back()
      }
    } finally {
      if (live()) card.removeAttribute('aria-busy')
      busy = false
    }
  }
  function button(text,action,style='',parent=card) {
    const node = add(parent,'button',text,style)
    node.onclick = ()=>run(action)
    return node
  }
  const back = ()=>button('グループ一覧へ',()=>home(),'secondary')
  async function home(message='') {
    const [groups,inbox] = await Promise.all([store.mine(),store.inbox()])
    await loadNames([uid,...inbox.map(i=>i.sender)])
    show('いつものメンバー',nicknames.get(uid) || '')
    if (message) add(card,'p',message,'result')
    for (const i of inbox) {
      const box = add(card,'div',i.name+' ｜ '+kinds[i.kind],'entry')
      add(box,'p',(nicknames.get(i.sender)||'フレンド')+' からの招待')
      for (const accept of [true,false]) button(accept?'参加する':'辞退する',async()=>{
        await store.respond(i,accept)
        await home(accept?'参加しました':'辞退しました')
      },accept?'b':'secondary',box)
    }
    for (const g of groups) button(g.name+'　'+Object.keys(g.people).length+'人',()=>room(g), 'b')
    if (!groups.length) add(card,'p','グループを作ってフレンドを招待しよう。')
    button('＋ グループを作る',create)
    button('招待と一覧を更新',()=>home(),'secondary')
    link(card,'フレンドを管理','../../friends.html')
  }
  function create() {
    show('グループを作る','招待相手にも見える名前を付けてね。')
    const label = add(card,'label','グループ名')
    const input = add(label,'input','')
    input.maxLength = 24
    input.placeholder = '例　夜ふかし組'
    const select = add(add(card,'label','お題','row'),'select','')
    for (const [key,name] of Object.entries(kinds)) add(select,'option',name).value = key
    button('作成する',async()=>{
      if (!input.value.trim()) { input.focus(); return }
      const ref = await store.create(input.value.trim(),select.value)
      await room(await store.read(ref))
    })
    back()
  }
  async function room(g,message='') {
    await loadNames(Object.keys(g.people))
    const size = Object.keys(g.people).length
    show(g.name,kinds[g.kind]+' ｜ '+size+'人')
    add(card,'p',names(g.people),'result')
    if (message) add(card,'p',message)
    if (size>=2) button('1台を回して遊ぶ',()=>play(g),'a')
    else add(card,'p','もうひとり参加したら遊べます。')
    if (size>=2) {
      const ui = {run,card,store,name,add,show,button,room,album,date,active:()=>{
        const stamp = page
        return ()=>live() && stamp===page
      }}
      button('各自のスマホで遊ぶ（自動保存）',()=>phones(ui,g),'b')
      button('あの人ならどっち？｜回答を当てる',()=>predict(ui,g),'secondary')
    }
    button('お題に答える・記録を見る',()=>history(g))
    button('価値観アルバム',()=>album(g),'secondary')
    if (size<8) button('フレンドを招待',()=>invite(g),'secondary')
    button('メンバーを更新',async()=>room(await store.read(g.ref)),'secondary')
    back()
    button('退出する',async()=>{
      if (!confirm('退出すると再参加しても過去の回答は見られません。保存した回答は残ります。消したい回答は退出前に削除してください。退出しますか？')) return
      await store.leave(g)
      await home('退出しました')
    },'secondary')
  }
  function album(group) {
    return mountAlbum({card,store,name,group,show,add,button,date,detail,history,back:room})
  }
  async function invite(g) {
    const friends = (await store.friends()).filter(f=>!(f.peer in g.people))
    show('フレンドを招待',g.name+' に招待する人を選んでね。')
    for (const [index,{peer,profile}] of friends.entries()) {
      const nickname = profile?.nickname
      const duplicates = friends.filter(f=>f.profile?.nickname===nickname)
      const who = !nickname ? 'フレンド '+(index+1) : duplicates.length===1 ? nickname :
        nickname+'（'+(duplicates.findIndex(f=>f.peer===peer)+1)+'）'
      button(who,async()=>{
        if (!confirm(who+' を「'+g.name+'」に招待しますか？')) return
        await store.invite(g,peer)
        return room(g,'招待しました。相手が参加したらメンバーを更新してね。')
      })
    }
    if (!friends.length) link(card,'フレンドを追加する','../../friends.html')
    button('グループへ戻る',()=>room(g),'secondary')
  }
  function play(g,previous) {
    const deck = topics[g.kind]
    const index = Math.floor(Math.random()*(deck.length-(previous===undefined?0:1)))
    const question = previous!==undefined && index>=previous ? index+1 : index
    const [title,a,b] = deck[question]
    const size = Object.keys(g.people).length
    const counts = {A:0,B:0}
    let turn = 0
    function pass() {
      if (turn===size) {
        show('全員の番が終了！','端末を持ち主に戻して、みんなで結果を見よう。')
        button('結果を見る',result)
        return
      }
      show((turn+1)+' / '+size+'人目の番','匿名で回答')
      button('お題を見る',()=>{
        show(title)
        for (const [choice,label] of [['A',a],['B',b],['','パス']]) {
          button(choice+'　'+label,()=>{
            tally(counts,choice)
            turn++
            pass()
          },choice.toLowerCase()||'secondary')
        }
      })
      button('中断してグループへ戻る',()=>{
        if (!turn || confirm('ここまでの票を破棄します。端末の持ち主に戻しましたか？')) return room(g)
      },'secondary')
    }
    function result() {
      show(title,'匿名の集計 ｜ パスは票に含みません')
      add(card,'p',a+'　'+counts.A+'票','result')
      add(card,'p',b+'　'+counts.B+'票','result')
      add(card,'p','自分の答えは、あとからアルバムに残せます。')
      button('お題だけをグループに残す',async()=>{
        const ref = await store.publish(g,question)
        show('お題を残しました','各自の端末で「'+g.name+'」の「お題に答える・記録を見る」を開いてね。')
        button('自分の回答を保存する',async()=>detail(g,await store.read(ref)))
        next()
      })
      next()
    }
    function next() {
      button('次のお題へ',()=>play(g,question),'secondary')
      button('グループへ戻る',()=>room(g),'secondary')
    }
    pass()
  }
  async function history(group,last) {
    const g = await store.read(group.ref)
    const items = await store.history(g,last)
    show(g.name,'参加してからのお題 ｜ 新しい順')
    for (const r of items) {
      const box = add(card,'div',date(r.created)+' ・ '+name(r.host,r.people),'entry')
      button(topics[g.kind][r.question][0],()=>detail(g,r),'secondary',box)
    }
    if (!items.length) add(card,'p','表示できるお題はありません。')
    if (items.length===10) button('さらに前のお題',()=>history(g,items.at(-1)))
    button('最新のお題に更新',()=>history(g),'secondary')
    button('グループへ戻る',()=>room(g),'secondary')
  }
  async function detail(group,r) {
    const g = await store.read(group.ref)
    const answers = await store.answers(r)
    const [title,a,b] = topics[g.kind][r.question]
    show(title,date(r.created)+' ｜ '+g.name)
    const mine = answers.some(row=>row.id===uid)
    if (!mine && !r.started && sameMembers(g,r)) {
      add(card,'p',name(uid,g.people)+' の回答を残す？ 共有先は '+names(g.people))
      for (const [key,label] of [['A',a],['B',b]]) button(key+'　'+label,async()=>{
        if (!confirm(name(uid,g.people)+' として「'+label+'」を保存し、回答日時と一緒にグループで共有しますか？')) return
        await store.save(r,key)
        await detail(g,r)
      },key.toLowerCase())
      button('保存せずパス',()=>history(g),'secondary')
    } else if (!mine && !r.started) add(card,'p','メンバーが変わったため、このお題の受付は終了しました。')
    const box = add(card,'div','保存された回答','entry')
    if (!answers.length) add(box,'p','まだありません。')
    for (const row of answers) {
      add(box,'p',name(row.id,r.people)+'　'+(row.choice==='A'?a:b),'result')
      add(box,'small',date(row.saved))
      if (row.id===uid) button('自分の回答を削除',async()=>{
        if (!confirm('このお題の自分の回答を削除しますか？')) return
        await store.remove(r)
        await detail(g,r)
      },'secondary',box)
    }
    button('お題一覧へ',()=>history(g),'secondary')
    button('グループへ戻る',()=>room(g),'secondary')
  }
  return run(()=>home())
}
