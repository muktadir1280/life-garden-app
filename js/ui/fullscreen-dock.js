// Phones: dock the garden fullscreen button beside "Live". Larger screens keep it top-left.
const btn = document.getElementById("gardenFullscreenBtn");
const live = document.getElementById("liveBtn");
if (btn && live) {
  const home = btn.parentElement;
  const phone = matchMedia("(max-width: 639px), (max-height: 500px) and (pointer: coarse)");
  const place = () => {
    if (phone.matches) live.after(btn);
    else home.append(btn);
    btn.classList.toggle("fs-docked", phone.matches);
    live.parentElement.classList.toggle("has-fs-dock", phone.matches);
  };
  phone.addEventListener("change", place);
  place();
}
