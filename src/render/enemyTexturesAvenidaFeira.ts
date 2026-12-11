import type * as THREE from 'three';
import { makeCanvas, makeRng, toCrudeTexture } from './jankTextures';
import { INK } from './worldTextures';

/**
 * ATLAS dos inimigos comuns da Avenida e da Feira (passe de arte 2026-12-07,
 * a receita da capivara traduzida para a horda). Cada tipo tem UMA textura de
 * 128×128 e, com ela, UM material para o corpo inteiro: o detalhe mora na
 * tinta, não em material novo (1 draw call por material por tipo).
 *
 * Planta do atlas (pixels do canvas, y para baixo):
 * - y 0..80    CORPO: a casca do loft. u dá a volta, v corre pelo comprimento.
 *              Loft deitado (rato, aves, galinha): topo do canvas = frente,
 *              x≈32 = lombo (o que a câmera de cima vê), x≈96 = barriga.
 *              Loft em pé (cone, britadeira, sacola, abacaxi): topo do canvas
 *              = topo do bicho, x≈96 = FRENTE (cara), x≈32 = costas.
 * - y 80..112  4 DECALQUES de 32×32 (asa, adesivo, placa…), para peças soltas.
 * - y 112..128 8 AMOSTRAS de 16×16 de cor chapada (a peça inteira aponta para
 *              o miolo da amostra — é o "material chapado" sem draw call).
 */
const SIZE = 128;
const BODY_H = 80;
const DECAL = 32;
const SWATCH = 16;

/** Retângulo de UV: (u0, v0, u1, v1), v para cima. */
export type UvRect = readonly [number, number, number, number];

export const ATLAS_BODY: UvRect = [0, 1 - (BODY_H - 0.5) / SIZE, 1, 1];

/** Decalque `index` (0..3); `span` junta vizinhos (placa larga = 2). */
export function atlasDecal(index: number, span = 1): UvRect {
  return [
    (index * DECAL + 1) / SIZE,
    1 - (BODY_H + DECAL - 1) / SIZE,
    ((index + span) * DECAL - 1) / SIZE,
    1 - (BODY_H + 1) / SIZE,
  ];
}

/** Miolo da amostra de cor `index` (0..7). */
export function atlasSwatch(index: number): readonly [number, number] {
  return [(index * SWATCH + SWATCH / 2) / SIZE, SWATCH / 2 / SIZE];
}

// ---------------------------------------------------------------------------
// Pincéis
// ---------------------------------------------------------------------------

type Ctx = CanvasRenderingContext2D;
type Rnd = () => number;

function startFixedAtlas(seed: number, base: string, swatches: readonly string[]): [Ctx, Rnd] {
  const ctx = makeCanvas(SIZE, SIZE);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SIZE, SIZE);
  swatches.forEach((color, index) => {
    ctx.fillStyle = color;
    ctx.fillRect(index * SWATCH, SIZE - SWATCH, SWATCH, SWATCH);
  });
  return [ctx, makeRng(seed)];
}

/** Pinta dentro da faixa do corpo (recorte: nada vaza para os decalques). */
function inBody(ctx: Ctx, draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, SIZE, BODY_H);
  ctx.clip();
  draw();
  ctx.restore();
}

/** Pinta dentro de um decalque, com a origem no canto dele. */
function inDecal(ctx: Ctx, index: number, span: number, base: string, draw: (w: number, h: number) => void): void {
  ctx.save();
  ctx.translate(index * DECAL, BODY_H);
  ctx.beginPath();
  ctx.rect(0, 0, DECAL * span, DECAL);
  ctx.clip();
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, DECAL * span, DECAL);
  draw(DECAL * span, DECAL);
  ctx.restore();
}

/** Manchas retangulares tortas (tinta desigual). */
function blotches(
  ctx: Ctx,
  rnd: Rnd,
  count: number,
  colors: readonly string[],
  area: readonly [number, number, number, number],
  size: number,
): void {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)]!;
    ctx.fillRect(area[0] + rnd() * area[2], area[1] + rnd() * area[3], size * (0.5 + rnd()), size * (0.4 + rnd() * 0.8));
  }
}

/** Riscos curtos de caneta (pelo/pena), correndo no sentido do comprimento. */
function scribbles(
  ctx: Ctx,
  rnd: Rnd,
  count: number,
  colors: readonly string[],
  area: readonly [number, number, number, number],
  length: number,
  curl = 0,
): void {
  ctx.lineWidth = 1.5;
  for (let i = 0; i < count; i++) {
    ctx.strokeStyle = colors[Math.floor(rnd() * colors.length)]!;
    const x = area[0] + rnd() * area[2];
    const y = area[1] + rnd() * area[3];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + curl, y + length * 0.5, x + (rnd() - 0.5) * 5, y + length * (0.6 + rnd() * 0.6));
    ctx.stroke();
  }
}

function blob(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string, tilt = 0): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2);
  ctx.fill();
}

