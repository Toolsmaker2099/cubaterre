import qrcode from 'qrcode-generator';
import { partyLink, readParty } from './party';

/** Fenêtre au-dessus de tout, fermée par son bouton, Échap ou un retour. */
function sheet(title: string, ...kids: HTMLElement[]): HTMLDialogElement {
  const d = document.createElement('dialog'), h = document.createElement('h2'), x = document.createElement('button');
  d.className = 'sheet'; h.textContent = title; x.type = 'button'; x.textContent = 'Fermer';
  x.addEventListener('click', () => d.close());
  // Les touches du jeu et du panneau derrière ne doivent pas réagir.
  for (const t of ['keydown', 'keyup'] as const) d.addEventListener(t, e => e.stopPropagation());
  d.addEventListener('close', () => d.remove());
  d.append(h, ...kids, x); document.body.append(d); d.showModal();
  return d;
}

/** QR code du lien de la partie : l'appareil photo d'un téléphone sait aussi le lire. */
export function showQr(code: string): void {
  const q = qrcode(0, 'M'); q.addData(partyLink(code)); q.make();
  // Quatre carrés blancs autour : sans eux, beaucoup de lecteurs ne trouvent pas le code.
  const n = q.getModuleCount(), k = 12, c = document.createElement('canvas'), g = c.getContext('2d')!, p = document.createElement('p'), b = document.createElement('b');
  c.width = c.height = (n + 8) * k; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR code de la partie');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * k, (y + 4) * k, k, k);
  b.textContent = code; p.append('Code : ', b);
  sheet('Scanne pour rejoindre', c, p);
}

type Detector = { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> };
/** Lecteur de l'appareil s'il en a un, sinon celui du jeu, chargé seulement ici. */
async function reader(): Promise<(v: HTMLVideoElement) => Promise<string[]>> {
  const B = (window as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  try { if (B && (await B.getSupportedFormats()).includes('qr_code')) { const d = new B({ formats: ['qr_code'] }); return async v => (await d.detect(v)).map(r => r.rawValue); } } catch { /* lecteur du jeu */ }
  if (!__PWA__) return async () => [];
  const { default: read } = await import('jsqr'), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
  return async v => {
    const s = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)); c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
    g.drawImage(v, 0, 0, c.width, c.height);
    const r = read(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
    return r ? [r.data] : [];
  };
}
export const canScan = (): boolean => __PWA__ && !!navigator.mediaDevices?.getUserMedia;
/** Ouvre la caméra et attend le QR code d'une partie. null si le joueur ferme. */
export function scanQr(): Promise<string | null> {
  return new Promise(done => {
    const v = document.createElement('video'), p = document.createElement('p');
    v.muted = true; v.playsInline = true; p.setAttribute('role', 'status'); p.textContent = 'Autorise la caméra pour scanner.';
    let stream: MediaStream | null = null, open = true, found: string | null = null;
    const d = sheet('Scanner un QR code', v, p);
    d.addEventListener('close', () => { open = false; stream?.getTracks().forEach(t => t.stop()); done(found); });
    void (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
        // Fermé pendant la question de l'appareil : la caméra ne doit pas rester allumée.
        if (!open) { s.getTracks().forEach(t => t.stop()); return; }
        stream = s; v.srcObject = s; await v.play();
        const read = await reader();
        p.textContent = 'Vise le QR code affiché sur l\'autre écran.';
        while (open) {
          if (v.videoWidth) for (const text of await read(v)) {
            const code = readParty(text);
            if (code) { found = code; d.close(); return; }
            p.textContent = 'Ce QR code n\'est pas celui d\'une partie de Cubaterre.';
          }
          await new Promise(r => setTimeout(r, 150));
        }
      } catch (e) {
        if (!open) return;
        const why = (e as Error).name; v.hidden = true;
        p.textContent = why === 'NotAllowedError' ? 'La caméra est refusée. Autorise-la pour ce site dans les réglages du navigateur, ou écris le code de la partie.' : why === 'NotFoundError' ? 'Aucune caméra trouvée. Écris plutôt le code de la partie.' : 'La caméra n\'a pas pu s\'ouvrir. Écris plutôt le code de la partie.';
      }
    })();
  });
}
