import type * as THREE from 'three';
import type { GroundHeightFn } from './terrain';
import type { ObstacleField } from '../sim/obstacles';

export interface FollowCamera {
  /** `targetY` é a altura do CHÃO sob o player (relevo — 0 em mapa plano). */
  update(
    targetX: number,
    targetY: number,
    targetZ: number,
    yaw: number,
    pitch: number,
    frameDt: number,
    obstacles: ObstacleField,
  ): void;
}

/**
 * Distância da câmera ao player. 6 → 9,5 em 2026-12-03: de perto, os bichos
 * que chegavam por trás batiam sem nunca entrar no quadro.
 */
const DISTANCE = 9.5;
/** Altura do ponto que a câmera olha (aprox. a cabeça da capivara). */
const LOOK_Y = 0.8;
/** Rigidez do amortecimento da posição (independente da taxa de quadros). */
const POSITION_STIFFNESS = 6;

/** Margem mínima da câmera acima do relevo (colisão câmera×morro). */
const GROUND_CLEARANCE = 0.5;

/**
 * Colisão câmera×cenário (2026-12-03): obstáculo ALTO e LARGO entre a câmera
 * e o player (prédio, casa, barraca) puxa a câmera para a frente dele, senão
 * a vista ficaria atrás da parede. Tronco de árvore e coisa baixa não contam
 * — fino/baixo demais para esconder o player, e a câmera ficaria pulando.
 */
const OCCLUDER_MIN_RADIUS = 1.4;
const OCCLUDER_MIN_HEIGHT = 2.4;
/** Folga entre a câmera e a parede (u). */
const OCCLUDER_MARGIN = 0.35;
/** A câmera nunca chega mais perto do player do que isto (fração de DISTANCE). */
const MIN_ZOOM = 0.22;
/** Aproxima rápido (a parede chegou) e afasta devagar (sem ioiô). */
const ZOOM_IN_STIFFNESS = 22;
const ZOOM_OUT_STIFFNESS = 4;

/**
 * Fração (0..1] do segmento player→câmera que está livre de obstáculo alto.
 * 1 = caminho livre. Força bruta sobre os obstáculos do mapa (algumas
 * centenas de testes de círculo por frame — irrelevante).
 */
function clearFraction(
  obstacles: ObstacleField,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq < 1e-6) return 1;
  let free = 1;
  for (let i = 0; i < obstacles.count; i++) {
    const radius = obstacles.radius[i]!;
    if (radius < OCCLUDER_MIN_RADIUS || obstacles.height[i]! < OCCLUDER_MIN_HEIGHT) continue;
    const ox = fromX - obstacles.x[i]!;
    const oz = fromZ - obstacles.z[i]!;
    const reach = radius + OCCLUDER_MARGIN;
    // |from + t·d − c|² = reach²  →  a·t² + 2·b·t + c = 0
    const b = ox * dx + oz * dz;
    const c = ox * ox + oz * oz - reach * reach;
    if (c <= 0) {
      // Player colado na parede: a câmera encosta nele em vez de atravessar.
      free = 0;
      continue;
    }
    if (b >= 0) continue; // obstáculo fica para o outro lado
    const discriminant = b * b - lengthSq * c;
    if (discriminant <= 0) continue;
    const t = (-b - Math.sqrt(discriminant)) / lengthSq;
    if (t < free) free = t;
  }
  return free;
}

/**
 * Câmera em terceira pessoa que orbita o player. A orientação (yaw/pitch) vem
 * do mouse e é aplicada sem amortecimento — suavizar input de mouse dá a
 * sensação de câmera "boiando"; só a posição segue o player com amortecimento.
 * `ground` (relevo do mapa — terrain.ts) dá a COLISÃO da câmera com os morros:
 * a posição final nunca fica abaixo do chão no ponto da câmera, senão um morro
 * entre a câmera e o player enfiaria a vista por dentro do terreno.
 */
export function createFollowCamera(
  camera: THREE.PerspectiveCamera,
  ground: GroundHeightFn,
): FollowCamera {
  let x = 0;
  let y = 0;
  let z = 0;
  let initialized = false;
  /** Fração da distância cheia em uso (1 = câmera livre). */
  let zoom = 1;

  return {
    update(
      targetX: number,
      targetY: number,
      targetZ: number,
      yaw: number,
      pitch: number,
      frameDt: number,
      obstacles: ObstacleField,
    ): void {
      if (!initialized) {
        x = targetX;
        y = targetY;
        z = targetZ;
        initialized = true;
      }

      const blend = 1 - Math.exp(-POSITION_STIFFNESS * frameDt);
      x += (targetX - x) * blend;
      // A altura segue o relevo com o MESMO amortecimento: subir o morro
      // levanta a câmera junto, sem solavanco a cada ondulação do chão.
      y += (targetY - y) * blend;
      z += (targetZ - z) * blend;

      // Parede entre a câmera e o player: encurta a distância até caber.
      const fullHorizontal = Math.cos(pitch) * DISTANCE;
      const free = clearFraction(
        obstacles,
        x,
        z,
        x - Math.sin(yaw) * fullHorizontal,
        z - Math.cos(yaw) * fullHorizontal,
      );
      const targetZoom = free < MIN_ZOOM ? MIN_ZOOM : free;
      const stiffness = targetZoom < zoom ? ZOOM_IN_STIFFNESS : ZOOM_OUT_STIFFNESS;
      zoom += (targetZoom - zoom) * (1 - Math.exp(-stiffness * frameDt));

      const distance = DISTANCE * zoom;
      const horizontal = Math.cos(pitch) * distance;
      const cameraX = x - Math.sin(yaw) * horizontal;
      const cameraZ = z - Math.cos(yaw) * horizontal;
      let cameraY = y + LOOK_Y + Math.sin(pitch) * distance;
      // Colisão com o relevo: morro entre a câmera e o player empurra a
      // câmera para cima do chão em vez de atravessá-lo.
      const minY = ground(cameraX, cameraZ) + GROUND_CLEARANCE;
      if (cameraY < minY) cameraY = minY;
      camera.position.set(cameraX, cameraY, cameraZ);
      camera.lookAt(x, y + LOOK_Y, z);
    },
  };
}
