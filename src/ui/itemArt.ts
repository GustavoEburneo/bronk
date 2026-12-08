/**
 * ARTE DOS ITENS — substitui os emojis por desenho próprio, 100% por código.
 *
 * Direção: "cartaz de mercadinho / lambe-lambe" — o impresso barato de rua
 * brasileiro. Três regras fazem o estilo e valem para TODO ícone novo:
 *  1. CONTORNO de pincel atômico: preto, grosso, tremido (filtro de
 *     deslocamento com semente por ícone — nenhum traço sai igual ao outro);
 *  2. COR CHAPADA FORA DE REGISTRO: a tinta colorida é impressa deslocada do
 *     contorno, como serigrafia mal batida;
 *  3. PALETA CURTA de tinta de cartaz (amarelo-ovo, vermelho-oferta, azul-bic,
 *     verde-bandeira...) sobre um selo de fundo com retícula, que diz a
 *     CATEGORIA do item (arma = splash de oferta, relíquia = selo roxo, ...).
 *
 * Cada desenho é uma lista de formas `[tinta, caminho]` numa prancha 48×48; o
 * montador gera as duas camadas (cor deslocada + contorno) a partir da mesma
 * lista. O SVG final vira `background-image` (data URI): o navegador
 * rasteriza uma vez por tamanho, sem custo por frame e sem colisão de ids.
 *
 * As tabelas de dados seguem com o campo `icon` (emoji) como FALLBACK
 * textual: quem não tiver desenho aqui cai nele (ver `artIcon`). O teste
 * `itemArt.test.ts` garante que todo item das tabelas tem desenho.
 */

type Shape = readonly [ink: string, d: string];
type Backdrop = 'burst' | 'seal' | 'blob' | 'card' | 'none';

interface Art {
  readonly shapes: readonly Shape[];
  /** Selo de fundo; ausente = o da categoria. */
  readonly bg?: readonly [Backdrop, string];
}

/** Tintas de cartaz. `-` = só traço; `!` = brilho branco sem traço; `.` = preto cheio. */
const INK: Record<string, string> = {
  Y: '#ffd21f',
  R: '#e4202a',
  B: '#2447d6',
  G: '#12a150',
  D: '#0b6b34',
  O: '#ff7a1a',
  P: '#ff6fae',
  V: '#7a3cc2',
  N: '#8a4b23',
  M: '#4d2612',
  K: '#e3b877',
  W: '#f7f0dd',
  S: '#a9afb8',
  X: '#1a1612',
  T: '#f0a070',
  L: '#7fd4ff',
};
const OUTLINE = '#15120f';

// --- Mini-linguagem de caminhos (mantém os desenhos curtos e legíveis) -------

const n = (value: number): string => String(Math.round(value * 100) / 100);

function ellipse(cx: number, cy: number, rx: number, ry: number): string {
  return `M${n(cx - rx)} ${n(cy)}a${n(rx)} ${n(ry)} 0 1 0 ${n(rx * 2)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-rx * 2)} 0Z`;
}
const c = (cx: number, cy: number, r: number): string => ellipse(cx, cy, r, r);
const e = ellipse;

function r(x: number, y: number, w: number, h: number, q = 0): string {
  if (q <= 0) return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
  return (
    `M${n(x + q)} ${n(y)}h${n(w - 2 * q)}q${n(q)} 0 ${n(q)} ${n(q)}v${n(h - 2 * q)}` +
    `q0 ${n(q)} ${n(-q)} ${n(q)}h${n(-(w - 2 * q))}q${n(-q)} 0 ${n(-q)} ${n(-q)}v${n(-(h - 2 * q))}` +
    `q0 ${n(-q)} ${n(q)} ${n(-q)}Z`
  );
}

/** Polilinha aberta: l(x0,y0, x1,y1, ...). */
function l(...points: number[]): string {
  let d = '';
  for (let i = 0; i + 1 < points.length; i += 2) {
    d += `${i === 0 ? 'M' : 'L'}${n(points[i]!)} ${n(points[i + 1]!)}`;
  }
  return d;
}
/** Polígono fechado. */
const p = (...points: number[]): string => `${l(...points)}Z`;

const BOLT = p(28, 3, 11, 27, 22, 27, 18, 45, 37, 20, 26, 20, 32, 3);
const STEAM: readonly Shape[] = [
  ['-', 'M18 9q-3 -3 0 -6'],
  ['-', 'M28 9q3 -3 0 -6'],
];

// --- Desenhos ---------------------------------------------------------------

const CHINELO: readonly Shape[] = [
  ['G', 'M14 6q-8 3 -6 15q2 14 9 19q8 4 12 -3q3 -8 -1 -19q-4 -14 -14 -12Z'],
  ['Y', 'M16 12L13 27L16 28L18 17L27 27L29 24Z'],
  ['-', l(34, 10, 44, 10)],
  ['-', l(36, 19, 45, 19)],
  ['-', l(34, 28, 43, 28)],
];

const BOCAO: readonly Shape[] = [
  ['R', e(24, 26, 17, 14)],
  ['M', e(24, 27, 12, 9)],
  ['W', r(15, 16, 18, 6, 1)],
  ['-', l(21, 16, 21, 22)],
  ['-', l(27, 16, 27, 22)],
  ['P', e(24, 33, 7, 4)],
  ['-', l(5, 6, 10, 11)],
  ['-', l(43, 6, 38, 11)],
  ['-', l(24, 2, 24, 8)],
];

const MORDIDA: readonly Shape[] = [
  ['N', e(24, 25, 19, 17)],
  ['M', e(24, 28, 13, 11)],
  ['O', p(15, 14, 23.4, 14, 23, 33, 16.5, 31)],
  ['O', p(24.6, 14, 33, 14, 31.5, 30, 25, 34)],
  ['!', l(18, 18, 18.5, 27)],
  ['.', e(19, 10.5, 1.6, 1.1)],
  ['.', e(29, 10.5, 1.6, 1.1)],
  ['-', l(3, 6, 8, 10)],
  ['-', l(45, 6, 40, 10)],
];

const FOGO: readonly Shape[] = [
  ['X', e(24, 42, 13, 3.5)],
  ['O', 'M24 3q13 13 11 25a10 12 0 0 1 -21 2q-2 -9 4 -13q0 6 4 6q-2 -10 2 -20Z'],
  ['Y', 'M24 23q6 7 4 13a4.5 5 0 0 1 -8 0q0 -6 4 -13Z'],
];

