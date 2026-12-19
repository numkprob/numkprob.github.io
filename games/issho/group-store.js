import {member} from '../../membership.js'
import {profileStore} from '../../profiles.js'
import {drawQuestion,topics} from './topics.js'

export async function groupStore(user,app,active) {
  const {uid} = user
  const {number} = await member(user,app,active)
  const sdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js')
  const db = sdk.getFirestore(app)
  const groups = sdk.collection(db,'isshoGroups')
  const invites = sdk.collection(db,'isshoInvites')
  const codes = sdk.collection(db,'isshoQr')
  const rounds = g=>sdk.collection(g.ref,'rounds')
  const answers = r=>sdk.collection(r.ref,'answers')
  const now = sdk.serverTimestamp
  const field = key=>new sdk.FieldPath(key,uid)
  const guard = ()=>{ if (!active()) throw Error('Session changed') }
  const row = snap=>({...snap.data(),id:snap.id,ref:snap.ref,snapshot:snap})
  async function list(collection,...filters) {
    guard()
    const result = await sdk.getDocs(sdk.query(collection,...filters))
    guard()
    return result.docs.map(row)
  }
  const slot = g=>sdk.doc(g.ref,'live/current')
  const ballot = (g,u)=>sdk.doc(g.ref,'isshoBallots',u)
  // Draw and reserve in one transaction even when two phones start together.
  function draw(g,players) {
    guard()
    const ref = sdk.doc(g.ref,'deck/current')
    return sdk.runTransaction(db,async tx=>{
      const history = (await tx.get(ref)).data()
      let seen = history?.seen
      if (!seen) {
        // Only on the first draw after upgrade. Older versions had 12 topics.
        const previous = await list(rounds(g),sdk.where('created','>',g.joined[uid]),sdk.orderBy('created','desc'))
        seen = [...new Set(previous.map(r=>r.question))].reverse()
      }
      guard()
      const next = drawQuestion(topics[g.kind].length,seen)
      tx.set(ref,next)
      if (players) {
        const record = sdk.doc(rounds(g))
        const common = {question:next.question,joined:g.joined,players,started:now()}
        tx.set(slot(g),{...common,ready:{},shown:null,record:record.id})
        // Only the reveal transaction adds created, making this visible in history.
        tx.set(record,{...common,host:uid,people:g.people})
      }
      return next.question
    })
  }
  return {
    uid,number,
    async nickname(id) {
      guard()
      const profiles = await profileStore(app)
      const profile = await profiles.read(id)
      guard()
      return profile?.nickname.trim()
    },
    async session(g) {
      guard()
      try {
        const snap = await sdk.getDoc(slot(g))
        guard()
        return snap.data()
      } catch (error) {
        // A roster change seals the previous session. Only current members can restart.
        if (error.code!=='permission-denied') throw error
        const current = await this.read(g.ref)
        if (!current.joined[uid].isEqual(g.joined[uid])) throw error
        return undefined
      }
    },
    begin:(g,players)=>draw(g,players),
    draw:g=>draw(g),
    vote(g,{started,record},choice) {
      guard()
      const batch = sdk.writeBatch(db)
      const expires = sdk.Timestamp.fromMillis(started.toMillis()+3600000)
      batch.set(ballot(g,uid),{started,choice,expires})
      if (record && choice!=='pass') {
        batch.set(sdk.doc(rounds(g),record,'answers',uid),{choice,saved:now()})
      }
      batch.update(slot(g),field('ready'),started)
      return batch.commit()
    },
    reveal(g,session) {
      guard()
      return sdk.runTransaction(db,async tx=>{
        const latest = (await tx.get(slot(g))).data()
        guard()
        if (!latest.started.isEqual(session.started) || latest.shown) return
        tx.update(slot(g),{shown:now()})
        if (latest.record) tx.update(sdk.doc(rounds(g),latest.record),{created:now()})
      })
    },
    async results(g,session) {
      const rows = await Promise.all(Object.keys(session.ready).map(u=>this.read(ballot(g,u))))
      if (rows.some(r=>!r.started.isEqual(session.started))) throw Error('Round changed')
      return rows
    },
    mine:()=>list(groups,sdk.where(field('people'),'==',number)),
    inbox:()=>list(invites,sdk.where('receiver','==',uid)),
    async friends() {
      const pairs = sdk.collection(db,'friendships')
      const profiles = await profileStore(app)
      const pages = await Promise.all(['sender','receiver'].map(key=>list(pairs,sdk.where(key,'==',uid))))
      return Promise.all(pages.flat().filter(f=>f.accepted).map(async f=>{
        const peer = f.sender===uid ? f.receiver : f.sender
        const profile = await profiles.read(peer)
        return {peer,profile}
      }))
    },
    create(name,kind) {
      guard()
      return sdk.addDoc(groups,{name,kind,people:{[uid]:number},joined:{[uid]:now()}})
    },
    async read(ref) {
      guard()
      const snap = await sdk.getDoc(ref)
      guard()
      return row(snap)
    },
    async issueQr(g,alias) {
      guard()
      const ref = sdk.doc(codes)
      const batch = sdk.writeBatch(db)
      batch.set(ref,{group:g.id,name:g.name,sender:uid,since:g.joined[uid],created:now()})
      batch.update(g.ref,'qr',ref.id,field('aliases'),alias)
      await batch.commit()
      return ref.id
    },
    async closeQr(g,code) {
      guard()
      await sdk.runTransaction(db,async tx=>{
        const current = (await tx.get(g.ref)).data()
        guard()
        if (current.qr===code) tx.update(g.ref,{qr:sdk.deleteField()})
      })
      return this.read(g.ref)
    },
    previewQr(code) {
      return this.read(sdk.doc(codes,code))
    },
    async joinQr(invitation,alias) {
      guard()
      const ref = sdk.doc(groups,invitation.group)
      await sdk.updateDoc(ref,field('people'),number,field('joined'),now(),
        field('aliases'),alias,'lastQr',invitation.id,'qr',sdk.deleteField())
      return this.read(ref)
    },
    invite(g,receiver) {
      guard()
      return sdk.setDoc(sdk.doc(invites,g.id+'_'+receiver),{
        group:g.id,name:g.name,kind:g.kind,sender:uid,number,since:g.joined[uid],receiver
      })
    },
    respond(invitation,accept) {
      guard()
      return sdk.runTransaction(db,async tx=>{
        const latest = (await tx.get(invitation.ref)).data()
        if (latest?.sender!==invitation.sender || !latest.since.isEqual(invitation.since)) throw Error('Invitation changed')
        guard()
        if (accept) tx.update(sdk.doc(groups,invitation.group),field('people'),number,field('joined'),now())
        tx.delete(invitation.ref)
      })
    },
    leave(g) {
      guard()
      const alias = g.aliases?.[uid] ? [field('aliases'),sdk.deleteField()] : []
      return sdk.updateDoc(g.ref,field('people'),sdk.deleteField(),field('joined'),sdk.deleteField(),...alias)
    },
    history(g,last) {
      const filters = [sdk.where('created','>',g.joined[uid]),sdk.orderBy('created','desc'),sdk.limit(10)]
      if (last) filters.push(sdk.startAfter(last.snapshot))
      return list(rounds(g),...filters)
    },
    publish(g,question,players) {
      guard()
      return sdk.addDoc(rounds(g),{question,players,host:uid,people:g.people,joined:g.joined,created:now()})
    },
    answers:r=>list(answers(r)),
    save(r,choice) {
      guard()
      return sdk.setDoc(sdk.doc(answers(r),uid),{choice,saved:now()})
    },
    remove(r) {
      guard()
      return sdk.deleteDoc(sdk.doc(answers(r),uid))
    }
  }
}
