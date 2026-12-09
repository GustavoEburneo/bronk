import type * as THREE from 'three';
import { makeCanvas, makeRng, toCrudeTexture } from './jankTextures';

/**
 * Texturas dos inimigos do Rio e dos três chefes (passe de arte 2026-12-07,
 * mesma receita da capivara: canvas pintado "mal", com detalhe de história).
 *
 * Cada tipo tem UM ATLAS: as regiões pintadas (casca, cara, placa…) e uma
 * fileira de AMOSTRAS de cor chapada no rodapé. Assim o tipo inteiro cabe em
 * um ou dois materiais (1 draw call por material na horda): peça de cor única
 * tem a UV colapsada no centro de uma amostra (`paintFlat`), peça pintada
 * tem a UV remapeada para a sua região (`mapUv`, `mapLoftUv`, `mapBoxUv`,
 * `mapPlanarUv`). Tudo determinístico (RNG com semente).
 */

/** Retângulo do atlas em fração 0..1 do canvas, origem no canto de CIMA. */
export interface AtlasRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Ctx = CanvasRenderingContext2D;
type Rnd = () => number;

// ---------------------------------------------------------------------------
// UV: da primitiva para a região do atlas
// ---------------------------------------------------------------------------

function uvOf(geometry: THREE.BufferGeometry): THREE.BufferAttribute {
  return geometry.getAttribute('uv') as THREE.BufferAttribute;
}

function place(uv: THREE.BufferAttribute, i: number, region: AtlasRegion, u: number, v: number): void {
  uv.setXY(i, region.x + u * region.w, 1 - (region.y + (1 - v) * region.h));
}

/** Encaixa a UV 0..1 da primitiva na região (v = 1 é o topo da região). */
export function mapUv<T extends THREE.BufferGeometry>(geometry: T, region: AtlasRegion, flipU = false): T {
  const uv = uvOf(geometry);
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    place(uv, i, region, flipU ? 1 - u : u, uv.getY(i));
  }
  return geometry;
}

/** Cor chapada: toda a UV vai para o centro da amostra (nunca sangra no mip). */
export function paintFlat<T extends THREE.BufferGeometry>(geometry: T, region: AtlasRegion): T {
  const uv = uvOf(geometry);
  for (let i = 0; i < uv.count; i++) place(uv, i, region, 0.5, 0.5);
  return geometry;
}

/**
 * Projeção plana pela caixa envolvente: `uAxis` cresce para a direita da
 * região e `vAxis` para cima (0 = x, 1 = y, 2 = z). Chamar ANTES de girar a
 * peça para o lugar.
 */
export function mapPlanarUv<T extends THREE.BufferGeometry>(
  geometry: T,
  region: AtlasRegion,
  uAxis: 0 | 1 | 2,
  vAxis: 0 | 1 | 2,
  flipU = false,
): T {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const uv = uvOf(geometry);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.count; i++) {
    for (let axis = 0; axis < 3; axis++) {
      const value = position.getComponent(i, axis);
      min[axis] = Math.min(min[axis]!, value);
      max[axis] = Math.max(max[axis]!, value);
    }
  }
  const spanU = max[uAxis]! - min[uAxis]! || 1;
  const spanV = max[vAxis]! - min[vAxis]! || 1;
  for (let i = 0; i < position.count; i++) {
    const u = (position.getComponent(i, uAxis) - min[uAxis]!) / spanU;
    const v = (position.getComponent(i, vAxis) - min[vAxis]!) / spanV;
    place(uv, i, region, flipU ? 1 - u : u, v);
  }
  return geometry;
}

export type BoxFace = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
const BOX_FACES: readonly BoxFace[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

/**
 * BoxGeometry: as faces citadas ganham a região inteira (lida de fora, texto
 * no sentido certo); as outras ficam chapadas na cor de `rest`.
 */
export function mapBoxUv<T extends THREE.BufferGeometry>(
  geometry: T,
  faces: Partial<Record<BoxFace, AtlasRegion>>,
  rest: AtlasRegion,
): T {
  const uv = uvOf(geometry);
  for (let face = 0; face < 6; face++) {
    const region = faces[BOX_FACES[face]!];
    for (let i = face * 4; i < face * 4 + 4; i++) {
      if (region === undefined) place(uv, i, rest, 0.5, 0.5);
      else place(uv, i, region, uv.getX(i), uv.getY(i));
    }
  }
  return geometry;
}

/**
 * `createLoft`: a casca (u dá a volta, v vai da primeira à última seção) vai
 * para `side`; as tampas ganham projeção plana PRÓPRIA (a do loft espreme a
 * tampa num cantinho) — `front` é a da última seção, `back` a da primeira,
 * as duas lidas de fora sem espelhar. Sem região, a tampa fica na cor do
 * centro de `side`.
 */
export function mapLoftUv<T extends THREE.BufferGeometry>(
  geometry: T,
  sectionCount: number,
  sides: number,
  side: AtlasRegion,
  front?: AtlasRegion,
  back?: AtlasRegion,
): T {
  const uv = uvOf(geometry);
  const shell = (sides + 1) * sectionCount;
  const cap = sides + 2;
  for (let i = 0; i < shell; i++) place(uv, i, side, uv.getX(i), uv.getY(i));
  for (let end = 0; end < 2; end++) {
    const region = end === 0 ? back : front;
    const edge = end === 0 ? 0.08 : 0.92;
    for (let i = shell + end * cap; i < shell + (end + 1) * cap; i++) {
      if (region === undefined) {
        place(uv, i, side, 0.5, 0.5);
        continue;
      }
      const u = (uv.getX(i) - 0.3) / 0.6 + 0.5;
      const v = (uv.getY(i) - edge) / 0.14 + 0.5;
      place(uv, i, region, end === 0 ? 1 - u : u, v);
    }
  }
  return geometry;
}

// ---------------------------------------------------------------------------
// Pincel
// ---------------------------------------------------------------------------

interface Atlas {
  ctx: Ctx;
  rnd: Rnd;
  /** Pinta uma região (coordenadas locais, recortada) e devolve o retângulo. */
  paint: (x: number, y: number, w: number, h: number, draw: (c: Ctx, w: number, h: number) => void) => AtlasRegion;
  /** Amostra de cor chapada (fileira de quadradinhos no rodapé). */
  tint: (color: string) => AtlasRegion;
}

const SWATCH = 16;

function startAtlas(size: number, seed: number): Atlas {
  const ctx = makeCanvas(size, size);
  ctx.fillStyle = '#777777';
  ctx.fillRect(0, 0, size, size);
  let swatches = 0;
  const perRow = size / SWATCH;
  return {
    ctx,
    rnd: makeRng(seed),
    paint: (x, y, w, h, draw) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      draw(ctx, w, h);
      ctx.restore();
      return { x: x / size, y: y / size, w: w / size, h: h / size };
    },
    tint: (color) => {
      const x = (swatches % perRow) * SWATCH;
      const y = size - SWATCH * (1 + Math.floor(swatches / perRow));
      swatches++;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, SWATCH, SWATCH);
      return { x: x / size, y: y / size, w: SWATCH / size, h: SWATCH / size };
    },
  };
}

function fill(c: Ctx, color: string, x: number, y: number, w: number, h: number): void {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function dot(c: Ctx, color: string, x: number, y: number, radius: number): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.fill();
}

/** Linha quebrada: pontos em pares x, y. */
function strokeFlatPath(c: Ctx, color: string, width: number, points: readonly number[]): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.stroke();
}

function poly(c: Ctx, color: string, points: readonly number[]): void {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.closePath();
  c.fill();
}

