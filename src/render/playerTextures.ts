import type * as THREE from 'three';
import { makeCanvas, makeRng, toCrudeTexture } from './jankTextures';
import { INK } from './worldTextures';

/**
 * Texturas dos BÍPEDES jogáveis (carteiro e churrasqueiro) — passe de arte de
 * 2026-12-07, mesma receita da "capivara de quebrada": canvas pequeno pintado
 * mal de propósito, cor saturada que não some no asfalto e detalhes que contam
 * história (suor, cocô de pombo, bronzeado de regata, tatuagem, tapa nas
 * costas). Tudo determinístico.
 *
 * MAPEAMENTO: os troncos são lofts EM PÉ (ver `createUprightLoft` no
 * playerView): u dá a volta — 0 = lado +X, 0,25 = COSTAS, 0,5 = lado -X,
 * 0,75 = FRENTE — e v sobe da barra (fundo do canvas) ao ombro (topo). Nada
 * sai espelhado, nem de frente nem de costas. As cabeças são lofts deitados
 * (como a da capivara): 0,25 = cocuruto, 0,75 = queixo, v vai da NUCA (fundo
 * do canvas) ao rosto (topo).
 */

/** Rabiscos curtos de caneta (pelo, palha, costura) espalhados numa área. */
function scribble(
  ctx: CanvasRenderingContext2D,
  rnd: () => number,
  count: number,
  x: number,
  y: number,
  w: number,
  h: number,
  colors: readonly string[],
  length: number,
): void {
  for (let i = 0; i < count; i++) {
    ctx.strokeStyle = colors[Math.floor(rnd() * colors.length)]!;
    const px = x + rnd() * w;
    const py = y + rnd() * h;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + (rnd() - 0.5) * length, py + (0.4 + rnd() * 0.6) * length);
    ctx.stroke();
  }
}

