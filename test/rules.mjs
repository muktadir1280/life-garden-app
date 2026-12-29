/* Isolated emulator only. NEVER connects to the production Firebase project. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync,existsSync,openSync,closeSync } from "node:fs";
import { spawn } from "node:child_process";
import { initializeTestEnvironment,assertSucceeds,assertFails } from "@firebase/rules-unit-testing";
import * as fb from "firebase/firestore";
import { OWNER_UID,OWNER_EMAIL,makeNote,cloudRecord,seedCategories,uuid } from "../js/notes/model.js";
import { makeFirestoreTransport } from "../js/sync/notes-sync.js";
const projectId="demo-life-garden-notes";
let child = null,logFd = null;
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  const jar=process.env.FIRESTORE_EMULATOR_JAR || `${process.env.HOME}/.cache/firebase/emulators/cloud-firestore-emulator-v1.19.8.jar`;
  if (!existsSync(jar)) throw new Error("Firestore emulator JAR missing. Follow docs/NOTES-TESTING-bn.md. No production access was attempted.");
  process.env.FIRESTORE_EMULATOR_HOST="127.0.0.1:8085";
  logFd=openSync("/tmp/life-garden-rules-emulator.log","w");
  child=spawn("java",["-jar",jar,"--host","127.0.0.1","--port","8085","--project_id",projectId,"--rules",new URL("../firestore.rules",import.meta.url).pathname],{stdio:["ignore",logFd,logFd]});
  let ready=false;
  for(let attempt=0;attempt<160;attempt++){try{await fetch("http://127.0.0.1:8085/");ready=true;break;}catch{if(child.exitCode!==null)break;await new Promise((resolve)=>setTimeout(resolve,125));}}
  if(!ready){child.kill();throw new Error("Emulator did not start. Inspect /tmp/life-garden-rules-emulator.log");}
}
const [host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(":");
const env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(port),rules:readFileSync(new URL("../firestore.rules",import.meta.url),"utf8")}});
const claims={email:OWNER_EMAIL,email_verified:true};
const ownerUser={uid:OWNER_UID,email:OWNER_EMAIL,emailVerified:true};
const owner=env.authenticatedContext(OWNER_UID,claims).firestore();
const guest=env.unauthenticatedContext().firestore();
const other=env.authenticatedContext("another-uid",{email:"other@example.test",email_verified:true}).firestore();
const sameEmailOtherUID=env.authenticatedContext("forged-different-uid",claims).firestore();
const unverified=env.authenticatedContext(OWNER_UID,{email:OWNER_EMAIL,email_verified:false}).firestore();
const wrongEmail=env.authenticatedContext(OWNER_UID,{email:"wrong@example.test",email_verified:true}).firestore();
const ref=(db,kind,id="n1",uid=OWNER_UID)=>fb.doc(db,"users",uid,kind,id);
const note=(id="n1",changes={})=>cloudRecord(makeNote("test-device",{id,title:"A note",...changes}));
const category=()=>cloudRecord(seedCategories("test-device")[1],"notesMeta");
const transport=(db=owner)=>makeFirestoreTransport({fb,db,auth:{currentUser:ownerUser},user:ownerUser});
test.beforeEach(async()=>{await env.clearFirestore();});
test.after(async()=>{await env.cleanup();if(child){child.kill("SIGTERM");await new Promise((r)=>{child.once("exit",r);setTimeout(()=>{child.kill("SIGKILL");r();},3000).unref();});}if(logFd!==null)closeSync(logFd);});

test("actual verified owner can create/read/update/list Notes",async()=>{
  await assertSucceeds(fb.setDoc(ref(owner,"notes"),note()));
  await assertSucceeds(fb.getDoc(ref(owner,"notes")));
  await assertSucceeds(fb.updateDoc(ref(owner,"notes"),{title:"Updated",favorite:true,rev:uuid()}));
  assert.equal((await assertSucceeds(fb.getDocs(fb.collection(owner,"users",OWNER_UID,"notes")))).size,1);
});
test("actual owner can create/read/update/list category metadata",async()=>{
  await assertSucceeds(fb.setDoc(ref(owner,"notesMeta","personal"),category()));
  await assertSucceeds(fb.updateDoc(ref(owner,"notesMeta","personal"),{name:"Renamed",rev:uuid()}));
  await assertSucceeds(fb.getDoc(ref(owner,"notesMeta","personal")));
  assert.equal((await assertSucceeds(fb.getDocs(fb.collection(owner,"users",OWNER_UID,"notesMeta")))).size,1);
});
test("unauthenticated read/write/list denied for Notes and metadata",async()=>{
  for(const kind of ["notes","notesMeta"]){await assertFails(fb.getDoc(ref(guest,kind)));await assertFails(fb.getDocs(fb.collection(guest,"users",OWNER_UID,kind)));await assertFails(fb.setDoc(ref(guest,kind),kind==="notes"?note():category()));}
});
test("another authenticated user cannot access owner Notes or metadata",async()=>{
  for(const kind of ["notes","notesMeta"]){await assertFails(fb.getDoc(ref(other,kind)));await assertFails(fb.setDoc(ref(other,kind),kind==="notes"?note():category()));}
});
test("matching verified email with wrong UID cannot bypass strict rules through legacy wildcard",async()=>{
  for(const kind of ["notes","notesMeta"]){await assertFails(fb.getDoc(ref(sameEmailOtherUID,kind)));await assertFails(fb.setDoc(ref(sameEmailOtherUID,kind),kind==="notes"?note():category()));await assertFails(fb.getDocs(fb.collection(sameEmailOtherUID,"users",OWNER_UID,kind)));}
});
test("non-owner cannot store Notes under their own UID either",async()=>{
  await assertFails(fb.setDoc(ref(other,"notes","n1","another-uid"),note()));
  await assertFails(fb.setDoc(ref(sameEmailOtherUID,"notes","n1","forged-different-uid"),note()));
  await assertFails(fb.setDoc(ref(sameEmailOtherUID,"notesMeta","personal","forged-different-uid"),category()));
});
test("actual owner cannot read/write Notes or metadata under a different UID",async()=>{
  for(const kind of ["notes","notesMeta"]){await assertFails(fb.getDoc(ref(owner,kind,"n1","another-uid")));await assertFails(fb.setDoc(ref(owner,kind,"n1","another-uid"),kind==="notes"?note():category()));await assertFails(fb.getDocs(fb.collection(owner,"users","another-uid",kind)));}
});
test("unverified owner and wrong-email owner are denied",async()=>{
  for(const db of [unverified,wrongEmail])for(const kind of ["notes","notesMeta"]){await assertFails(fb.getDoc(ref(db,kind)));await assertFails(fb.setDoc(ref(db,kind),kind==="notes"?note():category()));}
});
test("Notes schema rejects arbitrary extra fields, invalid types and oversized title",async()=>{
  await assertFails(fb.setDoc(ref(owner,"notes"),{...note(),injected:"unexpected"}));
  await assertFails(fb.setDoc(ref(owner,"notes"),{...note(),content:{bad:true}}));
  await assertFails(fb.setDoc(ref(owner,"notes"),{...note(),title:"x".repeat(201)}));
  await assertFails(fb.setDoc(ref(owner,"notes"),{...note(),id:"different"}));
});
test("category metadata schema rejects invalid shape",async()=>{
  await assertFails(fb.setDoc(ref(owner,"notesMeta","personal"),{...category(),name:""}));
  await assertFails(fb.setDoc(ref(owner,"notesMeta","personal"),{...category(),unexpected:"x"}));
});
test("owner hard-delete is denied; tombstones are writable but never resurrectable",async()=>{
  await fb.setDoc(ref(owner,"notes"),note());
  await assertFails(fb.deleteDoc(ref(owner,"notes")));
  await assertSucceeds(fb.updateDoc(ref(owner,"notes"),{deletedAt:Date.now(),rev:uuid()}));
  await assertFails(fb.updateDoc(ref(owner,"notes"),{deletedAt:null,rev:uuid()}));
  assert.notEqual((await fb.getDoc(ref(owner,"notes"))).data().deletedAt,null);
});
test("category tombstones cannot be hard-deleted or resurrected",async()=>{
  await fb.setDoc(ref(owner,"notesMeta","personal"),category());
  await assertFails(fb.deleteDoc(ref(owner,"notesMeta","personal")));
  await assertSucceeds(fb.updateDoc(ref(owner,"notesMeta","personal"),{deletedAt:Date.now(),rev:uuid()}));
  await assertFails(fb.updateDoc(ref(owner,"notesMeta","personal"),{deletedAt:null,rev:uuid()}));
});
test("nested Notes paths cannot inherit the broad legacy allow",async()=>{
  for(const db of [owner,sameEmailOtherUID])for(const kind of ["notes","notesMeta"]){const nested=fb.doc(db,"users",OWNER_UID,kind,"n1","nested","document");await assertFails(fb.setDoc(nested,{anything:true}));await assertFails(fb.getDoc(nested));}
});
test("existing Garden and Finance access stays equivalent, including its original cross-UID limitation",async()=>{
  for(const name of ["main","finance","finance-backup"]){await assertSucceeds(fb.setDoc(ref(owner,"state",name),{data:"unchanged"}));await assertSucceeds(fb.getDoc(ref(owner,"state",name)));}
  await assertSucceeds(fb.setDoc(ref(sameEmailOtherUID,"state","main","legacy-other-uid"),{data:"legacy permission retained"}));
  await assertSucceeds(fb.setDoc(fb.doc(sameEmailOtherUID,"users","legacy-other-uid","state","main","nested","doc"),{nested:true}));
  await assertFails(fb.getDoc(ref(other,"state","main")));
  await assertFails(fb.getDoc(ref(unverified,"state","main")));
});
test("mixed authorized Garden write + forbidden Notes write fails atomically",async()=>{
  const batch=fb.writeBatch(sameEmailOtherUID);batch.set(ref(sameEmailOtherUID,"state","main"),{data:"must not commit"});batch.set(ref(sameEmailOtherUID,"notes"),note());await assertFails(batch.commit());assert.equal((await fb.getDoc(ref(owner,"state","main"))).exists(),false);
});
test("real competing transactions preserve both device versions and leave unrelated Note unchanged",async()=>{
  const base=note();await fb.setDoc(ref(owner,"notes"),base);const unrelated=note("unrelated",{title:"Untouched"});await fb.setDoc(ref(owner,"notes","unrelated"),unrelated);
  const a={...base,title:"Device A",content:"<p>Alpha</p>",rev:uuid(),baseRev:base.rev,deviceId:"device-A",dirty:true};
  const b={...base,title:"Device B",content:"<p>Beta</p>",rev:uuid(),baseRev:base.rev,deviceId:"device-B",dirty:true};
  await Promise.all([transport().commitNote(a),transport().commitNote(b)]);
  const docs=(await fb.getDocs(fb.collection(owner,"users",OWNER_UID,"notes"))).docs.map((d)=>d.data());
  assert.equal(docs.length,3);assert.ok(docs.some((n)=>n.content==="<p>Alpha</p>"));assert.ok(docs.some((n)=>n.content==="<p>Beta</p>"));assert.equal((await fb.getDoc(ref(owner,"notes","unrelated"))).data().rev,unrelated.rev);
});
test("real delete-vs-edit transaction retains a tombstone and a conflict copy",async()=>{
  const base=note();await fb.setDoc(ref(owner,"notes"),{...base,title:"Remote edited",content:"<p>Keep this version</p>",rev:uuid(),deviceId:"B"});
  await transport().commitNote({...base,deletedAt:Date.now(),title:"Deleted note",content:"<p><br></p>",rev:uuid(),baseRev:base.rev,dirty:true});
  const docs=(await fb.getDocs(fb.collection(owner,"users",OWNER_UID,"notes"))).docs.map((d)=>d.data());assert.equal(docs.length,2);assert.notEqual(docs.find((n)=>n.id===base.id).deletedAt,null);assert.ok(docs.some((n)=>n.deletedAt===null&&n.content==="<p>Keep this version</p>"));
});
test("stale offline update cannot resurrect cloud tombstone; retries do not multiply conflict copies",async()=>{
  const base=note();await fb.setDoc(ref(owner,"notes"),{...base,deletedAt:Date.now(),rev:uuid()});
  const stale={...base,title:"Offline preserved",content:"<p>Offline draft</p>",rev:uuid(),baseRev:base.rev,dirty:true};
  const first=await transport().commitNote(stale),second=await transport().commitNote(stale);
  assert.equal(first.copy.id,second.copy.id);assert.equal((await fb.getDocs(fb.collection(owner,"users",OWNER_UID,"notes"))).size,2);assert.notEqual((await fb.getDoc(ref(owner,"notes"))).data().deletedAt,null);
});
test("category transaction safely merges independent documents without replacing other categories",async()=>{
  const a={...seedCategories("A")[1],name:"Personal renamed",rev:uuid()};const b={...seedCategories("B")[2],name:"Journal renamed",rev:uuid()};await Promise.all([transport().commitCategory(a),transport().commitCategory(b)]);assert.equal((await fb.getDocs(fb.collection(owner,"users",OWNER_UID,"notesMeta"))).size,2);
});

test("collection-group queries cannot cross owner UID boundary",async()=>{await assertFails(fb.getDocs(fb.collectionGroup(owner,"notes")));await assertFails(fb.getDocs(fb.collectionGroup(owner,"notesMeta")));});
test("server schema rejects invalid calendar timestamps and unsafe category IDs",async()=>{await assertFails(fb.setDoc(ref(owner,"notes"),note("n1",{updatedAt:1.5})));await assertFails(fb.setDoc(ref(owner,"notes"),note("n1",{categoryId:"bad/category"})));await assertFails(fb.setDoc(ref(owner,"notes"),note("n1",{deviceId:""})));});