function line(ctx: Ctx, points: ReadonlyArray<readonly [number, number]>, color: string, width: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

/** Faixa que dá a volta no corpo, com a borda tremida (pintada a mão). */
function wobblyBand(ctx: Ctx, rnd: Rnd, y: number, height: number, color: string, wobble = 3): void {
  ctx.fillStyle = color;
  for (let x = 0; x < SIZE; x += 4) ctx.fillRect(x, y + (rnd() - 0.5) * wobble, 4, height);
}

/** Zebrado de obra (amarelo com listras pretas inclinadas, fora do esquadro). */
function zebra(ctx: Ctx, rnd: Rnd, x0: number, y0: number, width: number, height: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, width, height);
  ctx.clip();
  ctx.fillStyle = '#ffd21a';
  ctx.fillRect(x0, y0, width, height);
  ctx.fillStyle = '#17151a';
  for (let x = x0 - height; x < x0 + width + height; x += 11) {
    const lean = height * (0.6 + rnd() * 0.3);
    ctx.beginPath();
    ctx.moveTo(x, y0 + height);
    ctx.lineTo(x + lean, y0);
    ctx.lineTo(x + lean + 5, y0);
    ctx.lineTo(x + 5, y0 + height);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Coração torto de adesivo/tatuagem. */
function heart(ctx: Ctx, x: number, y: number, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.9);
  ctx.bezierCurveTo(x - size * 1.4, y - size * 0.1, x - size * 0.5, y - size * 1.1, x, y - size * 0.3);
  ctx.bezierCurveTo(x + size * 0.6, y - size * 1.2, x + size * 1.3, y, x, y + size * 0.9);
  ctx.fill();
}

/** Band-aid bege em cruz (história: o bicho já apanhou antes). */
function bandAid(ctx: Ctx, x: number, y: number, tilt: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.fillStyle = '#f2c79a';
  ctx.fillRect(-7, -2.5, 14, 5);
  ctx.fillRect(-2.5, -7, 5, 14);
  ctx.fillStyle = '#d99a6a';
  ctx.fillRect(-2, -2, 4, 4);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Avenida em Obras
// ---------------------------------------------------------------------------

/**
 * Cone Revoltado. Corpo EM PÉ: laranja berrante com duas faixas brancas
 * tremidas, boca de dentes rangendo na frente, MARCA DE PNEU atravessando as
 * costas (já foi atropelado e voltou pior), chiclete, rabisco de spray e
 * fuligem na ponta. Decalque 0 = fita zebrada (faixa de testa e pontas).
 * Amostras: 0 borracha, 1 amarelo, 2 preto, 3 branco, 4 laranja queimado.
 */
export function createConeRevoltadoTexture(): THREE.CanvasTexture {
  const [ctx, rnd] = startFixedAtlas(7701, '#ff5a14', ['#2b2622', '#ffd21a', '#151515', '#f4f0e6', '#c93a08']);
  inBody(ctx, () => {
    blotches(ctx, rnd, 26, ['#ff6a22', '#f04c0c', '#ff7a30'], [0, 0, SIZE, BODY_H], 9);
    wobblyBand(ctx, rnd, 9, 8, '#fff6e0');
    wobblyBand(ctx, rnd, 56, 12, '#fff6e0', 4);
    // Encardido nas faixas (refletivo velho).
    blotches(ctx, rnd, 10, ['rgba(120, 100, 80, 0.35)'], [0, 56, SIZE, 12], 6);

    // Marca de pneu nas costas: faixa escura em diagonal com os gomos.
    ctx.save();
    ctx.translate(34, 40);
    ctx.rotate(0.38);
    ctx.fillStyle = 'rgba(30, 26, 28, 0.78)';
    ctx.fillRect(-9, -52, 18, 104);
    ctx.fillStyle = '#ff5a14';
    for (let y = -50; y < 52; y += 8) {
      ctx.fillRect(-7, y, 5, 3);
      ctx.fillRect(2, y + 4, 5, 3);
    }
    ctx.restore();

    // Boca: ranger de dentes, torta, logo abaixo dos olhos.
    ctx.fillStyle = '#1a1214';
    ctx.beginPath();
    ctx.moveTo(79, 43);
    ctx.lineTo(113, 40);
    ctx.lineTo(111, 52);
    ctx.lineTo(82, 54);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff6e0';
    for (let i = 0; i < 5; i++) ctx.fillRect(82 + i * 6, 44.5 - i * 0.5, 4.5, 3.5);
    for (let i = 0; i < 4; i++) ctx.fillRect(85 + i * 6, 49.5 - i * 0.5, 4.5, 3);
    // Um dente a menos em cima, um cariado embaixo e baba no canto.
    ctx.fillStyle = '#1a1214';
    ctx.fillRect(93.5, 43, 5.5, 4.5);
    ctx.fillStyle = '#b89a3c';
    ctx.fillRect(91, 49, 4.5, 3);
    ctx.fillStyle = 'rgba(214, 226, 214, 0.8)';
    ctx.fillRect(109, 52, 2, 7);

    // Chiclete grudado e um rabisco de spray azul do lado.
    blob(ctx, 62, 38, 4, 3, '#ff7fc0', 0.4);
    blob(ctx, 60.5, 37, 1.3, 1, '#ffc0e0');
    line(
      ctx,
      [
        [116, 22],
        [124, 34],
        [118, 30],
        [126, 24],
      ],
      '#2a6cff',
      2,
    );
    line(
      ctx,
      [
        [2, 24],
        [8, 34],
      ],
      '#2a6cff',
      2,
    );

    // Fuligem na ponta e poeira de obra na base.
    ctx.fillStyle = 'rgba(40, 30, 28, 0.55)';
    ctx.fillRect(0, 0, SIZE, 4);
    blotches(ctx, rnd, 22, ['rgba(60, 48, 40, 0.5)', 'rgba(150, 130, 110, 0.45)'], [0, 70, SIZE, 10], 7);
  });
  inDecal(ctx, 0, 1, '#ffd21a', (w, h) => zebra(ctx, rnd, 0, 0, w, h));
  return toCrudeTexture(ctx);
}

/**
 * Rato de Entulho. Corpo DEITADO: lilás-poeira (o cinza antigo sumia no
 * asfalto) com listra escura no lombo, barriga rosada, focinho e traseiro
 * pelados cor-de-rosa, band-aid, cicatriz costurada e mancha de graxa.
 * Decalques: 0 = TAMPINHA de garrafa vista de cima (o capacete), 1 = orelha
 * por dentro (rosa, com veias e um naco faltando).
 * Amostras: 0 rosa, 1 rosa escuro, 2 vermelho da tampinha, 3 dente amarelo,
 * 4 escuro, 5 lilás, 6 esparadrapo, 7 lata.
 */
export function createRatoTexture(): THREE.CanvasTexture {
  const [ctx, rnd] = startFixedAtlas(1913, '#b9a3ea', [
    '#ff6fa5',
    '#c2386e',
    '#e3202b',
    '#ffe26a',
    '#2a1f2e',
    '#b9a3ea',
    '#f4f0e6',
    '#aab2bd',
  ]);
  inBody(ctx, () => {
    // Barriga rosada (x≈96) e listra do lombo (x≈32).
    ctx.fillStyle = '#ecd0e8';
    ctx.fillRect(72, 0, 48, BODY_H);
    blotches(ctx, rnd, 14, ['#a58fdc', '#c9b6f2'], [0, 0, SIZE, BODY_H], 8);
    ctx.fillStyle = '#7d5fc4';
    for (let y = 6; y < BODY_H; y += 4) ctx.fillRect(25 + (rnd() - 0.5) * 5, y, 13 + rnd() * 4, 4);
    scribbles(ctx, rnd, 90, ['#7d5fc4', '#d9ccf7', '#9a82d6'], [0, 4, SIZE, BODY_H - 8], 6);

    // Focinho pelado (frente = topo) e traseiro pelado (base).
    ctx.fillStyle = '#ff8fb5';
    for (let x = 0; x < SIZE; x += 4) ctx.fillRect(x, 0, 4, 7 + rnd() * 3);
    for (let x = 0; x < SIZE; x += 4) ctx.fillRect(x, 73 - rnd() * 3, 4, 10);

    // Histórias: band-aid, cicatriz costurada e graxa.
    bandAid(ctx, 50, 46, 0.5);
    line(
      ctx,
      [
        [8, 30],
        [18, 42],
      ],
      '#5a2a4a',
      1.5,
    );
    for (let i = 0; i < 4; i++) {
      line(
        ctx,
        [
          [8 + i * 3, 33 + i * 3.4],
          [12 + i * 3, 30 + i * 3.4],
        ],
        '#5a2a4a',
        1.2,
      );
    }
    blob(ctx, 22, 60, 6, 4, 'rgba(42, 31, 46, 0.6)', 0.5);
    blob(ctx, 44, 22, 3, 2, 'rgba(42, 31, 46, 0.5)');
  });
  // Tampinha: borda serrilhada de lata, miolo vermelho, anel branco, gota amarela.
  inDecal(ctx, 0, 1, '#e3202b', () => {
    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      blob(ctx, 16 + Math.cos(angle) * 14, 16 + Math.sin(angle) * 14, 3, 3, '#c9d0d8');
    }
    blob(ctx, 16, 16, 12.5, 12.5, '#e3202b');
    ctx.strokeStyle = '#fff6e0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(16.5, 15.5, 8, 0.3, Math.PI * 2 - 0.2);
    ctx.stroke();
    blob(ctx, 16, 16, 3.2, 3.8, '#ffd21a', 0.3);
    // Amassado de quem já levou sapatada.
    line(
      ctx,
      [
        [6, 9],
        [12, 6],
      ],
      '#8a1016',
      1.5,
    );
  });
  inDecal(ctx, 1, 1, '#ff6fa5', () => {
    blob(ctx, 16, 16, 12, 12, '#ff9cc2');
    line(
      ctx,
      [
        [16, 28],
        [15, 14],
        [9, 8],
      ],
      '#c2386e',
      1.5,
    );
    line(
      ctx,
      [
        [15, 16],
        [22, 9],
      ],
      '#c2386e',
      1.2,
    );
    // Naco faltando (mordida de gato) e sujeira.
    blob(ctx, 27, 7, 5, 5, '#2a1f2e');
    blob(ctx, 8, 22, 2, 2, 'rgba(42, 31, 46, 0.5)');
  });
  return toCrudeTexture(ctx);
}

/**
 * Britadeira Desgovernada. Carcaça EM PÉ: amarelo de obra com zebrado na
 * saia, tampa de motor escura com frestas, boca de grade com dentes de ferro
 * na frente, remendo de fita prateada, óleo escorrendo e parafusos tortos.
 * Decalque 0 = ADESIVO DE CORAÇÃO descascando (vai no cocuruto, para a câmera
 * de cima), decalque 1 = zebrado (manoplas).
 * Amostras: 0 aço, 1 borracha, 2 laranja da extensão, 3 branco do benjamim,
 * 4 vermelho, 5 faísca, 6 cobre, 7 aço escuro.
 */
export function createBritadeiraTexture(): THREE.CanvasTexture {
  const [ctx, rnd] = startFixedAtlas(515, '#ffc21a', [
    '#9aa3ad',
    '#1c1a20',
    INK.laranja,
    '#f4f0e6',
    '#e3202b',
    '#fff27a',
    '#e08a2f',
    '#5a6068',
  ]);
  inBody(ctx, () => {
    blotches(ctx, rnd, 24, ['#f2b20e', '#ffd03a', '#ffca2a'], [0, 0, SIZE, BODY_H], 10);
    // Tampa do motor (topo) com frestas de ventilação.
    ctx.fillStyle = '#4a5058';
    for (let x = 0; x < SIZE; x += 4) ctx.fillRect(x, 0, 4, 11 + rnd() * 2);
    ctx.fillStyle = '#1c1a20';
    for (let x = 3; x < SIZE; x += 7) ctx.fillRect(x, 3 + rnd() * 2, 3, 6);

    // Saia zebrada (a identidade antiga do bicho), fora do esquadro.
    zebra(ctx, rnd, 0, 56, SIZE, 13);
    ctx.fillStyle = '#4a5058';
    ctx.fillRect(0, 72, SIZE, 8);

    // Boca: grade preta com dentes de ferro, na frente (x≈96).
    ctx.fillStyle = '#17151a';
    ctx.beginPath();
    ctx.moveTo(78, 36);
    ctx.lineTo(114, 34);
    ctx.lineTo(112, 51);
    ctx.lineTo(80, 52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#d5dbe2';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(81 + i * 6.4, 36.5);
      ctx.lineTo(87 + i * 6.4, 36);
      ctx.lineTo(84 + i * 6.4, 43);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(84 + i * 6, 51.5);
      ctx.lineTo(90 + i * 6, 51);
      ctx.lineTo(87 + i * 6, 45);
      ctx.closePath();
      ctx.fill();
    }

    // Remendo de fita prateada em X (gambiarra) no lado.
    ctx.save();
    ctx.translate(58, 34);
    ctx.rotate(0.5);
    ctx.fillStyle = '#c9d0d8';
    ctx.fillRect(-10, -3, 20, 6);
    ctx.rotate(1.3);
    ctx.fillStyle = '#aab2bd';
    ctx.fillRect(-9, -3, 18, 6);
    ctx.restore();

    // Óleo escorrendo nas costas, arranhões e parafusos.
    ctx.fillStyle = 'rgba(30, 22, 18, 0.75)';
    ctx.fillRect(22, 12, 5, 30);
    ctx.fillRect(30, 12, 3, 18);
    blob(ctx, 24.5, 43, 4, 5, 'rgba(30, 22, 18, 0.75)');
    for (let i = 0; i < 7; i++) {
      const x = rnd() * SIZE;
      const y = 14 + rnd() * 40;
      line(
        ctx,
        [
          [x, y],
          [x + (rnd() - 0.5) * 16, y + (rnd() - 0.5) * 10],
        ],
        '#a8780a',
        1,
      );
    }
    for (const [x, y] of [
      [6, 18],
      [122, 50],
      [68, 16],
      [44, 50],
    ] as const) {
      blob(ctx, x, y, 2.4, 2.4, '#5a6068');
      blob(ctx, x - 0.6, y - 0.6, 1, 1, '#c9d0d8');
    }
  });
  // Adesivo de coração, branco e redondo, com a ponta descascando.
  inDecal(ctx, 0, 1, '#4a5058', () => {
    blob(ctx, 16, 16, 14.5, 14, '#fff6e0', 0.2);
    heart(ctx, 16, 15, 10, '#ff3f9a');
    blob(ctx, 12, 11, 2.2, 1.4, '#ffb0d6', -0.6);
    ctx.fillStyle = '#c9c0a8';
    ctx.beginPath();
    ctx.moveTo(25, 26);
    ctx.lineTo(30, 22);
    ctx.lineTo(29, 30);
    ctx.closePath();
    ctx.fill();
  });
  inDecal(ctx, 1, 1, '#ffd21a', (w, h) => zebra(ctx, rnd, 0, 0, w, h));
  return toCrudeTexture(ctx);
}

/**
 * Pombo de Obra. Corpo DEITADO: azul-pombo vivo (o cinza sumia), papo
 * furta-cor berrante (verde e magenta) na frente, penas rabiscadas, sobre
 * branco antes do rabo e — história — uma "obra" branca escorrida nas costas.
 * Decalques: 0 = asa (duas barras escuras de pombo), 1 = PÃO francês (casca
 * dourada com os talhos), 2 = rabo (leque com barra escura na ponta).
 * Amostras: 0 laranja (olho/bico/pé), 1 rosa da anilha, 2 casca de pão,
 * 3 chumbo, 4 branco, 5 azul da cabeça, 6 cotoco, 7 cera do bico.
 */
export function createPomboTexture(): THREE.CanvasTexture {
  const [ctx, rnd] = startFixedAtlas(737, '#62b4f0', [
    '#ff8a1f',
    '#ff3fa0',
    '#f2a82a',
    '#2a2f55',
    '#f4f0e6',
    '#3f7fd6',
    '#d9566a',
    '#fff6e0',
  ]);
  inBody(ctx, () => {
    ctx.fillStyle = '#a9d8fa';
    ctx.fillRect(70, 0, 52, BODY_H);
    blotches(ctx, rnd, 16, ['#4f9fe4', '#7cc4f6'], [0, 0, SIZE, BODY_H], 9);
    scribbles(ctx, rnd, 70, ['#2f6fc4', '#bfe2fb', '#3f7fd6'], [0, 16, SIZE, 56], 6, 4);

    // Papo furta-cor (frente = topo): blobs verde e magenta sem capricho.
    ctx.fillStyle = '#3f7fd6';
    ctx.fillRect(0, 0, SIZE, 15);
    for (let i = 0; i < 26; i++) {
      blob(ctx, rnd() * SIZE, 2 + rnd() * 12, 2 + rnd() * 3.5, 1.5 + rnd() * 2, rnd() > 0.5 ? '#2ff09a' : '#f04fe0', rnd());
    }

    // Sobre branco e ponta escura (traseiro = base).
    ctx.fillStyle = '#f4f0e6';
    for (let x = 0; x < 64; x += 4) ctx.fillRect(x, 60 + rnd() * 3, 4, 12);
    ctx.fillStyle = '#2a2f55';
    ctx.fillRect(0, 74, SIZE, 6);

    // A "obra" de outro pombo, escorrida no lombo.
    blob(ctx, 38, 40, 5, 4, '#f4f0e6', 0.3);
    ctx.fillStyle = '#f4f0e6';
    ctx.fillRect(40, 41, 3, 10);
    blob(ctx, 37, 39, 1.6, 1.2, '#8a9a5a');
  });
  inDecal(ctx, 0, 1, '#8cc8f6', (w, h) => {
    // Raiz da asa à esquerda (u = 0), ponta à direita.
    scribbles(ctx, rnd, 14, ['#4f9fe4', '#bfe2fb'], [0, 0, w, h], 7);
    ctx.fillStyle = '#2a2f55';
    ctx.save();
    ctx.rotate(0.12);
    ctx.fillRect(9, -4, 5, h + 8);
    ctx.fillRect(18, -6, 5, h + 8);
    ctx.restore();
    ctx.fillStyle = '#3a4a86';
    ctx.fillRect(26, 0, 6, h);
    for (let y = 2; y < h; y += 6) {
      line(
        ctx,
        [
          [24, y],
          [32, y + 2],
        ],
        '#2a2f55',
        1,
      );
    }
  });
  inDecal(ctx, 1, 1, '#f2a82a', (w, h) => {
    blotches(ctx, rnd, 8, ['#e0921a', '#ffc04a'], [0, 0, w, h], 7);
    for (let i = 0; i < 3; i++) {
      line(
        ctx,
        [
          [4, 6 + i * 9],
          [28, 9 + i * 9],
        ],
        '#fff0c0',
        3.5,
      );
    }
  });
  inDecal(ctx, 2, 1, '#62b4f0', (w, h) => {
    for (let x = 3; x < w; x += 6) {
      line(
        ctx,
        [
          [x, 0],
          [x + 1, h],
        ],
        '#3f7fd6',
        1.2,
      );
    }
    // v = 0 (base do decalque) é a ponta do rabo.
    ctx.fillStyle = '#2a2f55';
    ctx.fillRect(0, h - 11, w, 7);
    ctx.fillStyle = '#f4f0e6';
    ctx.fillRect(0, h - 4, w, 4);
  });
  return toCrudeTexture(ctx);
}

// ---------------------------------------------------------------------------
// Feira de Domingo
// ---------------------------------------------------------------------------

/**
 * Galinha de Quintal (pescoço-pelado de briga). Corpo DEITADO: branco-creme
 * com malhas ferrugem de galinha caipira no lombo, penas rabiscadas, terra na
 * barriga e um olho-roxo de tinta no peito de tanto apanhar.
 * Decalques: 0 = PESCOÇO PELADO (rosa arrepiado com band-aid), 1 = asa (creme
 * com ponta ferrugem), 2 = pena do rabo (preto-esverdeado com brilho).
 * Amostras: 0 vermelho da crista, 1 amarelo (bico/perna), 2 rosa do pescoço,
 * 3 escuro, 4 creme, 5 marfim do esporão.
 */
export function createGalinhaTexture(): THREE.CanvasTexture {
  const [ctx, rnd] = startFixedAtlas(1717, '#fff3d6', ['#f0202a', '#ffc21f', '#ff6f8a', '#2a1a1a', '#fff3d6', '#fff0c8']);
  inBody(ctx, () => {
    blotches(ctx, rnd, 12, ['#f6e4bc', '#fffaf0'], [0, 0, SIZE, BODY_H], 9);
    // Malhas ferrugem no lombo (x≈32) — é o que se vê de cima.
    for (const [x, y, rx, ry] of [
      [30, 30, 15, 11],
      [44, 54, 11, 9],
      [14, 56, 9, 12],
      [56, 26, 7, 6],
      [6, 26, 6, 8],
    ] as const) {
      blob(ctx, x, y, rx, ry, '#f0701e', rnd());
      blob(ctx, x + 2, y + 1, rx * 0.55, ry * 0.5, '#c94a10', rnd());
    }
    // Penas: escamas rabiscadas.
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = rnd() > 0.5 ? '#d9b87a' : '#e8cf9a';
      const x = rnd() * SIZE;
      const y = 4 + rnd() * 70;
      ctx.beginPath();
      ctx.arc(x, y, 3 + rnd() * 2, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
    // Terra do ciscado na barriga (x≈96) e no traseiro.
    blotches(ctx, rnd, 14, ['rgba(122, 84, 48, 0.5)'], [76, 20, 40, 60], 6);
    // Gola de penas arrepiadas onde o pescoço pelado começa (frente = topo).
    ctx.fillStyle = '#f0701e';
    for (let x = 0; x < SIZE; x += 5) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 5, 0);
      ctx.lineTo(x + 2.5, 7 + rnd() * 5);
      ctx.closePath();
      ctx.fill();
    }
  });
  inDecal(ctx, 0, 1, '#ff6f8a', (w, h) => {
    blotches(ctx, rnd, 8, ['#ff8fa5', '#f0506e'], [0, 0, w, h], 7);
    for (let i = 0; i < 22; i++) blob(ctx, rnd() * w, rnd() * h, 1, 1, '#c2304e');
    bandAid(ctx, 10, 14, 0.7);
    // Rugas do pescoço.
    for (let y = 5; y < h; y += 9) {
      line(
        ctx,
        [
          [0, y],
          [w, y + 2],
        ],
        '#e0405e',
        1,
      );
    }
  });
  inDecal(ctx, 1, 1, '#fff3d6', (w, h) => {
    for (let y = 3; y < h; y += 6) {
      line(
        ctx,
        [
          [2, y],
          [w - 2, y + 1.5],
        ],
        '#d9b87a',
        1.2,
      );
    }
    ctx.fillStyle = '#f0701e';
    ctx.fillRect(0, h - 10, w, 10);
    ctx.fillStyle = '#c94a10';
    for (let x = 2; x < w; x += 6) ctx.fillRect(x, h - 8, 2, 8);
  });
  inDecal(ctx, 2, 1, '#14332e', (w, h) => {
    line(
      ctx,
      [
        [w / 2, 0],
        [w / 2 + 1, h],
      ],
      '#0a1a18',
      2,
    );
    for (let y = 2; y < h; y += 5) {
      line(
        ctx,
        [
          [w / 2, y],
          [3, y + 5],
        ],
        '#1fd1a5',
        1.2,
      );
      line(
        ctx,
        [
          [w / 2, y],
          [w - 3, y + 5],
        ],
        '#1f9fd1',
        1.2,
      );
    }
    // v = 1 (topo do decalque) é a ponta da pena: branca.
    ctx.fillStyle = '#fff3d6';
    ctx.fillRect(0, 0, w, 5);
  });
  return toCrudeTexture(ctx);
}

