import * as THREE from 'three';
import { rig } from './enemyRig';
import type { RigSpec } from './enemyRig';
import type { EnemyTypeModel } from './enemyParts';
import { buildGroupedModel, eyeball, foot, limb, pupil, rigged, styleOf } from './enemyParts';
import type { LoftSection } from './loft';
import { createLoft } from './loft';
import { applyVertexSnap } from './retro';
import { paintEyeWhitePlain } from './eyeTexture';
import type { AtlasRegion } from './enemyTexturesRioChefes';
import {
  createBolaAtlas,
  createCocoAtlas,
  createSaguiAtlas,
  createUrubuAtlas,
  mapLoftUv,
  mapPlanarUv,
  mapUv,
  paintFlat,
} from './enemyTexturesRioChefes';

// ---------------------------------------------------------------------------
// Peças do passe de arte 2026-12-07 (Rio + chefes): casca por seções, chapa
// recortada e material de atlas. Mesma receita da capivara (ver DECISIONS
// 2026-12-06), dentro do orçamento da horda: o tipo inteiro cabe em 1–2
// materiais de atlas + os 2 dos olhos.
// ---------------------------------------------------------------------------

/**
 * Material do atlas do tipo, facetado (flatShading) como a capivara. `glow`
 * acende a própria pintura (emissivo com o mesmo mapa): é o que segura a
 * leitura das assinaturas no entardecer.
 */
export function atlasMaterial(map: THREE.Texture, glow = 0): THREE.Material {
  const material = new THREE.MeshLambertMaterial({ map, flatShading: true });
  if (glow > 0) {
    material.emissiveMap = map;
    material.emissive.setScalar(glow);
  }
  return rigged(applyVertexSnap(material));
}

/** Casca deitada (ao longo do Z, frente na última seção) já no atlas. */
export function lyingShell(
  sections: readonly LoftSection[],
  sides: number,
  squareness: number,
  side: AtlasRegion,
  front?: AtlasRegion,
  back?: AtlasRegion,
): THREE.BufferGeometry {
  return mapLoftUv(createLoft(sections, sides, squareness), sections.length, sides, side, front, back);
}

/** Seção de uma casca EM PÉ: altura `y`, largura `w`, fundura `d`, avanço `z`. */
export interface TowerSection {
  y: number;
  w: number;
  d: number;
  z?: number;
}

/**
 * Casca em pé (de baixo para cima). Na textura a FRENTE (+Z) cai em 3/4 da
 * largura e o texto sai no sentido de leitura; `top` é a tampa de cima.
 */
export function uprightShell(
  sections: readonly TowerSection[],
  sides: number,
  squareness: number,
  side: AtlasRegion,
  top?: AtlasRegion,
  bottom?: AtlasRegion,
): THREE.BufferGeometry {
  const lying = sections.map((s) => ({ z: s.y, w: s.w, h: s.d, y: -(s.z ?? 0) }));
  return lyingShell(lying, sides, squareness, side, top, bottom).rotateX(-Math.PI / 2);
}

/**
 * Chapa recortada deitada no plano XZ (contorno em pares x, z), com
 * espessura no Y: asa, pastel, serpentina. Sai indexada (o merge exige).
 */
export function slab(outline: ReadonlyArray<readonly [number, number]>, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geometry.clearGroups();
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, thickness / 2, 0);
  const count = geometry.getAttribute('position').count;
  geometry.setIndex(Array.from({ length: count }, (_, i) => i));
  return geometry;
}

/** Caixa de cor chapada (amostra do atlas), já no lugar. */
export function block(
  tint: AtlasRegion,
  size: readonly [number, number, number],
  at: readonly [number, number, number],
): THREE.BufferGeometry {
  const box = paintFlat(new THREE.BoxGeometry(size[0], size[1], size[2]), tint);
  box.translate(at[0], at[1], at[2]);
  return box;
}

/** Multiplica um contorno/tamanho em unidades de raio. */
function scaled<T extends readonly number[]>(r: number, values: T): T {
  return values.map((value) => value * r) as unknown as T;
}

