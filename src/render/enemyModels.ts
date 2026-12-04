import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EnemyTypeDef } from '../data/enemies';
import {
  createCartGridTexture,
  createChickenTexture,
  createConeTexture,
  createFutevoleiTexture,
  createHazardTexture,
  createMaritacaTexture,
  createPigeonTexture,
  createPineappleTexture,
  createRubbleFurTexture,
} from './jankTextures';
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

function styleOf(overrides: Partial<EnemyAnimStyle>): EnemyAnimStyle {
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

function textured(map: THREE.Texture): THREE.Material {
  return rigged(applyVertexSnap(new THREE.MeshLambertMaterial({ map })));
}

/** Material chapado (cor sólida com o snap de vértice do estilo). */
function flat(color: number): THREE.Material {
  return rigged(applyVertexSnap(new THREE.MeshLambertMaterial({ color })));
}

/**
 * Modelo por id de tipo (mesmo padrão do createPlayerView: visual novo = ramo
 * novo aqui; tipo sem visual é erro claro no boot, não cone silencioso).
 * TODAS as dimensões derivam de `type.radius` — nada espelha a tabela.
 */
export function createEnemyTypeModel(
  type: EnemyTypeDef,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const r = type.radius;
  switch (type.id) {
    case 'cone':
      return createConeModel(r, eyeWhite, eyeBlack);
    case 'rato':
      return createRatoModel(r, eyeWhite, eyeBlack);
    case 'britadeira':
      return createBritadeiraModel(r, eyeWhite, eyeBlack);
    case 'pombo':
      return createPomboModel(r, eyeBlack);
    case 'galinha':
      return createGalinhaModel(r, eyeWhite, eyeBlack);
    case 'carrinho':
      return createCarrinhoModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    case 'abacaxi':
      return createAbacaxiModel(r, eyeWhite, eyeBlack);
    case 'maritaca':
      return createMaritacaModel(r, eyeBlack);
    case 'sagui':
      return createSaguiModel(r, eyeWhite, eyeBlack);
    case 'bola':
      return createBolaModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    case 'coco':
      return createCocoModel(r, eyeWhite, eyeBlack);
    case 'urubu':
      return createUrubuModel(r, eyeBlack);
    case 'betoneira':
      return createBetoneiraModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    case 'carroovo':
      return createCarroOvoModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    case 'trio':
      return createTrioModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    default:
      throw new Error(`tipo de inimigo sem modelo de render: ${type.id}`);
  }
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
function buildGroupedModel(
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
function eyeball(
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
function limb(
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
function foot(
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
function wing(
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
function wheel(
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
function vehicleWheels(r: number, halfW: number, axleZ: number, wheelR: number): THREE.BufferGeometry[] {
  const wheels: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) wheels.push(wheel(wheelR, r * 0.16, sx * halfW, sz * axleZ));
  }
  return wheels;
}

/** Par de olhos esbugalhados (desiguais, como manda a casa) na frente +Z. */
function vehicleEyes(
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

// ---------------------------------------------------------------------------
// Avenida em Obras
// ---------------------------------------------------------------------------

/**
 * Cone Revoltado: o cone da POC ganhou a revolta na cara — olhos desiguais
 * sob uma sobrancelha fechada, pezinhos que arrastam e dois bracinhos que
 * sobem para dar o golpe.
 */
function createConeModel(r: number, eyeWhite: THREE.Material, eyeBlack: THREE.Material): EnemyTypeModel {
  const height = r * 2.2;
  const body = new THREE.ConeGeometry(r, height, 8);
  // Base um pouco acima do chão: os pés aparecem por baixo.
  body.translate(0, height / 2 + r * 0.14, 0);

  const feet = [-1, 1].map((side) =>
    foot(side * r * 0.4, r * 0.6, r * 0.2, 0, [r * 0.36, r * 0.18, r * 0.6], side < 0 ? 0 : Math.PI),
  );
  // Bracinhos saindo da lateral: balançam no passo e sobem juntos no bote.
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.BoxGeometry(r * 0.16, r * 0.7, r * 0.16);
    arm.rotateZ(side * 0.5);
    arm.translate(side * r * 0.72, r * 0.95, r * 0.05);
    return rig(arm, {
      pivot: [side * r * 0.55, r * 1.25, r * 0.05],
      axis: 'x',
      swing: 0.7,
      phase: side < 0 ? Math.PI : 0,
      attack: -2.3,
      hit: 1.1,
    });
  });
  // Sobrancelhas em V: a cara fechada lê-se de longe.
  const brows = [-1, 1].map((side) => {
    const brow = new THREE.BoxGeometry(r * 0.34, r * 0.08, r * 0.1);
    brow.rotateZ(side * -0.45);
    brow.translate(side * r * 0.2, r * 1.62, r * 0.42);
    return rig(brow, { pivot: [side * r * 0.2, r * 1.62, r * 0.42], axis: 'z', attack: side * -0.3 });
  });

  const leftEye: [number, number, number] = [-r * 0.2, r * 1.42, r * 0.4];
  const rightEye: [number, number, number] = [r * 0.2, r * 1.45, r * 0.38];
  return buildGroupedModel(
    [
      { material: textured(createConeTexture()), parts: [body] },
      { material: flat(0x2b2622), parts: [...feet, ...arms, ...brows] },
      { material: eyeWhite, parts: [eyeball(r * 0.2, ...leftEye), eyeball(r * 0.15, ...rightEye)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.08, -r * 0.21, r * 1.42, r * 0.58, 5, leftEye),
          eyeball(r * 0.06, r * 0.21, r * 1.45, r * 0.52, 5, rightEye),
        ],
      },
    ],
    styleOf({ gaitRate: 13, hop: 0.16, sway: 0.13, squash: 0.12, center: 1.1 }),
  );
}

/**
 * Rato de Entulho: corpo achatado e comprido, orelhas exageradas desiguais
 * que abanam, rabo que chicoteia, quatro patinhas correndo em diagonal e
 * olhos esbugalhados saltados na frente. Cinza-entulho.
 */
function createRatoModel(r: number, eyeWhite: THREE.Material, eyeBlack: THREE.Material): EnemyTypeModel {
  const body = new THREE.SphereGeometry(r, 8, 6);
  body.scale(1.0, 0.55, 1.4);
  body.translate(0, r * 0.55, 0);

  const snout = new THREE.ConeGeometry(r * 0.3, r * 0.6, 6);
  snout.rotateX(Math.PI / 2);
  snout.translate(0, r * 0.6, r * 1.5);

  // Orelhas exageradas, de tamanhos diferentes (regra de ouro do tosco).
  const leftEar = new THREE.SphereGeometry(r * 0.5, 6, 5);
  leftEar.scale(1, 1, 0.35);
  leftEar.translate(-r * 0.55, r * 1.15, r * 0.4);
  rig(leftEar, { pivot: [-r * 0.5, r * 0.8, r * 0.4], axis: 'x', swing: 0.14, freq: 2, idle: 0.12, hit: -0.8 });
  const rightEar = new THREE.SphereGeometry(r * 0.62, 6, 5);
  rightEar.scale(1, 1, 0.35);
  rightEar.translate(r * 0.55, r * 1.3, r * 0.35);
  rig(rightEar, {
    pivot: [r * 0.5, r * 0.85, r * 0.35],
    axis: 'x',
    swing: 0.14,
    freq: 2,
    phase: 1.3,
    idle: 0.12,
    hit: -0.8,
  });

  // Rabo fino apontando para trás, subindo de teimoso e chicoteando.
  const tail = new THREE.CylinderGeometry(r * 0.09, r * 0.14, r * 2.4, 5);
  tail.rotateX(-Math.PI / 2 + 0.3);
  tail.translate(0, r * 0.7, -r * 2.1);
  rig(tail, { pivot: [0, r * 0.5, -r * 1.1], axis: 'y', swing: 0.45, phase: 1, idle: 0.25, hit: 0.7 });

  // Patinhas em diagonal (trote): dianteira esquerda com traseira direita.
  const legs = [
    limb(-r * 0.55, r * 0.2, r * 0.75, r * 0.44, r * 0.2, 0),
    limb(r * 0.55, r * 0.2, r * 0.75, r * 0.44, r * 0.2, Math.PI, { attack: -1.4 }),
    limb(-r * 0.55, r * 0.2, -r * 0.7, r * 0.44, r * 0.2, Math.PI),
    limb(r * 0.55, r * 0.2, -r * 0.7, r * 0.44, r * 0.2, 0),
  ];

  const leftEye: [number, number, number] = [-r * 0.38, r * 0.8, r * 1.05];
  const rightEye: [number, number, number] = [r * 0.4, r * 0.85, r * 1.0];
  return buildGroupedModel(
    [
      { material: textured(createRubbleFurTexture()), parts: [body, snout, leftEar, rightEar, tail, ...legs] },
      { material: eyeWhite, parts: [eyeball(r * 0.26, ...leftEye), eyeball(r * 0.19, ...rightEye)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.1, -r * 0.4, r * 0.82, r * 1.27, 5, leftEye),
          eyeball(r * 0.08, r * 0.42, r * 0.87, r * 1.17, 5, rightEye),
        ],
      },
    ],
    styleOf({ gaitRate: 24, hop: 0.08, sway: 0.05, squash: 0.1, lunge: 0.65, attackRate: 2.4, center: 0.7 }),
    r * 0.24,
  );
}

/**
 * Britadeira Desgovernada: caixa alta amarela de obra com listras pretas,
 * bico que MARTELA o chão (pula de pogo), alças tortas que sacodem e sobem
 * para golpear, e olhos esbugalhados na carcaça.
 */
function createBritadeiraModel(
  r: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  // Bico: ponta fina no chão, engrossando até a carcaça; entra e sai dela.
  const bit = new THREE.CylinderGeometry(r * 0.24, r * 0.1, r * 0.9, 6);
  bit.translate(0, r * 0.45, 0);
  rig(bit, { slide: [0, r * 0.2, 0], freq: 2, slidePhase: 1.2 });

  const casing = new THREE.BoxGeometry(r * 1.25, r * 1.9, r * 0.95);
  casing.translate(0, r * 1.85, 0);

  // Alças tortas (uma mais baixa que a outra, de propósito): braços do bicho.
  const handles = [-1, 1].map((side) => {
    const y = side < 0 ? r * 2.5 : r * 2.38;
    const handle = new THREE.BoxGeometry(r * 0.9, r * 0.2, r * 0.25);
    handle.translate(side * r * 0.95, y, 0);
    return rig(handle, {
      pivot: [side * r * 0.55, y, 0],
      axis: 'z',
      swing: 0.22,
      freq: 2,
      phase: side < 0 ? 0 : 1.6,
      attack: side * 0.95,
      hit: side * -0.7,
    });
  });

  const leftEye: [number, number, number] = [-r * 0.3, r * 2.35, r * 0.48];
  const rightEye: [number, number, number] = [r * 0.33, r * 2.45, r * 0.5];
  return buildGroupedModel(
    [
      { material: textured(createHazardTexture()), parts: [casing, ...handles] },
      { material: flat(0x8e9299), parts: [bit] },
      { material: eyeWhite, parts: [eyeball(r * 0.3, ...leftEye, 8), eyeball(r * 0.22, ...rightEye, 8)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.12, -r * 0.32, r * 2.37, r * 0.73, 5, leftEye),
          eyeball(r * 0.1, r * 0.35, r * 2.47, r * 0.68, 5, rightEye),
        ],
      },
    ],
    styleOf({
      gaitRate: 19,
      hop: 0.38,
      sway: 0.07,
      lean: 0.12,
      squash: 0.16,
      flinch: 0.5,
      lunge: 0.4,
      attackRate: 1.4,
      death: 'tip',
      center: 1.4,
    }),
  );
}

/**
 * Pombo de Obra: pombo cinza que voa reto e nunca vira, agora BATENDO as
 * asas; olhos alaranjados esbugalhados e bico no mesmo laranja. A altura de
 * voo está na própria geometria.
 */
function createPomboModel(r: number, eyeBlack: THREE.Material): EnemyTypeModel {
  const flightY = r * 2.2;

  const body = new THREE.SphereGeometry(r * 0.85, 8, 6);
  body.scale(0.95, 0.8, 1.35);
  body.translate(0, flightY, 0);

  const head = new THREE.SphereGeometry(r * 0.42, 6, 5);
  head.translate(0, flightY + r * 0.55, r * 0.85);

  const beak = new THREE.ConeGeometry(r * 0.1, r * 0.35, 5);
  beak.rotateX(Math.PI / 2);
  beak.translate(0, flightY + r * 0.5, r * 1.3);

  const wings = [-1, 1].map((side) => wing(r, side, flightY, 1.7, 0.75, 1.15, 0.22, 0.75, 0));

  const tail = new THREE.BoxGeometry(r * 0.55, r * 0.08, r * 0.7);
  tail.rotateX(-0.25);
  tail.translate(0, flightY + r * 0.1, -r * 1.3);
  rig(tail, { pivot: [0, flightY + r * 0.1, -r * 0.95], axis: 'x', swing: 0.25, phase: 1.5, hit: 0.8 });

  // Olhos alaranjados desiguais (GDD: "olho alaranjado"); pupilas saltadas.
  const leftEye: [number, number, number] = [-r * 0.3, flightY + r * 0.62, r * 0.95];
  const rightEye: [number, number, number] = [r * 0.3, flightY + r * 0.6, r * 0.9];
  return buildGroupedModel(
    [
      { material: textured(createPigeonTexture()), parts: [body, head, ...wings, tail] },
      { material: flat(0xd97b29), parts: [beak, eyeball(r * 0.16, ...leftEye), eyeball(r * 0.21, ...rightEye)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.07, -r * 0.33, flightY + r * 0.63, r * 1.07, 5, leftEye),
          eyeball(r * 0.09, r * 0.34, flightY + r * 0.61, r * 1.05, 5, rightEye),
        ],
      },
    ],
    styleOf({ gaitRate: 17, sway: 0.2, lean: 0.1, death: 'fall', center: 2.2, lunge: 0 }),
  );
}

// ---------------------------------------------------------------------------
// Feira de Domingo
// ---------------------------------------------------------------------------

/**
 * Galinha de Quintal: corpo branco rechonchudo sobre duas pernas finas que
 * correm, asas que batem (e abrem na bicada), cabeça que cisca para a frente,
 * crista vermelha torta, bico amarelo e olhos esbugalhados desiguais.
 */
function createGalinhaModel(
  r: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  // Corpo rechonchudo inclinado para a frente (galinha apressada).
  const body = new THREE.SphereGeometry(r, 8, 6);
  body.scale(0.95, 1.05, 1.2);
  body.translate(0, r * 1.0, -r * 0.1);

  // Cabeça, crista, bico e olhos ciscam JUNTOS em torno do pescoço.
  const neck: RigSpec = {
    pivot: [0, r * 1.45, r * 0.45],
    axis: 'x',
    swing: 0.2,
    freq: 2,
    attack: 0.65,
    hit: -0.55,
  };
  const head = new THREE.SphereGeometry(r * 0.48, 6, 5);
  head.translate(0, r * 1.95, r * 0.75);

  // Crista torta: três bolotinhas desiguais em fila.
  const crest1 = new THREE.SphereGeometry(r * 0.17, 5, 4);
  crest1.translate(-r * 0.05, r * 2.42, r * 0.62);
  const crest2 = new THREE.SphereGeometry(r * 0.22, 5, 4);
  crest2.translate(r * 0.03, r * 2.5, r * 0.82);
  const crest3 = new THREE.SphereGeometry(r * 0.14, 5, 4);
  crest3.translate(-r * 0.02, r * 2.38, r * 1.0);

  const beak = new THREE.ConeGeometry(r * 0.14, r * 0.42, 5);
  beak.rotateX(Math.PI / 2);
  beak.translate(0, r * 1.9, r * 1.3);

  // Olhos esbugalhados desiguais (regra de ouro do tosco).
  const leftEye = new THREE.SphereGeometry(r * 0.2, 6, 5);
  leftEye.translate(-r * 0.3, r * 2.05, r * 0.95);
  const rightEye = new THREE.SphereGeometry(r * 0.26, 6, 5);
  rightEye.translate(r * 0.3, r * 2.0, r * 0.9);
  const leftPupil = new THREE.SphereGeometry(r * 0.08, 5, 4);
  leftPupil.translate(-r * 0.32, r * 2.07, r * 1.12);
  const rightPupil = new THREE.SphereGeometry(r * 0.11, 5, 4);
  rightPupil.translate(r * 0.33, r * 2.02, r * 1.12);

  for (const part of [head, crest1, crest2, crest3, beak, leftEye, rightEye, leftPupil, rightPupil]) {
    rig(part, neck);
  }

  // Rabo empinado: leque achatado para trás, abanando no contratempo.
  const tail = new THREE.SphereGeometry(r * 0.45, 6, 5);
  tail.scale(0.7, 1.1, 0.5);
  tail.rotateX(0.6);
  tail.translate(0, r * 1.55, -r * 1.05);
  rig(tail, {
    pivot: [0, r * 1.25, -r * 0.85],
    axis: 'x',
    swing: 0.25,
    freq: 2,
    phase: Math.PI,
    idle: 0.08,
    hit: 0.7,
  });

  // Asas coladas no corpo: batem no passo e ABREM na hora da bicada.
  const wings = [-1, 1].map((side) => {
    const flap = new THREE.SphereGeometry(r * 0.6, 6, 5);
    flap.scale(0.22, 0.75, 1.0);
    flap.translate(side * r * 0.95, r * 1.0, -r * 0.15);
    return rig(flap, {
      pivot: [side * r * 0.85, r * 1.42, -r * 0.15],
      axis: 'z',
      swing: side * 0.32,
      freq: 2,
      attack: side * 1.3,
      hit: side * 1.1,
      idle: side * 0.05,
    });
  });

  // Pernas finas e pés de três dedos (uma caixa chata, sem luxo).
  const legs: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const phase = side < 0 ? 0 : Math.PI;
    const x = side * r * 0.32;
    legs.push(limb(x, r * 0.2, -r * 0.05, r * 0.6, r * 0.11, phase, { swing: 1.0 }));
    legs.push(foot(x, r * 0.2, -r * 0.05, -r * 0.4, [r * 0.3, r * 0.07, r * 0.4], phase, { swing: 1.0 }));
  }

  return buildGroupedModel(
    [
      { material: textured(createChickenTexture()), parts: [body, head, tail, ...wings] },
      { material: flat(0xc1352a), parts: [crest1, crest2, crest3] },
      { material: flat(0xe0a62e), parts: [beak, ...legs] },
      { material: eyeWhite, parts: [leftEye, rightEye] },
      { material: eyeBlack, parts: [leftPupil, rightPupil] },
    ],
    styleOf({ gaitRate: 21, hop: 0.12, sway: 0.1, lean: 0.14, squash: 0.12, lunge: 0.6, attackRate: 2.4, center: 1.3 }),
    r * 0.4,
  );
}

