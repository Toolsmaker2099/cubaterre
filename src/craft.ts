import { BLOCKS, isGood } from './blocks';
import { isEndless, RECIPES, usesOf, whereFrom, type Bag } from './harvest';

const el = (tag: string, text = '', name = '') => { const e = document.createElement(tag); e.textContent = text; if (name) e.className = name; return e; };
export const short = (n: number): string => (n === Infinity ? '∞' : n < 1000 ? String(n) : `${(Math.floor(n / 100) / 10).toString().replace('.', ',')}k`);

/** Bas de la bibliothèque dans le monde « Récolte » : l'objet choisi, sa recette et les boutons pour le fabriquer. */
export class CraftPanel {
  id = 0;
  private box = document.getElementById('craft')!;
  constructor(private icon: (id: number) => HTMLCanvasElement, private on: { bench(): boolean; made(id: number, n: number): void; look(id: number): void }) {}
  show(id: number, bag: Bag): void {
    this.id = id;
    const r = RECIPES.get(id), head = el('p'), place = isGood(id) ? ' Ne se pose pas.' : '';
    head.append(el('b', BLOCKS[id].name), isEndless(id) ? '' : ` : ${short(bag.count(id))} dans le sac.${place}`);
    const info = el('div', '', 'info'); info.append(head);
    if (r) {
      const row = el('div', '', 'needs');
      for (const [k, n] of r.from) {
        const b = el('button', '', bag.count(k) < n ? 'lack' : '') as HTMLButtonElement;
        b.type = 'button'; b.setAttribute('aria-label', `${BLOCKS[k].name} : il en faut ${n}, tu en as ${short(bag.count(k))}`);
        b.append(this.icon(k), el('span', `${short(bag.count(k))} / ${n}`)); b.title = BLOCKS[k].name;
        b.addEventListener('click', () => this.on.look(k));
        row.append(b);
      }
      info.append(row);
      const most = bag.times(id), away = !r.hand && !this.on.bench(), go = el('div', '', 'make');
      if (away) go.append(el('p', 'Il faut être près d\'un établi.'));
      else for (const t of most > 1 ? [1, Math.min(most, 10)] : [1]) {
        const b = el('button', `Fabriquer ${r.makes * t}`) as HTMLButtonElement;
        b.type = 'button'; b.disabled = most < t;
        b.addEventListener('click', () => { const n = bag.craft(id, t); if (n) this.on.made(id, n); });
        go.append(b);
      }
      this.box.replaceChildren(info, go);
    } else {
      const uses = usesOf(id), names = uses.slice(0, 4).map(k => BLOCKS[k].name).join(', ');
      info.append(el('p', whereFrom(id) + (names ? ` Sert à fabriquer : ${names}${uses.length > 4 ? '…' : ''}.` : '')));
      this.box.replaceChildren(info);
    }
    this.box.hidden = false;
  }
  hide(): void { this.id = 0; this.box.hidden = true; }
}