const ART: Record<string, Art> = {
  // ---- moeda e miudezas da HUD ---------------------------------------------
  banana: {
    bg: ['none', ''],
    shapes: [
      ['Y', 'M9 9q0 24 20 30q9 2 13 -5q-17 -1 -25 -25Z'],
      ['N', p(8, 4, 15, 5, 17, 14, 9, 9)],
      ['N', p(39, 32, 44, 33, 42, 38)],
      ['-', 'M13 13q4 16 22 23'],
    ],
  },
  caixote: {
    bg: ['none', ''],
    shapes: [
      ['K', r(7, 11, 34, 29, 1)],
      ['-', l(7, 20, 41, 20)],
      ['-', l(7, 31, 41, 31)],
      ['-', l(15, 11, 15, 40)],
      ['-', l(33, 11, 33, 40)],
      ['.', c(11, 15.5, 1)],
      ['.', c(37, 35.5, 1)],
    ],
  },
  raspadinha: {
    bg: ['none', ''],
    shapes: [
      ['Y', r(4, 11, 40, 26, 2)],
      ['S', r(9, 17, 17, 14)],
      ['-', l(11, 28, 15, 20, 17, 28, 21, 20, 23, 28)],
      ['R', c(35, 24, 6)],
      ['!', l(33, 21, 33, 26)],
    ],
  },
  figurinha: {
    shapes: [
      ['W', r(10, 5, 27, 38, 2)],
      ['B', r(13, 8, 21, 24)],
      ['Y', p(23.5, 10, 26, 16, 32.5, 16.5, 27.5, 20.5, 29, 27, 23.5, 23.5, 18, 27, 19.5, 20.5, 14.5, 16.5, 21, 16)],
      ['Y', r(13, 35, 21, 5)],
      ['-', l(40, 6, 45, 2)],
      ['-', l(41, 13, 46, 12)],
    ],
  },

  // ---- habilidades ----------------------------------------------------------
  mordida: { bg: ['none', ''], shapes: MORDIDA },
  cartas: {
    bg: ['none', ''],
    shapes: [
      ['W', p(8, 17, 37, 7, 44, 28, 15, 38)],
      ['-', l(8, 17, 28, 25, 37, 7)],
      ['R', c(28, 26, 3.5)],
      ['-', l(2, 28, 9, 26)],
      ['-', l(3, 36, 11, 33)],
      ['-', l(8, 43, 15, 41)],
    ],
  },
  fumaca: {
    bg: ['none', ''],
    shapes: [
      ['S', 'M11 32a7 7 0 0 1 1 -14a9 9 0 0 1 17 -4a8 8 0 0 1 10 12a6 6 0 0 1 -3 11h-22a6 6 0 0 1 -3 -5Z'],
      ['!', 'M16 30a5 5 0 0 1 2 -9a6 6 0 0 1 11 -1'],
      ['O', r(19, 39, 14, 5, 2)],
      ['-', l(5, 41.5, 43, 41.5)],
    ],
  },
  esquiva: {
    bg: ['none', ''],
    shapes: [
      ['Y', p(13, 19, 28, 19, 28, 9, 45, 24, 28, 39, 28, 29, 13, 29)],
      ['-', l(2, 17, 9, 17)],
      ['-', l(4, 24, 9, 24)],
      ['-', l(2, 31, 9, 31)],
    ],
  },

  // ---- passivas -------------------------------------------------------------
  pimenta: {
    shapes: [
      ['X', r(13, 16, 22, 26, 3)],
      ['R', r(11, 8, 26, 9, 2)],
      ['Y', r(13, 22, 22, 14)],
      ['R', p(26, 23, 19, 30, 23.5, 30, 21.5, 35.5, 29, 28, 24.5, 28)],
      ['-', l(15, 11, 15, 14)],
      ['-', l(20, 11, 20, 14)],
    ],
  },
  bocao: { shapes: BOCAO },
  cafe: {
    shapes: [
      ['L', p(12, 12, 36, 12, 32, 42, 16, 42)],
      ['M', p(13.2, 21, 34.8, 21, 32, 42, 16, 42)],
      ['-', l(20, 21, 21, 42)],
      ['-', l(28, 21, 27, 42)],
      ['!', l(16, 15, 17, 19)],
      ...STEAM,
    ],
    bg: ['blob', 'Y'],
  },
  chinelo: { shapes: CHINELO },
  marmita: {
    shapes: [
      ['S', p(7, 24, 41, 24, 37, 41, 11, 41)],
      ['W', e(24, 24, 17, 5)],
      ['O', e(20, 13, 8, 6)],
      ['W', r(26, 10.5, 12, 4, 2)],
      ['W', c(39, 10, 2.6)],
      ['W', c(39, 15, 2.6)],
      ['-', l(14, 30, 15, 39)],
      ['-', l(21, 31, 21.5, 40)],
      ['-', l(27, 31, 26.5, 40)],
      ['-', l(34, 30, 33, 39)],
    ],
  },
  ima: {
    shapes: [
      ['R', 'M9 8h10v16a5 5 0 0 0 10 0v-16h10v16a15 15 0 0 1 -30 0Z'],
      ['S', r(9, 8, 10, 7)],
      ['S', r(29, 8, 10, 7)],
      ['-', l(5, 2, 8, 5)],
      ['-', l(24, 13, 24, 18)],
      ['-', l(43, 2, 40, 5)],
      ['!', 'M13 26q1 9 9 10'],
    ],
    bg: ['blob', 'Y'],
  },
  capa: {
    shapes: [
      ['X', 'M12 16q-7 14 -3 27h30q4 -13 -3 -27q-6 -4 -12 -4q-6 0 -12 4Z'],
      ['X', p(19, 4, 29, 4, 27, 13, 21, 13)],
      ['Y', r(19.5, 10.5, 9, 3.5)],
      ['!', 'M15 22q-3 9 0 16'],
      ['!', 'M30 20q4 8 2 18'],
      ['L', 'M39 4q3.5 6 0 8q-3.5 -2 0 -8Z'],
      ['L', 'M6 6q3.5 6 0 8q-3.5 -2 0 -8Z'],
    ],
    bg: ['blob', 'G'],
  },
  capacete: {
    shapes: [
      ['Y', 'M8 30a16 17 0 0 1 32 0Z'],
      ['Y', r(4, 30, 40, 6, 2)],
      ['O', r(21, 12, 6, 18)],
      ['W', p(29, 17, 38, 22, 36, 27, 27, 22)],
      ['-', l(13, 25, 16, 21, 13, 17)],
    ],
  },
  soro: {
    shapes: [
      ['W', p(14, 16, 34, 16, 32, 44, 16, 44)],
      ['X', r(12, 9, 24, 8, 2)],
      ['R', r(20, 3, 8, 7, 1)],
      ['G', p(14.6, 22, 33.4, 22, 32.4, 36, 15.6, 36)],
      ['-', 'M20.5 27q3.5 -4 6.5 -0.5q1 3 -3 4.5'],
      ['.', c(24, 33.6, 1.1)],
    ],
  },
  dado: {
    shapes: [
      ['W', r(7, 15, 26, 26, 3)],
      ['W', p(10, 15, 19, 6, 43, 6, 33, 15)],
      ['S', p(33, 15, 43, 6, 43, 31, 33, 41)],
      ['.', c(13.5, 21.5, 2.3)],
      ['.', c(26.5, 21.5, 2.3)],
      ['.', c(13.5, 34.5, 2.3)],
      ['.', c(26.5, 34.5, 2.3)],
      ['.', c(20, 28, 2.3)],
      ['.', e(27, 10.5, 2.6, 1.6)],
      ['.', c(38, 22, 1.8)],
    ],
    bg: ['blob', 'R'],
  },
  rodo: {
    shapes: [
      ['K', p(22, 2, 26, 2, 26, 27, 22, 27)],
      ['R', r(5, 27, 38, 6, 1)],
      ['X', r(5, 33, 38, 4)],
      ['L', 'M3 46q5 -6 10.5 0q5 -6 10.5 0q5 -6 10.5 0q5 -6 10.5 0Z'],
    ],
    bg: ['blob', 'Y'],
  },
  // Acessórios de arma (2026-12-07).
  levemais: {
    shapes: [
      // Etiqueta de oferta com "+1".
      ['Y', p(6, 20, 18, 8, 43, 8, 43, 40, 18, 40, 6, 28)],
      ['W', c(14, 24, 2.6)],
      ['R', r(21, 22, 10, 4)],
      ['R', r(24, 19, 4, 10)],
      ['-', l(35, 18, 38, 15, 38, 31)],
      ['-', l(34, 31, 42, 31)],
    ],
    bg: ['burst', 'R'],
  },
  pilha: {
    shapes: [
      ['S', r(20, 3, 8, 5, 1)],
      ['X', r(14, 7, 20, 38, 3)],
      ['O', r(14, 7, 20, 13, 3)],
      ['Y', p(26, 22, 18, 33, 23, 33, 21, 42, 30, 29, 25, 29)],
      ['!', 'M17 12v8'],
    ],
    bg: ['blob', 'B'],
  },
  fermento: {
    shapes: [
      // Lata com a massa crescendo para fora.
      ['R', r(11, 22, 26, 22, 2)],
      ['W', r(11, 28, 26, 9)],
      ['-', l(16, 32.5, 32, 32.5)],
      ['K', 'M9 22q-4 -8 4 -10q0 -8 9 -6q5 -5 10 1q8 -1 7 7q5 4 0 8Z'],
      ['!', 'M15 16q2 -4 6 -3'],
    ],
    bg: ['blob', 'Y'],
  },
  // Drop de banana (2026-12-07): a banana da moeda com um "+" de oferta.
  feirante: {
    shapes: [
      ['Y', 'M9 9q0 24 20 30q9 2 13 -5q-17 -1 -25 -25Z'],
      ['N', p(8, 4, 15, 5, 17, 14, 9, 9)],
      ['N', p(39, 32, 44, 33, 42, 38)],
      ['-', 'M13 13q4 16 22 23'],
      ['R', r(28, 10, 14, 5, 1)],
      ['R', r(32.5, 5.5, 5, 14, 1)],
    ],
    bg: ['burst', 'G'],
  },
  trocado: {
    shapes: [
      ['G', p(4, 17, 33, 9, 38, 26, 9, 34)],
      ['W', c(21, 21.5, 4.5)],
      ['Y', c(32, 32, 9)],
      ['-', l(32, 27.5, 32, 36.5)],
      ['Y', c(15, 38, 6)],
      ['-', l(13, 36, 17, 40)],
    ],
  },

  // ---- armas ---------------------------------------------------------------
  peao: {
    shapes: [
      ['N', 'M9 14h30q0 12 -15 26q-15 -14 -15 -26Z'],
      ['R', r(17, 5, 14, 9, 2)],
      ['Y', p(9.6, 19, 38.4, 19, 37, 24, 11, 24)],
      ['S', p(21.5, 38, 26.5, 38, 24, 46)],
      ['-', 'M39 14q8 4 4 12q-3 6 2 10'],
    ],
    bg: ['burst', 'L'],
  },
  rojao: {
    shapes: [
      ['K', p(13, 33, 15, 35, 5, 46, 3, 44)],
      ['R', p(11, 29, 27, 9, 36, 16, 20, 36)],
      ['Y', p(15.8, 23, 20.6, 17, 29.6, 24, 24.8, 30)],
      ['B', p(27, 9, 36, 16, 41, 3)],
      ['O', p(13, 37, 7, 34, 9, 39, 4, 41, 10, 43, 10, 47, 15, 42)],
    ],
  },
  capotao: {
    shapes: [
      ['K', c(24, 24, 17)],
      ['M', p(24, 16, 32, 22, 29, 31, 19, 31, 16, 22)],
      ['-', l(24, 16, 24, 7)],
      ['-', l(32, 22, 40, 19)],
      ['-', l(29, 31, 34, 38)],
      ['-', l(19, 31, 14, 38)],
      ['-', l(16, 22, 8, 19)],
      ['!', 'M12 17q3 -6 8 -7'],
    ],
    bg: ['burst', 'G'],
  },
  gatoluz: {
    shapes: [
      ['-', 'M2 9q11 9 22 0q11 9 22 0'],
      ['X', r(3, 31, 11, 9, 2)],
      ['-', l(6.5, 31, 6.5, 26)],
      ['-', l(10.5, 31, 10.5, 26)],
      ['Y', BOLT],
    ],
    bg: ['burst', 'B'],
  },
  dende: {
    shapes: [
      ['N', 'M5 21h38q0 21 -19 21q-19 0 -19 -21Z'],
      ['O', e(24, 21, 19, 5.5)],
      ['Y', c(17, 21, 2.6)],
      ['Y', c(28, 20, 3.2)],
      ['O', 'M24 3q4.5 7 0 10q-4.5 -3 0 -10Z'],
      ['O', 'M37 7q3 5 0 7q-3 -2 0 -7Z'],
      ['-', l(5, 27, 1, 25)],
      ['-', l(43, 27, 47, 25)],
    ],
    bg: ['burst', 'Y'],
  },
  chuvacoco: {
    shapes: [
      ['G', c(24, 28, 15)],
      ['W', e(24, 16.5, 7.5, 3.2)],
      ['R', p(23, 16, 26, 16, 34, 1, 31, 1)],
      ['!', 'M13 27q0 8 7 12'],
      ['-', l(7, 3, 7, 11)],
      ['-', l(41, 6, 41, 13)],
      ['-', l(15, 1, 15, 6)],
    ],
  },

  // ---- relíquias -----------------------------------------------------------
  'santo-antonio': {
    shapes: [
      ['Y', c(24, 35, 10.5)],
      ['T', e(19, 4.5, 3.4, 2.6)],
      ['T', e(29, 4.5, 3.4, 2.6)],
      ['N', p(12, 6, 36, 6, 30, 28, 18, 28)],
      ['N', p(13, 12, 5, 24, 10, 27, 17, 18)],
      ['N', p(35, 12, 43, 24, 38, 27, 31, 18)],
      ['W', r(15, 15, 18, 3.2)],
      ['T', c(24, 35, 6.5)],
      ['.', c(21.6, 34.5, 1)],
      ['.', c(26.4, 34.5, 1)],
      ['-', 'M22 38.5q2 -2 4 0'],
    ],
  },
  'cafe-requentado': {
    shapes: [
      ['R', r(13, 14, 19, 30, 3)],
      ['W', r(15, 5, 15, 9, 2)],
      ['W', p(13, 16, 7, 12, 13, 21)],
      ['-', 'M32 20q10 0 10 9q0 9 -10 9'],
      ['Y', c(22.5, 28, 5)],
      ['W', c(22.5, 28, 1.8)],
    ],
    bg: ['seal', 'Y'],
  },
  figa: {
    shapes: [
      ['N', r(17, 34, 14, 11, 1)],
      ['N', e(23, 11, 4, 6.5)],
      ['N', 'M12 18q0 -6 6 -6h12q6 0 6 6v12q0 8 -8 8h-8q-8 0 -8 -8Z'],
      ['-', l(19, 19, 19, 30)],
      ['-', l(25, 19, 25, 30)],
      ['-', l(31, 20, 31, 29)],
      ['Y', r(17, 38, 14, 3)],
    ],
    bg: ['seal', 'Y'],
  },
  ferradura: {
    shapes: [
      ['S', 'M8 6h9v17a7 7 0 0 0 14 0v-17h9v17a16 16 0 0 1 -32 0Z'],
      ['.', c(12.5, 12, 1.4)],
      ['.', c(12.5, 23, 1.4)],
      ['.', c(35.5, 12, 1.4)],
      ['.', c(35.5, 23, 1.4)],
      ['.', c(24, 35, 1.4)],
      ['.', c(16, 31.5, 1.4)],
      ['.', c(32, 31.5, 1.4)],
    ],
  },
  fitinha: {
    shapes: [
      ['R', p(17, 22, 10, 45, 18, 41, 22, 46, 27, 23)],
      ['R', 'M3 13q10 -9 21 0q10 8 21 0v9q-11 8 -21 0q-11 -9 -21 0Z'],
      ['R', c(22, 19.5, 4.5)],
      ['!', l(7, 15, 12, 13)],
      ['!', l(32, 20, 38, 20)],
    ],
    bg: ['seal', 'Y'],
  },
  cuscuzeira: {
    shapes: [
      ['S', r(9, 21, 30, 22, 2)],
      ['S', 'M8 21q16 -13 32 0Z'],
      ['X', c(24, 12, 2.8)],
      ['-', l(9, 28, 3, 28)],
      ['-', l(39, 28, 45, 28)],
      ['.', c(18, 30, 1.1)],
      ['.', c(24, 30, 1.1)],
      ['.', c(30, 30, 1.1)],
      ['.', c(21, 36, 1.1)],
      ['.', c(27, 36, 1.1)],
      ['-', 'M17 6q-2 -2 0 -4'],
      ['-', 'M31 6q2 -2 0 -4'],
    ],
  },
  'espada-sao-jorge': {
    shapes: [
      ['D', p(27, 33, 39, 9, 32, 33)],
      ['G', p(16, 33, 7, 12, 22, 33)],
      ['G', p(20.5, 33, 20, 3, 27.5, 33)],
      ['-', l(23.5, 12, 24, 30)],
      ['O', p(13, 33, 35, 33, 32, 46, 16, 46)],
      ['-', l(15, 37, 33, 37)],
    ],
    bg: ['seal', 'Y'],
  },
  'chave-portao': {
    shapes: [
      ['K', p(6, 29, 19, 29, 19, 45, 6, 45)],
      ['-', l(12.5, 29, 13.5, 22)],
      ['Y', p(19, 14, 40, 31, 36, 35, 33, 32, 30, 35, 27, 32, 16, 20)],
      ['Y', c(14, 14, 9)],
      ['W', c(14, 14, 3.4)],
      ['-', l(9, 35, 16, 35)],
      ['-', l(9, 39, 14, 39)],
    ],
  },

  // ---- fusões ---------------------------------------------------------------
  malagueta: {
    shapes: [
      ['O', p(9, 34, 3, 24, 9, 27, 8, 16, 15, 26)],
      ['R', 'M31 10q11 10 3 23q-8 12 -24 10q11 -6 13 -19q1 -8 8 -14Z'],
      ['G', p(28, 5, 34, 4, 35, 11, 29, 13)],
      ['!', 'M35 17q4 7 -1 14'],
    ],
    bg: ['burst', 'Y'],
  },
  mototaxi: {
    shapes: [
      ['Y', p(7, 31, 17, 23, 30, 23, 33, 11, 38, 11, 39, 31)],
      ['X', r(15, 19, 14, 5, 2)],
      ['-', l(30, 10, 41, 9)],
      ['X', c(12, 36, 7)],
      ['S', c(12, 36, 2.4)],
      ['X', c(36, 36, 7)],
      ['S', c(36, 36, 2.4)],
      ['-', l(1, 20, 8, 20)],
      ['-', l(2, 26, 6, 26)],
    ],
  },
  megafone: {
    shapes: [
      ['X', r(16, 28, 6, 14, 1)],
      ['R', p(11, 17, 34, 5, 34, 39, 11, 27)],
      ['W', r(5, 16, 7, 12, 1)],
      ['W', e(34, 22, 3, 17)],
      ['-', 'M40 15q4 7 0 14'],
      ['-', 'M44 10q7 12 0 24'],
    ],
    bg: ['burst', 'Y'],
  },
  'pf-completo': {
    shapes: [
      ['W', e(24, 28, 21, 14)],
      ['-', e(24, 28, 16, 10)],
      ['M', e(31, 24, 8, 5.5)],
      ['W', e(16, 25, 8, 5.5)],
      ['.', c(14, 24, 0.8)],
      ['.', c(18, 26.5, 0.8)],
      ['W', e(24, 33, 8, 4.5)],
      ['Y', c(24, 33, 2.6)],
      ['G', p(36, 30, 41, 26, 40, 33)],
    ],
  },
  'album-completo': {
    shapes: [
      ['G', r(8, 7, 32, 36, 2)],
      ['D', r(8, 7, 7, 36)],
      ['Y', p(27.5, 13, 30, 20, 37, 20.5, 31.5, 25, 33.5, 32, 27.5, 28, 21.5, 32, 23.5, 25, 18, 20.5, 25, 20)],
      ['W', r(19, 35, 17, 4)],
    ],
    bg: ['burst', 'Y'],
  },
  'armadura-papelao': {
    shapes: [
      ['K', p(9, 11, 39, 11, 36, 44, 12, 44)],
      ['M', e(24, 11, 7, 3.2)],
      ['S', p(21, 14, 27, 14, 27.6, 44, 20.4, 44)],
      ['-', l(14.5, 31, 14.5, 22)],
      ['-', l(11.5, 25, 14.5, 21.5, 17.5, 25)],
      ['-', l(33.5, 31, 33.5, 22)],
      ['-', l(30.5, 25, 33.5, 21.5, 36.5, 25)],
    ],
  },

  // ---- maldições (santinhos) ----------------------------------------------
  pressa: {
    shapes: [
      ['Y', c(26, 24, 15)],
      ['W', c(26, 24, 10.5)],
      ['-', l(26, 24, 26, 16)],
      ['-', l(26, 24, 32, 27)],
      ['R', r(22, 5, 8, 4, 1)],
      ['-', l(1, 16, 8, 16)],
      ['-', l(1, 24, 6, 24)],
      ['-', l(1, 32, 8, 32)],
    ],
  },
  lotacao: {
    shapes: [
      ['X', r(11, 38, 7, 6, 1)],
      ['X', r(30, 38, 7, 6, 1)],
      ['R', r(8, 6, 32, 34, 4)],
      ['Y', r(15, 8.5, 18, 4)],
      ['L', r(12, 15, 24, 12, 1)],
      ['.', c(17.5, 23.5, 3)],
      ['.', c(24, 22, 3)],
      ['.', c(30.5, 23.5, 3)],
      ['Y', c(14, 33.5, 2.6)],
      ['Y', c(34, 33.5, 2.6)],
    ],
  },
  'mau-olhado': {
    shapes: [
      ['W', 'M3 24q21 -21 42 0q-21 21 -42 0Z'],
      ['B', c(24, 24, 8.5)],
      ['.', c(24, 24, 3.8)],
      ['!', c(21, 21, 1.6)],
      ['-', l(10, 13, 7, 8)],
      ['-', l(24, 9, 24, 3)],
      ['-', l(38, 13, 41, 8)],
      ['L', 'M36 33q4 7 0 9.5q-4 -2.5 0 -9.5Z'],
    ],
  },

  // ---- propostas do orelhão ----------------------------------------------
  bico: {
    shapes: [
      ['K', p(21, 17, 27, 17, 28, 46, 20, 46)],
      ['S', 'M8 6h26q8 0 8 9h-8v4h-26Z'],
      ['-', l(15, 6, 15, 19)],
    ],
  },
  rush: {
    shapes: [
      ['X', r(14, 3, 20, 42, 4)],
      ['R', c(24, 11.5, 4.8)],
      ['Y', c(24, 24, 4.8)],
      ['G', c(24, 36.5, 4.8)],
      ['-', l(14, 11, 7, 8)],
      ['-', l(34, 11, 41, 8)],
    ],
    bg: ['blob', 'Y'],
  },
  cobranca: {
    shapes: [
      ['W', p(6, 12, 40, 7, 43, 35, 9, 40)],
      ['-', 'M28 13q-7 -2 -7 3q0 4 6 4.5q1 5.5 -7 3.5'],
      ['-', l(24, 10, 25, 27)],
      ['.', p(13, 31, 15, 30.8, 15.6, 37, 13.6, 37.2)],
      ['.', p(18, 30.4, 22, 30, 22.6, 36.2, 18.6, 36.6)],
      ['.', p(25, 29.8, 26.5, 29.6, 27.1, 35.8, 25.6, 36)],
      ['.', p(30, 29.2, 34, 28.8, 34.6, 35, 30.6, 35.4)],
      ['.', p(37, 28.6, 38.5, 28.4, 39.1, 34.6, 37.6, 34.8)],
    ],
    bg: ['blob', 'R'],
  },

  // ---- talentos da loja -----------------------------------------------------
  feijoada: {
    shapes: [
      ['X', 'M6 20h36v8q0 14 -18 14q-18 0 -18 -14Z'],
      ['M', e(24, 20, 17, 5.5)],
      ['O', c(18, 20, 2.3)],
      ['W', c(27, 19, 2.3)],
      ['G', p(31, 21, 35, 19, 34, 23)],
      ['-', l(6, 25, 1, 23)],
      ['-', l(42, 25, 47, 23)],
      ...STEAM,
    ],
  },
  casca: {
    shapes: [
      ['O', 'M24 3q4 13 13 23q4 13 -13 16q-17 -3 -13 -16q9 -10 13 -23Z'],
      ['!', 'M17 28q0 7 6 9'],
      ['.', c(27, 27, 0.9)],
      ['.', c(22, 21, 0.9)],
      ['.', c(30, 34, 0.9)],
      ['.', c(24, 33, 0.9)],
    ],
  },
  tenis: {
    shapes: [
      ['W', 'M5 26l11 -12l8 7l15 6q6 2 4 10h-38Z'],
      ['R', r(4, 36, 40, 6, 2)],
      ['B', p(21, 28, 34, 28, 30, 33, 17, 33)],
      ['-', l(17, 19, 21, 16)],
      ['-', l(20, 22, 24, 19)],
      ['.', c(11, 30, 1.2)],
    ],
  },
  despertador: {
    shapes: [
      ['Y', c(12, 11, 5.5)],
      ['Y', c(36, 11, 5.5)],
      ['-', l(13, 41, 9, 46)],
      ['-', l(35, 41, 39, 46)],
      ['R', c(24, 27, 15)],
      ['W', c(24, 27, 10.5)],
      ['-', l(24, 27, 24, 19)],
      ['-', l(24, 27, 30, 30)],
    ],
  },
  cha: {
    shapes: [
      ['W', e(23, 42, 17, 3.5)],
      ['-', 'M35 23q9 0 7 8q-2 6 -9 5'],
      ['W', 'M9 18h28q0 23 -14 23q-14 0 -14 -23Z'],
      ['G', e(23, 18, 14, 4.5)],
      ['-', l(29, 18, 37, 9)],
      ['Y', r(33, 2, 9, 8)],
    ],
  },
  bolso: {
    shapes: [
      ['Y', c(19, 11, 6)],
      ['G', p(26, 2, 38, 5, 36, 14, 24, 11)],
      ['B', 'M8 11h32v18q0 13 -16 15q-16 -2 -16 -15Z'],
      ['!', 'M13 16h22v12q0 9 -11 11q-11 -2 -11 -11Z'],
    ],
  },
  cracha: {
    shapes: [
      ['-', l(16, 1, 24, 12)],
      ['-', l(32, 1, 24, 12)],
      ['W', r(11, 11, 26, 34, 2)],
      ['L', r(16, 16, 16, 15)],
      ['.', c(24, 22, 3.2)],
      ['.', 'M17.5 31q6.5 -9 13 0Z'],
      ['G', r(16, 35, 16, 5)],
    ],
  },
  coelho: {
    shapes: [
      ['W', 'M17 9q11 -2 13 9l-2 19q-2 10 -8 8q-8 -1 -6 -12Z'],
      ['Y', r(16, 4, 15, 8, 2)],
      ['-', c(23.5, 3, 2)],
      ['-', l(19, 38, 19, 44)],
      ['-', l(23, 39, 23, 45)],
      ['P', e(22, 30, 2.6, 3.4)],
    ],
  },
  penca: {
    shapes: [
      // Três bananas saindo do mesmo talo.
      ['N', r(20, 3, 8, 8, 2)],
      ['Y', 'M21 9q-14 8 -14 24q0 8 6 11q-1 -18 12 -32Z'],
      ['Y', 'M27 9q14 8 14 24q0 8 -6 11q1 -18 -12 -32Z'],
      ['Y', 'M20 10h8q3 18 -4 35q-7 -17 -4 -35Z'],
      ['-', 'M24 14q1 14 0 26'],
    ],
  },

  // ---- maestria (os que não reaproveitam desenho) ---------------------------
  raio: { shapes: [['Y', BOLT]], bg: ['blob', 'B'] },
  'cap-couro': {
    shapes: [
      ['N', 'M24 4l16 5v12q0 15 -16 23q-16 -8 -16 -23v-12Z'],
      ['!', 'M24 9l11 3.5v9q0 11 -11 17.5'],
      ['-', l(19, 20, 29, 30)],
      ['-', l(29, 20, 19, 30)],
    ],
  },
  'cap-lama': {
    shapes: [
      ['N', 'M24 3q15 19 15 27a15 15 0 0 1 -30 0q0 -8 15 -27Z'],
      ['!', 'M15 29q0 8 7 11'],
      ['N', c(40, 12, 3)],
      ['N', c(7, 16, 2.2)],
    ],
  },
  'cap-casca': {
    shapes: [
      ['G', 'M3 25l25 -9q14 -1 17 10q-3 11 -17 11l-25 -5Z'],
      ['W', p(6, 27, 9, 32, 12, 27, 15, 32, 18, 27, 21, 32, 24, 27, 27, 32, 30, 27)],
      ['W', c(34, 19, 4.6)],
      ['.', c(35, 19, 1.8)],
      ['.', c(6, 23.5, 0.9)],
    ],
  },
  'cap-trote': {
    shapes: [
      ['N', e(24, 32, 10, 9)],
      ['N', e(10, 20, 4.5, 5.5)],
      ['N', e(19, 11, 4.5, 5.5)],
      ['N', e(30, 11, 4.5, 5.5)],
      ['N', e(39, 20, 4.5, 5.5)],
    ],
  },
  'cap-mergulho': {
    shapes: [
      ['B', 'M3 31q8 -24 23 -18q9 4 4 13q11 -5 15 5v13h-42Z'],
      ['!', 'M9 30q6 -14 15 -12'],
      ['W', c(33, 11, 2.2)],
      ['W', c(40, 17, 1.6)],
    ],
  },
  'car-selo': {
    shapes: [
      ['W', r(7, 7, 34, 34)],
      ['G', r(12, 12, 24, 24)],
      ['Y', c(24, 24, 7)],
      ['-', 'M4 42q10 -4 18 2'],
      ['-', 'M4 46q10 -4 18 1'],
    ],
  },
  'car-registrada': {
    shapes: [
      ['W', r(4, 11, 40, 27, 1)],
      ['-', l(4, 11, 24, 27, 44, 11)],
      ['R', c(24, 27, 4.6)],
    ],
  },
  'car-ar': {
    shapes: [
      ['W', c(23, 25, 18)],
      ['R', c(23, 25, 12)],
      ['W', c(23, 25, 6)],
      ['.', c(23, 25, 2)],
      ['-', l(23, 25, 41, 7)],
      ['Y', p(41, 7, 46, 5, 43, 11)],
    ],
  },
  'car-rota': {
    shapes: [
      ['K', p(4, 9, 17, 14, 31, 9, 44, 14, 44, 41, 31, 36, 17, 41, 4, 36)],
      ['-', l(17, 14, 17, 41)],
      ['-', l(31, 9, 31, 36)],
      ['R', p(34, 17, 37, 20, 40, 17, 42, 19, 39, 22, 42, 25, 40, 27, 37, 24, 34, 27, 32, 25, 35, 22, 32, 19)],
      ['.', c(10, 31, 1.6)],
      ['.', c(15, 27, 1.2)],
      ['.', c(21, 26, 1.2)],
      ['.', c(27, 24, 1.2)],
    ],
  },
  'car-malote': {
    shapes: [
      ['-', 'M17 12q7 -12 14 0'],
      ['B', r(10, 11, 28, 33, 7)],
      ['Y', r(15, 26, 18, 12, 2)],
      ['-', l(15, 31, 33, 31)],
      ['.', c(24, 31, 1.5)],
    ],
  },
  'car-bike': {
    shapes: [
      ['W', c(11, 33, 9)],
      ['W', c(37, 33, 9)],
      ['-', l(11, 33, 21, 17, 33, 17, 37, 33)],
      ['-', l(21, 17, 26, 33, 11, 33)],
      ['-', l(33, 17, 31, 10, 37, 9)],
      ['X', r(16, 13, 10, 4, 2)],
    ],
  },
  'car-cachorro': {
    shapes: [
      ['N', p(10, 13, 3, 30, 15, 25)],
      ['N', p(38, 13, 45, 30, 33, 25)],
      ['K', 'M10 13l9 5h10l9 -5v19q-14 13 -28 0Z'],
      ['.', c(18, 24, 1.8)],
      ['.', c(30, 24, 1.8)],
      ['.', e(24, 31, 3.4, 2.4)],
      ['P', r(21.5, 35, 5, 7, 2)],
    ],
  },
  'car-colete': {
    shapes: [
      ['O', 'M11 6h8l5 9l5 -9h8l4 9v29h-34v-29Z'],
      ['Y', r(7, 25, 34, 5)],
      ['Y', r(7, 34, 34, 5)],
      ['-', l(24, 15, 24, 44)],
    ],
  },
  'chu-abanador': {
    shapes: [
      ['N', r(21.5, 26, 5, 20, 1)],
      ['K', p(24, 28, 4, 11, 15, 3, 33, 3, 44, 11)],
      ['-', l(24, 28, 13, 6)],
      ['-', l(24, 28, 24, 3)],
      ['-', l(24, 28, 35, 6)],
      ['-', l(9, 14, 39, 14)],
    ],
  },
  'chu-fogo-alto': {
    shapes: [
      ['R', 'M24 1q15 17 13 31a13 13 0 0 1 -26 0q-2 -15 13 -31Z'],
      ['O', 'M24 13q9 11 8 20a8 9 0 0 1 -16 0q-1 -9 8 -20Z'],
      ['Y', 'M24 26q4 5 3.5 9a3.5 4.5 0 0 1 -7 0q-0.5 -4 3.5 -9Z'],
    ],
  },
  'chu-avental': {
    shapes: [
      ['-', 'M18 9q6 -11 12 0'],
      ['N', 'M18 9h12v10l9 4v22h-30v-22l9 -4Z'],
      ['K', r(17, 28, 14, 9, 1)],
      ['-', l(24, 28, 24, 37)],
      ['-', l(8, 22, 3, 24)],
      ['-', l(40, 22, 45, 24)],
    ],
  },
  'chu-sal': {
    shapes: [
      ['W', p(14, 19, 34, 19, 36, 45, 12, 45)],
      ['S', 'M14 19q10 -16 20 0Z'],
      ['.', c(21, 14, 0.9)],
      ['.', c(24, 12, 0.9)],
      ['.', c(27, 14, 0.9)],
      ['B', r(13.4, 27, 21.2, 9)],
      ['-', l(40, 6, 42, 9)],
      ['-', l(43, 14, 45, 17)],
      ['-', l(38, 13, 39, 16)],
    ],
  },
  'chu-picanha': {
    shapes: [
      ['R', 'M6 24q2 -14 19 -14q17 0 17 13q0 13 -15 15q-19 2 -21 -14Z'],
      ['W', 'M6 24q2 -14 19 -14q17 0 17 13q-4 -8 -17 -8q-13 0 -19 9Z'],
      ['-', l(16, 24, 21, 33)],
      ['-', l(24, 22, 29, 32)],
      ['-', l(32, 22, 35, 29)],
    ],
  },
  'chu-farofa': {
    shapes: [
      ['Y', 'M8 25q16 -24 32 0Z'],
      ['.', c(19, 19, 1)],
      ['.', c(26, 15, 1)],
      ['.', c(30, 21, 1)],
      ['B', 'M4 25h40q-2 18 -20 18q-18 0 -20 -18Z'],
      ['!', 'M11 30q3 7 9 8'],
    ],
  },
};

