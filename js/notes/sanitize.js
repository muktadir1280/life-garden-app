import DOMPurify from "../vendor/purify.es.mjs";
/* No links, embeds, styles, images, forms, SVG or event handlers are admitted. */
const config = Object.freeze({
  ALLOWED_TAGS: ["p", "br", "strong", "b", "em", "i", "u", "s", "strike", "h1", "h2", "h3", "ul", "ol", "li", "blockquote", "span"],
  ALLOWED_ATTR: ["data-list", "data-checked", "class"],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "svg", "math", "form", "input", "button", "textarea", "select"],
  RETURN_DOM_FRAGMENT: true,
});
export function sanitizeHTML(value) {
  if (typeof value !== "string") throw new Error("Note content must be text.");
  if (!DOMPurify.isSupported) throw new Error("Safe HTML sanitization is unavailable in this browser.");
  const fragment = DOMPurify.sanitize(value, config);
  for (const el of fragment.querySelectorAll("*")) {
    if (el.hasAttribute("class")) {
      const allowed = [...el.classList].filter((c) => /^ql-indent-[1-8]$/.test(c));
      if (allowed.length) el.setAttribute("class", allowed.join(" ")); else el.removeAttribute("class");
    }
    if (el.hasAttribute("data-list") && (el.tagName !== "LI" || !["checked", "unchecked", "ordered", "bullet"].includes(el.getAttribute("data-list")))) el.removeAttribute("data-list");
    if (el.hasAttribute("data-checked") && (el.tagName !== "UL" || !["true", "false"].includes(el.getAttribute("data-checked")))) el.removeAttribute("data-checked");
    if (el.tagName === "SPAN" && !el.textContent && !el.querySelector("br")) el.remove();
  }
  const container = document.createElement("div");
  container.append(fragment);
  return container.innerHTML || "<p><br></p>";
}
export function plainText(html) {
  const template = document.createElement("template");
  template.innerHTML = sanitizeHTML(html);
  for (const block of template.content.querySelectorAll("p,li,h1,h2,h3,blockquote")) block.append(document.createTextNode("\n"));
  return template.content.textContent.trim();
}
