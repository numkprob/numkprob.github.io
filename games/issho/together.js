import {topics,sameMembers,tally,participants} from './topics.js'

const options = ([,a,b])=>[['A',a],['B',b]]

export async function predict(ui,group,last) {
  const {store,name,card,show,button,room,date,add} = ui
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
    show('あの人ならどっち？',g.name)
    if (candidates.length) {
      const [{r,answer}] = candidates.splice(Math.floor(Math.random()*candidates.length),1)
      const topic = topics[g.kind][r.question]
      const who = name(answer.id,g.people)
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
  const {store,name,card,show,add,button,room,active,run} = ui
  const g = await store.read(group.ref)
  if (Object.keys(g.people).length<2) return room(g)
  const deck = topics[g.kind]
  const back = ()=>button('グループへ戻る',()=>room(g),'secondary')
  const elapsed = stamp=>Date.now()-stamp.toDate().getTime()
  let until = Date.now()+600000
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
        show(g.name,'ひと休み中')
        button('再開する',()=>phones(ui,g),'b')
        back()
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
  async function submit(s,key) {
    const current = active()
    try {
      await store.vote(g,s,key)
      if (current()) await refresh()
    } catch (error) {
      if (!current()) return
      if (error.code==='permission-denied' || error.code==='unauthenticated') throw error
      show('送信状況を確認できません',g.name+' ｜ '+deck[s.question][0])
      add(card,'p','通信が戻ったら、現在のお題と送信状況を確認してください。回答は再送しません。')
      const checking = active()
      const message = add(card,'p','','muted')
      button('送信状況を確認',async()=>{
        try {
          await phones(ui,g)
        } catch (error) {
          if (!checking() || error.code==='permission-denied' || error.code==='unauthenticated') throw error
          message.textContent = 'まだ確認できません。通信状況を確認して、もう一度お試しください。'
        }
      },'b')
      back()
    }
  }
  async function render(s) {
    if (!s && lastView && lastView!=='lobby') {
      return room(await store.read(g.ref),'メンバーが変わったので、この回は終了しました。')
    }
    if (status && failures) status.textContent = ''
    if (s && !sameMembers(g,s)) return room(await store.read(g.ref),'メンバーが変わりました。')
    const expired = s && elapsed(s.started)>=600000
    const ready = s ? Object.keys(s.ready).length : 0
    const view = !s || expired ? 'lobby' : [s.started.seconds,s.started.nanoseconds,ready,!!s.shown].join('/')
    if (view!==lastView) {
      until = Date.now()+600000
      const players = view==='lobby' ? Object.keys(g.people) : participants(s)
      const count = players.length
      const lineup = players.map(id=>name(id,g.people)).join(' ・ ')
      let selection
      const begin = async()=>{
        const selected = selection()
        if (!selected) return
        try {
          await store.begin(g,selected)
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
        show('各自のスマホで遊ぶ',g.name)
        selection = ui.selectPlayers(g)
        button('お題を出す',begin,'b')
      } else if (!s.shown && !players.includes(store.uid)) {
        show('ほかのメンバーがプレイ中',lineup)
      } else {
        const topic = deck[s.question]
        if (s.shown) {
          const rows = await store.results(g,s)
          show('せーの、結果発表！',topic[0])
          add(card,'p','参加者　'+lineup,'muted')
          const totals = {A:0,B:0}
          for (const row of rows) tally(totals,row.choice)
          for (const [key,label] of options(topic)) {
            const voters = rows.filter(r=>r.choice===key).map(r=>name(r.id,g.people))
            const box = add(card,'div',label+'　'+totals[key]+'票','album-story')
            if (voters.length) add(box,'p',voters.join(' ・ '),'choice-'+key.toLowerCase())
          }
          add(card,'p','パス '+(ready-totals.A-totals.B)+'人 ｜ 未回答 '+(count-ready)+'人')
          selection = ui.selectPlayers(g,players,players.includes(store.uid))
          const next = button('次のお題を出す',begin,'b')
          const delay = 10000-elapsed(s.shown)
          if (delay>0) {
            next.disabled = true
            next.textContent = '発表から10秒後に次へ'
            setTimeout(()=>{ next.disabled=false; next.textContent='次のお題を出す' },delay)
          }
          if (s.record && totals.A+totals.B>0) button('価値観アルバムを見る',()=>ui.album(g),'secondary')
          status = add(card,'p','','muted')
          back()
          lastView = view
          schedule(5000)
          return
        }
        show(topic[0],g.name+' ｜ '+name(store.uid,g.people))
        add(card,'p','参加者　'+lineup,'muted')
        add(card,'p',ready+' / '+count+' 人が送信済み','result')
        if (!(store.uid in s.ready)) {
          for (const [key,label] of [...options(topic),['pass','パス']]) {
            button(key==='pass'?label:key+'　'+label,()=>submit(s,key),key==='pass'?'secondary':key.toLowerCase())
          }
        } else if (ready<count) add(card,'p','送信しました。仲間を待っています。')
        else add(card,'p','全員が送信しました。')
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
      status = add(card,'p','','muted')
      back()
    }
    schedule(view==='lobby' || s?.shown ? 5000 : 3000)
  }
  await refresh()
}