/** Ids que reaproveitam um desenho (com o selo da PRÓPRIA categoria). */
const ALIAS: Record<string, string> = {
  'cap-dente': 'mordida',
  'cap-bocarra': 'bocao',
  'cap-roedor': 'raio',
  'chu-brasa': 'fogo',
  'chu-chinelada': 'chinelo',
};
ART.fogo = { shapes: FOGO };

// --- Categorias (o selo de fundo diz O QUE o item é) -----------------------

export type ArtCategory =
  | 'passiva'
  | 'arma'
  | 'reliquia'
  | 'fusao'
  | 'maldicao'
  | 'proposta'
  | 'talento'
  | 'maestria'
  | 'solto';

const CATEGORY_BG: Record<ArtCategory, readonly [Backdrop, string]> = {
  passiva: ['blob', 'B'],
  arma: ['burst', 'R'],
  reliquia: ['seal', 'V'],
  fusao: ['burst', 'O'],
  maldicao: ['card', 'V'],
  proposta: ['blob', 'G'],
  talento: ['seal', 'G'],
  maestria: ['blob', 'K'],
  solto: ['none', ''],
};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function backdropPath(kind: Backdrop, seed: number): string {
  switch (kind) {
    case 'burst': {
      // Splash de oferta: pontas de tamanhos desiguais, recortado à tesoura.
      const points: number[] = [];
      const spikes = 11;
      for (let i = 0; i < spikes * 2; i++) {
        const jitter = ((seed >>> (i % 24)) & 3) * 0.6;
        const radius = i % 2 === 0 ? 23.5 - jitter : 17 + jitter;
        const angle = (i / (spikes * 2)) * Math.PI * 2 + (seed % 7) * 0.1;
        points.push(24 + Math.cos(angle) * radius, 24 + Math.sin(angle) * radius);
      }
      return p(...points);
    }
    case 'seal': {
      // Selo de cartório: borda de ondinhas.
      const bumps = 12;
      let d = '';
      for (let i = 0; i <= bumps; i++) {
        const angle = (i / bumps) * Math.PI * 2;
        const x = 24 + Math.cos(angle) * 20.5;
        const y = 24 + Math.sin(angle) * 20.5;
        d += i === 0 ? `M${n(x)} ${n(y)}` : `A4.6 4.6 0 0 1 ${n(x)} ${n(y)}`;
      }
      return `${d}Z`;
    }
    case 'card':
      return p(7, 3, 42, 5, 41, 45, 6, 43);
    case 'blob':
      return 'M7 9q17 -7 35 -1q5 15 0 32q-18 6 -36 -1q-5 -15 1 -30Z';
    case 'none':
      return '';
  }
}

