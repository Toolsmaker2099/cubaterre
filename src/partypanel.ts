import { partyLink, SAYS, type Party } from './party';
import { showQr } from './qr';

const $ = (id: string) => document.getElementById(id)!;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e;
}
/** Partage le lien avec la fenêtre de l'appareil, sinon le copie. */
const shares = () => matchMedia('(pointer: coarse)').matches && 'share' in navigator;
export const linkLabel = (): string => (shares() ? 'Envoyer le lien' : 'Copier le lien');
export async function sendLink(b: HTMLElement, code: string): Promise<void> {
  const was = b.textContent, url = partyLink(code), text = `Rejoins-moi dans Cubaterre ! Code de la partie : ${code}`;
  if (shares()) { try { await navigator.share({ title: 'Cubaterre', text, url }); } catch { /* fenêtre refermée */ } return; }
  try { await navigator.clipboard.writeText(url); b.textContent = 'Lien copié'; } catch { b.textContent = code; }
  setTimeout(() => { b.textContent = was; }, 2500);
}

/** Pendant le jeu : messages tout prêts, joueurs présents et, pour l'hôte, leurs autorisations. */
export class PartyPanel {
  open = false;
  private leaving = 0;
  constructor(private party: Party, private on: { opened(open: boolean): void; allowed(): boolean; said(text: string): void }) {
    $('says').append(...SAYS.map((t, i) => {
      const b = el('button', { type: 'button' }, t);
      b.addEventListener('click', () => { party.say(i); this.toggle(false); on.said(t); });
      return b;
    }));
    $('party-send').textContent = linkLabel();
    $('party-close').addEventListener('click', () => this.toggle(false));
    $('party-send').addEventListener('click', () => { if (party.room) void sendLink($('party-send'), party.room.code); });
    $('party-qr').addEventListener('click', () => { if (party.room) showQr(party.room.code); });
    $('view').addEventListener('pointerdown', () => this.toggle(false));
    addEventListener('keydown', e => { if (this.open && !e.repeat && e.key.toLowerCase() === 'j') { e.preventDefault(); e.stopImmediatePropagation(); this.toggle(false); } }, true);
    addEventListener('keyup', e => { if (this.open && e.code === 'Escape') this.toggle(false); });
  }
  toggle(open: boolean): void {
    if (open === this.open || (open && (!this.party.room || !this.on.allowed()))) return;
    this.open = open; this.leaving = 0; $('party').hidden = !open; document.body.classList.toggle('talking', open);
    if (open) this.refresh(); else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.on.opened(open);
  }
  refresh(): void {
    const p = this.party, me = p.mine;
    document.body.classList.toggle('together', !!p.room);
    $('b-party-n').textContent = String(p.mates.size + 1);
    $('net').hidden = !p.room || p.on;
    if (!this.open) return;
    if (!p.room) { this.toggle(false); return; }
    $('party-code').textContent = p.room.code;
    // Les présents d'abord ; les absents n'intéressent que l'hôte, qui garde leurs autorisations.
    const list = p.people.filter(q => q.on || me?.host).sort((a, b) => Number(b.host) - Number(a.host) || Number(b.on) - Number(a.on) || a.id - b.id);
    $('party-list').replaceChildren(...list.map(q => {
      const what = q.host ? 'hôte' : q.brk ? 'construit et casse partout' : q.build ? 'construit' : 'visite';
      const li = el('li', { className: q.on ? '' : 'away' }, el('p', {}, el('b', {}, q.name + (q === me ? ' (toi)' : '')), el('small', {}, q.on ? what : `absent, ${what}`)));
      if (!me?.host || q.host) return li;
      if (this.leaving === q.id) {
        const yes = el('button', { type: 'button', className: 'danger' }, 'Faire sortir'), no = el('button', { type: 'button' }, 'Annuler');
        yes.addEventListener('click', () => { this.leaving = 0; p.kick(q.id); }); no.addEventListener('click', () => { this.leaving = 0; this.refresh(); });
        li.append(el('div', { className: 'sure' }, el('span', {}, `Faire sortir ${q.name} ? Ses constructions restent.`), yes, no));
        return li;
      }
      const box = (label: string, on: boolean, set: (v: boolean) => void) => {
        const i = el('input', { type: 'checkbox', checked: on }); i.addEventListener('change', () => set(i.checked)); return el('label', {}, i, label);
      };
      const out = el('button', { type: 'button' }, 'Faire sortir'); out.addEventListener('click', () => { this.leaving = q.id; this.refresh(); });
      li.append(el('div', { className: 'rights' }, box('Construire', q.build, v => p.grant(q.id, v, v && q.brk)), box('Casser chez les autres', q.brk, v => p.grant(q.id, v || q.build, v)), out));
      return li;
    }));
  }
}