/**
 * Carrinho de Feira Desembestado. A sacola EM PÉ é o XADREZ DE FEIRA (ráfia
 * branca com listras azul e vermelha), com zíper-boca arreganhado na frente,
 * remendo de outro pano, boca da sacola escura no topo e barro na barra.
 * Decalques: 0 = alface (folha crespa), 1 = sacolinha de plástico (listras e
 * um sorriso carimbado), 2 = banana (casca com pintas).
 * Amostras: 0 amarelo do ferro, 1 pneu, 2 verde-alface, 3 verde-escuro,
 * 4 banana, 5 tomate, 6 branco, 7 cebolinha.
 */
export function createCarrinhoTexture(): THREE.CanvasTexture {
  const [ctx, rnd] = startFixedAtlas(3131, '#fff6e0', [
    '#ffd21a',
    '#1c1a20',
    '#7fe84a',
    '#2fa838',
    '#ffe14a',
    '#ff3b2f',
    '#f4f0e6',
    '#1fae4a',
  ]);
  inBody(ctx, () => {
    // Xadrez de ráfia: faixas largas azul e vermelha, cruzadas, tortas.
    for (let x = 0; x < SIZE; x += 32) {
      ctx.fillStyle = 'rgba(31, 95, 224, 0.92)';
      ctx.fillRect(x + 3 + (rnd() - 0.5) * 2, 0, 9, BODY_H);
      ctx.fillStyle = 'rgba(240, 32, 42, 0.92)';
      ctx.fillRect(x + 19 + (rnd() - 0.5) * 2, 0, 6, BODY_H);
    }
    for (let y = 8; y < BODY_H; y += 26) {
      ctx.fillStyle = 'rgba(31, 95, 224, 0.75)';
      for (let x = 0; x < SIZE; x += 8) ctx.fillRect(x, y + (rnd() - 0.5) * 2, 8, 8);
      ctx.fillStyle = 'rgba(240, 32, 42, 0.75)';
      for (let x = 0; x < SIZE; x += 8) ctx.fillRect(x, y + 14 + (rnd() - 0.5) * 2, 8, 5);
    }
    // Trama da ráfia.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let y = 0; y < BODY_H; y += 3) ctx.fillRect(0, y, SIZE, 1);

    // Boca da sacola (topo) e barro na barra (base).
    ctx.fillStyle = '#2a2233';
    ctx.fillRect(0, 0, SIZE, 5);
    blotches(ctx, rnd, 20, ['rgba(122, 84, 48, 0.6)'], [0, 68, SIZE, 12], 8);

    // Zíper-boca arreganhado na frente (x≈96): fundo escuro, dentes de metal.
    ctx.fillStyle = '#1a1214';
    ctx.beginPath();
    ctx.moveTo(74, 44);
    ctx.quadraticCurveTo(96, 34, 118, 42);
    ctx.quadraticCurveTo(98, 62, 74, 44);
    ctx.fill();
    ctx.fillStyle = '#ffd21a';
    for (let i = 0; i < 8; i++) {
      ctx.fillRect(77 + i * 5, 42.5 - Math.sin((i / 7) * Math.PI) * 4.5, 3, 3.5);
    }
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(82 + i * 5, 47 + Math.sin((i / 5) * Math.PI) * 4.5, 3, 3);
    }
    blob(ctx, 97, 47, 5, 2.5, '#ff4f7a', 0.1);

    // Remendo de pano florido nas costas, costurado a ponto grosso.
    ctx.fillStyle = '#ffd21a';
    ctx.fillRect(22, 36, 20, 18);
    blob(ctx, 28, 42, 3, 3, '#ff3fa0');
    blob(ctx, 37, 49, 3, 3, '#ff3fa0');
    ctx.strokeStyle = '#1a1214';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 2]);
    ctx.strokeRect(22, 36, 20, 18);
    ctx.setLineDash([]);
  });
  inDecal(ctx, 0, 1, '#7fe84a', (w, h) => {
    blotches(ctx, rnd, 10, ['#5fd03a', '#a8f56a'], [0, 0, w, h], 8);
    for (let i = 0; i < 9; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      line(
        ctx,
        [
          [x, y],
          [x + (rnd() - 0.5) * 12, y + (rnd() - 0.5) * 12],
          [x + (rnd() - 0.5) * 14, y + (rnd() - 0.5) * 14],
        ],
        rnd() > 0.5 ? '#2fa838' : '#eaffc0',
        1.4,
      );
    }
  });
  inDecal(ctx, 1, 1, '#fff6e0', (w, h) => {
    ctx.fillStyle = '#2fd14a';
    for (let y = 3; y < h; y += 7) ctx.fillRect(0, y, w, 2);
    blob(ctx, 16, 17, 8, 8, '#ffd21a');
    blob(ctx, 13, 15, 1.2, 1.6, '#1a1214');
    blob(ctx, 19, 15, 1.2, 1.6, '#1a1214');
    ctx.strokeStyle = '#1a1214';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(16, 17, 4.5, 0.3, Math.PI - 0.3);
    ctx.stroke();
  });
  inDecal(ctx, 2, 1, '#ffe14a', (w, h) => {
    blotches(ctx, rnd, 6, ['#ffd21a', '#fff08a'], [0, 0, w, h], 7);
    for (let i = 0; i < 12; i++) blob(ctx, rnd() * w, rnd() * h, 1.4, 1.1, '#6b4a1e');
    ctx.fillStyle = '#6b4a1e';
    ctx.fillRect(0, 0, w, 3);
    ctx.fillStyle = '#7fb83a';
    ctx.fillRect(0, h - 4, w, 4);
  });
  return toCrudeTexture(ctx);
}