/** Mancha irregular: um punhado de círculos amontoados. */
function blotch(
  ctx: CanvasRenderingContext2D,
  rnd: () => number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count: number,
): void {
  for (let i = 0; i < count; i++) {
    ctx.beginPath();
    ctx.arc(
      cx + (rnd() - 0.5) * rx * 1.4,
      cy + (rnd() - 0.5) * ry * 1.4,
      Math.min(rx, ry) * (0.35 + rnd() * 0.5),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------
// Carteiro
// ---------------------------------------------------------------------------

/**
 * Camisa do carteiro: azul-piscina berrante de gola amarela, encharcada — o
 * suor desce em V pelas costas e pelas axilas, com a borda de sal — e, nas
 * costas, um envelope torto com asinhas (emblema inventado, sem marca). De
 * brinde: cocô de pombo no ombro, a barra de trás rasgada a dentada, botão na
 * casa errada e a caneta que estourou no bolso.
 */
export function createCarteiroShirtTexture(): THREE.CanvasTexture {
  // 2:1 — a volta do tronco tem o dobro da altura dele: assim nada estica.
  const W = 512;
  const H = 256;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(1337);

  ctx.fillStyle = '#2f9df0';
  ctx.fillRect(0, 0, W, H);
  // Desbotado de tanque e sol.
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#2a90e0' : '#48aef8';
    ctx.fillRect(rnd() * W, rnd() * H, 6 + rnd() * 18, 5 + rnd() * 14);
  }

  // SUOR: mancha escura com a borda de sal. Costas (u=0,25) e as duas axilas
  // (u=0 / 1 e u=0,5).
  const sweat = (cx: number, cy: number, rx: number, ry: number): void => {
    ctx.fillStyle = '#c4e6ff';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 4, ry + 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a74c8';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1566b4';
    blotch(ctx, rnd, cx, cy + ry * 0.2, rx * 0.7, ry * 0.7, 7);
  };
  sweat(W * 0.25, H * 0.74, 34, 62);
  sweat(W * 0.25, H * 0.12, 60, 22);
  sweat(0, H * 0.4, 30, 40);
  sweat(W, H * 0.4, 30, 40);
  sweat(W * 0.5, H * 0.4, 30, 40);

  // EMBLEMA nas costas: envelope branco torto com asinhas mal desenhadas.
  ctx.save();
  ctx.translate(W * 0.25, H * 0.42);
  ctx.rotate(-0.14);
  ctx.scale(1.5, 1.5);
  ctx.fillStyle = '#fffbe8';
  ctx.strokeStyle = '#0f3d73';
  ctx.lineWidth = 4;
  ctx.fillRect(-26, -17, 52, 34);
  ctx.strokeRect(-26, -17, 52, 34);
  ctx.strokeStyle = '#e0382c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-25, -16);
  ctx.lineTo(2, 6);
  ctx.lineTo(25, -16);
  ctx.stroke();
  // Asinhas (três riscos de cada lado, um mais comprido que o outro).
  ctx.strokeStyle = '#fffbe8';
  ctx.lineWidth = 4;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-29, -8 + i * 8);
    ctx.lineTo(-46 + i * 4, -16 + i * 9);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(29, -8 + i * 8);
    ctx.lineTo(42 - i * 3, -12 + i * 8);
    ctx.stroke();
  }
  ctx.restore();

  // FRENTE (u=0,75): carcela torta, botões desalinhados (um na casa errada).
  ctx.strokeStyle = '#1668b8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W * 0.747, H * 0.08);
  ctx.lineTo(W * 0.756, H * 0.98);
  ctx.stroke();
  ctx.fillStyle = '#fff6c8';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(W * 0.752 + (rnd() - 0.5) * 9 + (i === 2 ? 12 : 0), H * (0.16 + i * 0.17), 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Bolso com duas canetas; a azul estourou e escorreu.
  const pocketX = W * 0.8;
  ctx.strokeStyle = '#0f3d73';
  ctx.lineWidth = 3;
  ctx.strokeRect(pocketX, H * 0.3, 34, 30);
  ctx.fillStyle = '#e0382c';
  ctx.fillRect(pocketX + 6, H * 0.24, 6, 24);
  ctx.fillStyle = '#0c2a5a';
  ctx.fillRect(pocketX + 20, H * 0.25, 6, 22);
  ctx.beginPath();
  ctx.ellipse(pocketX + 22, H * 0.42, 11, 16, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(pocketX + 20, H * 0.44, 5, 44);
  // Crachá torto com rabisco no lugar do nome.
  ctx.save();
  ctx.translate(W * 0.69, H * 0.34);
  ctx.rotate(0.22);
  ctx.fillStyle = '#fffbe8';
  ctx.fillRect(-15, -10, 30, 20);
  ctx.strokeStyle = '#3b3b41';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-10, -3);
  ctx.lineTo(10, -4);
  ctx.moveTo(-10, 4);
  ctx.lineTo(4, 4);
  ctx.stroke();
  ctx.restore();

  // Gola amarela (topo = ombro) e barra pespontada.
  ctx.fillStyle = INK.amarelo;
  ctx.fillRect(0, 0, W, H * 0.07);
  ctx.fillStyle = '#e0a800';
  for (let x = 0; x < W; x += 9) ctx.fillRect(x, H * 0.06 + rnd() * 3, 6, 3);
  ctx.fillStyle = '#c4e6ff';
  for (let x = 0; x < W; x += 10) ctx.fillRect(x + rnd() * 3, H * 0.955, 6, 2.5);

  // Cocô de pombo no ombro (lado -X, de costas): quem trabalha na rua sabe.
  ctx.fillStyle = '#fbfbf3';
  blotch(ctx, rnd, W * 0.39, H * 0.15, 16, 10, 7);
  ctx.fillRect(W * 0.385, H * 0.16, 6, 30);
  ctx.fillStyle = '#7b8086';
  ctx.beginPath();
  ctx.arc(W * 0.39, H * 0.145, 4, 0, Math.PI * 2);
  ctx.fill();

  // Barra de trás rasgada a dentada (o cachorro já levou um pedaço).
  ctx.fillStyle = '#dcc27c';
  ctx.beginPath();
  ctx.moveTo(W * 0.19, H);
  for (let i = 0; i <= 6; i++) {
    ctx.lineTo(W * (0.19 + i * 0.02), H * (i % 2 === 0 ? 0.985 : 0.88 + rnd() * 0.05));
  }
  ctx.lineTo(W * 0.31, H);
  ctx.closePath();
  ctx.fill();

  return toCrudeTexture(ctx);
}

/**
 * Pele do carteiro (cabeça): moreno de sol com a NUCA em carne viva — é o que
 * o pano do boné não cobriu —, barba por fazer e um band-aid na bochecha.
 */
export function createCarteiroHeadTexture(): THREE.CanvasTexture {
  const S = 128;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(2718);

  ctx.fillStyle = '#cf8a55';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#c57f4b' : '#d9965f';
    ctx.fillRect(rnd() * S, rnd() * S, 5 + rnd() * 10, 4 + rnd() * 8);
  }

  // Nuca queimada (v≈0 = fundo do canvas), descascando.
  ctx.fillStyle = '#e8573a';
  ctx.fillRect(0, S * 0.66, S, S * 0.34);
  ctx.fillStyle = '#dc6a44';
  for (let x = 0; x < S; x += 7) ctx.fillRect(x, S * 0.6 + rnd() * 8, 5, 10);
  ctx.fillStyle = '#ffd9c2';
  for (let i = 0; i < 16; i++) {
    ctx.fillRect(rnd() * S, S * (0.72 + rnd() * 0.24), 3 + rnd() * 5, 2 + rnd() * 2);
  }

  // Cabelo curto aparecendo embaixo do boné: costeletas e contorno da nuca.
  ctx.lineWidth = 2;
  scribble(ctx, rnd, 60, 0, S * 0.3, S * 0.14, S * 0.34, ['#2a1c14', '#3d2a1c'], 7);
  scribble(ctx, rnd, 60, S * 0.36, S * 0.3, S * 0.28, S * 0.34, ['#2a1c14', '#3d2a1c'], 7);
  scribble(ctx, rnd, 30, S * 0.88, S * 0.3, S * 0.12, S * 0.34, ['#2a1c14', '#3d2a1c'], 7);

  // Barba por fazer no queixo (u≈0,75), perto do rosto (topo do canvas).
  ctx.fillStyle = 'rgba(52, 38, 30, 0.75)';
  for (let i = 0; i < 90; i++) {
    ctx.fillRect(S * (0.56 + rnd() * 0.38), rnd() * S * 0.5, 1.6, 1.6);
  }

  // Band-aid na bochecha direita (u≈0,95).
  ctx.save();
  ctx.translate(S * 0.95, S * 0.2);
  ctx.rotate(0.5);
  ctx.fillStyle = '#f6dab4';
  ctx.fillRect(-10, -4, 20, 8);
  ctx.fillStyle = '#fff6e6';
  ctx.fillRect(-3.5, -4, 7, 8);
  ctx.restore();

  return toCrudeTexture(ctx);
}

