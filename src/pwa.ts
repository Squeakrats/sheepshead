// Registers the offline service worker and offers a reload when a newer version arrives while the page is open.

export function setupPwa() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').then(reg => {
    // An installed app can stay open for days: look for a new version whenever it comes back to the front.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  // The very first install also takes control; only a later one is an update.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) offerReload(); });
}

function offerReload() {
  if (document.querySelector('.update-toast')) return;
  const t = document.createElement('div');
  t.className = 'toast update-toast';
  t.innerHTML = 'New version available <button class="btn sm gold">Reload</button> <button class="btn sm ghost" aria-label="Later">✕</button>';
  const [reload, later] = t.querySelectorAll('button');
  reload.onclick = () => location.reload();
  later.onclick = () => t.remove();
  document.getElementById('toastRoot')?.append(t);
}