function buildSvg(id: string, art: Art, category: ArtCategory): string {
  const seed = hash(id);
  const [bgKind, bgInk] = art.bg ?? CATEGORY_BG[category];
  const tilt = ((seed % 13) - 6) * 0.9;
  const hasBg = bgKind !== 'none';

  let fills = '';
  let lines = '';
  let shine = '';
  for (const [ink, d] of art.shapes) {
    if (ink === '!') {
      shine += `<path d="${d}"/>`;
    } else if (ink === '.') {
      lines += `<path d="${d}" fill="${OUTLINE}"/>`;
    } else {
      if (ink !== '-') fills += `<path d="${d}" fill="${INK[ink] ?? '#f0f'}"/>`;
      lines += `<path d="${d}"/>`;
    }
  }

  const bgPath = backdropPath(bgKind, seed);
  const backdrop = hasBg
    ? `<path d="${bgPath}" fill="${INK[bgInk] ?? '#888'}" transform="translate(1.6 1.4)"/>` +
      `<path d="${bgPath}" fill="url(#h)" transform="translate(1.6 1.4)"/>` +
      `<path d="${bgPath}" fill="none" stroke="${OUTLINE}" stroke-width="1.7" stroke-linejoin="round"/>`
    : '';
  // Com selo, o desenho encolhe para caber dentro dele; solto, ocupa a prancha.
  const fit = hasBg ? 'translate(24 24) scale(.74) translate(-24 -24)' : '';

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">` +
    `<defs>` +
    `<filter id="w" x="-8%" y="-8%" width="116%" height="116%">` +
    `<feTurbulence type="fractalNoise" baseFrequency=".11" numOctaves="1" seed="${seed % 97}"/>` +
    `<feDisplacementMap in="SourceGraphic" scale="1.7" xChannelSelector="R" yChannelSelector="G"/>` +
    `</filter>` +
    `<pattern id="h" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(${20 + (seed % 40)})">` +
    `<circle cx="1" cy="1" r=".75" fill="#000" opacity=".24"/></pattern>` +
    `</defs>` +
    `<g filter="url(#w)">` +
    backdrop +
    `<g transform="rotate(${n(tilt)} 24 24) ${fit}">` +
    `<g transform="translate(1.5 1.2)">${fills}</g>` +
    `<g fill="none" stroke="${OUTLINE}" stroke-width="${hasBg ? 2.7 : 2.3}" stroke-linejoin="round" stroke-linecap="round">${lines}</g>` +
    `<g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" opacity=".85">${shine}</g>` +
    `</g></g></svg>`
  );
}

