# Implementation ও technical decisions

## ১. পরিবর্তনের সীমা

Base: GitHub `muktadir1280/life-garden-app`, commit `0ba358ae7c21bbbc39f863cbf5ee8ed1525d8b64`। মূল tracked file-এর মধ্যে শুধু `index.html`, `js/app.js`, `js/owner.js`, `service-worker.js` পরিবর্তন করা হয়েছে। নতুন feature আলাদা modules/CSS-এ।

- Desktop header HTML byte-identical। নতুন desktop notebook shortcut fixed/out-of-flow; মূল header-এ item ঢোকানো হয়নি।
- Finance HTML/CSS/logic/sync, core storage keys/reset/backup, reports/rendering, Firebase config সব byte-identical।
- Garden drawing, `__plgGarden`, `AQUA_TIMING`, animations, rain/river/boat/ghat/fish/ducks, fullscreen/time/range controls ও score calculation-এর code routing অংশের বাইরে একই।
- Notes কোনো Garden health metric-এর input নয়।
- Original default Garden; সরাসরি Notes route-এ অনর্থক Garden profile prompt নেই।

## ২. Navigation

- Existing Tailwind `sm` boundary মেনে `max-width:639px`-এ bottom bar এবং mobile header hidden; ৬৪০px+ মূল desktop header।
- Five items: Garden `#/`, Check-in `#/admin`, Notes `#/notes`, Reports `#/reports`, More। SVG icons, labels, active state, light/dark, safe-area padding ও fixed scrolling position আছে।
- More-এর Guide/Profile/Theme মূল hidden desktop button-এ click delegate করে; Finance `finance.html`-ই। Dialog বন্ধ হলে mobile focus More-এ ফেরে।
- Reports নতুন data/page নয়: মূল public Garden view খুলে `#slot-reading` থেকে existing reports area-এ scroll করে।
- Toast/owner sync mark bottom bar-এর ওপরে। Garden fullscreen-এর original function/CSS বদলানো হয়নি। Native fullscreen-এ Garden surface, fallback-এ মূল visibility logic বহাল।

## ৩. Notes UI

- আলাদা responsive section: notebook navigation, category list/select, favorites/archive views, search, last-edited date filter, pinned এবং Today / Yesterday / This Week / Earlier grouping।
- Group/date filter **local calendar-এ last edited time** ব্যবহার করে; This Week সোমবার থেকে বর্তমান calendar week। Today ও Yesterday আগে বিবেচিত হয়।
- Cards: title, plain-text preview, category, pin/favorite, edit date, word count ও conflict marker।
- Editor: title, category, color, timestamps, pin/favorite, archive/unarchive, duplicate, copy, delete confirmation, export, autosave status। Archived note edit করা যায়; duplicate আলাদা active note।
- Categories: Uncategorized + Personal, Journal, Ideas, Study, To-do, Others। Custom create/rename/delete; delete-এ notes survive এবং Uncategorized-এ যায়। Uncategorized নাম/ID safe default হিসেবে protected।
- Delete all notes আলাদা confirmation; Garden/Finance/categories/অন্য namespace মুছে না। Online owner initial authoritative sync শেষ হওয়ার আগে mass-delete blocked। Offline delete শুধু এই device-এ জানা notes-এর tombstone queue করে — অদেখা remote notes মুছতে পারে না।

## ৪. Editor ও HTML safety

- **Quill 2.0.3**, lazy-loaded; শুধু Notes-এর editor খোলার সময় parse/init। `quill.core.css` + নিজস্ব scoped UI; বড় framework/editor extension chain নয়।
- **DOMPurify 3.5.2** bundled ES module। Paste → editor load → save → import/remote read/preview text extraction-এর boundary-তে sanitization।
- Allowlist: paragraph/line break, bold/italic/underline/strike, H1–H3, lists/list-items, blockquote, safe editor indentation। প্রয়োজনীয় checklist attributes-এর বাইরে arbitrary attributes, styles, handlers, links, images, SVG/MathML, forms, scripts/embeds নেই।
- Runtime কোনো `execCommand`, `dangerouslyPasteHTML` বা Quill raw HTML export API ব্যবহার করে না। Clipboard API unavailable হলে manual-copy textarea।
- Checklist Quill document-এর real checked/unchecked list; বড় click/touch target, `role=checkbox`, keyboard Space/Enter এবং persistence আছে।
- Formatting/selection state পড়ার সময় editor focus forcibly নেয় না; title/category typing-এ focus loss নেই। Metadata toggles undo history reset করে না।
- Native dialog + `visualViewport` height/offset, short-viewport compact mode, independently scrolling editor body, toolbar ও safe-area support। Mobile editor খোলা থাকলে bottom navigation সাময়িক hidden। Safari form controls-এর জন্য readable/no-autozoom font sizing রাখা হয়েছে। Physical keyboard/IME/insets-এর manual tests তবুও প্রয়োজন।