/**
 * Carrinho de Feira Desembestado: cesta gradeada que chacoalha, alças tortas
 * atrás, 2 rodinhas desiguais que GIRAM (e queimam pneu na mira) e olhos
 * esbugalhados na cesta. Rola, não pula.
 */
function createCarrinhoModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  // Cesta gradeada, nariz para +Z e levemente empinada (desembestado).
  const basket = new THREE.BoxGeometry(r * 1.6, r * 1.3, r * 2.1);
  basket.rotateX(-0.08);
  basket.translate(0, r * 1.45, 0);

  // Alças tortas atrás (uma mais alta, de propósito), bambas.
  const handles = [-1, 1].map((side) => {
    const handle = new THREE.BoxGeometry(r * 0.14, r * 0.14, r * 0.9);
    handle.rotateX(side < 0 ? 0.5 : 0.42);
    handle.translate(side * r * 0.55, side < 0 ? r * 2.25 : r * 2.12, -r * 1.25);
    return rig(handle, {
      pivot: [side * r * 0.55, r * 2.0, -r * 0.95],
      axis: 'x',
      idle: 0.1,
      phase: side,
      hit: 0.7,
      attack: -0.35,
    });
  });

  // Rodinhas desiguais: dianteira menor e torta (a culpada do desembesto).
  const frontRadius = r * 0.28;
  const backRadius = r * 0.38;
  const frontWheel = wheel(frontRadius, r * 0.2, 0, r * 0.8, 1, 0.18);
  const backWheel = wheel(backRadius, r * 0.22, 0, -r * 0.75, frontRadius / backRadius);

  const leftEye: [number, number, number] = [-r * 0.4, r * 1.95, r * 1.05];
  const rightEye: [number, number, number] = [r * 0.42, r * 2.02, r * 1.08];
  return buildGroupedModel(
    [
      { material: textured(createCartGridTexture()), parts: [basket] },
      { material: flat(0x6e747a), parts: handles },
      { material: flat(0x24262b), parts: [frontWheel, backWheel] },
      { material: eyeWhite, parts: [eyeball(r * 0.3, ...leftEye, 8), eyeball(r * 0.22, ...rightEye, 8)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.12, -r * 0.42, r * 1.97, r * 1.3, 5, leftEye),
          eyeball(r * 0.09, r * 0.44, r * 2.04, r * 1.26, 5, rightEye),
        ],
      },
    ],
    styleOf({
      gaitRate: moveSpeed / frontRadius,
      hop: 0.06,
      sway: 0.03,
      lean: 0.1,
      squash: 0.08,
      flinch: 0.8,
      lunge: 0,
      center: 1.2,
      burnout: 16,
    }),
  );
}

