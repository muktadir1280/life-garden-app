import { NotesStore } from "./store.js";
import {
  COLORS,
  namespaceFor,
  isNotesOwner,
  dateBucket,
  localDate,
} from "./model.js";
import { plainText } from "./sanitize.js";
import { createEditor } from "./editor.js";
import { warmOwnerSdk } from "./offline.js";
import {
  exportBackup,
  validateBackup,
  inspectImport,
  importBackup,
  downloadJSON,
  MAX_BACKUP_BYTES,
} from "./backup.js";
import { subscribeNotesAuth } from "../sync/auth-bridge.js";
import { NotesSync, makeFirestoreTransport } from "../sync/notes-sync.js";
import { icon } from "../ui/icons.js";
import { esc, toast } from "../lib/dom.js";
const dateTime = (ts) =>
  new Date(ts).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const shortDate = (ts) =>
  new Date(ts).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
const words = (text) => (text.trim() ? text.trim().split(/\s+/u).length : 0);
const art = `<svg class="n-notebook-art" viewBox="0 0 220 170" fill="none" aria-hidden="true"><ellipse cx="110" cy="151" rx="70" ry="8" fill="currentColor" opacity=".06"/><path d="M57 31c0-7 5-12 12-12h91a9 9 0 0 1 9 9v108a9 9 0 0 1-9 9H69c-7 0-12-5-12-12V31Z" fill="var(--n-tint)" stroke="currentColor" stroke-width="1.5"/><path d="M73 20v124M87 55h54M87 67h43M87 79h48M87 91h29" stroke="currentColor" stroke-opacity=".28" stroke-width="2" stroke-linecap="round"/><path d="m137 126 35-52 10 7-35 52-12 5 2-12Z" fill="var(--n-paper)" stroke="currentColor" stroke-width="1.5"/><path d="m168 80 10 7" stroke="currentColor"/><path d="M37 70c8-13 12-22 9-34-9 4-14 11-9 25M35 69c-13-4-19-11-20-21 13-1 22 7 20 21ZM36 69v27" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M190 29v10m-5-5h10M30 115v8m-4-4h8" stroke="currentColor" stroke-opacity=".4" stroke-width="1.5" stroke-linecap="round"/></svg>`;

function smallDialog(title, content, extra = "") {
  const dialog = document.createElement("dialog");
  dialog.className = `notes-dialog n-small-dialog ${extra}`;
  dialog.innerHTML = `<form method="dialog"><div class="n-dialog-heading"><h2>${esc(title)}</h2><button class="n-icon-btn" value="cancel" aria-label="Close dialog">${icon("close")}</button></div>${content}</form>`;
  document.body.append(dialog);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close("cancel");
  });
  return dialog;
}
async function confirmAction(title, message, label = "Delete", danger = true) {
  const dialog = smallDialog(
    title,
    `<p class="n-dialog-description">${esc(message)}</p><div class="n-dialog-footer"><button class="n-btn" value="cancel">Cancel</button><button class="n-btn ${danger ? "n-btn-danger" : "n-btn-primary"}" value="confirm">${esc(label)}</button></div>`,
  );
  return new Promise((resolve) => {
    dialog.addEventListener(
      "close",
      () => {
        const yes = dialog.returnValue === "confirm";
        dialog.remove();
        resolve(yes);
      },
      { once: true },
    );
    dialog.showModal();
  });
}

