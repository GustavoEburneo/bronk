import * as THREE from 'three';
import { makeCanvas, makeRng, toCrudeTexture } from './canvasTexture';

/**
 * Texturas do MUNDO (2026-12-07): coletáveis, armas, veículos, orelhão,
 * botijão, oratório e as placas pintadas à mão do cenário. É o passe da
 * capivara (DECISIONS 2026-12-06) levado para tudo que não é personagem nem
 * inimigo, na direção "Brasil de rua, encardido" (2026-12-09): tinta de
 * letreiro desbotada (as mesmas de `theme/tokens.ts`), traço preto grosso e
 * torto, cor fora de registro e detalhe de história (remendo, ferrugem, fita
 * zebrada, lambe-lambe rasgado, pichação).
 *
 * A LETRA das placas não usa fonte do sistema: é um alfabeto de traços
 * (`brushText`) pintado com pincel redondo e tremido — sai igual em qualquer
 * máquina (o headless não tem as fontes da UI) e lê como placa de cartazista.
 * Tudo determinístico (`makeRng`): o visual não muda entre recarregamentos.
 */

/** Tintas de letreiro — CÓPIA consciente de `theme/tokens.ts` (render não importa de theme/ui). */
export const INK = {
  preto: '#1a1612',
  papel: '#e4d6b0',
  kraft: '#cdbb8c',
  tapume: '#bfb28c',
  verde: '#3f8a4a',
  verdeFundo: '#2c5a36',
  amarelo: '#e0b021',
  amareloFundo: '#b0851a',
  azul: '#2f4a9c',
  vermelho: '#c2291f',
  laranja: '#d9691e',
} as const;

// ---------------------------------------------------------------------------
// Letra de cartazista: traços numa grade 4×6 (x 0..4, y 0..6, 0 = topo).
// Cada traço é uma lista de pontos "xy"; traço de um ponto só = pingo.
// ---------------------------------------------------------------------------

const GLYPHS: Record<string, string> = {
  A: '06 20 46|14 34',
  B: '00 06 36 45 44 33 03|33 42 41 30 00',
  C: '41 30 10 01 05 16 36 45',
  D: '00 06 26 45 41 20 00',
  E: '40 00 06 46|03 33',
  F: '40 00 06|03 33',
  G: '41 30 10 01 05 16 36 45 43 23',
  H: '00 06|40 46|03 43',
  I: '20 26|10 30|16 36',
  J: '40 45 36 16 05',
  K: '00 06|40 03 46',
  L: '00 06 46',
  M: '06 00 23 40 46',
  N: '06 00 46 40',
  O: '10 30 41 45 36 16 05 01 10',
  P: '06 00 30 41 42 33 03',
  Q: '10 30 41 45 36 16 05 01 10|24 46',
  R: '06 00 30 41 42 33 03|23 46',
  S: '41 30 10 01 02 13 33 44 45 36 16 05',
  T: '00 40|20 26',
  U: '00 05 16 36 45 40',
  V: '00 26 40',
  W: '00 16 23 36 40',
  X: '00 46|40 06',
  Y: '00 23 40|23 26',
  Z: '00 40 06 46',
  '0': '10 30 41 45 36 16 05 01 10|14 32',
  '1': '11 20 26|16 36',
  '2': '01 10 30 41 42 06 46',
  '3': '01 10 30 41 42 33 13|33 44 45 36 16 05',
  '4': '30 04 44|30 36',
  '5': '40 00 03 33 44 45 36 16 05',
  '6': '30 10 01 05 16 36 45 44 33 03',
  '7': '00 40 16',
  '8': '10 30 41 42 33 13 02 01 10|13 04 05 16 36 45 44 33',
  '9': '43 13 02 01 10 30 41 45 36 16',
  $: '41 30 10 01 02 13 33 44 45 36 16 05|20 26',
  '!': '20 24|26',
  '?': '01 10 30 41 42 23 24|26',
  '.': '26',
  ',': '26 17',
  '-': '13 33',
  ':': '22|25',
  '/': '40 06',
  '+': '13 33|21 25',
  '%': '40 06|11|35',
  "'": '20 21',
  '>': '03 43|22 43 24',
  '*': '21 25|03 43|12 34|32 14',
};

/** Acentos (NFD): pontos em unidades da grade, relativos ao canto da letra. */
const MARKS: Record<string, readonly (readonly [number, number])[]> = {
  '́': [[1.5, -0.5], [2.9, -1.6]],
  '̀': [[2.5, -0.5], [1.1, -1.6]],
  '̂': [[0.9, -0.5], [2, -1.6], [3.1, -0.5]],
  '̃': [[0.6, -0.8], [1.5, -1.5], [2.5, -0.8], [3.4, -1.5]],
  '̧': [[2, 6], [2.5, 7], [1.3, 7.5]],
};

/** Largura do passo de uma letra em relação à altura (letra condensada). */
const ADVANCE = 0.64;
const GLYPH_X_SCALE = 0.68;

/**
 * Pinta `text` centrado em (cx, cy) com letra de pincel. Encolhe para caber
 * em `maxWidth`. `shadow` é a segunda tinta, deslocada (cor fora de registro).
 */
