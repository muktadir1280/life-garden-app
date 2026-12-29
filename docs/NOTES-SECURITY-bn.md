# Notes Security Review

## Owner boundary

Actual owner UID: `2objjlAT4WXdSSaZubwAm2EtuMi2`

Existing owner email: `muktadirrahmansabil@gmail.com`, verified claim required।

Notes sync-এর আগে client actual Firebase auth observer-এর user যাচাই করে। শুধু `plg-owner-hint`, profile name, email string বা saved local UID sync authorization নয়। Server-side `firestore.rules` exact authenticated UID এবং target path UID—দুটিই owner UID হওয়ার শর্ত দেয়; existing verified-email condition-ও বজায়।

## পুরোনো Rules-এর overlap সমস্যা

দেওয়া পুরোনো recursive match `/users/{uid}/{document=**}` verified owner email-কে matching সব UID path-এ অনুমতি দেয়। নিচে আলাদা strict Notes match বসালেও পুরোনো match allow করলে permission থেকে যাবে: matching `allow` statements **OR**, deny-override নয়।

এই release-এর final `firestore.rules`:

- User document ও প্রথম subcollection `notes`/`notesMeta` ছাড়া অন্য existing paths-এ original email+verified condition রাখে।
- Broad legacy match প্রথম collection segment থেকেই `notes` ও `notesMeta` বাদ দেয়।
- ঐ দুই collection-এর exact document paths owner UID + target UID + verified owner email ছাড়া read/list/create/update নয়।
- Nested Notes subcollections বা collection-group query দিয়ে bypass নয়।
- Note/category field allowlist, schema/type/size/ID/calendar-value validation।
- Hard delete নিষিদ্ধ; tombstone-এর পরে `deletedAt:null` দিয়ে resurrection নিষিদ্ধ।

**পুরো file replace করতে হবে। পুরোনো broad allow রেখে নতুন rules append করবেন না।**

## গুরুত্বপূর্ণ বিদ্যমান limitation — ইচ্ছাকৃতভাবে না বদলানো

Garden/Finance/অন্য legacy paths-এ verified owner email মিললে এখনও যেকোনো `users/{uid}` path-এ original permission পাওয়া যায়; ঐ অংশে authenticated UID = path UID binding নেই। এটি user-এর “existing access/security অপরিবর্তিত” শর্ত মেনে রাখা হয়েছে। Emulator-এ এই equivalence-ও পরীক্ষা আছে। Notes/Notes metadata এই permissive branch-এর আওতায় নয়।

Existing Garden/Finance owner-hint bootstrap ও auth flow-ও refactor করা হয়নি। Actual Firebase client config/API key browser-public identifiers; authorization secret নয়। Supplied actual configuration অপরিবর্তিত।

## Local privacy model

- Namespaces owner/guest/known authenticated users-এর UI ও storage mixing বন্ধ করে। Sign-out editor/dialogs বন্ধ করে, owner DOM content সরায় ও guest workspace দেখায়। Owner notes স্থানীয় key-তে থেকে যায়, যাতে পরে restore/sign-in করা যায়।
- এটি **encryption নয়**। একই browser profile/origin-এর DevTools, browser extension, malware বা origin-wide XSS localStorage/IndexedDB পড়তে পারলে local data confidentiality পাওয়া যাবে না। Browser/profile lock বা আলাদা OS/browser profile ব্যবহার করুন।
- একই browser profile-এর anonymous guests একটি base namespace share করে। আলাদা guest auth যোগ করা হয়নি।
- Backup JSON plaintext; সুরক্ষিত স্থানে রাখুন। Export-এ service-account key, OAuth token বা unrelated Garden/Finance data নেই।
- Notes কখনো application PostgreSQL backend-এ upload করা হয় না; preview wrapper শুধু static assets/healthcheck serve করে।

## Content/XSS controls