// ---------------------------------------------------------------------------
// Rio de Janeiro
// ---------------------------------------------------------------------------

/**
 * Sagui Ladrão de Lanche: corre EM PÉ, de sunga vermelha, com o pastel de
 * feira roubado erguido acima da cabeça (e já mordido). Cabeçona de tufos
 * brancos espetados, rabo anelado em gancho. No bote, desce o pastel na
 * cara do jogador. Assinaturas: pastel dourado + sunga.
 */
export function createSaguiModel(r: number, eyeWhite: THREE.Material, eyeBlack: THREE.Material): EnemyTypeModel {
  const { map, at } = createSaguiAtlas();

  // Pernas curtas de corredor, pés de luva escura.
  const legs = [-1, 1].flatMap((side) => {
    const phase = side < 0 ? 0 : Math.PI;
    return [
      paintFlat(limb(side * r * 0.3, r * 0.8, -r * 0.05, r * 0.7, r * 0.2, phase), at.fur),
      paintFlat(foot(side * r * 0.3, r * 0.8, -r * 0.05, 0, [r * 0.3, r * 0.12, r * 0.5], phase), at.skin),
    ];
  });

  // Tronco em pé, bundudo (a sunga ocupa o terço de baixo), ombro estreito.
  const torso = uprightShell(
    [
      { y: r * 0.55, w: r * 0.7, d: r * 0.65, z: -r * 0.05 },
      { y: r * 0.85, w: r * 1.0, d: r * 0.9, z: -r * 0.1 },
      { y: r * 1.25, w: r * 0.85, d: r * 0.8, z: r * 0.05 },
      { y: r * 1.62, w: r * 0.5, d: r * 0.48, z: r * 0.2 },
    ],
    8,
    0.8,
    at.torso,
  );

  // Cabeçona, tufos e olhos balançam juntos em torno do pescoço.
  const neck: RigSpec = {
    pivot: [0, r * 1.6, r * 0.15],
    axis: 'x',
    swing: 0.14,
    freq: 2,
    attack: 0.45,
    hit: -0.55,
    pulse: 0.15,
  };
  const head = lyingShell(
    [
      { z: -r * 0.35, w: r * 0.5, h: r * 0.5, y: 0 },
      { z: -r * 0.1, w: r * 1.15, h: r * 0.95, y: r * 0.02 },
      { z: r * 0.3, w: r * 1.1, h: r * 0.9, y: 0 },
      { z: r * 0.55, w: r * 0.66, h: r * 0.56, y: -r * 0.12 },
      { z: r * 0.72, w: r * 0.46, h: r * 0.36, y: -r * 0.16 },
    ],
    8,
    0.75,
    at.head,
    at.muzzle,
  );
  head.translate(0, r * 2.0, r * 0.15);

  // Tufos brancos de orelha: leques de espeto, o direito bem maior (regra de
  // ouro do tosco).
  const tufts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const grow = side > 0 ? 1.3 : 1;
    for (const [angle, length] of [
      [0.55, 0.55],
      [1.1, 0.72],
      [1.65, 0.5],
    ] as const) {
      const spike = new THREE.ConeGeometry(r * 0.17 * grow, r * length * grow, 4);
      spike.translate(0, (r * length * grow) / 2, 0);
      spike.scale(1, 1, 0.45);
      spike.rotateZ(-side * angle);
      spike.translate(side * r * 0.5, r * 2.08, r * 0.12);
      tufts.push(spike);
    }
  }

  const leftEye: [number, number, number] = [-r * 0.3, r * 2.2, r * 0.56];
  const rightEye: [number, number, number] = [r * 0.33, r * 2.26, r * 0.52];
  const whites = [eyeball(r * 0.28, ...leftEye), eyeball(r * 0.2, ...rightEye)];
  const pupils = [
    pupil(r * 0.11, -r * 0.33, r * 2.22, r * 0.81, leftEye),
    pupil(r * 0.08, r * 0.37, r * 2.28, r * 0.7, rightEye),
  ];
  for (const part of [head, ...tufts, ...whites, ...pupils]) rig(part, neck);

  // Braços erguidos segurando o pastel roubado: sacode na corrida e DESCE no
  // bote (braços e pastel giram juntos no ombro).
  const carry: RigSpec = {
    pivot: [0, r * 1.45, 0],
    axis: 'x',
    swing: 0.16,
    freq: 2,
    idle: 0.06,
    attack: 1.1,
    hit: -0.6,
  };
  const arms = [-1, 1].map((side) => {
    const arm = paintFlat(new THREE.BoxGeometry(r * 0.15, r * 1.3, r * 0.15), at.fur);
    arm.translate(0, r * 0.65, 0);
    arm.rotateX(0.23);
    arm.rotateZ(-side * 0.16);
    arm.translate(side * r * 0.42, r * 1.45, 0);
    return rig(arm, carry);
  });
  const pastel = mapPlanarUv(
    slab(
      [
        [-0.85, -0.5],
        [0.85, -0.5],
        [0.85, 0.12],
        [0.7, 0.15],
        [0.58, 0.24],
        [0.5, 0.36],
        [0.47, 0.5],
        [-0.85, 0.5],
      ].map((point) => scaled(r, point as [number, number])),
      r * 0.2,
    ),
    at.pastel,
    0,
    2,
  );
  pastel.rotateZ(0.14);
  pastel.translate(0, r * 2.82, r * 0.32);
  rig(pastel, carry);

  // Rabo anelado em gancho, abanando de lado.
  const tail = uprightShell(
    [
      { y: 0, w: r * 0.26, d: r * 0.26, z: 0 },
      { y: r * 0.5, w: r * 0.24, d: r * 0.24, z: -r * 0.32 },
      { y: r * 1.0, w: r * 0.22, d: r * 0.22, z: -r * 0.52 },
      { y: r * 1.45, w: r * 0.22, d: r * 0.22, z: -r * 0.5 },
      { y: r * 1.8, w: r * 0.2, d: r * 0.2, z: -r * 0.28 },
      { y: r * 1.98, w: r * 0.14, d: r * 0.14, z: -r * 0.02 },
    ],
    6,
    1,
    at.tail,
  );
  tail.translate(0, r * 0.85, -r * 0.5);
  rig(tail, { pivot: [0, r * 0.85, -r * 0.5], axis: 'z', swing: 0.4, phase: 0.8, idle: 0.25, hit: 0.7 });

  return buildGroupedModel(
    [
      { material: atlasMaterial(map), parts: [torso, head, tail, ...legs, ...arms] },
      { material: atlasMaterial(map, 0.45), parts: [pastel] },
      { material: eyeWhite, parts: [...tufts.map(paintEyeWhitePlain), ...whites] },
      { material: eyeBlack, parts: pupils },
    ],
    styleOf({ gaitRate: 22, hop: 0.24, sway: 0.06, lean: 0.2, squash: 0.14, lunge: 0.7, attackRate: 2.2 }),
  );
}