## ৫. Storage / local-first

Schema version: `1`। Notes-এর keys মূল Garden key registry/reset/backup তালিকায় ঢোকানো হয়নি।

| Workspace | localStorage key |
|---|---|
| Guest | `plg-notes-v1` |
| Owner | `plg-notes-v1:u:2objjlAT4WXdSSaZubwAm2EtuMi2` |
| অন্য authenticated UID (যদি existing auth observer-এ আসে) | `plg-notes-v1:u:{uid}`; local-only |

- একটি namespace-এ notes, category tombstones, per-note revisions/base revisions, dirty flags, timestamps, Notes-specific device identifier ও bounded local causal lineage থাকে।
- প্রতিটি user edit আগে memory + synchronous localStorage save চেষ্টা করে; durable local save না হলে cloud push হয় না। Firebase debounce ১৫০০ms।
- No-op edit revision/write তৈরি করে না। Quota/blocked storage-এ current text memory-তে, persistent warning + export + retry + before-unload warning। অন্যান্য app keys clear/delete করে জায়গা বানানো হয় না।
- Damaged JSON overwrite হয় না; raw recovery export এবং explicit replace confirmation আছে।
- একাধিক tab-এর causal edits local revision lineage দিয়ে merge; divergent edits conflict copies পায়। Storage events identical semantic state আবার write করে না, তাই echo loop নেই।
- Auth change-এ editor/dialogs বন্ধ, owner DOM content পরিষ্কার, sync unsubscribe/timer cancel, নতুন namespace UI। Unsaved RAM state/drafts workspace-scoped থাকে; guest export-এ owner RAM draft যায় না।

## ৬. Cloud replication

শুধু exact owner UID **এবং** existing verified owner email মিলে sync। Client gate ছাড়াও supplied Firestore Rules server-side এই boundary enforce করে।

- Note: `users/{uid}/notes/{noteId}` — প্রতি note একটি document।
- Category: `users/{uid}/notesMeta/{categoryId}` — প্রতি category একটি ছোট metadata document। একটি বড় all-notes document নেই।
- SDK/config/auth/db পুনর্গঠন নয়: `owner.js`-এর existing Firebase auth observer-এর read-only bridge থেকে context। Notes নিজে Firebase initialize/login করে না।
- Owner Notes প্রথম খোলার পর realtime listeners; guest/non-owner কোনো Notes Firebase read/write/listener করে না। Existing Garden/Finance auth/sync অপরিবর্তিত।
- প্রথম server snapshot সম্পূর্ণ dataset; তারপর `docChanges()` দিয়ে কেবল পরিবর্তিত documents process। Notes hidden থাকলে background data update হলেও card grid/editor lazy rendering defer হয়; Garden-এর মধ্যে নতুন Notes DOM work করা হয় না। Stale cached snapshots conflict authority নয়। Initial দুই collection-এর server snapshot ও pending queue সম্পন্ন না হলে “Synced” বলা হয় না।
- Offline queue localStorage-এ dirty; online event, snapshots, edit debounce ও bounded exponential retry দিয়ে drain। Terminal listener error-এ UI-এর Retry sync/save নতুন listener তৈরি করে।
- Per-note Firestore transaction remote revision পড়ে সিদ্ধান্ত নেয়। কোনো অন্য note-এর document rewrite হয় না।

### Conflict policy

1. Remote revision = acknowledged base → causal local edit upload।
2. একই revision/একই note data → no-op acknowledgement, অপ্রয়োজনীয় write নয়।
3. Divergent live edits → remote original + local conflict copy।
4. Remote tombstone + stale offline edit → original deleted থাকে, local content conflict copy।
5. Local delete + concurrent remote edit → original tombstone + remote edit-এর conflict copy।
6. Upload চলাকালীন নতুন typing হলে সেটি pending থাকে; অন্যের revision-এর ওপর অন্ধভাবে rebase/overwrite হয় না।
7. Conflict copy deterministic ID/revision দিয়ে retry-idempotent; ID collision/edited existing copy হলে alternate fresh ID, overwrite নয়।

