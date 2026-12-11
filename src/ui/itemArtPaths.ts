/**
 * Vocabulário dos desenhos de `itemArt`: os tipos de forma, as tintas de
 * cartaz e a mini-linguagem de caminhos SVG. Os nomes de uma letra são
 * intencionais — a tabela de desenhos (`itemArtData.ts`) tem centenas de
 * chamadas e precisa caber numa linha por forma:
 *   `c` círculo · `e` elipse · `r` retângulo (canto `q`) · `l` polilinha
 *   aberta · `p` polígono fechado · `n` número com 2 casas.
 */

export type Shape = readonly [ink: string, d: string];
export type Backdrop = 'burst' | 'seal' | 'blob' | 'card' | 'none';

export interface Art {
  readonly shapes: readonly Shape[];
  /** Selo de fundo; ausente = o da categoria. */
  readonly bg?: readonly [Backdrop, string];
}

/**
 * Tintas de letreiro: Y, R, B, G, D, O, W e X repetem as de `theme/tokens.ts`.
 * `-` = só traço; `!` = brilho branco sem traço; `.` = preto cheio.
 */
export const INK: Record<string, string> = {
  Y: '#e0b021',
  R: '#c2291f',
  B: '#2f4a9c',
  G: '#3f8a4a',
  D: '#2c5a36',
  O: '#d9691e',
  P: '#ff6fae',
  V: '#7a3cc2',
  N: '#8a4b23',
  M: '#4d2612',
  K: '#e3b877',
  W: '#e4d6b0',
  S: '#a9afb8',
  X: '#1a1612',
  T: '#f0a070',
  L: '#7fd4ff',
};
export const OUTLINE = '#1a1612';

// --- Mini-linguagem de caminhos (mantém os desenhos curtos e legíveis) -------

export const n = (value: number): string => String(Math.round(value * 100) / 100);

export function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  return `M${n(cx - rx)} ${n(cy)}a${n(rx)} ${n(ry)} 0 1 0 ${n(rx * 2)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-rx * 2)} 0Z`;
}
export const c = (cx: number, cy: number, r: number): string => ellipse(cx, cy, r, r);
export const e = ellipse;

export function r(x: number, y: number, w: number, h: number, q = 0): string {
  if (q <= 0) return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
  return (
    `M${n(x + q)} ${n(y)}h${n(w - 2 * q)}q${n(q)} 0 ${n(q)} ${n(q)}v${n(h - 2 * q)}` +
    `q0 ${n(q)} ${n(-q)} ${n(q)}h${n(-(w - 2 * q))}q${n(-q)} 0 ${n(-q)} ${n(-q)}v${n(-(h - 2 * q))}` +
    `q0 ${n(-q)} ${n(q)} ${n(-q)}Z`
  );
}

/** Polilinha aberta: l(x0,y0, x1,y1, ...). */
export function l(...points: number[]): string {
  let d = '';
  for (let i = 0; i + 1 < points.length; i += 2) {
    d += `${i === 0 ? 'M' : 'L'}${n(points[i]!)} ${n(points[i + 1]!)}`;
  }
  return d;
}
/** Polígono fechado. */
export const p = (...points: number[]): string => `${l(...points)}Z`;
