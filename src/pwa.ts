interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

/** Jeu hors ligne et bouton d'installation. */
export function setupPwa(button: HTMLButtonElement, help: HTMLElement): void {
  if (!__PWA__) return;
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    // update() : Chrome peut sinon attendre longtemps avant de chercher une nouvelle version hors ligne.
    navigator.serviceWorker.register('./sw.js', { scope: './' }).then(r => { if (r.active && navigator.onLine) return r.update().then(() => undefined); }).catch(e => console.warn('Mise à jour hors ligne impossible pour le moment', e));
  }
  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return;
  let ask: InstallPrompt | null = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e as InstallPrompt; button.hidden = false; });
  addEventListener('appinstalled', () => { button.hidden = true; });
  button.addEventListener('click', async () => {
    const a = ask; ask = null; button.hidden = true;
    if (a) { await a.prompt(); await a.userChoice; }
  });
  // Safari sur iPhone et iPad n'a pas de bouton d'installation : on explique le geste.
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) { help.textContent = "Pour installer le jeu : bouton Partager de Safari, puis « Sur l'écran d'accueil »."; help.hidden = false; }
}
/** Demande au navigateur de ne pas effacer les mondes quand il manque de place. */
export function keepStorage(): void { if (__PWA__) navigator.storage?.persist?.().catch(() => undefined); }