/** Existe desenho próprio para este id? */
export function hasArt(id: string): boolean {
  return ART[ALIAS[id] ?? id] !== undefined;
}

const svgCache = new Map<string, string>();

/** SVG completo do item (string), ou `null` se não há desenho. */
export function artSvg(id: string, category: ArtCategory = 'solto'): string | null {
  const key = `${category}:${id}`;
  const cached = svgCache.get(key);
  if (cached !== undefined) return cached;
  const aliased = ALIAS[id];
  let art = ART[aliased ?? id];
  if (art === undefined) return null;
  // Apelido herda o desenho, mas veste o selo da categoria de quem pediu.
  if (aliased !== undefined && category !== 'solto') art = { shapes: art.shapes };
  const svg = buildSvg(id, art, category);
  svgCache.set(key, svg);
  return svg;
}

const urlCache = new Map<string, string>();

function artUrl(id: string, category: ArtCategory): string | null {
  const key = `${category}:${id}`;
  let url = urlCache.get(key);
  if (url === undefined) {
    const svg = artSvg(id, category);
    if (svg === null) return null;
    url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    urlCache.set(key, url);
  }
  return url;
}

const STYLE_ID = 'bronk-item-art';
const CSS = `
.bk-art {
  display: inline-block;
  width: 1.25em;
  height: 1.25em;
  flex: none;
  vertical-align: -0.28em;
  background: center / contain no-repeat;
}
/* Desenho pede mais área que emoji para ler: cada contexto ganha o seu corpo. */
.hud-passive-icon.bk-art { width: 1.75em; height: 1.75em; vertical-align: middle; }
.hud-skill-icon.bk-art { width: 1.4em; height: 1.4em; }
.shop-icon.bk-art, .mastery-node-icon.bk-art, .death-card-icon.bk-art { width: 1.8em; height: 1.8em; }
.flyer-icon.bk-art, .relic-card-icon.bk-art, .orelhao-offer-icon.bk-art,
.scratch-prize-icon.bk-art { width: 1.55em; height: 1.55em; }
.pause-passive-head .bk-art, .pause-talent .bk-art, .hud-toast .bk-art { width: 1.6em; height: 1.6em; vertical-align: -0.45em; }
.hud-bananas { flex-direction: row !important; align-items: center; gap: 4px; white-space: nowrap; }
`;

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID) !== null) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.append(style);
}