export function brushText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  size: number,
  ink: string,
  rnd: () => number,
  maxWidth = Infinity,
  shadow: string | null = null,
): void {
  const chars = [...text.toUpperCase().normalize('NFD')];
  let slots = 0;
  for (const char of chars) {
    if (MARKS[char] === undefined) slots += char === ' ' ? 0.6 : 1;
  }
  let height = size;
  if (slots * ADVANCE * height > maxWidth) height = maxWidth / (slots * ADVANCE);
  const unit = height / 6;
  const advance = ADVANCE * height;
  const top = cy - height / 2;
  let x = cx - (slots * advance) / 2;
  let letterX = x;
  let letterY = top;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const passes: (readonly [string, number])[] =
    shadow === null ? [[ink, 0]] : [[shadow, Math.max(1, unit * 0.45)], [ink, 0]];

  const strokePoints = (points: readonly (readonly [number, number])[]): void => {
    for (const [color, offset] of passes) {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = unit * 1.05;
      ctx.beginPath();
      if (points.length === 1) {
        ctx.arc(points[0]![0] + offset, points[0]![1] + offset, unit * 0.62, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.moveTo(points[0]![0] + offset, points[0]![1] + offset);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]![0] + offset, points[i]![1] + offset);
      ctx.stroke();
    }
  };

  for (const char of chars) {
    const mark = MARKS[char];
    if (mark !== undefined) {
      strokePoints(mark.map(([mx, my]) => [letterX + mx * unit * GLYPH_X_SCALE, letterY + my * unit] as const));
      continue;
    }
    if (char === ' ') {
      x += advance * 0.6;
      continue;
    }
    // Cada letra dança um pouco na linha: pintada à mão, sem régua.
    letterX = x + (rnd() - 0.5) * unit * 0.5;
    letterY = top + (rnd() - 0.5) * unit * 0.9;
    const glyph = GLYPHS[char];
    if (glyph !== undefined) {
      for (const stroke of glyph.split('|')) {
        const points = stroke.split(' ').map((pair) => {
          const gx = Number(pair[0]);
          const gy = Number(pair[1]);
          return [
            letterX + (gx * GLYPH_X_SCALE + (rnd() - 0.5) * 0.3) * unit,
            letterY + (gy + (rnd() - 0.5) * 0.3) * unit,
          ] as const;
        });
        strokePoints(points);
      }
    }
    x += advance;
  }
}

/** Contorno de pincel atômico tremido em volta de um retângulo. */
function wobblyFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ink: string,
  width: number,
  rnd: () => number,
): void {
  ctx.strokeStyle = ink;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const j = (): number => (rnd() - 0.5) * width * 0.9;
  ctx.moveTo(x + j(), y + j());
  ctx.lineTo(x + w / 2 + j(), y + j());
  ctx.lineTo(x + w + j(), y + j());
  ctx.lineTo(x + w + j(), y + h + j());
  ctx.lineTo(x + w / 2 + j(), y + h + j());
  ctx.lineTo(x + j(), y + h + j());
  ctx.closePath();
  ctx.stroke();
}

/** Fita zebrada de obra (a mesma do `--ui-stripe`) num retângulo. */
function zebra(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = INK.amarelo;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = INK.preto;
  for (let sx = x - h; sx < x + w + h; sx += step * 2) {
    ctx.beginPath();
    ctx.moveTo(sx, y + h);
    ctx.lineTo(sx + h, y);
    ctx.lineTo(sx + h + step, y);
    ctx.lineTo(sx + step, y + h);
    ctx.fill();
  }
  ctx.restore();
}

