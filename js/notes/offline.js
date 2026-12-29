import { isNotesOwner } from "./model.js";
import { getNotesAuth } from "../sync/auth-bridge.js";
let warming = null;
/* First-install race: SDK may have loaded before the new worker controlled this
   page. Re-request ONLY its public JavaScript through the worker once verified.
   No Firebase data/API/token responses are fetched or cached by this module. */
export function warmOwnerSdk(context) {
  if (!isNotesOwner(context?.user) || !context?.fb || !("serviceWorker" in navigator)) return Promise.resolve(false);
  return warming ||= (async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((resolve) => navigator.serviceWorker.addEventListener("controllerchange",resolve,{once:true}));
    if (getNotesAuth() !== context || !isNotesOwner(context.auth?.currentUser) || navigator.onLine === false) return false;
    const { FIREBASE_SDK } = await import("../sync/firebase-config.js");
    const urls = new Set(["firebase-app.js","firebase-auth.js","firebase-firestore.js"].map((name) => FIREBASE_SDK + name));
    for (const resource of performance.getEntriesByType("resource")) if (resource.name.startsWith(FIREBASE_SDK) && new URL(resource.name).pathname.endsWith(".js")) urls.add(resource.name);
    const responses = await Promise.all([...urls].map((url) => fetch(url,{mode:"cors",cache:"force-cache"})));
    return responses.every((response) => response.ok);
  })().then((ok) => { if (!ok) warming = null; return ok; }).catch(() => { warming = null; return false; });
}