/**
 * Abacaxi Casca-Grossa: corpo oval com a grade de losangos sobre dois pés
 * chatos que marcham pesado, bracinhos de folha que sobem para o tapa, coroa
 * de folhas tortas balançando e olhos bravos (pupilas apertadas e desiguais).
 */
function createAbacaxiModel(
  r: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  // Corpo oval gordo (tanque parrudo).
  const body = new THREE.SphereGeometry(r, 8, 7);
  body.scale(1.0, 1.45, 1.0);
  body.translate(0, r * 1.45, 0);

  // Coroa: cones tortos desiguais, cada folha balançando no seu tempo.
  const leaves: THREE.BufferGeometry[] = [];
  const leafSpecs = [
    { x: 0, z: 0, lean: 0, h: 1.1 },
    { x: 0.28, z: 0.1, lean: 0.45, h: 0.85 },
    { x: -0.3, z: 0.05, lean: -0.5, h: 0.9 },
    { x: 0.05, z: 0.3, lean: 0.35, h: 0.75 },
    { x: -0.08, z: -0.28, lean: -0.3, h: 0.95 },
  ] as const;
  leafSpecs.forEach((spec, index) => {
    const leaf = new THREE.ConeGeometry(r * 0.16, r * spec.h, 4);
    leaf.rotateZ(spec.lean);
    leaf.translate(r * spec.x, r * 2.9 + (r * spec.h) / 2, r * spec.z);
    leaves.push(
      rig(leaf, {
        pivot: [r * spec.x, r * 2.85, r * spec.z],
        axis: 'z',
        swing: 0.2,
        freq: 2,
        phase: index * 1.3,
        idle: 0.12,
        hit: index % 2 === 0 ? 0.7 : -0.7,
      }),
    );
  });

  const arms = [-1, 1].map((side) => {
    const arm = new THREE.ConeGeometry(r * 0.17, r * 0.85, 4);
    arm.rotateZ(Math.PI);
    arm.translate(side * r * 1.02, r * 1.35, r * 0.1);
    return rig(arm, {
      pivot: [side * r * 0.98, r * 1.75, r * 0.1],
      axis: 'x',
      swing: 0.5,
      phase: side < 0 ? Math.PI : 0,
      attack: -2.4,
      hit: 0.9,
    });
  });

  const feet = [-1, 1].map((side) =>
    foot(side * r * 0.45, r * 0.45, 0, -r * 0.22, [r * 0.44, r * 0.24, r * 0.66], side < 0 ? 0 : Math.PI),
  );

  // Olhos bravos: brancos desiguais, pupilas pequenas (olhar fechado).
  const leftEye: [number, number, number] = [-r * 0.3, r * 1.9, r * 0.82];
  const rightEye: [number, number, number] = [r * 0.32, r * 1.98, r * 0.85];
  return buildGroupedModel(
    [
      { material: textured(createPineappleTexture()), parts: [body] },
      { material: flat(0x3f7d3a), parts: [...leaves, ...arms] },
      { material: flat(0x6b4a1e), parts: feet },
      { material: eyeWhite, parts: [eyeball(r * 0.26, ...leftEye, 8), eyeball(r * 0.2, ...rightEye, 8)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.08, -r * 0.32, r * 1.88, r * 1.04, 5, leftEye),
          eyeball(r * 0.07, r * 0.34, r * 1.96, r * 1.02, 5, rightEye),
        ],
      },
    ],
    styleOf({
      gaitRate: 8,
      hop: 0.06,
      sway: 0.15,
      lean: 0.06,
      squash: 0.08,
      flinch: 0.5,
      lunge: 0.4,
      attackRate: 1.3,
      death: 'tip',
      center: 1.5,
    }),
    r * 0.22,
  );
}