/** Sujeira: respingos e manchas (tinta escorrida, barro, ferrugem). */
function grime(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  count: number,
  rnd: () => number,
): void {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    ctx.beginPath();
    ctx.arc(x + rnd() * w, y + rnd() * h, 0.6 + rnd() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------
// Cultura de rua (2026-12-09): lambe-lambe rasgado e pichação. São pintados
// POR CIMA de texturas que já existem (placas, fachadas, veículos) — nenhuma
// textura, material ou draw call novo.
// ---------------------------------------------------------------------------

/**
 * Dizeres de poste, originais e genéricos (sem marca, sem nome de gente). O
 * erro de português é de propósito: quem escreveu tinha pressa.
 */
const STREET_POSTERS: readonly (readonly string[])[] = [
  ['TRAGO A', 'PESSOA', 'AMADA'],
  ['COMPRO', 'OURO'],
  ['VENDE-SE', 'GELADINHO'],
  ['CONCERTA-SE', 'FOGÃO'],
  ['FRETE', 'BARATO'],
  ['DESENTOPE', 'JÁ'],
];
const POSTER_PAPERS = [INK.papel, INK.amarelo, INK.kraft, '#d98fa8'] as const;
const POSTER_INKS = [INK.preto, INK.vermelho, INK.azul, INK.preto] as const;

/**
 * Lambe-lambe colado torto e já rasgado: papel de gráfica barata com letra
 * de pincel (a 1ª linha é a manchete), canto arrancado, barra em serrilha e cola
 * escorrida. `index` escolhe o dizer e o papel (determinístico).
 */
export function pasteStreetPoster(
  ctx: CanvasRenderingContext2D,
  rnd: () => number,
  cx: number,
  cy: number,
  width: number,
  height: number,
  index: number,
): void {
  const lines = STREET_POSTERS[index % STREET_POSTERS.length]!;
  const paper = POSTER_PAPERS[index % POSTER_PAPERS.length]!;
  const ink = POSTER_INKS[index % POSTER_INKS.length]!;
  const halfW = width / 2;
  const halfH = height / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rnd() - 0.5) * 0.24);
  // Cola escorrida por baixo do papel.
  ctx.fillStyle = 'rgba(40, 32, 24, 0.3)';
  for (let i = 0; i < 3; i++) ctx.fillRect(-halfW + rnd() * width, halfH - 2, 1.5 + rnd() * 2, 4 + rnd() * height * 0.3);
  // Papel: um canto de cima arrancado e a barra de baixo em serrilha.
  ctx.beginPath();
  ctx.moveTo(-halfW, -halfH);
  ctx.lineTo(halfW * 0.5, -halfH);
  ctx.lineTo(halfW * 0.62, -halfH * 0.55);
  ctx.lineTo(halfW, -halfH * 0.3);
  ctx.lineTo(halfW, halfH * 0.8);
  const teeth = 7;
  for (let i = 1; i <= teeth; i++) {
    ctx.lineTo(halfW - (i / teeth) * width, halfH * (i % 2 === 0 ? 0.78 : 1) - rnd() * halfH * 0.2);
  }
  ctx.closePath();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = paper;
  ctx.fillRect(-halfW, -halfH, width, height);
  const lineHeight = (height * 0.8) / lines.length;
  lines.forEach((line, n) => {
    const lineY = (n - (lines.length - 1) / 2) * lineHeight;
    brushText(ctx, line, n === 0 ? -halfW * 0.08 : 0, lineY, lineHeight * 0.84, ink, rnd, width * 0.84);
  });
  // Encardido de chuva e de mão.
  grime(ctx, -halfW, -halfH, width, height, 'rgba(70, 52, 30, 0.4)', Math.round(width * 0.25), rnd);
  ctx.restore();
  ctx.strokeStyle = 'rgba(26, 22, 18, 0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/**
 * Pichação genérica ILEGÍVEL: letra reta e comprida de pixo, traço de spray
 * que não fecha — parece escrita, não diz nada (de propósito: nenhuma sigla
 * ou nome real).
 */
export function sprayTag(
  ctx: CanvasRenderingContext2D,
  rnd: () => number,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
): void {
  const letters = Math.max(3, Math.round(width / (height * 0.5)));
  const step = width / letters;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, height * 0.09);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < letters; i++) {
    const left = x + i * step;
    ctx.beginPath();
    ctx.moveTo(left + rnd() * step * 0.3, y + height);
    const strokes = 2 + Math.floor(rnd() * 3);
    for (let n = 1; n <= strokes; n++) {
      ctx.lineTo(left + (n / strokes) * step * 0.85, y + (n % 2 === 1 ? rnd() * 0.2 : 0.55 + rnd() * 0.45) * height);
    }
    ctx.stroke();
  }
  // Sublinhado torto e o escorrido do spray.
  ctx.beginPath();
  ctx.moveTo(x, y + height * 1.12);
  ctx.lineTo(x + width, y + height * (1.02 + rnd() * 0.2));
  ctx.stroke();
  ctx.fillStyle = color;
  for (let i = 0; i < 2; i++) ctx.fillRect(x + rnd() * width, y + height, ctx.lineWidth * 0.6, height * (0.3 + rnd() * 0.5));
  ctx.restore();
}

// ---------------------------------------------------------------------------
// ATLAS de placas do cenário: UMA textura = UM material no lote estático
// (staticBatch funde por material → +1 draw call por célula visível, não por
// placa). Placas de 256×80 em 2 colunas; a faixa de baixo é a fita zebrada.
// ---------------------------------------------------------------------------

const ATLAS_SIZE = 512;
const SIGN_W = 256;
const SIGN_H = 80;

export type SignId =
  | 'obra'
  | 'entulho'
  | 'jornal'
  | 'onibus'
  | 'pastel'
  | 'caldo'
  | 'gelo'
  | 'panela'
  | 'coco'
  | 'mate'
  | 'laje'
  | 'tresPorDez';

interface SignSpec {
  id: SignId;
  bg: string;
  ink: string;
  shadow: string | null;
  lines: readonly string[];
}

const SIGNS: readonly SignSpec[] = [
  { id: 'obra', bg: INK.amarelo, ink: INK.preto, shadow: INK.vermelho, lines: ['OBRA ATRASADA', 'DESDE 1998'] },
  { id: 'entulho', bg: '#b4501f', ink: INK.papel, shadow: INK.preto, lines: ['DISK ENTULHO', 'NÃO JOGUE SOFÁ'] },
  { id: 'jornal', bg: INK.papel, ink: INK.vermelho, shadow: INK.amarelo, lines: ['JORNAL DE ONTEM', 'É MAIS BARATO'] },
  { id: 'onibus', bg: INK.azul, ink: INK.papel, shadow: INK.preto, lines: ['ÔNIBUS:', 'JÁ PASSOU'] },
  { id: 'pastel', bg: INK.amarelo, ink: INK.vermelho, shadow: INK.preto, lines: ['PASTEL DE VENTO', '5 REAL'] },
  { id: 'caldo', bg: INK.verde, ink: INK.amarelo, shadow: INK.preto, lines: ['CALDO DE CANA', 'QUASE GELADO'] },
  { id: 'gelo', bg: INK.papel, ink: INK.azul, shadow: INK.amarelo, lines: ['VENDE-SE GELO', 'E ÁGUA DE GELO'] },
  { id: 'panela', bg: INK.preto, ink: INK.amarelo, shadow: null, lines: ['CONSERTA-SE', 'PANELA E AMOR'] },
  { id: 'coco', bg: INK.verde, ink: INK.papel, shadow: INK.preto, lines: ['COCO GELADO', 'CANUDO À PARTE'] },
  { id: 'mate', bg: INK.laranja, ink: INK.preto, shadow: INK.amarelo, lines: ['OLHA O MATE!', 'LIMÃO OU SUSTO'] },
  { id: 'laje', bg: INK.papel, ink: INK.preto, shadow: INK.laranja, lines: ['ALUGA-SE LAJE', 'P/ CHURRASCO'] },
  { id: 'tresPorDez', bg: INK.vermelho, ink: INK.amarelo, shadow: INK.preto, lines: ['3 POR 10!', '4 POR 10 TAMBÉM'] },
];

