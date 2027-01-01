import { AIR, BLOCKS, BRICKS, CONCRETE, GLASS, GRASS, IS_SHAPED, PLANKS, STONE, WATER, WOOL } from './blocks';
import { TOOLS, type Builder, type ToolId } from './builder';
import { MODELS } from './models';
import { cuboid, cylinder, dome, line, roof, wall, type Cell, type Clip } from './pattern';
import type { Box } from './avatar';
import { boxIcon } from './trainview';

const $ = (id: string) => document.getElementById(id)!;
const button = (text = '', name = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (name) b.className = name; return b; };
const at = (x: number, y: number, z: number) => ({ x, y, z });

/** Dessin en volume d'une petite construction. */
function picture(list: Cell[]): HTMLCanvasElement {
  const cells = list.filter(c => c.id !== AIR), all = (a: 'x' | 'y' | 'z') => cells.map(c => c[a]), lo = [all('x'), all('y'), all('z')].map(v => Math.min(...v)), hi = [all('x'), all('y'), all('z')].map(v => Math.max(...v) + 1);
  const size = Math.max(hi[0] - lo[0], hi[2] - lo[2], (hi[1] - lo[1]) * 0.95), k = 1 / size, solid = new Set(cells.filter(c => !IS_SHAPED[c.id]).map(c => `${c.x},${c.y},${c.z}`));
  const boxes = cells.filter(c => ![[-1, 0, 0], [0, 1, 0], [0, 0, -1]].every(([a, b, d]) => solid.has(`${c.x + a},${c.y + b},${c.z + d}`))).map((c): Box => {
    const h = BLOCKS[c.id].rail ? 0.15 : 1, thin = IS_SHAPED[c.id] && !BLOCKS[c.id].shade ? 0.5 : 1;
    return [(c.x + 0.5 - (lo[0] + hi[0]) / 2) * k, (c.y + h / 2 - lo[1]) * k + 0.5 - ((hi[1] - lo[1]) * k) / 2 - 0.12, (c.z + 0.5 - (lo[2] + hi[2]) / 2) * k, thin * k, h * k, thin * k, BLOCKS[c.id].color];
  });
  return boxIcon(boxes);
}
const cellsOf = (c: Clip): Cell[] => { const out: Cell[] = []; for (let i = 0; i < c.cells.length; i += 4) out.push({ x: c.cells[i], y: c.cells[i + 1], z: c.cells[i + 2], id: c.cells[i + 3] }); return out; };
const W = CONCRETE + 5, half = (list: Cell[], other: number) => list.map(c => (c.x > 2 ? { ...c, id: other } : c));
const ICONS: Record<Exclude<ToolId, 'coller'>, () => Cell[]> = {
  ligne: () => line(at(0, 1, 0), at(5, 1, 0), W), mur: () => wall(at(0, 1, 0), at(5, 1, 0), 4, BRICKS), sol: () => cuboid(at(0, 1, 0), at(4, 1, 4), 1, PLANKS),
  boite: () => cuboid(at(0, 1, 0), at(4, 1, 4), 4, PLANKS, 'murs'), rond: () => cylinder(at(0, 1, 0), at(3, 1, 0), 1, STONE, false), tour: () => cylinder(at(0, 1, 0), at(2, 1, 0), 8, STONE, false),
  dome: () => dome(at(0, 1, 0), at(4, 1, 0), GLASS, false), toit: () => [...cuboid(at(1, 1, 1), at(5, 1, 5), 1, PLANKS), ...roof(at(0, 2, 0), at(6, 2, 6), BRICKS, false)],
  remplacer: () => half(wall(at(0, 1, 0), at(5, 1, 0), 4, PLANKS), BRICKS), vider: () => [...cuboid(at(0, 1, 0), at(5, 1, 5), 1, GRASS), ...cuboid(at(0, 2, 0), at(5, 1, 5), 2, GRASS, 'murs')].filter(c => !(c.y > 1 && (c.x === 0 || c.z === 0))),
  aplanir: () => [...cuboid(at(0, 1, 0), at(5, 1, 5), 1, GRASS), ...cuboid(at(4, 2, 4), at(5, 2, 5), 2, WOOL + 4)], combler: () => cuboid(at(0, 1, 0), at(5, 1, 5), 2, GRASS).map(c => (c.x > 0 && c.x < 4 && c.z > 0 && c.z < 4 && c.y > 1 ? { ...c, id: WOOL + 5 } : c)),
  assecher: () => cuboid(at(0, 1, 0), at(5, 1, 5), 2, GRASS).map(c => (c.x > 0 && c.x < 5 && c.z > 0 && c.z < 5 && c.y > 1 ? { ...c, id: c.x > 2 ? WATER : AIR } : c)),
  pipette: () => [{ ...at(0, 1, 0), id: WOOL + 8 }],
  copier: () => [...cuboid(at(0, 1, 0), at(1, 1, 1), 2, PLANKS), ...cuboid(at(4, 1, 0), at(5, 1, 1), 2, WOOL + 9)], miroir: () => [...cuboid(at(0, 1, 0), at(0, 1, 0), 3, BRICKS), { ...at(1, 1, 0), id: BRICKS }, ...cuboid(at(3, 1, 0), at(3, 1, 0), 4, WOOL + 9), ...cuboid(at(6, 1, 0), at(6, 1, 0), 3, BRICKS), { ...at(5, 1, 0), id: BRICKS }],
};
const GROUPS: [string, Exclude<ToolId, 'coller'>[]][] = [['Poser vite', ['ligne', 'mur', 'sol', 'boite', 'rond', 'tour', 'dome', 'toit']], ['Modifier vite', ['remplacer', 'vider', 'aplanir', 'combler', 'assecher', 'pipette']], ['Réutiliser', ['copier', 'miroir']]];