/**
 * Maritaca Tagarela: receita do pombo em verde, batendo asa mais rápido, com
 * bico laranja curvo (duas peças) e cauda longa que ondula.
 */
function createMaritacaModel(r: number, eyeBlack: THREE.Material): EnemyTypeModel {
  const flightY = r * 2.2;

  const body = new THREE.SphereGeometry(r * 0.8, 8, 6);
  body.scale(0.9, 0.8, 1.3);
  body.translate(0, flightY, 0);

  const head = new THREE.SphereGeometry(r * 0.42, 6, 5);
  head.translate(0, flightY + r * 0.55, r * 0.8);

  // Bico curvo de maritaca: cone para a frente + gancho apontando para baixo.
  const beakTop = new THREE.ConeGeometry(r * 0.13, r * 0.4, 5);
  beakTop.rotateX(Math.PI / 2);
  beakTop.translate(0, flightY + r * 0.52, r * 1.25);
  const beakHook = new THREE.ConeGeometry(r * 0.09, r * 0.22, 5);
  beakHook.rotateX(Math.PI);
  beakHook.translate(0, flightY + r * 0.38, r * 1.36);

  const wings = [-1, 1].map((side) => wing(r, side, flightY, 1.7, 0.75, 1.15, 0.22, 0.85, 0));

  // Cauda longa de maritaca (bem mais comprida que a do pombo).
  const tail = new THREE.BoxGeometry(r * 0.4, r * 0.07, r * 1.4);
  tail.rotateX(-0.18);
  tail.translate(0, flightY + r * 0.08, -r * 1.75);
  rig(tail, { pivot: [0, flightY + r * 0.08, -r * 1.05], axis: 'x', swing: 0.3, phase: 1.5, hit: 0.8 });

  // Olhos alaranjados desiguais com pupilas saltadas (padrão do pombo).
  const leftEye: [number, number, number] = [-r * 0.3, flightY + r * 0.62, r * 0.92];
  const rightEye: [number, number, number] = [r * 0.3, flightY + r * 0.6, r * 0.88];
  return buildGroupedModel(
    [
      { material: textured(createMaritacaTexture()), parts: [body, head, ...wings, tail] },
      {
        material: flat(0xd97b29),
        parts: [beakTop, beakHook, eyeball(r * 0.17, ...leftEye), eyeball(r * 0.22, ...rightEye)],
      },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.07, -r * 0.33, flightY + r * 0.63, r * 1.05, 5, leftEye),
          eyeball(r * 0.09, r * 0.34, flightY + r * 0.61, r * 1.03, 5, rightEye),
        ],
      },
    ],
    styleOf({ gaitRate: 23, sway: 0.24, lean: 0.12, death: 'fall', center: 2.2, lunge: 0 }),
  );
}