Conflict copy-তে original creation/edit timestamp, `conflictAt` (সংঘর্ষ সংরক্ষণের সময়), `conflictOf` ও সংশ্লিষ্ট device identifier থাকে। UI-এ source edit time, conflict save time ও device দেখায়। Source edit time রাখার কারণে copy source-date group-এ থাকতে পারে; conflict toast থেকে copy খুলে দেওয়া হয়।

**Category policy আলাদা:** পৃথক category documents merge; deletion wins। Concurrent rename-এর ক্ষেত্রে timestamp + deterministic revision tie-breaker। Category rename-এর জন্য note-style conflict copies নয়; note content কখনো এই কারণে হারায় না। Device clock skew category-name ordering/date sorting প্রভাবিত করতে পারে; note-content conflict safety clocks-এর ওপর নির্ভর করে না।

## ৭. PWA/offline

- App cache: `plg-v21`; নতুন Notes/UI/editor/sanitizer assets precached। Existing local offline features রাখা হয়েছে।
- শুধু আগে অনুরোধ করা public Firebase SDK `.js`-এর জন্য `plg-owner-sdk-v1` cache। Verified owner Notes খোলার পর first-install race এড়াতে public SDK files worker-এর মাধ্যমে warm হয়। Guest-এর জন্য external SDK prefetch নেই।
- Service worker Auth/token/API/Firestore document responses cache করে না। Existing SDK-এর IndexedDB persistence/auth আচরণ আলাদা, অপরিবর্তিত।
- Activate-এ পুরোনো `plg-*` app cache মুছে; owner SDK cache এবং unrelated apps-এর cache অক্ষত। localStorage/IndexedDB delete নেই।
- প্রথম installation/owner sign-in/cache warm-এর জন্য online access প্রয়োজন। Production Firebase Auth session restore নিজের ফোনে পরীক্ষা করতে হবে।

## ৮. Backup/restore

- JSON: `app: life-garden-notes`, `version:1`, export time, live notes (archived/favorites-সহ), active categories। Notes-এর title, sanitized content, colors, flags, creation/edit/conflict metadata থাকে। Tombstones/replication queue export করে পুরোনো delete intent restore করা হয় না।
- Whole backup validate হওয়ার আগে mutation নয়: app/version, arrays, unique IDs, schema, supported fields/types/value/size, timestamps, category data ও fingerprint।
- Duplicate = existing ID (tombstone-সহ) অথবা exact title + sanitized HTML content-এর fingerprint এবং full equality। Meaningful whitespace বাদ দেওয়া হয় না।
- Fingerprint FNV-1a 32-bit; cryptographic signature নয়। Collision-এও full equality লাগে, তাই hash মিললেই আলাদা content skip হয় না।
- Import preview → Skip duplicates অথবা Import as copy। Existing note নীরবে overwrite নয়। Conflicting category IDs/names map/copy হয়; notes হারায় না।
- Restore নতুন sync revision/base/dirty state দেয়; user data timestamps ও conflict origin metadata রাখা হয়। Owner workspace-এ user-এর explicit import owner data হিসেবে sync হবে; guest namespace স্বয়ংক্রিয়ভাবে import হয় না।

## ৯. প্রকাশ্য সীমা

- ২০০ characters title, ২,০০,০০০ HTML characters/note, ৫,০০০ live notes (archive-সহ), ১০০ active categories; import ১২ MiB maximum। স্থানীয় browser quota সাধারণত এর আগেই সীমা দিতে পারে।
- Oversized editor draft export-এর `emergencyDraft` field-এ থাকে; ছোট কয়েকটি note-এ manual recovery করুন। এটি normal note import limit bypass করে না।
- RAM-only unsaved draft forced browser/OS kill থেকে রক্ষা করা যায় না; warning পেলে export জরুরি।
- Undo/redo editor session history; browser reload-এর পরে history পুনর্গঠন করা হয় না।
- Actual Google owner login, production Rules publication, real phones/Safari/keyboard/PWA hardware যাচাই user-এর checklist অনুযায়ী হবে; automated emulation সে দাবির বিকল্প নয়।
