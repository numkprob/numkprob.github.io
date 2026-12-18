import {serial} from '../../membership.js'
import {topics,sameMembers,tally} from './topics.js'

const options = ([,a,b])=>[['A',a],['B',b]]

export async function predict(ui,group,last) {
  const {store,card,show,button,room,date,add} = ui
  const g = await store.read(group.ref)
  const rounds = await store.history(g,sameMembers(g,group)?last:undefined)
  const candidates = []
  for (const r of rounds) {
    if (!g.joined[store.uid].isEqual(r.joined[store.uid])) continue
    for (const answer of await store.answers(r)) {
      if (answer.id!==store.uid && g.joined[answer.id]?.isEqual(r.joined[answer.id])
          && ['A','B'].includes(answer.choice)) candidates.push({r,answer})
    }
  }
  const back = ()=>button('グループへ戻る',()=>room(g),'secondary')
  function draw() {
    show('あの人ならどっち？',g.name+' ｜ 予想は保存されません')
    if (candidates.length) {
      const [{r,answer}] = candidates.splice(Math.floor(Math.random()*candidates.length),1)
      const topic = topics[g.kind][r.question]
      const who = serial(g.people[answer.id])
      add(card,'p',date(r.created)+' のお題で '+who+' が選んだのは？','result')
      add(card,'h2',topic[0])
      for (const [key,label] of options(topic)) button(key+'　'+label,async()=>{
        const answers = await store.answers(r)
        const fresh = await store.read(g.ref)
        const valid = answers.some(a=>a.id===answer.id && a.choice===answer.choice && a.saved.isEqual(answer.saved))
        if (!valid || !sameMembers(g,fresh)) {
          await room(fresh,'回答かメンバーが変わりました。もう一度選んでね。')
          return
        }
        show(key===answer.choice?'正解！':'おしい！',topic[0])
        add(card,'p',who+' は「'+topic[answer.choice==='A'?1:2]+'」','result')
        add(card,'p','あなたの予想は「'+label+'」')
        button('次の予想へ',draw)
        back()
      },key.toLowerCase())
      button('この問題をパス',draw,'secondary')
    } else add(card,'p','この範囲の問題はありません。仲間が記名で残した回答から出題します。')
    if (rounds.length===10) button('さらに前の10件から遊ぶ',()=>predict(ui,g,rounds.at(-1)),'secondary')
    back()
  }
  draw()
}