/** Manchas redondas espalhadas (ferrugem, areia, bolha de fritura…). */
function speckle(
  c: Ctx,
  rnd: Rnd,
  colors: readonly string[],
  count: number,
  w: number,
  h: number,
  min: number,
  max: number,
): void {
  for (let i = 0; i < count; i++) {
    dot(c, colors[Math.floor(rnd() * colors.length)]!, rnd() * w, rnd() * h, min + rnd() * (max - min));
  }
}

/** Risquinhos tortos (pelo, pena, fibra): `dx`/`dy` dão a direção do risco. */
function strokes(
  c: Ctx,
  rnd: Rnd,
  colors: readonly string[],
  count: number,
  w: number,
  h: number,
  dx: number,
  dy: number,
  width = 1.5,
): void {
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const length = 0.5 + rnd();
    strokeFlatPath(c, colors[Math.floor(rnd() * colors.length)]!, width, [
      x,
      y,
      x + dx * length + (rnd() - 0.5) * 3,
      y + dy * length + (rnd() - 0.5) * 3,
    ]);
  }
}

/** Letreiro pintado à mão: cada letra sai do prumo e de tamanho diferente. */
function scrawl(
  c: Ctx,
  rnd: Rnd,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  spread = 0.66,
): void {
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i < text.length; i++) {
    c.save();
    c.translate(x + i * size * spread, y + (rnd() - 0.5) * size * 0.2);
    c.rotate((rnd() - 0.5) * 0.3);
    c.font = `bold ${Math.round(size * (0.9 + rnd() * 0.25))}px sans-serif`;
    c.fillText(text[i]!, 0, 0);
    c.restore();
  }
}

/** Escorrido (concreto, gema, ferrugem): gota comprida de ponta redonda. */
function drip(c: Ctx, color: string, x: number, y: number, width: number, length: number): void {
  fill(c, color, x - width / 2, y, width, length);
  dot(c, color, x, y + length, width * 0.7);
}

/** Roda vista de lado: pneu com cravos, calota (ou o buraco dela) e lama. */
function paintWheel(c: Ctx, rnd: Rnd, s: number, hub: string | null, mud: string): void {
  fill(c, '#17171b', 0, 0, s, s);
  dot(c, '#26262c', s / 2, s / 2, s * 0.5);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    strokeFlatPath(c, '#3d3d45', 3, [
      s / 2 + Math.cos(angle) * s * 0.34,
      s / 2 + Math.sin(angle) * s * 0.34,
      s / 2 + Math.cos(angle + 0.2) * s * 0.5,
      s / 2 + Math.sin(angle + 0.2) * s * 0.5,
    ]);
  }
  if (hub === null) {
    // Sem calota: aro enferrujado com os parafusos de fora.
    dot(c, '#6b4a34', s / 2, s / 2, s * 0.26);
    dot(c, '#2a2422', s / 2, s / 2, s * 0.1);
  } else {
    dot(c, hub, s / 2, s / 2, s * 0.28);
    dot(c, '#2a2a30', s / 2, s / 2, s * 0.08);
    // Meia calota de outra cor: é o que deixa o giro legível.
    c.fillStyle = 'rgba(0, 0, 0, 0.28)';
    c.beginPath();
    c.arc(s / 2, s / 2, s * 0.28, 0.3, 0.3 + Math.PI);
    c.fill();
  }
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.4;
    dot(c, '#d8d2c4', s / 2 + Math.cos(angle) * s * 0.18, s / 2 + Math.sin(angle) * s * 0.18, s * 0.03);
  }
  speckle(c, rnd, [mud], 7, s, s, 1.5, s * 0.07);
}

// ---------------------------------------------------------------------------
// Rio — inimigos comuns
// ---------------------------------------------------------------------------

/**
 * Sagui Ladrão de Lanche: pelo azul-ardósia rajado (o marrom sumia na areia),
 * SUNGA vermelha de cordão, cara creme com a mancha branca na testa, rabo
 * anelado e o PASTEL de feira roubado (frito demais, com uma mordida).
 */
export function createSaguiAtlas() {
  const atlas = startAtlas(256, 3101);
  const { rnd } = atlas;

  // Tronco em pé: x dá a volta (frente em 3/4 da largura), y desce do ombro.
  const torso = atlas.paint(0, 0, 128, 64, (c, w, h) => {
    fill(c, '#4f70ad', 0, 0, w, h);
    fill(c, '#c3d0de', w * 0.64, 0, w * 0.22, h * 0.6);
    strokes(c, rnd, ['#2f426c', '#7c9cd0', '#2a3a5c'], 70, w, h * 0.6, 0, 7);
    for (let y = 6; y < h * 0.45; y += 9) {
      strokeFlatPath(c, '#263657', 3, [w * 0.08, y, w * 0.25, y + 3, w * 0.42, y - 1]);
    }
    // Sunga: vermelhão com friso branco, listra lateral e o laço do cordão.
    fill(c, '#ff3324', 0, h * 0.48, w, h * 0.52);
    fill(c, '#fff4e0', 0, h * 0.48, w, 3);
    for (const side of [0, 0.5]) fill(c, '#ffd61f', w * side - 4, h * 0.53, 8, h * 0.5);
    fill(c, '#ffd61f', w - 4, h * 0.53, 4, h * 0.5);
    strokeFlatPath(c, '#fff4e0', 2, [w * 0.72, h * 0.5, w * 0.7, h * 0.72]);
    strokeFlatPath(c, '#fff4e0', 2, [w * 0.77, h * 0.5, w * 0.8, h * 0.74]);
    dot(c, '#fff4e0', w * 0.745, h * 0.54, 2.5);
  });

  // Cabeça: y = 0 é a ponta do focinho, embaixo fica a nuca.
  const head = atlas.paint(128, 0, 128, 64, (c, w, h) => {
    fill(c, '#222b44', 0, 0, w, h);
    strokes(c, rnd, ['#34426a', '#151b2c'], 50, w, h, 0, 6);
    fill(c, '#f6dfb2', 0, 0, w, h * 0.42);
    for (let x = 0; x < w; x += 7) fill(c, '#f6dfb2', x, h * 0.4, 4, 3 + rnd() * 5);
    // Mancha branca da testa (u = 0,25 é o cocuruto) e bochecha rosada.
    fill(c, '#ffffff', w * 0.19, h * 0.36, w * 0.12, h * 0.3);
    dot(c, '#ff8f8f', w * 0.02, h * 0.2, 5);
    dot(c, '#ff8f8f', w * 0.98, h * 0.2, 5);
    dot(c, '#ff8f8f', w * 0.5, h * 0.2, 5);
  });

  // Fuça (tampa da frente): narinas e o sorriso de quem já comeu metade.
  const muzzle = atlas.paint(0, 64, 64, 64, (c, w, h) => {
    fill(c, '#f6dfb2', 0, 0, w, h);
    fill(c, '#3a2230', w * 0.3, h * 0.12, w * 0.14, h * 0.14);
    fill(c, '#3a2230', w * 0.56, h * 0.1, w * 0.14, h * 0.14);
    fill(c, '#5a1626', w * 0.1, h * 0.44, w * 0.8, h * 0.4);
    for (let i = 0; i < 5; i++) fill(c, '#fffbe8', w * (0.13 + i * 0.155), h * 0.44, w * 0.12, h * (0.14 + rnd() * 0.1));
    fill(c, '#ff6f8f', w * 0.38, h * 0.66, w * 0.3, h * 0.18);
  });

  // Rabo anelado (a marca do sagui), anéis de espessura desigual.
  const tail = atlas.paint(64, 64, 64, 64, (c, w, h) => {
    fill(c, '#f1ecdd', 0, 0, w, h);
    for (let y = 0; y < h; y += 13) fill(c, '#1a2036', 0, y + rnd() * 2, w, 6 + rnd() * 2);
  });

  // Pastel de feira visto de cima: borda garfada, bolhas e gordura.
  const pastel = atlas.paint(128, 64, 128, 64, (c, w, h) => {
    fill(c, '#ffbe2e', 0, 0, w, h);
    speckle(c, rnd, ['#e88f14', '#ffd968', '#f5a81e'], 26, w, h, 3, 9);
    speckle(c, rnd, ['#b85e0c'], 8, w, h, 1.5, 4);
    c.strokeStyle = '#c9720c';
    c.lineWidth = 2;
    for (let x = 3; x < w; x += 7) {
      strokeFlatPath(c, '#c9720c', 2, [x, 0, x + 1, 8]);
      strokeFlatPath(c, '#c9720c', 2, [x, h - 8, x + 1, h]);
    }
    for (let y = 3; y < h; y += 7) {
      strokeFlatPath(c, '#c9720c', 2, [0, y, 8, y + 1]);
      strokeFlatPath(c, '#c9720c', 2, [w - 8, y, w, y + 1]);
    }
    // Recheio aparecendo na mordida (canto da frente, à direita).
    dot(c, '#8a2f1a', w * 0.84, h * 0.08, 20);
    dot(c, '#f7e08a', w * 0.8, h * 0.16, 5);
  });

  const at = {
    torso,
    head,
    muzzle,
    tail,
    pastel,
    fur: atlas.tint('#3b5488'),
    skin: atlas.tint('#2a2238'),
    hand: atlas.tint('#f6dfb2'),
  };
  return { map: toCrudeTexture(atlas.ctx), at };
}

