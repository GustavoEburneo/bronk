import * as THREE from 'three';

/**
 * RIG DE GPU dos inimigos (2026-12-04). A horda é desenhada em InstancedMesh
 * (1 por tipo, até `maxAlive` instâncias): esqueleto de verdade por inimigo
 * não cabe no orçamento. Em vez disso, cada PEÇA do modelo (perna, asa, rabo,
 * roda, olho…) carrega nos vértices a receita do próprio movimento — um pivô,
 * um eixo e as amplitudes de cada "canal" — e cada INSTÂNCIA manda só o estado
 * da animação (fase da passada, quanto está andando, pose de ataque, tranco de
 * dano). O vertex shader gira/escala/desliza a peça em torno do pivô. Custo:
 * zero draw call a mais, zero alocação por frame.
 *
 * Canais (somados num único ângulo em torno do eixo da peça):
 * - passada:  `swing * sin(fase * freq + phase) * andando`
 * - giro:     `spin * fase` (rodas, tambor, bola rolando)
 * - ataque:   `attack * poseDeAtaque` (com sinal: arma e desce)
 * - dano:     `hit * tranco` (mola amortecida, com sinal)
 * - ocioso:   `idle * sin(relógio * 3.1 + phase)` (rabo, folha, orelha)
 * Mais: `pulse` escala a peça em torno do pivô no dano/ataque (olho que
 * esbugalha) e `slide` desloca a peça no ritmo da passada (bico que martela).
 *
 * Limite assumido: UM nível de articulação por vértice (não há cadeia
 * coxa→canela). O movimento do CORPO inteiro (pulo, inclinação, bote, recuo,
 * cambalhota da morte) vai na matriz da instância — ver enemyInstances.ts.
 */
export interface RigSpec {
  /** Pivô da rotação/escala, no espaço do modelo (já posicionado). */
  pivot?: readonly [number, number, number];
  /** Eixo da rotação: letra para os eixos do modelo ou vetor (normalizado aqui). */
  axis?: 'x' | 'y' | 'z' | readonly [number, number, number];
  /** Amplitude (rad) do vai-e-vem da passada. */
  swing?: number;
  /** Defasagem (rad) da peça dentro da passada e do ocioso. */
  phase?: number;
  /** Multiplicador da frequência da passada (use 0.5, 1, 2, 3…). */
  freq?: number;
  /** Giro contínuo: rad por rad de fase (roda = 1). */
  spin?: number;
  /** Ângulo (rad) somado com a pose de ataque em 1. */
  attack?: number;
  /** Ângulo (rad) somado com o tranco de dano em 1. */
  hit?: number;
  /** Amplitude (rad) do balanço ocioso, sempre ligado. */
  idle?: number;
  /** Inchaço em torno do pivô no dano/ataque (0.5 = +50%). */
  pulse?: number;
  /** Deslocamento (u) no ritmo da passada. */
  slide?: readonly [number, number, number];
  /** Defasagem (rad) do deslocamento. */
  slidePhase?: number;
}

const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const;

/**
 * Grava a receita de movimento em TODOS os vértices da peça. Chamar DEPOIS de
 * posicionar a geometria (o pivô é do espaço final do modelo). Devolve a
 * própria geometria (uso encadeado).
 */
export function rig<T extends THREE.BufferGeometry>(geometry: T, spec: RigSpec = {}): T {
  const count = geometry.getAttribute('position').count;
  const pivot = new Float32Array(count * 3);
  const axis = new Float32Array(count * 3);
  const swing = new Float32Array(count * 4);
  const pose = new Float32Array(count * 4);
  const slide = new Float32Array(count * 4);

  const p = spec.pivot ?? [0, 0, 0];
  const rawAxis = typeof spec.axis === 'string' ? AXES[spec.axis] : (spec.axis ?? AXES.x);
  const axisLength = Math.hypot(rawAxis[0], rawAxis[1], rawAxis[2]) || 1;
  const s = spec.slide ?? [0, 0, 0];

  for (let i = 0; i < count; i++) {
    pivot.set(p, i * 3);
    axis[i * 3] = rawAxis[0] / axisLength;
    axis[i * 3 + 1] = rawAxis[1] / axisLength;
    axis[i * 3 + 2] = rawAxis[2] / axisLength;
    swing[i * 4] = spec.swing ?? 0;
    swing[i * 4 + 1] = spec.phase ?? 0;
    swing[i * 4 + 2] = spec.freq ?? 1;
    swing[i * 4 + 3] = spec.spin ?? 0;
    pose[i * 4] = spec.attack ?? 0;
    pose[i * 4 + 1] = spec.hit ?? 0;
    pose[i * 4 + 2] = spec.idle ?? 0;
    pose[i * 4 + 3] = spec.pulse ?? 0;
    slide[i * 4] = s[0];
    slide[i * 4 + 1] = s[1];
    slide[i * 4 + 2] = s[2];
    slide[i * 4 + 3] = spec.slidePhase ?? 0;
  }

  geometry.setAttribute('aPivot', new THREE.BufferAttribute(pivot, 3));
  geometry.setAttribute('aAxis', new THREE.BufferAttribute(axis, 3));
  geometry.setAttribute('aSwing', new THREE.BufferAttribute(swing, 4));
  geometry.setAttribute('aPose', new THREE.BufferAttribute(pose, 4));
  geometry.setAttribute('aSlide', new THREE.BufferAttribute(slide, 4));
  return geometry;
}

