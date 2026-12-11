import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { RigSpec } from './enemyRig';
import { applyEnemyRig, ensureRig, liftRigged, rig } from './enemyRig';
import { makeRng } from './canvasTexture';
import { createTiredEyeTexture, droopEyeGeometry } from './eyeTexture';
import { EYE_BLACK_HEX, EYE_WHITE_HEX } from './palette';
import { applyVertexSnap } from './retro';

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

/**
 * Par de materiais dos olhos, compartilhado por todos os tipos: o branco leva
 * a textura do olho cansado (eyeTexture.ts), o preto serve pupila e
 * sobrancelha. Um lugar só para a horda, os retratos e a prancha de conferência.
 */
export function createEnemyEyeMaterials(): { eyeWhite: THREE.MeshLambertMaterial; eyeBlack: THREE.MeshLambertMaterial } {
  return {
    eyeWhite: rigged(
      applyVertexSnap(new THREE.MeshLambertMaterial({ color: EYE_WHITE_HEX, map: createTiredEyeTexture() })),
    ),
    eyeBlack: rigged(applyVertexSnap(new THREE.MeshLambertMaterial({ color: EYE_BLACK_HEX }))),
  };
}

// ---------------------------------------------------------------------------
// Montagem
// ---------------------------------------------------------------------------

/** Mescla primitivas numa geometria só; null do merge é bug de construção. */
function mergeParts(parts: THREE.BufferGeometry[], useGroups = false): THREE.BufferGeometry {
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

/** Semente estável a partir do lugar do olho: cada tipo sai com a sua cara. */
function eyeRng(x: number, y: number, z: number): () => number {
  const rnd = makeRng(Math.round((x * 7.3 + y * 13.7 + z * 29.1) * 1000));
  rnd();
  return rnd;
}

/** Quanto o olho incha no dano e no ataque (branco, pupila e sobrancelha juntos). */
const EYE_PULSE = 0.55;

/** Pálpebra: quanto cai sobre a frente (rad) e quanto a linha dela inclina. */
const LID_DROOP_MIN = 0.08;
const LID_DROOP_RANGE = 0.38;
const LID_SLANT_MIN = 0.08;
const LID_SLANT_RANGE = 0.3;

/**
 * Olho esbugalhado: esfera que INCHA no dano e no ataque. A textura do branco
 * (eyeTexture.ts) traz pálpebra e olheira; aqui cada olho ganha a própria
 * queda, sorteada pelo lugar dele — um sempre sai mais caído que o outro.
 */
export function eyeball(radius: number, x: number, y: number, z: number, segments = 6): THREE.BufferGeometry {
  const eye = new THREE.SphereGeometry(radius, segments, Math.max(4, segments - 1));
  const rnd = eyeRng(x, y, z);
  const outward = x < 0 ? 1 : -1;
  droopEyeGeometry(eye, LID_DROOP_MIN + rnd() * LID_DROOP_RANGE, outward * (LID_SLANT_MIN + rnd() * LID_SLANT_RANGE));
  eye.translate(x, y, z);
  return rig(eye, { pivot: [x, y, z], pulse: EYE_PULSE });
}

/** Pupila miúda de quem não dormiu (fração do raio que o modelo pede). */
const PUPIL_SHRINK = 0.74;
/** Vesgo: desvio da pupila rumo ao nariz e para cima/baixo (rad). */
const PUPIL_CROSS_MIN = 0.1;
const PUPIL_CROSS_RANGE = 0.4;
const PUPIL_PITCH_MIN = -0.3;
const PUPIL_PITCH_RANGE = 0.4;
/** Sobrancelha (× raio do olho): largura, altura, fundo e inclinação (rad). */
const BROW_SIZE = [1.9, 0.27, 0.5] as const;
const BROW_TILT_MIN = 0.18;
const BROW_TILT_RANGE = 0.42;
const BROW_LIFT_MIN = 0.86;
const BROW_LIFT_RANGE = 0.22;
const BROW_FORWARD = 0.55;

/**
 * Pupila + sobrancelha de um olho (as duas no material preto: nenhuma peça
 * nova no lote). A pupila encolhe e desvia — cada olho olha para um canto —
 * e a sobrancelha é uma tábua grossa e torta por cima. `eye` é o centro do
 * branco: pivô do inchaço, para tudo crescer junto e continuar colado.
 */
export function pupil(
  radius: number,
  x: number,
  y: number,
  z: number,
  eye: readonly [number, number, number],
): THREE.BufferGeometry {
  const rnd = eyeRng(eye[0], eye[1], eye[2]);
  const side = eye[0] < 0 ? -1 : 1;
  const dx = x - eye[0];
  const dy = y - eye[1];
  const dz = z - eye[2];
  const eyeRadius = Math.hypot(dx, dy, dz);
  const cross = -side * (PUPIL_CROSS_MIN + rnd() * PUPIL_CROSS_RANGE);
  const pitch = PUPIL_PITCH_MIN + rnd() * PUPIL_PITCH_RANGE;
  const crossedX = dx * Math.cos(cross) + dz * Math.sin(cross);
  const crossedZ = dz * Math.cos(cross) - dx * Math.sin(cross);

  const ball = new THREE.SphereGeometry(radius * PUPIL_SHRINK, 5, 4);
  ball.translate(
    eye[0] + crossedX,
    eye[1] + dy * Math.cos(pitch) + crossedZ * Math.sin(pitch),
    eye[2] + crossedZ * Math.cos(pitch) - dy * Math.sin(pitch),
  );
  const brow = new THREE.BoxGeometry(eyeRadius * BROW_SIZE[0], eyeRadius * BROW_SIZE[1], eyeRadius * BROW_SIZE[2]);
  // Ponta de dentro para baixo (cara de poucos amigos), cada uma num ângulo.
  brow.rotateZ(side * (BROW_TILT_MIN + rnd() * BROW_TILT_RANGE));
  brow.translate(
    eye[0],
    eye[1] + eyeRadius * (BROW_LIFT_MIN + rnd() * BROW_LIFT_RANGE),
    eye[2] + eyeRadius * BROW_FORWARD,
  );
  const merged = mergeGeometries([ball, brow]);
  if (merged === null) throw new Error('falha ao montar pupila');
  ball.dispose();
  brow.dispose();
  return rig(merged, { pivot: eye, pulse: EYE_PULSE });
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
      pupil(r * 0.08, -r * 0.31, y, z + r * 0.17, left),
      pupil(r * 0.06, r * 0.33, y + r * 0.04, z + r * 0.13, right),
    ],
  };
}