/**
 * Pinta `node` com o desenho do item. Sem desenho, cai no `fallback` textual
 * (o emoji da tabela) — nunca fica vazio.
 */
export function paintArt(
  node: HTMLElement,
  id: string,
  category: ArtCategory,
  fallback: string,
): void {
  const url = artUrl(id, category);
  if (url === null) {
    node.classList.remove('bk-art');
    node.style.backgroundImage = '';
    node.textContent = fallback;
    return;
  }
  ensureStyle();
  node.classList.add('bk-art');
  node.textContent = '';
  node.style.backgroundImage = url;
  node.setAttribute('aria-hidden', 'true');
}

/** `<span class="{className} bk-art">` com o desenho do item. */
export function artIcon(
  className: string,
  id: string,
  category: ArtCategory,
  fallback = '',
): HTMLElement {
  const node = document.createElement('span');
  node.className = className;
  paintArt(node, id, category, fallback);
  return node;
}

/** Substitui o conteúdo de `node` por [desenho] + texto (toasts, linhas de lista). */
export function setArtText(
  node: HTMLElement,
  id: string,
  category: ArtCategory,
  text: string,
  fallback = '',
): void {
  node.replaceChildren(artIcon('', id, category, fallback), document.createTextNode(` ${text}`));
}

/** Emojis genéricos que viram desenho quando aparecem no meio de um texto. */
const INLINE_TOKENS: Record<string, string> = {
  '\u{1F34C}': 'banana',
  '\u{1F0CF}': 'figurinha',
  '\u{1F39F}': 'raspadinha',
};
const INLINE_PATTERN = /(\u{1F34C}|\u{1F0CF}|\u{1F39F})\uFE0F?/gu;

