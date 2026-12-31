import type * as THREE from 'three';
import { boxes, type Box } from './avatar';
import { boxIcon } from './trainview';

const YELLOW = 0xf4b63f, DARK = 0x3a3d4c, STEEL = 0xaab2c2, STEEL_L = 0xdfe6ee, RED = 0xe0593a;
/** Foreuse à main ; la mèche pointe vers -z. */
const DRILL_PARTS: Box[] = [
  [0, 0.42, 0.3, 0.46, 0.46, 0.56, YELLOW], [0, 0.42, 0.62, 0.34, 0.34, 0.1, DARK], [0, 0.7, 0.3, 0.12, 0.12, 0.44, DARK], [0, 0.12, 0.42, 0.14, 0.26, 0.16, DARK],
  [0, 0.42, 0.16, 0.5, 0.5, 0.08, RED], [0, 0.42, -0.02, 0.4, 0.4, 0.1, DARK],
  [0, 0.42, -0.14, 0.42, 0.42, 0.14, STEEL], [0, 0.42, -0.27, 0.33, 0.33, 0.12, STEEL_L], [0, 0.42, -0.39, 0.24, 0.24, 0.12, STEEL], [0, 0.42, -0.5, 0.15, 0.15, 0.1, STEEL_L], [0, 0.42, -0.58, 0.07, 0.07, 0.08, STEEL],
];
export const drillModel = (): THREE.BufferGeometry => boxes(DRILL_PARTS).scale(0.5, 0.5, 0.5).translate(0, -0.18, -0.1);
export const drillIcon = (): HTMLCanvasElement => boxIcon(DRILL_PARTS);