- Quill 2.0.3-এর raw HTML export advisory `GHSA-v3m3-f69x-jf25` বিবেচনা করা হয়েছে। App `getSemanticHTML()` ব্যবহার করে না; DOMPurify 3.5.2 strict allowlist দিয়ে editor HTML clean করে।
- Quill UMD runtime-এ `execCommand` ব্যবহার নেই; app-ও করে না। Deprecated clipboard fallback নয়।
- Scripts/events/styles/links/images/SVG/MathML/forms/embeds allow নয়। Dangerous pasted/imported/cloud HTML local/UI boundary-তে sanitize হয়। Cards ও category/title strings escaped/plain text।
- Checklist-এর transient accessibility UI attributes sanitized storage-তে arbitrary HTML হিসেবে ঢোকে না; load-এ safe UI পুনর্গঠিত হয়।
- Fingerprint backup duplicate detection-এর জন্য, backup authenticity বা cryptographic integrity proof নয়। JSON-কে signed/encrypted file হিসেবে বিবেচনা করবেন না।

## Firebase Admin / IAM

Firestore Security Rules client SDK-এর জন্য। Project administrators, Console access বা trusted Admin SDK/IAM credentials rules bypass করতে পারে — Firebase-এর normal trust model। কোনো Admin/service-account credential browser-এ রাখা হয়নি। Owner account/Google account নিরাপদ রাখুন, MFA ব্যবহার করতে পারেন।

## Tombstones: ৯০ দিনে cleanup করা হয়নি

বর্তমান নিরাপদ policy: tombstone retain; app/client hard delete করতে পারে না। Console থেকে manually tombstone delete করবেন না। নাহলে দীর্ঘদিন offline device পুরোনো ID নতুন হিসেবে upload করার ঝুঁকি তৈরি হবে।

### ভবিষ্যতে automatic cleanup করতে হলে

1. Trusted backend প্রয়োজন: scheduled Cloud Function/Cloud Run + Admin SDK/IAM (billing/scheduler/retention cost বিবেচ্য)।
2. শুধু `deletedAt + 90 days` TTL যথেষ্ট নয়। Per-device acknowledgements/last-seen, server-controlled sync epoch/high-water mark বা durable deletion registry দরকার।
3. Cleanup-এর আগে সকল supported active replica deletion জেনেছে কি না নিশ্চিত করতে হবে; offline device অনির্দিষ্টকাল অনুপস্থিত থাকতে পারে।
4. Retention window-এর পুরোনো device-কে forced full resync করতে হবে; unsent drafts আগে conflict/recovery copies হিসেবে সংরক্ষণ করতে হবে, missing old IDs blind upload নয়।
5. Server Rules-এ old epoch/client writes reject করার migration/compatibility plan প্রয়োজন; শুধু client check নিরাপত্তা নয়।
6. Registry/epoch deployment, backups এবং old-client tests ছাড়া Firestore TTL চালাবেন না।

এই release-এ TTL/scheduled cleanup/backend job/configuration deploy করা হয়নি। Category tombstones-ও স্বয়ংক্রিয়ভাবে মুছে না।

## Dependency / test environment নোট

Runtime-এর নতুন vendor: Quill 2.0.3 (BSD-3-Clause) এবং DOMPurify 3.5.2 (bundled dual license)। License files `js/vendor/`-এ। পুরোনো Garden/Finance dependency/config update নয়।

Automated Node emulator tools এখানে Firebase 12.13.0 / rules-unit-testing 5.0.0 দিয়ে Node 22-এ চালানো হয়েছে। ঐ Node SDK-এর pinned transitive gRPC dependency-তে upstream audit advisory আছে; সেটি শুধু localhost emulator testing toolchain, ZIP-এর browser runtime dependency নয়। Node-24+ toolchain-এ ভবিষ্যৎ compatible Firebase test SDK upgrade বিবেচনা করুন এবং suites rerun করুন। Existing project-এর optional Tailwind/build dev tools-এ advisory audit আলাদা বিষয়; এই কাজের জন্য জোর করে মূল package manifest/legacy tools upgrade করা হয়নি। Actual app Browser SDK আগের 13.2.0 এবং তার emulator interoperability পরীক্ষা করা হয়েছে।

## কী করা হয়নি

Production Firebase Rules publish, project data change, Auth domains/settings change, Google owner login, upstream GitHub push বা production deployment করা হয়নি। বাস্তব project-এ পরিবর্তন হয়েছে বলে এই report দাবি করে না। Emulator project IDs `demo-life-garden-notes` ও `demo-life-garden-browser`; browser sync tests production Firestore/Auth requests অনুপস্থিতও যাচাই করে।