/** Retângulo UV [u0, v0, u1, v1] de uma região do atlas (com folga contra vazamento de mipmap). */
export type AtlasRect = readonly [number, number, number, number];

function atlasRect(x: number, y: number, w: number, h: number, pad = 3): AtlasRect {
  return [
    (x + pad) / ATLAS_SIZE,
    1 - (y + h - pad) / ATLAS_SIZE,
    (x + w - pad) / ATLAS_SIZE,
    1 - (y + pad) / ATLAS_SIZE,
  ];
}

/** Onde cada placa mora no atlas. */
export const SIGN_RECTS: Readonly<Record<SignId, AtlasRect>> = Object.fromEntries(
  SIGNS.map((sign, i) => [sign.id, atlasRect((i % 2) * SIGN_W, Math.floor(i / 2) * SIGN_H, SIGN_W, SIGN_H)]),
) as Record<SignId, AtlasRect>;
/** Fita zebrada (faixa de baixo do atlas). */
export const ZEBRA_RECT: AtlasRect = atlasRect(0, 480, ATLAS_SIZE, 32, 2);

/** Ferrugem escorrida dos pregos e mancha de infiltração numa placa. */
function rustStreaks(ctx: CanvasRenderingContext2D, rnd: () => number, x: number, y: number): void {
  ctx.fillStyle = 'rgba(110, 58, 22, 0.42)';
  for (const nailX of [12, SIGN_W - 12]) {
    ctx.fillRect(x + nailX - 1.5, y + 12, 3, 10 + rnd() * 26);
  }
  ctx.fillStyle = 'rgba(30, 24, 18, 0.2)';
  ctx.fillRect(x, y + SIGN_H - 10 - rnd() * 8, SIGN_W, 18);
}

/** 2ª linha com até este tanto de letras deixa o canto livre para um lambe-lambe. */
const POSTER_ROOM_MAX_CHARS = 7;

/**
 * Rua em cima da placa: toda placa enferruja; a que tem a 2ª linha curta
 * ganha um lambe-lambe no canto vazio e, das outras, uma sim uma não leva
 * pichação (traço fino: risca a piada sem tampar).
 */
function dirtySign(ctx: CanvasRenderingContext2D, rnd: () => number, x: number, y: number, sign: SignSpec, index: number): void {
  rustStreaks(ctx, rnd, x, y);
  const joke = sign.lines[sign.lines.length - 1]!;
  if (joke.length <= POSTER_ROOM_MAX_CHARS) {
    pasteStreetPoster(ctx, rnd, x + 214, y + 56, 64, 36, index);
  } else if (index % 2 === 0) {
    sprayTag(ctx, rnd, x + 176, y + 58, 62, 11, sign.bg === INK.preto || sign.bg === INK.azul ? INK.papel : INK.preto);
  }
}

export function createWorldAtlasTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(ATLAS_SIZE, ATLAS_SIZE);
  const rnd = makeRng(1998);
  ctx.fillStyle = INK.preto;
  ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  SIGNS.forEach((sign, i) => {
    const x = (i % 2) * SIGN_W;
    const y = Math.floor(i / 2) * SIGN_H;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, SIGN_W, SIGN_H);
    ctx.clip();
    ctx.fillStyle = sign.bg;
    ctx.fillRect(x, y, SIGN_W, SIGN_H);
    // Pincelada mal coberta: faixas um tom fora.
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#000000';
    for (let n = 0; n < 5; n++) ctx.fillRect(x, y + rnd() * SIGN_H, SIGN_W, 3 + rnd() * 6);
    ctx.globalAlpha = 1;
    const lineH = sign.lines.length === 1 ? 40 : 27;
    sign.lines.forEach((line, n) => {
      const cy = y + SIGN_H / 2 + (n - (sign.lines.length - 1) / 2) * (lineH + 7) + 1;
      // A 1ª linha é a manchete; a 2ª é a piada, menor.
      brushText(ctx, line, x + SIGN_W / 2, cy, n === 0 ? lineH : lineH - 4, sign.ink, rnd, SIGN_W - 30, sign.shadow);
    });
    grime(ctx, x, y, SIGN_W, SIGN_H, 'rgba(60,40,20,0.35)', 26, rnd);
    dirtySign(ctx, rnd, x, y, sign, i);
    wobblyFrame(ctx, x + 5, y + 5, SIGN_W - 10, SIGN_H - 10, sign.bg === INK.preto ? INK.amarelo : INK.preto, 4, rnd);
    // Pregos nos cantos.
    ctx.fillStyle = '#8a8f96';
    for (const [px, py] of [[12, 12], [SIGN_W - 12, 12], [12, SIGN_H - 12], [SIGN_W - 12, SIGN_H - 12]] as const) {
      ctx.fillRect(x + px - 2, y + py - 2, 4, 4);
    }
    ctx.restore();
  });

  zebra(ctx, 0, 480, ATLAS_SIZE, 32, 16);
  return toCrudeTexture(ctx);
}

// ---------------------------------------------------------------------------
// Coletáveis
// ---------------------------------------------------------------------------

