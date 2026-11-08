// পেজ আঁকার আগেই থিম বসানো হয় (যাতে সাদা ঝলকানি না আসে)
(function () {
  const t = localStorage.getItem('plg-theme');
  const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.classList.toggle('dark', dark);
})();