/**
 * Boné do carteiro (meia esfera: v=1, topo do canvas, é o botão; v=0 é a
 * carneira): amarelo-ovo com gomos riscados, suor subindo e uma faixa azul
 * na base.
 */
export function createCarteiroCapTexture(): THREE.CanvasTexture {
  const W = 64;
  const H = 32;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(909);

  ctx.fillStyle = INK.amarelo;
  ctx.fillRect(0, 0, W, H);
  // Gomos: costuras tortas descendo do botão.
  ctx.strokeStyle = '#d99a00';
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= W; x += W / 6) {
    ctx.beginPath();
    ctx.moveTo(x + (rnd() - 0.5) * 2, 0);
    ctx.lineTo(x + (rnd() - 0.5) * 4, H);
    ctx.stroke();
  }
  // Suor subindo da carneira.
  ctx.fillStyle = '#e0ac00';
  for (let x = 0; x < W; x += 5) ctx.fillRect(x, H * (0.62 + rnd() * 0.12), 5, H * 0.3);
  // Faixa azul da base.
  ctx.fillStyle = '#1668b8';
  ctx.fillRect(0, H * 0.86, W, H * 0.14);

  return toCrudeTexture(ctx);
}

/** Pano de nuca do boné: algodão cru com barra listrada e amarelão de suor. */
export function createNeckClothTexture(): THREE.CanvasTexture {
  const S = 32;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(3131);

  ctx.fillStyle = '#fff6dc';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#f0d98a';
  for (let x = 0; x < S; x += 4) ctx.fillRect(x, 0, 4, 5 + rnd() * 8);
  ctx.fillStyle = '#e0382c';
  ctx.fillRect(0, S - 9, S, 3);
  ctx.fillStyle = '#1668b8';
  ctx.fillRect(0, S - 4, S, 2.5);

  return toCrudeTexture(ctx);
}

