import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyVertexSnap } from './retro';
import type { RigSpec } from './enemyRig';
import { applyEnemyRig, ensureRig, liftRigged, rig } from './enemyRig';

/**
 * Jeito de se mexer de um tipo: os números que a animação do CORPO consome em
 * enemyInstances.ts. As peças (pernas, asas…) levam a própria receita no rig.
 */
export interface EnemyAnimStyle {
  /** Fase da passada por segundo (rad/s). Veículo: velocidade / raio da roda. */
  gaitRate: number;
  /** Altura do pulinho a cada pisada (× raio). */
  hop: number;
  /** Gingado lateral da passada (rad). */
  sway: number;
  /** Inclinação para a frente ao andar/voar (rad). */
  lean: number;
  /** Amassa-estica do corpo no ritmo da passada. */
  squash: number;
  /** Quanto o corpo acusa o golpe (1 = pequeno; chefe ≈ 0.2). */
  flinch: number;
  /** Alcance do bote ao encostar no jogador (× raio; 0 = sem bote). */
  lunge: number;
  /** Botes por segundo. */
  attackRate: number;
  /** Morte: cambalhota para trás, tombo de lado ou queda em parafuso (voador). */
  death: 'flip' | 'tip' | 'fall';
  /** Altura do centro do corpo (× raio): pivô da cambalhota e da queda. */
  center: number;
  /** Investida: giro extra das rodas durante a mira (rad). */
  burnout: number;
  /** Investida: quanto empina na mira e mergulha na arrancada (0..1). */
  rear: number;
}

const DEFAULT_STYLE: EnemyAnimStyle = {
  gaitRate: 14,
  hop: 0.12,
  sway: 0.1,
  lean: 0.1,
  squash: 0.1,
  flinch: 1,
  lunge: 0.55,
  attackRate: 1.9,
  death: 'flip',
  center: 1,
  burnout: 0,
  rear: 1,
};

export function styleOf(overrides: Partial<EnemyAnimStyle>): EnemyAnimStyle {
  return { ...DEFAULT_STYLE, ...overrides };
}

/**
 * Modelo de um tipo: geometria única (peças mescladas, cada uma com o seu
 * rig) + material (ou array, com um grupo por material) + o estilo de
 * animação do corpo.
 */
export interface EnemyTypeModel {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  style: EnemyAnimStyle;
}

/** Todo material de inimigo leva o rig (os atributos vêm da geometria). */
export const rigged = applyEnemyRig;

export function textured(map: THREE.Texture): THREE.Material {
  return rigged(applyVertexSnap(new THREE.MeshLambertMaterial({ map })));
}

/** Material chapado (cor sólida com o snap de vértice do estilo). */
export function flat(color: number): THREE.Material {
  return rigged(applyVertexSnap(new THREE.MeshLambertMaterial({ color })));
}

// ---------------------------------------------------------------------------
// Montagem
// ---------------------------------------------------------------------------

/** Mescla primitivas numa geometria só; null do merge é bug de construção. */
export function mergeParts(parts: THREE.BufferGeometry[], useGroups = false): THREE.BufferGeometry {
  // O merge exige os mesmos atributos em todas: peça sem receita vira estática.
  for (const part of parts) ensureRig(part);
  const merged = mergeGeometries(parts, useGroups);
  if (merged === null) throw new Error('falha ao mesclar geometria de inimigo');
  for (const part of parts) part.dispose();
  return merged;
}

/**
 * Monta geometria com 1 grupo por material (1 draw call por grupo — o custo
 * dos olhos esbugalhados por tipo, dentro da folga do orçamento do TECH).
 * `lift` sobe o modelo pronto (vão para as pernas), pivôs inclusos.
 */
export function buildGroupedModel(
  sections: Array<{ material: THREE.Material; parts: THREE.BufferGeometry[] }>,
  style: EnemyAnimStyle,
  lift = 0,
): EnemyTypeModel {
  const merged = sections.map((section) => mergeParts(section.parts));
  const geometry = mergeParts(merged, true);
  if (lift !== 0) liftRigged(geometry, lift);
  return { geometry, material: sections.map((section) => section.material), style };
}

// ---------------------------------------------------------------------------
// Peças articuladas reutilizadas
// ---------------------------------------------------------------------------

/**
 * Olho esbugalhado: esfera que INCHA no dano e no ataque. A pupila passa o
 * centro do olho como pivô — incha junto e continua colada na superfície.
 */