export interface BuildHooks {
  opened(open: boolean): void; allowed(): boolean;
  start(tool: ToolId): void; model(i: number): void; mine(clip: Clip): void;
  mines(): Promise<Clip[]>; remove(i: number): Promise<void>;
  press(id: string): void; quit(): void;
}
/** Panneau « Construire » et barre de l'outil en cours. */
export class BuildPanel {
  open = false;
  private made = false; private shown = '';
  constructor(private builder: () => Builder, private on: BuildHooks) {
    $('b-build').addEventListener('click', () => this.toggle(true));
    $('build-close').addEventListener('click', () => this.toggle(false));
    $('tool-quit').addEventListener('click', () => { this.on.quit(); });
    $('view').addEventListener('pointerdown', () => this.toggle(false));
    addEventListener('keydown', e => { if (this.open && !e.repeat && !e.ctrlKey && !e.metaKey && e.code === 'KeyX') { e.preventDefault(); e.stopImmediatePropagation(); this.toggle(false); } }, true);
    addEventListener('keyup', e => { if (this.open && e.code === 'Escape') this.toggle(false); });
  }
  toggle(open: boolean): void {
    if (open === this.open || (open && !this.on.allowed())) return;
    this.open = open; $('build').hidden = !open; document.body.classList.toggle('building', open);
    if (open) { this.fill(); void this.mine(); } else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.on.opened(open);
  }
  private tile(name: string, icon: HTMLCanvasElement, go: () => void, id = ''): HTMLButtonElement {
    const b = button(), s = document.createElement('span');
    if (id) b.dataset.tool = id;
    s.textContent = name; b.append(icon, s); b.addEventListener('click', () => { go(); this.toggle(false); });
    return b;
  }
  private group(title: string, tiles: HTMLElement[]): HTMLElement[] { const h = document.createElement('h2'), d = document.createElement('div'); h.textContent = title; d.className = 'tiles'; d.append(...tiles); return [h, d]; }
  private fill(): void {
    if (this.made) return;
    this.made = true;
    $('build-in').prepend(...GROUPS.flatMap(([title, ids]) => this.group(title, ids.map(id => this.tile(TOOLS[id].name, picture(ICONS[id]()), () => this.on.start(id), id)))),
      ...this.group('Modèles tout prêts', MODELS.map((m, i) => this.tile(m.name, picture(cellsOf(m.make(m.sizes?.[0] ?? 0))), () => this.on.model(i)))));
  }
  private async mine(): Promise<void> {
    const list = await this.on.mines(), box = $('build-mine');
    box.replaceChildren(...list.map((c, i) => {
      const d = document.createElement('div'), x = button('Supprimer', 'bin');
      let sure = false;
      x.addEventListener('click', () => { if (!sure) { sure = true; x.textContent = 'Sûr ?'; x.classList.add('danger'); setTimeout(() => { sure = false; x.textContent = 'Supprimer'; x.classList.remove('danger'); }, 3000); return; } void this.on.remove(i).then(() => this.mine()); });
      d.append(this.tile(c.name, picture(cellsOf(c)), () => this.on.mine(c)), x);
      return d;
    }));
    $('build-none').hidden = list.length > 0;
  }
  /** Barre de l'outil, refaite seulement si quelque chose a changé. */
  refresh(): void {
    const b = this.builder(), tool = b.tool, mirror = !tool && !!b.mirror, chips = tool ? b.chips() : mirror ? [{ id: 'axe', text: 'Autre sens' }, { id: 'arret', text: 'Arrêter' }] : [];
    const title = tool ? b.title : 'Miroir', help = tool ? b.help : 'Ce que tu fais d\'un côté se fait aussi de l\'autre.', size = tool ? b.size : '', key = JSON.stringify([tool, mirror, title, help, size, chips]);
    if (key === this.shown) return;
    this.shown = key;
    const on = !!tool || mirror;
    $('tool').hidden = !on; document.body.classList.toggle('tooling', !!tool);
    $('b-break').textContent = tool ? 'Retirer' : 'Casser'; $('b-place').textContent = tool ? 'Point' : 'Poser';
    if (!on) return;
    $('tool-name').textContent = title; $('tool-size').textContent = size; $('tool-help').textContent = help; $('tool-quit').hidden = mirror;
    $('tool-chips').replaceChildren(...chips.map(c => {
      const e = button(c.text);
      if (c.label) e.setAttribute('aria-label', c.label);
      if ('on' in c && c.on !== undefined) e.setAttribute('aria-pressed', String(c.on));
      e.addEventListener('click', () => this.on.press(c.id));
      return e;
    }));
  }
}
