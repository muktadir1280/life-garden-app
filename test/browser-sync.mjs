/* Browser SDK 13.2.0 + local Firestore emulator. No production credentials/writes. */
import test from "node:test";
import assert from "node:assert/strict";
import { chromium,expect } from "@playwright/test";
import { readFileSync,existsSync,openSync,closeSync } from "node:fs";
import { spawn } from "node:child_process";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection,getDocs,doc,getDoc } from "firebase/firestore";
import { OWNER_UID,OWNER_EMAIL } from "../js/notes/model.js";
const base=process.env.BASE_URL||"http://127.0.0.1:3000",projectId="demo-life-garden-browser";
let child,fd,browser,env;
const contexts=[];
async function setup(){
  if(!process.env.FIRESTORE_EMULATOR_HOST){const jar=process.env.FIRESTORE_EMULATOR_JAR||`${process.env.HOME}/.cache/firebase/emulators/cloud-firestore-emulator-v1.19.8.jar`;if(!existsSync(jar))throw new Error("Emulator JAR missing; production access was not attempted.");fd=openSync("/tmp/life-garden-browser-emulator.log","w");child=spawn("java",["-jar",jar,"--host","127.0.0.1","--port","8086","--project_id",projectId],{stdio:["ignore",fd,fd]});process.env.FIRESTORE_EMULATOR_HOST="127.0.0.1:8086";let ready=false;for(let i=0;i<160;i++){try{await fetch("http://127.0.0.1:8086/");ready=true;break;}catch{await new Promise(r=>setTimeout(r,125));}}if(!ready)throw new Error("Browser emulator failed to start.");}
  const[host,port]=process.env.FIRESTORE_EMULATOR_HOST.split(":");env=await initializeTestEnvironment({projectId,firestore:{host,port:Number(port),rules:readFileSync(new URL("../firestore.rules",import.meta.url),"utf8")}});
  await env.clearFirestore();browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
}
test.before(setup);
test.after(async()=>{for(const c of contexts)await c.close();await browser?.close();await env?.cleanup();if(child){child.kill("SIGTERM");await new Promise(r=>{child.once("exit",r);setTimeout(()=>{child.kill("SIGKILL");r();},2500).unref();});}if(fd!==undefined)closeSync(fd);});
async function device(){
  const context=await browser.newContext({viewport:{width:390,height:844},ignoreHTTPSErrors:true});contexts.push(context);const page=await context.newPage();
  const productionRequests=[];page.on("request",request=>{if(/firestore\.googleapis\.com|identitytoolkit\.googleapis\.com/.test(request.url()))productionRequests.push(request.url());});
  await page.goto(`${base}/index.html#/notes`);await page.locator(".n-notes-board").waitFor();
  await page.evaluate(async({projectId,uid,email,emulator})=>{
    const config=await import("/js/sync/firebase-config.js");
    const [a,f]=await Promise.all([import(config.FIREBASE_SDK+"firebase-app.js"),import(config.FIREBASE_SDK+"firebase-firestore.js")]);
    const app=a.initializeApp({projectId,apiKey:"demo-emulator-only",appId:"demo-emulator-only"},"notes-emulator-test");
    if(!app.options.projectId.startsWith("demo-"))throw new Error("Refusing non-demo browser sync target");
    const db=f.getFirestore(app);const[host,port]=emulator.split(":");f.connectFirestoreEmulator(db,host,Number(port),{mockUserToken:{sub:uid,email,email_verified:true}});
    const user={uid,email,emailVerified:true};const {publishNotesAuth}=await import("/js/sync/auth-bridge.js");
    window.__notesTest={fb:f,db,user,publishNotesAuth};publishNotesAuth({fb:f,db,auth:{currentUser:user},user});
  },{projectId,uid:OWNER_UID,email:OWNER_EMAIL,emulator:process.env.FIRESTORE_EMULATOR_HOST});
  await expect(page.locator(".n-sync-status")).toHaveText("Synced",{timeout:30000});return{context,page,productionRequests};
}
const readLocal=page=>page.evaluate(()=>JSON.parse(localStorage.getItem("plg-notes-v1:u:2objjlAT4WXdSSaZubwAm2EtuMi2")||'{"notes":[]}').notes);
const server=()=>env.authenticatedContext(OWNER_UID,{email:OWNER_EMAIL,email_verified:true}).firestore();
let a,b,originalId;
test("browser SDK 13.2.0 owner sync creates per-note docs and another device receives them",async()=>{
  a=await device();await a.page.getByRole("button",{name:"New note",exact:true}).click();await a.page.getByRole("textbox",{name:"Note title",exact:true}).fill("Shared journal");await a.page.locator(".ql-editor").fill("A starting thought");await a.page.locator(".n-editor-dialog").getByRole("button",{name:"Done",exact:true}).click();
  await expect(a.page.locator(".n-sync-status")).toHaveText("Synced",{timeout:30000});originalId=(await readLocal(a.page)).find(n=>n.title==="Shared journal").id;
  b=await device();await expect(b.page.locator(".n-card-open h3")).toHaveText("Shared journal",{timeout:30000});assert.equal((await getDocs(collection(server(),"users",OWNER_UID,"notes"))).size,1);assert.deepEqual(a.productionRequests,[]);assert.deepEqual(b.productionRequests,[]);
});
test("two offline browser devices keep both concurrent versions after reconnect",async()=>{
  assert.ok(a&&b&&originalId,"Initial browser sync must pass first");await a.context.setOffline(true);await b.context.setOffline(true);
  for(const[d,content]of[[a,"Device A offline version"],[b,"Device B offline version"]]){await d.page.locator(`[data-note="${originalId}"]`).click();await d.page.locator(".ql-editor").fill(content);await d.page.locator(".n-editor-dialog").getByRole("button",{name:"Done",exact:true}).click();await expect(d.page.locator(".n-sync-status")).toHaveText("Offline");}
  await a.context.setOffline(false);await expect(a.page.locator(".n-sync-status")).toHaveText("Synced",{timeout:30000});await b.context.setOffline(false);await expect(b.page.locator(".n-sync-status")).toHaveText("Synced",{timeout:30000});
  await expect.poll(async()=>{const docs=(await getDocs(collection(server(),"users",OWNER_UID,"notes"))).docs.map(d=>d.data());return docs.some(n=>n.content.includes("Device A offline version"))&&docs.some(n=>n.content.includes("Device B offline version"));},{timeout:30000}).toBe(true);
});
test("remote deletion stays tombstoned while a stale offline device keeps its draft as a copy",async()=>{
  assert.ok(a&&b&&originalId);
  if (await b.page.locator(".n-editor-dialog").isVisible()) await b.page.locator(".n-editor-dialog").getByRole("button",{name:"Done",exact:true}).click();
  await b.context.setOffline(true);await b.page.locator(`[data-note="${originalId}"]`).click();await b.page.locator(".ql-editor").fill("Offline draft after remote deletion");await b.page.locator(".n-editor-dialog").getByRole("button",{name:"Done",exact:true}).click();
  await a.page.evaluate(async(id)=>{const storeModule=await import("/js/notes/store.js");const syncModule=await import("/js/sync/notes-sync.js");const state=JSON.parse(localStorage.getItem("plg-notes-v1:u:2objjlAT4WXdSSaZubwAm2EtuMi2"));const note=state.notes.find(n=>n.id===id);const {fb,db,user}=window.__notesTest;const t=syncModule.makeFirestoreTransport({fb,db,auth:{currentUser:user},user});await t.commitNote({...note,deletedAt:Date.now(),title:"Deleted note",content:"<p><br></p>",rev:crypto.randomUUID(),baseRev:note.rev,dirty:true});},originalId);
  await b.context.setOffline(false);await expect(b.page.locator(".n-sync-status")).toHaveText("Synced",{timeout:30000});await expect.poll(async()=>{const docs=(await getDocs(collection(server(),"users",OWNER_UID,"notes"))).docs.map(d=>d.data());return docs.some(n=>n.deletedAt===null&&n.content.includes("Offline draft after remote deletion"));},{timeout:30000}).toBe(true);assert.notEqual((await getDoc(doc(server(),"users",OWNER_UID,"notes",originalId))).data().deletedAt,null);
});
test("browser sign-out hides owner namespace and prevents further Notes uploads",async()=>{
  assert.ok(b);await b.page.evaluate(()=>window.__notesTest.publishNotesAuth(null));await expect(b.page.locator(".n-card-open")).toHaveCount(0);await b.page.getByRole("button",{name:"New note",exact:true}).click();await b.page.getByRole("textbox",{name:"Note title",exact:true}).fill("Guest must stay local");await b.page.locator(".ql-editor").fill("Private guest content");await b.page.locator(".n-editor-dialog").getByRole("button",{name:"Done",exact:true}).click();await b.page.waitForTimeout(1800);const docs=(await getDocs(collection(server(),"users",OWNER_UID,"notes"))).docs.map(d=>d.data());assert.equal(docs.some(n=>n.title==="Guest must stay local"||n.content.includes("Private guest content")),false);assert.deepEqual(b.productionRequests,[]);
});

test("verified-owner public SDK cache remains available offline after first-install warming",async()=>{
 const d=await device();await expect.poll(()=>d.page.evaluate(async()=>{const cache=await caches.open("plg-owner-sdk-v1");return!!(await cache.match("https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js"));}),{timeout:30000}).toBe(true);await d.context.setOffline(true);const cached=await d.page.evaluate(async()=>Promise.all(["firebase-app.js","firebase-auth.js","firebase-firestore.js"].map(async(name)=>(await fetch("https://www.gstatic.com/firebasejs/13.2.0/"+name)).ok)));assert.deepEqual(cached,[true,true,true]);await d.context.setOffline(false);assert.deepEqual(d.productionRequests,[]);
});
