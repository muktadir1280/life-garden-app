import { initBottomNav } from "../ui/bottom-nav.js";
initBottomNav();
const updateNotesBody = () => document.body.classList.toggle("notes-route",location.hash.startsWith("#/notes"));
updateNotesBody();
addEventListener("hashchange",updateNotesBody);
let view = null, loading = null;
export async function openNotes() {
  if (!location.hash.startsWith("#/notes")) return;
  const root = document.getElementById("view-notes");
  root.setAttribute("aria-busy","true");
  try {
    if (!view) {
      loading ||= import("./ui.js").then(async ({ NotesView }) => { view = new NotesView(root); await view.init(); return view; }).catch((error) => { loading = null; view = null; throw error; });
      await loading;
    }
    view.show();
  } catch (error) {
    root.replaceChildren(); const box = document.createElement("div"); box.className = "notes-load-error";
    const title = document.createElement("h1"); title.textContent = "Your notebook needs a moment";
    const message = document.createElement("p"); message.textContent = error.message;
    const retry = document.createElement("button"); retry.className = "n-btn n-btn-primary"; retry.textContent = "Try again"; retry.onclick = openNotes;
    box.append(title,message,retry); root.append(box);
  } finally { root.removeAttribute("aria-busy"); }
}
addEventListener("hashchange",() => {
  if (location.hash.startsWith("#/notes")) openNotes();
  else view?.hide();
});
if (location.hash.startsWith("#/notes")) openNotes();