export async function phones(ui,group) {
  const {store,card,show,add,button,room,active,run} = ui
  const g = await store.read(group.ref)
  const count = Object.keys(g.people).length
  if (count<2) return room(g)
  const deck = topics[g.kind]
  const back = ()=>button('グループへ戻る',()=>room(g),'secondary')
  const elapsed = stamp=>Date.now()-stamp.toDate().getTime()
  const until = Date.now()+600000
  let lastView, status, failures = 0
  async function poll(current) {
    try {
      const session = await store.session(g)
      if (!current()) return
      await run(()=>render(session))
      failures = 0
    } catch (error) {
      if (!current()) return
      if (++failures>3 || error.code==='permission-denied') {
        return run(()=>{ throw error })
      }
      status.textContent = '通信を再確認中…'
      schedule(5000*failures)
    }
  }
  function schedule(ms) {
    const current = active()
    function watch() {
      if (!current()) return
      if (Date.now()>=until) {
        status.textContent = '自動更新を終了しました。グループから入り直せます。'
        return
      }
      if (document.hidden) return setTimeout(watch,5000)
      poll(current)
    }
    setTimeout(watch,ms)
  }
  async function refresh() {
    return render(await store.session(g))
  }
  async function render(s) {
    if (!s && lastView && lastView!=='lobby') {
      return room(await store.read(g.ref),'メンバーが変わったので、この回は終了しました。')
    }
    if (status && failures) status.textContent = '自動更新中'
    if (s && !sameMembers(g,s)) return room(await store.read(g.ref),'メンバーが変わりました。')
    const expired = s && elapsed(s.started)>=600000
    const ready = s ? Object.keys(s.ready).length : 0
    const view = !s || expired ? 'lobby' : [s.started.seconds,s.started.nanoseconds,ready,!!s.shown].join('/')
    if (view!==lastView) {
      const begin = async()=>{
        const offset = 1+Math.floor(Math.random()*(deck.length-1))
        const question = s ? (s.question+offset)%deck.length : Math.floor(Math.random()*deck.length)
        try {
          await store.begin(g,question)
        } catch (error) {
          // Simultaneous starts converge on the winning session.
          if (error.code!=='permission-denied') throw error
          const latest = await store.session(g)
          if (!latest || s?.started.isEqual(latest.started)) throw error
          return render(latest)
        }
        await refresh()
      }
      if (view==='lobby') {
        show('各自のスマホで遊ぶ',g.name+' ｜ '+count+'人')
        add(card,'p','ひとりが開始したら、みんなの画面に同じお題が届きます。')
        add(card,'p','発表後は会員番号ごとの回答とパスを全員が確認できます。アルバムには残りません。','result')
        button('お題を出す',begin,'b')
      } else {
        const topic = deck[s.question]
        if (s.shown) {
          const rows = await store.results(g,s)
          show('せーの、結果発表！',topic[0])
          const totals = {A:0,B:0}
          for (const row of rows) tally(totals,row.choice)
          for (const [key,label] of options(topic)) {
            const voters = rows.filter(r=>r.choice===key).map(r=>serial(g.people[r.id]))
            const box = add(card,'div',label+'　'+totals[key]+'票','album-story')
            if (voters.length) add(box,'p',voters.join(' ・ '),'choice-'+key.toLowerCase())
          }
          add(card,'p','パス '+(ready-totals.A-totals.B)+'人 ｜ 未回答 '+(count-ready)+'人')
          const next = button('次のお題を出す',begin,'b')
          const delay = 10000-elapsed(s.shown)
          if (delay>0) {
            next.disabled = true
            next.textContent = '発表から10秒後に次へ'
            setTimeout(()=>{ next.disabled=false; next.textContent='次のお題を出す' },delay)
          }
          status = add(card,'p','次のお題を1分間、自動で確認します。','muted')
          button('次のお題を確認',()=>phones(ui,g),'secondary')
          back()
          lastView = view
          if (elapsed(s.shown)<60000) schedule(5000)
          else status.textContent = '次のお題はボタンで確認できます。'
          return
        }
        show(topic[0],g.name+' ｜ '+serial(store.number))
        add(card,'p',ready+' / '+count+' 人が送信済み','result')
        if (!(store.uid in s.ready)) {
          add(card,'p','送信後は変更できません。発表後は会員番号付きで共有し、次のお題か開始10分で閲覧終了。票はアルバムに入らず、このグループで次に投票するまでサーバーに残ります。','muted')
          for (const [key,label] of [...options(topic),['pass','パス']]) {
            button(key==='pass'?label:key+'　'+label,async()=>{
              await store.vote(g,s,key)
              await refresh()
            },key==='pass'?'secondary':key.toLowerCase())
          }
        } else add(card,'p','送信しました。仲間を待っています。')
        const reveal = button('結果を発表する',async()=>{
          await store.reveal(g,s)
          await refresh()
        })
        const delay = ready===count ? 0 : 60000-elapsed(s.started)
        if (delay>0) {
          reveal.disabled = true
          reveal.textContent = '全員送信か開始1分後に発表'
          setTimeout(()=>{ reveal.disabled=false; reveal.textContent='結果を発表する' },delay)
        }
      }
      lastView = view
      status = add(card,'p','自動更新中 ・ 10分で終了','muted')
      back()
    }
    if (s?.shown && !expired && elapsed(s.shown)>=60000) {
      status.textContent = '次のお題はボタンで確認できます。'
      return
    }
    schedule(view==='lobby' || s?.shown ? 5000 : 3000)
  }
  await refresh()
}
