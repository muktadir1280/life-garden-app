import { isNotesOwner, planNoteSync, validateNote, validateCategory, cloudRecord, uuid } from "../notes/model.js";

/* Uses the ALREADY initialized SDK/auth. Never imports/initializes Firebase itself. */
export function makeFirestoreTransport({ fb, db, auth, user }) {
  const guard = () => { if (!isNotesOwner(user) || !isNotesOwner(auth.currentUser) || auth.currentUser.uid !== user.uid) throw new Error("Notes owner authentication required."); };
  guard();
  const ref = (kind, id) => fb.doc(db,"users",user.uid,kind,id);
  return {
    watch(kind, next, error) {
      guard(); let firstServerSnapshot = true;
      return fb.onSnapshot(fb.collection(db,"users",user.uid,kind), { includeMetadataChanges:true }, (snapshot) => {
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
        try {
          guard();
          const changes = snapshot.docChanges();
          if (!firstServerSnapshot && changes.some((c) => c.type === "removed")) throw new Error("A cloud document was removed without a tombstone. Keep a Notes backup; do not manually delete cloud documents.");
          const docs = firstServerSnapshot ? snapshot.docs : changes.filter((c) => c.type !== "removed").map((c) => c.doc);
          firstServerSnapshot = false;
          next(docs.map((d) => ({ ...d.data(),id:d.id })));
        } catch (e) { error(e); }
      },error);
    },
    async commitNote(local) {
      guard(); const now = Date.now(), fallbackId = uuid();
      return fb.runTransaction(db,async (tx) => {
        guard(); const snap = await tx.get(ref("notes",local.id));
        const remote = snap.exists() ? validateNote(snap.data()) : null;
        const plan = planNoteSync(local,remote,local.deviceId,now);
        let copyExists = false;
        if (plan.copy) {
          const existing = await tx.get(ref("notes",plan.copy.id));
          if (existing.exists()) {
            const data = validateNote(existing.data());
            if (data.rev === plan.copy.rev && ["title","content","categoryId","color","pinned","favorite","archived","createdAt","deletedAt","deviceId","conflictOf"].every((key) => data[key] === plan.copy[key])) { plan.copy = data; copyExists = true; }
            else {
              plan.copy.id = fallbackId;
              const fallback = await tx.get(ref("notes",fallbackId));
              if (fallback.exists()) throw new Error("Conflict-copy ID collision. Retry safely.");
            }
          }
        }
        guard();
        if (plan.write) tx.set(ref("notes",local.id),cloudRecord(plan.main));
        if (plan.copy && !copyExists) tx.set(ref("notes",plan.copy.id),cloudRecord(plan.copy));
        return plan;
      });
    },
    async commitCategory(local) {
      guard();
      return fb.runTransaction(db,async (tx) => {
        guard(); const snap = await tx.get(ref("notesMeta",local.id));
        const remote = snap.exists() ? validateCategory(snap.data()) : null;
        let chosen = local;
        if (remote && (remote.rev === local.rev || remote.deletedAt !== null || (local.deletedAt === null && remote.rev !== local.baseRev && (remote.updatedAt > local.updatedAt || (remote.updatedAt === local.updatedAt && remote.rev > local.rev))))) chosen = remote;
        guard();
        if (!remote || chosen.rev !== remote.rev) tx.set(ref("notesMeta",local.id),cloudRecord(chosen,"notesMeta"));
        return cloudRecord(chosen,"notesMeta");
      });
    },
  };
}

