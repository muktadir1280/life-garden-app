import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync,existsSync } from "node:fs";
import { JSDOM } from "jsdom";
const dom = new JSDOM("<!doctype html><body></body>",{url:"https://life-garden.test"});
Object.assign(globalThis,{window:dom.window,document:dom.window.document,Node:dom.window.Node,Element:dom.window.Element,HTMLElement:dom.window.HTMLElement});
const model = await import("../js/notes/model.js");
const { NotesStore } = await import("../js/notes/store.js");
const { sanitizeHTML,plainText } = await import("../js/notes/sanitize.js");
const { exportBackup,validateBackup,importBackup,inspectImport } = await import("../js/notes/backup.js");
const { NotesSync,makeFirestoreTransport } = await import("../js/sync/notes-sync.js");
const { activeSection } = await import("../js/ui/bottom-nav.js");
const { eraseKeys,BACKUP_KEYS } = await import("../js/core/keys.js");
const owner = {uid:model.OWNER_UID,email:model.OWNER_EMAIL,emailVerified:true};
class MemoryStorage {
  data = new Map(); full = false; writes = 0;
  getItem(k) { return this.data.get(k) ?? null; }
  setItem(k,v) { if (this.full) throw new DOMException("Quota exceeded","QuotaExceededError"); this.writes++; this.data.set(k,String(v)); }
  removeItem(k) { this.data.delete(k); }
}
const stores = [];
const fixture = (options = {}) => { const storage = options.storage || new MemoryStorage(); let time = Date.now(); const store = new NotesStore({storage,now:() => ++time,...options}); stores.push(store); return {store,storage}; };
test.after(() => { for (const s of stores) s.destroy(); dom.window.close(); });