/**
 * Bolsa do carteiro: lona laranja-gema remendada — fita prateada em X, remendo
 * xadrez costurado com linha grossa, um carimbo redondo borrado e lama na
 * base. Loft em pé: u=0,5 é o lado de FORA (-X), u=0,25 o de trás.
 */
export function createMailBagTexture(): THREE.CanvasTexture {
  // 2:1 — a volta da bolsa é bem maior que a altura: assim nada estica.
  const W = 256;
  const H = 128;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(4477);

  ctx.fillStyle = '#ff9a1c';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 50; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#f08c12' : '#ffad38';
    ctx.fillRect(rnd() * W, rnd() * H, 5 + rnd() * 12, 4 + rnd() * 9);
  }
  // Trama da lona.
  ctx.lineWidth = 1;
  scribble(ctx, rnd, 120, 0, 0, W, H, ['#d97a08', '#ffbd55'], 6);

  // Boca reforçada (topo) e pesponto.
  ctx.fillStyle = '#a8500a';
  ctx.fillRect(0, 0, W, H * 0.09);
  ctx.fillStyle = '#ffe9a8';
  for (let x = 0; x < W; x += 8) ctx.fillRect(x + rnd() * 2, H * 0.1, 5, 2.5);

  // Fita prateada em X (de fora e de trás).
  for (const cx of [W * 0.5, W * 0.2]) {
    ctx.save();
    ctx.translate(cx, H * 0.5);
    for (const angle of [0.75, -0.65]) {
      ctx.save();
      ctx.rotate(angle);
      ctx.fillStyle = '#d5dade';
      ctx.fillRect(-26, -6, 52, 12);
      ctx.fillStyle = '#f7fafc';
      ctx.fillRect(-26, -6, 52, 4);
      ctx.restore();
    }
    ctx.restore();
  }

  // Remendo xadrez costurado.
  ctx.save();
  ctx.translate(W * 0.35, H * 0.6);
  ctx.rotate(0.15);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#e0382c' : '#fffbe8';
      ctx.fillRect(-16 + col * 8, -16 + row * 8, 8, 8);
    }
  }
  ctx.strokeStyle = '#2a1c14';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(-18, -18, 36, 36);
  ctx.setLineDash([]);
  ctx.restore();

  // Carimbo redondo borrado na frente (u≈0,75).
  ctx.strokeStyle = 'rgba(150, 30, 40, 0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(W * 0.78, H * 0.5, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(W * 0.78 - 12, H * 0.47);
  ctx.lineTo(W * 0.78 + 12, H * 0.49);
  ctx.moveTo(W * 0.78 - 10, H * 0.54);
  ctx.lineTo(W * 0.78 + 9, H * 0.55);
  ctx.stroke();

  // Lama na base.
  ctx.fillStyle = '#5a3a1e';
  for (let i = 0; i < 40; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * W, H * (0.84 + rnd() * 0.16), 2 + rnd() * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  return toCrudeTexture(ctx);
}

/**
 * Meião (cilindro: v=1, topo do canvas, é o joelho): branco encardido com
 * duas listras no cano e a barra marrom de poeira.
 */
export function createSockTexture(stripeA: string, stripeB: string): THREE.CanvasTexture {
  const W = 32;
  const H = 64;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(606);

  ctx.fillStyle = '#fbf7ea';
  ctx.fillRect(0, 0, W, H);
  // Canelado.
  ctx.fillStyle = '#e2dcc8';
  for (let x = 0; x < W; x += 4) ctx.fillRect(x, 0, 1.5, H);
  ctx.fillStyle = stripeA;
  ctx.fillRect(0, 5, W, 7);
  ctx.fillStyle = stripeB;
  ctx.fillRect(0, 15, W, 5);
  // Poeira subindo do tornozelo.
  ctx.fillStyle = 'rgba(120, 84, 46, 0.6)';
  for (let x = 0; x < W; x += 3) ctx.fillRect(x, H - 6 - rnd() * 12, 3, 20);

  return toCrudeTexture(ctx);
}