/**
 * Texto com desenho embutido: troca 🍌/🃏/🎟️ pelos desenhos da casa e, se
 * `lead` vier, abre a linha com o desenho daquele item. O resto entra como
 * nó de TEXTO (nunca HTML) — a regra de "dado nunca vira markup" continua.
 */
export function setRichText(
  node: HTMLElement,
  text: string,
  lead?: readonly [id: string, category: ArtCategory, fallback?: string],
): void {
  const parts: (Node | string)[] = [];
  if (lead !== undefined) parts.push(artIcon('', lead[0], lead[1], lead[2] ?? ''), ' ');
  let cursor = 0;
  for (const match of text.matchAll(INLINE_PATTERN)) {
    if (match.index > cursor) parts.push(text.slice(cursor, match.index));
    parts.push(artIcon('', INLINE_TOKENS[match[1]!]!, 'solto'));
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  node.replaceChildren(...parts);
}

/** `<span>` novo já preenchido por `setRichText`. */
export function richSpan(
  className: string,
  text: string,
  lead?: readonly [id: string, category: ArtCategory, fallback?: string],
): HTMLElement {
  const node = document.createElement('span');
  node.className = className;
  setRichText(node, text, lead);
  return node;
}

/** Categoria de uma melhoria da tabela `upgrades` (arma de run × passiva). */
export function upgradeCategory(def: { weapon?: unknown }): ArtCategory {
  return def.weapon === undefined ? 'passiva' : 'arma';
}

/** Todos os ids desenhados (para a prancha de conferência e o teste). */
export function allArtIds(): string[] {
  return [...Object.keys(ART), ...Object.keys(ALIAS)];
}