export class NotesView {
  constructor(root) {
    this.root = root;
    this.sessions = new Map();
    this.drafts = new Map();
    this.textCache = new Map();
    this.tab = "all";
    this.category = "all";
    this.query = "";
    this.date = "";
    this.selected = null;
    this.loadedRev = null;
    this.writing = false;
    this.saveState = "saved";
    this.saveTimer = 0;
    this.emergencyDraft = null;
    this.syncStatus = "Local only";
    this.syncError = "";
  }
  async init() {
    this.root.innerHTML = `<div class="n-page-intro"><div><p class="n-eyebrow">YOUR PERSONAL SPACE</p><h1>Notes &amp; reflections<span class="n-heading-dot">.</span></h1><p class="n-intro-copy">Small thoughts. Fresh ideas. A little room to grow.</p></div><button type="button" class="n-btn n-btn-primary n-new-note" data-action="new">${icon("plus")}<span>New note</span></button></div>
      <div class="n-workspace"><aside class="n-sidebar"><div class="n-side-label">MY NOTEBOOK</div><nav class="n-view-tabs" aria-label="Notebook views">${[
        ["all", "notes", "All notes"],
        ["favorites", "star", "Favorites"],
        ["archive", "archive", "Archive"],
      ]
        .map(
          ([id, ic, label]) =>
            `<button type="button" data-tab="${id}">${icon(ic)}<span>${label}</span><b data-count="${id}">0</b></button>`,
        )
        .join(
          "",
        )}</nav><div class="n-category-heading"><span class="n-side-label">CATEGORIES</span><button type="button" class="n-icon-btn" data-action="categories" aria-label="Manage categories">${icon("plus")}</button></div><div class="n-side-categories"></div><button type="button" class="n-manage-categories" data-action="categories">Manage categories ${icon("arrow")}</button><div class="n-offline-card"><strong>Yours. Even offline.</strong><p>Your thoughts stay on this device. Take a backup wherever you go.</p><button type="button" data-action="export">${icon("download")} Export notebook</button></div></aside>
      <div class="n-main"><div class="n-main-heading"><div><h2 data-list-title>All notes</h2><span class="n-note-count"></span></div><div class="n-heading-actions"><span class="n-sync-status" role="status">${icon("lock")}<span>Local only</span></span><details class="n-options"><summary class="n-icon-btn" aria-label="Notebook options" title="Notebook options">${icon("dots")}</summary><div class="n-dropdown"><button type="button" data-action="export">${icon("download")}Export notes</button><button type="button" data-action="import">${icon("upload")}Import notes</button><button type="button" data-action="categories">${icon("folder")}Manage categories</button><button type="button" data-action="retry-sync">${icon("cloud")}Retry sync / save</button><hr><button type="button" data-action="delete-all" class="n-danger-text">${icon("trash")}Delete all notes</button></div></details></div></div>
      <div class="n-storage-warning" role="alert" hidden></div><div class="n-sync-warning" role="alert" hidden></div>
      <div class="n-filter-bar"><label class="n-search">${icon("search")}<input type="search" aria-label="Search notes" placeholder="Search your thoughts…" autocomplete="off"></label><select class="n-filter-category" aria-label="Filter notes by category"><option value="all">All categories</option></select><label class="n-date-filter" title="Filter by last edited date">${icon("calendar")}<input type="date" aria-label="Filter by last edited date"></label><button type="button" class="n-icon-btn n-clear-filters" data-action="clear" aria-label="Clear filters" title="Clear filters" hidden>${icon("close")}</button></div>
      <div class="n-notes-board" aria-live="polite"></div><div class="n-list-foot">${icon("lock")} <span class="n-privacy-copy">A private space, saved on this device.</span></div></div></div>
      <input type="file" class="n-import-file" accept=".json,application/json" hidden>`;
    this.root.addEventListener("click", (event) => this.handleClick(event));
    this.root
      .querySelector("input[type=search]")
      .addEventListener("input", (event) => {
        this.query = event.target.value;
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => this.renderBoard(), 120);
      });
    this.root
      .querySelector(".n-filter-category")
      .addEventListener("change", (event) => {
        this.category = event.target.value;
        this.renderBoard();
      });
    this.root
      .querySelector("input[type=date]")
      .addEventListener("change", (event) => {
        this.date = event.target.value;
        this.renderBoard();
      });
    this.root
      .querySelector(".n-import-file")
      .addEventListener("change", (event) => {
        const file = event.target.files[0];
        event.target.value = "";
        if (file) this.handleImport(file);
      });
    this.removeAuth = subscribeNotesAuth((context) => this.switchAuth(context));
    addEventListener("online", () => {
      if (isNotesOwner(this.context?.user)) warmOwnerSdk(this.context);
    });
    this.viewportListener = () => {
      const viewport = window.visualViewport;
      if (!this.editorDialog?.open || !viewport) return;
      this.editorDialog.classList.toggle(
        "n-editor-compact",
        viewport.height < 500,
      );
      this.editorDialog.style.setProperty(
        "--notes-vvh",
        `${viewport.height}px`,
      );
      this.editorDialog.style.setProperty(
        "--notes-vtop",
        `${viewport.offsetTop}px`,
      );
    };
    window.visualViewport?.addEventListener("resize", this.viewportListener);
    window.visualViewport?.addEventListener("scroll", this.viewportListener);
    addEventListener("beforeunload", (event) => {
      if (
        [...this.sessions.values()].some((s) => !s.durable) ||
        this.emergencyDraft ||
        [...this.drafts.values()].some(Boolean)
      ) {
        event.preventDefault();
        event.returnValue =
          "Unsaved Notes are still in this tab. Export before leaving.";
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (
        document.visibilityState === "hidden" &&
        this.store &&
        !this.store.durable
      )
        this.store.retrySave();
    });
  }
  switchAuth(context) {
    if (this.store) this.drafts.set(this.store.key, this.emergencyDraft);
    this.closeEditor({ exportDraft: false });
    this.unsubscribeStore?.();
    this.sync?.stop();
    if (this.editor) this.editor.setHTML("<p><br></p>");
    this.editorNoteId = null;
    this.loadedContent = null;
    if (this.editorDialog) {
      this.editorDialog.querySelector(".n-note-title").value = "";
      this.editorDialog
        .querySelector(".n-editor-meta select")
        .replaceChildren();
      this.editorDialog.querySelector(".n-editor-dates").textContent = "";
    }
    document
      .querySelectorAll(".notes-dialog:not(.n-editor-dialog)")
      .forEach((dialog) => {
        if (dialog.open) dialog.close("auth-change");
      });
    this.context = context;
    this.user = context?.user || null;
    const key = namespaceFor(this.user);
    if (!this.sessions.has(key))
      this.sessions.set(key, new NotesStore({ user: this.user }));
    this.store = this.sessions.get(key);
    this.emergencyDraft = this.drafts.get(key) || null;
    this.textCache.clear();
    this.category = "all";
    this.syncStatus = "Local only";
    this.syncError = "";
    this.unsubscribeStore = this.store.subscribe(({ reason, focusId }) => {
      if (
        !location.hash.startsWith("#/notes") ||
        (this.editorDialog?.open &&
          ["update", "synced", "remote"].includes(reason))
      )
        this.boardDirty = true;
      else this.renderBoard();
      this.renderStatus();
      if (focusId) this.openNote(focusId);
      else if (this.selected) {
        const note = this.store.get(this.selected);
        if (!note || note.deletedAt !== null) this.closeEditor();
        else
          this.renderEditor(note, !this.writing && this.loadedRev !== note.rev);
      }
      if (reason === "conflict")
        toast("Both versions were kept. A conflict copy is in your notebook.");
    });
    this.sync = null;
    if (isNotesOwner(this.user) && context?.fb && context?.db) {
      try {
        this.sync = new NotesSync({
          store: this.store,
          user: this.user,
          transport: makeFirestoreTransport(context),
          onStatus: (status, error) => {
            this.syncStatus = status;
            this.syncError = error;
            this.renderStatus();
          },
        });
        this.sync.start();
        warmOwnerSdk(context);
      } catch (error) {
        this.syncStatus = "Sync Error";
        this.syncError = error.message;
      }
    }
    this.renderBoard();
    this.renderStatus();
  }
  show() {
    this.boardDirty = false;
    this.renderBoard();
  }
  hide() {
    this.closeEditor();
    this.root.querySelector("details[open]")?.removeAttribute("open");
  }
  text(note) {
    const cached = this.textCache.get(note.id);
    if (!cached || cached.content !== note.content)
      this.textCache.set(note.id, {
        content: note.content,
        text: plainText(note.content),
      });
    return this.textCache.get(note.id).text;
  }
  filtered() {
    const q = this.query.trim().toLocaleLowerCase();
    return this.store
      .active()
      .filter(
        (n) =>
          (this.tab === "archive" ? n.archived : !n.archived) &&
          (this.tab !== "favorites" || n.favorite) &&
          (this.category === "all" ||
            n.categoryId === this.category ||
            (this.category === "uncategorized" &&
              this.store.categoryName(n.categoryId) === "Uncategorized")) &&
          (!this.date || localDate(n.updatedAt) === this.date) &&
          (!q ||
            `${n.title} ${this.text(n)} ${this.store.categoryName(n.categoryId)}`
              .toLocaleLowerCase()
              .includes(q)),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }
  renderBoard() {
    if (!this.store) return;
    if (
      this.category !== "all" &&
      !this.store.activeCategories().some((c) => c.id === this.category)
    )
      this.category = "uncategorized";
    const active = this.store.active(),
      notes = this.filtered();
    const title =
      this.tab === "favorites"
        ? "Favorites"
        : this.tab === "archive"
          ? "Archive"
          : "All notes";
    this.root.querySelector("[data-list-title]").textContent = title;
    this.root.querySelector(".n-note-count").textContent =
      `${notes.length} ${notes.length === 1 ? "note" : "notes"}`;
    for (const button of this.root.querySelectorAll("[data-tab]")) {
      button.classList.toggle("active", button.dataset.tab === this.tab);
      button.setAttribute(
        "aria-current",
        button.dataset.tab === this.tab ? "page" : "false",
      );
      button.querySelector("b").textContent = active.filter((n) =>
        button.dataset.tab === "archive"
          ? n.archived
          : !n.archived && (button.dataset.tab !== "favorites" || n.favorite),
      ).length;
    }
    const categories = this.store.activeCategories();
    this.root.querySelector(".n-side-categories").innerHTML =
      `<button type="button" data-category="all" class="${this.category === "all" ? "active" : ""}"><span class="n-category-dot n-dot-all"></span><span>All categories</span></button>` +
      categories
        .map(
          (c, i) =>
            `<button type="button" data-category="${esc(c.id)}" class="${this.category === c.id ? "active" : ""}"><span class="n-category-dot n-dot-${i % 6}"></span><span>${esc(c.name)}</span><b>${active.filter((n) => n.categoryId === c.id && !n.archived).length || ""}</b></button>`,
        )
        .join("");
    const categorySelect = this.root.querySelector(".n-filter-category");
    categorySelect.innerHTML = `<option value="all">All categories</option>${categories.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}`;
    categorySelect.value = this.category;
    this.root.querySelector(".n-clear-filters").hidden =
      !this.query && !this.date && this.category === "all";
    const board = this.root.querySelector(".n-notes-board");
    if (!notes.length) {
      const filtered = this.query || this.date || this.category !== "all";
      const heading = filtered
        ? "No thoughts found, just yet"
        : this.tab === "favorites"
          ? "Keep your favorites close"
          : this.tab === "archive"
            ? "A little breathing room"
            : "Good things start with a thought";
      const message = filtered
        ? "Try a different search, category, or date. Your other notes are right where you left them."
        : this.tab === "favorites"
          ? "Tap the star on a note to give it a home here."
          : this.tab === "archive"
            ? "Archived notes will rest here. You can bring them back any time."
            : "A moment from today, a plan for tomorrow, or an idea worth keeping. Make this space your own.";
      board.innerHTML = `<div class="n-empty-state">${art}<span class="n-empty-kicker">${filtered ? "LET'S LOOK AGAIN" : "SPACE FOR WHAT MATTERS"}</span><h3>${heading}</h3><p>${message}</p><button type="button" class="n-btn ${filtered ? "" : "n-btn-primary"}" data-action="${filtered ? "clear" : "new"}">${icon(filtered ? "search" : "plus")}${filtered ? "Clear filters" : "Write your first note"}</button>${!filtered && this.tab === "all" ? '<span class="n-empty-hint">Just for you. No perfect words needed.</span>' : ""}</div>`;
    } else {
      const groups = new Map();
      for (const note of notes) {
        const group = note.pinned ? "Pinned" : dateBucket(note.updatedAt);
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(note);
      }
      board.innerHTML = ["Pinned", "Today", "Yesterday", "This Week", "Earlier"]
        .filter((g) => groups.has(g))
        .map(
          (group) =>
            `<section class="n-note-group"><div class="n-group-heading">${group === "Pinned" ? icon("pin") : ""}<h3>${group}</h3><span>${groups.get(group).length}</span></div><div class="n-card-grid">${groups
              .get(group)
              .map((note) => this.card(note))
              .join("")}</div></section>`,
        )
        .join("");
    }
  }
  card(note) {
    const text = this.text(note),
      count = words(text);
    return `<article class="n-note-card n-color-${note.color}"><div class="n-card-top"><span class="n-category-pill"><i></i>${esc(this.store.categoryName(note.categoryId))}</span><div><button type="button" class="n-icon-btn ${note.pinned ? "is-active" : ""}" data-toggle="pinned" data-id="${esc(note.id)}" aria-label="${note.pinned ? "Unpin" : "Pin"} note" aria-pressed="${note.pinned}">${icon("pin")}</button><button type="button" class="n-icon-btn ${note.favorite ? "is-favorite" : ""}" data-toggle="favorite" data-id="${esc(note.id)}" aria-label="${note.favorite ? "Unfavorite" : "Favorite"} note" aria-pressed="${note.favorite}">${icon("star")}</button></div></div><button type="button" class="n-card-open" data-note="${esc(note.id)}"><h3>${esc(note.title || "Untitled note")}</h3><p>${esc(text || "A blank page, full of possibility…")}</p></button>${note.conflictOf ? `<span class="n-conflict-tag">Conflict copy · ${esc(note.deviceId.slice(0, 8))}</span>` : ""}<div class="n-card-footer"><span>${shortDate(note.updatedAt)}</span><span>${count} ${count === 1 ? "word" : "words"}</span></div></article>`;
  }
  renderStatus() {
    if (!this.store) return;
    const status = this.root.querySelector(".n-sync-status");
    status.classList.toggle("n-status-error", this.syncStatus === "Sync Error");
    status.classList.toggle("n-status-syncing", this.syncStatus === "Syncing");
    status.innerHTML = `${icon(isNotesOwner(this.user) ? "cloud" : "lock")}<span>${esc(this.syncStatus)}</span>`;
    status.title =
      this.syncError ||
      (isNotesOwner(this.user)
        ? "Owner-only Firebase sync"
        : "No Notes data is sent to Firebase");
    const warning = this.root.querySelector(".n-storage-warning");
    warning.hidden = this.store.durable && !this.emergencyDraft;
    warning.innerHTML = `<strong>Keep this tab open — there are unsaved changes.</strong><p>${esc(this.emergencyDraft?.message || this.store.error)}</p><div><button type="button" data-action="export">${icon("download")}Export notes now</button><button type="button" data-action="retry-save">Retry saving</button></div>`;
    const syncWarning = this.root.querySelector(".n-sync-warning");
    syncWarning.hidden = !this.syncError;
    syncWarning.textContent = this.syncError
      ? `Cloud sync: ${this.syncError} Your local notes are kept.`
      : "";
    this.root.querySelector(".n-privacy-copy").textContent = isNotesOwner(
      this.user,
    )
      ? "Owner workspace · local-first, privately synced to your Firebase."
      : "A private space, saved on this device. No cloud upload.";
    if (this.editorDialog) {
      const saved = this.editorDialog.querySelector(".n-editor-save-status");
      const hasError = !!this.emergencyDraft || !this.store.durable;
      const isSaving = !hasError && this.saveState === "saving";
      let label;
      if (hasError) label = "Not saved · export now";
      else if (isSaving) label = "Saving…";
      else if (this.syncStatus === "Local only") label = "Saved";
      else if (this.syncStatus === "Synced") label = "Saved · Synced";
      else if (this.syncStatus === "Syncing") label = "Saved · Syncing…";
      else if (this.syncStatus === "Offline") label = "Saved · Offline";
      else label = "Saved locally · Sync error";
      saved.textContent = label;
      saved.classList.toggle(
        "n-danger-text",
        hasError || (!isSaving && this.syncStatus === "Sync Error"),
      );
      saved.classList.toggle("n-status-saving", isSaving);
      saved.classList.toggle(
        "n-status-saved",
        !hasError && !isSaving && this.syncStatus !== "Sync Error",
      );
      const banner = this.editorDialog.querySelector(".n-editor-warning");
      banner.hidden = this.store.durable && !this.emergencyDraft;
      banner.innerHTML = `Not saved permanently. Keep this tab open. <button type="button" data-editor-action="export">Export current writing</button>`;
    }
  }
  async handleClick(event) {
    const tab = event.target.closest("[data-tab]");
    if (tab) {
      this.tab = tab.dataset.tab;
      this.renderBoard();
      return;
    }
    const cat = event.target.closest("[data-category]");
    if (cat) {
      this.category = cat.dataset.category;
      this.renderBoard();
      return;
    }
    const toggle = event.target.closest("[data-toggle]");
    if (toggle) {
      const note = this.store.get(toggle.dataset.id);
      if (note)
        this.store.update(note.id, {
          [toggle.dataset.toggle]: !note[toggle.dataset.toggle],
        });
      return;
    }
    const note = event.target.closest("[data-note]");
    if (note) return this.openNote(note.dataset.note);
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (!action) return;
    this.root.querySelector("details[open]")?.removeAttribute("open");
    try {
      if (action === "new") {
        this.tab = "all";
        this.store.create({
          categoryId: this.category === "all" ? "personal" : this.category,
        });
      }
      if (action === "clear") {
        this.query = this.date = "";
        this.category = "all";
        this.root.querySelector("input[type=search]").value = "";
        this.root.querySelector("input[type=date]").value = "";
        this.renderBoard();
      }
      if (action === "export") this.exportNotes();
      if (action === "import")
        this.root.querySelector(".n-import-file").click();
      if (action === "categories") this.manageCategories();
      if (action === "retry-save" || action === "retry-sync") {
        if (
          this.store.recoveryRaw !== null &&
          !(await confirmAction(
            "Replace damaged Notes storage?",
            "Export the recovery file first. This replaces only this workspace's damaged Notes key with the notes currently shown. Garden and Finance are not touched.",
            "Replace Notes storage",
          ))
        )
          return;
        this.store.retrySave({
          replaceCorrupt: this.store.recoveryRaw !== null,
        });
        if (
          action === "retry-sync" &&
          isNotesOwner(this.user) &&
          this.context?.fb
        )
          this.switchAuth(this.context);
        else this.sync?.schedule(50);
        this.renderStatus();
      }
      if (
        action === "delete-all" &&
        isNotesOwner(this.user) &&
        navigator.onLine !== false &&
        this.sync &&
        this.sync.readyKinds.size < 2
      ) {
        toast(
          "Wait for the initial cloud sync before deleting all notes. Your local notes are kept.",
        );
        return;
      }
      if (
        action === "delete-all" &&
        (await confirmAction(
          "Delete all notes?",
          `All notes currently on this device in this workspace, including favorites and archived notes, will be deleted. Export a Notes backup first. ${isNotesOwner(this.user) && navigator.onLine === false ? "You are offline: unseen notes on another device cannot be deleted until they are downloaded. " : ""}Owner deletions sync to Firebase when online; concurrent edits are preserved as conflict copies. Garden, Finance, categories and other users are not affected.`,
          "Delete all notes",
        ))
      ) {
        this.store.deleteAll();
        this.closeEditor();
        toast("Notes deleted. Other app data is untouched.");
      }
    } catch (error) {
      toast(error.message);
    }
  }
  exportNotes() {
    const backup = exportBackup(this.store);
    if (this.emergencyDraft) backup.emergencyDraft = this.emergencyDraft;
    if (this.store.recoveryRaw !== null)
      backup.damagedStorageRecovery = this.store.recoveryRaw;
    downloadJSON(backup);
    toast("Notes backup downloaded. Keep it somewhere safe.");
  }
  async handleImport(file) {
    try {
      if (file.size > MAX_BACKUP_BYTES)
        throw new Error("Choose a Notes backup smaller than 12 MB.");
      const backup = validateBackup(await file.text()),
        report = inspectImport(this.store, backup);
      const dialog = smallDialog(
        "Bring your notes home",
        `<p class="n-dialog-description">${report.total} notes and ${backup.categories.length} categories found. ${report.duplicates} duplicate${report.duplicates === 1 ? "" : "s"} detected by ID or content fingerprint. Existing notes will never be overwritten.</p><fieldset class="n-import-policies"><legend>When a duplicate is found</legend><label><input type="radio" name="policy" value="skip" checked> Skip duplicate notes</label><label><input type="radio" name="policy" value="copy"> Import as a separate copy</label></fieldset><div class="n-dialog-footer"><button class="n-btn" value="cancel">Cancel</button><button class="n-btn n-btn-primary" value="import">Import notes</button></div>`,
      );
      const targetStore = this.store;
      dialog.addEventListener(
        "close",
        () => {
          try {
            if (dialog.returnValue === "import") {
              const result = importBackup(
                targetStore,
                backup,
                dialog.querySelector("input[name=policy]:checked").value,
              );
              toast(
                `${result.imported} imported · ${result.skipped} skipped · ${result.copied} copies${result.saved ? "" : " · NOT saved — export now"}`,
              );
            }
          } catch (error) {
            toast(error.message);
          } finally {
            dialog.remove();
          }
        },
        { once: true },
      );
      dialog.showModal();
    } catch (error) {
      toast(`Import stopped: ${error.message}`);
    }
  }
  manageCategories() {
    const dialog = smallDialog(
      "Make room for every idea",
      `<p class="n-dialog-description">Create, rename or remove categories. Removing a category moves its notes to Uncategorized — it never deletes them.</p><div class="n-category-manager"></div><div class="n-add-category"><input class="n-text-input" maxlength="60" placeholder="New category name" aria-label="New category name"><button type="button" class="n-btn n-btn-primary" data-category-action="add">${icon("plus")}Add</button></div><p class="n-category-error" role="alert"></p><div class="n-dialog-footer"><button class="n-btn" value="done">Done</button></div>`,
    );
    const store = this.store;
    const render = () => {
      dialog.querySelector(".n-category-manager").innerHTML = store
        .activeCategories()
        .map(
          (c) =>
            `<div class="n-category-row" data-category-id="${esc(c.id)}"><input class="n-text-input" aria-label="Rename ${esc(c.name)}" maxlength="60" value="${esc(c.name)}" ${c.id === "uncategorized" ? "disabled" : ""}>${c.id === "uncategorized" ? '<span class="n-fixed-label">Default</span>' : `<button type="button" class="n-icon-btn" data-category-action="rename" aria-label="Save category name">${icon("checkin")}</button><button type="button" class="n-icon-btn n-danger-text" data-category-action="delete" aria-label="Delete ${esc(c.name)} category">${icon("trash")}</button>`}</div>`,
        )
        .join("");
    };
    dialog.addEventListener("click", async (event) => {
      const action = event.target.closest("[data-category-action]")?.dataset
        .categoryAction;
      if (!action) return;
      try {
        if (action === "add") {
          const input = dialog.querySelector(".n-add-category input");
          store.addCategory(input.value);
          input.value = "";
        }
        const row = event.target.closest("[data-category-id]");
        if (action === "rename")
          store.renameCategory(
            row.dataset.categoryId,
            row.querySelector("input").value,
          );
        if (
          action === "delete" &&
          (await confirmAction(
            "Remove this category?",
            "Its notes will move to Uncategorized. No notes will be deleted.",
            "Remove category",
          ))
        )
          store.deleteCategory(row.dataset.categoryId);
        dialog.querySelector(".n-category-error").textContent = "";
        render();
      } catch (error) {
        dialog.querySelector(".n-category-error").textContent = error.message;
      }
    });
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    render();
    dialog.showModal();
  }
  async ensureEditor() {
    if (this.editorReady) return this.editorReady;
    const dialog = document.createElement("dialog");
    dialog.className = "notes-dialog n-editor-dialog";
    dialog.setAttribute("aria-label", "Note editor");
    const formatButtons = [
      ["bold", "B", "Bold"],
      ["italic", "I", "Italic"],
      ["underline", "U", "Underline"],
      ["strike", "S", "Strikethrough"],
    ]
      .map(
        ([format, label, title]) =>
          `<button type="button" data-format="${format}" aria-label="${title}" title="${title}" class="n-format-${format}">${label}</button>`,
      )
      .join("");
    dialog.innerHTML = `<div class="n-editor-shell"><header class="n-editor-header"><button type="button" class="n-icon-btn" data-editor-action="close" aria-label="Back to notes">${icon("back")}</button><span class="n-editor-save-status" role="status">Saved</span><div class="n-editor-quick-actions"><button type="button" class="n-icon-btn" data-editor-action="pinned" aria-label="Pin note" title="Pin / unpin">${icon("pin")}</button><button type="button" class="n-icon-btn" data-editor-action="favorite" aria-label="Favorite note" title="Favorite / unfavorite">${icon("star")}</button><details class="n-options"><summary class="n-icon-btn" aria-label="Note options" title="Note options">${icon("dots")}</summary><div class="n-dropdown"><button type="button" data-editor-action="duplicate">${icon("copy")}Duplicate note</button><button type="button" data-editor-action="copy">${icon("copy")}Copy note</button><button type="button" data-editor-action="archive">${icon("archive")}<span class="n-archive-label">Archive note</span></button><button type="button" data-editor-action="export">${icon("download")}Export notebook</button><hr><button type="button" data-editor-action="delete" class="n-danger-text">${icon("trash")}Delete note</button></div></details><button type="button" class="n-btn n-editor-done" data-editor-action="close">Done</button></div></header><div class="n-editor-warning" role="alert" hidden></div><div class="n-editor-meta"><label><span class="n-sr-only">Note category</span>${icon("folder")}<select aria-label="Note category"></select>${icon("chevron")}</label><div class="n-color-picker" role="group" aria-label="Note color">${COLORS.map((color) => `<button type="button" data-color="${color}" class="n-color-${color}" aria-label="${color} note color" title="${color}"></button>`).join("")}</div></div><input class="n-note-title" aria-label="Note title" maxlength="200" placeholder="Untitled note"><div class="n-editor-dates"></div><div class="n-format-toolbar" role="toolbar" aria-label="Text formatting">${formatButtons}<span class="n-toolbar-separator"></span><button type="button" data-format="header" data-value="2" aria-label="Heading" title="Heading">H<span>2</span></button><button type="button" data-format="list" data-value="bullet" aria-label="Bullet list" title="Bullet list">${icon("bullet")}</button><button type="button" data-format="list" data-value="ordered" aria-label="Numbered list" title="Numbered list">${icon("numbered")}</button><button type="button" data-format="list" data-value="unchecked" aria-label="Interactive checklist" title="Checklist">${icon("checklist")}</button><span class="n-toolbar-separator"></span><button type="button" data-history="undo" aria-label="Undo" title="Undo">${icon("undo")}</button><button type="button" data-history="redo" aria-label="Redo" title="Redo">${icon("redo")}</button></div><div class="n-editor-content"></div><footer class="n-editor-footer"><span class="n-word-count"></span><span>Let your thoughts take root.</span></footer></div>`;
    document.body.append(dialog);
    this.editorDialog = dialog;
    dialog.addEventListener("close", () => {
      if (dialog.open) return;
      document.body.classList.remove("notes-editor-open");
      this.selected = null;
      this.loadedRev = null;
      if (
        this.boardDirty &&
        this.store &&
        location.hash.startsWith("#/notes")
      ) {
        this.boardDirty = false;
        this.renderBoard();
      }
    });
    dialog.addEventListener("click", async (event) => {
      const color = event.target.closest("[data-color]")?.dataset.color;
      if (color && this.selected) {
        dialog.dataset.noteColor = color;
        for (const button of dialog.querySelectorAll("[data-color]"))
          button.setAttribute(
            "aria-pressed",
            String(button.dataset.color === color),
          );
        this.write({ color });
        return;
      }
      const action = event.target.closest("[data-editor-action]")?.dataset
        .editorAction;
      if (!action) return;
      dialog.querySelector("details[open]")?.removeAttribute("open");
      if (action === "close") {
        this.closeEditor();
        return;
      }
      const note = this.store.get(this.selected);
      if (!note) return;
      try {
        if (["pinned", "favorite"].includes(action))
          this.write({ [action]: !note[action] });
        if (action === "duplicate") this.store.duplicate(note.id);
        if (action === "archive") {
          this.store.update(note.id, { archived: !note.archived });
          toast(
            note.archived ? "Note archived" : "Note returned to your notebook",
          );
          this.closeEditor();
        }
        if (
          action === "delete" &&
          (await confirmAction(
            "Delete this note?",
            "This cannot be undone. Export a backup first if you want to keep a copy. Owner deletions will also sync to Firebase.",
            "Delete note",
          ))
        ) {
          this.store.remove(note.id);
          this.closeEditor();
          toast("Note deleted");
        }
        if (action === "export") this.exportNotes();
        if (action === "copy") {
          const text = `${note.title || "Untitled note"}\n\n${this.text(note)}`;
          try {
            await navigator.clipboard.writeText(text);
            toast("Note copied");
          } catch {
            const copyDialog = smallDialog(
              "Copy your note",
              `<p class="n-dialog-description">Clipboard access is unavailable. Select and copy the text below.</p><textarea class="n-copy-fallback" readonly aria-label="Note text to copy">${esc(text)}</textarea><div class="n-dialog-footer"><button class="n-btn" value="done">Done</button></div>`,
            );
            copyDialog.addEventListener("close", () => copyDialog.remove(), {
              once: true,
            });
            copyDialog.showModal();
            copyDialog.querySelector("textarea").select();
          }
        }
      } catch (error) {
        toast(error.message);
      }
    });
    dialog
      .querySelector(".n-note-title")
      .addEventListener("input", (event) =>
        this.write({ title: event.target.value }),
      );
    dialog
      .querySelector(".n-editor-meta select")
      .addEventListener("change", (event) =>
        this.write({ categoryId: event.target.value }),
      );
    this.editorReady = createEditor(
      dialog.querySelector(".n-editor-content"),
      dialog.querySelector(".n-format-toolbar"),
      (content) => {
        this.emergencyDraft = null;
        this.write({ content });
      },
      (error, text) => {
        this.emergencyDraft = {
          noteId: this.selected,
          message: error.message,
          text,
          recordedAt: new Date().toISOString(),
        };
        this.renderStatus();
        toast(error.message);
      },
    )
      .then((editor) => {
        this.editor = editor;
        return editor;
      })
      .catch((error) => {
        this.editorReady = null;
        dialog.remove();
        this.editorDialog = null;
        throw error;
      });
    return this.editorReady;
  }
  write(patch) {
    if (!this.selected) return;
    clearTimeout(this.saveTimer);
    try {
      this.writing = true;
      const note = this.store.update(this.selected, patch);
      if (note) {
        this.loadedRev = note.rev;
        this.loadedContent = note.content;
      }
      if (this.store.durable && !this.emergencyDraft) {
        this.saveState = "saving";
        this.saveTimer = window.setTimeout(() => {
          this.saveState = "saved";
          this.renderStatus();
        }, 550);
      } else {
        this.saveState = "error";
      }
    } catch (error) {
      this.saveState = "error";
      this.emergencyDraft = {
        noteId: this.selected,
        message: error.message,
        text: this.editor?.text() || "",
        title: this.editorDialog?.querySelector(".n-note-title").value,
      };
      toast(error.message);
    } finally {
      this.writing = false;
      this.renderStatus();
    }
  }
  async openNote(id) {
    if (!location.hash.startsWith("#/notes")) return;
    const store = this.store,
      note = store.get(id);
    if (!note || note.deletedAt !== null) return;
    try {
      clearTimeout(this.saveTimer);
      this.saveState = "saved";
      this.selected = id;
      await this.ensureEditor();
      if (
        this.store !== store ||
        this.selected !== id ||
        !location.hash.startsWith("#/notes")
      )
        return;
      this.renderEditor(store.get(id), true);
      if (!this.editorDialog.open) this.editorDialog.showModal();
      document.body.classList.add("notes-editor-open");
      this.viewportListener();
      this.renderStatus();
    } catch (error) {
      toast(error.message);
    }
  }
  renderEditor(note, replace = false) {
    if (!this.editorDialog || !note) return;
    const d = this.editorDialog;
    if (replace && this.editor) {
      d.querySelector(".n-note-title").value = note.title;
      if (this.editorNoteId !== note.id || this.loadedContent !== note.content)
        this.editor.setHTML(note.content);
      this.editorNoteId = note.id;
      this.loadedContent = note.content;
      this.loadedRev = note.rev;
    }
    d.dataset.noteColor = note.color;
    const select = d.querySelector(".n-editor-meta select");
    select.innerHTML = this.store
      .activeCategories()
      .map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`)
      .join("");
    select.value = note.categoryId;
    d.querySelector(".n-editor-dates").textContent =
      `Created ${dateTime(note.createdAt)} · Edited ${dateTime(note.updatedAt)}${note.conflictOf ? ` · Conflict saved ${dateTime(note.conflictAt)} · Device ${note.deviceId.slice(0, 12)}` : ""}`;
    for (const action of ["pinned", "favorite"]) {
      const b = d.querySelector(`[data-editor-action=${action}]`);
      b.classList.toggle(
        action === "favorite" ? "is-favorite" : "is-active",
        note[action],
      );
      b.setAttribute("aria-pressed", String(note[action]));
    }
    d.querySelector(".n-archive-label").textContent = note.archived
      ? "Unarchive note"
      : "Archive note";
    for (const button of d.querySelectorAll("[data-color]"))
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.color === note.color),
      );
    d.querySelector(".n-word-count").textContent =
      `${words(this.text(note))} words`;
  }
  closeEditor({ exportDraft = true } = {}) {
    clearTimeout(this.saveTimer);
    this.saveState = "saved";
    if (exportDraft && this.emergencyDraft && this.editorDialog?.open) {
      this.exportNotes();
      toast("Unsaved draft included in emergencyDraft in your Notes export.");
    }
    if (this.editorDialog?.open) this.editorDialog.close();
    this.selected = null;
    this.loadedRev = null;
    document.body.classList.remove("notes-editor-open");
    if (this.boardDirty && this.store && location.hash.startsWith("#/notes")) {
      this.boardDirty = false;
      this.renderBoard();
    }
  }
}
