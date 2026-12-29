import { validateNote, validateCategory, cloudRecord, contentHash, contentIdentity, uuid } from "./model.js";
import { sanitizeHTML } from "./sanitize.js";
export const BACKUP_APP = "life-garden-notes";
export const MAX_BACKUP_BYTES = 12 * 1024 * 1024;
export function exportBackup(store) {
  return { app: BACKUP_APP, version: 1, exportedAt: new Date().toISOString(), notes: store.active().map((n) => ({ ...cloudRecord(n), contentHash:contentHash(n) })), categories: store.activeCategories().map((c) => cloudRecord(c,"notesMeta")) };
}
export function validateBackup(raw) {
  if (typeof raw !== "string" || new TextEncoder().encode(raw).byteLength > MAX_BACKUP_BYTES) throw new Error("Choose a Notes JSON backup smaller than 12 MB.");
  let data; try { data = JSON.parse(raw); } catch { throw new Error("This is not valid JSON."); }
  if (!data || data.app !== BACKUP_APP || data.version !== 1 || !Array.isArray(data.notes) || !Array.isArray(data.categories) || data.notes.length > 5000 || data.categories.length > 100) throw new Error("Unsupported Notes backup. Garden and Finance backups are separate.");
  const ids = new Set(), cats = new Set();
  const categories = data.categories.map((c) => { validateCategory(c); if (cats.has(c.id) || c.deletedAt !== null) throw new Error("Repeated or deleted category in backup."); cats.add(c.id); return cloudRecord(c,"notesMeta"); });
  const notes = data.notes.map((n) => {
    validateNote(n); if (ids.has(n.id) || n.deletedAt !== null) throw new Error("Repeated or deleted note in backup."); ids.add(n.id);
    const safe = { ...cloudRecord(n), content:sanitizeHTML(n.content) };
    if (n.contentHash !== undefined && (typeof n.contentHash !== "string" || n.contentHash !== contentHash(safe))) throw new Error("A note's content fingerprint does not match. The backup may be damaged or unsafe.");
    return safe;
  });
  return { categories, notes };
}
export function duplicateOf(store, note) {
  const id = store.get(note.id); if (id) return id;
  const hash = contentHash(note), identity = contentIdentity(note);
  return store.active().find((n) => contentHash(n) === hash && contentIdentity(n) === identity) || null;
}
export function inspectImport(store, backup) {
  const seen = new Set(store.active().map((n) => `${contentHash(n)}:${contentIdentity(n)}`));
  const ids = new Set(store.notes.map((n) => n.id)); let duplicates = 0;
  for (const n of backup.notes) {
    const identity = `${contentHash(n)}:${contentIdentity(n)}`;
    if (ids.has(n.id) || seen.has(identity)) duplicates++;
    ids.add(n.id); seen.add(identity);
  }
  return { total:backup.notes.length, duplicates };
}
export function importBackup(store, backup, policy = "skip") {
  if (!["skip","copy"].includes(policy)) throw new Error("Choose Skip duplicates or Import as copy.");
  // Revalidate the whole batch before touching existing data.
  backup = validateBackup(JSON.stringify({ app:BACKUP_APP, version:1, ...backup }));
  if (store.active().length + backup.notes.length > 5000) throw new Error("Import would exceed the 5,000 active-note safety limit.");
  store.beforeMutation(); const categoryMap = new Map();
  const notes = [], categories = []; let skipped = 0, copied = 0;
  for (const c of backup.categories) {
    const same = [...store.activeCategories(), ...categories].find((existing) => existing.name.toLowerCase() === c.name.toLowerCase());
    if (same) categoryMap.set(c.id,same.id);
    else {
      const id = store.categories.some((existing) => existing.id === c.id) ? uuid() : c.id;
      categoryMap.set(c.id,id); categories.push({ ...c,id,rev:uuid(),deviceId:store.deviceId,updatedAt:store.now(),baseRev:null,dirty:true });
    }
  }
  if (store.activeCategories().length + categories.length > 100) throw new Error("Import would exceed the 100-category safety limit.");
  for (const n of backup.notes) {
    const duplicate = duplicateOf(store,n) || notes.find((item) => item.id === n.id || (contentHash(item) === contentHash(n) && contentIdentity(item) === contentIdentity(n)));
    if (duplicate && policy === "skip") { skipped++; continue; }
    if (duplicate) copied++;
    notes.push({ ...n, id:duplicate ? uuid() : n.id, title:duplicate ? `${n.title || "Untitled note"} · imported copy`.slice(0,200) : n.title, categoryId:categoryMap.get(n.categoryId) || "uncategorized", rev:uuid(),baseRev:null,dirty:true });
  }
  store.categories.push(...categories); store.notes.push(...notes); store.persist(); store.emit("import");
  return { imported:notes.length,skipped,copied,saved:store.durable };
}
export function downloadJSON(data, filename = `life-garden-notes-${new Date().toISOString().slice(0,10)}.json`) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], { type:"application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
}
