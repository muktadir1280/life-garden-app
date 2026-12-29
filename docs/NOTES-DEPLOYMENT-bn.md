# Deployment এবং Firestore Rules Publish

## ০. নিরাপদ প্রস্তুতি

1. Existing Garden backup এবং Finance-এর বিদ্যমান export যেখানে প্রযোজ্য নিয়ে রাখুন। নতুন release/staging-এ Notes থাকলে Notes export-ও নিন।
2. বর্তমান repository/hosting files-এর copy বা Git commit রাখুন।
3. ZIP extract করলে `life-garden-app/`-এর **ভেতরের contents** আপনার project root-এ থাকবে: `index.html`, `finance.html`, `js/`, `css/`, `service-worker.js`, ইত্যাদি। `.env` বা Node/Next server configuration এই static project-এর runtime requirement নয়।
4. Same origin/domain ও browser profile বজায় রাখুন। ভিন্ন domain-এর local storage পুরোনো domain থেকে স্বয়ংক্রিয়ভাবে আসে না।

## ১. Firebase Console: প্রথমে Rules

এই কাজের সময় production Rules publish করা হয়নি — নিচের অংশ আপনি করবেন।

1. Firebase Console-এ আপনার বিদ্যমান Life Garden project খুলুন; config-এর project ID `muktadir-s-life-garden`। ভুল project নয়।
2. **Build → Firestore Database → Rules** খুলুন।
3. বর্তমানে published rules-এর copy আলাদা file-এ রাখুন।
4. ZIP-এর root **`firestore.rules` পুরোটা** editor-এ paste করে বর্তমান Rules পুরোপুরি replace করুন।
5. শুধু Notes match নিচে append করবেন না। আগের `/users/{uid}/{document=**}` broad allow রেখে দিলে OR semantics-এর কারণে strict Notes protection bypass হবে।
6. Console validation সফল হলে **Publish** চাপুন। Publish timestamp/file version নিজে নোট করুন।
7. Rules Playground-এ বা emulator results অনুযায়ী অন্তত যাচাই করুন:
   - Actual UID `2objjlAT4WXdSSaZubwAm2EtuMi2`, email `muktadirrahmansabil@gmail.com`, verified → নিজের Notes/metadata read allowed। Create/update-এর sample-এ valid note schema দিতে হবে।
   - Unauthenticated → denied।
   - ভিন্ন UID কিন্তু একই verified owner email → Notes ও notesMeta denied।
   - Actual owner কিন্তু target `/users/another-uid/notes/n1` → denied।
   - Owner unverified/wrong email → denied।
   - Garden/Finance-এর মূল `/users/{uid}/state/main` ও `state/finance` authorized আচরণ বহাল।
8. Production-এ destructive playground writes করবেন না; emulator suites আগে ব্যবহার করাই উত্তম।

**Complete authoritative version হল root `firestore.rules`।** এই guide-এ দ্বিতীয় ভিন্ন rules snippet দেওয়া হয়নি যাতে version mismatch না হয়।

## ২. Hosting upload

- আগের static hosting flow-ই ব্যবহার করুন: GitHub Pages / Netlify / Firebase Hosting / অন্য HTTPS static server।
- মূল `index.html`, `js/app.js`, `js/owner.js`, `service-worker.js` এবং সব নতুন Notes/UI/sync/vendor/CSS files একসঙ্গে upload করুন। পুরোনো প্রয়োজনীয় assets মুছবেন না।
- Existing `package.json`, compiled Tailwind, fonts, manifest, Finance files, original reports code রেখে দেওয়া হয়েছে। Runtime-এর জন্য নতুন npm install/build দরকার নেই।
- `firebase.json`-এ শুধু local emulator/rules configuration আছে; এটি automatic production deploy command নয়। কোনো `.firebaserc`/credentials যোগ করা হয়নি। Console publication-ই এই delivery-র সুপারিশ।
- CDN থাকলে HTML ও `service-worker.js`-এর দীর্ঘ immutable cache এড়িয়ে চলুন; যথাসম্ভব revalidation / `Cache-Control: no-cache` দিন। Firebase SDK-এর immutable URL cache আলাদা।

## ৩. Local smoke test

Project root-এ:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Windows-এ `python` লাগতে পারে। তারপর:

- `http://127.0.0.1:8080/index.html` → Garden
- `http://127.0.0.1:8080/index.html#/notes` → Notes
- `http://127.0.0.1:8080/index.html#/reports` → existing Garden reports
- `http://127.0.0.1:8080/finance.html` → unchanged Finance

`file://` নয়। HTTPS অথবা localhost ছাড়া service worker/clipboard/browser APIs কাজ নাও করতে পারে।

## ৪. Owner sign-in এবং domain

- Existing flow ব্যবহার করুন: Profile খুলে name input-এ ৩ সেকেন্ডের মধ্যে ৫ বার tap → existing Cloud Sync panel → Google sign-in। Authentication refactor করা হয়নি।
- Actual Firebase UID প্রদত্ত owner UID-ই হতে হবে; শুধু একই নাম/email যথেষ্ট নয়। Notes gate additionally verified owner email রাখে।
- Existing trusted deployment domain-এ sign-in পরীক্ষা করুন। নতুন staging/local domain ব্যবহার করলে Firebase Authentication → Settings → Authorized domains-এ সেটি user-কে নিজে configure করতে হতে পারে। কোনো sandbox/preview domain production project-এ যোগ করা হয়নি।
- Notes প্রথম খোলার পরে Synced হওয়া ও SDK cache warm সম্পন্ন হওয়ার জন্য কিছুক্ষণ online রাখুন। তারপর offline/PWA checklist চালান।
- Actual Google production authentication বা account migration এই কাজের সময়ে করা হয়নি।

## ৫. PWA update

- Cache version `plg-v21`। Worker install-এ সব নতুন local assets cache হয়; `skipWaiting` / `clients.claim` existing pattern রাখা হয়েছে।
- পুরোনো tab-এর পুরোনো DOM সঙ্গে সঙ্গে rewrite হয় না। নতুন worker active হলে app বন্ধ করে পুনরায় খুলুন/reload করুন; পুরোনো cached shell থাকলে দ্বিতীয় reload লাগতে পারে।
- DevTools → Application → Service Workers / Cache Storage-এ `plg-v21` দেখা যাবে। Owner SDK code `plg-owner-sdk-v1`-এ on-demand।
- **“Clear site data” / localStorage clear করবেন না।** এতে Garden, Finance, Notes ও auth হারাতে পারে। সমস্যা হলে আগে exports নিয়ে শুধু service worker/cache update পরীক্ষা করুন।
- Offline প্রথম install সম্ভব নয়; একবার online successful installation প্রয়োজন।

## ৬. Deploy-পরবর্তী acceptance

[Testing checklist](NOTES-TESTING-bn.md)-এর mobile/navigation, rich editor, sign-out isolation, two-device conflicts ও tombstone test নিজের staging data দিয়ে করুন। তারপর original Garden health/range/time/fullscreen/animations ও Finance দেখুন।

Rollback দরকার হলে আগের app files + worker release ফিরিয়ে দিতে পারেন; নতুন Notes local keys সরাবেন না। পূর্বের insecure broad rules হঠাৎ ফিরিয়ে দিয়ে Notes cloud protection শিথিল করবেন না। Source rollback ও security-rules rollback আলাদা সিদ্ধান্ত।