test("namespace: guest, actual owner, and another authenticated user are isolated",() => {
  assert.equal(model.namespaceFor(null),"plg-notes-v1");
  assert.equal(model.namespaceFor(owner),`plg-notes-v1:u:${owner.uid}`);
  assert.equal(model.namespaceFor({uid:"other"}),"plg-notes-v1:u:other");
});
test("owner sync gate requires exact UID, exact email, and verified email",() => {
  assert.equal(model.isNotesOwner(owner),true);
  for (const user of [null,{...owner,uid:"attacker"},{...owner,emailVerified:false},{...owner,email:"else@example.test"}]) assert.equal(model.isNotesOwner(user),false);
});
test("guest/other-user records are not visible in owner workspace or after sign-out",() => {
  const storage = new MemoryStorage(); const guest = fixture({storage}).store,own = fixture({storage,user:owner}).store,other = fixture({storage,user:{uid:"other"}}).store;
  guest.create({title:"Guest"});own.create({title:"Owner"});other.create({title:"Other"});
  assert.deepEqual(fixture({storage}).store.active().map((n) => n.title),["Guest"]);
  assert.deepEqual(fixture({storage,user:owner}).store.active().map((n) => n.title),["Owner"]);
});
test("CRUD, flags, colors, timestamps and reload persist correctly",() => {
  const {store,storage} = fixture();const n = store.create({title:"Today",content:"<p>First</p>"});
  const created = n.createdAt;store.update(n.id,{title:"Edited",content:"<p><strong>Second</strong></p>",pinned:true,favorite:true,archived:true,color:"sage"});
  assert.equal(n.createdAt,created);assert.ok(n.updatedAt>created);assert.equal(n.pinned,true);assert.equal(n.favorite,true);assert.equal(n.archived,true);
  const loaded = fixture({storage}).store.get(n.id);assert.equal(loaded.content,"<p><strong>Second</strong></p>");assert.equal(loaded.color,"sage");
  store.remove(n.id);assert.equal(store.active().length,0);assert.ok(store.get(n.id).deletedAt);assert.equal(store.get(n.id).dirty,true);
});
test("unchanged input does not generate revisions or unnecessary writes",() => {
  const {store,storage} = fixture();const n = store.create({title:"Same"});const rev = n.rev,writes = storage.writes;store.update(n.id,{title:"Same"});assert.equal(n.rev,rev);assert.equal(storage.writes,writes);
});
test("duplicate makes an independent live note",() => {
  const {store} = fixture();const a = store.create({title:"Original",content:"<p>Text</p>"});const b = store.duplicate(a.id);assert.notEqual(a.id,b.id);assert.equal(a.content,b.content);store.update(b.id,{content:"<p>Only copy changed</p>"});assert.equal(a.content,"<p>Text</p>");
});
test("delete-all creates durable tombstones and never changes other storage keys",() => {
  const {store,storage} = fixture();storage.setItem("plg-finance-v1","finance");storage.setItem("plg-data-v1","garden");store.create();store.create({archived:true});store.deleteAll();assert.equal(store.active().length,0);assert.equal(store.notes.filter((n)=>n.deletedAt!==null).length,2);assert.equal(storage.getItem("plg-finance-v1"),"finance");assert.equal(storage.getItem("plg-data-v1"),"garden");
});
test("Garden reset and backup registries explicitly exclude Notes",() => { assert.ok(!eraseKeys().includes(model.NOTES_KEY));assert.ok(!BACKUP_KEYS.includes(model.NOTES_KEY));assert.ok(!eraseKeys().some((k)=>k.startsWith(model.NOTES_KEY))); });
test("default categories plus Uncategorized exist",() => { const {store} = fixture();assert.deepEqual(store.activeCategories().map((c)=>c.name),["Uncategorized","Personal","Journal","Ideas","Study","To-do","Others"]); });
test("category create, rename and delete retain notes and reassign to Uncategorized",() => {
  const {store} = fixture();const cat = store.addCategory("Work");const note = store.create({categoryId:cat.id});store.renameCategory(cat.id,"Projects");assert.equal(store.categoryName(cat.id),"Projects");store.deleteCategory(cat.id);assert.equal(note.deletedAt,null);assert.equal(note.categoryId,"uncategorized");assert.ok(cat.deletedAt);
});
test("category validation prevents duplicates and protects Uncategorized",() => { const {store}=fixture();assert.throws(()=>store.addCategory("personal"));assert.throws(()=>store.addCategory(" "));assert.throws(()=>store.renameCategory("uncategorized","Bad"));assert.throws(()=>store.deleteCategory("uncategorized")); });
test("HTML sanitization removes script, SVG, MathML, events, links, forms and styles",() => {
  const html = sanitizeHTML('<p onclick="alert(1)" style="color:red">Safe <strong>bold</strong><img src=x onerror=alert(1)><a href="javascript:alert(1)">link</a></p><script>alert(1)</script><svg><g onload="alert(1)"></g></svg><math><mtext><img src=x onerror=alert(1)></mtext></math><form><input autofocus onfocus=alert(1)></form><iframe srcdoc="bad"></iframe>');
  assert.match(html,/<strong>bold<\/strong>/);assert.doesNotMatch(html,/script|onclick|onerror|style=|javascript:|<svg|<math|<form|<input|<iframe|<a[ >]/i);
});
test("checklist HTML survives sanitization and invalid data attributes do not",() => {
  const safe=sanitizeHTML('<ol><li data-list="checked"><span class="ql-ui" contenteditable="false"></span>Done</li><li data-list="unchecked" onclick="bad()">Next</li><li data-list="evil" data-other="x">Plain</li></ol>');assert.match(safe,/data-list="checked"/);assert.match(safe,/data-list="unchecked"/);assert.doesNotMatch(safe,/evil|data-other|onclick|contenteditable|ql-ui/);assert.equal(plainText(safe),"Done\nNext\nPlain");
});
test("sanitizer is idempotent, keeps only editor indent classes and supported formats",() => {
  const safe=sanitizeHTML('<h2 id="attack">Heading</h2><p><b>B</b><i>I</i><u>U</u><s>S</s></p><ol><li class="ql-indent-2 fixed bad" data-list="bullet">List</li></ol>');assert.equal(sanitizeHTML(safe),safe);assert.match(safe,/ql-indent-2/);assert.doesNotMatch(safe,/fixed|bad|id=/);
});
test("backup export/import round trip preserves notes and categories without changing Garden",() => {
  const {store}=fixture();const c=store.addCategory("Custom");store.create({title:"Journal",content:"<p>Keep me</p>",categoryId:c.id,favorite:true,color:"rose"});const backup=validateBackup(JSON.stringify(exportBackup(store)));const target=fixture();target.storage.setItem("plg-data-v1","untouched");const result=importBackup(target.store,backup);assert.equal(result.imported,1);assert.equal(target.store.active()[0].title,"Journal");assert.equal(target.store.categoryName(target.store.active()[0].categoryId),"Custom");assert.equal(target.storage.getItem("plg-data-v1"),"untouched");
});
test("ID duplicates can be skipped or imported as independent copies, never overwritten",() => {
  const {store}=fixture();const note=store.create({title:"First"});const backup=validateBackup(JSON.stringify(exportBackup(store)));store.update(note.id,{title:"Changed locally"});assert.equal(inspectImport(store,backup).duplicates,1);assert.equal(importBackup(store,backup,"skip").skipped,1);assert.equal(note.title,"Changed locally");assert.equal(importBackup(store,backup,"copy").copied,1);assert.equal(store.active().length,2);assert.equal(note.title,"Changed locally");
});
test("content fingerprint detects duplicates with different IDs",() => {
  const {store}=fixture();store.create({title:"Same",content:"<p>Content</p>"});const backup=exportBackup(store);backup.notes[0].id=model.uuid();assert.equal(inspectImport(store,validateBackup(JSON.stringify(backup))).duplicates,1);assert.equal(importBackup(store,backup,"skip").skipped,1);
});
test("backup validation is atomic for invalid JSON, shapes, IDs, fields and fingerprints",() => {
  const {store}=fixture();store.create({title:"Safe"});const original=JSON.stringify(store.snapshot());
  for(const raw of ["{",JSON.stringify({app:"life-garden",version:1}),JSON.stringify({app:"life-garden-notes",version:1,notes:[{}],categories:[]})]) assert.throws(()=>validateBackup(raw));
  const backup=exportBackup(store);backup.notes[0].content="<p>Tampered</p>";assert.throws(()=>validateBackup(JSON.stringify(backup)));assert.equal(JSON.stringify(store.snapshot()).replace(/"savedAt":\d+/,""),original.replace(/"savedAt":\d+/,""));
});
test("unsafe imported HTML is sanitized before entering the store",() => { const {store}=fixture();const n=model.makeNote("test",{content:'<p onclick="bad()">Safe</p><script>bad()</script>'});const data=validateBackup(JSON.stringify({app:"life-garden-notes",version:1,notes:[model.cloudRecord(n)],categories:[]}));importBackup(store,data);assert.equal(store.active()[0].content,"<p>Safe</p>"); });
test("storage quota failure retains current writing, warnings, export, and unrelated data",() => {
  const {store,storage}=fixture();storage.setItem("plg-data-v1","garden");const n=store.create({title:"Draft"});storage.full=true;store.update(n.id,{content:"<p>Important unsaved writing</p>"});assert.equal(store.durable,false);assert.match(store.error,/NOT saved/);assert.equal(exportBackup(store).notes[0].content,"<p>Important unsaved writing</p>");assert.equal(storage.getItem("plg-data-v1"),"garden");storage.full=false;assert.equal(store.retrySave(),true);assert.equal(fixture({storage}).store.get(n.id).content,"<p>Important unsaved writing</p>");
});
test("damaged storage is not silently replaced",() => { const storage=new MemoryStorage();storage.setItem(model.NOTES_KEY,"broken");const {store}=fixture({storage});store.create({title:"In memory"});assert.equal(storage.getItem(model.NOTES_KEY),"broken");assert.equal(store.recoveryRaw,"broken");assert.equal(store.durable,false);store.retrySave({replaceCorrupt:true});assert.equal(store.durable,true); });
test("causal edit uploads only when cloud revision is the acknowledged base",() => { const base=model.makeNote("A");const local={...base,title:"Edited",rev:"new-rev",baseRev:base.rev};const plan=model.planNoteSync(local,base,"A");assert.equal(plan.write,true);assert.equal(plan.copy,null);assert.equal(plan.main.title,"Edited"); });
test("concurrent note edits preserve remote original and local conflict copy",() => { const base=model.makeNote("A",{},1000);const local={...base,updatedAt:2000,title:"Local edit",rev:"local-rev",baseRev:base.rev};const remote={...base,title:"Other device",rev:"remote-rev",deviceId:"B"};const plan=model.planNoteSync(local,remote,"A");assert.equal(plan.main.title,"Other device");assert.match(plan.copy.title,/Local edit/);assert.equal(plan.copy.conflictOf,base.id);assert.equal(plan.copy.deviceId,"A");assert.equal(plan.copy.updatedAt,2000);assert.ok(plan.copy.conflictAt>plan.copy.updatedAt);assert.equal(model.planNoteSync(local,remote,"A").copy.id,plan.copy.id); });
test("remote tombstone never resurrects, offline edit becomes a conflict copy",() => { const base=model.makeNote("A");const local={...base,title:"Offline edit",rev:"local-rev",baseRev:base.rev};const remote={...base,deletedAt:Date.now(),rev:"deleted-rev"};const plan=model.planNoteSync(local,remote,"A");assert.notEqual(plan.main.deletedAt,null);assert.equal(plan.write,false);assert.equal(plan.copy.deletedAt,null);assert.match(plan.copy.title,/Offline edit/); });
test("delete versus concurrent remote edit leaves tombstone and preserves edited version",() => { const base=model.makeNote("A");const local={...base,deletedAt:Date.now(),rev:"delete-rev",baseRev:base.rev};const remote={...base,title:"Remote writing",rev:"remote-rev",deviceId:"B"};const plan=model.planNoteSync(local,remote,"A");assert.equal(plan.write,true);assert.notEqual(plan.main.deletedAt,null);assert.match(plan.copy.title,/Remote writing/); });
test("new typing while upload is in flight stays dirty and rebases only onto its own accepted revision",() => { const {store}=fixture();const note=store.create({title:"Sent"});const sent={...note};store.update(note.id,{title:"Still typing"});store.completeNote(sent,{main:model.cloudRecord(sent),write:true,copy:null});assert.equal(note.title,"Still typing");assert.equal(note.dirty,true);assert.equal(note.baseRev,sent.rev); });
test("new typing while conflicting upload completes is preserved as another pending copy",() => { const {store}=fixture();const note=store.create({title:"Sent"});const sent={...note};store.update(note.id,{title:"Newest writing"});const remote={...sent,title:"Remote",rev:"remote-rev"};store.completeNote(sent,model.planNoteSync(sent,remote,"A"));assert.ok(store.active().some((n)=>n.title.startsWith("Newest writing")&&n.dirty));assert.ok(store.active().some((n)=>n.title==="Remote")); });