/**
 * Bala de troco (orbe de XP): papel listrado em tons de BRANCO — a cor da
 * faixa de valor entra pela cor da instância. u dá a volta, v corre pela bala
 * (pontas = papel torcido).
 */
export function createCandyTexture(): THREE.CanvasTexture {
  const S = 32;
  const ctx = makeCanvas(S, S);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, S, S);
  // Listras diagonais do papel no miolo.
  ctx.strokeStyle = '#9a9a9a';
  ctx.lineWidth = 3.5;
  for (let x = -S; x < S * 2; x += 10) {
    ctx.beginPath();
    ctx.moveTo(x, S * 0.74);
    ctx.lineTo(x + 12, S * 0.26);
    ctx.stroke();
  }
  // Pontas torcidas: mais escuras, com as pregas do papel.
  for (const y of [0, S * 0.76]) {
    ctx.fillStyle = '#c4c4c4';
    ctx.fillRect(0, y, S, S * 0.24);
    ctx.fillStyle = '#6e6e6e';
    for (let x = 1; x < S; x += 5) ctx.fillRect(x, y, 1.5, S * 0.24);
  }
  // Nó do papel.
  ctx.fillStyle = '#3c3c3c';
  ctx.fillRect(0, S * 0.22, S, 2);
  ctx.fillRect(0, S * 0.74, S, 2);
  return toCrudeTexture(ctx);
}

/** Raspadinha: bilhete amarelo-ovo com manchete vermelha e três bolinhas de raspar. */
export function createTicketTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 80;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(777);
  ctx.fillStyle = INK.amarelo;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = INK.vermelho;
  ctx.fillRect(0, 0, W, 30);
  brushText(ctx, 'RASPOU ACHOU', W / 2, 16, 17, INK.amarelo, rnd, W - 16, INK.preto);
  // Bolinhas de raspar: duas fechadas (prata) e uma já raspada com o cifrão.
  for (let i = 0; i < 3; i++) {
    const cx = 24 + i * 40;
    const cy = 54;
    ctx.fillStyle = i === 1 ? INK.papel : '#b9bcc4';
    ctx.beginPath();
    ctx.arc(cx, cy, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK.preto;
    ctx.lineWidth = 3;
    ctx.stroke();
    if (i === 1) {
      brushText(ctx, '$', cx, cy, 20, INK.verde, rnd);
    } else {
      ctx.strokeStyle = '#8a8d96';
      ctx.lineWidth = 2;
      for (let n = 0; n < 3; n++) {
        ctx.beginPath();
        ctx.moveTo(cx - 9 + rnd() * 4, cy - 6 + n * 5);
        ctx.lineTo(cx + 6 + rnd() * 4, cy - 8 + n * 5);
        ctx.stroke();
      }
    }
  }
  wobblyFrame(ctx, 3, 3, W - 6, H - 6, INK.preto, 5, rnd);
  return toCrudeTexture(ctx);
}

/**
 * Baú de elite: caixa de madeira pintada de vermelho-oferta, com estêncil
 * amarelo torto e fita zebrada "lacrando" (mal).
 */
export function createChestTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 64;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(4242);
  ctx.fillStyle = INK.vermelho;
  ctx.fillRect(0, 0, W, H);
  // Tábuas: frestas escuras e veio torto.
  ctx.fillStyle = '#7d0f16';
  for (let y = 0; y < H; y += 16) ctx.fillRect(0, y + (rnd() - 0.5) * 2, W, 2.5);
  ctx.strokeStyle = '#b3161e';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 26; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 6 + rnd() * 12, y + (rnd() - 0.5) * 2);
    ctx.stroke();
  }
  brushText(ctx, 'ACHADO', W / 2, 22, 22, INK.amarelo, rnd, W - 24, INK.preto);
  brushText(ctx, 'NÃO É ROUBADO', W / 2, 46, 13, INK.papel, rnd, W - 20, INK.preto);
  ctx.save();
  ctx.translate(W * 0.5, H - 5);
  ctx.rotate(-0.03);
  zebra(ctx, -W, -4, W * 2, 9, 7);
  ctx.restore();
  wobblyFrame(ctx, 2.5, 2.5, W - 5, H - 5, INK.preto, 4, rnd);
  return toCrudeTexture(ctx);
}

// ---------------------------------------------------------------------------
// Armas
// ---------------------------------------------------------------------------

/** Pião: faixas de tinta de cartaz + um raio torto que denuncia o giro. v = ponta → cabeça. */
export function createPiaoTexture(): THREE.CanvasTexture {
  const S = 64;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(909);
  // De cima (cabeça) para baixo (ponteira de prego).
  const bands: (readonly [string, number])[] = [
    [INK.amarelo, 0.2],
    [INK.vermelho, 0.16],
    [INK.papel, 0.07],
    [INK.azul, 0.17],
    [INK.verde, 0.2],
    ['#b8bcc4', 0.2],
  ];
  let y = 0;
  for (const [color, share] of bands) {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, S, S * share + 1);
    ctx.fillStyle = INK.preto;
    ctx.fillRect(0, y + S * share - 1.5 + (rnd() - 0.5), S, 2.5);
    y += S * share;
  }
  // Raio preto e branco atravessando as faixas: gira → pisca.
  for (const [color, dx] of [[INK.preto, 0], [INK.papel, 5]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(8 + dx, 2);
    ctx.lineTo(22 + dx, 22);
    ctx.lineTo(12 + dx, 26);
    ctx.lineTo(28 + dx, 50);
    ctx.stroke();
  }
  return toCrudeTexture(ctx);
}