/**
 * Abacaxi Casca-Grossa. Corpo EM PÉ: dourado-alaranjado com a grade de
 * losangos torta e um "olho" por célula, pé verde de fruta colhida cedo,
 * sorriso de valentão com DENTE DE OURO na frente, cicatriz e etiqueta de
 * fruta azul colada no lado.
 * Decalques: 0–1 (largo) = PLACA DE FEIRA de cartolina neon ("3 POR 10" a
 * pincel atômico), 2 = folha da coroa, 3 = lente do óculos escuro.
 * Amostras: 0 verde-folha, 1 verde-claro, 2 preto do óculos, 3 reflexo,
 * 4 marrom do pé, 5 madeira, 6 rosa neon, 7 ouro.
 */
export function createAbacaxiTexture(): THREE.CanvasTexture {
  const [ctx, rnd] = startFixedAtlas(4545, '#ffb81f', [
    '#2fbf4a',
    '#a8f04a',
    '#121218',
    '#5cc8ff',
    '#8a521e',
    '#d9b074',
    '#ff3fa8',
    '#ffd21a',
  ]);
  inBody(ctx, () => {
    blotches(ctx, rnd, 20, ['#ffa50f', '#ffc83a', '#ff9a14'], [0, 0, SIZE, BODY_H], 10);
    // Pé verde (base) e ombro tostado (topo).
    ctx.fillStyle = 'rgba(120, 190, 40, 0.75)';
    for (let x = 0; x < SIZE; x += 4) ctx.fillRect(x, 66 + (rnd() - 0.5) * 5, 4, 16);
    ctx.fillStyle = 'rgba(190, 96, 14, 0.6)';
    for (let x = 0; x < SIZE; x += 4) ctx.fillRect(x, 0, 4, 8 + rnd() * 4);

    // Grade de losangos: diagonais nos dois sentidos, cada uma fora do prumo.
    for (let d = -96; d < 224; d += 16) {
      const wob = (rnd() - 0.5) * 4;
      line(
        ctx,
        [
          [d + wob, 0],
          [d + 80 + wob, BODY_H],
        ],
        '#a8560a',
        2,
      );
      line(
        ctx,
        [
          [d + 80 + wob, 0],
          [d + wob, BODY_H],
        ],
        '#a8560a',
        2,
      );
    }
    // "Olhos" da casca: espinho claro com sombra, mal centrado.
    for (let y = 8; y < BODY_H; y += 16) {
      for (let x = 8; x < SIZE; x += 16) {
        const ox = x + (rnd() - 0.5) * 5;
        const oy = y + (rnd() - 0.5) * 5;
        blob(ctx, ox, oy, 2.2, 1.8, '#7a3c06');
        blob(ctx, ox - 0.6, oy - 0.8, 1, 0.9, '#fff08a');
      }
    }

    // Sorriso de valentão na frente (x≈96), com um dente de ouro e uma falha.
    ctx.fillStyle = '#2a1206';
    ctx.beginPath();
    ctx.moveTo(76, 47);
    ctx.quadraticCurveTo(97, 70, 118, 45);
    ctx.quadraticCurveTo(97, 50, 76, 47);
    ctx.fill();
    ctx.fillStyle = '#fff6e0';
    ctx.fillRect(82, 50.5, 5.5, 5.5);
    ctx.fillRect(89, 52.5, 5.5, 5.5);
    ctx.fillRect(104, 51.5, 5.5, 5.5);
    ctx.fillStyle = '#ffd21a';
    ctx.fillRect(96, 52.5, 6.5, 7);
    ctx.fillStyle = '#fff6c0';
    ctx.fillRect(97, 53.5, 2, 2);

    // Cicatriz costurada no lado e etiqueta azul de fruta nas costas.
    line(
      ctx,
      [
        [56, 22],
        [66, 36],
      ],
      '#5a2206',
      2,
    );
    for (let i = 0; i < 4; i++) {
      line(
        ctx,
        [
          [55 + i * 3, 26 + i * 3.5],
          [61 + i * 3, 23 + i * 3.5],
        ],
        '#5a2206',
        1.3,
      );
    }
    blob(ctx, 30, 40, 8, 5.5, '#2a6cff', -0.3);
    blob(ctx, 30, 40, 5, 2.5, '#fff6e0', -0.3);
  });
  // Placa: cartolina neon, letra de pincel atômico, preço riscado e refeito.
  inDecal(ctx, 0, 2, '#ff3fa8', (w, h) => {
    blotches(ctx, rnd, 6, ['#ff5fb8', '#f02a98'], [0, 0, w, h], 12);
    ctx.fillStyle = '#17151a';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(w / 2, h / 2 + 1);
    ctx.rotate(-0.06);
    ctx.font = '900 21px "Arial Black", Arial, sans-serif';
    ctx.fillText('3', -22, 0);
    ctx.fillText('10', 17, 1);
    ctx.font = '900 9px "Arial Black", Arial, sans-serif';
    ctx.fillText('POR', -5, 3);
    ctx.restore();
    ctx.strokeStyle = '#fff27a';
    ctx.lineWidth = 2;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
  });
  inDecal(ctx, 2, 1, '#2fbf4a', (w, h) => {
    // v = 0 (base do decalque) é o pé da folha; a ponta clareia.
    ctx.fillStyle = '#1f8a3a';
    ctx.fillRect(0, h - 12, w, 12);
    ctx.fillStyle = '#a8f04a';
    ctx.fillRect(0, 0, w, 9);
    for (let x = 2; x < w; x += 5) {
      line(
        ctx,
        [
          [x, 0],
          [x + 1, h],
        ],
        '#178a34',
        1,
      );
    }
  });
  inDecal(ctx, 3, 1, '#121218', (w, h) => {
    ctx.fillStyle = '#2a2a3a';
    ctx.fillRect(2, 2, w - 4, h - 4);
    line(
      ctx,
      [
        [6, 24],
        [18, 6],
      ],
      '#5cc8ff',
      4,
    );
    line(
      ctx,
      [
        [16, 26],
        [24, 14],
      ],
      '#b0e6ff',
      2,
    );
  });
  return toCrudeTexture(ctx);
}

