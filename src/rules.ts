import { AIR, BLOCKS, FLOW, itemOf } from './blocks';

/**
 * Règles du jeu à plusieurs, partagées par le jeu et par le serveur (serveur/partie.ts).
 * Chaque bloc posé garde le numéro de son auteur ; 0 : personne (terrain d'origine, air, eau courante).
 */
export const PROTOCOL = 3, MAX_PLAYERS = 4, NAME_LONG = 16;
/** Longueurs maximales : blocs par envoi, texte d'un panneau. */
export const MAX_EDITS = 4000, MAX_TEXT = 200;
/** Voitures dans une partie, et mèches annoncées par envoi. */
export const MAX_CARS = 400, MAX_LIT = 300;
/** Hauteur, au-dessus de tout bloc, des notes qui ne tiennent à aucune case : animaux (animals.ts), météo (weather.ts). Leur z est leur auteur. */
export const BEYOND = 1000, SKY = 1001;
export interface Rights { host: boolean; build: boolean; brk: boolean }

const free = (id: number) => id === AIR || (id >= FLOW && id < FLOW + 7);
/** Même objet dans un autre état : porte ouverte, lampe éteinte, rail qui tourne. Tout le monde peut s'en servir. */
export const sameThing = (before: number, id: number) => before > 0 && id > 0 && BLOCKS[before]?.item !== undefined && itemOf(before) === itemOf(id);

/** `before` : bloc remplacé, ou -1 si c'est le terrain d'origine. `owner` : auteur du bloc remplacé. */
export function mayChange(p: Rights, me: number, before: number, id: number, owner: number): boolean {
  if (p.host || sameThing(before, id)) return true;
  return p.build && (p.brk || owner === 0 || owner === me);
}
export const ownerAfter = (me: number, before: number, id: number, owner: number): number => (free(id) ? 0 : sameThing(before, id) ? owner : me);
/** Les explosifs abîment tout ce qui est autour : il faut pouvoir casser chez les autres. */
export const mayBlast = (p: Rights): boolean => p.host || (p.build && p.brk);
/** Texte d'un panneau, ou voiture à retirer. */
export const mayWrite = (p: Rights, me: number, owner: number): boolean => p.host || (p.build && (p.brk || owner === me));

export const cleanName = (s: unknown): string => [...String(s ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, NAME_LONG).join('').trim();

// ---- Messages, en JSON ----
export interface Person extends Rights { id: number; name: string; look: unknown; on: boolean }
/** x, y, z, yaw, pitch, drapeaux (1 au sol, 2 vole, 4 en pause, 8 assis), bloc tenu, nombre de gestes, voiture où il est monté (0 : à pied). */
export type Place = number[];
export type Sign = [x: number, y: number, z: number, text: string];
/** Un morceau : « cx,cz » puis case, bloc, auteur, à la suite. */
export type SharedChunk = [key: string, cells: number[]];
/** Voiture : numéro, auteur, sorte, x, y, z, avant, arrière, place dans la case, tournée. */
export type WireCar = [id: number, own: number, kind: number, x: number, y: number, z: number, head: number, tail: number, s: number, rev: number];
/** Convoi. `by` : joueur dont l'appareil le fait rouler ; `drv` : il est aux commandes, personne ne peut le lui prendre. `d` : distance parcourue. */
export interface WireTrain { id: number; by: number; drv: number; v: number; d: number; cars: WireCar[] }
/** Mèches allumées, à la suite : numéro, explosif, x, y, z, vx, vy, vz, durée (négative : éteinte). */
export const LIT = 9;
export type Why = 'inconnu' | 'pleine' | 'sorti' | 'ailleurs' | 'fini' | 'version';
export type ToServer =
  | { t: 'hello'; v: number; key: string; name: string; look: unknown }
  | { t: 'set'; n: number; /** x, y, z, bloc, à la suite. */ e: number[]; s?: Sign[] }
  | { t: 'pos'; p: Place } | { t: 'say'; i: number } | { t: 'look'; name: string; look: unknown }
  | { t: 'lit'; c: number[] }
  /** Convois changés d'un seul coup. `gone`, `born` : voitures retirées et ajoutées ; toutes les autres doivent se retrouver. */
  | { t: 'rail'; n: number; set: WireTrain[]; del: number[]; gone: number[]; born: number[] }
  | { t: 'grant'; id: number; build: boolean; brk: boolean } | { t: 'kick'; id: number } | { t: 'end' };
export type ToClient =
  | { t: 'world'; you: number; name: string; seed: number; kind: string; trains: WireTrain[]; signs: Sign[]; people: Person[]; chunks: SharedChunk[] }
  | { t: 'people'; people: Person[] }
  | { t: 'set'; by: number; /** x, y, z, bloc, auteur, à la suite. */ e: number[]; s?: Sign[] }
  | { t: 'ok'; n: number; /** Refusé : x, y, z, bloc (-1 : terrain d'origine), auteur, à la suite. */ no?: number[]; s?: Sign[] }
  | { t: 'lit'; by: number; c: number[] }
  /** Avec `n`, réponse à notre envoi ; s'il est refusé, `set` et `del` disent où en est vraiment la partie. */
  | { t: 'rail'; n?: number; set: WireTrain[]; del: number[] }
  | { t: 'pos'; id: number; p: Place } | { t: 'say'; id: number; i: number } | { t: 'no'; why: Why };
/** Contenu envoyé pour ouvrir un monde aux autres. */
export interface NewParty { v: number; key: string; name: string; look: unknown; world: string; seed: number; kind: string; trains: unknown; signs: Sign[]; chunks: [key: string, blocks: number[]][] }
