import { cloudReady, readCode, type Cloud } from './cloud';
import { GRASS, LEAVES, SAND, SNOW, STONE, WATER, WORKBENCH } from './blocks';
import type { Store, WorldRow } from './storage';
import { partyReady, pseudo, readParty } from './party';
import { linkLabel, sendLink } from './partypanel';
import { canScan, scanQr, showQr } from './qr';
import { NAME_LONG } from './rules';
import { KINDS, readNumber, worldNumber, type Kind } from './terrain';
import { blockIcon } from './textures';

interface Acts {
  current(): string;
  open(id: string): Promise<void>;
  create(name: string, kind: Kind, seed?: number): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
  /** Ouvre le monde affiché à d'autres joueurs, puis l'arrête. Renvoient un message en cas d'échec. */
  share(): Promise<string | null>;
  unshare(): Promise<string | null>;
  enter(code: string): Promise<string | null>;
}
const NAME_MAX = 40;
const FACE: Record<Kind, number> = { varie: LEAVES, plat: GRASS, iles: WATER, montagnes: STONE, desert: SAND, neige: SNOW, recolte: WORKBENCH };
type Child = Node | string;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e;
}
const button = (text: string, fn: () => void, className = '') => { const b = el('button', { type: 'button', className }, text); b.addEventListener('click', fn); return b; };
const icon = (label: string, path: string, fn: () => void) => {
  const b = button('', fn, 'icon');
  b.setAttribute('aria-label', label); b.title = label;
  b.innerHTML = `<svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;
  return b;
};
const PEN = 'M14.7 1.9a1.5 1.5 0 0 1 2.1 0l1.3 1.3a1.5 1.5 0 0 1 0 2.1L7 16.4 2 18l1.6-5z', BIN = 'M7 1h6v2h5v2H2V3h5zM3.5 6.5h13L15.4 19H4.6z';
const when = (t: number) => {
  const min = Math.round((Date.now() - t) / 60000), rel = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
  if (min < 1) return 'à l\'instant';
  if (min < 60) return rel.format(-min, 'minute');
  if (min < 24 * 60) return rel.format(-Math.round(min / 60), 'hour');
  return min < 7 * 24 * 60 ? rel.format(-Math.round(min / 1440), 'day') : 'le ' + new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
};

/** Liste des mondes et sauvegarde en ligne, dans le menu. */
export class WorldsMenu {
  private asking: { what: 'rename' | 'remove' | 'create' | 'join' | 'leave' | 'share' | 'unshare' | 'enter'; id?: string } | null = null;
  private acting = false; private error = ''; private copied = false;
  private list = document.getElementById('world-list')!;
  private maker = document.getElementById('world-new')!;
  private online = document.getElementById('online')!;
  constructor(private store: Store, private cloud: Cloud, private acts: Acts) {
    if (!store.available) document.getElementById('worlds')!.hidden = true;
  }

  async refresh(): Promise<void> {
    if (!this.store.available) return;
    const rows = await this.store.list().catch(() => [] as WorldRow[]);
    // Ne pas effacer ce que le joueur est en train d'écrire.
    const typing = document.activeElement instanceof HTMLInputElement ? document.activeElement.closest('.ask')?.parentElement : null;
    if (!typing || !this.list.contains(typing)) this.list.replaceChildren(...rows.map(r => this.row(r)));
    // Le formulaire de création garde ses choix tant qu'il est ouvert.
    if (!['create', 'enter'].includes(this.asking?.what ?? '') || !this.maker.querySelector('form')) this.maker.replaceChildren(...(this.asking?.what === 'enter' ? [this.enter()] : [this.create(rows), ...(partyReady && this.asking?.what !== 'create' ? [button('Rejoindre une partie', () => this.ask({ what: 'enter' }), 'wide'), ...(canScan() ? [button('Scanner un QR code', () => void this.scan(), 'wide')] : [])] : [])]));
    if (typing !== this.online) this.online.replaceChildren(...this.cloudPart());
  }
  private ask(a: WorldsMenu['asking']): void {
    this.asking = a; this.error = ''; (document.activeElement as HTMLElement | null)?.blur();
    void this.refresh().then(() => { if (a?.what === 'create' || a?.what === 'enter') { this.maker.scrollIntoView({ block: 'nearest' }); return; } const i = document.querySelector<HTMLInputElement>('.ask input'); i?.focus(); i?.select(); });
  }
  private async act(fn: () => Promise<void>): Promise<void> {
    if (this.acting) return;
    this.acting = true; this.asking = null; (document.activeElement as HTMLElement | null)?.blur();
    try { await fn(); } catch (e) { console.warn(e); } finally { this.acting = false; await this.refresh(); }
  }
  private form(label: string, value: string, ok: string, max: number, submit: (v: string) => void): HTMLFormElement {
    const input = el('input', { type: 'text', value, maxLength: max, autocomplete: 'off', spellcheck: false });
    input.setAttribute('aria-label', label);
    const f = el('form', { className: 'ask' }, input, el('button', { type: 'submit', className: 'go' }, ok), button('Annuler', () => this.ask(null)));
    f.addEventListener('submit', e => { e.preventDefault(); const v = input.value.trim(); if (v) submit(v); else input.focus(); });
    return f;
  }

  private row(r: WorldRow): HTMLLIElement {
    const on = r.id === this.acts.current(), li = el('li', { className: on ? 'on' : '' });
    if (this.asking?.id === r.id && this.asking.what === 'rename') {
      li.append(this.form('Nom du monde', r.name, 'Renommer', NAME_MAX, v => void this.act(() => this.acts.rename(r.id, v))));
    } else if (this.asking?.id === r.id && this.asking.what === 'remove') {
      li.append(el('div', { className: 'ask' }, el('p', {}, r.room?.guest ? `Quitter la partie de ${r.room.host ?? 'l\'hôte'} ? Tu pourras y revenir avec le code.` : `Supprimer « ${r.name} » pour toujours${r.room ? ', pour toi et pour tes invités' : this.cloud.code ? ', sur tous tes appareils' : ''} ?`),
        button(r.room?.guest ? 'Quitter' : 'Supprimer', () => void this.act(() => this.acts.remove(r.id)), 'danger'), button('Annuler', () => this.ask(null))));
    } else {
      const open = button('', () => void this.act(() => this.acts.open(r.id)), 'world');
      open.append(el('b', {}, r.name), el('small', {}, r.room?.guest ? `Partie de ${r.room.host ?? 'l\'hôte'}, ${on ? 'ouverte' : 'jouée ' + when(r.updated)}` : `${r.room ? 'À plusieurs' : KINDS.find(k => k.id === (r.kind ?? 'varie'))!.name}, ${on ? 'ouvert, joué' : 'joué'} ${when(r.updated)}`));
      open.setAttribute('aria-pressed', String(on));
      li.append(open, icon(`Renommer ${r.name}`, PEN, () => this.ask({ what: 'rename', id: r.id })), icon(`Supprimer ${r.name}`, BIN, () => this.ask({ what: 'remove', id: r.id })));
      if (on && !r.room?.guest) li.append(this.number(worldNumber(r.seed, r.kind)));
      if (on && partyReady && !r.room?.guest) li.append(this.together(r));
      if (r.room?.guest) {
        const { code } = r.room, send = button(linkLabel(), () => void sendLink(send, code));
        li.append(el('div', { className: 'together-card' }, el('p', {}, 'Code de la partie : ', el('b', {}, code)), button('QR code', () => showQr(code)), send));
      }
    }
    return li;
  }
  private name(): HTMLElement[] {
    const input = el('input', { type: 'text', value: pseudo.get(), maxLength: NAME_LONG, spellcheck: false, placeholder: 'Ton pseudo', id: 'pseudo', required: true });
    return [el('label', { htmlFor: 'pseudo' }, 'Ton pseudo, que les autres verront'), input];
  }
  /** Ouvrir ce monde à d'autres joueurs, ou inviter s'il l'est déjà. */
  private together(r: WorldRow): HTMLElement {
    const box = el('div', { className: 'together-card' }), bad = (t: string) => { const p = el('p', { className: 'bad' }, t); p.setAttribute('role', 'alert'); return p; };
    const what = this.asking?.what;
    if (r.kind === 'recolte') { box.append(el('p', {}, 'Monde « Récolte » : on y joue seul pour le moment.')); return box; }
    if (what === 'share' && !r.room) {
      const f = el('form', { className: 'ask' }, ...this.name(), el('p', { className: 'about' }, 'Tes invités arrivent en visiteurs. C\'est toi qui autorises à construire. Le monde reste ouvert quand tu n\'es pas là.'), ...(this.error ? [bad(this.error)] : []), el('button', { type: 'submit', className: 'go' }, 'Ouvrir à plusieurs'), button('Annuler', () => this.ask(null)));
      f.addEventListener('submit', e => { e.preventDefault(); pseudo.set(f.querySelector('input')!.value); if (pseudo.get()) void this.attempt({ what: 'share' }, f, () => this.acts.share()); });
      box.append(f);
    } else if (what === 'unshare' && r.room) {
      const f = el('div', { className: 'ask' }, el('p', {}, 'Arrêter la partie ? Tes invités ne pourront plus entrer. Tout ce qui est construit reste dans ton monde.'), ...(this.error ? [bad(this.error)] : []));
      const stop = button('Arrêter la partie', () => void this.attempt({ what: 'unshare' }, f, () => this.acts.unshare()), 'danger');
      f.append(stop, button('Annuler', () => this.ask(null))); box.append(f);
    } else if (r.room) {
      const { code } = r.room, send = button(linkLabel(), () => void sendLink(send, code), 'play-with');
      box.append(el('p', {}, 'Ouvert à plusieurs. Code : ', el('b', {}, code)), send, button('QR code', () => showQr(code)), button('Arrêter la partie', () => this.ask({ what: 'unshare' })));
    } else box.append(button('Jouer à plusieurs dans ce monde', () => this.ask({ what: 'share' }), 'play-with'));
    return box;
  }
  /** Attend la réponse sans fermer le formulaire, pour garder ce qui est écrit si elle est mauvaise. */
  private async attempt(ask: NonNullable<WorldsMenu['asking']>, f: HTMLElement, fn: () => Promise<string | null>): Promise<void> {
    if (this.acting) return;
    this.acting = true; const b = f.querySelector<HTMLButtonElement>('.go, .danger')!, was = b.textContent;
    b.textContent = 'Un instant'; b.disabled = true;
    let error: string | null;
    try { error = await fn(); } catch (e) { console.warn(e); error = 'Ça n\'a pas marché. Réessaie.'; }
    this.acting = false; b.textContent = was; b.disabled = false;
    if (error && ask.what === 'enter') { f.querySelector('.bad')!.textContent = error; return; }
    this.error = error ?? ''; this.asking = error ? ask : null; (document.activeElement as HTMLElement | null)?.blur(); await this.refresh();
  }
  /** Formulaire pour rejoindre une partie, rempli d'avance si on arrive par un lien. */
  invite(code: string): void { this.invited = code; this.ask({ what: 'enter' }); }
  /** Scanne une partie et y entre tout de suite si le pseudo est déjà connu. */
  private async scan(): Promise<void> {
    const code = await scanQr();
    if (!code) return;
    this.invited = code; this.asking = null; this.maker.replaceChildren(); this.asking = { what: 'enter' }; this.error = '';
    await this.refresh();
    if (pseudo.get()) this.maker.querySelector('form')?.requestSubmit(); else this.maker.querySelector<HTMLInputElement>('#pseudo')?.focus();
  }
  private invited = '';
  private enter(): HTMLElement {
    const code = el('input', { type: 'text', maxLength: 120, autocomplete: 'off', spellcheck: false, placeholder: 'XXXX-XXXX', id: 'party-in-code', value: this.invited, required: true }), bad = el('p', { className: 'bad' });
    this.invited = ''; bad.setAttribute('role', 'alert'); code.setAttribute('autocapitalize', 'characters');
    const f = el('form', { className: 'ask' }, el('label', { htmlFor: 'party-in-code' }, 'Code de la partie'), code, ...this.name(), bad, el('button', { type: 'submit', className: 'go' }, 'Rejoindre'), button('Annuler', () => this.ask(null)));
    f.addEventListener('submit', e => {
      e.preventDefault(); bad.textContent = '';
      const c = readParty(code.value);
      if (!c) { bad.textContent = 'Ce code n\'est pas complet : il a 8 lettres et chiffres.'; code.focus(); return; }
      pseudo.set(f.querySelector<HTMLInputElement>('#pseudo')!.value);
      if (pseudo.get()) void this.attempt({ what: 'enter' }, f, () => this.acts.enter(c));
    });
    return f;
  }
  /** Numéro du monde ouvert, à copier pour refaire ou partager le même terrain. */
  private number(n: string): HTMLElement {
    const copy = button('Copier', () => { navigator.clipboard?.writeText(n).then(() => { copy.textContent = 'Copié'; setTimeout(() => { copy.textContent = 'Copier'; }, 2500); }, () => undefined); });
    copy.setAttribute('aria-label', 'Copier le numéro du monde');
    return el('div', { className: 'number' }, el('span', {}, 'Numéro ', el('b', {}, n)), copy);
  }
  private create(rows: WorldRow[]): HTMLElement {
    if (this.asking?.what !== 'create') return button('Nouveau monde', () => this.ask({ what: 'create' }), 'wide');
    let n = rows.length + 1; while (rows.some(r => r.name === `Monde ${n}`)) n++;
    let kind: Kind = 'varie';
    const about = el('p', { className: 'about' }), bad = el('p', { className: 'bad' });
    bad.setAttribute('role', 'alert');
    const seed = el('input', { type: 'text', maxLength: 16, autocomplete: 'off', spellcheck: false, placeholder: 'Au hasard', id: 'world-number' });
    seed.setAttribute('autocapitalize', 'characters'); seed.setAttribute('aria-describedby', 'number-help');
    const choices = KINDS.map(k => {
      const b = button('', () => {
        // Un numéro partagé porte la lettre de son type : on la fait suivre le choix.
        const read = readNumber(seed.value);
        if (read?.kind) seed.value = worldNumber(read.seed, k.id);
        choose(k.id);
      });
      b.append(blockIcon(FACE[k.id]), k.name); return b;
    });
    const choose = (id: Kind) => {
      kind = id; about.textContent = KINDS.find(k => k.id === id)!.about;
      choices.forEach((b, i) => b.setAttribute('aria-pressed', String(KINDS[i].id === id)));
    };
    seed.addEventListener('input', () => { bad.textContent = ''; const k = readNumber(seed.value)?.kind; if (k) choose(k); });
    const kinds = el('div', { className: 'kinds' }, ...choices);
    kinds.setAttribute('role', 'group'); kinds.setAttribute('aria-label', 'Type de monde');
    choose(kind);
    const f = this.form('Nom du nouveau monde', `Monde ${n}`, 'Créer', NAME_MAX, v => {
      const read = readNumber(seed.value);
      if (seed.value.trim() && !read) { bad.textContent = 'Ce numéro n\'est pas valable. Exemple : D482913.'; seed.focus(); return; }
      void this.act(() => this.acts.create(v, kind, read?.seed));
    });
    f.querySelector('input')!.after(kinds, about, el('label', { htmlFor: 'world-number' }, 'Numéro du monde (facultatif)'), seed,
      el('p', { className: 'about', id: 'number-help' }, 'Pour refaire le terrain d\'un autre monde, sans ses constructions.'), bad);
    return f;
  }

  private cloudPart(): HTMLElement[] {
    if (!cloudReady) return [];
    const c = this.cloud, title = el('h2', {}, 'Sauvegarde en ligne');
    const note = (t: string, bad = false) => el('p', { className: bad ? 'bad' : '', role: 'status' }, t);
    if (!c.code) {
      if (this.asking?.what === 'join') return [title, el('p', {}, 'Écris le code affiché sur ton autre appareil.'),
        this.form('Code de sauvegarde', '', 'Retrouver', 40, v => {
          const code = readCode(v);
          if (!code) { this.error = 'Ce code n\'est pas complet.'; this.online.querySelector('.bad')?.remove(); this.online.append(note(this.error, true)); return; }
          void this.act(async () => { this.error = (await c.join(code)) ?? ''; if (this.error) this.asking = { what: 'join' }; });
        }), ...(this.error ? [note(this.error, true)] : [])];
      return [title, el('p', {}, 'Retrouve tes mondes sur un autre appareil, avec un code. Le jeu marche toujours sans connexion.'),
        button('Activer', () => void this.act(() => c.activate()), 'wide'), button('J\'ai déjà un code', () => this.ask({ what: 'join' }), 'wide')];
    }
    if (this.asking?.what === 'leave') return [title, el('div', { className: 'ask' }, el('p', {}, `As-tu noté ton code ${c.code} ? Sans lui, les mondes en ligne sont perdus. Ceux de cet appareil restent ici.`),
      button('Déconnecter', () => { this.asking = null; c.leave(); }, 'danger'), button('Annuler', () => this.ask(null)))];
    const code = c.code;
    const copy = button(this.copied ? 'Copié' : 'Copier le code', () => { navigator.clipboard?.writeText(code).then(() => { this.copied = true; void this.refresh(); setTimeout(() => { this.copied = false; void this.refresh(); }, 2500); }, () => undefined); }, 'wide');
    const sync = button('Synchroniser', () => void c.sync(), 'wide'); sync.disabled = c.busy;
    return [title, el('p', {}, 'Ton code, à garder secret. Écris-le sur un autre appareil pour y retrouver tes mondes.'), el('div', { className: 'code' }, code),
      note(c.busy ? 'Synchronisation en cours' : c.message, !c.busy && c.failed), copy, sync, button('Déconnecter cet appareil', () => this.ask({ what: 'leave' }), 'wide')];
  }
}
