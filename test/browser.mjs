/* Real headless Chromium, not a physical mobile device. BASE_URL defaults to preview. */
import test from "node:test";
import assert from "node:assert/strict";
import { chromium,expect } from "@playwright/test";
const base=process.env.BASE_URL || "http://127.0.0.1:3000";
let browser;
test.before(async()=>{browser=await chromium.launch({headless:true,args:["--no-sandbox"]});});
test.after(async()=>{await browser?.close();});
async function scenario(run,{width=390,height=844}={}){
  const context=await browser.newContext({viewport:{width,height},acceptDownloads:true});
  const page=await context.newPage();const errors=[];page.on("pageerror",(e)=>errors.push(e.message));
  await page.addInitScript(()=>{localStorage.setItem("plg-profile-v1",JSON.stringify({name:"Browser Tester",dob:"1999-05-31",gender:"male"}));});
  try{await page.goto(`${base}/index.html#/notes`);await page.locator(".n-notes-board").waitFor();await run({page,context,errors});assert.deepEqual(errors,[],"Browser runtime errors");}
  catch(error){await page.screenshot({path:"/tmp/life-garden-browser-failure.png",fullPage:true}).catch(()=>{});throw error;}
  finally{await context.close();}
}
const notes=(page,key=null)=>page.evaluate(async(k)=>{
  if (!k) { const {getNotesAuth}=await import("/js/sync/auth-bridge.js");const {namespaceFor}=await import("/js/notes/model.js");k=namespaceFor(getNotesAuth()?.user); }
  return JSON.parse(localStorage.getItem(k)||'{"notes":[]}').notes;
},key);
async function newNote(page,title="A quiet moment",content="A note worth keeping."){
  await page.getByRole("button",{name:"New note",exact:true}).click();await page.locator(".ql-editor").waitFor();
  await page.getByRole("textbox",{name:"Note title",exact:true}).fill(title);await page.locator(".ql-editor").fill(content);
  await expect.poll(async()=>(await notes(page)).find((n)=>n.deletedAt===null&&n.title===title)?.title).toBe(title);
}
const done=(page)=>page.locator(".n-editor-dialog").getByRole("button",{name:"Done",exact:true}).click();
const options=(page)=>page.locator(".n-editor-dialog summary").click();