/**
 * Maritaca Tagarela. Corpo DEITADO: verde-limão berrante com penas
 * rabiscadas, cara amarela (frente = topo), ombro vermelho nos dois lados,
 * barriga amarelada e sobre azul.
 * Decalques: 0 = asa (verde com ombro vermelho e ponta azul), 1 = rabo
 * comprido (verde virando azul), 2 = MAMÃO (polpa laranja, sementes pretas).
 * Amostras: 0 laranja do bico, 1 amarelo, 2 vermelho-alaranjado, 3 língua,
 * 4 escuro, 5 casca do mamão, 6 semente, 7 branco do anel do olho.
 */
export function createMaritacaAtlasTexture(): THREE.CanvasTexture {
  const [ctx, rnd] = startFixedAtlas(9393, '#35d94a', [
    '#ff8a1f',
    '#ffe14a',
    '#ff4a2a',
    '#ff4f7a',
    '#16301c',
    '#8fd03a',
    '#17151a',
    '#fff6e0',
  ]);
  inBody(ctx, () => {
    ctx.fillStyle = '#c8f04a';
    ctx.fillRect(72, 0, 48, BODY_H);
    blotches(ctx, rnd, 16, ['#22c23c', '#5cf06a'], [0, 0, SIZE, BODY_H], 9);
    scribbles(ctx, rnd, 80, ['#149a30', '#9cf57a', '#1fae3c'], [0, 14, SIZE, 60], 6, 4);
    // Cara amarela (frente) e sobre azul (traseiro).
    ctx.fillStyle = '#ffe14a';
    for (let x = 0; x < SIZE; x += 4) ctx.fillRect(x, 0, 4, 12 + rnd() * 5);
    ctx.fillStyle = '#1f6cff';
    for (let x = 0; x < SIZE; x += 4) ctx.fillRect(x, 70 - rnd() * 4, 4, 14);
    // Ombros vermelhos (lados: x≈0 e x≈64).
    blob(ctx, 2, 30, 9, 8, '#ff4a2a');
    blob(ctx, 126, 30, 9, 8, '#ff4a2a');
    blob(ctx, 64, 30, 10, 8, '#ff4a2a');
    // Pena faltando no lombo (briga de fio de poste).
    blob(ctx, 34, 46, 5, 3.5, '#ffb0a0', 0.4);
    line(
      ctx,
      [
        [30, 45],
        [38, 47],
      ],
      '#c2386e',
      1,
    );
  });
  inDecal(ctx, 0, 1, '#35d94a', (w, h) => {
    scribbles(ctx, rnd, 12, ['#149a30', '#9cf57a'], [0, 0, w, h], 7);
    blob(ctx, 3, h / 2, 7, 12, '#ff4a2a');
    ctx.fillStyle = '#1f6cff';
    ctx.fillRect(21, 0, 11, h);
    for (let y = 2; y < h; y += 6) {
      line(
        ctx,
        [
          [20, y],
          [32, y + 2],
        ],
        '#0f3fb0',
        1,
      );
    }
    ctx.fillStyle = '#ffe14a';
    ctx.fillRect(18, 0, 3, h);
  });
  inDecal(ctx, 1, 1, '#35d94a', (w, h) => {
    // v = 0 (base do decalque) é a ponta do rabo: azul.
    ctx.fillStyle = '#1f6cff';
    ctx.fillRect(0, h - 15, w, 15);
    ctx.fillStyle = '#ffe14a';
    ctx.fillRect(0, h - 17, w, 2.5);
    for (let x = 3; x < w; x += 6) {
      line(
        ctx,
        [
          [x, 0],
          [x + 1, h],
        ],
        '#149a30',
        1.2,
      );
    }
  });
  // Meio mamão enrolado num loft: a metade esquerda do decalque é o corte
  // (polpa + sementes, virado para cima), a direita é a casca.
  inDecal(ctx, 2, 1, '#ff8f2a', (_w, h) => {
    blotches(ctx, rnd, 5, ['#ffa040', INK.laranja], [0, 0, 16, h], 6);
    ctx.fillStyle = '#c94a10';
    ctx.fillRect(3, 0, 10, h);
    for (let i = 0; i < 22; i++) {
      const x = 4 + rnd() * 8;
      const y = rnd() * h;
      blob(ctx, x, y, 1.7, 1.7, '#17151a');
      blob(ctx, x - 0.5, y - 0.5, 0.6, 0.6, '#aab2bd');
    }
    ctx.fillStyle = '#8fd03a';
    ctx.fillRect(17, 0, 15, h);
    blotches(ctx, rnd, 5, ['#c8e04a', '#6fb82a'], [17, 0, 15, h], 6);
  });
  return toCrudeTexture(ctx);
}