// ---------------------------------------------------------------------------
// Rio de Janeiro
// ---------------------------------------------------------------------------

/**
 * Sagui Ladrão de Lanche: corpo pequeno marrom-acinzentado correndo de
 * quatro, cabeçona com os tufos brancos de orelha (a marca do sagui) que
 * balança, rabo comprido empinado abanando e braços que esticam para roubar.
 */
function createSaguiModel(r: number, eyeWhite: THREE.Material, eyeBlack: THREE.Material): EnemyTypeModel {
  const body = new THREE.SphereGeometry(r, 8, 6);
  body.scale(0.9, 0.8, 1.2);
  body.translate(0, r * 0.8, 0);

  // Cabeçona, tufos e olhos balançam juntos em torno do pescoço.
  const neck: RigSpec = {
    pivot: [0, r * 1.25, r * 0.4],
    axis: 'x',
    swing: 0.14,
    freq: 2,
    attack: 0.45,
    hit: -0.55,
  };
  const head = new THREE.SphereGeometry(r * 0.62, 7, 6);
  head.translate(0, r * 1.7, r * 0.6);

  // Tufos brancos de orelha, exagerados e desiguais (regra de ouro do tosco).
  const leftTuft = new THREE.SphereGeometry(r * 0.34, 5, 4);
  leftTuft.scale(1, 1, 0.5);
  leftTuft.translate(-r * 0.62, r * 1.85, r * 0.5);
  const rightTuft = new THREE.SphereGeometry(r * 0.42, 5, 4);
  rightTuft.scale(1, 1, 0.5);
  rightTuft.translate(r * 0.62, r * 1.95, r * 0.45);

  const leftEye = new THREE.SphereGeometry(r * 0.24, 6, 5);
  leftEye.translate(-r * 0.26, r * 1.8, r * 1.05);
  const rightEye = new THREE.SphereGeometry(r * 0.18, 6, 5);
  rightEye.translate(r * 0.3, r * 1.85, r * 1.02);
  const leftPupil = new THREE.SphereGeometry(r * 0.1, 5, 4);
  leftPupil.translate(-r * 0.28, r * 1.82, r * 1.25);
  const rightPupil = new THREE.SphereGeometry(r * 0.08, 5, 4);
  rightPupil.translate(r * 0.32, r * 1.87, r * 1.18);

  for (const part of [head, leftTuft, rightTuft, leftEye, rightEye, leftPupil, rightPupil]) {
    rig(part, neck);
  }

  // Rabo comprido empinado em ponto de interrogação, abanando de lado.
  const tail = new THREE.CylinderGeometry(r * 0.1, r * 0.16, r * 2.6, 5);
  tail.rotateX(-0.5);
  tail.translate(0, r * 1.6, -r * 1.5);
  rig(tail, { pivot: [0, r * 0.6, -r * 0.9], axis: 'z', swing: 0.4, phase: 0.8, idle: 0.25, hit: 0.7 });

  // Quatro membros em diagonal; os braços esticam no bote (mão no lanche).
  const limbs = [
    limb(-r * 0.5, r * 0.75, r * 0.6, r * 1.05, r * 0.19, 0, { attack: -1.9 }),
    limb(r * 0.5, r * 0.75, r * 0.6, r * 1.05, r * 0.19, Math.PI, { attack: -1.9 }),
    limb(-r * 0.45, r * 0.5, -r * 0.6, r * 0.8, r * 0.21, Math.PI),
    limb(r * 0.45, r * 0.5, -r * 0.6, r * 0.8, r * 0.21, 0),
  ];

  return buildGroupedModel(
    [
      { material: flat(0x8a7458), parts: [body, head, ...limbs] },
      { material: eyeWhite, parts: [leftTuft, rightTuft, leftEye, rightEye] },
      { material: flat(0x5c4c3a), parts: [tail] },
      { material: eyeBlack, parts: [leftPupil, rightPupil] },
    ],
    styleOf({ gaitRate: 22, hop: 0.24, sway: 0.06, lean: 0.2, squash: 0.14, lunge: 0.7, attackRate: 2.2 }),
    r * 0.3,
  );
}