function memoryTransport() {
  const notes=new Map(),cats=new Map(),calls={watch:0,notes:0,categories:0};
  return {notes,cats,calls,watch(kind,next){calls.watch++;next([...(kind==="notes"?notes:cats).values()]);return()=>{};},async commitNote(n){calls.notes++;const plan=model.planNoteSync(n,notes.get(n.id)||null,n.deviceId);if(plan.write)notes.set(n.id,plan.main);if(plan.copy)notes.set(plan.copy.id,model.cloudRecord(plan.copy));return plan;},async commitCategory(c){calls.categories++;cats.set(c.id,model.cloudRecord(c,"notesMeta"));return model.cloudRecord(c,"notesMeta");}};
}
test("guest and non-owner never call Firebase Notes transport",async () => { for(const user of [null,{...owner,uid:"other"},{...owner,emailVerified:false}]){const {store}=fixture({user});store.create();const transport=memoryTransport();const sync=new NotesSync({store,user,transport});sync.start();await sync.flush();sync.stop();assert.deepEqual(transport.calls,{watch:0,notes:0,categories:0});} });
test("Firestore adapter rejects spoofed client UID before making any SDK call",() => { let calls=0;const fb={doc(){calls++;}};assert.throws(()=>makeFirestoreTransport({fb,db:{},auth:{currentUser:{...owner,uid:"other"}},user:owner}));assert.equal(calls,0); });
test("offline changes stay local and sync automatically through queue on reconnect",async () => {
  const {store}=fixture({user:owner});const note=store.create({title:"Offline"});const transport=memoryTransport();let online=false;const sync=new NotesSync({store,user:owner,transport,online:()=>online});sync.start();await sync.flush();assert.equal(transport.calls.notes,0);assert.equal(note.dirty,true);assert.equal(sync.status,"Offline");online=true;await sync.flush();assert.equal(transport.notes.get(note.id).title,"Offline");assert.equal(note.dirty,false);assert.equal(sync.status,"Synced");sync.stop();
});
test("sync updates only the edited note and does not rewrite identical documents",async () => {
  const {store}=fixture({user:owner});const a=store.create({title:"A"}),b=store.create({title:"B"});const transport=memoryTransport();const sync=new NotesSync({store,user:owner,transport});sync.start();await sync.flush();const writes=transport.calls.notes,revB=transport.notes.get(b.id).rev;store.update(a.id,{title:"A changed"});await sync.flush();assert.equal(transport.calls.notes,writes+1);assert.equal(transport.notes.get(b.id).rev,revB);await sync.flush();assert.equal(transport.calls.notes,writes+1);sync.stop();
});
test("sync errors retain dirty queue and quota failure blocks cloud writes",async () => {
  const {store,storage}=fixture({user:owner});const n=store.create();const transport=memoryTransport();transport.commitNote=async()=>{throw new Error("network failure");};const sync=new NotesSync({store,user:owner,transport});sync.start();await sync.flush();assert.equal(n.dirty,true);assert.equal(sync.status,"Sync Error");sync.stop();storage.full=true;store.update(n.id,{title:"Unsaved"});const safe=memoryTransport();const blocked=new NotesSync({store,user:owner,transport:safe});blocked.start();await blocked.flush();assert.equal(safe.calls.notes,0);assert.equal(safe.calls.categories,0);blocked.stop();
});
test("date groups and date filters use local calendar days",() => { const now=new Date(2026,5,10,12);assert.equal(model.dateBucket(new Date(2026,5,10,1).getTime(),now),"Today");assert.equal(model.dateBucket(new Date(2026,5,9,23).getTime(),now),"Yesterday");assert.equal(model.dateBucket(new Date(2026,5,8).getTime(),now),"This Week");assert.equal(model.dateBucket(new Date(2026,4,1).getTime(),now),"Earlier");assert.equal(model.localDate(now.getTime()),"2026-06-10"); });
test("routing maps Notes, Reports, Check-in and Garden without new Reports page",() => { assert.equal(activeSection("#/notes"),"notes");assert.equal(activeSection("#/reports"),"reports");assert.equal(activeSection("#/admin"),"checkin");assert.equal(activeSection("#/"),"garden");const app=readFileSync(new URL("../js/app.js",import.meta.url),"utf8");assert.match(app,/isReports.*requestAnimationFrame/);assert.match(app,/#slot-reading/);assert.equal(existsSync(new URL("../reports.html",import.meta.url)),false); });
test("service worker v22 includes every new module and each cached local asset exists",() => { const sw=readFileSync(new URL("../service-worker.js",import.meta.url),"utf8");assert.match(sw,/const CACHE = "plg-v22"/);const assets=[...sw.slice(sw.indexOf("const ASSETS"),sw.indexOf("];",sw.indexOf("const ASSETS"))).matchAll(/"([^"\n]+)"/g)].map((m)=>m[1]);for(const asset of assets) assert.ok(existsSync(new URL(`../${asset}`,import.meta.url)),asset);for(const asset of ["js/notes/store.js","js/notes/ui.js","js/sync/notes-sync.js","js/vendor/quill.js","js/vendor/purify.es.mjs","css/notes.css"]) assert.ok(assets.includes(asset),asset);assert.match(sw,/url\.hostname === "www.gstatic.com"/); });

test("same-browser causal edits merge without creating false conflict copies",() => {
  const {store:a,storage}=fixture();const n=a.create({title:"Original"});const b=fixture({storage}).store;
  a.update(n.id,{title:"First tab"});b.update(n.id,{title:"Second tab after first"});
  assert.equal(b.active().length,1);assert.equal(b.get(n.id).title,"Second tab after first");
  a.beforeMutation();assert.equal(a.active().length,1);assert.equal(a.get(n.id).title,"Second tab after first");
});
test("cross-tab divergent branches converge deterministically and preserve both versions",() => {
  const {store:a,storage}=fixture();const n=a.create({title:"Base"});const b=fixture({storage}).store;
  const original={...n};a.update(n.id,{title:"A branch"});const ar={...a.get(n.id)};
  b.get(n.id).title="B branch";b.get(n.id).rev="zzzz-B-revision";b.get(n.id).lineage=[original.rev];
  a.merge({notes:[{...b.get(n.id)}],categories:[]});b.merge({notes:[ar],categories:[]});
  assert.equal(a.get(n.id).rev,b.get(n.id).rev);assert.ok(a.active().some((item)=>item.title.startsWith("A branch")));assert.ok(a.active().some((item)=>item.title.startsWith("B branch")));
});
test("storage notification with identical semantic state performs no echo write",() => {
  const {store:a,storage}=fixture();a.create({title:"Shared"});const b=fixture({storage}).store;
  a.update(a.active()[0].id,{title:"Updated"});const raw=storage.getItem(a.key),writes=storage.writes;
  b.onStorage({key:a.key,newValue:raw});assert.equal(storage.writes,writes);assert.equal(b.active()[0].title,"Updated");
});

test("backup rejects unknown per-record schema and invalid calendar timestamps",() => {
  const {store}=fixture();store.create();const backup=exportBackup(store);backup.notes[0].schemaVersion=2;assert.throws(()=>validateBackup(JSON.stringify(backup)));backup.notes[0].schemaVersion=1;backup.notes[0].updatedAt=1e30;assert.throws(()=>validateBackup(JSON.stringify(backup)));
});
test("duplicate detection does not erase meaningful spaces between inline elements",() => {
  const a=model.makeNote("test",{title:"Spacing",content:"<p><strong>One</strong> <em>two</em></p>"});const b={...a,content:"<p><strong>One</strong><em>two</em></p>"};assert.notEqual(model.contentIdentity(a),model.contentIdentity(b));
});
test("new note after default category deletion uses Uncategorized; ID collision is rejected",() => {const {store}=fixture();store.deleteCategory("personal");const n=store.create();assert.equal(n.categoryId,"uncategorized");assert.throws(()=>store.create({id:n.id}));});
test("causal same-browser deletion creates no spurious live conflict copy",() => {const {store:a,storage}=fixture();const n=a.create({title:"Delete"});const b=fixture({storage}).store;a.remove(n.id);b.onStorage({key:a.key,newValue:storage.getItem(a.key)});assert.equal(b.active().length,0);});

test("Synced is not reported before both authoritative cloud snapshots arrive",async()=>{
 const {store}=fixture({user:owner});const t=memoryTransport(),callbacks={};t.watch=(kind,next)=>{callbacks[kind]=next;return()=>{};};const sync=new NotesSync({store,user:owner,transport:t});sync.start();await sync.flush();assert.equal(sync.status,"Syncing");callbacks.notes([]);assert.equal(sync.status,"Syncing");callbacks.notesMeta([]);assert.equal(sync.status,"Synced");sync.stop();
});
test("Firestore listener uses only changed documents after first server snapshot",()=>{
 let callback;const batches=[];const fb={collection:()=>({}),onSnapshot:(_r,_opts,next)=>{callback=next;return()=>{};}};const t=makeFirestoreTransport({fb,db:{},auth:{currentUser:owner},user:owner});t.watch("notes",rows=>batches.push(rows),error=>{throw error;});
 const one={id:"one",data:()=>({title:"one"})},two={id:"two",data:()=>({title:"two"})};callback({metadata:{fromCache:false,hasPendingWrites:false},docs:[one,two],docChanges:()=>[]});const update={metadata:{fromCache:false,hasPendingWrites:false},docChanges:()=>[{type:"modified",doc:two}]};Object.defineProperty(update,"docs",{get(){throw new Error("Should not reprocess full collection");}});callback(update);assert.deepEqual(batches.map(b=>b.length),[2,1]);
});

test("backup restores conflict timestamps/device metadata but creates fresh sync revision",()=>{
 const {store}=fixture();const original=store.create({title:"A conflict copy",createdAt:1000,updatedAt:2000,conflictOf:"original-note",conflictAt:3000,deviceId:"source-device"});const target=fixture().store;importBackup(target,exportBackup(store));const restored=target.active()[0];assert.equal(restored.conflictOf,"original-note");assert.equal(restored.conflictAt,3000);assert.equal(restored.updatedAt,2000);assert.equal(restored.deviceId,"source-device");assert.notEqual(restored.rev,original.rev);assert.equal(restored.dirty,true);assert.equal(restored.baseRev,null);
});
