import * as THREE from 'three';
import type { GameData } from '../data/tables';
import type { World } from '../sim/world';
import { createLoft } from './loft';
import type { GroundHeightFn } from './terrain';
import { createCandyTexture } from './worldTextures';

export interface OrbInstances {
  /** Meshes a adicionar na raiz da cena (gema + halo no chão). */
  readonly meshes: readonly THREE.InstancedMesh[];
  update(world: World, alpha: number): void;
}

/** Altura média de flutuação da gema sobre o chão e amplitude do balanço. */
const FLOAT_HEIGHT = 0.42;
const BOB_AMPLITUDE = 0.1;

/**
 * Faixas de valor do orbe → cor (linear, > 1 "acende" sob o tone mapping).
 * O jogador aprende de relance: verde é troco, azul é bom, dourado é tanque.
 */
const TIER_MAX_XP = [2, 5];
const TIER_COLORS: ReadonlyArray<readonly [number, number, number]> = [
  [0.06, 1.05, 0.3],
  [0.14, 0.5, 1.45],
  [1.45, 0.92, 0.08],
];
const TIER_SCALES = [1, 1.25, 1.6];

/**
 * BALA DE TROCO (2026-12-07): o orbe de XP é a bala que o caixa devolve no
 * lugar da moeda — miolo gordo e as duas pontas de papel torcido. Casca de
 * loft com 5 lados (60 triângulos), deitada e meio empinada: girando no Y ela
 * abana como hélice e a silhueta de "gravatinha" lê de cima.
 */
function createCandyGeometry(): THREE.BufferGeometry {
  const geometry = createLoft(
    [
      { z: -0.36, w: 0.27, h: 0.27, y: 0 },
      { z: -0.2, w: 0.07, h: 0.07, y: 0 },
      { z: -0.13, w: 0.33, h: 0.33, y: 0 },
      { z: 0.13, w: 0.33, h: 0.33, y: 0 },
      { z: 0.2, w: 0.07, h: 0.07, y: 0 },
      { z: 0.36, w: 0.27, h: 0.27, y: 0 },
    ],
    5,
    1,
  );
  geometry.rotateX(0.32);
  return geometry;
}

function tierOf(xpValue: number): number {
  if (xpValue <= TIER_MAX_XP[0]!) return 0;
  if (xpValue <= TIER_MAX_XP[1]!) return 1;
  return 2;
}

function createHaloTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('não foi possível criar o contexto 2d do halo do orbe');
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.3)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Orbes de XP em lote (repaginados em 2026-12-03; viraram BALA DE TROCO em
 * 2026-12-07): a bala gira e balança, com um halo aditivo pulsando no chão —
 * o "dinheiro" do jogo tem de chamar o olho no meio da horda. A cor (tinta de
 * cartaz, estourada para "acender") e o tamanho seguem o valor do orbe.
 * MeshBasic (sem luz): barato e "brilha". 2 InstancedMesh = 2 draw calls.
 * `ground` assenta cada orbe no relevo do mapa (ver render/terrain.ts).
 */
export function createOrbInstances(data: GameData, ground: GroundHeightFn): OrbInstances {
  const capacity = data.xp.maxOrbs;

  // Papel em tons de branco: a cor da faixa de valor entra pela instância.
  const gem = new THREE.InstancedMesh(
    createCandyGeometry(),
    new THREE.MeshBasicMaterial({ map: createCandyTexture() }),
    capacity,
  );

  const haloGeometry = new THREE.PlaneGeometry(1, 1);
  haloGeometry.rotateX(-Math.PI / 2);
  const halo = new THREE.InstancedMesh(
    haloGeometry,
    new THREE.MeshBasicMaterial({
      map: createHaloTexture(),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
    capacity,
  );
  halo.renderOrder = 2;

  const white = new THREE.Color(1, 1, 1);
  for (const mesh of [gem, halo]) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < capacity; i++) mesh.setColorAt(i, white);
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    const matrices = mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < capacity; i++) {
      const offset = i * 16;
      matrices[offset] = 1;
      matrices[offset + 5] = 1;
      matrices[offset + 10] = 1;
      matrices[offset + 15] = 1;
    }
  }
  const gemMatrices = gem.instanceMatrix.array as Float32Array;
  const gemColors = gem.instanceColor!.array as Float32Array;
  const haloMatrices = halo.instanceMatrix.array as Float32Array;
  const haloColors = halo.instanceColor!.array as Float32Array;

  return {
    meshes: [halo, gem],
    update(world: World, alpha: number): void {
      const orbs = world.orbs;
      const time = world.time;
      for (let i = 0; i < orbs.count; i++) {
        const offset = i * 16;
        const x = orbs.prevX[i]! + (orbs.posX[i]! - orbs.prevX[i]!) * alpha;
        const z = orbs.prevZ[i]! + (orbs.posZ[i]! - orbs.prevZ[i]!) * alpha;
        const y = ground(x, z);
        // Fase pela POSIÇÃO DE ORIGEM do slot não existe (o pool compacta):
        // usa o índice — troca de fase num swap é imperceptível numa gema.
        const phase = i * 2.39996;
        const tier = tierOf(orbs.xpValue[i]!);
        const color = TIER_COLORS[tier]!;
        const scale = TIER_SCALES[tier]!;
        const angle = time * 3.2 + phase;
        const cos = Math.cos(angle) * scale;
        const sin = Math.sin(angle) * scale;
        const bob = Math.sin(time * 4.1 + phase);

        gemMatrices[offset] = cos;
        gemMatrices[offset + 2] = -sin;
        gemMatrices[offset + 5] = scale;
        gemMatrices[offset + 8] = sin;
        gemMatrices[offset + 10] = cos;
        gemMatrices[offset + 12] = x;
        gemMatrices[offset + 13] = y + FLOAT_HEIGHT * scale + bob * BOB_AMPLITUDE;
        gemMatrices[offset + 14] = z;
        // Cintila: a gema "pisca" mais clara num lado do giro.
        const glint = 1 + 0.6 * Math.max(0, Math.sin(angle * 2)) ** 4;
        const colorOffset = i * 3;
        gemColors[colorOffset] = color[0] * glint;
        gemColors[colorOffset + 1] = color[1] * glint;
        gemColors[colorOffset + 2] = color[2] * glint;

        // Halo no chão: aperta quando a gema sobe, abre quando ela desce.
        const haloScale = scale * (1.15 - 0.2 * bob);
        haloMatrices[offset] = haloScale;
        haloMatrices[offset + 10] = haloScale;
        haloMatrices[offset + 12] = x;
        haloMatrices[offset + 13] = y + 0.05;
        haloMatrices[offset + 14] = z;
        const haloGain = 0.9 - 0.2 * bob;
        haloColors[colorOffset] = color[0] * haloGain;
        haloColors[colorOffset + 1] = color[1] * haloGain;
        haloColors[colorOffset + 2] = color[2] * haloGain;
      }
      gem.count = orbs.count;
      halo.count = orbs.count;
      if (orbs.count > 0) {
        gem.instanceMatrix.needsUpdate = true;
        gem.instanceColor!.needsUpdate = true;
        halo.instanceMatrix.needsUpdate = true;
        halo.instanceColor!.needsUpdate = true;
      }
    },
  };
}