test("639px/640px breakpoint: mobile keeps top brand + controls and slim translucent bottom bar; desktop unchanged",async()=>scenario(async({page})=>{
  await page.setViewportSize({width:639,height:900});
  await expect(page.locator("#mobile-nav")).toBeVisible();
  await expect(page.locator("body>header")).toBeVisible();
  await expect(page.locator('body>header a[href="#/"] span:last-child')).toBeVisible();
  await expect(page.locator("body>header #guideBtn")).toBeVisible();
  await expect(page.locator("body>header #profileBtn")).toBeVisible();
  await expect(page.locator("body>header #themeBtn")).toBeVisible();
  await expect(page.locator('body>header [data-nav="public"]')).toBeHidden();
  await expect(page.locator('body>header [data-nav="admin"]')).toBeHidden();
  await expect(page.locator("body>header #financeBtn")).toBeHidden();
  const navBox=await page.locator("#mobile-nav").boundingBox();
  assert.ok(navBox.height<=60,`Bottom nav should be slim, got ${navBox.height}px`);
  const topBg=await page.locator("body>header").evaluate((el)=>getComputedStyle(el).backgroundColor);
  const botBg=await page.locator("#mobile-nav").evaluate((el)=>getComputedStyle(el).backgroundColor);
  assert.equal(botBg,topBg,"Bottom navbar transparency should match top navbar");
  await page.setViewportSize({width:640,height:900});
  await expect(page.locator("#mobile-nav")).toBeHidden();
  await expect(page.locator("body>header")).toBeVisible();
  await expect(page.locator('body>header [data-nav="public"]')).toBeVisible();
  await expect(page.locator('body>header [data-nav="admin"]')).toBeVisible();
  await expect(page.locator("body>header #financeBtn")).toBeVisible();
  assert.deepEqual(await page.locator("body>header [data-nav]").allTextContents(),["Garden","Check-in"]);
}));
test("320px layout stays within viewport and every mobile item is usable",async()=>scenario(async({page})=>{
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);const items=page.locator("#mobile-nav>a");assert.equal(await items.count(),5);assert.deepEqual(await items.locator("span").allTextContents(),["Garden","Check-in","Notes","Reports","Finance"]);for(const item of await items.all()){const box=await item.boundingBox();assert.ok(box.width>=48);assert.ok(box.height>=44);}
},{width:320,height:740}));
test("guest loads no external Firebase SDK or Firestore requests",async()=>scenario(async({page})=>{
  const resources=await page.evaluate(()=>performance.getEntriesByType("resource").map((r)=>r.name));assert.deepEqual(resources.filter((u)=>u.includes("gstatic.com/firebasejs")||u.includes("firestore.googleapis.com")),[]);
}));
test("new note, autosave and reload preserve title and content",async()=>scenario(async({page})=>{
  await newNote(page,"A saved moment","Today I made a little progress.");let state=await notes(page);assert.equal(state[0].title,"A saved moment");assert.match(state[0].content,/little progress/);await done(page);await page.reload();await page.locator(".n-card-open").waitFor();await expect(page.locator(".n-card-open h3")).toHaveText("A saved moment");
}));
test("bold, italic, underline, strike and heading formatting save safely",async()=>scenario(async({page})=>{
  await newNote(page,"Formatting","Format these words");await page.locator(".ql-editor").click();await page.keyboard.press("ControlOrMeta+a");await page.getByRole("button",{name:"Bold",exact:true}).click();await page.getByRole("button",{name:"Italic",exact:true}).click();await page.getByRole("button",{name:"Underline",exact:true}).click();await page.getByRole("button",{name:"Strikethrough",exact:true}).click();
  const html=(await notes(page))[0].content;for(const tag of ["strong","em","u","s"])assert.match(html,new RegExp(`<${tag}>`));await page.getByRole("button",{name:"Heading",exact:true}).click();assert.match((await notes(page))[0].content,/<h2>/);
}));
test("interactive checklist toggles and its checked state survives reload",async()=>scenario(async({page})=>{
  await newNote(page,"Checklist","Water the plants");await page.locator(".ql-editor").click();await page.getByRole("button",{name:"Interactive checklist",exact:true}).click();await expect(page.locator('.ql-editor li[data-list="unchecked"]')).toHaveCount(1);
  await page.locator(".ql-editor .ql-ui").click();await expect(page.locator('.ql-editor li[data-list="checked"]')).toHaveCount(1);await expect.poll(async()=>(await notes(page))[0].content).toMatch(/data-list="checked"/);
  await done(page);await page.reload();await page.locator("[data-note]").click();await expect(page.locator('.ql-editor li[data-list="checked"]')).toHaveCount(1);
}));
test("bullet and numbered lists render and persist",async()=>scenario(async({page})=>{
  await newNote(page,"Lists","One item");await page.locator(".ql-editor").click();await page.getByRole("button",{name:"Bullet list",exact:true}).click();assert.match((await notes(page))[0].content,/data-list="bullet"/);await page.getByRole("button",{name:"Numbered list",exact:true}).click();assert.match((await notes(page))[0].content,/data-list="ordered"/);
}));
test("undo and redo update the local note",async()=>scenario(async({page})=>{
  await newNote(page,"History","Before");await page.waitForTimeout(650);await page.locator(".ql-editor").press("End");await page.keyboard.type(" after");await page.getByRole("button",{name:"Undo",exact:true}).click();assert.doesNotMatch((await notes(page))[0].content,/after/);await page.getByRole("button",{name:"Redo",exact:true}).click();assert.match((await notes(page))[0].content,/after/);
}));
test("unsafe rich clipboard content cannot execute and is sanitized before save",async()=>scenario(async({page})=>{
  await newNote(page,"Paste","Safe ");await page.locator(".ql-editor").evaluate((el)=>{const clipboard=new DataTransfer();clipboard.setData("text/html",'<p onclick="window.__xss=1">Pasted <strong>safe</strong><img src=x onerror="window.__xss=2"><script>window.__xss=3</script></p>');clipboard.setData("text/plain","Pasted safe");el.dispatchEvent(new ClipboardEvent("paste",{bubbles:true,cancelable:true,clipboardData:clipboard}));});
  const content=(await notes(page))[0].content;assert.doesNotMatch(content,/script|onerror|onclick|<img/);assert.equal(await page.evaluate(()=>window.__xss),undefined);assert.match(content,/Pasted/);
}));
test("pin/favorite/color/archive/unarchive and duplicate work independently",async()=>scenario(async({page})=>{
  await newNote(page,"Garden plans","Plant a seed.");await page.locator('[data-editor-action="pinned"]').click();await page.locator('[data-editor-action="favorite"]').click();await page.getByRole("button",{name:"sage note color",exact:true}).click();await options(page);await page.getByRole("button",{name:"Duplicate note",exact:true}).click();await expect(page.getByRole("textbox",{name:"Note title",exact:true})).toHaveValue("Garden plans · copy");await done(page);
  let state=await notes(page);const original=state.find((n)=>n.title==="Garden plans");assert.equal(original.favorite,true);assert.equal(original.pinned,true);assert.equal(original.color,"sage");assert.equal(state.length,2);
  await page.locator(`[data-note="${original.id}"]`).click();await options(page);await page.getByRole("button",{name:"Archive note",exact:true}).click();await page.locator('[data-tab="archive"]').click();await expect(page.locator(".n-card-open")).toHaveCount(1);await page.locator(".n-card-open").click();await options(page);await page.getByRole("button",{name:"Unarchive note",exact:true}).click();assert.equal((await notes(page)).find((n)=>n.id===original.id).archived,false);
}));
test("delete confirmation cancels safely then creates a tombstone on confirmation",async()=>scenario(async({page})=>{
  await newNote(page,"Delete me","Not silently");await options(page);await page.getByRole("button",{name:"Delete note",exact:true}).click();await page.locator(".n-small-dialog").getByRole("button",{name:"Cancel",exact:true}).click();assert.equal((await notes(page))[0].deletedAt,null);
  await options(page);await page.getByRole("button",{name:"Delete note",exact:true}).click();await page.locator(".n-small-dialog").getByRole("button",{name:"Delete note",exact:true}).click();await expect.poll(async()=>(await notes(page))[0].deletedAt).not.toBe(null);await expect(page.locator(".n-editor-dialog")).toBeHidden();
}));
test("search, category filter, favorites and last-edited date filter work",async()=>scenario(async({page})=>{
  await newNote(page,"Study journal","A useful thought");await page.getByRole("combobox",{name:"Note category",exact:true}).selectOption("study");await page.locator('[data-editor-action="favorite"]').click();await done(page);await newNote(page,"Something else","Other text");await done(page);
  await page.getByRole("searchbox",{name:"Search notes"}).fill("useful");await expect(page.locator(".n-card-open")).toHaveCount(1);await page.getByRole("button",{name:"Clear filters",exact:true}).click();await page.getByRole("combobox",{name:"Filter notes by category"}).selectOption("study");await expect(page.locator(".n-card-open")).toHaveCount(1);await page.getByRole("button",{name:"Clear filters",exact:true}).click();await page.locator('[data-tab="favorites"]').click();await expect(page.locator(".n-card-open")).toHaveCount(1);await page.getByRole("textbox",{name:"Filter by last edited date"}).fill("2000-01-01");await expect(page.locator(".n-card-open")).toHaveCount(0);
}));
test("category create/rename/delete UI keeps notes under Uncategorized",async()=>scenario(async({page})=>{
  await page.locator(".n-main summary").click();await page.getByRole("button",{name:"Manage categories",exact:true}).last().click();const dialog=page.locator(".n-small-dialog");await dialog.getByRole("textbox",{name:"New category name",exact:true}).fill("Work");await dialog.getByRole("button",{name:"Add",exact:true}).click();const row=dialog.locator(".n-category-row").filter({has:page.locator('input[value="Work"]')});await row.locator("input").fill("Projects");await row.getByRole("button",{name:"Save category name",exact:true}).click();await dialog.getByRole("button",{name:"Done",exact:true}).click();
  await newNote(page,"Work note","Keep this");const category=(await page.evaluate(()=>JSON.parse(localStorage.getItem("plg-notes-v1")).categories)).find((c)=>c.name==="Projects");await page.getByRole("combobox",{name:"Note category",exact:true}).selectOption(category.id);await done(page);
  await page.locator(".n-main summary").click();await page.getByRole("button",{name:"Manage categories",exact:true}).last().click();await page.getByRole("button",{name:"Delete Projects category",exact:true}).click();await page.locator(".n-small-dialog").last().getByRole("button",{name:"Remove category",exact:true}).click();await expect.poll(async()=>(await notes(page))[0].categoryId).toBe("uncategorized");assert.equal((await notes(page))[0].deletedAt,null);
}));
test("JSON export and import duplicate Skip / Import as copy never overwrite",async()=>scenario(async({page})=>{
  await newNote(page,"Backup note","Keep both");await done(page);const backup=await page.evaluate(async()=>{const {exportBackup}=await import("/js/notes/backup.js");const raw=JSON.parse(localStorage.getItem("plg-notes-v1"));return exportBackup({active:()=>raw.notes.filter((n)=>n.deletedAt===null),activeCategories:()=>raw.categories.filter((c)=>c.deletedAt===null)});});
  await page.locator(".n-import-file").setInputFiles({name:"notes.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(backup))});await page.getByRole("button",{name:"Import notes",exact:true}).click();await expect.poll(async()=>(await notes(page)).length).toBe(1);
  await page.locator(".n-import-file").setInputFiles({name:"notes.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(backup))});await page.getByRole("radio",{name:"Import as a separate copy",exact:true}).check();await page.getByRole("button",{name:"Import notes",exact:true}).click();await expect.poll(async()=>(await notes(page)).length).toBe(2);
  const download=page.waitForEvent("download");await page.locator(".n-main summary").click();await page.getByRole("button",{name:"Export notes",exact:true}).click();assert.match((await download).suggestedFilename(),/life-garden-notes.*\.json/);
}));
test("quota warning retains writing and exports its in-memory value",async()=>scenario(async({page})=>{
  await newNote(page,"Quota draft","Before");await page.evaluate(()=>{const original=Storage.prototype.setItem;window.__restoreStorage=()=>{Storage.prototype.setItem=original;};Storage.prototype.setItem=function(k,v){if(String(k).startsWith("plg-notes-v1"))throw new DOMException("Quota exceeded","QuotaExceededError");return original.call(this,k,v);};});
  await page.locator(".ql-editor").fill("Important unsaved text");await expect(page.locator(".n-editor-warning")).toBeVisible();await expect(page.locator(".n-editor-save-status")).toHaveText("Not saved · export now");const download=page.waitForEvent("download");await page.getByRole("button",{name:"Export current writing",exact:true}).click();const file=await (await download).createReadStream();let text="";for await(const chunk of file)text+=chunk.toString();assert.match(text,/Important unsaved text/);await page.evaluate(()=>window.__restoreStorage());await done(page);
}));
test("auth namespace changes/sign-out close owner dialogs and hide owner Notes",async()=>scenario(async({page})=>{
  await newNote(page,"Guest only","Guest text");await done(page);
  await page.evaluate(async()=>{const {publishNotesAuth}=await import("/js/sync/auth-bridge.js");publishNotesAuth({user:{uid:"2objjlAT4WXdSSaZubwAm2EtuMi2",email:"muktadirrahmansabil@gmail.com",emailVerified:true}});});
  await expect(page.locator(".n-card-open")).toHaveCount(0);await newNote(page,"Owner private","Owner text");await done(page);await page.locator(".n-main summary").click();await page.getByRole("button",{name:"Manage categories",exact:true}).last().click();
  await page.evaluate(async()=>{const {publishNotesAuth}=await import("/js/sync/auth-bridge.js");publishNotesAuth(null);});await expect(page.locator(".n-small-dialog")).toHaveCount(0);await expect(page.locator(".n-card-open h3")).toHaveText("Guest only");assert.doesNotMatch(await page.locator("body").innerText(),/Owner private|Owner text/);assert.equal((await notes(page,"plg-notes-v1:u:2objjlAT4WXdSSaZubwAm2EtuMi2"))[0].title,"Owner private");
}));
test("mobile top navbar Guide/Profile/Theme and bottom Finance link work cleanly",async()=>scenario(async({page})=>{
  assert.equal(await page.locator('[data-mobile-nav="finance"]').getAttribute("href"),"finance.html");
  await page.locator("body>header #guideBtn").click();await expect(page.locator("#plg-guide")).toHaveClass(/open/);await page.getByRole("button",{name:"Close guide",exact:true}).click();
  await page.locator("body>header #profileBtn").click();await expect(page.locator("#profileModal")).toBeVisible();await page.locator("#profileCancel").click();
  const before=await page.locator("html").getAttribute("class");await page.locator("body>header #themeBtn").click();assert.notEqual(await page.locator("html").getAttribute("class"),before);
}));
test("Garden/Check-in/Reports routes work; bottom bar remains fixed on scroll",async()=>scenario(async({page})=>{
  await page.locator('[data-mobile-nav="garden"]').click();await expect(page.locator("#view-public")).toBeVisible();await expect(page.locator("#gardenWrap")).toBeVisible();const first=await page.locator("#mobile-nav").boundingBox();await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));const second=await page.locator("#mobile-nav").boundingBox();assert.equal(Math.round(first.y),Math.round(second.y));
  await page.locator('[data-mobile-nav="checkin"]').click();await expect(page.locator("#view-admin")).toBeVisible();await page.locator('[data-mobile-nav="reports"]').click();await expect(page.locator("#view-public")).toBeVisible();assert.equal(new URL(page.url()).hash,"#/reports");await expect(page.locator('[data-mobile-nav="reports"]')).toHaveAttribute("aria-current","page");
}));
test("Notes editor temporarily hides bottom navigation and returns it on close",async()=>scenario(async({page})=>{
  await newNote(page);await expect(page.locator("#mobile-nav")).toBeHidden();const toolbar=await page.locator(".n-format-toolbar").boundingBox();assert.ok(toolbar.width<=390);await done(page);await expect(page.locator("#mobile-nav")).toBeVisible();
}));
test("dark theme applies matching transparency to bottom navigation and editor without horizontal overflow",async()=>scenario(async({page})=>{
  await page.evaluate(()=>document.documentElement.classList.add("dark"));
  const topBg=await page.locator("body>header").evaluate((el)=>getComputedStyle(el).backgroundColor);
  const botBg=await page.locator("#mobile-nav").evaluate((el)=>getComputedStyle(el).backgroundColor);
  assert.equal(botBg,topBg,"Dark mode bottom navbar should match top navbar transparency");
  assert.equal(botBg,"rgba(15, 23, 42, 0.6)");
  await newNote(page);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
}));
test("editor note color changes background immediately and shows Saving... then Saved",async()=>scenario(async({page})=>{
  await page.getByRole("button",{name:"New note",exact:true}).click();await page.locator(".ql-editor").waitFor();
  const bg=()=>page.locator(".n-editor-shell").evaluate((el)=>getComputedStyle(el).backgroundColor);
  const initialBg=await bg();
  await page.getByRole("button",{name:"sage note color",exact:true}).click();
  await expect.poll(bg).toBe("rgb(237, 246, 231)");
  assert.notEqual(await bg(),initialBg);
  await page.getByRole("button",{name:"sand note color",exact:true}).click();
  await expect.poll(bg).toBe("rgb(252, 244, 225)");
  await page.getByRole("textbox",{name:"Note title",exact:true}).fill("Live status check");
  await expect(page.locator(".n-editor-save-status")).toHaveText("Saving…");
  await expect(page.locator(".n-editor-save-status")).toHaveText("Saved",{timeout:2500});
}));
test("native fullscreen and CSS fallback preserve existing Garden controls",async()=>scenario(async({page})=>{
  await page.locator('[data-mobile-nav="garden"]').click();await page.locator("#gardenFullscreenBtn").click();await expect(page.locator("#gardenFullscreenBtn")).toHaveAttribute("aria-pressed","true");assert.equal(await page.evaluate(()=>document.fullscreenElement?.id),"gardenWrap");await expect(page.locator("#rangeChips")).toBeVisible();await page.locator("#gardenFullscreenBtn").click();
  await page.evaluate(()=>{document.getElementById("gardenWrap").requestFullscreen=undefined;});await page.locator("#gardenFullscreenBtn").click();await expect(page.locator("body")).toHaveClass(/garden-fullscreen-fallback/);await expect(page.locator("#gardenFullscreenBtn")).toBeVisible();await expect(page.locator("#timeRange")).toBeVisible();await page.locator("#gardenFullscreenBtn").click();await expect(page.locator("body")).not.toHaveClass(/garden-fullscreen-fallback/);
}));
test("service worker v21 installs and Notes reloads/edits fully offline",async()=>scenario(async({page,context})=>{
  await newNote(page,"Offline notebook","Before going offline");await done(page);await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await page.reload();await page.locator(".n-card-open").waitFor();await page.waitForFunction(()=>!!navigator.serviceWorker.controller);assert.ok((await page.evaluate(()=>caches.keys())).includes("plg-v22"));await context.setOffline(true);await page.reload();await page.locator(".n-card-open").click();await page.locator(".ql-editor").fill("Still writing offline");assert.match((await notes(page))[0].content,/Still writing offline/);await done(page);await context.setOffline(false);
}));
test("Finance header is intact and does not receive the mobile navigation CSS",async()=>scenario(async({page})=>{
  await page.goto(`${base}/finance.html`);await expect(page.locator("header")).toBeVisible();await expect(page.locator("#mobile-nav")).toHaveCount(1);await expect(page.locator('[data-mobile-nav="finance"]')).toHaveAttribute("aria-current","page");
}));

test("copy note uses Clipboard API without deprecated commands",async()=>scenario(async({page,context})=>{
  await context.grantPermissions(["clipboard-read","clipboard-write"]);await newNote(page,"Copy this","A useful line");await options(page);await page.getByRole("button",{name:"Copy note",exact:true}).click();await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toContain("Copy this\n\nA useful line");
}));
test("separate Delete all notes confirms and leaves Garden/Finance/categories untouched",async()=>scenario(async({page})=>{
  await newNote(page,"First","Keep until confirmed");await done(page);await page.evaluate(()=>{localStorage.setItem("plg-data-v1",JSON.stringify({sentinel:"garden"}));localStorage.setItem("plg-finance-v1",JSON.stringify({sentinel:"finance"}));});
  await page.locator(".n-main summary").click();await page.getByRole("button",{name:"Delete all notes",exact:true}).click();await page.locator(".n-small-dialog").getByRole("button",{name:"Cancel",exact:true}).click();assert.equal((await notes(page))[0].deletedAt,null);
  await page.locator(".n-main summary").click();await page.getByRole("button",{name:"Delete all notes",exact:true}).click();await page.locator(".n-small-dialog").getByRole("button",{name:"Delete all notes",exact:true}).click();await expect.poll(async()=>(await notes(page)).filter((n)=>n.deletedAt===null).length).toBe(0);
  const other=await page.evaluate(()=>({garden:localStorage.getItem("plg-data-v1"),finance:localStorage.getItem("plg-finance-v1"),categories:JSON.parse(localStorage.getItem("plg-notes-v1")).categories.length}));assert.equal(other.garden,JSON.stringify({sentinel:"garden"}));assert.equal(other.finance,JSON.stringify({sentinel:"finance"}));assert.equal(other.categories,7);
}));
test("simulated visual-viewport resize keeps toolbar in editor and navigation hidden",async()=>scenario(async({page})=>{
  await newNote(page,"Keyboard layout","This is a viewport simulation, not a real keyboard test.");await page.setViewportSize({width:390,height:460});await expect.poll(async()=>Math.round((await page.locator(".n-editor-dialog").boundingBox()).height)).toBe(460);const toolbar=await page.locator(".n-format-toolbar").boundingBox();assert.ok(toolbar.y+toolbar.height<460);await expect(page.locator("#mobile-nav")).toBeHidden();await page.setViewportSize({width:390,height:844});await done(page);
}));

test("metadata changes keep undo history, and Escape refreshes note card",async()=>scenario(async({page})=>{
 await newNote(page,"History kept","Before");await page.waitForTimeout(650);await page.locator(".ql-editor").press("End");await page.keyboard.type(" after");await page.getByRole("button",{name:"sage note color",exact:true}).click();await page.getByRole("button",{name:"Undo",exact:true}).click();await expect.poll(async()=>(await notes(page))[0].content).not.toMatch(/after/);await page.getByRole("textbox",{name:"Note title",exact:true}).fill("Refreshed on Escape");await page.keyboard.press("Escape");await expect(page.locator(".n-card-open h3")).toHaveText("Refreshed on Escape");
}));
test("two tabs share causal edits without echo writes or false conflict copies",async()=>scenario(async({page,context})=>{
 await newNote(page,"Two tabs","Initial");await done(page);const second=await context.newPage();await second.goto(`${base}/index.html#/notes`);await second.locator(".n-card-open").waitFor();await page.locator(".n-card-open").click();await second.locator(".n-card-open").click();
 for(const p of[page,second])await p.evaluate(()=>{window.__noteWriteCount=0;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==="plg-notes-v1")window.__noteWriteCount++;return original.call(this,k,v);};});
 await page.locator(".ql-editor").fill("First tab update");await expect(second.locator(".ql-editor")).toContainText("First tab update");await second.locator(".ql-editor").fill("Second tab update");await expect(page.locator(".ql-editor")).toContainText("Second tab update");await page.waitForTimeout(150);const first=(await page.evaluate(()=>window.__noteWriteCount))+(await second.evaluate(()=>window.__noteWriteCount));await page.waitForTimeout(250);const later=(await page.evaluate(()=>window.__noteWriteCount))+(await second.evaluate(()=>window.__noteWriteCount));assert.equal(later,first);assert.equal((await notes(page)).filter(n=>n.deletedAt===null).length,1);await second.close();
}));
test("existing toast and sync badge sit above mobile navigation",async()=>scenario(async({page})=>{
 await page.evaluate(()=>{const toast=document.getElementById("toast");toast.textContent="Saved";toast.classList.remove("hidden");const badge=document.createElement("div");badge.className="plg-owner-sync-badge";badge.style.cssText="position:fixed;left:8px;bottom:8px;z-index:9998";badge.textContent="Cloud status";document.body.append(badge);});const nav=await page.locator("#mobile-nav").boundingBox(),toast=await page.locator("#toast").boundingBox(),badge=await page.locator(".plg-owner-sync-badge").boundingBox();assert.ok(toast.y+toast.height<nav.y);assert.ok(badge.y+badge.height<nav.y);
}));

test("hidden Notes defers card rendering and editor loading until reopened",async()=>scenario(async({page})=>{
 await page.evaluate(async()=>{const {NotesView}=await import("/js/notes/ui.js");const original=NotesView.prototype.show;NotesView.prototype.show=function(){window.__notesViewForTest=this;return original.call(this);};});await page.locator('[data-mobile-nav="garden"]').click();await page.locator('[data-mobile-nav="notes"]').click();await page.locator('[data-mobile-nav="garden"]').click();
 await page.evaluate(async()=>{const view=window.__notesViewForTest,original=view.renderBoard.bind(view);window.__backgroundRenders=0;view.renderBoard=()=>{window.__backgroundRenders++;return original();};const {makeNote,cloudRecord}=await import("/js/notes/model.js");const note=makeNote("background-device",{title:"Background sync note"});view.store.receiveRemote("notes",[cloudRecord(note)]);view.store.emit("conflict",note.id);});assert.equal(await page.evaluate(()=>window.__backgroundRenders),0);await expect(page.locator(".n-editor-dialog")).toHaveCount(0);await page.locator('[data-mobile-nav="notes"]').click();await expect(page.locator(".n-card-open h3")).toHaveText("Background sync note");
}));
