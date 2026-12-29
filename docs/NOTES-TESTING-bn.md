# Notes + Mobile Navigation: Testing Guide

## আগে জেনে নিন

- Automated tests সত্যিকারের headless Chromium, Node mocks এবং localhost Firestore Emulator-এ চালানো হয়েছে।
- Real Android/iPhone, native OS keyboard/Bangla IME, Safari/WebView, hardware safe-area এবং production Google owner login এখানে হাতে পরীক্ষা করা হয়নি। নিচের unchecked checklist আপনার সেই পরীক্ষার জন্য।
- Browser sync tests-এ **actual app Browser SDK 13.2.0** ব্যবহার হয়, কিন্তু identity emulator mock claims এবং isolated `demo-*` project। Production account-এ sign-in/write নয়।
- Exact final results/raw logs: [release report](NOTES-RELEASE-REPORT-bn.md), `test-results/all-tests.log`, `test-results/summary.json`।

## দ্রুত নিজের মোবাইলে ১০ মিনিটের smoke test

1. Existing Garden/Finance backup নিন, root `firestore.rules` Console-এ পুরোটা replace করে Publish করুন, তারপর সম্পূর্ণ release একই trusted hosting domain-এ upload করুন। [Deployment guide](NOTES-DEPLOYMENT-bn.md) দেখুন।
2. App reopen/reload করুন। Mobile-এ ওপরের পুরোনো header নেই; নিচে Garden/Check-in/Notes/Reports/More পাঁচটি label/icon আছে কি না দেখুন। Scroll করলেও bar থাকবে।
3. Notes → New note: বাংলা title/content লিখুন, formatting/checklist দিন। Done করে reload করুন; লেখা/checked state আছে কি না দেখুন।
4. Favorite, Pin, Color, Archive/Unarchive, Duplicate, Copy ও Delete→Cancel পরীক্ষা করুন। Category বানিয়ে note-এ দিয়ে category delete করুন: note Uncategorized-এ থাকবে।
5. Notes Export নিন। একই backup Import-এ আগে Skip, পরে Import as copy বেছে দেখুন; পুরোনো note overwrite হবে না।
6. কিছুক্ষণ online থাকার পরে airplane mode দিন। নতুন note/edit করুন, app reload করে দেখুন। ফিরে online এলে owner-এর pending changes Synced হবে; guest Local only থাকবে।
7. Owner sign-in করে note লিখুন; sign-out করুন — guest workspace-এ owner note যেন না দেখা যায়। অন্য browser/device-এ নিজের owner account দিয়ে sync এবং নিচের conflict/tombstone flow পরীক্ষা করুন।
8. Garden-এ ফিরে Live/time slider/7d–14d–30d/fullscreen/rain/river/boat/ghat/fish/ducks ও Check-in/Reports/Finance আগের মতো আছে কি না দেখুন।

## পূর্ণ manual acceptance checklist

### A. Responsive ও navigation

- [ ] 320, 360, 390/393 এবং 430px-সমমান portrait width-এ horizontal overflow নেই।
- [ ] 639px-এ mobile bar; 640px-এ original desktop header, mobile bar নেই। Tablet/desktop 768/1024/1440px-ও দেখুন।
- [ ] পাঁচটি touch target ব্যবহারযোগ্য; active icon/label route অনুযায়ী highlight।
- [ ] দীর্ঘ page scroll-এ bottom bar fixed; শেষ content bar-এর নিচে আটকে যায় না।
- [ ] More খুলে বাইরে tap/Escape/close কাজ করে; keyboard focus menu/dialog-এ ব্যবহারযোগ্য।
- [ ] More → Finance একই `finance.html`, তার original header/UI unchanged; Finance-এ এই release নতুন global bar ঢোকায়নি।
- [ ] Guide/Profile/Theme original behaviour; dialog বন্ধ হলে mobile focus More-এ ফেরে।
- [ ] Dark/light theme reload-এর পরও existing setting অনুযায়ী; dark bar reference-এর মতো dark surface/green active state।
- [ ] Existing toast ও owner status bar-এর ওপর দেখা যায়।
- [ ] Desktop Garden header-এর পুরোনো items/order/layout আগের মতো; নতুন Notes access ছোট out-of-flow shortcut অথবা `#/notes`।
- [ ] Reports → existing Garden reading/sleep/weekly/year sections; আলাদা Reports data/page নয়।

### B. Garden regression — নিজের existing data দিয়ে

- [ ] Greeting/profile, canvas layout ও existing design ঠিক।
- [ ] Day/night, Live button, time slider, 7d/14d/30d সঠিক।
- [ ] Rain/Quran river/boat/ghat/fish/ducks/other animations আচরণ আগের মতো।
- [ ] Flower/prayer/study/screen/deed/health statistics একই check-in data-তে একই ফল।
- [ ] Check-in save/edit/reset flow এবং reports/finance ঠিক।
- [ ] Notes create/edit/delete-এর কারণে Garden health/Finance/Check-in data বদলায় না।
- [ ] Native fullscreen-এ সব মূল controls দৃশ্যমান; exit/orientation/back কাজ করে।
- [ ] Native fullscreen না থাকা browser-এ CSS fallback-এ controls/clipping/scroll ঠিক।
- [ ] Fullscreen exit-এর পরে fixed mobile bar স্বাভাবিক অবস্থায় ফেরে।
- [ ] নিজের ফোনে performance/stutter/battery behaviour baseline-এর সঙ্গে দেখুন। Node mock frame timing বাস্তব FPS benchmark নয়।