/**
 * Bola de Futevôlei Possuída: gomos tortos amarelo-ovo e azul-piscina,
 * remendada com ESPARADRAPO em cruz, um rasgo costurado a linha vermelha,
 * marca de chute e areia grudada.
 */
export function createBolaAtlas() {
  const atlas = startAtlas(256, 2170);
  const { rnd } = atlas;

  const ball = atlas.paint(0, 0, 256, 128, (c, w, h) => {
    fill(c, '#fbf4de', 0, 0, w, h);
    const colors = ['#ffcb05', '#1273e6', '#ffcb05', '#1273e6', '#ffcb05', '#1273e6'];
    for (let i = 0; i < 6; i++) {
      const x = (i * w) / 6 + 6;
      const bend = 14 + rnd() * 10;
      c.fillStyle = colors[i]!;
      c.beginPath();
      c.moveTo(x, 0);
      c.bezierCurveTo(x + bend, h * 0.3, x - bend, h * 0.7, x + 8, h);
      c.lineTo(x + 30, h);
      c.bezierCurveTo(x + 22 - bend, h * 0.7, x + 22 + bend, h * 0.3, x + 22, 0);
      c.closePath();
      c.fill();
      c.strokeStyle = '#40382c';
      c.lineWidth = 1.5;
      c.stroke();
    }
    // Encardido, areia e a marca do chute.
    speckle(c, rnd, ['rgba(150, 120, 70, 0.3)'], 10, w, h, 2, 6);
    speckle(c, rnd, ['#cdb77f'], 40, w, h, 0.8, 1.6);
    dot(c, 'rgba(60, 40, 40, 0.45)', w * 0.55, h * 0.6, 13);
    // Esparadrapos em cruz.
    for (const [px, py, turn] of [
      [0.12, 0.4, 0.5],
      [0.44, 0.3, -0.3],
      [0.8, 0.62, 0.9],
    ] as const) {
      c.save();
      c.translate(w * px, h * py);
      c.rotate(turn);
      for (const angle of [0, Math.PI / 2 + 0.2]) {
        c.save();
        c.rotate(angle);
        fill(c, '#f3cfa0', -19, -6, 38, 12);
        fill(c, '#fff2dc', -6, -6, 12, 12);
        c.strokeStyle = '#9a6a44';
        c.lineWidth = 1;
        c.strokeRect(-19, -6, 38, 12);
        c.restore();
      }
      c.restore();
    }
    // Rasgo costurado a linha vermelha.
    strokeFlatPath(c, '#2b1414', 3, [w * 0.62, h * 0.2, w * 0.7, h * 0.34, w * 0.68, h * 0.48]);
    for (let i = 0; i < 5; i++) {
      const x = w * (0.625 + i * 0.014);
      const y = h * (0.22 + i * 0.058);
      strokeFlatPath(c, '#e0202a', 2, [x - 7, y + 3, x + 8, y - 3]);
    }
  });

  // Dentadura da possessão: fileira de dentes pontudos e tortos.
  const grin = atlas.paint(0, 128, 128, 32, (c, w, h) => {
    fill(c, '#3a0714', 0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      const x = i * 16;
      poly(c, '#fff8dc', [x + 1, 0, x + 15, 0, x + 8 + (rnd() - 0.5) * 6, h * (0.5 + rnd() * 0.3)]);
      poly(c, '#f2e2a8', [x + 9, h, x + 23, h, x + 16 + (rnd() - 0.5) * 6, h * (0.6 - rnd() * 0.25)]);
    }
  });

  const at = {
    ball,
    grin,
    horn: atlas.tint('#ff2a2a'),
    brow: atlas.tint('#2a1220'),
    valve: atlas.tint('#16161c'),
    tape: atlas.tint('#f3cfa0'),
  };
  return { map: toCrudeTexture(atlas.ctx), at };
}

/**
 * Coco Gelado Rancoroso: coco verde-limão suado, cortado a facão (polpa
 * branca na borda), carranca pintada, etiqueta de preço de barraca,
 * guarda-solzinho de drinque e canudo listrado.
 */