/** Peça sem receita vira estática (o merge exige os mesmos atributos em todas). */
export function ensureRig(geometry: THREE.BufferGeometry): void {
  if (geometry.getAttribute('aPivot') === undefined) rig(geometry);
}

/** Sobe o modelo inteiro (pernas novas precisam de vão): posição E pivôs. */
export function liftRigged(geometry: THREE.BufferGeometry, dy: number): void {
  geometry.translate(0, dy, 0);
  const pivot = geometry.getAttribute('aPivot') as THREE.BufferAttribute;
  for (let i = 0; i < pivot.count; i++) pivot.setY(i, pivot.getY(i) + dy);
}

/**
 * Atributos POR INSTÂNCIA lidos pelo shader. `anim` = (fase da passada,
 * andando 0..1, pose de ataque, tranco de dano); `clock` = relógio do ocioso.
 */
export function addRigInstanceAttributes(
  geometry: THREE.BufferGeometry,
  capacity: number,
): { anim: THREE.InstancedBufferAttribute; clock: THREE.InstancedBufferAttribute } {
  const anim = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const clock = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  anim.setUsage(THREE.DynamicDrawUsage);
  clock.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aAnim', anim);
  geometry.setAttribute('aClock', clock);
  return { anim, clock };
}

const RIG_DECLARATIONS = /* glsl */ `
attribute vec3 aPivot;
attribute vec3 aAxis;
attribute vec4 aSwing;
attribute vec4 aPose;
attribute vec4 aSlide;
attribute vec4 aAnim;
attribute float aClock;
// Rodrigues: gira v em torno do eixo unitário k.
vec3 rigRotate(vec3 v, vec3 k, float angle) {
  float s = sin(angle);
  float c = cos(angle);
  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}
`;

const RIG_NORMAL = /* glsl */ `
float rigAngle = aSwing.x * sin(aAnim.x * aSwing.z + aSwing.y) * aAnim.y
  + aSwing.w * aAnim.x
  + aPose.x * aAnim.z
  + aPose.y * aAnim.w
  + aPose.z * sin(aClock * 3.1 + aSwing.y);
float rigScale = 1.0 + aPose.w * max(abs(aAnim.w), max(aAnim.z, 0.0));
objectNormal = rigRotate(objectNormal, aAxis, rigAngle);
`;

const RIG_POSITION = /* glsl */ `
transformed = aPivot + rigRotate(transformed - aPivot, aAxis, rigAngle) * rigScale
  + aSlide.xyz * sin(aAnim.x * aSwing.z + aSlide.w) * aAnim.y;
`;

/**
 * Injeta o rig no shader do material, PRESERVANDO o `onBeforeCompile` que já
 * estiver lá (o vertex snap de retro.ts). Só materiais de inimigo passam por
 * aqui: a geometria precisa trazer os atributos de `rig` e os de instância.
 */
export function applyEnemyRig<T extends THREE.Material>(material: T): T {
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${RIG_DECLARATIONS}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${RIG_NORMAL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${RIG_POSITION}`);
  };
  // O cache de programas do three usa a chave abaixo: sem ela, um material com
  // rig poderia reaproveitar o programa de um material só com snap.
  material.customProgramCacheKey = () => 'enemy-rig';
  return material;
}
