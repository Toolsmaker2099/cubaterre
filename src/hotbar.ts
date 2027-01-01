import { BAR, BLOCKS, CABLE, DRILL, isAnimal, LIBRARY, OFFERED, OLD_BAR } from './blocks';
import { folkIcon } from './folkview';
import { isVillager } from './villagers';
import { animalIcon } from './animalview';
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
  private family = LIBRARY.map(() => 0);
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
    LIBRARY.forEach((t, i) => {
      const b = button(t.name);
      b.addEventListener('click', () => { this.tab = i; this.fill(); });
      $('lib-tabs').append(b);
    });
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

  get held(): number { return this.ids[this.slot]; }

  /** Reprend la barre d'un monde. Avant la 0.7, il n'y avait que le numéro du bloc tenu : on le garde en main. */
  load(p: Pick<SavedPlayer, 'slot' | 'bar'> | null | undefined): void {
    BAR.forEach((id, n) => { const was = p?.bar?.[n]; this.ids[n] = was !== undefined && OFFERED.has(was) ? was : id; });
    this.slot = p?.bar && this.ids[p.slot] ? p.slot : 0;
    this.ids.forEach((_, n) => this.draw(n));
    const old = p && !p.bar ? OLD_BAR[p.slot] : undefined;
    if (old === undefined) this.select(this.slot); else this.take(old);
  }

  select(n: number): void {
    this.slot = (n + this.ids.length) % this.ids.length;
    press(this.cells, i => i === this.slot);
    this.mark();
    const label = $('label');
    label.textContent = BLOCKS[this.held].name; label.classList.add('show');
    clearTimeout(this.labelTimer); this.labelTimer = setTimeout(() => label.classList.remove('show'), 1400);
    this.on.chosen(this.held);
  }

  /** Prend un bloc en main : celui de la barre s'il y est déjà, sinon il remplace la case active. */
  take(id: number): void {
    if (!OFFERED.has(id)) return;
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
    this.cells[n].replaceChildren(icon(this.ids[n])); this.cells[n].setAttribute('aria-label', BLOCKS[this.ids[n]].name);
  }

  toggle(open: boolean): void {
    if (open === this.open || (open && !this.on.allowed())) return;
    this.open = open;
    $('lib').hidden = !open; document.body.classList.toggle('library', open); this.more.setAttribute('aria-expanded', String(open));
    if (open) {
      // On ouvre là où se trouve le bloc tenu.
      LIBRARY.forEach((t, i) => {
        const f = t.families?.findIndex(x => x.ids.includes(this.held)) ?? -1;
        if (f >= 0) this.family[i] = f;
        if (f >= 0 || t.ids.includes(this.held)) this.tab = i;
      });
      this.fill();
    } else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.on.opened(open);
  }

  private fill(): void {
    const t = LIBRARY[this.tab], families = t.families ?? [], f = families[this.family[this.tab]], row = $('lib-families'), grid = $('lib-grid');
    press($('lib-tabs').children, i => i === this.tab);
    row.hidden = !families.length;
    row.replaceChildren(...families.map((x, i) => {
      const b = button(x.name);
      b.addEventListener('click', () => { this.family[this.tab] = i; this.fill(); });
      return b;
    }));
    press(row.children, i => i === this.family[this.tab]);
    this.shown = [...t.ids, ...(f?.ids ?? [])];
    grid.replaceChildren(...this.shown.map((id, i) => {
      const b = button(), name = document.createElement('span');
      name.textContent = f?.short[i - t.ids.length] ?? BLOCKS[id].name;
      b.setAttribute('aria-label', BLOCKS[id].name); b.append(icon(id), name);
      b.addEventListener('click', () => this.put(id));
      return b;
    }));
    grid.scrollTop = 0; this.mark();
  }
  private mark(): void { if (this.open) press($('lib-grid').children, i => this.shown[i] === this.held); }
}