/**
 * Bola de Futevôlei Possuída: bola meio murcha (rola bamba) de gomos tortos,
 * remendada com esparadrapo — o pito e a ponta solta do esparadrapo rolam
 * junto e mostram o giro. A possessão NÃO rola: olhões, sobrancelha única,
 * chifrinhos vermelhos e a dentadura. Assinaturas: esparadrapo + chifres.
 */
export function createBolaModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const { map, at } = createBolaAtlas();
  const roll: RigSpec = { pivot: [0, r, 0], axis: 'x', spin: 1 };

  const body = mapUv(new THREE.SphereGeometry(r, 10, 7), at.ball);
  body.scale(1, 0.92, 1.05);
  body.translate(0, r, 0);
  rig(body, roll);
  // Pito de encher e a ponta descolada do esparadrapo: saliências que rolam.
  const valve = paintFlat(new THREE.CylinderGeometry(r * 0.07, r * 0.1, r * 0.16, 5), at.valve);
  valve.translate(0, r * 1.0, 0);
  valve.rotateX(-2.2);
  valve.translate(0, r, 0);
  rig(valve, roll);
  const flap = paintFlat(new THREE.BoxGeometry(r * 0.3, r * 0.3, r * 0.04), at.tape);
  flap.translate(0, r * 1.12, 0);
  flap.rotateX(2.0);
  flap.rotateZ(0.5);
  flap.translate(0, r, 0);
  rig(flap, roll);

  // Chifrinhos tortos e desiguais.
  const horns = [-1, 1].map((side) => {
    const height = r * (side < 0 ? 0.5 : 0.36);
    const horn = paintFlat(new THREE.ConeGeometry(r * 0.15, height, 5), at.horn);
    horn.translate(0, height / 2, 0);
    horn.rotateZ(-side * 0.5);
    const base: [number, number, number] = [side * r * 0.42, r * 1.82, r * 0.2];
    horn.translate(...base);
    return rig(horn, { pivot: base, axis: 'z', idle: side * 0.08, hit: -side * 0.6, pulse: 0.35 });
  });

  // Sobrancelha única de raiva e a dentadura.
  const brow = paintFlat(new THREE.BoxGeometry(r * 1.0, r * 0.12, r * 0.14), at.brow);
  brow.rotateZ(0.14);
  brow.translate(0, r * 1.66, r * 0.84);
  rig(brow, { pivot: [0, r * 1.66, r * 0.84], axis: 'x', attack: 0.3, hit: -0.5, pulse: 0.2 });
  const grin = new THREE.BoxGeometry(r * 0.95, r * 0.26, r * 0.08);
  mapUv(grin, at.grin);
  grin.rotateX(0.25);
  grin.rotateZ(-0.08);
  grin.translate(0, r * 0.72, r * 0.97);
  rig(grin, { pivot: [0, r * 0.72, r * 0.97], axis: 'x', attack: -0.4, hit: 0.3, pulse: 0.35 });

  // Olhos enormes e desiguais saltados para a frente (+Z: a direção da mira).
  const leftEye: [number, number, number] = [-r * 0.34, r * 1.3, r * 0.75];
  const rightEye: [number, number, number] = [r * 0.38, r * 1.22, r * 0.78];
  return buildGroupedModel(
    [
      { material: atlasMaterial(map), parts: [body, valve, flap, brow] },
      { material: atlasMaterial(map, 0.5), parts: [...horns, grin] },
      { material: eyeWhite, parts: [eyeball(r * 0.34, ...leftEye, 7), eyeball(r * 0.26, ...rightEye, 7)] },
      {
        material: eyeBlack,
        parts: [
          pupil(r * 0.14, -r * 0.36, r * 1.3, r * 1.02, leftEye),
          pupil(r * 0.1, r * 0.41, r * 1.24, r * 1.0, rightEye),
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
 * Coco Gelado Rancoroso: cocão verde-limão cortado a facão, de carranca e
 * mãos na cintura, suando de gelado. A tampa solta ABOCANHA no bote.
 * Assinaturas: guarda-solzinho de drinque (gomos vermelho e amarelo) e
 * canudo de bala dobrado, os dois bambos.
 */
export function createCocoModel(r: number, eyeWhite: THREE.Material, eyeBlack: THREE.Material): EnemyTypeModel {
  const { map, at } = createCocoAtlas();

  // Casca: ponta embaixo, ombro largo, boca cortada reta (polpa à mostra).
  const body = uprightShell(
    [
      { y: r * 0.28, w: r * 0.7, d: r * 0.7 },
      { y: r * 0.7, w: r * 1.8, d: r * 1.65 },
      { y: r * 1.4, w: r * 2.35, d: r * 2.1 },
      { y: r * 2.05, w: r * 2.1, d: r * 1.9 },
      { y: r * 2.5, w: r * 1.45, d: r * 1.4 },
      { y: r * 2.7, w: r * 1.15, d: r * 1.1 },
    ],
    8,
    0.85,
    at.husk,
    at.top,
  );

  // Tampa solta com dobradiça atrás, entreaberta — a boca do coco.
  const hinge: [number, number, number] = [0, r * 2.72, -r * 0.5];
  const lid = mapPlanarUv(new THREE.CylinderGeometry(r * 0.6, r * 0.52, r * 0.16, 8), at.lid, 0, 2);
  lid.translate(0, r * 0.08, r * 0.5);
  lid.rotateX(-0.35);
  lid.rotateZ(0.1);
  lid.translate(...hinge);
  rig(lid, { pivot: hinge, axis: 'x', swing: 0.14, freq: 2, attack: -0.9, idle: 0.06, hit: -0.6 });

  // Guarda-solzinho de drinque espetado torto.
  const umbrellaBase: [number, number, number] = [r * 0.22, r * 2.6, r * 0.2];
  const umbrellaRig: RigSpec = {
    pivot: umbrellaBase,
    axis: 'z',
    swing: 0.2,
    freq: 2,
    phase: 0.5,
    idle: 0.12,
    hit: 0.9,
  };
  const canopy = mapUv(new THREE.ConeGeometry(r * 0.85, r * 0.34, 8), at.umbrella);
  canopy.translate(0, r * 1.3, 0);
  const stick = paintFlat(new THREE.CylinderGeometry(r * 0.035, r * 0.035, r * 1.25, 4), at.stick);
  stick.translate(0, r * 0.62, 0);
  for (const part of [canopy, stick]) {
    part.rotateZ(-0.5);
    part.rotateX(0.3);
    part.translate(...umbrellaBase);
    rig(part, umbrellaRig);
  }

  // Canudo de bala, dobrado na sanfona.
  const strawBase: [number, number, number] = [-r * 0.3, r * 2.6, r * 0.12];
  const strawRig: RigSpec = { pivot: strawBase, axis: 'z', swing: 0.22, freq: 2, idle: 0.15, hit: -0.9 };
  const strawLow = mapUv(new THREE.CylinderGeometry(r * 0.08, r * 0.08, r * 0.95, 5), at.straw);
  strawLow.translate(0, r * 0.47, 0);
  const strawTip = mapUv(new THREE.CylinderGeometry(r * 0.08, r * 0.08, r * 0.5, 5), at.straw);
  strawTip.translate(0, r * 0.22, 0);
  strawTip.rotateZ(1.15);
  strawTip.translate(0, r * 0.95, 0);
  for (const part of [strawLow, strawTip]) {
    part.rotateZ(0.3);
    part.rotateX(-0.1);
    part.translate(...strawBase);
    rig(part, strawRig);
  }

  const feet = [-1, 1].map((side) =>
    paintFlat(
      foot(side * r * 0.5, r * 0.55, 0, 0, [r * 0.52, r * 0.24, r * 0.8], side < 0 ? 0 : Math.PI),
      at.fibre,
    ),
  );

  // Mãos na cintura (rancor): bracinhos que socam no bote.
  const arms = [-1, 1].map((side) => {
    const arm = paintFlat(new THREE.BoxGeometry(r * 0.2, r * 0.8, r * 0.2), at.arm);
    arm.translate(0, -r * 0.4, 0);
    arm.rotateZ(side * 0.7);
    const shoulder: [number, number, number] = [side * r * 1.05, r * 1.75, r * 0.1];
    arm.translate(...shoulder);
    return rig(arm, {
      pivot: shoulder,
      axis: 'x',
      swing: 0.45,
      phase: side < 0 ? Math.PI : 0,
      attack: -1.3,
      hit: 0.7,
    });
  });

  // Sobrancelhas grossas caídas para o meio: o rancor lido de longe.
  const brows = [-1, 1].map((side) => {
    const brow = paintFlat(new THREE.BoxGeometry(r * 0.6, r * 0.13, r * 0.14), at.brow);
    brow.rotateZ(side * (side < 0 ? 0.45 : 0.55));
    const center: [number, number, number] = [side * r * 0.36, r * 2.14, r * 0.97];
    brow.translate(...center);
    return rig(brow, { pivot: center, axis: 'z', attack: side * 0.3, hit: -side * 0.5 });
  });

  // Olhos brancos desiguais com pupilas mínimas: o olhar fechado do rancor.
  const leftEye: [number, number, number] = [-r * 0.33, r * 1.84, r * 0.97];
  const rightEye: [number, number, number] = [r * 0.36, r * 1.9, r * 0.95];
  return buildGroupedModel(
    [
      { material: atlasMaterial(map), parts: [body, lid, ...feet, ...arms, ...brows] },
      { material: atlasMaterial(map, 0.4), parts: [canopy, stick, strawLow, strawTip] },
      { material: eyeWhite, parts: [eyeball(r * 0.27, ...leftEye, 8), eyeball(r * 0.2, ...rightEye, 8)] },
      {
        material: eyeBlack,
        parts: [
          pupil(r * 0.08, -r * 0.35, r * 1.82, r * 1.2, leftEye),
          pupil(r * 0.06, r * 0.38, r * 1.88, r * 1.12, rightEye),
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
  );
}

/**
 * Urubu de Orla: planando de asa larga, roxo-berinjela com as pontas das
 * asas brancas, pescoço comprido de cabeça PELADA rosa que varre a praia,
 * gola de pena branca e bico de gancho. Assinaturas: cabeça rosa + gola e
 * o chinelo de dedo azul pendurado num pé.
 */
export function createUrubuModel(r: number, eyeBlack: THREE.Material): EnemyTypeModel {
  const { map, at } = createUrubuAtlas();
  const flightY = r * 2.2;

  const body = lyingShell(
    [
      { z: -r * 1.0, w: r * 0.3, h: r * 0.22, y: r * 0.05 },
      { z: -r * 0.6, w: r * 0.85, h: r * 0.65, y: 0 },
      { z: -r * 0.05, w: r * 1.15, h: r * 0.9, y: 0 },
      { z: r * 0.45, w: r * 0.95, h: r * 0.8, y: r * 0.05 },
      { z: r * 0.8, w: r * 0.5, h: r * 0.5, y: r * 0.22 },
    ],
    8,
    0.8,
    at.body,
  );
  body.translate(0, flightY, 0);

  // Gola de pena branca na base do pescoço.
  const ruff = mapUv(new THREE.CylinderGeometry(r * 0.17, r * 0.46, r * 0.28, 7), at.ruff);
  ruff.rotateX(0.9);
  ruff.translate(0, flightY + r * 0.46, r * 0.7);

  // Pescoço, cabeça pelada e bico de gancho: varrem a praia atrás de farelo
  // (eixo quase vertical) e dão o bote juntos.
  const scan: RigSpec = {
    pivot: [0, flightY + r * 0.45, r * 0.75],
    axis: [0.4, 1, 0],
    swing: 0.12,
    freq: 2,
    idle: 0.3,
    attack: 0.5,
    hit: -0.6,
    pulse: 0.2,
  };
  const neck = paintFlat(new THREE.CylinderGeometry(r * 0.17, r * 0.24, r * 0.5, 5), at.neck);
  neck.rotateX(0.8);
  neck.translate(0, flightY + r * 0.62, r * 0.92);
  const head = lyingShell(
    [
      { z: 0, w: r * 0.3, h: r * 0.3, y: 0 },
      { z: r * 0.15, w: r * 0.58, h: r * 0.54, y: r * 0.02 },
      { z: r * 0.42, w: r * 0.54, h: r * 0.5, y: 0 },
      { z: r * 0.62, w: r * 0.34, h: r * 0.38, y: -r * 0.04 },
      { z: r * 0.84, w: r * 0.26, h: r * 0.3, y: -r * 0.12 },
      { z: r * 0.96, w: r * 0.1, h: r * 0.14, y: -r * 0.34 },
    ],
    6,
    0.9,
    at.head,
  );
  head.translate(0, flightY + r * 0.82, r * 1.0);
  // Olhos amarelos desiguais com pupilas saltadas (padrão da casa).
  const eyeY = flightY + r * 0.98;
  const leftEye: [number, number, number] = [-r * 0.27, eyeY, r * 1.31];
  const rightEye: [number, number, number] = [r * 0.3, eyeY + r * 0.04, r * 1.27];
  const whites = [
    paintFlat(eyeball(r * 0.17, ...leftEye), at.eye),
    paintFlat(eyeball(r * 0.23, ...rightEye), at.eye),
  ];
  const pupils = [
    pupil(r * 0.08, -r * 0.33, eyeY, r * 1.45, leftEye),
    pupil(r * 0.1, r * 0.38, eyeY + r * 0.05, r * 1.45, rightEye),
  ];
  for (const part of [neck, head, ...whites, ...pupils]) rig(part, scan);

  // Asas largas de ponta desfiada (dedos de pena): batida lenta de quem plana.
  const wingOutline: Array<[number, number]> = [
    [0, 0.45],
    [1.0, 0.62],
    [1.9, 0.52],
    [2.35, 0.3],
    [2.45, 0.05],
    [2.1, -0.02],
    [2.3, -0.22],
    [1.95, -0.27],
    [2.1, -0.5],
    [1.7, -0.47],
    [1.6, -0.72],
    [1.1, -0.62],
    [0.6, -0.72],
    [0, -0.5],
  ];
  const wings = [-1, 1].map((side) => {
    const wingSlab = mapPlanarUv(
      slab(
        wingOutline.map(([x, z]) => [side * x * r, z * r] as const),
        r * 0.08,
      ),
      at.wing,
      0,
      2,
      side < 0,
    );
    wingSlab.rotateZ(side * 0.18);
    const shoulder: [number, number, number] = [side * r * 0.3, flightY + r * 0.2, 0];
    wingSlab.translate(...shoulder);
    return rig(wingSlab, {
      pivot: shoulder,
      axis: 'z',
      swing: side * 0.42,
      idle: side * 0.1,
      attack: side * 0.45,
      hit: side * -0.8,
    });
  });

  const tail = paintFlat(
    slab(
      [
        [-0.15, 0],
        [0.15, 0],
        [0.5, -0.8],
        [0.22, -0.68],
        [0, -0.92],
        [-0.22, -0.68],
        [-0.5, -0.8],
      ].map((point) => scaled(r, point as [number, number])),
      r * 0.07,
    ),
    at.plume,
  );
  tail.rotateX(0.2);
  tail.translate(0, flightY + r * 0.08, -r * 0.8);
  rig(tail, { pivot: [0, flightY + r * 0.08, -r * 0.8], axis: 'x', swing: 0.2, phase: 1.5, hit: 0.8 });

  // Pernas penduradas; o pé esquerdo segura um chinelo de dedo quase caindo.
  const legs: THREE.BufferGeometry[] = [];
  const sandal: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const hip: [number, number, number] = [side * r * 0.4, flightY - r * 0.25, r * 0.15];
    const legRig: RigSpec = {
      pivot: hip,
      axis: 'x',
      swing: 0.3,
      phase: side < 0 ? 0 : 2.1,
      idle: 0.22,
      hit: 0.9,
    };
    const parts = [
      block(at.leg, [r * 0.09, r * 0.6, r * 0.09], [0, -r * 0.3, 0]),
      block(at.leg, [r * 0.26, r * 0.07, r * 0.36], [0, -r * 0.62, r * 0.1]),
    ];
    const worn: THREE.BufferGeometry[] = [];
    if (side < 0) {
      const sole = paintFlat(new THREE.BoxGeometry(r * 0.4, r * 0.08, r * 0.72), at.sole);
      sole.rotateX(0.35);
      sole.translate(0, -r * 0.76, r * 0.08);
      worn.push(sole, block(at.strap, [r * 0.42, r * 0.07, r * 0.08], [0, -r * 0.57, r * 0.22]));
    }
    for (const part of [...parts, ...worn]) {
      part.rotateX(0.35);
      part.translate(...hip);
      rig(part, legRig);
    }
    legs.push(...parts);
    sandal.push(...worn);
  }

  return buildGroupedModel(
    [
      { material: atlasMaterial(map), parts: [body, tail, ...legs] },
      { material: atlasMaterial(map, 0.4), parts: [...wings, ruff, neck, head, ...whites, ...sandal] },
      { material: eyeBlack, parts: pupils },
    ],
    styleOf({ gaitRate: 7, sway: 0.3, lean: 0.08, death: 'fall', center: 2.2, lunge: 0 }),
  );
}
