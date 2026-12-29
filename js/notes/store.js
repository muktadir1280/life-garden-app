import { namespaceFor, uuid, seedCategories, makeNote, validateNote, validateCategory, cleanRecord, cloudRecord, conflictCopy, COLORS } from "./model.js";
import { sanitizeHTML } from "./sanitize.js";

const signature = (state) => JSON.stringify({
  notes: [...state.notes].sort((a,b) => a.id.localeCompare(b.id)).map((n) => [cloudRecord(n), n.baseRev || null, !!n.dirty, n.lineage || []]),
  categories: [...state.categories].sort((a,b) => a.id.localeCompare(b.id)).map((c) => [cloudRecord(c,"notesMeta"), c.baseRev || null, !!c.dirty]),
});
export class NotesStore {
  constructor({ storage = globalThis.localStorage, user = null, now = Date.now, sanitize = sanitizeHTML } = {}) {
    this.storage = storage; this.key = namespaceFor(user); this.now = now; this.sanitize = sanitize;
    this.listeners = new Set(); this.notes = []; this.deviceId = uuid(); this.categories = seedCategories(this.deviceId);
    this.durable = true; this.error = ""; this.recoveryRaw = null; this.lastRaw = null; this.destroyed = false;
    try {
      const raw = storage.getItem(this.key);
      if (raw) {
        const data = this.parse(raw);
        this.deviceId = data.deviceId || this.deviceId;
        this.notes = data.notes; this.categories = data.categories;
        this.lastRaw = raw;
      }
    } catch (error) {
      this.durable = false; this.error = "Could not load Notes. Existing storage has NOT been replaced. Export recovery before replacing it.";
      try { this.recoveryRaw = storage.getItem(this.key); } catch { /* blocked storage */ }
    }
    this.onStorage = (event) => {
      if (event.key === this.key && event.newValue && !this.destroyed) {
        try {
          const raw = this.storage.getItem(this.key) || event.newValue;
          if (raw === this.lastRaw) return;
          const incoming = this.parse(raw), redirects = this.merge(incoming);
          this.lastRaw = raw;
          if (signature(this) !== signature(incoming)) this.persist();
          else if (this.recoveryRaw === null) { this.durable = true; this.error = ""; }
          this.emit(redirects.size ? "conflict" : "storage", redirects.values().next().value || null);
        } catch { this.error = "Another tab wrote invalid Notes data. Your current writing is retained."; this.durable = false; this.emit("error"); }
      }
    };
    globalThis.window?.addEventListener("storage", this.onStorage);
  }
  parse(raw) {
    const data = JSON.parse(raw);
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.notes) || !Array.isArray(data.categories) || data.notes.length > 15000 || data.categories.length > 5000) throw new Error("Invalid Notes storage");
    const noteIds = new Set(), categoryIds = new Set();
    data.notes = data.notes.map((n) => {
      validateNote(n); if (noteIds.has(n.id)) throw new Error("Repeated note ID"); noteIds.add(n.id);
      return { ...cloudRecord(n), content: this.sanitize(n.content), lineage: Array.isArray(n.lineage) ? n.lineage.filter((r) => typeof r === "string" && r.length <= 120).slice(-64) : [], baseRev: typeof n.baseRev === "string" ? n.baseRev : null, dirty: n.dirty === true };
    });
    data.categories = data.categories.map((c) => {
      validateCategory(c); if (categoryIds.has(c.id)) throw new Error("Repeated category ID"); categoryIds.add(c.id);
      return { ...cloudRecord(c, "notesMeta"), baseRev: typeof c.baseRev === "string" ? c.baseRev : null, dirty: c.dirty === true };
    });
    if (!categoryIds.has("uncategorized")) data.categories.unshift(seedCategories(this.deviceId)[0]);
    return data;
  }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(reason, focusId = null) { for (const fn of this.listeners) fn({ reason, focusId }); }
  snapshot() { return { schemaVersion: 1, deviceId: this.deviceId, savedAt: this.now(), notes: this.notes, categories: this.categories }; }
  beforeMutation() {
    if (this.recoveryRaw !== null) return new Map();
    try {
      const raw = this.storage.getItem(this.key);
      if (raw && raw !== this.lastRaw) { const redirects = this.merge(this.parse(raw)); this.lastRaw = raw; return redirects; }
    } catch { /* persist reports the actionable storage error */ }
    return new Map();
  }
  merge(data) {
    const redirects = new Map();
    for (const incoming of data.notes) {
      const local = this.get(incoming.id);
      if (!local) { this.notes.push(incoming); continue; }
      if (local.rev === incoming.rev) {
        if (!incoming.dirty) Object.assign(local, incoming);
      } else if (local.baseRev === incoming.rev || local.lineage?.includes(incoming.rev)) {
        // Keep our causal descendant of that revision.
      } else if (incoming.baseRev === local.rev || incoming.lineage?.includes(local.rev) || (!local.dirty && !incoming.dirty)) {
        Object.assign(local, incoming);
      } else {
        let winner;
        if (!incoming.dirty) winner = incoming;
        else if (!local.dirty) winner = local;
        else if ((local.deletedAt !== null) !== (incoming.deletedAt !== null)) winner = local.deletedAt !== null ? local : incoming;
        else winner = local.rev > incoming.rev ? local : incoming;
        const loser = winner === local ? incoming : local;
        if (loser.deletedAt === null) {
          const copy = conflictCopy(loser, this.deviceId, this.now());
          if (!this.get(copy.id)) this.notes.push(copy);
          if (loser === local) redirects.set(local.id,copy.id);
        }
        if (winner === incoming) Object.assign(local,incoming);
      }
    }
    for (const incoming of data.categories) {
      const local = this.categories.find((c) => c.id === incoming.id);
      if (!local) this.categories.push(incoming);
      else if (incoming.rev === local.rev) { if (!incoming.dirty) Object.assign(local, incoming); }
      else if (incoming.deletedAt !== null || (local.deletedAt === null && (incoming.updatedAt > local.updatedAt || (incoming.updatedAt === local.updatedAt && incoming.rev > local.rev)))) Object.assign(local, incoming);
    }
    return redirects;
  }
  persist() {
    try {
      if (this.recoveryRaw !== null) throw new Error("corrupt-storage");
      const raw = JSON.stringify(this.snapshot());
      this.storage.setItem(this.key, raw); this.lastRaw = raw; this.durable = true; this.error = "";
      return true;
    } catch (error) {
      this.durable = false;
      this.error = this.recoveryRaw !== null ? "Existing Notes storage is damaged. Export recovery, then explicitly replace it." : "Storage is full or unavailable. Your writing is still in this open tab, but is NOT saved. Export Notes now. Do not close or refresh this tab.";
      return false;
    }
  }
  retrySave({ replaceCorrupt = false } = {}) {
    if (replaceCorrupt) this.recoveryRaw = null;
    this.persist(); this.emit("save"); return this.durable;
  }
  get(id) { return this.notes.find((n) => n.id === id); }
  active() { return this.notes.filter((n) => n.deletedAt === null); }
  activeCategories() { return this.categories.filter((c) => c.deletedAt === null); }
  categoryName(id) { return this.categories.find((c) => c.id === id && c.deletedAt === null)?.name || "Uncategorized"; }
  create(changes = {}) {
    this.beforeMutation();
    const note = makeNote(this.deviceId, changes, this.now());
    note.content = this.sanitize(note.content);
    if (!this.activeCategories().some((c) => c.id === note.categoryId)) note.categoryId = "uncategorized";
    validateNote(note);
    if (this.get(note.id)) throw new Error("A note with this ID already exists.");
    if (this.active().length >= 5000) throw new Error("The 5,000-note safety limit (including archive) has been reached. Export a backup, then delete unneeded notes before adding more.");
    this.notes.unshift(note); this.persist(); this.emit("create", note.id); return note;
  }
  update(id, changes) {
    const redirects = this.beforeMutation(); const targetId = redirects.get(id) || id; const note = this.get(targetId);
    if (!note || note.deletedAt !== null) return null;
    const allowed = ["title", "content", "categoryId", "color", "pinned", "favorite", "archived"];
    const patch = Object.fromEntries(Object.entries(changes).filter(([k]) => allowed.includes(k)));
    if ("content" in patch) patch.content = this.sanitize(patch.content);
    if ("title" in patch) patch.title = patch.title.slice(0, 200);
    if ("color" in patch && !COLORS.includes(patch.color)) throw new Error("Invalid note color");
    if ("categoryId" in patch && !this.activeCategories().some((c) => c.id === patch.categoryId)) patch.categoryId = "uncategorized";
    if (Object.entries(patch).every(([k, v]) => note[k] === v)) return note;
    const next = { ...note, ...patch, updatedAt: this.now(), rev: uuid(), dirty: true, deviceId: this.deviceId, lineage: [...(note.lineage || []), note.rev].slice(-64) };
    validateNote(next); Object.assign(note, next); this.persist(); this.emit(targetId !== id ? "conflict" : "update", targetId !== id ? targetId : null); return note;
  }
  remove(id) {
    const redirects = this.beforeMutation(); const note = this.get(redirects.get(id) || id);
    if (!note || note.deletedAt !== null) return;
    Object.assign(note, { lineage: [...(note.lineage || []), note.rev].slice(-64), content: "<p><br></p>", title: "Deleted note", deletedAt: this.now(), updatedAt: this.now(), rev: uuid(), dirty: true, deviceId: this.deviceId });
    this.persist(); this.emit("delete");
  }
  duplicate(id) {
    const n = this.get(id); if (!n || n.deletedAt !== null) return null;
    return this.create({ title: `${n.title || "Untitled note"} · copy`.slice(0,200), content: n.content, categoryId: n.categoryId, color: n.color, favorite: n.favorite });
  }
  deleteAll() {
    this.beforeMutation(); const now = this.now();
    for (const n of this.active()) Object.assign(n, { lineage: [...(n.lineage || []), n.rev].slice(-64), content: "<p><br></p>", title: "Deleted note", deletedAt: now, updatedAt: now, rev: uuid(), dirty: true, deviceId: this.deviceId });
    this.persist(); this.emit("delete-all");
  }
  addCategory(name) {
    this.beforeMutation(); name = String(name).trim();
    if (!name || name.length > 60) throw new Error("Use a category name between 1 and 60 characters.");
    if (this.activeCategories().some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new Error("This category already exists.");
    if (this.activeCategories().length >= 100) throw new Error("You can have up to 100 active categories.");
    const c = { schemaVersion:1, id:uuid(), name, updatedAt:this.now(), deletedAt:null, rev:uuid(), deviceId:this.deviceId, baseRev:null, dirty:true };
    this.categories.push(c); this.persist(); this.emit("category"); return c;
  }
  renameCategory(id, name) {
    this.beforeMutation(); const c = this.categories.find((item) => item.id === id && item.deletedAt === null);
    if (!c || id === "uncategorized") throw new Error("Uncategorized is kept as a safe default.");
    name = String(name).trim();
    if (!name || name.length > 60 || this.activeCategories().some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase())) throw new Error("Use a unique category name (1–60 characters).");
    Object.assign(c, { name, updatedAt:this.now(), rev:uuid(), dirty:true, deviceId:this.deviceId });
    this.persist(); this.emit("category");
  }
  deleteCategory(id) {
    this.beforeMutation(); if (id === "uncategorized") throw new Error("Uncategorized cannot be deleted.");
    const c = this.categories.find((item) => item.id === id && item.deletedAt === null); if (!c) return;
    Object.assign(c, { deletedAt:this.now(), updatedAt:this.now(), rev:uuid(), dirty:true, deviceId:this.deviceId });
    this.reconcileCategories(); this.persist(); this.emit("category");
  }
  reconcileCategories() {
    const removed = new Set(this.categories.filter((c) => c.deletedAt !== null).map((c) => c.id));
    for (const note of this.active()) if (removed.has(note.categoryId)) Object.assign(note, { lineage:[...(note.lineage || []),note.rev].slice(-64), categoryId:"uncategorized", updatedAt:this.now(), rev:uuid(), dirty:true, deviceId:this.deviceId });
  }
  pending(kind = "notes") { return (kind === "notes" ? this.notes : this.categories).filter((item) => item.dirty); }
  receiveRemote(kind, records) {
    this.beforeMutation(); let changed = false;
    for (let r of records) {
      if (kind === "notes") { validateNote(r); r = { ...r, content:this.sanitize(r.content) }; }
      else validateCategory(r);
      const list = kind === "notes" ? this.notes : this.categories;
      const local = list.find((item) => item.id === r.id);
      if (!local) { list.push(cleanRecord(r, kind)); changed = true; }
      else if (!local.dirty && local.rev !== r.rev) { Object.assign(local, cleanRecord(r, kind)); changed = true; }
      else if (local.rev === r.rev && local.dirty) { Object.assign(local, cleanRecord(r, kind)); changed = true; }
    }
    if (changed) { if (kind !== "notes") this.reconcileCategories(); this.persist(); this.emit("remote"); }
  }
  completeNote(sent, plan) {
    this.beforeMutation(); const current = this.get(sent.id); if (!current) return;
    let focusId = null;
    if (plan.copy) {
      if (!this.get(plan.copy.id)) this.notes.push(cleanRecord(plan.copy));
      if (sent.deletedAt === null) focusId = plan.copy.id;
    }
    if (current.rev === sent.rev) Object.assign(current, cleanRecord(plan.main));
    else if (plan.main.rev === sent.rev) current.baseRev = sent.rev;
    else if (current.deletedAt === null) {
      const copy = conflictCopy(current, this.deviceId, this.now());
      if (!this.get(copy.id)) this.notes.push(copy);
      focusId = copy.id; Object.assign(current, cleanRecord(plan.main));
    } else {
      if (plan.main.deletedAt === null) {
        const copy = conflictCopy(plan.main, this.deviceId, this.now());
        if (!this.get(copy.id)) this.notes.push(copy);
      }
      current.baseRev = plan.main.rev;
    }
    this.persist(); this.emit(plan.copy ? "conflict" : "synced", focusId);
  }
  completeCategory(sent, remote) {
    this.beforeMutation(); const current = this.categories.find((c) => c.id === sent.id); if (!current) return;
    if (current.rev === sent.rev) Object.assign(current, cleanRecord(remote, "notesMeta"));
    else current.baseRev = remote.rev;
    this.reconcileCategories(); this.persist(); this.emit("synced");
  }
  destroy() { this.destroyed = true; this.listeners.clear(); globalThis.window?.removeEventListener("storage", this.onStorage); }
}