/**
 * Bola de Futevôlei Possuída: esfera de gomos encardidos que ROLA de verdade
 * na arrancada, com olhos esbugalhados grandes demais (a possessão é visível)
 * que não rolam junto. Na mira ela QUICA parada — o telegraph da investida.
 */
function createBolaModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const body = new THREE.SphereGeometry(r, 9, 7);
  body.translate(0, r, 0);
  rig(body, { pivot: [0, r, 0], axis: 'x', spin: 1 });

  // Olhos enormes e desiguais saltados para a frente (+Z: a direção da mira).
  const leftEye: [number, number, number] = [-r * 0.34, r * 1.3, r * 0.75];
  const rightEye: [number, number, number] = [r * 0.38, r * 1.22, r * 0.78];
  return buildGroupedModel(
    [
      { material: textured(createFutevoleiTexture()), parts: [body] },
      { material: eyeWhite, parts: [eyeball(r * 0.34, ...leftEye, 7), eyeball(r * 0.26, ...rightEye, 7)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.14, -r * 0.36, r * 1.3, r * 1.02, 5, leftEye),
          eyeball(r * 0.1, r * 0.41, r * 1.24, r * 1.0, 5, rightEye),
        ],
      },
    ],
    styleOf({
      gaitRate: moveSpeed / r,
      hop: 1.1,
      sway: 0,
      lean: 0,
      squash: 0.3,
      lunge: 0,
      burnout: 9,
      rear: 0,
    }),
  );
}

/**
 * Coco Gelado Rancoroso: cocão verde parrudo sobre dois pés chatos, com a
 * tampa aberta a facão que ABOCANHA no bote, canudo vermelho torto bambo e
 * olhos apertados de rancor. Tanque: corpo largo.
 */
function createCocoModel(r: number, eyeWhite: THREE.Material, eyeBlack: THREE.Material): EnemyTypeModel {
  // Corpo oval de coco.
  const body = new THREE.SphereGeometry(r, 9, 7);
  body.scale(1.0, 1.3, 1.0);
  body.translate(0, r * 1.3, 0);

  // Tampa cortada: disco de polpa branca com dobradiça atrás — a boca do coco.
  const lid = new THREE.CylinderGeometry(r * 0.52, r * 0.52, r * 0.12, 8);
  lid.rotateX(0.18);
  lid.rotateZ(-0.12);
  lid.translate(r * 0.08, r * 2.52, -r * 0.05);
  rig(lid, { pivot: [r * 0.08, r * 2.5, -r * 0.55], axis: 'x', attack: -1.0, idle: 0.05, hit: -0.7 });

  // Canudo vermelho torto espetado fora do centro.
  const straw = new THREE.CylinderGeometry(r * 0.07, r * 0.07, r * 1.1, 5);
  straw.rotateZ(0.35);
  straw.rotateX(-0.15);
  straw.translate(r * 0.4, r * 2.95, -r * 0.1);
  rig(straw, { pivot: [r * 0.25, r * 2.5, -r * 0.1], axis: 'z', swing: 0.22, freq: 2, idle: 0.15, hit: 0.9 });

  const feet = [-1, 1].map((side) =>
    foot(side * r * 0.45, r * 0.45, 0, -r * 0.22, [r * 0.44, r * 0.24, r * 0.66], side < 0 ? 0 : Math.PI),
  );

  // Olhos brancos desiguais com pupilas mínimas: o olhar fechado do rancor.
  const leftEye: [number, number, number] = [-r * 0.3, r * 1.75, r * 0.85];
  const rightEye: [number, number, number] = [r * 0.32, r * 1.82, r * 0.87];
  return buildGroupedModel(
    [
      { material: flat(0x4e7a3a), parts: [body] },
      { material: flat(0xf0ead8), parts: [lid] },
      { material: flat(0xc23b2e), parts: [straw] },
      { material: flat(0x33502a), parts: feet },
      { material: eyeWhite, parts: [eyeball(r * 0.24, ...leftEye, 8), eyeball(r * 0.19, ...rightEye, 8)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.07, -r * 0.32, r * 1.73, r * 1.05, 5, leftEye),
          eyeball(r * 0.06, r * 0.34, r * 1.8, r * 1.03, 5, rightEye),
        ],
      },
    ],
    styleOf({
      gaitRate: 8.5,
      hop: 0.07,
      sway: 0.16,
      lean: 0.06,
      squash: 0.1,
      flinch: 0.5,
      lunge: 0.4,
      attackRate: 1.3,
      death: 'tip',
      center: 1.4,
    }),
    r * 0.22,
  );
}

/**
 * Urubu de Orla: receita do pombo em preto, mas PLANANDO — batida de asa
 * lenta e larga —, pescoço de colar branco, cabeça pelada cinza e bico de
 * gancho, rondando a praia atrás de farelo de biscoito.
 */