export function createCocoAtlas() {
  const atlas = startAtlas(256, 4477);
  const { rnd } = atlas;

  // Casca em pé: frente em 3/4 da largura; y = 0 é a borda cortada.
  const husk = atlas.paint(0, 0, 256, 96, (c, w, h) => {
    fill(c, '#5fd026', 0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      fill(c, rnd() > 0.5 ? '#b4ea3c' : '#3fa51c', rnd() * w, rnd() * h * 0.5, 5 + rnd() * 12, h * (0.3 + rnd() * 0.5));
    }
    strokes(c, rnd, ['#2f8a17', '#d2f56a'], 60, w, h, 0, 12);
    // Fundo de fibra seca e cicatrizes de cacho.
    fill(c, '#9a6b2c', 0, h * 0.86, w, h * 0.14);
    for (let x = 0; x < w; x += 5) fill(c, '#9a6b2c', x, h * (0.76 + rnd() * 0.1), 3, h * 0.12);
    strokes(c, rnd, ['#6a4518', '#c99a4c'], 50, w, h * 0.16, 0, 5);
    speckle(c, rnd, ['#7a5524'], 9, w, h * 0.7, 2, 5);
    // Borda do corte a facão: polpa branca em dente de serra.
    fill(c, '#fffbe6', 0, 0, w, 6);
    for (let x = 0; x < w; x += 9) poly(c, '#fffbe6', [x, 5, x + 9, 5, x + 4 + rnd() * 3, 10 + rnd() * 6]);
    // Suor de gelado.
    for (let i = 0; i < 26; i++) {
      const x = rnd() * w;
      const y = 14 + rnd() * h * 0.6;
      drip(c, 'rgba(232, 250, 255, 0.85)', x, y, 2, 3 + rnd() * 5);
    }
    // Carranca: boca virada para baixo com dente lascado (frente = 3/4).
    c.strokeStyle = '#17300c';
    c.lineWidth = 7;
    c.beginPath();
    c.arc(w * 0.75, h * 0.86, h * 0.24, Math.PI * 1.18, Math.PI * 1.82);
    c.stroke();
    fill(c, '#fffbe6', w * 0.72, h * 0.61, 7, 8);
    fill(c, '#fffbe6', w * 0.775, h * 0.63, 5, 6);
    // Etiqueta de preço da barraca (flanco) e o aviso atrás.
    c.save();
    c.translate(w * 0.06, h * 0.45);
    c.rotate(-0.15);
    fill(c, '#fff34a', -22, -11, 44, 22);
    c.strokeStyle = '#d0202a';
    c.lineWidth = 2;
    c.strokeRect(-22, -11, 44, 22);
    scrawl(c, rnd, 'R$15', -15, 0, 15, '#d0202a', 0.62);
    c.restore();
    scrawl(c, rnd, 'GELADO?', w * 0.17, h * 0.42, 13, '#113a8a', 0.7);
  });

  // Tampa de cima: anel de casca, polpa grossa, água com gelo.
  const top = atlas.paint(0, 96, 64, 64, (c, w, h) => {
    fill(c, '#4eb81f', 0, 0, w, h);
    dot(c, '#fffbe6', w / 2, h / 2, w * 0.47);
    dot(c, '#f0e6c0', w / 2, h / 2, w * 0.34);
    dot(c, '#7fd8e8', w / 2, h / 2, w * 0.28);
    fill(c, '#f4fdff', w * 0.3, h * 0.36, 11, 10);
    fill(c, '#d9f6ff', w * 0.52, h * 0.5, 12, 11);
  });

  // Tampa solta (a boca): casca por fora, borda de polpa.
  const lid = atlas.paint(64, 96, 64, 64, (c, w, h) => {
    fill(c, '#fffbe6', 0, 0, w, h);
    dot(c, '#52c020', w / 2, h / 2, w * 0.4);
    dot(c, '#b4ea3c', w * 0.42, h * 0.4, w * 0.16);
    strokes(c, rnd, ['#2f8a17'], 14, w, h, 4, 4);
    dot(c, '#7a5524', w * 0.55, h * 0.55, 4);
  });

  // Guarda-solzinho: gomos alternados (u dá a volta no cone), barra de bolinhas.
  const umbrella = atlas.paint(128, 96, 64, 32, (c, w, h) => {
    for (let i = 0; i < 8; i++) fill(c, i % 2 === 0 ? '#ff2450' : '#ffe72e', i * 8, 0, 8, h);
    fill(c, '#ffffff', 0, h - 6, w, 6);
    for (let x = 4; x < w; x += 8) dot(c, '#1273e6', x, h - 3, 1.8);
  });

  // Canudo: listra de bala.
  const straw = atlas.paint(192, 96, 32, 64, (c, w, h) => {
    fill(c, '#ffffff', 0, 0, w, h);
    for (let y = -w; y < h; y += 14) poly(c, '#ff2450', [0, y + 10, w, y, w, y + 7, 0, y + 17]);
  });

  const at = {
    husk,
    top,
    lid,
    umbrella,
    straw,
    fibre: atlas.tint('#8a5c22'),
    brow: atlas.tint('#17300c'),
    arm: atlas.tint('#3fa51c'),
    stick: atlas.tint('#f2d9a0'),
  };
  return { map: toCrudeTexture(atlas.ctx), at };
}

/**
 * Urubu de Orla: pena roxo-berinjela (o preto virava borrão) com as pontas
 * das asas BRANCAS, cabeça pelada rosa cheia de ruga, gola de pena branca,
 * bico de osso e um CHINELO de dedo azul pendurado num pé.
 */
export function createUrubuAtlas() {
  const atlas = startAtlas(256, 5150);
  const { rnd } = atlas;

  const scallops = (c: Ctx, w: number, h: number, colors: readonly string[]): void => {
    for (let y = 4; y < h + 8; y += 9) {
      for (let x = (y % 18 === 4 ? 0 : 6) - 6; x < w + 6; x += 12) {
        c.strokeStyle = colors[Math.floor(rnd() * colors.length)]!;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(x, y - 4, 6, 0.15, Math.PI - 0.15);
        c.stroke();
      }
    }
  };

  const body = atlas.paint(0, 0, 128, 64, (c, w, h) => {
    fill(c, '#4b2f8c', 0, 0, w, h);
    scallops(c, w, h, ['#7a5cc4', '#2a1a56', '#6446b0']);
    // Barriga mais clara (u = 3/4) e a "assinatura" de outro urubu no lombo.
    fill(c, 'rgba(160, 130, 220, 0.35)', w * 0.64, 0, w * 0.22, h);
    dot(c, '#f4f0e4', w * 0.22, h * 0.55, 4);
    drip(c, '#f4f0e4', w * 0.22, h * 0.55, 3, 9);
  });

  // Asa vista de cima: raiz em x = 0, ponta à direita; a frente fica em cima.
  const wing = atlas.paint(0, 64, 128, 96, (c, w, h) => {
    fill(c, '#3f2780', 0, 0, w, h);
    scallops(c, w, h * 0.45, ['#7a5cc4', '#2a1a56']);
    for (let x = 0; x < w; x += 10) {
      fill(c, x % 20 === 0 ? '#553a9e' : '#35206e', x, h * 0.45, 10, h * 0.55);
      strokeFlatPath(c, '#1c1040', 1.5, [x, h * 0.45, x + 2, h]);
    }
    // Penas de ponta brancas: a "janela" que tira a asa do borrão.
    for (let x = w * 0.62; x < w; x += 9) {
      fill(c, '#f6f1e2', x, h * 0.18, 9, h * 0.82);
      strokeFlatPath(c, '#8a7fa8', 1.5, [x, h * 0.18, x + 1, h]);
    }
    fill(c, '#c9c2d8', w * 0.62, h * 0.12, w * 0.38, 7);
  });

  // Cabeça + bico: y = 0 é a ponta do bico, embaixo a nuca.
  const head = atlas.paint(128, 0, 64, 64, (c, w, h) => {
    fill(c, '#9c2a3c', 0, 0, w, h);
    for (let y = h * 0.5; y < h; y += 5) strokeFlatPath(c, '#5e1626', 1.5, [0, y, w * 0.3, y + 2, w * 0.6, y - 1, w, y + 1]);
    speckle(c, rnd, ['#c9505c', '#6a1a2a'], 14, w, h, 1, 2.5);
    fill(c, '#e9d9a4', 0, 0, w, h * 0.42);
    fill(c, '#3b2c24', 0, 0, w, h * 0.22);
    fill(c, '#2a1c1c', w * 0.04, h * 0.3, 5, 4);
    fill(c, '#2a1c1c', w * 0.46, h * 0.3, 5, 4);
  });

  const ruff = atlas.paint(128, 64, 64, 32, (c, w, h) => {
    fill(c, '#fffaf0', 0, 0, w, h);
    strokes(c, rnd, ['#c9c2d8', '#e6dfd0'], 30, w, h, 0, 8);
  });

  const at = {
    body,
    wing,
    head,
    ruff,
    plume: atlas.tint('#35206e'),
    neck: atlas.tint('#8a2436'),
    leg: atlas.tint('#e9b34a'),
    sole: atlas.tint('#12a5ff'),
    strap: atlas.tint('#ffffff'),
    eye: atlas.tint('#ffe11e'),
  };
  return { map: toCrudeTexture(atlas.ctx), at };
}

// ---------------------------------------------------------------------------
// Chefes
// ---------------------------------------------------------------------------

/**
 * Betoneira Desgovernada: tambor creme de faixa laranja em espiral, todo
 * PICHADO, com concreto escorrendo da boca; cabine amarelo-ouro com
 * para-brisa trincado, grade de dentes e frase de para-choque.
 */
