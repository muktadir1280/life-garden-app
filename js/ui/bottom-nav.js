import { icon } from "./icons.js";
export function activeSection(hash = location.hash) {
  return hash.startsWith("#/notes") ? "notes" : hash.startsWith("#/reports") ? "reports" : hash.startsWith("#/admin") ? "checkin" : "garden";
}
export function initBottomNav() {
  if (document.getElementById("mobile-nav")) return;
  const nav = document.createElement("nav");
  nav.id = "mobile-nav";
  nav.className = "mobile-nav";
  nav.setAttribute("aria-label", "Mobile navigation");
  // finance.html আলাদা পেজ, তাই সেখান থেকে অন্য সেকশনে যেতে index.html লাগে
  const onFinance = !!document.getElementById("fnRoot");
  const home = onFinance ? "index.html" : "";
  const items = [
    ["garden", "Garden", `${home}#/`],
    ["checkin", "Check-in", `${home}#/admin`],
    ["notes", "Notes", `${home}#/notes`],
    ["reports", "Reports", `${home}#/reports`],
    ["finance", "Finance", "finance.html"],
  ];
  nav.innerHTML = items
    .map(([id, label, url]) => `<a href="${url}" data-mobile-nav="${id}">${icon(id)}<span>${label}</span></a>`)
    .join("");
  document.body.append(nav);
  const update = () => {
    const active = onFinance ? "finance" : activeSection();
    nav.querySelectorAll("[data-mobile-nav]").forEach((a) => {
      const on = a.dataset.mobileNav === active;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  };
  addEventListener("hashchange", update);
  update();
}
