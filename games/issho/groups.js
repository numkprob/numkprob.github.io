import {observeAccount} from '../../account.js'
import {groupStore} from './group-store.js'
import {topics,kinds,tally,sameMembers,participants} from './topics.js'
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
  const lineup = r=>(r.players?'参加者　':'当時のメンバー　')+participants(r).map(id=>name(id,r.people)).join(' ・ ')
  let busy = false
  let page = 0
  function show(title,detail='',refresh,label) {
    if (!live()) throw Error('Session changed')
    card.replaceChildren()
    page++
    const top = refresh ? add(card,'div','','group-heading') : card
    const heading = add(top,'h1',title)
    if (refresh) {
      const icon = button('↻',refresh,'group-refresh',top)
      icon.setAttribute('aria-label',label)
      icon.title = label
    }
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
  function selectPlayers(g,initial=Object.keys(g.people),collapsed=false) {
    const ids = Object.keys(g.people)
    if (ids.length===2) return ()=>ids
    const box = add(card,'details','','player-picker')
    box.open = !collapsed
    const summary = add(box,'summary','')
    const selected = new Set(initial)
    selected.add(uid)
    const update = ()=>{ summary.textContent='今回遊ぶ人　'+selected.size+'人' }
    for (const id of ids) {
      const label = add(box,'label','')
      const input = add(label,'input','')
      input.type = 'checkbox'
      input.checked = selected.has(id)
      input.disabled = id===uid
      input.onchange = ()=>{
        if (input.checked) selected.add(id)
        else selected.delete(id)
        update()
      }
      add(label,'span',name(id,g.people)+(id===uid?'（自分）':''))
    }
    update()
    return ()=>{
      if (selected.size>=2) return ids.filter(id=>selected.has(id))
      box.open = true
      summary.textContent = 'もうひとり選んでね'
    }
  }
  async function home(message='') {
    const [groups,inbox] = await Promise.all([store.mine(),store.inbox()])
    await loadNames([uid,...inbox.map(i=>i.sender)])
    show('いつものメンバー',nicknames.get(uid) || '',()=>home(),'招待と一覧を更新')
    if (message) add(card,'p',message,'result')
    for (const g of groups) button(g.name+'　'+Object.keys(g.people).length+'人',()=>room(g),'b')
    for (const i of inbox) {
      const box = add(card,'div',i.name+' ｜ '+kinds[i.kind],'entry')
      add(box,'p',(nicknames.get(i.sender)||'フレンド')+' からの招待')
      for (const accept of [true,false]) button(accept?'参加する':'辞退する',async()=>{
        await store.respond(i,accept)
        await home(accept?'参加しました':'辞退しました')
      },accept?'b':'secondary',box)
    }
    if (!groups.length) add(card,'p','グループを作ってフレンドを招待しよう。')
    button('＋ グループを作る',create)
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
    show(g.name,kinds[g.kind]+' ｜ '+size+'人',async()=>room(await store.read(g.ref)),'メンバーを更新')
    const members = add(card,'details','','group-members')
    add(members,'summary',names(g.people))
    button('グループを脱退する',async()=>{
      if (!confirm('「'+g.name+'」を脱退しますか？ 再参加しても過去のアルバムは見られません。自分の回答は残ります。')) return
      await store.leave(g)
      await home('グループを脱退しました')
    },'leave-group',members)
    if (message) add(card,'p',message)
    if (size>=2) button('1台を回して遊ぶ',()=>{
      if (size===2) return play(g,Object.keys(g.people))
      show('1台を回して遊ぶ',g.name)
      const selection = selectPlayers(g)
      button('始める',()=>{
        const players = selection()
        if (players) return play(g,players)
      },'a')
      button('グループへ戻る',()=>room(g),'secondary')
    },'a')
    else add(card,'p','もうひとり参加したら遊べます。')
    if (size>=2) {
      const ui = {run,card,store,name,add,show,button,room,album,date,selectPlayers,active:()=>{
        const stamp = page
        return ()=>live() && stamp===page
      }}
      button('各自のスマホで遊ぶ',()=>phones(ui,g),'b')
      button('あの人ならどっち？',()=>predict(ui,g),'predict-game')
    }
    button('価値観アルバム',()=>album(g),'open-album')
    if (size<8) button('フレンドを招待',()=>invite(g),'secondary')
    button('退出する',()=>home())
  }
  function album(group) {
    return mountAlbum({card,store,name,lineup,group,show,add,button,date,detail,back:room})
  }
  async function invite(g) {
    g = await store.read(g.ref)
    if (Object.keys(g.people).length>=8) return room(g)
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
        return room(g,'招待しました。')
      })
    }
    if (!friends.length) link(card,'フレンドを追加する','../../friends.html')
    button('グループへ戻る',()=>room(g),'secondary')
  }
  function play(g,players) {
    const deck = topics[g.kind]
    let question
    const size = players.length
    const counts = {A:0,B:0}
    let turn = 0
    function pass() {
      if (turn===size) {
        show('全員の番が終了！','端末を持ち主に戻して、みんなで結果を見よう。')
        button('結果を見る',result)
        return
      }
      show((turn+1)+' / '+size+'人目の番','匿名で回答')
      button('お題を見る',async()=>{
        question ??= await store.draw(g)
        const [title,a,b] = deck[question]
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
      const [title,a,b] = deck[question]
      show(title,'匿名の集計 ｜ パスは票に含みません')
      add(card,'p',a+'　'+counts.A+'票','result')
      add(card,'p',b+'　'+counts.B+'票','result')
      add(card,'p','自分の答えは、あとからアルバムに残せます。')
      button('お題だけをグループに残す',async()=>{
        const ref = await store.publish(g,question,players)
        show('お題を残しました','各自の端末で「'+g.name+'」の「価値観アルバム」を開いてね。')
        button('自分の回答を保存する',async()=>detail(g,await store.read(ref)))
        next()
      })
      next()
    }
    function next() {
      button('次のお題へ',()=>play(g,players),'secondary')
      button('グループへ戻る',()=>room(g),'secondary')
    }
    pass()
  }
  async function detail(group,r) {
    const g = await store.read(group.ref)
    const answers = await store.answers(r)
    const [title,a,b] = topics[g.kind][r.question]
    show(title,date(r.created)+' ｜ '+g.name)
    add(card,'p',lineup(r),'result')
    const mine = answers.some(row=>row.id===uid)
    if (!mine && !r.started && participants(r).includes(uid) && sameMembers(g,r)) {
      add(card,'p',name(uid,g.people)+' の回答を残す？ 共有先は '+names(g.people))
      for (const [key,label] of [['A',a],['B',b]]) button(key+'　'+label,async()=>{
        if (!confirm(name(uid,g.people)+' として「'+label+'」を保存し、回答日時と一緒にグループで共有しますか？')) return
        await store.save(r,key)
        await detail(g,r)
      },key.toLowerCase())
      button('保存せずパス',()=>album(g),'secondary')
    } else if (!mine && !r.started && !sameMembers(g,r)) add(card,'p','メンバーが変わったため、このお題の受付は終了しました。')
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
    button('価値観アルバムへ',()=>album(g),'secondary')
    button('グループへ戻る',()=>room(g),'secondary')
  }
  return run(()=>home())
}
