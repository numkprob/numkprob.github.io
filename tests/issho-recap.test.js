import test from 'node:test'
import assert from 'node:assert/strict'
import {recapMarkup} from '../games/issho/recap.js'

const topics = [['朝は？','パン','ごはん'],['休日は？','海','山'],['行くなら？','北','南']]
test('both groups keep original question numbers, without vote counts or identities', () => {
  const rows = [false,true,false].map((unanimous, question) => ({question, unanimous, name:'PRIVATE', votes:[2,2]}))
  const html = recapMarkup(rows, topics)
  assert.match(html,/全員一致　1問.*第2問.*休日は？.*海　／　山.*意見が割れたお題　2問.*第1問.*朝は？.*第3問.*行くなら？/)
  assert.doesNotMatch(html,/PRIVATE|票|2,2|人目/)
  assert.equal((html.match(/<li>/g)||[]).length,3)
})
test('no expandable empty group and no previous game data on replay', () => {
  for (const unanimous of [true,false]) {
    const html=recapMarkup(topics.map((_,question)=>({question,unanimous})),topics)
    assert.equal(html.match(/<summary>/g).length,1)
    assert.match(html,unanimous?/意見が割れたお題　0問/:/全員一致　0問/)
    assert.match(html,/3問/)
  }
  assert.doesNotMatch(recapMarkup([], topics),/休日|朝は|行くなら/)
})
test('long games start compact and render topic text literally', () => {
  const html=recapMarkup(Array.from({length:10},()=>({question:0,unanimous:true})),[['<文字>','A&B','2>1']])
  assert.doesNotMatch(html,/<details open|<文字>/)
  assert.match(html,/第10問.*&lt;文字&gt;.*A&amp;B.*2&gt;1/)
})
