import { AIR, BAR, BLOCKS, CABLE, DRILL, isAnimal, isGood, LIBRARY, OFFERED, OLD_BAR, type Tab, WORKBENCH } from './blocks';
import { folkIcon } from './folkview';
import { isVillager } from './villagers';
import { animalIcon } from './animalview';
import { CraftPanel, short } from './craft';
import { HARVEST_TABS, type Bag } from './harvest';
import { cableIcon } from './cableview';
import { drillIcon } from './drillview';
import type { SavedPlayer } from './storage';
import { blockIcon } from './textures';
import { isCar } from './trains';
import { carIcon } from './trainview';

export interface HotbarHooks {
  /** Le bloc en main a changé. */
  chosen(id: number): void;
  opened(open: boolean): void;
  /** La bibliothèque ne s'ouvre que pendant le jeu. */
  allowed(): boolean;
  /** Monde « Récolte » : un établi est-il tout près ? Un objet vient d'être fabriqué. */
  bench(): boolean;
  made(id: number, n: number): void;
}
const $ = (id: string) => document.getElementById(id)!;
const icon = (id: number) => (isCar(id) ? carIcon(id) : isAnimal(id) ? animalIcon(id) : isVillager(id) ? folkIcon(id) : id === DRILL ? drillIcon() : id === CABLE ? cableIcon() : blockIcon(id));
const button = (text = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; return b; };
const press = (list: Iterable<Element>, on: (i: number) => boolean) => [...list].forEach((b, i) => b.setAttribute('aria-pressed', String(on(i))));

/** Barre de neuf cases et bibliothèque où l'on choisit ce qu'elles contiennent. Ne connaît rien au monde. */
export class Hotbar {
  readonly ids = [...BAR];
  slot = 0;
  open = false;
  private tab = 0;
  /** Dernière matière choisie dans chaque onglet. */
  private tabs: Tab[] = LIBRARY;
  private family = LIBRARY.map(() => 0);
  /** Sac du monde « Récolte » ; null dans les autres mondes, où tout est illimité. */
  private bag: Bag | null = null;
  private craft: CraftPanel;
  private shown: number[] = [];
  private labelTimer = 0;
  private cells = BAR.map((_, n) => {
    const b = button();
    b.addEventListener('pointerdown', e => { e.preventDefault(); this.select(n); });
    return b;
  });
  private more = button();

  constructor(private on: HotbarHooks) {
    this.more.id = 'b-lib'; this.more.setAttribute('aria-expanded', 'false');
    this.more.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true"><path d="M1 1h7v7H1zM10 1h7v7h-7zM1 10h7v7H1zM10 10h7v7h-7z"/></svg>Blocs';
    this.more.addEventListener('click', () => this.toggle(!this.open));
    $('bar').append(...this.cells, this.more);
    this.craft = new CraftPanel(icon, { bench: () => on.bench(), made: (id, n) => { on.made(id, n); this.counts(); }, look: id => this.look(id) });
    this.list();
    $('lib-close').addEventListener('click', () => this.toggle(false));
    // Toucher le monde referme, sans rien poser.
    $('view').addEventListener('pointerdown', () => this.toggle(false));
    addEventListener('keydown', e => {
      if (!this.open || e.repeat || e.ctrlKey || e.metaKey) return;
      if (e.code === 'KeyB') { e.preventDefault(); e.stopImmediatePropagation(); this.toggle(false); }
      else if (/^Digit[1-9]$/.test(e.code)) this.select(Number(e.code[5]) - 1);
    }, true);
    // Au relâchement : enfoncée, la touche Échap ferait aussitôt perdre la souris que le jeu vient de reprendre.
    addEventListener('keyup', e => { if (this.open && e.code === 'Escape') this.toggle(false); });
  }

  private list(): void {
    $('lib-tabs').replaceChildren(...this.tabs.map((t, i) => {
      const b = button(t.name);
      b.addEventListener('click', () => { this.tab = i; this.fill(); });
      return b;
    }));
  }
  /** Change de règle : avec un sac, chaque objet est compté et se fabrique. */
  carry(bag: Bag | null): void {
    this.bag = bag; this.tabs = bag ? HARVEST_TABS : LIBRARY; this.family = this.tabs.map(() => 0); this.tab = 0; this.craft.hide(); this.list();
    this.more.lastChild!.textContent = bag ? 'Sac' : 'Blocs'; $('lib').setAttribute('aria-label', bag ? 'Sac et établi' : 'Bibliothèque de blocs');
  }
  private offers(id: number): boolean { return this.bag ? id === WORKBENCH || (OFFERED.has(id) && id !== DRILL) : OFFERED.has(id); }
  /** Le sac a changé : met à jour les nombres, et range les nouveaux objets dans les cases vides de la barre. */
  counts(): void {
    const bag = this.bag;
    if (!bag) return;
    for (const id of bag.news.keys()) { const n = this.ids.indexOf(AIR); if (n >= 0 && this.offers(id) && !this.ids.includes(id)) { this.ids[n] = id; this.draw(n); if (n === this.slot) this.select(n); } }
    this.cells.forEach((c, n) => this.tally(c, this.ids[n]));
    if (!this.open) return;
    if (this.tab === 0 && this.shown.join() !== this.carried().join()) { const y = $('lib-grid').scrollTop; this.fill(); $('lib-grid').scrollTop = y; }
    else [...$('lib-grid').children].forEach((b, i) => this.tally(b, this.shown[i]));
    if (this.craft.id) this.craft.show(this.craft.id, bag);
  }
  private tally(b: Element, id: number): void {
    b.querySelector('.n')?.remove();
    const n = this.bag?.count(id) ?? Infinity;
    b.classList.toggle('none', n <= 0 && id !== AIR);
    if (!this.bag || n === Infinity || id === AIR) return;
    const t = document.createElement('span'); t.className = 'n'; t.textContent = short(n); b.append(t);
  }
  private carried(): number[] { return this.bag ? [...this.bag.items.keys()].sort((a, b) => a - b) : []; }
  /** Montre un objet et sa recette. */
  private look(id: number): void { if (this.bag) { this.craft.show(id, this.bag); this.mark(); } }

