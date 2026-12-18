import {member} from '../../membership.js'
import {profileStore} from '../../profiles.js'

export async function groupStore(user,app,active) {
  const {uid} = user
  const {number} = await member(user,app,active)
  const sdk = await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js')
  const db = sdk.getFirestore(app)
  const groups = sdk.collection(db,'isshoGroups')
  const invites = sdk.collection(db,'isshoInvites')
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
  return {
    uid,number,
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
      return sdk.updateDoc(g.ref,field('people'),sdk.deleteField(),field('joined'),sdk.deleteField())
    },
    history(g,last) {
      const filters = [sdk.where('created','>',g.joined[uid]),sdk.orderBy('created','desc'),sdk.limit(10)]
      if (last) filters.push(sdk.startAfter(last.snapshot))
      return list(rounds(g),...filters)
    },
    publish(g,question) {
      guard()
      return sdk.addDoc(rounds(g),{question,host:uid,people:g.people,joined:g.joined,created:now()})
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
