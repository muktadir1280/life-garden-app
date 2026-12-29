import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const root=new URL("../",import.meta.url),read=(path)=>readFileSync(new URL(path,root));
const baseline=JSON.parse(read("test/regression-baseline.json"));
const sha=(data)=>createHash("sha256").update(data).digest("hex");
function normalizedApp(source){const start=source.indexOf("function route() {"),end=source.indexOf("\n/* ===",start);return(source.slice(0,start)+"/* allowed routing */\n"+source.slice(end)).replace('if (!getProfile() && app.route !== "notes") openProfile(false);','if (!getProfile()) openProfile(false);');}
function normalizedOwner(source){return source.split("\n").filter((line)=>!line.includes("publishNotesAuth")&&!line.includes('badgeEl.className = "plg-owner-sync-badge"')).join("\n");}
test(`all ${Object.keys(baseline.files).length} protected original files are byte-for-byte unchanged`,()=>{for(const[path,hash]of Object.entries(baseline.files))assert.equal(sha(read(path)),hash,path);});
test("Garden render/animation/performance/fullscreen/time/check-in/health code outside bounded routing changes is identical",()=>{assert.equal(sha(normalizedApp(read("js/app.js").toString())),baseline.gardenOutsideRoute);});
test("existing Garden authentication/sync logic differs only by read-only Notes bridge and mobile status class",()=>{assert.equal(sha(normalizedOwner(read("js/owner.js").toString())),baseline.ownerWithoutNotesBridge);});
test("desktop header HTML is byte-for-byte unchanged",()=>{const html=read("index.html").toString();assert.equal(sha(html.slice(html.indexOf("<header"),html.indexOf("</header>")+9)),baseline.desktopHeader);});
test("Finance page, header, logic and sync are all unchanged",()=>{for(const path of["finance.html","js/finance.js","js/finance-store.js","js/finance-sync.js","css/finance.css","css/custom.css"])assert.equal(sha(read(path)),baseline.files[path],path);});
test("existing reset, Garden backups, reports, storage keys and Firebase config are unchanged",()=>{for(const path of["js/core/keys.js","js/core/storage.js","js/reports/reset.js","js/reports/backup.js","js/ui/reports/init.js","js/sync/firebase-config.js"])assert.equal(sha(read(path)),baseline.files[path],path);});
test("Finance shares the mobile bottom bar with the rest of the app",()=>{assert.match(read("css/notes.css").toString(),/@media\(max-width:639px\)/);const html=read("finance.html").toString();assert.match(html,/css\/notes\.css/);assert.match(html,/initBottomNav/);assert.match(html,/viewport-fit=cover/);assert.match(read("index.html").toString(),/viewport-fit=cover/);});
