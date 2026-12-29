/* Notes has its own registry: deliberately NOT part of Garden reset/backup keys. */
export const NOTES_KEY = "plg-notes-v1";
export const OWNER_UID = "2objjlAT4WXdSSaZubwAm2EtuMi2";
export const OWNER_EMAIL = "muktadirrahmansabil@gmail.com";
export const COLORS = ["default", "sage", "sand", "rose", "lavender", "sky"];
export const DEFAULT_CATEGORIES = ["Personal", "Journal", "Ideas", "Study", "To-do", "Others"];
export const MAX_CONTENT = 200000;
export const uuid = () => globalThis.crypto?.randomUUID?.() || `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
export const namespaceFor = (user) => user?.uid ? `${NOTES_KEY}:u:${user.uid}` : NOTES_KEY;
export const isNotesOwner = (user) => !!user && user.uid === OWNER_UID && user.email === OWNER_EMAIL && user.emailVerified === true;
export const safeId = (value) => typeof value === "string" && /^[a-zA-Z0-9_-]{1,120}$/.test(value);
const num = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
export function validateNote(n) {
  if (!n || n.schemaVersion !== 1 || typeof n !== "object" || !safeId(n.id) || typeof n.title !== "string" || n.title.length > 200 || typeof n.content !== "string" || n.content.length > MAX_CONTENT || !safeId(n.categoryId) || !COLORS.includes(n.color) || !["pinned", "favorite", "archived"].every((k) => typeof n[k] === "boolean") || !num(n.createdAt) || !num(n.updatedAt) || !(n.deletedAt === null || num(n.deletedAt)) || !safeId(n.rev) || typeof n.deviceId !== "string" || !n.deviceId || n.deviceId.length > 120 || !(n.conflictOf === null || safeId(n.conflictOf)) || !(n.conflictAt === null || num(n.conflictAt))) throw new Error("Invalid note structure, value or size.");
  return n;
}
export function validateCategory(c) {
  if (!c || c.schemaVersion !== 1 || !safeId(c.id) || typeof c.name !== "string" || !c.name.trim() || c.name.length > 60 || !num(c.updatedAt) || !(c.deletedAt === null || num(c.deletedAt)) || !safeId(c.rev) || typeof c.deviceId !== "string" || !c.deviceId || c.deviceId.length > 120) throw new Error("Invalid category structure.");
  return c;
}
export function seedCategories(deviceId) {
  return ["Uncategorized", ...DEFAULT_CATEGORIES].map((name) => {
    const id = name.toLowerCase();
    return { schemaVersion: 1, id, name, updatedAt: 0, deletedAt: null, rev: `seed-${id}`, deviceId, baseRev: null, dirty: true };
  });
}
export function makeNote(deviceId, changes = {}, now = Date.now()) {
  return { schemaVersion: 1, id: uuid(), title: "", content: "<p><br></p>", categoryId: "personal", color: "default", pinned: false, favorite: false, archived: false, createdAt: now, updatedAt: now, deletedAt: null, rev: uuid(), deviceId, conflictOf: null, conflictAt: null, lineage: [], baseRev: null, dirty: true, ...changes };
}
export const NOTE_FIELDS = ["schemaVersion", "id", "title", "content", "categoryId", "color", "pinned", "favorite", "archived", "createdAt", "updatedAt", "deletedAt", "rev", "deviceId", "conflictOf", "conflictAt"];
export const CATEGORY_FIELDS = ["schemaVersion", "id", "name", "updatedAt", "deletedAt", "rev", "deviceId"];
export const cloudRecord = (record, kind = "notes") => Object.fromEntries((kind === "notes" ? NOTE_FIELDS : CATEGORY_FIELDS).map((k) => [k, record[k]]));
export const cleanRecord = (record, kind = "notes") => ({ ...cloudRecord(record, kind), dirty: false, baseRev: record.rev, ...(kind === "notes" ? { lineage: [] } : {}) });
export const contentIdentity = (n) => JSON.stringify([n.title, n.content]);
/* Non-security fingerprint. Equality is ALWAYS checked too, so collisions do not skip data. */
export function contentHash(note) {
  let hash = 2166136261;
  for (const char of contentIdentity(note)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
  return `fnv1a32:${hash.toString(16).padStart(8, "0")}`;
}
const equalNote = (a, b) => ["title", "content", "categoryId", "color", "pinned", "favorite", "archived", "deletedAt"].every((k) => a[k] === b[k]);
export const conflictId = (n) => `conflict_${n.id.slice(0, 40)}_${n.rev.slice(0, 60)}`;
export function conflictCopy(note, deviceId, now = Date.now()) {
  return { ...note, id: conflictId(note), title: `${note.title || "Untitled note"} · conflict copy`.slice(0, 200), deletedAt: null, archived: false, pinned: false, updatedAt: note.updatedAt, rev: `copy_${note.rev}`.slice(0, 120), deviceId: note.deviceId || deviceId, conflictOf: note.conflictOf || note.id, conflictAt: now, lineage: [], baseRev: null, dirty: true };
}
/* Pure transaction plan: revisions, not device clocks, decide causality. */
export function planNoteSync(local, remote, deviceId, now = Date.now()) {
  if (!remote) return { main: cloudRecord(local), write: true, copy: null };
  if (remote.rev === local.rev || equalNote(local, remote) || (remote.deletedAt !== null && local.deletedAt !== null)) return { main: cloudRecord(remote), write: false, copy: null };
  if (remote.deletedAt === null && remote.rev === local.baseRev) return { main: cloudRecord(local), write: true, copy: null };
  if (local.deletedAt !== null && remote.deletedAt === null) return { main: cloudRecord(local), write: true, copy: conflictCopy(remote, deviceId, now) };
  return { main: cloudRecord(remote), write: false, copy: conflictCopy(local, deviceId, now) };
}
export function dateBucket(timestamp, now = new Date()) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const date = new Date(timestamp);
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((day - start) / 86400000);
  const weekStart = new Date(day);
  weekStart.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : start >= weekStart ? "This Week" : "Earlier";
}
export const localDate = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