export function eyeball(
  radius: number,
  x: number,
  y: number,
  z: number,
  segments = 6,
  center: readonly [number, number, number] = [x, y, z],
): THREE.BufferGeometry {
  const eye = new THREE.SphereGeometry(radius, segments, Math.max(4, segments - 1));
  eye.translate(x, y, z);
  return rig(eye, { pivot: center, pulse: 0.55 });
}

/**
 * Perna/braço de caixa pendurado no pivô (quadril/ombro), balançando na
 * passada. `phase` 0 e π alternam os lados; ângulo negativo joga para a frente.
 */
export function limb(
  x: number,
  hipY: number,
  z: number,
  length: number,
  thick: number,
  phase: number,
  extra: RigSpec = {},
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(thick, length, thick);
  box.translate(x, hipY - length / 2, z);
  return rig(box, { pivot: [x, hipY, z], axis: 'x', swing: 0.85, phase, hit: 0.5, ...extra });
}

/** Pé chato na ponta de uma perna: mesma receita da perna (mesmo pivô). */
export function foot(
  x: number,
  hipY: number,
  z: number,
  floorY: number,
  size: readonly [number, number, number],
  phase: number,
  extra: RigSpec = {},
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(size[0], size[1], size[2]);
  box.translate(x, floorY + size[1] / 2, z + size[2] * 0.25);
  return rig(box, { pivot: [x, hipY, z], axis: 'x', swing: 0.6, phase, hit: 0.4, ...extra });
}

/**
 * Asa de pássaro (tábua aberta): bate em torno do ombro. `side` -1 esquerda,
 * +1 direita — as duas sobem juntas (ângulos espelhados).
 */
export function wing(
  r: number,
  side: number,
  flightY: number,
  span: number,
  depth: number,
  offsetX: number,
  dihedral: number,
  flap: number,
  glide: number,
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(r * span, r * 0.09, r * depth);
  box.rotateZ(side * dihedral);
  box.translate(side * r * offsetX, flightY + r * 0.25, -r * 0.1);
  const half = (r * span) / 2;
  const pivotX = side * (r * offsetX - half * Math.cos(dihedral));
  const pivotY = flightY + r * 0.25 - half * Math.sin(dihedral);
  return rig(box, {
    pivot: [pivotX, pivotY, -r * 0.1],
    axis: 'z',
    swing: side * flap,
    idle: side * glide,
    attack: side * 0.45,
    hit: side * -0.8,
  });
}

/**
 * Roda com travessa (sem ela o giro de um cilindro liso não se lê). Gira em
 * torno do próprio eixo conforme a fase — a fase do tipo é distância / raio
 * da roda de referência; `spin` corrige rodas de outro tamanho.
 */
export function wheel(
  radius: number,
  width: number,
  x: number,
  z: number,
  spin = 1,
  yaw = 0,
): THREE.BufferGeometry {
  const tire = new THREE.CylinderGeometry(radius, radius, width, 8);
  const lug = new THREE.BoxGeometry(radius * 0.5, width * 1.25, radius * 2.25);
  const merged = mergeGeometries([tire, lug]);
  if (merged === null) throw new Error('falha ao montar roda');
  tire.dispose();
  lug.dispose();
  merged.rotateZ(Math.PI / 2);
  if (yaw !== 0) merged.rotateY(yaw);
  merged.translate(x, radius, z);
  return rig(merged, {
    pivot: [x, radius, z],
    axis: [Math.cos(yaw), 0, -Math.sin(yaw)],
    spin,
  });
}

/** Quatro rodas de um veículo de meia-largura `halfW`, eixos em ±`axleZ`. */
export function vehicleWheels(r: number, halfW: number, axleZ: number, wheelR: number): THREE.BufferGeometry[] {
  const wheels: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) wheels.push(wheel(wheelR, r * 0.16, sx * halfW, sz * axleZ));
  }
  return wheels;
}

/** Par de olhos esbugalhados (desiguais, como manda a casa) na frente +Z. */
export function vehicleEyes(
  r: number,
  y: number,
  z: number,
): { whites: THREE.BufferGeometry[]; pupils: THREE.BufferGeometry[] } {
  const left: [number, number, number] = [-r * 0.3, y, z];
  const right: [number, number, number] = [r * 0.32, y + r * 0.04, z];
  return {
    whites: [eyeball(r * 0.2, ...left, 8), eyeball(r * 0.15, ...right, 8)],
    pupils: [
      eyeball(r * 0.08, -r * 0.31, y, z + r * 0.17, 5, left),
      eyeball(r * 0.06, r * 0.33, y + r * 0.04, z + r * 0.13, 5, right),
    ],
  };
}