### C. Editor / keyboard / checklist

- [ ] বাংলা ও English title/content, emoji, multiple paragraphs।
- [ ] Bold/italic/underline/strike/heading/bullet/numbered/checklist — apply/remove করে save/reload।
- [ ] Checklist touch toggle; keyboard navigation থাকলে Space/Enter; checked state reload/import-এর পর থাকে।
- [ ] Undo/redo, বিশেষ করে color/pin/favorite বদলানোর পর body history; browser reload-এর পরে undo history থাকে না।
- [ ] Title থেকে body এবং category-তে focus অনিচ্ছাকৃতভাবে লাফায় না।
- [ ] Android Gboard/Bangla IME/iOS keyboard-এ composition, autocorrect, newline, selection handles, copy/paste।
- [ ] Keyboard visible-এ toolbar এবং Done/back accessible; bottom navigation সাময়িক hidden। Keyboard close-এর পর editor layout ঠিক।
- [ ] Long note-এ editor body scroll; toolbar স্থির/accessible; landscape/short visual viewport-ও দেখুন।
- [ ] Notch/home gesture safe-area/status bar-এ কোনো control চাপা নয়। Safari autozoom/font size দেখুন।
- [ ] Pin/unpin, favorite/unfavorite, six colors, archive/unarchive, duplicate independent edit, clipboard/manual-copy fallback।
- [ ] Delete confirmation → Cancel-এ note থাকে; Confirm-এ remove; অন্য notes untouched।
- [ ] Saving/local saved/sync/error message বোঝা যায়। কোনো warning থাকলে current writing export করা যায়।

### D. Categories/search/dates/backup

- [ ] Six default categories + Uncategorized; custom বাংলা category create/rename/delete।
- [ ] Category delete-এ note delete নয়; Uncategorized protected।
- [ ] Title/content/category search, All/Favorites/Archive, category select, date filter + clear।
- [ ] Today/Yesterday/calendar This Week/Earlier ordering; pinned আলাদা। Filter last-edited date, creation date নয়।
- [ ] JSON export-এ live/archived notes ও active categories; unrelated app data নেই।
- [ ] Import duplicate preview; Skip ও Import as copy; local edited note কখনো silently overwrite নয়।
- [ ] Malformed/wrong app/version/invalid fields/oversize/tampered fingerprint import stop এবং existing data অপরিবর্তিত।
- [ ] Rich formatting/checklist/flags/colors/timestamps/conflict info backup round trip। Sync revisions নতুন হবে।
- [ ] Garden-এর existing Reset all data-এর পর Notes অক্ষত (destructive পরীক্ষা অবশ্যই staging + backup-এ)।
- [ ] Notes Delete all notes → Cancel/Confirm; category/Garden/Finance/other workspace untouched।

### E. Owner-only / two-device / offline

Owner login আগের Profile name field-এ ৩ সেকেন্ডে ৫ tap-এর Cloud Sync panel দিয়ে। Actual trusted project/domain-এই করুন।

- [ ] Guest note লিখুন → owner sign-in → guest note owner workspace-এ auto-merge/upload নয়।
- [ ] Owner note লিখুন → Synced → দ্বিতীয় browser/device-এ owner sign-in → note আসে।
- [ ] Sign-out → owner notes/editor/category dialogs guest-কে দেখায় না; guest data ফিরে আসে। Owner data local namespace-এ থাকে।
- [ ] Browser profile/device-এ শুধু guest থাকলে Notes Local only; Firebase document তৈরি হয় না।
- [ ] Verified owner Notes খোলার পরে online কিছুক্ষণ রাখুন, PWA/cache প্রস্তুত করুন; তারপর airplane mode + reload + note edit/create।
- [ ] Owner offline note তৈরি/edit → browser reload → আবার own workspace restore; actual Firebase Auth offline restore নিজের ফোনে নিশ্চিত করুন।
- [ ] Online ফিরলে Offline → Syncing → Synced; permission error হলে clear Sync Error এবং local data retained।
- [ ] একই note দুই device-এ sync হওয়ার পর দুটোই offline করুন। A ও B-তে আলাদা content লিখুন। A online, তারপর B online: দুই সংস্করণ থাকবে, conflict copy-তে source edit time, conflict save time ও device দেখা যাবে।
- [ ] এক device offline edit; অন্য device online delete। প্রথমটি online করলে original tombstoned থাকবে, offline draft conflict copy হবে।
- [ ] আলাদা note edit করলে unrelated note-এর Firebase document/revision বদলায় না।
- [ ] Owner Delete all notes online initial sync শেষে; deletion দ্বিতীয় device-এ যায়। Concurrent edits copies হিসেবে রক্ষা পেতে পারে — এটি ইচ্ছাকৃত data-safety policy।
- [ ] Offline mass delete কেবল local known notes মুছে; অনুপস্থিত অন্য-device notes মুছতে আগে sync করুন।
- [ ] দুই tabs-এ দ্রুত sequential edits-এ duplicate conflict/continuous writes/loop নেই।