/**
 * Vira-lata caramelo (loft deitado: u=0,25 lombo, u=0,75 barriga; v vai do
 * rabo ao pescoço): amarelo-caramelo com barriga creme, sela mais escura no
 * lombo, uma pelada de sarna e rabiscos de pelo.
 */
export function createCarameloTexture(): THREE.CanvasTexture {
  const S = 64;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(1958);

  ctx.fillStyle = '#f2a93a';
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = '#fbe2ae';
  ctx.fillRect(S * 0.6, 0, S * 0.3, S);
  ctx.fillStyle = '#cf7f1c';
  ctx.fillRect(S * 0.17, S * 0.15, S * 0.16, S * 0.7);
  ctx.lineWidth = 1.5;
  scribble(ctx, rnd, 60, 0, 0, S, S, ['#d98a22', '#ffc45c', '#b86c14'], 6);
  // Pelada de sarna no flanco.
  ctx.fillStyle = '#e8a0a0';
  ctx.beginPath();
  ctx.arc(S * 0.42, S * 0.4, 4.5, 0, Math.PI * 2);
  ctx.fill();

  return toCrudeTexture(ctx);
}

// ---------------------------------------------------------------------------
// Churrasqueiro
// ---------------------------------------------------------------------------

const TIOZAO_BURN = '#e9643c';
const TIOZAO_PALE = '#fbdcb4';

/**
 * Tronco do churrasqueiro: SEM CAMISA, com o bronzeado de regata — ombros e
 * braços cor de camarão, o resto branco-leite no formato exato da regata que
 * ele tirou. Nas costas: tatuagem de coração "MÃE", a marca vermelha de um
 * tapa, pelos e picadas. Na frente, o peitilho do avental; os cordões dão a
 * volta na cintura até o laço das costas (o laço em si é malha).
 */
