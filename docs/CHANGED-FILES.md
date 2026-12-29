# পরিবর্তিত এবং নতুন ফাইল

Base commit: `0ba358ae7c21bbbc39f863cbf5ee8ed1525d8b64`।

## Existing modified files (4)

| Path | সংক্ষিপ্ত বিবরণ |
|---|---|
| `index.html` | Notes section/styles/entry + mobile viewport support; original header kept. |
| `js/app.js` | Minimal Notes/Reports routing and Notes-only profile exemption. |
| `js/owner.js` | Read-only Firebase auth bridge + mobile badge class only. |
| `service-worker.js` | v21 offline assets; public SDK cache; safe cache update. |

## New files (46)

| Path | সংক্ষিপ্ত বিবরণ |
|---|---|
| `README-NOTES-bn.md` | Release entry and key safety instructions. |
| `css/notes.css` | Scoped responsive/theme/editor/mobile navigation stylesheet. |
| `docs/CHANGED-FILES.md` | Complete changed/new file list. |
| `docs/NOTES-DEPLOYMENT-bn.md` | Bengali implementation/security/testing/deployment/release documentation. |
| `docs/NOTES-IMPLEMENTATION-bn.md` | Bengali implementation/security/testing/deployment/release documentation. |
| `docs/NOTES-RELEASE-REPORT-bn.md` | Bengali implementation/security/testing/deployment/release documentation. |
| `docs/NOTES-SECURITY-bn.md` | Bengali implementation/security/testing/deployment/release documentation. |
| `docs/NOTES-TESTING-bn.md` | Bengali implementation/security/testing/deployment/release documentation. |
| `docs/SOURCE-SHA256SUMS.txt` | Archive-source file integrity manifest (excludes itself). |
| `docs/screenshots/notes-desktop-light.png` | Illustrative headless Chromium screenshot with sample test data; not real-phone evidence. |
| `docs/screenshots/notes-editor-mobile-dark.png` | Illustrative headless Chromium screenshot with sample test data; not real-phone evidence. |
| `docs/screenshots/notes-mobile-dark.png` | Illustrative headless Chromium screenshot with sample test data; not real-phone evidence. |
| `docs/test-results/all-tests.log` | Actual captured test/build/health/diff evidence. |
| `docs/test-results/next-build.log` | Actual captured test/build/health/diff evidence. |
| `docs/test-results/next-typegen.log` | Actual captured test/build/health/diff evidence. |
| `docs/test-results/original-files.diff` | Actual captured test/build/health/diff evidence. |
| `docs/test-results/production-health.json` | Actual captured test/build/health/diff evidence. |
| `docs/test-results/summary.json` | Actual captured test/build/health/diff evidence. |
| `docs/test-results/typescript.log` | Actual captured test/build/health/diff evidence. |
| `firebase.json` | Local emulator/rules configuration. |
| `firestore.rules` | Complete final owner-only Notes/metadata rules. |
| `js/notes/backup.js` | Independent Notes feature module; details in implementation guide. |
| `js/notes/editor.js` | Independent Notes feature module; details in implementation guide. |
| `js/notes/index.js` | Independent Notes feature module; details in implementation guide. |
| `js/notes/model.js` | Independent Notes feature module; details in implementation guide. |
| `js/notes/offline.js` | Independent Notes feature module; details in implementation guide. |
| `js/notes/sanitize.js` | Independent Notes feature module; details in implementation guide. |
| `js/notes/store.js` | Independent Notes feature module; details in implementation guide. |
| `js/notes/ui.js` | Independent Notes feature module; details in implementation guide. |
| `js/sync/auth-bridge.js` | Notes-only auth/sync integration module. |
| `js/sync/notes-sync.js` | Notes-only auth/sync integration module. |
| `js/ui/bottom-nav.js` | SVG/navigation mobile UI module. |
| `js/ui/icons.js` | SVG/navigation mobile UI module. |
| `js/vendor/DOMPURIFY-LICENSE.txt` | Self-hosted editor/sanitizer asset or required third-party license. |
| `js/vendor/QUILL-LICENSE.txt` | Self-hosted editor/sanitizer asset or required third-party license. |
| `js/vendor/purify.es.mjs` | Self-hosted editor/sanitizer asset or required third-party license. |
| `js/vendor/quill.core.css` | Self-hosted editor/sanitizer asset or required third-party license. |
| `js/vendor/quill.js` | Self-hosted editor/sanitizer asset or required third-party license. |
| `test/all.mjs` | Automated test, runner or frozen original-source baseline. |
| `test/browser-sync.mjs` | Automated test, runner or frozen original-source baseline. |
| `test/browser.mjs` | Automated test, runner or frozen original-source baseline. |
| `test/notes.mjs` | Automated test, runner or frozen original-source baseline. |
| `test/regression-baseline.json` | Automated test, runner or frozen original-source baseline. |
| `test/regression.mjs` | Automated test, runner or frozen original-source baseline. |
| `test/rules.mjs` | Automated test, runner or frozen original-source baseline. |
| `test/service-worker.mjs` | Automated test, runner or frozen original-source baseline. |

64 original tracked files remain byte-identical. Original `package.json`, Finance, core storage/reset/backup, reports and Firebase config are among protected files. See regression baseline/test and raw source diff.

Preview-only Next.js wrapper (outside this static-project ZIP): `src/app/page.tsx`, `src/app/[...asset]/route.ts`, metadata in `src/app/layout.tsx`, platform package/test tooling. Original PostgreSQL health route unchanged; no Notes data is stored in PostgreSQL.