/** Rojão: papel vermelho com estrelas e a marca de fundo de quintal. u dá a volta. */
export function createRojaoTexture(): THREE.CanvasTexture {
  const W = 64;
  const H = 64;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(1206);
  ctx.fillStyle = INK.vermelho;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = INK.amarelo;
  ctx.fillRect(0, 0, W, 9);
  ctx.fillRect(0, H - 9, W, 9);
  ctx.fillStyle = INK.preto;
  ctx.fillRect(0, 9, W, 2.5);
  ctx.fillRect(0, H - 11.5, W, 2.5);
  brushText(ctx, 'BUM!', W / 2, H / 2, 24, INK.amarelo, rnd, W - 8, INK.preto);
  brushText(ctx, '*', 9, 20, 12, INK.papel, rnd);
  brushText(ctx, '*', 54, 46, 12, INK.papel, rnd);
  return toCrudeTexture(ctx);
}

/** Capotão: bola de couro encardida, gomos pretos mal recortados e remendo. */
export function createCapotaoTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 64;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(1970);
  ctx.fillStyle = '#f4efe0';
  ctx.fillRect(0, 0, W, H);
  // Gomos: pentágonos tortos em duas fileiras desencontradas + as calotas.
  ctx.fillStyle = INK.preto;
  const gomo = (cx: number, cy: number, r: number): void => {
    ctx.beginPath();
    const turn = rnd() * Math.PI;
    for (let i = 0; i < 5; i++) {
      const a = turn + (i / 5) * Math.PI * 2;
      const rr = r * (0.85 + rnd() * 0.3);
      const px = cx + Math.cos(a) * rr * 1.25;
      const py = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.fill();
  };
  for (let i = 0; i < 4; i++) {
    gomo(16 + i * 32, 22, 8);
    gomo(i * 32, 44, 8);
  }
  gomo(W, 44, 8);
  ctx.fillRect(0, 0, W, 5);
  ctx.fillRect(0, H - 5, W, 5);
  // Costuras ligando os gomos.
  ctx.strokeStyle = '#8c8676';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(16 + i * 32, 22);
    ctx.lineTo(i * 32, 44);
    ctx.moveTo(16 + i * 32, 22);
    ctx.lineTo(32 + i * 32, 44);
    ctx.stroke();
  }
  // Barro de campo de várzea e um band-aid (a bola também apanha).
  grime(ctx, 0, 30, W, 30, '#8a5a2a', 26, rnd);
  ctx.save();
  ctx.translate(86, 24);
  ctx.rotate(0.5);
  ctx.fillStyle = '#f3c9a0';
  ctx.fillRect(-10, -3.5, 20, 7);
  ctx.strokeStyle = '#8a5a3b';
  ctx.lineWidth = 1;
  ctx.strokeRect(-10, -3.5, 20, 7);
  ctx.restore();
  return toCrudeTexture(ctx);
}

/** Coco verde: casca com manchas, tampa cortada a facão no topo (v = 1). */
export function createCocoTexture(): THREE.CanvasTexture {
  const W = 64;
  const H = 32;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(2002);
  ctx.fillStyle = '#3fae3a';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#2a8a2c';
  for (let i = 0; i < 12; i++) ctx.fillRect(rnd() * W, 8 + rnd() * 22, 3 + rnd() * 8, 2 + rnd() * 3);
  ctx.fillStyle = '#8cd94a';
  for (let i = 0; i < 6; i++) ctx.fillRect(rnd() * W, 10 + rnd() * 14, 5, 2);
  // Tampa: miolo claro com a borda de fibra.
  ctx.fillStyle = '#f4ecd0';
  ctx.fillRect(0, 0, W, 6);
  ctx.fillStyle = '#b08a4a';
  for (let x = 0; x < W; x += 4) ctx.fillRect(x, 5 + rnd() * 2, 3, 2.5);
  // Fundo marrom (onde bateu no chão da última vez).
  ctx.fillStyle = '#6b4a22';
  ctx.fillRect(0, H - 4, W, 4);
  return toCrudeTexture(ctx);
}

/** Poça de dendê: mancha de borda torta com bolhas; fora dela é transparente. */
export function createDendeTexture(): THREE.CanvasTexture {
  const S = 128;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(3003);
  const blob = (scale: number): void => {
    ctx.beginPath();
    const steps = 22;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      // A borda fica entre 88% e 100% do raio: a área de acerto segue honesta.
      const r = (S / 2 - 2) * scale * (0.88 + 0.12 * Math.abs(Math.sin(a * 3.5 + 1) * Math.cos(a * 2.2)));
      const px = S / 2 + Math.cos(a) * r;
      const py = S / 2 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };
  blob(1);
  ctx.fillStyle = INK.amarelo;
  ctx.fill();
  blob(0.9);
  ctx.fillStyle = INK.laranja;
  ctx.fill();
  blob(0.62);
  ctx.fillStyle = '#e4560c';
  ctx.fill();
  // Bolhas da fritura.
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * S * 0.36;
    ctx.fillStyle = i % 3 === 0 ? '#fff6b8' : '#ffb347';
    ctx.beginPath();
    ctx.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 2 + rnd() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = toCrudeTexture(ctx);
  texture.premultiplyAlpha = false;
  return texture;
}

// ---------------------------------------------------------------------------
// Veículos da cidade
// ---------------------------------------------------------------------------

export type VehicleKind = 'onibus' | 'frutas' | 'mudanca';

