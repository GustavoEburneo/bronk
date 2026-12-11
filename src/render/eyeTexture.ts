import type * as THREE from 'three';
import { makeCanvas, makeRng, toCrudeTexture } from './canvasTexture';

/**
 * O olho da casa (direção "Brasil de rua, encardido", 2026-12-09): em vez da
 * bolinha branca de desenho animado, um olho de quem virou a noite — veias,
 * pálpebra pesada em cima, olheira roxa embaixo. É UMA textura para todos os
 * olhos (inimigos e jogadores): vai no `map` do material branco que já existia,
 * então não há material nem draw call a mais.
 *
 * Mapeamento da `SphereGeometry`: u dá a volta (u = 0,25 é a FRENTE, +Z) e
 * v = 1 (topo do canvas) é o polo de cima. A pálpebra e a olheira são faixas
 * de latitude; quem entorta o olho é a geometria (`droopEyeGeometry`).
 */

const SIZE = 64;
/** Coluna do canvas que cai na frente do olho (u = 0,25). */
const FRONT_X = SIZE * 0.25;
/** Até onde desce a pálpebra e de onde sobe a olheira (px a partir do topo). */
const LID_Y = 12;
const BAG_Y = 54;
/** Ponto do canvas sem veia nem pálpebra (a nuca do olho): UV de peça lisa. */
const PLAIN_U = 0.75;
const PLAIN_V = 0.5;

export function createTiredEyeTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(SIZE, SIZE);
  const rnd = makeRng(4004);
  ctx.fillStyle = '#fff6e6';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Vermelhidão subindo da olheira e descendo da pálpebra, na frente.
  for (const [y, height] of [[LID_Y, 4], [BAG_Y - 4, 4]] as const) {
    ctx.fillStyle = 'rgba(214, 96, 74, 0.28)';
    ctx.fillRect(0, y, SIZE * 0.55, height);
  }

  // Veias: saem de perto da pupila e se perdem para os lados, tortas. Cada uma
  // é pintada três vezes (deslocada de um canvas) para emendar na costura do u.
  ctx.strokeStyle = '#b02a1e';
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const angle = rnd() * Math.PI * 2;
    const reach = 9 + rnd() * 8;
    const bend = (rnd() - 0.5) * 7;
    ctx.lineWidth = 0.6 + rnd() * 0.5;
    for (const shift of [-SIZE, 0, SIZE]) {
      const startX = FRONT_X + shift + Math.cos(angle) * 9;
      const startY = SIZE / 2 + Math.sin(angle) * 9;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(
        startX + Math.cos(angle) * reach * 0.5 + bend,
        startY + Math.sin(angle) * reach * 0.5 - bend,
        startX + Math.cos(angle) * reach,
        startY + Math.sin(angle) * reach,
      );
      ctx.stroke();
    }
  }
  // A nuca do olho fica lisa: é o ponto de quem usa o material sem ser olho.
  ctx.fillStyle = '#fff6e6';
  ctx.fillRect(SIZE * PLAIN_U - 5, SIZE * PLAIN_V - 5, 10, 10);

  // Pálpebra pesada: pele arroxeada de sono, dobras e a borda inflamada.
  ctx.fillStyle = '#84666a';
  ctx.fillRect(0, 0, SIZE, LID_Y);
  ctx.fillStyle = '#65494f';
  ctx.fillRect(0, LID_Y - 6, SIZE, 1.5);
  ctx.fillStyle = '#9a2a22';
  ctx.fillRect(0, LID_Y, SIZE, 1.5);
  ctx.fillStyle = '#241619';
  ctx.fillRect(0, LID_Y - 2.5, SIZE, 2.5);

  // Olheira: bolsa roxa com ruga, borda vermelha de olho ardendo.
  ctx.fillStyle = '#6a4a66';
  ctx.fillRect(0, BAG_Y, SIZE, SIZE - BAG_Y);
  ctx.fillStyle = '#4a3048';
  ctx.fillRect(0, BAG_Y + 4, SIZE, 1.5);
  ctx.fillStyle = '#9a2a22';
  ctx.fillRect(0, BAG_Y - 1.5, SIZE, 1.5);

  return toCrudeTexture(ctx);
}

/**
 * Entorta um olho ainda na origem: `droop` (rad) derruba a pálpebra sobre a
 * frente e `slant` (rad) inclina a linha dela — é o que faz um olho mais caído
 * que o outro. Chamar ANTES de transladar a esfera para o lugar.
 */
export function droopEyeGeometry<T extends THREE.BufferGeometry>(geometry: T, droop: number, slant: number): T {
  geometry.rotateX(droop);
  geometry.rotateZ(slant);
  return geometry;
}

/**
 * Peça que usa o material do branco do olho sem ser olho (dente, sola, tufo
 * de pelo): cola todo o UV no ponto liso da textura, para sair sem veia.
 */
export function paintEyeWhitePlain<T extends THREE.BufferGeometry>(geometry: T): T {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, PLAIN_U, PLAIN_V);
  return geometry;
}