function createUrubuModel(r: number, eyeBlack: THREE.Material): EnemyTypeModel {
  const flightY = r * 2.2;

  const body = new THREE.SphereGeometry(r * 0.9, 8, 6);
  body.scale(0.95, 0.8, 1.35);
  body.translate(0, flightY, 0);

  // Colar branco na base do pescoço (a gola do urubu).
  const ruff = new THREE.SphereGeometry(r * 0.38, 6, 5);
  ruff.scale(1.1, 0.7, 1.0);
  ruff.translate(0, flightY + r * 0.42, r * 0.62);

  // Cabeça pelada cinza, menor que a do pombo (desproporção ao contrário).
  const head = new THREE.SphereGeometry(r * 0.32, 6, 5);
  head.translate(0, flightY + r * 0.62, r * 0.95);

  // Bico de gancho: cone para a frente + gancho virado para baixo.
  const beakTop = new THREE.ConeGeometry(r * 0.1, r * 0.34, 5);
  beakTop.rotateX(Math.PI / 2);
  beakTop.translate(0, flightY + r * 0.6, r * 1.3);
  const beakHook = new THREE.ConeGeometry(r * 0.07, r * 0.18, 5);
  beakHook.rotateX(Math.PI);
  beakHook.translate(0, flightY + r * 0.5, r * 1.4);

  // Asas pretas mais largas que as do pombo: batida lenta de quem plana.
  const wings = [-1, 1].map((side) => wing(r, side, flightY, 2.0, 0.85, 1.3, 0.18, 0.4, 0.1));

  const tail = new THREE.BoxGeometry(r * 0.5, r * 0.08, r * 0.8);
  tail.rotateX(-0.22);
  tail.translate(0, flightY + r * 0.08, -r * 1.35);
  rig(tail, { pivot: [0, flightY + r * 0.08, -r * 0.95], axis: 'x', swing: 0.2, phase: 1.5, hit: 0.8 });

  // Olhos amarelos desiguais com pupilas saltadas (padrão da casa).
  const leftEye: [number, number, number] = [-r * 0.22, flightY + r * 0.68, r * 1.02];
  const rightEye: [number, number, number] = [r * 0.22, flightY + r * 0.66, r * 0.98];
  return buildGroupedModel(
    [
      { material: flat(0x24222a), parts: [body, ...wings, tail] },
      { material: flat(0xe8e4da), parts: [ruff] },
      { material: flat(0x6e6256), parts: [head, beakTop, beakHook] },
      { material: flat(0xd9a62e), parts: [eyeball(r * 0.13, ...leftEye), eyeball(r * 0.17, ...rightEye)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.06, -r * 0.24, flightY + r * 0.69, r * 1.12, 5, leftEye),
          eyeball(r * 0.08, r * 0.24, flightY + r * 0.67, r * 1.1, 5, rightEye),
        ],
      },
    ],
    styleOf({ gaitRate: 7, sway: 0.3, lean: 0.08, death: 'fall', center: 2.2, lunge: 0 }),
  );
}

// ---------------------------------------------------------------------------
// Chefes
// ---------------------------------------------------------------------------

/**
 * CHEFE da Avenida — Betoneira Desgovernada: cabine amarela tremendo com o
 * motor, chassi sobre rodas que giram e o tambor listrado RODANDO no próprio
 * eixo inclinado. Dimensões derivadas do raio.
 */
function createBetoneiraModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const chassis = new THREE.BoxGeometry(r * 1.2, r * 0.22, r * 1.9);
  chassis.translate(0, r * 0.42, 0);
  const rumble: RigSpec = { slide: [0, r * 0.012, 0], freq: 5 };
  const cab = new THREE.BoxGeometry(r * 1.15, r * 0.75, r * 0.6);
  cab.translate(0, r * 0.9, r * 0.62);
  rig(cab, rumble);
  const windshield = new THREE.BoxGeometry(r * 0.95, r * 0.3, r * 0.05);
  windshield.translate(0, r * 1.02, r * 0.93);
  rig(windshield, rumble);

  // Tambor: tronco de cone deitado, boca para trás e para cima. Tambor,
  // listras e pás giram juntos em torno do eixo inclinado.
  const tilt = -Math.PI / 2 + 0.28;
  const drumCenter: [number, number, number] = [0, r * 1.08, -r * 0.3];
  const drumRig: RigSpec = {
    pivot: drumCenter,
    axis: [0, Math.cos(tilt), Math.sin(tilt)],
    spin: 1.6,
  };
  const drum = new THREE.CylinderGeometry(r * 0.38, r * 0.62, r * 1.25, 10);
  drum.rotateX(tilt);
  drum.translate(...drumCenter);
  rig(drum, drumRig);
  const stripeA = new THREE.CylinderGeometry(r * 0.6, r * 0.64, r * 0.12, 10);
  stripeA.rotateX(tilt);
  stripeA.translate(0, r * 0.98, r * 0.08);
  rig(stripeA, drumRig);
  const stripeB = new THREE.CylinderGeometry(r * 0.47, r * 0.51, r * 0.12, 10);
  stripeB.rotateX(tilt);
  stripeB.translate(0, r * 1.14, -r * 0.48);
  rig(stripeB, drumRig);
  // Pás na casca do tambor: sem elas o giro de um cone liso não aparece.
  const blades: THREE.BufferGeometry[] = [];
  for (let n = 0; n < 3; n++) {
    const angle = (n / 3) * Math.PI * 2;
    const blade = new THREE.BoxGeometry(r * 0.12, r * 1.0, r * 0.16);
    blade.translate(Math.cos(angle) * r * 0.5, 0, Math.sin(angle) * r * 0.5);
    blade.rotateX(tilt);
    blade.translate(...drumCenter);
    blades.push(rig(blade, drumRig));
  }
  const chute = new THREE.BoxGeometry(r * 0.3, r * 0.08, r * 0.5);
  chute.rotateX(0.5);
  chute.translate(0, r * 1.05, -r * 1.05);
  rig(chute, { pivot: [0, r * 1.15, -r * 0.85], axis: 'x', idle: 0.12, hit: 0.6 });

  const wheelRadius = r * 0.3;
  const eyes = vehicleEyes(r, r * 1.05, r * 0.95);
  return buildGroupedModel(
    [
      { material: flat(0xe2b21c), parts: [cab] },
      { material: flat(0x3a3d44), parts: [chassis, chute, ...vehicleWheels(r, r * 0.62, r * 0.62, wheelRadius)] },
      { material: flat(0xc9c5bb), parts: [drum] },
      { material: flat(0xd8552c), parts: [stripeA, stripeB, ...blades] },
      { material: flat(0x8fc6d8), parts: [windshield] },
      { material: eyeWhite, parts: eyes.whites },
      { material: eyeBlack, parts: eyes.pupils },
    ],
    styleOf({
      gaitRate: moveSpeed / wheelRadius,
      hop: 0.04,
      sway: 0.03,
      lean: 0.03,
      squash: 0.04,
      flinch: 0.2,
      lunge: 0.25,
      attackRate: 1.1,
      death: 'tip',
      center: 0.8,
    }),
  );
}

/**
 * CHEFE da Feira — Carro do Ovo: carrinho branco surrado com o megafone no
 * teto varrendo o bairro (e INCHANDO na mira), rodas girando e a carga de
 * ovos pulando na traseira.
 */
function createCarroOvoModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const body = new THREE.BoxGeometry(r * 1.15, r * 0.45, r * 1.9);
  body.translate(0, r * 0.55, 0);
  const cabin = new THREE.BoxGeometry(r * 1.0, r * 0.42, r * 0.8);
  cabin.translate(0, r * 0.98, r * 0.2);
  const glass = new THREE.BoxGeometry(r * 0.86, r * 0.28, r * 0.05);
  glass.translate(0, r * 0.99, r * 0.62);
  const band = new THREE.BoxGeometry(r * 1.17, r * 0.1, r * 1.92);
  band.translate(0, r * 0.52, 0);

  // Megafone torto no teto (a voz que acorda o bairro).
  const horn = new THREE.CylinderGeometry(r * 0.32, r * 0.08, r * 0.55, 8);
  horn.rotateX(Math.PI / 2 - 0.2);
  horn.translate(r * 0.08, r * 1.42, r * 0.3);
  rig(horn, { pivot: [r * 0.08, r * 1.3, r * 0.1], axis: 'y', idle: 0.3, pulse: 0.7, hit: 0.4 });

  // Bandejas de ovos na traseira: caixa + fileira de ovos pulando por cima.
  const crate = new THREE.BoxGeometry(r * 0.95, r * 0.3, r * 0.6);
  crate.translate(0, r * 0.93, -r * 0.6);
  const eggs: THREE.BufferGeometry[] = [];
  for (let ix = -1; ix <= 1; ix++) {
    for (let iz = 0; iz < 2; iz++) {
      const egg = new THREE.SphereGeometry(r * 0.13, 6, 5);
      egg.scale(1, 1.3, 1);
      const x = ix * r * 0.3;
      const z = -r * 0.45 - iz * r * 0.3;
      egg.translate(x, r * 1.16, z);
      eggs.push(
        rig(egg, {
          pivot: [x, r * 1.16, z],
          slide: [0, r * 0.07, 0],
          freq: 0.5,
          slidePhase: ix * 1.9 + iz * 2.7,
          pulse: 0.3,
        }),
      );
    }
  }

  const wheelRadius = r * 0.26;
  const eyes = vehicleEyes(r, r * 0.62, r * 0.96);
  return buildGroupedModel(
    [
      { material: flat(0xece6d6), parts: [body, cabin] },
      { material: flat(0xd03c2c), parts: [band, horn] },
      { material: flat(0x9a6a3c), parts: [crate] },
      { material: flat(0xfff6dc), parts: eggs },
      { material: flat(0x8fc6d8), parts: [glass] },
      { material: flat(0x24262b), parts: vehicleWheels(r, r * 0.6, r * 0.6, wheelRadius) },
      { material: eyeWhite, parts: eyes.whites },
      { material: eyeBlack, parts: eyes.pupils },
    ],
    styleOf({
      gaitRate: moveSpeed / wheelRadius,
      hop: 0.03,
      sway: 0.03,
      lean: 0.05,
      squash: 0.05,
      flinch: 0.2,
      lunge: 0,
      death: 'tip',
      center: 0.8,
      burnout: 12,
      rear: 0.5,
    }),
  );
}

/**
 * CHEFE do Rio — Trio Elétrico Sem Freio: caminhão comprido que pula no
 * grave, com os falantes dos paredões BATENDO no ritmo, faixas coloridas e o
 * palco com grade e corneta em cima.
 */
function createTrioModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const body = new THREE.BoxGeometry(r * 1.1, r * 0.95, r * 1.9);
  body.translate(0, r * 0.8, 0);
  const cab = new THREE.BoxGeometry(r * 1.0, r * 0.55, r * 0.3);
  cab.translate(0, r * 0.62, r * 1.0);

  // Paredões: caixas pretas saltadas nas laterais, com os cones dos falantes
  // batendo para fora no ritmo (4 batidas por volta de fase).
  const speakers: THREE.BufferGeometry[] = [];
  const cones: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const wall = new THREE.BoxGeometry(r * 0.1, r * 0.7, r * 1.5);
    wall.translate(side * r * 0.6, r * 0.82, -r * 0.1);
    speakers.push(wall);
    for (let n = 0; n < 3; n++) {
      const cone = new THREE.CylinderGeometry(r * 0.2, r * 0.2, r * 0.04, 8);
      cone.rotateZ(Math.PI / 2);
      const z = -r * 0.6 + n * r * 0.5;
      cone.translate(side * r * 0.66, r * 0.84, z);
      cones.push(
        rig(cone, {
          pivot: [side * r * 0.66, r * 0.84, z],
          slide: [side * r * 0.05, 0, 0],
          freq: 4,
          slidePhase: n * 0.5,
          pulse: 0.35,
        }),
      );
    }
  }

  // Faixas de carnaval ao longo da saia.
  const stripeYellow = new THREE.BoxGeometry(r * 1.12, r * 0.1, r * 1.92);
  stripeYellow.translate(0, r * 0.4, 0);
  const stripePink = new THREE.BoxGeometry(r * 1.12, r * 0.1, r * 1.92);
  stripePink.translate(0, r * 1.24, 0);

  // Palco: grade no topo e o mastro com a corneta que varre a avenida.
  const rails: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const rail = new THREE.BoxGeometry(r * 0.05, r * 0.22, r * 1.8);
    rail.translate(side * r * 0.52, r * 1.4, 0);
    rails.push(rail);
  }
  const mast = new THREE.CylinderGeometry(r * 0.04, r * 0.04, r * 0.6, 5);
  mast.translate(0, r * 1.58, -r * 0.5);
  const horn = new THREE.CylinderGeometry(r * 0.24, r * 0.06, r * 0.4, 8);
  horn.rotateX(Math.PI / 2);
  horn.translate(0, r * 1.85, -r * 0.35);
  rig(horn, { pivot: [0, r * 1.85, -r * 0.5], axis: 'y', idle: 0.35, pulse: 0.5, hit: 0.4 });

  const wheelRadius = r * 0.26;
  const eyes = vehicleEyes(r, r * 0.72, r * 1.16);
  return buildGroupedModel(
    [
      { material: flat(0x2c8fcf), parts: [body, cab] },
      { material: flat(0x17181c), parts: [...speakers, ...vehicleWheels(r, r * 0.56, r * 0.62, wheelRadius)] },
      { material: flat(0x6b6f78), parts: [...cones, ...rails, mast] },
      { material: flat(0xf2c81e), parts: [stripeYellow, horn] },
      { material: flat(0xe0428c), parts: [stripePink] },
      { material: eyeWhite, parts: eyes.whites },
      { material: eyeBlack, parts: eyes.pupils },
    ],
    styleOf({
      gaitRate: moveSpeed / wheelRadius,
      hop: 0.05,
      sway: 0.03,
      lean: 0.03,
      squash: 0.05,
      flinch: 0.15,
      lunge: 0.2,
      attackRate: 1.0,
      death: 'tip',
      center: 0.8,
    }),
  );
}