/** Lateral do veículo que atravessa o mapa (um por mapa; criada sob demanda). */
export function createVehicleSideTexture(kind: VehicleKind): THREE.CanvasTexture {
  const W = 256;
  const H = 96;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(kind.length * 131 + 7);
  if (kind === 'onibus') {
    ctx.fillStyle = INK.amarelo;
    ctx.fillRect(0, 0, W, H);
    // Janelas com passageiro espremido.
    for (let i = 0; i < 6; i++) {
      const x = 10 + i * 41;
      ctx.fillStyle = '#9fd4e6';
      ctx.fillRect(x, 10, 33, 28);
      ctx.fillStyle = INK.preto;
      ctx.beginPath();
      ctx.arc(x + 9 + rnd() * 14, 30, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x + 4 + rnd() * 10, 32, 16, 6);
      ctx.strokeStyle = INK.preto;
      ctx.lineWidth = 3;
      ctx.strokeRect(x, 10, 33, 28);
    }
    ctx.fillStyle = INK.azul;
    ctx.fillRect(0, 44, W, 26);
    brushText(ctx, 'CIRCULAR - LOTADO', W / 2, 57, 19, INK.papel, rnd, W - 20, INK.preto);
  } else if (kind === 'frutas') {
    ctx.fillStyle = INK.verde;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = INK.verdeFundo;
    for (let x = 0; x < W; x += 28) ctx.fillRect(x, 0, 3, H);
    // Melancias empilhadas por cima da tábua.
    for (let i = 0; i < 9; i++) {
      const x = 14 + i * 28 + rnd() * 6;
      ctx.fillStyle = i % 3 === 0 ? INK.laranja : '#1f7a2e';
      ctx.beginPath();
      ctx.arc(x, 12 + rnd() * 5, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK.preto;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.fillStyle = INK.amarelo;
    ctx.fillRect(0, 30, W, 40);
    brushText(ctx, 'MELANCIA 3 POR 10', W / 2, 43, 19, INK.vermelho, rnd, W - 20, INK.preto);
    brushText(ctx, 'SAI DA FRENTE', W / 2, 61, 13, INK.preto, rnd, W - 90);
  } else {
    ctx.fillStyle = '#e9e2cf';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = INK.vermelho;
    ctx.fillRect(0, 62, W, 10);
    brushText(ctx, 'MUDANÇAS SEM DÓ', W / 2, 24, 24, INK.vermelho, rnd, W - 24, INK.preto);
    brushText(ctx, 'QUEBROU? JÁ ERA ASSIM', W / 2, 48, 13, INK.azul, rnd, W - 30);
    // Fita de remendo no baú.
    ctx.save();
    ctx.translate(40, 60);
    ctx.rotate(0.4);
    ctx.fillStyle = '#b9bcc4';
    ctx.fillRect(-22, -5, 44, 10);
    ctx.restore();
  }
  // Rua na lataria: pichação, lambe-lambe na traseira, fuligem do escapamento.
  sprayTag(ctx, rnd, 150, 72, 70, 11, kind === 'mudanca' ? INK.preto : INK.papel);
  pasteStreetPoster(ctx, rnd, 32, 80, 54, 27, kind.length);
  grime(ctx, 0, 0, W, H, 'rgba(30,24,20,0.35)', 40, rnd);
  // Barro da roda para cima e o contorno de pincel.
  grime(ctx, 0, H - 26, W, 26, 'rgba(60,40,20,0.6)', 90, rnd);
  ctx.fillStyle = INK.preto;
  ctx.fillRect(0, H - 6, W, 6);
  wobblyFrame(ctx, 2.5, 2.5, W - 5, H - 5, INK.preto, 4, rnd);
  return toCrudeTexture(ctx);
}

// ---------------------------------------------------------------------------
// Objetos interativos
// ---------------------------------------------------------------------------

/**
 * Concha do orelhão: laranja de fibra desbotada com pichação, adesivos de
 * lambe-lambe e a faixa azul do "telefone público". u = volta da meia-casca,
 * topo do canvas = topo da concha.
 */
export function createOrelhaoTexture(faded = false): THREE.CanvasTexture {
  const W = 128;
  const H = 64;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(1972);
  ctx.fillStyle = INK.laranja;
  ctx.fillRect(0, 0, W, H);
  // Topo queimado de sol, barra suja.
  ctx.fillStyle = '#ffa24a';
  ctx.fillRect(0, 0, W, 12);
  ctx.fillStyle = '#c9520a';
  ctx.fillRect(0, H - 9, W, 9);
  ctx.fillStyle = INK.azul;
  ctx.fillRect(0, H - 17, W, 7);
  // Pichação de spray (ilegível) e chiclete grudado.
  sprayTag(ctx, rnd, 6, 26, 50, 12, INK.preto);
  ctx.fillStyle = '#c98aa4';
  ctx.fillRect(58, 50, 4, 3);
  brushText(ctx, 'ALÔ?', 30, 18, 12, INK.preto, rnd);
  // Adesivos: papel colado torto.
  const stickers: (readonly [number, number, number, string, string, string])[] = [
    [78, 22, -0.18, INK.papel, 'CHAVEIRO', INK.vermelho],
    [104, 36, 0.22, INK.amarelo, '24H', INK.preto],
    [70, 40, 0.1, INK.papel, 'FIADO NÃO', INK.azul],
  ];
  for (const [x, y, turn, paper, label, ink] of stickers) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.fillStyle = paper;
    ctx.fillRect(-19, -6.5, 38, 13);
    ctx.strokeStyle = INK.preto;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-19, -6.5, 38, 13);
    brushText(ctx, label, 0, 0, 8.5, ink, rnd, 33);
    ctx.restore();
  }
  grime(ctx, 0, 0, W, H, 'rgba(90,40,0,0.4)', 55, rnd);
  if (faded) {
    // Atendido: a mesma concha sem a cor (fora do gancho, fora de serviço).
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(150,165,150,0.35)';
    ctx.fillRect(0, 0, W, H);
  }
  return toCrudeTexture(ctx);
}