export function createTiozaoTorsoTexture(): THREE.CanvasTexture {
  // 2:1, e a volta do barril ainda dá QUATRO vezes a altura: os desenhos
  // entram espremidos pela metade na horizontal (`SQUASH`) para sair certos.
  const W = 512;
  const H = 256;
  const SQUASH = 0.5;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(4242);

  ctx.fillStyle = TIOZAO_BURN;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#f0714a' : '#dd5630';
    ctx.fillRect(rnd() * W, rnd() * H * 0.3, 6 + rnd() * 14, 5 + rnd() * 9);
  }

  // MARCA DA REGATA: corpo branco do peito para baixo + as alças.
  const SHOULDER = H * 0.26;
  ctx.fillStyle = TIOZAO_PALE;
  ctx.fillRect(0, SHOULDER, W, H - SHOULDER);
  for (const center of [0.25, 0.75]) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(W * (center + side * 0.05), 0);
      ctx.lineTo(W * (center + side * 0.1), 0);
      ctx.lineTo(W * (center + side * 0.15), SHOULDER + 2);
      ctx.lineTo(W * (center + side * 0.045), SHOULDER + 2);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Cavas (u=0 / 1 e u=0,5) e decotes (costas e frente): pele queimada, com
  // a borda ardendo mais — é onde a regata acabava.
  ctx.fillStyle = TIOZAO_BURN;
  ctx.strokeStyle = '#c8402a';
  ctx.lineWidth = 3;
  for (const cx of [0, W * 0.5, W]) {
    ctx.beginPath();
    ctx.ellipse(cx, SHOULDER, W * 0.1, H * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.ellipse(W * 0.25, SHOULDER - 2, W * 0.05, H * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(W * 0.75, SHOULDER, W * 0.055, H * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sombra das banhas no branco.
  for (let i = 0; i < 34; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#f3cda0' : '#ffe6c4';
    ctx.fillRect(rnd() * W, SHOULDER + 14 + rnd() * (H * 0.6), 8 + rnd() * 16, 4 + rnd() * 7);
  }
  // Pneu das costas: duas dobras.
  ctx.strokeStyle = '#d9a274';
  ctx.lineWidth = 4;
  for (const y of [0.68, 0.8]) {
    ctx.beginPath();
    ctx.moveTo(W * 0.04, H * y);
    ctx.quadraticCurveTo(W * 0.25, H * (y + 0.06), W * 0.46, H * (y - 0.01));
    ctx.stroke();
  }

  // Pelos nas costas e nos ombros.
  ctx.lineWidth = 1.5;
  scribble(ctx, rnd, 90, W * 0.2, H * 0.3, W * 0.1, H * 0.22, ['#5a3c28', '#3d2a1c'], 7);
  scribble(ctx, rnd, 50, 0, H * 0.03, W * 0.5, H * 0.16, ['#5a3c28'], 6);

  // TAPA: mão vermelha estalada no pneu (lado +X, de costas).
  ctx.save();
  ctx.translate(W * 0.13, H * 0.62);
  ctx.rotate(-0.35);
  ctx.scale(SQUASH * 1.7, 1.7);
  ctx.fillStyle = 'rgba(232, 52, 40, 0.9)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 13, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 4; i++) ctx.fillRect(-13 + i * 7, -27 + Math.abs(i - 1.5) * 4, 5.5, 22);
  ctx.save();
  ctx.rotate(-1);
  ctx.fillRect(-4, -25, 6, 18);
  ctx.restore();
  ctx.restore();

  // TATUAGEM no ombro (lado -X, de costas): coração com a faixa "MÃE".
  ctx.save();
  ctx.translate(W * 0.355, H * 0.5);
  ctx.rotate(0.12);
  ctx.scale(SQUASH * 1.9, 1.9);
  ctx.fillStyle = '#16306e';
  ctx.beginPath();
  ctx.arc(-9, -6, 13, 0, Math.PI * 2);
  ctx.arc(9, -6, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-21, -1);
  ctx.lineTo(21, -1);
  ctx.lineTo(0, 25);
  ctx.fill();
  ctx.fillStyle = '#e0283a';
  ctx.beginPath();
  ctx.arc(-9, -6, 9.5, 0, Math.PI * 2);
  ctx.arc(9, -6, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-17, -1);
  ctx.lineTo(17, -1);
  ctx.lineTo(0, 20);
  ctx.fill();
  ctx.rotate(-0.22);
  ctx.fillStyle = '#fffbe8';
  ctx.strokeStyle = '#16306e';
  ctx.lineWidth = 2.5;
  ctx.fillRect(-25, -5, 50, 15);
  ctx.strokeRect(-25, -5, 50, 15);
  ctx.fillStyle = '#16306e';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MÃE', 0, 3);
  ctx.restore();

  // Picadas de mosquito.
  ctx.fillStyle = '#e2503c';
  for (let i = 0; i < 8; i++) {
    ctx.beginPath();
    ctx.ellipse(W * (0.04 + rnd() * 0.42), H * (0.32 + rnd() * 0.5), 2, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // AVENTAL na frente (u=0,75): peitilho + alças do pescoço.
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.moveTo(W * 0.69, H * 0.2);
  ctx.lineTo(W * 0.81, H * 0.21);
  ctx.lineTo(W * 0.92, H * 0.5);
  ctx.lineTo(W * 0.92, H);
  ctx.lineTo(W * 0.58, H);
  ctx.lineTo(W * 0.58, H * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fff3d6';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(W * 0.695, H * 0.21);
  ctx.lineTo(W * 0.71, 0);
  ctx.moveTo(W * 0.805, H * 0.21);
  ctx.lineTo(W * 0.79, 0);
  ctx.stroke();
  // Cordões da cintura dando a volta até as costas (tortos).
  ctx.beginPath();
  ctx.moveTo(W * 0.92, H * 0.56);
  ctx.lineTo(W, H * 0.58);
  ctx.moveTo(0, H * 0.58);
  ctx.lineTo(W * 0.25, H * 0.55);
  ctx.lineTo(W * 0.5, H * 0.59);
  ctx.lineTo(W * 0.58, H * 0.56);
  ctx.stroke();
  // Gordura e molho no peitilho.
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(160, 104, 30, 0.6)' : 'rgba(196, 44, 30, 0.6)';
    ctx.beginPath();
    ctx.arc(W * (0.6 + rnd() * 0.3), H * (0.26 + rnd() * 0.7), 3 + rnd() * 7, 0, Math.PI * 2);
    ctx.fill();
  }

  return toCrudeTexture(ctx);
}

/**
 * Barriga do avental (esfera: a FRENTE fica em u=0,25): pano claro engordurado
 * com a marca de batom e o letreiro pintado à mão "BEIJE O CHEFE" — e as duas
 * mãos de carvão de quem limpou os dedos na roupa.
 */
export function createApronBellyTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 128;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(6969);

  ctx.fillStyle = '#fff3d6';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(160, 104, 30, 0.5)' : 'rgba(196, 44, 30, 0.5)';
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H, 3 + rnd() * 7, 0, Math.PI * 2);
    ctx.fill();
  }

  const cx = W * 0.25;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#d3202e';
  ctx.save();
  ctx.translate(cx, H * 0.27);
  ctx.rotate(-0.06);
  ctx.font = 'bold 19px sans-serif';
  ctx.fillText('BEIJE O', 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(cx + 2, H * 0.72);
  ctx.rotate(0.07);
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('CHEFE', 0, 0);
  ctx.restore();

  // Marca de batom: dois arcos gordos e a fenda no meio.
  ctx.save();
  ctx.translate(cx, H * 0.49);
  ctx.rotate(0.2);
  ctx.fillStyle = '#e8215a';
  ctx.beginPath();
  ctx.ellipse(-6, -3, 8, 5.5, -0.3, 0, Math.PI * 2);
  ctx.ellipse(6, -3, 8, 5.5, 0.3, 0, Math.PI * 2);
  ctx.ellipse(0, 4, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff3d6';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.quadraticCurveTo(0, 4, 13, 0);
  ctx.stroke();
  ctx.restore();

  // Dedos de carvão limpos na barriga.
  ctx.fillStyle = 'rgba(40, 34, 30, 0.6)';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(cx + side * (44 + i * 5), H * 0.56 + i * 3);
      ctx.rotate(side * 0.5);
      ctx.fillRect(-2, -12, 4, 24);
      ctx.restore();
    }
  }

  return toCrudeTexture(ctx);
}

/**
 * Pele do churrasqueiro (cabeça): cor de camarão, cabelo grisalho só em
 * ferradura (laterais e atrás — o cocuruto fica embaixo do chapéu), barba por
 * fazer branca e o cangote queimado embaixo do cabelo.
 */
export function createTiozaoHeadTexture(): THREE.CanvasTexture {
  const S = 128;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(5150);

  ctx.fillStyle = TIOZAO_BURN;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#f0714a' : '#dd5630';
    ctx.fillRect(rnd() * S, rnd() * S, 5 + rnd() * 10, 4 + rnd() * 8);
  }

  // Ferradura grisalha: do meio da cabeça para trás, em toda a volta menos o
  // queixo (u≈0,75). A tampa de trás do loft lê o canto de baixo do canvas:
  // cabelo em cima, cangote queimado embaixo.
  ctx.fillStyle = '#c3c7cc';
  ctx.fillRect(0, S * 0.46, S * 0.62, S * 0.47);
  ctx.fillRect(S * 0.88, S * 0.46, S * 0.12, S * 0.47);
  ctx.lineWidth = 1.5;
  scribble(ctx, rnd, 150, 0, S * 0.42, S * 0.62, S * 0.48, ['#eef0f2', '#7d8186', '#9da1a6'], 7);
  scribble(ctx, rnd, 40, S * 0.87, S * 0.42, S * 0.13, S * 0.48, ['#eef0f2', '#7d8186'], 7);

  // Barba por fazer branca no queixo (u≈0,75), perto do rosto.
  ctx.fillStyle = 'rgba(245, 240, 230, 0.8)';
  for (let i = 0; i < 90; i++) {
    ctx.fillRect(S * (0.56 + rnd() * 0.36), rnd() * S * 0.42, 1.6, 1.6);
  }

  return toCrudeTexture(ctx);
}

/**
 * Bermuda de tactel florida: turquesa berrante com hibiscos tortos rosa e
 * amarelos — o uniforme oficial de quem cuida da churrasqueira.
 */
export function createFloralShortsTexture(): THREE.CanvasTexture {
  const S = 64;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(1998);

  ctx.fillStyle = '#10c4b2';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 7; i++) {
    const cx = (i % 3) * 22 + 8 + rnd() * 6;
    const cy = Math.floor(i / 3) * 22 + 10 + rnd() * 6;
    ctx.fillStyle = i % 2 === 0 ? '#ff4f9a' : '#ffe03a';
    for (let petal = 0; petal < 5; petal++) {
      const angle = (petal / 5) * Math.PI * 2 + rnd();
      ctx.beginPath();
      ctx.arc(cx + Math.cos(angle) * 5, cy + Math.sin(angle) * 5, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = i % 2 === 0 ? '#ffe03a' : INK.laranja;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Folhas: riscos verde-escuros.
  ctx.lineWidth = 2;
  scribble(ctx, rnd, 14, 0, 0, S, S, ['#0a7d6e'], 9);
  // Cós com o cordão branco (topo).
  ctx.fillStyle = '#0a9a8c';
  ctx.fillRect(0, 0, S, 6);

  return toCrudeTexture(ctx);
}

/** Palha do chapéu: amarelo-palha com a trama riscada e uns fios queimados. */
export function createStrawTexture(): THREE.CanvasTexture {
  const S = 64;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(3003);

  ctx.fillStyle = '#ffd95e';
  ctx.fillRect(0, 0, S, S);
  ctx.lineWidth = 1.5;
  for (let y = 3; y < S; y += 6) {
    ctx.strokeStyle = y % 12 === 3 ? '#d9a02a' : '#ffeb9a';
    ctx.beginPath();
    ctx.moveTo(0, y + (rnd() - 0.5) * 2);
    ctx.lineTo(S, y + (rnd() - 0.5) * 3);
    ctx.stroke();
  }
  ctx.strokeStyle = '#c98a1c';
  for (let x = 2; x < S; x += 7) {
    ctx.beginPath();
    ctx.moveTo(x + (rnd() - 0.5) * 3, 0);
    ctx.lineTo(x + (rnd() - 0.5) * 3, S);
    ctx.stroke();
  }
  // Chamuscado de brasa.
  ctx.fillStyle = 'rgba(70, 40, 16, 0.7)';
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * S, rnd() * S, 1.5 + rnd() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return toCrudeTexture(ctx);
}

/** Pano de prato xadrez vermelho e branco, com a gordura de três churrascos. */
export function createDishTowelTexture(): THREE.CanvasTexture {
  const W = 24;
  const H = 24;
  const ctx = makeCanvas(W, H);
  const rnd = makeRng(7070);

  ctx.fillStyle = '#fffbe8';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e8242c';
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      if ((row + col) % 2 === 0) ctx.fillRect(col * 8, row * 8, 8, 8);
    }
  }
  ctx.fillStyle = 'rgba(120, 80, 24, 0.5)';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(rnd() * W, rnd() * H, 1.5 + rnd() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return toCrudeTexture(ctx);
}

/**
 * Picanha no espeto: carne tostada com as marcas da grelha; a capa de gordura
 * é malha à parte (amarela, com emissivo).
 */
export function createMeatTexture(): THREE.CanvasTexture {
  const S = 32;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(1212);

  ctx.fillStyle = '#c64a22';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#d2562a' : '#96321a';
    ctx.fillRect(rnd() * S, rnd() * S, 4 + rnd() * 7, 3 + rnd() * 6);
  }
  // Duas marcas de grelha, tortas.
  ctx.strokeStyle = '#5a2412';
  ctx.lineWidth = 2;
  for (const y of [10, 22]) {
    ctx.beginPath();
    ctx.moveTo(0, y + (rnd() - 0.5) * 4);
    ctx.lineTo(S, y + (rnd() - 0.5) * 6);
    ctx.stroke();
  }

  return toCrudeTexture(ctx);
}