  get held(): number { return this.ids[this.slot]; }

  /** Reprend la barre d'un monde. Avant la 0.7, il n'y avait que le numéro du bloc tenu : on le garde en main. */
  load(p: Pick<SavedPlayer, 'slot' | 'bar'> | null | undefined): void {
    BAR.forEach((id, n) => { const was = p?.bar?.[n]; this.ids[n] = was !== undefined && (this.offers(was) || (!!this.bag && was === AIR)) ? was : this.bag ? AIR : id; });
    this.slot = p?.bar && this.ids[p.slot] !== undefined ? p.slot : 0;
    this.ids.forEach((_, n) => this.draw(n));
    const old = p && !p.bar ? OLD_BAR[p.slot] : undefined;
    if (old === undefined) this.select(this.slot); else this.take(old);
  }

  select(n: number): void {
    this.slot = (n + this.ids.length) % this.ids.length;
    press(this.cells, i => i === this.slot);
    this.mark();
    const label = $('label');
    label.textContent = this.held === AIR ? 'Main vide' : BLOCKS[this.held].name; label.classList.add('show');
    clearTimeout(this.labelTimer); this.labelTimer = setTimeout(() => label.classList.remove('show'), 1400);
    this.on.chosen(this.held);
  }

  /** Prend un bloc en main : celui de la barre s'il y est déjà, sinon il remplace la case active. */
  take(id: number): void {
    if (!this.offers(id)) return;
    const n = this.ids.indexOf(id);
    if (n < 0) this.put(id); else this.select(n);
  }

  /** Met un bloc dans la case active. S'il est déjà dans la barre, les deux cases s'échangent : rien n'est perdu. */
  private put(id: number): void {
    const n = this.ids.indexOf(id);
    if (n >= 0) { this.ids[n] = this.held; this.draw(n); }
    this.ids[this.slot] = id; this.draw(this.slot); this.select(this.slot);
  }

  private draw(n: number): void {
    const id = this.ids[n];
    this.cells[n].replaceChildren(...(id === AIR ? [] : [icon(id)])); this.cells[n].setAttribute('aria-label', id === AIR ? 'Case vide' : BLOCKS[id].name);
    this.tally(this.cells[n], id);
  }

  toggle(open: boolean): void {
    if (open === this.open || (open && !this.on.allowed())) return;
    this.open = open;
    $('lib').hidden = !open; document.body.classList.toggle('library', open); this.more.setAttribute('aria-expanded', String(open));
    if (open) {
      // On ouvre là où se trouve le bloc tenu.
      if (this.bag) { this.tab = 0; if (this.held !== AIR) this.craft.show(this.held, this.bag); else this.craft.hide(); }
      else LIBRARY.forEach((t, i) => {
        const f = t.families?.findIndex(x => x.ids.includes(this.held)) ?? -1;
        if (f >= 0) this.family[i] = f;
        if (f >= 0 || t.ids.includes(this.held)) this.tab = i;
      });
      this.fill();
    } else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.on.opened(open);
  }

  private fill(): void {
    const t = this.tabs[this.tab], families = t.families ?? [], f = families[this.family[this.tab]], row = $('lib-families'), grid = $('lib-grid');
    press($('lib-tabs').children, i => i === this.tab);
    row.hidden = !families.length;
    row.replaceChildren(...families.map((x, i) => {
      const b = button(x.name);
      b.addEventListener('click', () => { this.family[this.tab] = i; this.fill(); });
      return b;
    }));
    press(row.children, i => i === this.family[this.tab]);
    this.shown = this.bag && !this.tab ? this.carried() : [...t.ids, ...(f?.ids ?? [])];
    grid.replaceChildren(...this.shown.map((id, i) => {
      const b = button(), name = document.createElement('span');
      name.textContent = f?.short[i - t.ids.length] ?? BLOCKS[id].name; name.className = 'name';
      b.setAttribute('aria-label', BLOCKS[id].name); b.append(icon(id), name);
      // Dans « Récolte », toucher montre la recette, et prend en main ce qu'on possède.
      b.addEventListener('click', () => { const bag = this.bag; if (!bag || (bag.has(id) && !isGood(id))) this.put(id); this.look(id); });
      this.tally(b, id);
      return b;
    }));
    if (this.bag && !this.shown.length) { const p = document.createElement('p'); p.textContent = 'Ton sac est vide. Casse un tronc d\'arbre pour commencer.'; grid.append(p); }
    if (this.bag) for (const r of [$('lib-tabs'), row]) { const b = r.querySelector<HTMLElement>('[aria-pressed=true]'); if (b && r.scrollWidth > r.clientWidth) r.scrollLeft = b.offsetLeft - r.offsetLeft - 40; }
    grid.scrollTop = 0; this.mark();
  }
  private mark(): void { if (this.open) press($('lib-grid').children, i => this.shown[i] === (this.bag ? this.craft.id : this.held)); }
}
