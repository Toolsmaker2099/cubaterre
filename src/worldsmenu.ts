import { cloudReady, readCode, type Cloud } from './cloud';
import { GRASS, LEAVES, SAND, SNOW, STONE, WATER } from './blocks';
import type { Store, WorldRow } from './storage';
import { KINDS, readNumber, worldNumber, type Kind } from './terrain';
import { blockIcon } from './textures';

interface Acts {
  current(): string;
  open(id: string): Promise<void>;
  create(name: string, kind: Kind, seed?: number): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  remove(id: string): Promise<void>;
}
const NAME_MAX = 40;
const FACE: Record<Kind, number> = { varie: LEAVES, plat: GRASS, iles: WATER, montagnes: STONE, desert: SAND, neige: SNOW };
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
  private asking: { what: 'rename' | 'remove' | 'create' | 'join' | 'leave'; id?: string } | null = null;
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
    if (this.asking?.what !== 'create' || !this.maker.querySelector('form')) this.maker.replaceChildren(this.create(rows));
    if (typing !== this.online) this.online.replaceChildren(...this.cloudPart());
  }
  private ask(a: WorldsMenu['asking']): void {
    this.asking = a; this.error = ''; (document.activeElement as HTMLElement | null)?.blur();
    void this.refresh().then(() => { if (a?.what === 'create') { this.maker.scrollIntoView({ block: 'nearest' }); return; } const i = document.querySelector<HTMLInputElement>('.ask input'); i?.focus(); i?.select(); });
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
      li.append(el('div', { className: 'ask' }, el('p', {}, `Supprimer « ${r.name} » pour toujours${this.cloud.code ? ', sur tous tes appareils' : ''} ?`),
        button('Supprimer', () => void this.act(() => this.acts.remove(r.id)), 'danger'), button('Annuler', () => this.ask(null))));
    } else {
      const open = button('', () => void this.act(() => this.acts.open(r.id)), 'world');
      open.append(el('b', {}, r.name), el('small', {}, `${KINDS.find(k => k.id === (r.kind ?? 'varie'))!.name}, ${on ? 'ouvert, joué' : 'joué'} ${when(r.updated)}`));
      open.setAttribute('aria-pressed', String(on));
      li.append(open, icon(`Renommer ${r.name}`, PEN, () => this.ask({ what: 'rename', id: r.id })), icon(`Supprimer ${r.name}`, BIN, () => this.ask({ what: 'remove', id: r.id })));
      if (on) li.append(this.number(worldNumber(r.seed, r.kind)));
    }
    return li;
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