/** Botijão: azul-bic com "GÁS" pintado duas vezes na volta, ferrugem e etiqueta de preço. */
export function createBotijaoTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 64;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(1313);
  ctx.fillStyle = INK.azul;
  ctx.fillRect(0, 0, W, H);
  // Ombro mais claro (topo), pé amassado e enferrujado (fundo).
  ctx.fillStyle = '#4a6cf0';
  ctx.fillRect(0, 0, W, 14);
  ctx.fillStyle = '#16308f';
  ctx.fillRect(0, H - 12, W, 12);
  grime(ctx, 0, H - 16, W, 16, '#a8521c', 60, rnd);
  grime(ctx, 0, 0, W, H, 'rgba(120, 60, 24, 0.5)', 24, rnd);
  // Solda do meio.
  ctx.fillStyle = '#16308f';
  ctx.fillRect(0, 33, W, 2);
  for (const cx of [32, 96]) {
    brushText(ctx, 'GÁS', cx, 24, 20, INK.papel, rnd, 34, INK.preto);
  }
  // Etiqueta amarela de preço e a caveirinha de "inflamável" de quem não sabe desenhar.
  ctx.save();
  ctx.translate(64, 46);
  ctx.rotate(-0.12);
  ctx.fillStyle = INK.amarelo;
  ctx.fillRect(-15, -7, 30, 14);
  ctx.strokeStyle = INK.preto;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-15, -7, 30, 14);
  brushText(ctx, 'FIADO?', 0, 0, 8, INK.vermelho, rnd, 26);
  ctx.restore();
  ctx.fillStyle = INK.vermelho;
  ctx.beginPath();
  ctx.moveTo(0, 54);
  ctx.lineTo(9, 40);
  ctx.lineTo(18, 54);
  ctx.fill();
  ctx.fillStyle = INK.amarelo;
  ctx.fillRect(7.5, 44, 3, 6);
  return toCrudeTexture(ctx);
}

/**
 * Santinho de maldição: papel de gráfica barata com a figura torta de
 * auréola e o aviso. Vai num plano na boca do oratório.
 */
export function createSantinhoTexture(): THREE.CanvasTexture {
  const W = 64;
  const H = 96;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(666);
  ctx.fillStyle = INK.papel;
  ctx.fillRect(0, 0, W, H);
  // Raios de fundo, roxo fora de registro.
  ctx.strokeStyle = '#d68cff';
  ctx.lineWidth = 3;
  for (let i = 0; i < 9; i++) {
    const a = Math.PI + (i / 8) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(W / 2, 40);
    ctx.lineTo(W / 2 + Math.cos(a) * 60, 40 + Math.sin(a) * 60);
    ctx.stroke();
  }
  // Figura: manto roxo, cabeça e auréola amarela torta.
  ctx.fillStyle = '#7a2fc0';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 4, 30);
  ctx.lineTo(W / 2 + 6, 30);
  ctx.lineTo(W / 2 + 20, 70);
  ctx.lineTo(W / 2 - 19, 70);
  ctx.fill();
  ctx.fillStyle = INK.preto;
  ctx.beginPath();
  ctx.arc(W / 2 + 1, 24, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK.amarelo;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.ellipse(W / 2 + 2, 13, 11, 4, -0.2, 0, Math.PI * 2);
  ctx.stroke();
  // Olhos esbugalhados (regra da casa).
  ctx.fillStyle = INK.papel;
  ctx.fillRect(W / 2 - 4, 21, 3.5, 4.5);
  ctx.fillRect(W / 2 + 2.5, 22, 3.5, 4.5);
  brushText(ctx, 'ACEITA?', W / 2, 82, 14, INK.vermelho, rnd, W - 10, INK.preto);
  wobblyFrame(ctx, 2.5, 2.5, W - 5, H - 5, '#7a2fc0', 4, rnd);
  return toCrudeTexture(ctx);
}

/** Reboco do oratório: lilás de cal com azulejo torto na barra e fuligem de vela. */
export function createOratorioTexture(): THREE.CanvasTexture {
  const S = 64;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(1717);
  ctx.fillStyle = '#b08ad6';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#9a72c4';
  for (let i = 0; i < 16; i++) ctx.fillRect(rnd() * S, rnd() * S, 4 + rnd() * 9, 2 + rnd() * 3);
  // Barra de azulejo azul e branco.
  for (let x = 0; x < S; x += 8) {
    ctx.fillStyle = (x / 8) % 2 === 0 ? INK.papel : INK.azul;
    ctx.fillRect(x, S - 10 + (rnd() - 0.5) * 2, 8, 10);
  }
  ctx.fillStyle = INK.preto;
  ctx.fillRect(0, S - 12, S, 2);
  grime(ctx, 0, 0, S, 20, 'rgba(30,20,40,0.5)', 22, rnd);
  // Cera de vela escorrida e infiltração subindo da barra.
  grime(ctx, 0, S - 26, S, 14, 'rgba(60, 48, 40, 0.4)', 18, rnd);
  return toCrudeTexture(ctx);
}
