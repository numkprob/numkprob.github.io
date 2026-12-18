import {topics,topicCategories,sameMembers,participants} from './topics.js'

const views = ['アルバム','取扱説明書','前と今']

// Pages arrive in round creation order, newest first. Keep a member's current
// stay separate from their earlier stays, even when both are visible to others.
function memberAnswers(entries,g,member) {
  return entries.flatMap(({round,answers})=>{
    if (!g.joined[member].isEqual(round.joined[member])) return []
    const answer = answers.find(row=>row.id===member)
    return answer ? [{round,answer}] : []
  })
}

export async function mountAlbum({card,store,name,lineup,group,show,add,button,date,detail,back}) {
  const deck = topics[group.kind]
  const categories = topicCategories[group.kind]
  const label = (round,answer)=>deck[round.question][answer.choice==='A'?1:2]
  let g = group, entries = [], cursor, hasOlder = false
  let view = 0, member = store.uid, question

  async function load(older=false) {
    const current = await store.read(group.ref)
    if (!current.joined[store.uid].isEqual(g.joined[store.uid])) older = false
    const rounds = await store.history(current,older ? cursor : undefined)
    const page = await Promise.all(rounds.map(async round=>({round,answers:await store.answers(round)})))
    g = current
    entries = older ? entries.concat(page) : page
    cursor = rounds.at(-1)
    hasOlder = rounds.length===10
    draw()
  }

  function draw(focusView=false) {
    show('価値観アルバム',g.name)
    const bar = add(card,'div','','album-nav')
    for (const [index,title] of views.entries()) {
      const tab = button(title,()=>{ view = index; draw(true) },'secondary',bar)
      tab.setAttribute('aria-pressed',String(index===view))
      if (focusView && index===view) tab.focus()
    }
    const body = add(card,'div','','album-body')
    if (view===0) album(body)
    if (view===1) guide(body)
    if (view===2) compare(body)
    add(card,'p',entries.length+'件のお題を確認済み','muted')
    if (hasOlder) button('さらに前のお題を読み込む',()=>load(true),'secondary')
    button('最新の回答に更新',()=>load(),'secondary')
    button('グループへ戻る',()=>back(g),'secondary')
  }

  function story(parent,index) {
    const box = add(parent,'article','','album-story')
    add(box,'small',categories[index],'album-category')
    add(box,'h3',deck[index][0])
    return box
  }

  function album(parent) {
    const shared = entries.filter(entry=>entry.answers.length)
    const pending = entries.filter(({round,answers})=>!answers.length && !round.started &&
      participants(round).includes(store.uid) && sameMembers(g,round))
    if (pending.length) {
      const list = add(parent,'details','','album-pending')
      add(list,'summary','1台で遊んだお題（'+pending.length+'件）')
      list.open = !shared.length
      for (const {round} of pending) {
        const box = story(list,round.question)
        add(box,'small',date(round.created))
        add(box,'p',lineup(round),'lineup')
        button('このお題に答える',()=>detail(g,round),'secondary',box)
      }
    }
    if (!shared.length && !pending.length) {
      add(parent,'p','読み込んだお題に共有回答はありません。')
      return
    }
    for (const {round,answers} of shared) {
      const box = story(parent,round.question)
      add(box,'small',date(round.created))
      add(box,'p',lineup(round),'lineup')
      const choices = add(box,'ul','','album-choices')
      for (const row of answers) {
        const item = add(choices,'li','','choice-'+row.choice.toLowerCase())
        add(item,'small',name(row.id,round.people))
        add(item,'span',label(round,row))
      }
      button('このお題を開く',()=>detail(g,round),'secondary',box)
    }
  }

  function picker(parent,title,options,selected,choose,render) {
    const field = add(parent,'label',title,'album-picker')
    const select = add(field,'select','')
    for (const [value,name] of options) add(select,'option',name).value = value
    select.value = selected
    const result = add(parent,'div','')
    select.onchange = ()=>{
      choose(select.value)
      result.replaceChildren()
      render(result)
    }
    render(result)
  }

  function guide(parent) {
    if (!(member in g.people)) member = store.uid
    add(parent,'p','お題ごとに、共有された回答のうちお題の日付がいちばん新しいものを表示します。')
    picker(parent,'メンバー',Object.keys(g.people).map(id=>[id,name(id,g.people)]),
      member,value=>{ member = value },guideAnswers)
  }

  function guideAnswers(parent) {
    const latest = new Map()
    for (const entry of memberAnswers(entries,g,member)) {
      if (!latest.has(entry.round.question)) latest.set(entry.round.question,entry)
    }
    if (!latest.size) add(parent,'p','読み込んだお題に、この人の共有回答はありません。')
    for (const category of new Set(categories)) {
      const items = [...latest.values()].filter(({round})=>categories[round.question]===category)
      if (!items.length) continue
      add(parent,'h2',category,'album-subheading')
      for (const {round,answer} of items) {
        const box = add(parent,'article','','album-story')
        add(box,'h3',deck[round.question][0])
        add(box,'p',label(round,answer),'choice-'+answer.choice.toLowerCase())
        add(box,'small',date(round.created)+' のお題')
        add(box,'p',lineup(round),'lineup')
      }
    }
  }

  function compare(parent) {
    add(parent,'p','今のメンバーの、同じお題への直近2回の共有回答を、お題の日付順に並べます。')
    const options = [...new Set(entries.filter(e=>e.answers.length).map(e=>e.round.question))]
      .map(index=>[String(index),deck[index][0]])
    if (!options.length) return add(parent,'p','まだ比較できる回答がありません。')
    if (!options.some(([id])=>id===question)) question = options[0][0]
    picker(parent,'お題',options,question,value=>{ question = value },comparisons)
  }

  function comparisons(parent) {
    let found = false
    for (const id of Object.keys(g.people)) {
      const pairs = memberAnswers(entries,g,id).filter(({round})=>round.question===Number(question))
      if (pairs.length<2) continue
      found = true
      const box = add(parent,'article','','album-story')
      add(box,'h3',name(id,g.people))
      const pair = add(box,'div','','album-pair')
      for (const [entry,title] of [[pairs[1],'前'],[pairs[0],'今']]) {
        const {round,answer} = entry
        const choice = add(pair,'div','','choice-'+answer.choice.toLowerCase())
        add(choice,'small',title+' ｜ '+date(round.created))
        add(choice,'span',label(round,answer))
        add(choice,'small',lineup(round))
      }
    }
    if (!found) add(parent,'p','読み込んだお題には、同じ人の共有回答がまだ2回ありません。')
  }

  await load()
}
