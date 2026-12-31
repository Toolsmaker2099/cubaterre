import { SIGN_CHARS, SIGN_LINES } from './objects';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** Coupe un texte en lignes courtes, de préférence entre deux mots. */
export function wrap(text: string): string[] {
  const out: string[] = [];
  for (const line of text.replace(/\r/g, '').split('\n')) {
    let now = '';
    for (let word of line.split(' ')) {
      if (now && [...now, ' ', ...word].length > SIGN_CHARS) { out.push(now); now = ''; }
      while ([...word].length > SIGN_CHARS) { const c = [...word]; out.push(c.slice(0, SIGN_CHARS).join('')); word = c.slice(SIGN_CHARS).join(''); }
      now = now ? `${now} ${word}` : word;
    }
    out.push(now);
  }
  return out;
}

/** Fenêtre où l'on écrit le texte d'un panneau. Ne connaît rien au monde. */
export class SignEditor {
  open = false;
  private box = $<HTMLTextAreaElement>('sign-text');
  private kept = '';
  private done: ((text: string) => void) | null = null;
  /** Nom d'un lieu : court, et la touche Entrée valide. */
  private name = false;
  private get most(): number { return this.name ? 2 : SIGN_LINES; }
  constructor(private opened: (open: boolean) => void) {
    // Au-delà de quatre lignes, la dernière lettre est refusée.
    this.box.addEventListener('input', e => {
      if ((e as InputEvent).isComposing) return;
      if (wrap(this.box.value).length > this.most) this.box.value = this.kept; else this.kept = this.box.value;
    });
    $('sign-ok').addEventListener('click', () => this.close(true));
    $('sign-no').addEventListener('click', () => this.close(false));
    // Au relâchement, comme la bibliothèque : Échap ferait aussitôt perdre la souris que le jeu reprend.
    addEventListener('keyup', e => { if (this.open && e.code === 'Escape') this.close(false); });
    this.box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && (this.name || e.ctrlKey || e.metaKey)) { e.preventDefault(); this.close(true); } });
  }
  edit(text: string, done: (text: string) => void, name = false, title = 'Nom du lieu'): void {
    this.name = name; if (name) text = text.replace(/\n/g, ' ');
    $('sign-title').textContent = name ? title : 'Texte du panneau'; $('sign-ok').textContent = name ? 'Valider' : 'Écrire';
    this.box.rows = name ? 2 : 4; this.box.placeholder = name ? 'Par exemple : Ma maison' : 'Écris ici'; this.box.enterKeyHint = name ? 'done' : 'enter';
    this.open = true; this.done = done; this.box.value = this.kept = text;
    $('sign').hidden = false; document.body.classList.add('writing');
    this.opened(true); this.box.focus();
  }
  close(keep: boolean): void {
    if (!this.open) return;
    this.open = false; $('sign').hidden = true; document.body.classList.remove('writing'); this.box.blur();
    const text = wrap(this.box.value).slice(0, this.most).join('\n'), done = this.done;
    this.done = null;
    if (keep) done?.(text);
    this.opened(false);
  }
}
