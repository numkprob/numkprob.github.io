import {observeAccount} from '../../account.js'
import {member,serial} from '../../membership.js'
const sdk=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore-lite.js')
export function watch(update){
 return observeAccount(async(user,app,active)=>{
   update(user?undefined:null)
   if(!user)return
   try{
     const {number}=await member(user,app,active)
     if(!active())return
     const db=sdk.getFirestore(app), board=sdk.collection(db,'beamBests')
     const ref=sdk.doc(board,String(number))
     const check=()=>{if(!active())throw Error('session changed')}
     update({
       number,serial,active,
       submit:dm=>sdk.runTransaction(db,async tx=>{
         check()
         const best=(await tx.get(ref)).data()?.dm||0
         check()
         if(dm>best)tx.set(ref,{number,dm})
         return Math.max(dm,best)
       }),
       async list(cursor){
         check()
         const terms=[sdk.orderBy('dm','desc'),sdk.limit(50)]
         if(cursor)terms.push(sdk.startAfter(cursor))
         const {docs}=await sdk.getDocs(sdk.query(board,...terms))
         check()
         const rows=await Promise.all(docs.map(async doc=>{
           const row=doc.data()
           try{
             const face=await sdk.getDoc(sdk.doc(db,'beamFaces',String(row.number)))
             return {...row,face:face.data()}
           }catch{return row}
         }))
         check()
         return {rows,cursor:docs.length===50?docs.at(-1):null}
       }
     })
   }catch{if(active())update(false)}
 })
}
