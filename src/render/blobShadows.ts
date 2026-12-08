import * as THREE from 'three';
import type { GameData } from '../data/tables';
import type { World } from '../sim/world';
import { EnemyState } from '../sim/enemyState';
import { enemyRadius } from '../sim/enemyRank';
import type { GroundHeightFn } from './terrain';
import { flatGround } from './terrain';
import { PLAYER_VISUAL_SCALE } from './playerAnim';

/**
 * Sombras "de bolinha" (passe gráfico de 2026-12-03): um disco escuro e
 * esfumado no chão sob o jogador e sob cada inimigo. É o que mais ASSENTA os
 * bonecos na cena pelo menor custo — shadow map de verdade com 500 inimigos
 * instanciados não cabe no orçamento (nem no celular), e a sombra redonda
 * genérica combina com o tosco da casa.
 *
 * 1 InstancedMesh = 1 draw call; matrizes escritas direto no buffer, zero
 * alocação por frame. Slot 0 é o jogador; os demais seguem a ordem do pool.
 * Voadores ganham sombra menor (lê-se a altura); no pulo, a do jogador
 * encolhe. Em mapa com relevo o disco inclina com o chão (2 amostras a mais
 * por sombra; em mapa plano o custo é zero).
 */
export interface BlobShadows {
  readonly mesh: THREE.InstancedMesh;
  /** `playerX/Z` já interpolados (posição do grupo do playerView). */
  update(world: World, alpha: number, playerX: number, playerZ: number): void;
}

/** Altura do disco sobre o chão (evita z-fighting junto com o polygonOffset). */
const LIFT = 0.035;
/** Passo da amostra de inclinação do relevo (u). */
const SLOPE_STEP = 0.4;
/** Deslocamento da sombra para longe do sol, em frações do raio dela. */
const CAST_OFFSET = 0.38;

function createShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('não foi possível criar o contexto 2d da sombra');
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, 'rgba(0,0,0,0.85)');
  gradient.addColorStop(0.55, 'rgba(0,0,0,0.6)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export function createBlobShadows(
  data: GameData,
  ground: GroundHeightFn,
  /** Direção horizontal PARA ONDE a sombra cai (oposta ao sol; não normalizada). */
  castX: number,
  castZ: number,
): BlobShadows {
  // Sombra levemente deslocada para longe do sol: sob o corpo ela some atrás
  // da própria base do boneco; deslocada, lê-se como sombra projetada.
  const castLength = Math.hypot(castX, castZ);
  const offsetX = castLength > 1e-6 ? (castX / castLength) * CAST_OFFSET : 0;
  const offsetZ = castLength > 1e-6 ? (castZ / castLength) * CAST_OFFSET : 0;
  const capacity = data.enemies.maxAlive + 1;
  const geometry = new THREE.PlaneGeometry(2, 2);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(
    geometry,
    new THREE.MeshBasicMaterial({
      map: createShadowTexture(),
      color: 0x000000,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      // Sem névoa: sombra distante virando disco da cor do horizonte é pior
      // do que continuar escura (e de longe ela já é minúscula).
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    capacity,
  );
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Depois do chão e das faixas, antes das partículas transparentes.
  mesh.renderOrder = 1;
  const matrices = mesh.instanceMatrix.array as Float32Array;
  for (let i = 0; i < capacity; i++) {
    const offset = i * 16;
    matrices[offset + 5] = 1;
    matrices[offset + 15] = 1;
  }

  const sloped = ground !== flatGround;
  const types = data.enemyTypes;
  const flying = types.map((type) => type.behavior.kind === 'flyby');

  function write(slot: number, bodyX: number, bodyZ: number, radius: number): void {
    const offset = slot * 16;
    const x = bodyX + offsetX * radius;
    const z = bodyZ + offsetZ * radius;
    const y = ground(x, z);
    let slopeX = 0;
    let slopeZ = 0;
    if (sloped) {
      slopeX = (ground(x + SLOPE_STEP, z) - y) / SLOPE_STEP;
      slopeZ = (ground(x, z + SLOPE_STEP) - y) / SLOPE_STEP;
    }
    // Base do disco: X = (1, dy/dx, 0) e Z = (0, dy/dz, 1), escaladas pelo raio.
    matrices[offset] = radius;
    matrices[offset + 1] = slopeX * radius;
    matrices[offset + 8] = 0;
    matrices[offset + 9] = slopeZ * radius;
    matrices[offset + 10] = radius;
    matrices[offset + 12] = x;
    matrices[offset + 13] = y + LIFT;
    matrices[offset + 14] = z;
  }

  return {
    mesh,
    update(world: World, alpha: number, playerX: number, playerZ: number): void {
      const player = world.player;
      // Jogador: encolhe conforme sobe no pulo (até ~metade).
      const lift = player.prevJumpOffset + (player.jumpOffset - player.prevJumpOffset) * alpha;
      write(0, playerX, playerZ, (0.85 * PLAYER_VISUAL_SCALE) / (1 + lift * 0.45));

      const enemies = world.enemies;
      for (let i = 0; i < enemies.count; i++) {
        const type = types[enemies.typeIndex[i]!]!;
        let radius = enemyRadius(world, i) * (flying[enemies.typeIndex[i]!]! ? 1.0 : 1.7);
        const state = enemies.state[i]!;
        const stateTime = enemies.stateTime[i]!;
        if (state === EnemyState.Spawning) {
          radius *= Math.min(1, stateTime / type.spawnStateDuration);
        } else if (state === EnemyState.Dying) {
          radius *= Math.max(0, 1 - stateTime / type.dyingStateDuration);
        }
        const x = enemies.prevX[i]! + (enemies.posX[i]! - enemies.prevX[i]!) * alpha;
        const z = enemies.prevZ[i]! + (enemies.posZ[i]! - enemies.prevZ[i]!) * alpha;
        write(i + 1, x, z, radius);
      }
      mesh.count = enemies.count + 1;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