export class NotesSync {
  constructor({ store,user,transport,online = () => globalThis.navigator?.onLine !== false,onStatus = () => {},debounce = 1500 }) {
    this.store = store; this.user = user; this.transport = transport; this.online = online; this.onStatus = onStatus; this.debounce = debounce;
    this.enabled = isNotesOwner(user); this.stopped = true; this.timer = null; this.running = false; this.retryMs = 2000; this.unsubs = []; this.status = "Local only"; this.error = ""; this.readyKinds = new Set(); this.watchErrors = new Map();
    this.onlineListener = () => this.schedule(100);
    this.offlineListener = () => this.setStatus("Offline");
  }
  setStatus(status,error = "") { if (this.stopped && status !== "Local only") return; this.status = status; this.error = error; this.onStatus(status,error); }
  start() {
    if (!this.enabled) { this.onStatus("Local only",""); return; }
    if (!this.stopped) return;
    this.stopped = false; this.readyKinds.clear(); this.watchErrors.clear();
    this.setStatus(this.online() ? "Syncing" : "Offline");
    this.unsubscribe = this.store.subscribe(({reason}) => { if (!["synced","remote"].includes(reason)) this.schedule(); });
    globalThis.window?.addEventListener("online",this.onlineListener);
    globalThis.window?.addEventListener("offline",this.offlineListener);
    for (const kind of ["notes","notesMeta"]) {
      const unsubscribe = this.transport.watch(kind,(records) => {
        if (this.stopped) return;
        try { this.store.receiveRemote(kind,records); this.readyKinds.add(kind); this.watchErrors.delete(kind); this.schedule(); }
        catch (e) { this.watchErrors.set(kind,`Cloud data could not be validated: ${e.message}`); this.setStatus("Sync Error",this.watchErrors.get(kind)); }
      },(error) => { const message = error.code === "permission-denied" ? "Publish the supplied owner-only Firestore Rules, then use Retry sync / save." : error.message; this.watchErrors.set(kind,message); this.setStatus("Sync Error",message); });
      this.unsubs.push(unsubscribe);
    }
    this.schedule(50);
  }
  schedule(delay = this.debounce) {
    if (!this.enabled || this.stopped) return;
    clearTimeout(this.timer);
    if (!this.online()) { this.setStatus("Offline"); return; }
    if (!this.store.durable) { this.setStatus("Sync Error","Local save failed. Export Notes or free storage before syncing."); return; }
    const pending = this.store.pending().length + this.store.pending("notesMeta").length;
    if (this.watchErrors.size) this.setStatus("Sync Error",[...this.watchErrors.values()][0]);
    else if (pending || this.readyKinds.size < 2) this.setStatus("Syncing");
    else if (!this.running) this.setStatus("Synced");
    this.timer = setTimeout(() => this.flush(),delay);
  }
  async flush() {
    clearTimeout(this.timer);
    if (!this.enabled || this.stopped || this.running) return;
    if (!this.online()) { this.setStatus("Offline"); return; }
    if (!this.store.durable) { this.setStatus("Sync Error","Changes are only in memory. Save locally before cloud sync."); return; }
    this.running = true; let failed = false;
    try {
      const categories = this.store.pending("notesMeta").map((c) => ({...c}));
      const notes = this.store.pending().map((n) => ({...n}));
      if (categories.length || notes.length) this.setStatus("Syncing");
      for (const c of categories) {
        if (this.stopped || !this.online() || !this.store.durable) break;
        const remote = await this.transport.commitCategory(c);
        if (!this.stopped) this.store.completeCategory(c,remote);
      }
      for (const n of notes) {
        if (this.stopped || !this.online() || !this.store.durable) break;
        const plan = await this.transport.commitNote(n);
        if (!this.stopped) this.store.completeNote(n,plan);
      }
      this.retryMs = 2000;
    } catch (error) {
      failed = true;
      this.setStatus(this.online() ? "Sync Error" : "Offline",error.code === "permission-denied" ? "Access denied. Publish the supplied Firestore Rules and check the owner account." : error.message);
      if (!this.stopped && error.code !== "permission-denied") {
        this.timer = setTimeout(() => this.flush(),this.retryMs); this.retryMs = Math.min(60000,this.retryMs * 2);
      }
    } finally {
      this.running = false;
      if (!failed && !this.stopped) {
        if (!this.online()) this.setStatus("Offline");
        else if (!this.store.durable) this.setStatus("Sync Error",this.store.error);
        else if (this.store.pending().length || this.store.pending("notesMeta").length) this.schedule(250);
        else if (this.watchErrors.size) this.setStatus("Sync Error",[...this.watchErrors.values()][0]);
        else this.setStatus(this.readyKinds.size === 2 ? "Synced" : "Syncing");
      }
    }
  }
  stop() {
    this.stopped = true; clearTimeout(this.timer); this.unsubscribe?.();
    for (const fn of this.unsubs) fn(); this.unsubs = [];
    globalThis.window?.removeEventListener("online",this.onlineListener);
    globalThis.window?.removeEventListener("offline",this.offlineListener);
  }
}