### F. Quota/error (শুধু disposable browser profile)

- [ ] Local Notes writes quota/error simulate করলে editor current writing থাকে, explicit NOT saved warning ও export থাকে।
- [ ] Export file-এ RAM-এর latest writing আছে, শুধু পুরোনো saved storage নয়।
- [ ] Unsaved warning অবস্থায় owner sign-out করলে guest export-এ owner draft আসে না; sign-in করলে workspace RAM state ফিরে পাওয়া যায় যতক্ষণ একই tab বেঁচে আছে।
- [ ] Retry save successful হলে warning clear এবং queue sync। Damaged JSON replace-এর আগে recovery/confirmation।
- [ ] পরীক্ষা শেষে staging profile reset করতে পারেন; **production-এর Clear site data নয়**।

## Automated tests পুনরায় চালানো

### Tested environment

- Node `22.23.4`; OpenJDK `17.0.21.1`।
- Playwright `1.66.1`, Chromium `161.0.8219.4` (headless)।
- jsdom `31.3.0`, Firebase Node `12.13.0`, rules-unit-testing `5.0.0`।
- Browser Firebase SDK `13.2.0` (original config), Firestore Emulator JAR `1.19.8`।
- Quill `2.0.3`, DOMPurify `3.5.2` (vendored)।

App runtime-এর জন্য test dependencies প্রয়োজন নেই। মূল manifest না বদলে optional tests install:

```sh
npm install --no-save --package-lock=false jsdom@31.3.0 @playwright/test@1.66.1 firebase@12.13.0 @firebase/rules-unit-testing@5.0.0
npx playwright install chromium
```

Linux-এ browser library missing হলে `npx playwright install-deps chromium` (admin permission লাগতে পারে)। Java install করুন। Optional Node SDK-এর upstream toolchain advisories [security report](NOTES-SECURITY-bn.md)-এ বর্ণিত; emulator localhost-only, এটি runtime Firebase package নয়।

Emulator JAR (Linux/macOS bash উদাহরণ):

```sh
mkdir -p "$HOME/.cache/firebase/emulators"
curl -L --fail -o "$HOME/.cache/firebase/emulators/cloud-firestore-emulator-v1.19.8.jar" https://storage.googleapis.com/firebase-preview-drop/emulator/cloud-firestore-emulator-v1.19.8.jar
```

Windows-এ একই JAR download করে path দিন। চাইলে environment variable `FIRESTORE_EMULATOR_JAR` ব্যবহার করুন। Tests নিজে localhost ports 8085/8086-এ emulator start/stop করে; production Firebase CLI credentials লাগে না। Port busy হলে existing emulator-এর `FIRESTORE_EMULATOR_HOST` দিন বা conflicting process বন্ধ করুন।

### সব একবারে

Terminal 1, project root:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Terminal 2, একই project root:

```sh
BASE_URL=http://127.0.0.1:8080 node test/all.mjs
```

PowerShell-এ:

```powershell
$env:BASE_URL="http://127.0.0.1:8080"
$env:FIRESTORE_EMULATOR_JAR="C:\path\cloud-firestore-emulator-v1.19.8.jar"
node test/all.mjs
```

এই runner আগে মূল `npm test`-এর পাঁচটি suite চালায়, তারপর Notes/store/backup/sanitizer + regression + service worker, Rules Emulator, Chromium UI, এবং দুই-browser emulator sync tests। Failure হলে থামে; কোনো test নীরবে skip করে না। `BASE_URL`-এ project root serve হতে হবে, `/repo/subpath` নয় (automated browser helper local root ধরে)। Normal app runtime GitHub Pages subpath-ও relative modules ব্যবহার করে।

### আলাদা commands

```sh
npm test
node --test test/notes.mjs test/service-worker.mjs test/regression.mjs
node --test test/rules.mjs
BASE_URL=http://127.0.0.1:8080 node --test test/browser.mjs
BASE_URL=http://127.0.0.1:8080 node --test test/browser-sync.mjs
```

মূল package-এ `type:module` যোগ করা হয়নি, তাই Node-এর module-autodetection warning দেখা যেতে পারে; exit code 0 এবং assertions pass হলে সেটি test failure নয়।

## Scope/সৎ ফলাফল

Automated browser viewport resize **real OS keyboard নয়**। Emulator-এর mock verified UID production Google login নয়। Golden source/hash comparison code preservation প্রমাণ করে, device FPS/battery নয়। তাই real-device checklist-এ tick শুধু নিজের actual test-এর পরে দিন।
