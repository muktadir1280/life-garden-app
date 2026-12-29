import { sanitizeHTML } from "./sanitize.js";
import { MAX_CONTENT } from "./model.js";
let loading;
function loadQuill() {
  if (window.Quill) return Promise.resolve(window.Quill);
  return loading ||= new Promise((resolve,reject) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = new URL("../vendor/quill.core.css",import.meta.url).href; document.head.append(css);
    const script = document.createElement("script"); script.src = new URL("../vendor/quill.js",import.meta.url).href;
    script.onload = () => resolve(window.Quill);
    script.onerror = () => { loading = null; script.remove(); reject(new Error("The editor could not load. Reopen Notes, or reconnect once to cache the offline files.")); };
    document.head.append(script);
  });
}
export async function createEditor(container, toolbar, onChange, onError) {
  const Quill = await loadQuill();
  const quill = new Quill(container,{ theme:null,placeholder:"A little space for what's on your mind…",formats:["bold","italic","underline","strike","header","list","blockquote","indent"], modules:{toolbar:false,history:{delay:600,maxStack:80,userOnly:true}} });
  const Delta = Quill.import("delta"); let loadingContent = false, lastRange = {index:0,length:0};
  quill.root.setAttribute("aria-label","Note content"); quill.root.setAttribute("role","textbox"); quill.root.setAttribute("aria-multiline","true");
  const changed = (_delta,_old,source) => {
    if (loadingContent || source === "silent") return;
    try {
      const content = sanitizeHTML(quill.root.innerHTML);
      if (content.length > MAX_CONTENT) throw new Error("This note is too large (200,000 HTML characters). Export your current draft before shortening it.");
      onChange(content,quill.getText());
    } catch (error) { onError(error,quill.getText()); }
    updateButtons();
  };
  quill.on("text-change",changed);
  function decorateChecklists() {
    for (const item of quill.root.querySelectorAll("li")) {
      const ui = item.querySelector(":scope > .ql-ui"); if (!ui) continue;
      const type = item.getAttribute("data-list"), isCheck = ["checked","unchecked"].includes(type);
      if (isCheck) {
        const attrs = {role:"checkbox",tabindex:"0","aria-checked":String(type === "checked"),"aria-label":type === "checked" ? "Mark item incomplete" : "Mark item complete"};
        for (const [key,value] of Object.entries(attrs)) if (ui.getAttribute(key) !== value) ui.setAttribute(key,value);
      } else for (const key of ["role","tabindex","aria-checked","aria-label"]) if (ui.hasAttribute(key)) ui.removeAttribute(key);
    }
  }
  function updateButtons() {
    // getFormat() with no arguments focuses Quill. Never steal focus from title/category.
    const range = quill.getSelection(false) || lastRange;
    const format = quill.getFormat(range.index,range.length);
    decorateChecklists();
    for (const button of toolbar.querySelectorAll("[data-format]")) {
      const name = button.dataset.format, value = button.dataset.value;
      const active = value ? format[name] === value || format[name] === Number(value) : !!format[name];
      button.classList.toggle("is-active",active); button.setAttribute("aria-pressed",String(active));
    }
  }
  quill.on("selection-change",(range) => { if (range) lastRange = range; updateButtons(); });
  quill.root.addEventListener("keydown",(event) => {
    const target = event.target.closest?.('.ql-ui[role="checkbox"]');
    if (!target || ![" ","Enter"].includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const item = target.parentElement, blot = Quill.find(item);
    quill.formatLine(quill.getIndex(blot),1,"list",item.getAttribute("data-list") === "checked" ? "unchecked" : "checked","user");
    decorateChecklists();
  });
  toolbar.addEventListener("pointerdown",(event) => { if (event.target.closest("button")) event.preventDefault(); });
  toolbar.addEventListener("click",(event) => {
    const button = event.target.closest("button"); if (!button) return;
    const history = quill.getModule("history");
    if (button.dataset.history) { history[button.dataset.history](); quill.focus({preventScroll:true}); return; }
    const name = button.dataset.format; if (!name) return;
    const range = quill.getSelection(false) || lastRange;
    const current = quill.getFormat(range.index,range.length), value = button.dataset.value;
    quill.focus({preventScroll:true});
    if (name === "list" && value === "unchecked") quill.format(name,["checked","unchecked"].includes(current.list) ? false : "unchecked","user");
    else quill.format(name,value ? (current[name] === value || current[name] === Number(value) ? false : name === "header" ? Number(value) : value) : !current[name],"user");
    updateButtons();
  });
  quill.root.addEventListener("paste",(event) => {
    event.preventDefault(); event.stopImmediatePropagation();
    try {
      const text = event.clipboardData?.getData("text/plain") || "";
      const html = event.clipboardData?.getData("text/html");
      if (text.length + quill.getLength() > MAX_CONTENT / 2 || (html && html.length > MAX_CONTENT)) throw new Error("Paste is too large. Split it into smaller notes.");
      const range = quill.getSelection(true) || {index:quill.getLength()-1,length:0};
      const pasted = quill.clipboard.convert(html ? {html:sanitizeHTML(html),text} : {text});
      quill.updateContents(new Delta().retain(range.index).delete(range.length).concat(pasted),"user");
      quill.setSelection(range.index + pasted.length(),0,"silent");
    } catch (error) { onError(error,quill.getText()); }
  },true);
  quill.root.addEventListener("drop",(event) => event.preventDefault());
  return {
    quill,
    setHTML(html) {
      loadingContent = true; lastRange = {index:0,length:0};
      try { quill.setContents(quill.clipboard.convert({html:sanitizeHTML(html)}),"silent"); quill.getModule("history").clear(); updateButtons(); }
      finally { loadingContent = false; }
    },
    focus() { quill.focus({preventScroll:true}); },
    text() { return quill.getText(); },
    destroy() { quill.off("text-change",changed); quill.disable(); container.replaceChildren(); },
  };
}