export function createBetoneiraAtlas() {
  const atlas = startAtlas(512, 7001);
  const { rnd } = atlas;

  // Tambor: x dá a volta, y = 0 é a ponta da cabine e embaixo fica a boca.
  const drum = atlas.paint(0, 0, 512, 160, (c, w, h) => {
    fill(c, '#f4ecd2', 0, 0, w, h);
    // Faixa em espiral: meia-volta ao longo do tambor (fecha na emenda).
    for (let i = -2; i < 4; i++) {
      const x = i * 128;
      poly(c, '#ff6a14', [x, 0, x + 52, 0, x + 52 + 256, h, x + 256, h]);
    }
    for (let y = 32; y < h; y += 32) strokeFlatPath(c, 'rgba(70, 60, 50, 0.5)', 2, [0, y, w, y]);
    speckle(c, rnd, ['#a8501c', '#8a3c14'], 18, w, h, 2, 6);
    // Pichação: bolhas de spray, tags e um coração torto.
    for (const [x, y, color] of [
      [40, 50, '#ff2fa0'],
      [200, 90, '#19d8f0'],
      [330, 40, '#9cff2a'],
      [440, 96, '#ff2fa0'],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = 7;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(x, y);
      for (let i = 0; i < 6; i++) c.lineTo(x + i * 11 + rnd() * 8, y + (i % 2 === 0 ? 24 : -18) + rnd() * 8);
      c.stroke();
      c.strokeStyle = '#17131c';
      c.lineWidth = 2;
      c.stroke();
    }
    scrawl(c, rnd, 'LAJE', 96, 34, 26, '#17131c');
    scrawl(c, rnd, 'ZÉ+BIA', 258, 112, 22, '#7a1fd0');
    scrawl(c, rnd, 'XIS', 396, 56, 24, '#17131c');
    // Concreto derramado pela boca (parte de baixo), com escorridos.
    fill(c, '#a3a39a', 0, h * 0.84, w, h * 0.16);
    for (let x = 0; x < w; x += 14) {
      const reach = h * (0.1 + rnd() * 0.28);
      fill(c, '#a3a39a', x, h * 0.84 - reach, 9 + rnd() * 6, reach + 2);
      dot(c, '#a3a39a', x + 6, h * 0.84 - reach, 6);
    }
    speckle(c, rnd, ['#84847c', '#c2c2b8'], 60, w, h * 0.16 + 4, 1, 3);
  });

  const drumMouth = atlas.paint(0, 160, 64, 64, (c, w, h) => {
    fill(c, '#8f8f88', 0, 0, w, h);
    dot(c, '#1c1a20', w / 2, h / 2, w * 0.36);
    dot(c, '#a3a39a', w * 0.45, h * 0.66, w * 0.22);
    speckle(c, rnd, ['#84847c', '#c2c2b8'], 16, w, h, 1, 3);
  });

  // Cabine (casca): +X em volta de x = 0, teto de 1/8 a 3/8, −X até 5/8,
  // fundo depois. y = 0 é a frente.
  const cab = atlas.paint(64, 160, 256, 96, (c, w, h) => {
    fill(c, '#ffb700', 0, 0, w, h);
    fill(c, '#2a2a30', w * 0.625, 0, w * 0.25, h);
    speckle(c, rnd, ['#ffd24a', '#e09600'], 26, w, h, 3, 8);
    // Janelas laterais (o alto de cada lado encosta no teto).
    fill(c, '#1e2a3a', w * 0.02, h * 0.16, w * 0.09, h * 0.5);
    fill(c, '#7fd6ee', w * 0.03, h * 0.2, w * 0.07, h * 0.42);
    fill(c, '#1e2a3a', w * 0.39, h * 0.16, w * 0.09, h * 0.5);
    fill(c, '#7fd6ee', w * 0.4, h * 0.2, w * 0.07, h * 0.42);
    // Zebrado de obra na saia dos dois lados.
    for (const x of [w * 0.875, w * 0.53]) {
      for (let y = -10; y < h; y += 16) poly(c, '#17131c', [x, y + 10, x + w * 0.09, y, x + w * 0.09, y + 8, x, y + 18]);
    }
    // Teto: concreto derramado, amassado e um "X" de spray.
    fill(c, '#a3a39a', w * 0.14, h * 0.05, w * 0.14, h * 0.5);
    dot(c, '#a3a39a', w * 0.2, h * 0.58, 16);
    dot(c, '#c2c2b8', w * 0.18, h * 0.3, 5);
    drip(c, '#a3a39a', w * 0.12, h * 0.2, 6, 0);
    strokeFlatPath(c, '#ff2fa0', 5, [w * 0.29, h * 0.55, w * 0.35, h * 0.9]);
    strokeFlatPath(c, '#ff2fa0', 5, [w * 0.35, h * 0.55, w * 0.29, h * 0.9]);
    speckle(c, rnd, ['#a8501c'], 12, w, h, 2, 5);
  });

  // Frente da cabine: para-brisa trincado, concreto escorrendo, grade de dentes.
  const cabFront = atlas.paint(320, 160, 128, 96, (c, w, h) => {
    fill(c, '#ffb700', 0, 0, w, h);
    fill(c, '#1e2a3a', w * 0.07, h * 0.08, w * 0.86, h * 0.5);
    fill(c, '#7fd6ee', w * 0.1, h * 0.12, w * 0.8, h * 0.42);
    fill(c, '#b6ecf8', w * 0.1, h * 0.12, w * 0.8, h * 0.08);
    strokeFlatPath(c, '#f4fdff', 1.5, [w * 0.6, h * 0.14, w * 0.68, h * 0.3, w * 0.62, h * 0.38, w * 0.74, h * 0.52]);
    strokeFlatPath(c, '#f4fdff', 1.5, [w * 0.68, h * 0.3, w * 0.84, h * 0.26]);
    strokeFlatPath(c, '#17131c', 3, [w * 0.2, h * 0.54, w * 0.42, h * 0.3]);
    strokeFlatPath(c, '#17131c', 3, [w * 0.55, h * 0.54, w * 0.86, h * 0.38]);
    for (const [x, length] of [
      [0.16, 0.26],
      [0.25, 0.4],
      [0.34, 0.18],
      [0.8, 0.22],
    ] as const) {
      drip(c, '#a3a39a', w * x, 0, 9, h * length);
    }
    fill(c, '#a3a39a', 0, 0, w, 5);
    // Grade = boca: dentes brancos encavalados num fundo escuro.
    fill(c, '#17131c', w * 0.14, h * 0.66, w * 0.72, h * 0.28);
    for (let i = 0; i < 7; i++) {
      fill(c, i === 4 ? '#ffcf3a' : '#fff8dc', w * (0.16 + i * 0.098), h * (0.66 + rnd() * 0.03), w * 0.08, h * (0.14 + rnd() * 0.1));
    }
  });

  const wheel = atlas.paint(448, 160, 64, 64, (c, w) => paintWheel(c, rnd, w, '#ffb700', '#a3a39a'));

  // Frase de para-choque (traseira), pintada à mão.
  const phrase = atlas.paint(0, 256, 256, 40, (c, w, h) => {
    fill(c, '#f6f0dc', 0, 0, w, h);
    fill(c, '#d0202a', 0, 0, w, 4);
    fill(c, '#d0202a', 0, h - 4, w, 4);
    scrawl(c, rnd, 'FIADO SÓ AMANHÃ', 16, h / 2, 21, '#113a8a', 0.72);
    speckle(c, rnd, ['rgba(120, 100, 70, 0.5)'], 14, w, h, 2, 5);
  });

  // Para-choque da frente: zebrado com a placa no meio.
  const bumper = atlas.paint(0, 296, 256, 40, (c, w, h) => {
    fill(c, '#ffd21e', 0, 0, w, h);
    for (let x = -h; x < w; x += 28) poly(c, '#17131c', [x, h, x + 14, h, x + 14 + h, 0, x + h, 0]);
    fill(c, '#e8e4d8', w * 0.38, 5, w * 0.24, h - 10);
    scrawl(c, rnd, 'OBRA', w * 0.415, h / 2, 17, '#17131c', 0.74);
  });

  const concrete = atlas.paint(256, 256, 64, 64, (c, w, h) => {
    fill(c, '#a3a39a', 0, 0, w, h);
    speckle(c, rnd, ['#84847c', '#c2c2b8', '#6e6e68'], 50, w, h, 1, 4);
  });

  const at = {
    drum,
    drumMouth,
    cab,
    cabFront,
    wheel,
    phrase,
    bumper,
    concrete,
    chassis: atlas.tint('#2a2a30'),
    blade: atlas.tint('#ff6a14'),
    steel: atlas.tint('#8f8f88'),
    cabPaint: atlas.tint('#ffb700'),
    hat: atlas.tint('#ffffff'),
    hatStripe: atlas.tint('#e0202a'),
    beacon: atlas.tint('#ff8a00'),
    lamp: atlas.tint('#fff2a8'),
    wet: atlas.tint('#b8b8ae'),
  };
  return { map: toCrudeTexture(atlas.ctx), at };
}

/**
 * Carro do Ovo: lata creme enferrujada com a porta de OUTRA cor, capô no
 * primer com um ovo estalado, faixa "OVO 30 POR 10" pintada à mão, megafone
 * listrado e a pilha de bandejas na caçamba.
 */
export function createCarroOvoAtlas() {
  const atlas = startAtlas(512, 8123);
  const { rnd } = atlas;

  // Lataria (casca ao longo do carro): +X em volta de x = 0, capô/tampa de
  // 1/8 a 3/8, −X até 5/8, assoalho depois. y = 0 é a frente.
  const body = atlas.paint(0, 0, 512, 128, (c, w, h) => {
    fill(c, '#f6efd8', 0, 0, w, h);
    fill(c, '#2a2a30', w * 0.625, 0, w * 0.25, h);
    // Capô (parte da frente do alto) no primer, com gema escorrida.
    fill(c, '#b5503c', w * 0.125, 0, w * 0.25, h * 0.32);
    fill(c, '#c9634a', w * 0.15, h * 0.04, w * 0.08, h * 0.12);
    // Friso vermelho nos dois lados.
    fill(c, '#e0202a', w * 0.92, 0, w * 0.035, h);
    fill(c, '#e0202a', w * 0.545, 0, w * 0.035, h);
    // Porta de outra cor (lado −X) e porta original (lado +X), com maçaneta.
    fill(c, '#18b8c8', w * 0.385, h * 0.34, w * 0.2, h * 0.3);
    c.strokeStyle = '#3a3428';
    c.lineWidth = 2;
    c.strokeRect(w * 0.385, h * 0.34, w * 0.2, h * 0.3);
    c.strokeRect(w * 0.915, h * 0.34, w * 0.2, h * 0.3);
    c.strokeRect(w * -0.085, h * 0.34, w * 0.2, h * 0.3);
    fill(c, '#3a3428', w * 0.43, h * 0.38, w * 0.02, h * 0.05);
    fill(c, '#3a3428', w * 0.05, h * 0.38, w * 0.02, h * 0.05);
    // Ferrugem comendo a saia e os para-lamas.
    for (const edge of [0.895, 0.58]) {
      for (let y = 0; y < h; y += 6) {
        const bite = rnd() * w * 0.035;
        fill(c, rnd() > 0.5 ? '#a8501c' : '#7a3410', w * edge - (edge > 0.7 ? 0 : bite), y, bite + 3, 6);
      }
    }
    speckle(c, rnd, ['#a8501c', '#c97a3a'], 26, w, h, 2, 6);
    // Massa plástica e risco de chave.
    fill(c, '#c9c2ae', w * 0.01, h * 0.72, w * 0.08, h * 0.14);
    strokeFlatPath(c, '#8a8474', 1.5, [w * 0.4, h * 0.7, w * 0.5, h * 0.76, w * 0.56, h * 0.72]);
  });

  // Cabine em pé: x dá a volta (para-brisa em 3/4, vidro de trás em 1/4).
  const cabin = atlas.paint(0, 128, 256, 64, (c, w, h) => {
    fill(c, '#f6efd8', 0, 0, w, h);
    for (const [from, to] of [
      [0.9, 1.1],
      [0.15, 0.35],
      [0.4, 0.6],
      [0.64, 0.86],
    ] as const) {
      for (const shift of [0, -1]) {
        fill(c, '#1e2a3a', w * (from + shift), h * 0.1, w * (to - from), h * 0.72);
        fill(c, '#7fd6ee', w * (from + shift + 0.012), h * 0.16, w * (to - from - 0.024), h * 0.6);
        fill(c, '#b6ecf8', w * (from + shift + 0.012), h * 0.16, w * (to - from - 0.024), h * 0.12);
      }
    }
    // Para-brisa (frente): trincado e com adesivo; limpador torto.
    strokeFlatPath(c, '#f4fdff', 1.5, [w * 0.7, h * 0.2, w * 0.74, h * 0.5, w * 0.72, h * 0.74]);
    strokeFlatPath(c, '#f4fdff', 1.5, [w * 0.74, h * 0.5, w * 0.8, h * 0.44]);
    strokeFlatPath(c, '#17131c', 2.5, [w * 0.67, h * 0.76, w * 0.76, h * 0.4]);
    fill(c, '#ffe72e', w * 0.8, h * 0.56, w * 0.04, h * 0.16);
    speckle(c, rnd, ['#a8501c'], 10, w, h, 1.5, 4);
  });

  // Teto visto de cima: ferrugem, marca do bagageiro e ovo estalado.
  const roof = atlas.paint(256, 128, 96, 64, (c, w, h) => {
    fill(c, '#f6efd8', 0, 0, w, h);
    speckle(c, rnd, ['#a8501c', '#c97a3a', '#e6dcc0'], 22, w, h, 2, 7);
    strokeFlatPath(c, '#8a8474', 3, [w * 0.1, h * 0.2, w * 0.9, h * 0.22]);
    strokeFlatPath(c, '#8a8474', 3, [w * 0.1, h * 0.8, w * 0.9, h * 0.78]);
    dot(c, '#fffdf4', w * 0.3, h * 0.55, 12);
    dot(c, '#fffdf4', w * 0.4, h * 0.62, 9);
    dot(c, '#ffb400', w * 0.32, h * 0.55, 6);
  });

  // Frente: grade de sorriso banguela, placa e um farol pintado (queimado).
  const front = atlas.paint(0, 192, 128, 48, (c, w, h) => {
    fill(c, '#f6efd8', 0, 0, w, h);
    fill(c, '#17131c', w * 0.22, h * 0.3, w * 0.56, h * 0.48);
    for (let i = 0; i < 6; i++) {
      if (i === 2) continue;
      fill(c, '#d8d2c4', w * (0.24 + i * 0.09), h * 0.3, w * 0.065, h * (0.2 + rnd() * 0.14));
    }
    fill(c, '#e8e4d8', w * 0.38, h * 0.62, w * 0.24, h * 0.24);
    dot(c, '#4a4640', w * 0.1, h * 0.4, h * 0.2);
    dot(c, '#4a4640', w * 0.9, h * 0.4, h * 0.2);
    speckle(c, rnd, ['#a8501c'], 8, w, h, 2, 4);
  });

  // Traseira: lanternas, placa e o adesivo da casa.
  const rear = atlas.paint(128, 192, 128, 48, (c, w, h) => {
    fill(c, '#f6efd8', 0, 0, w, h);
    fill(c, '#e0202a', w * 0.04, h * 0.18, w * 0.14, h * 0.4);
    fill(c, '#ff8a00', w * 0.82, h * 0.18, w * 0.14, h * 0.4);
    fill(c, '#e8e4d8', w * 0.34, h * 0.5, w * 0.32, h * 0.36);
    scrawl(c, rnd, 'OVO10', w * 0.39, h * 0.68, 12, '#17131c', 0.72);
    speckle(c, rnd, ['#a8501c', '#7a3410'], 12, w, h, 2, 5);
  });

  // Bandeja de 30 vista de cima (cada cova com o seu ovo) e de lado.
  const trayTop = atlas.paint(256, 192, 64, 64, (c, w, h) => {
    fill(c, '#b89a6a', 0, 0, w, h);
    for (let ix = 0; ix < 5; ix++) {
      for (let iy = 0; iy < 5; iy++) {
        const x = 7 + ix * 12.5;
        const y = 7 + iy * 12.5;
        dot(c, '#8a6e44', x, y, 5.5);
        if (rnd() > 0.15) dot(c, rnd() > 0.3 ? '#fffdf4' : '#e8c9a0', x, y - 0.5, 4.5);
        else dot(c, '#ffb400', x, y, 3.5);
      }
    }
  });
  const traySide = atlas.paint(320, 192, 64, 16, (c, w, h) => {
    fill(c, '#b89a6a', 0, 0, w, h);
    for (let x = 0; x < w; x += 12) poly(c, '#8a6e44', [x, h, x + 6, 2, x + 12, h]);
    fill(c, '#d8bc8c', 0, 0, w, 3);
  });

  // Faixa lateral e placa do teto: tinta de parede, letra de pincel.
  const banner = atlas.paint(0, 240, 256, 56, (c, w, h) => {
    fill(c, '#ffe72e', 0, 0, w, h);
    c.strokeStyle = '#e0202a';
    c.lineWidth = 4;
    c.strokeRect(3, 3, w - 6, h - 6);
    scrawl(c, rnd, 'OVO', 30, h / 2, 40, '#e0202a', 0.74);
    scrawl(c, rnd, '30', 132, h * 0.34, 24, '#113a8a', 0.66);
    scrawl(c, rnd, 'POR', 172, h * 0.34, 15, '#17131c', 0.72);
    scrawl(c, rnd, '10!', 218, h * 0.36, 24, '#113a8a', 0.6);
    scrawl(c, rnd, 'FRESQUINHO', 126, h * 0.74, 14, '#17131c', 0.74);
    drip(c, '#e0202a', 62, h * 0.7, 3, 9);
  });
  const sign = atlas.paint(256, 256, 192, 56, (c, w, h) => {
    fill(c, '#a86a34', 0, 0, w, h);
    strokes(c, rnd, ['#8a5224', '#c98a4c'], 30, w, h, 14, 0);
    scrawl(c, rnd, 'OLHA O', 22, h * 0.3, 20, '#fffdf4', 0.74);
    scrawl(c, rnd, 'OVO!', 44, h * 0.72, 28, '#ffe72e', 0.8);
    dot(c, '#3a3428', 8, 8, 3);
    dot(c, '#3a3428', w - 8, 9, 3);
  });

  // Megafone: listras tortas ao longo da corneta; boca escura com anéis.
  const mega = atlas.paint(384, 128, 64, 64, (c, w, h) => {
    fill(c, '#ff3a1e', 0, 0, w, h);
    fill(c, '#fffdf4', 0, 0, w, h * 0.18);
    fill(c, '#fffdf4', 0, h * 0.44, w, h * 0.12);
    fill(c, '#2a2a30', 0, h * 0.8, w, h * 0.2);
    speckle(c, rnd, ['#a8501c'], 8, w, h, 1.5, 4);
  });
  const megaMouth = atlas.paint(448, 128, 64, 64, (c, w, h) => {
    fill(c, '#fffdf4', 0, 0, w, h);
    dot(c, '#ff3a1e', w / 2, h / 2, w * 0.4);
    dot(c, '#5a1622', w / 2, h / 2, w * 0.32);
    dot(c, '#2a1016', w / 2, h / 2, w * 0.2);
    dot(c, '#c9c9cf', w / 2, h / 2, w * 0.08);
  });

  const wheelCap = atlas.paint(384, 192, 64, 64, (c, w) => paintWheel(c, rnd, w, '#d8d2c4', '#8a6e44'));
  const wheelBare = atlas.paint(448, 192, 64, 64, (c, w) => paintWheel(c, rnd, w, null, '#8a6e44'));

  const at = {
    body,
    cabin,
    roof,
    front,
    rear,
    trayTop,
    traySide,
    banner,
    sign,
    mega,
    megaMouth,
    wheelCap,
    wheelBare,
    paint: atlas.tint('#f6efd8'),
    dark: atlas.tint('#2a2a30'),
    chrome: atlas.tint('#c9c9cf'),
    egg: atlas.tint('#fffdf4'),
    eggTan: atlas.tint('#f0c9a0'),
    yolk: atlas.tint('#ffb400'),
    wood: atlas.tint('#a86a34'),
    rope: atlas.tint('#e0202a'),
    lamp: atlas.tint('#fff2a8'),
  };
  return { map: toCrudeTexture(atlas.ctx), at };
}

/**
 * Trio Elétrico Sem Freio: PAREDÃO de caixas pintado nas laterais (os cones
 * em relevo batem por cima), saia de bandeirinha, palco de tábua cheio de
 * fita e confete, faixa com o nome do bloco e cabine turquesa de boca aberta.
 */
export function createTrioAtlas() {
  const atlas = startAtlas(512, 9450);
  const { rnd } = atlas;
  const party = ['#ff2fa0', '#ffe72e', '#19d8f0', '#9cff2a', '#ff8a00'] as const;

  const speakerBox = (c: Ctx, x: number, y: number, w: number, h: number, ring: string): void => {
    fill(c, '#0e0d12', x, y, w, h);
    fill(c, '#25232c', x + 3, y + 3, w - 6, h - 6);
    const radius = Math.min(w, h) * 0.36;
    dot(c, ring, x + w / 2, y + h / 2, radius + 3);
    dot(c, '#0e0d12', x + w / 2, y + h / 2, radius);
    dot(c, '#4a4854', x + w / 2, y + h / 2, radius * 0.45);
    for (const [cx, cy] of [
      [5, 5],
      [w - 5, 5],
      [5, h - 5],
      [w - 5, h - 5],
    ] as const) {
      dot(c, '#8a8894', x + cx, y + cy, 1.6);
    }
  };

  // Lateral do baú: 3 caixonas (o cone em relevo cobre o miolo) e a fileira
  // de cornetinhas em cima.
  const panel = atlas.paint(0, 0, 256, 128, (c, w, h) => {
    fill(c, '#7a1fd0', 0, 0, w, h);
    for (let i = 0; i < 3; i++) speakerBox(c, 4 + i * 84, 34, 80, 90, party[i]!);
    for (let i = 0; i < 6; i++) speakerBox(c, 4 + i * 42, 3, 38, 28, party[(i + 2) % 5]!);
  });

  // Frente/traseira do baú: pilha 2×2.
  const stack = atlas.paint(256, 0, 128, 128, (c, w, h) => {
    fill(c, '#7a1fd0', 0, 0, w, h);
    for (let i = 0; i < 4; i++) speakerBox(c, 3 + (i % 2) * 62, 3 + Math.floor(i / 2) * 62, 60, 60, party[i + 1]!);
  });

  // Palco visto de cima: tábua amarela, cabo, fita crepe em X e confete.
  const deck = atlas.paint(384, 0, 128, 128, (c, w, h) => {
    fill(c, '#ffd21e', 0, 0, w, h);
    for (let x = 0; x < w; x += 16) strokeFlatPath(c, '#c99a0a', 1.5, [x, 0, x + 1, h]);
    strokeFlatPath(c, '#17131c', 3, [w * 0.1, h * 0.9, w * 0.3, h * 0.5, w * 0.7, h * 0.6, w * 0.9, h * 0.15]);
    strokeFlatPath(c, '#f4f0e0', 5, [w * 0.4, h * 0.25, w * 0.6, h * 0.45]);
    strokeFlatPath(c, '#f4f0e0', 5, [w * 0.6, h * 0.25, w * 0.4, h * 0.45]);
    fill(c, '#f4f0e0', w * 0.12, h * 0.14, 20, 26);
    for (let y = 0; y < 4; y++) strokeFlatPath(c, '#17131c', 1, [w * 0.14, h * 0.17 + y * 5, w * 0.25, h * 0.17 + y * 5]);
    for (let i = 0; i < 80; i++) fill(c, party[Math.floor(rnd() * 5)]!, rnd() * w, rnd() * h, 3, 3);
  });

  // Cabine (casca): +X em volta de x = 0, teto de 1/8 a 3/8, −X até 5/8.
  const cab = atlas.paint(0, 128, 256, 64, (c, w, h) => {
    fill(c, '#12c4b4', 0, 0, w, h);
    fill(c, '#2a2a30', w * 0.625, 0, w * 0.25, h);
    fill(c, '#1e2a3a', w * 0.02, h * 0.12, w * 0.09, h * 0.6);
    fill(c, '#7fd6ee', w * 0.03, h * 0.18, w * 0.07, h * 0.48);
    fill(c, '#1e2a3a', w * 0.39, h * 0.12, w * 0.09, h * 0.6);
    fill(c, '#7fd6ee', w * 0.4, h * 0.18, w * 0.07, h * 0.48);
    // Teto com estrela pintada e confete; chama de "sem freio" nas portas.
    for (let i = 0; i < 30; i++) fill(c, party[Math.floor(rnd() * 5)]!, w * (0.13 + rnd() * 0.24), rnd() * h, 3, 3);
    for (const x of [w * 0.9, w * 0.53]) {
      poly(c, '#ff8a00', [x, h, x + 6, h * 0.5, x + 12, h * 0.8, x + 18, h * 0.3, x + 24, h]);
      poly(c, '#ffe72e', [x + 5, h, x + 9, h * 0.7, x + 14, h * 0.9, x + 18, h * 0.6, x + 21, h]);
    }
  });

  // Frente da cabine: para-brisa, bocão de grade cromada, faróis pintados.
  const cabFront = atlas.paint(256, 128, 128, 64, (c, w, h) => {
    fill(c, '#12c4b4', 0, 0, w, h);
    fill(c, '#1e2a3a', w * 0.08, h * 0.06, w * 0.84, h * 0.46);
    fill(c, '#7fd6ee', w * 0.1, h * 0.1, w * 0.8, h * 0.38);
    fill(c, '#b6ecf8', w * 0.1, h * 0.1, w * 0.8, h * 0.08);
    for (let i = 0; i < 10; i++) fill(c, party[i % 5]!, w * (0.12 + i * 0.078), h * 0.1, 4, 4 + rnd() * 5);
    fill(c, '#17131c', w * 0.2, h * 0.6, w * 0.6, h * 0.34);
    for (let i = 0; i < 6; i++) fill(c, '#e8e4f0', w * (0.22 + i * 0.097), h * 0.6, w * 0.075, h * (0.14 + rnd() * 0.12));
    fill(c, '#ff2fa0', w * 0.4, h * 0.8, w * 0.22, h * 0.14);
  });

  // Saia de bandeirinha.
  const skirt = atlas.paint(384, 128, 128, 32, (c, w, h) => {
    fill(c, '#3a0f6a', 0, 0, w, h);
    for (let i = 0; i < 8; i++) poly(c, party[i % 5]!, [i * 16, 0, i * 16 + 16, 0, i * 16 + 8, h * 0.85]);
    fill(c, '#fffdf4', 0, 0, w, 3);
  });

  // Faixa do bloco, pintada à mão.
  const banner = atlas.paint(0, 192, 256, 44, (c, w, h) => {
    fill(c, '#ffe72e', 0, 0, w, h);
    fill(c, '#ff2fa0', 0, 0, w, 5);
    fill(c, '#19d8f0', 0, h - 5, w, 5);
    scrawl(c, rnd, 'TRIO', 18, h / 2, 26, '#e0202a', 0.72);
    scrawl(c, rnd, 'SEM', 104, h / 2, 20, '#113a8a', 0.72);
    scrawl(c, rnd, 'FREIO', 162, h / 2, 26, '#e0202a', 0.72);
    for (const x of [86, 146, 248]) dot(c, '#ff2fa0', x, h / 2, 3);
  });

  // Cone de falante em relevo (visto de frente) e a boca da corneta.
  const cone = atlas.paint(256, 192, 64, 64, (c, w, h) => {
    fill(c, '#19d8f0', 0, 0, w, h);
    dot(c, '#17131c', w / 2, h / 2, w * 0.42);
    c.strokeStyle = '#4a4854';
    c.lineWidth = 2;
    for (const radius of [0.34, 0.26]) {
      c.beginPath();
      c.arc(w / 2, h / 2, w * radius, 0, Math.PI * 2);
      c.stroke();
    }
    dot(c, '#c9c9cf', w / 2, h / 2, w * 0.15);
    dot(c, '#ffffff', w * 0.45, h * 0.45, w * 0.05);
  });
  const hornMouth = atlas.paint(320, 192, 64, 64, (c, w, h) => {
    fill(c, '#ffe72e', 0, 0, w, h);
    dot(c, '#2a1016', w / 2, h / 2, w * 0.4);
    dot(c, '#ff8a00', w / 2, h / 2, w * 0.14);
  });

  const wheel = atlas.paint(384, 192, 64, 64, (c, w) => paintWheel(c, rnd, w, '#ff2fa0', '#d9c38c'));

  // Corpo da corneta: amarelo com anéis laranja.
  const horn = atlas.paint(448, 192, 64, 64, (c, w, h) => {
    fill(c, '#ffe72e', 0, 0, w, h);
    fill(c, '#ff8a00', 0, h * 0.2, w, h * 0.12);
    fill(c, '#ff8a00', 0, h * 0.62, w, h * 0.1);
  });

  const at = {
    horn,
    panel,
    stack,
    deck,
    cab,
    cabFront,
    skirt,
    banner,
    cone,
    hornMouth,
    wheel,
    dark: atlas.tint('#17131c'),
    purple: atlas.tint('#7a1fd0'),
    chrome: atlas.tint('#c9c9cf'),
    pink: atlas.tint('#ff2fa0'),
    yellow: atlas.tint('#ffe72e'),
    cyan: atlas.tint('#19d8f0'),
    lime: atlas.tint('#9cff2a'),
    orange: atlas.tint('#ff8a00'),
    white: atlas.tint('#ffffff'),
    red: atlas.tint('#ff2a2a'),
    teal: atlas.tint('#12c4b4'),
  };
  return { map: toCrudeTexture(atlas.ctx), at };
}
