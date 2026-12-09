import * as THREE from 'three';
import { rig } from './enemyRig';
import type { EnemyTypeModel } from './enemyParts';
import { buildGroupedModel, eyeball, foot, limb, rigged, styleOf } from './enemyParts';
import type { UvRect } from './enemyTexturesAvenidaFeira';
import {
  ATLAS_BODY,
  atlasDecal,
  atlasSwatch,
  createBritadeiraTexture,
  createConeRevoltadoTexture,
  createPomboTexture,
  createRatoTexture,
} from './enemyTexturesAvenidaFeira';
import type { LoftSection } from './loft';
import { createLoft } from './loft';
import { applyVertexSnap } from './retro';

// ---------------------------------------------------------------------------
// Peças do passe de arte de 2026-12-07 (a receita da capivara na horda):
// casca de loft facetada, UM atlas por tipo (corpo + decalques + amostras de
// cor — ver enemyTexturesAvenidaFeira.ts) e, com ele, um material só para o
// corpo inteiro. Usadas também por enemyModelsFeira.ts.
// ---------------------------------------------------------------------------

/**
 * Material do atlas: facetado e com BRILHO PRÓPRIO na cor da tinta (o mapa
 * emissivo é o próprio atlas) — é o que segura a cor no entardecer sem gastar
 * um material por detalhe.
 */
export function atlasGlowMaterial(map: THREE.Texture, glow = 0.24): THREE.Material {
  return rigged(
    applyVertexSnap(
      new THREE.MeshLambertMaterial({
        map,
        emissive: 0xffffff,
        emissiveMap: map,
        emissiveIntensity: glow,
        flatShading: true,
      }),
    ),
  );
}

/** Encaixa os UVs (0..1) da peça num retângulo do atlas. */
export function mapTo<T extends THREE.BufferGeometry>(geometry: T, rect: UvRect, flipU = false, flipV = false): T {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = flipU ? 1 - uv.getX(i) : uv.getX(i);
    const v = flipV ? 1 - uv.getY(i) : uv.getY(i);
    uv.setXY(i, rect[0] + u * (rect[2] - rect[0]), rect[1] + v * (rect[3] - rect[1]));
  }
  return geometry;
}

/** Pinta a peça inteira com uma amostra de cor chapada do atlas. */
export function paint<T extends THREE.BufferGeometry>(geometry: T, swatch: number): T {
  const [u, v] = atlasSwatch(swatch);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  return geometry;
}

/**
 * Casca DEITADA (frente em +Z). Linhas em unidades de raio: [z, largura,
 * altura, y do centro]. Diferente do loft cru, o v acompanha o COMPRIMENTO
 * (não o índice da seção): a tinta do atlas cai onde a planta diz.
 */
export function lyingLoft(
  r: number,
  rows: ReadonlyArray<readonly [number, number, number, number]>,
  sides = 8,
  squareness = 0.85,
  rect: UvRect = ATLAS_BODY,
): THREE.BufferGeometry {
  const sections: LoftSection[] = rows.map(([z, w, h, y]) => ({ z: z * r, w: w * r, h: h * r, y: y * r }));
  const geometry = createLoft(sections, sides, squareness);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const start = sections[0]!.z;
  const length = sections[sections.length - 1]!.z - start;
  // Só os anéis: as tampas (vértices seguintes) ficam com o UV planar do loft.
  const ringVertices = sections.length * (sides + 1);
  for (let i = 0; i < ringVertices; i++) uv.setY(i, (position.getZ(i) - start) / length);
  return mapTo(geometry, rect);
}

/**
 * Casca EM PÉ. Linhas em unidades de raio: [altura, largura, profundidade,
 * avanço para a frente]. A cara do atlas (x≈96) fica virada para +Z.
 */
export function uprightLoft(
  r: number,
  rows: ReadonlyArray<readonly [number, number, number, number]>,
  sides = 8,
  squareness = 0.85,
  rect: UvRect = ATLAS_BODY,
): THREE.BufferGeometry {
  const geometry = lyingLoft(
    r,
    rows.map(([height, width, depth, forward]) => [height, width, depth, -forward] as const),
    sides,
    squareness,
    rect,
  );
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Vareta facetada de um ponto a outro (unidades de raio): fio, rabo, perna. */
export function rod(
  r: number,
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  radiusFrom: number,
  radiusTo: number,
  sides = 4,
): THREE.BufferGeometry {
  const start = new THREE.Vector3(...from).multiplyScalar(r);
  const direction = new THREE.Vector3(...to).multiplyScalar(r).sub(start);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(radiusTo * r, radiusFrom * r, length, sides);
  geometry.translate(0, length / 2, 0);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize()));
  geometry.translate(start.x, start.y, start.z);
  return geometry;
}

/**
 * Asa de pena (substitui a tábua): afina e varre para trás rumo à ponta, com
 * a raiz no ombro. Bate em torno do ombro; as duas sobem juntas. `side` -1 esquerda, +1 direita.
 */
export function featherWing(
  r: number,
  side: number,
  root: readonly [number, number, number],
  span: number,
  depth: number,
  dihedral: number,
  flap: number,
  decal: UvRect,
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(r * span, r * 0.09, r * depth, 3, 1, 1);
  mapTo(box, decal, side < 0);
  const position = box.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    // t: 0 na raiz, 1 na ponta.
    const t = (side * position.getX(i)) / (r * span) + 0.5;
    position.setXYZ(
      i,
      side * t * r * span,
      position.getY(i) - t * t * r * 0.12,
      position.getZ(i) * (1 - 0.55 * t) - t * t * r * depth * 0.45,
    );
  }
  box.rotateZ(side * dihedral);
  box.translate(root[0] * r, root[1] * r, root[2] * r);
  return rig(box, {
    pivot: [root[0] * r, root[1] * r, root[2] * r],
    axis: 'z',
    swing: side * flap,
    attack: side * 0.45,
    hit: side * -0.8,
  });
}

/**
 * Tábua que abre em leque para trás (rabo de ave): raiz na origem, ponta em
 * -Z. No decalque, a base (v = 0) é a ponta do rabo.
 */
export function tailFan(
  r: number,
  rootWidth: number,
  tipWidth: number,
  length: number,
  decal: UvRect,
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, r * 0.07, r * length);
  mapTo(box, decal, false, true);
  const position = box.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const t = 0.5 - position.getZ(i) / (r * length);
    position.setX(i, position.getX(i) * r * (rootWidth + (tipWidth - rootWidth) * t));
    position.setZ(i, position.getZ(i) - (r * length) / 2);
  }
  return box;
}

// ---------------------------------------------------------------------------
// Avenida em Obras
// ---------------------------------------------------------------------------

/**
 * Cone Revoltado: cone de PONTA TORTA (já foi atropelado — a marca do pneu
 * está nas costas) de FAIXA NA TESTA feita de fita zebrada, com as duas
 * pontas esvoaçando atrás; boca rangendo pintada, sobrancelha fechada,
 * bracinhos de luva branca que sobem para o golpe e pezinhos que arrastam.
 */
export function createConeModel(r: number, eyeWhite: THREE.Material, eyeBlack: THREE.Material): EnemyTypeModel {
  const at = (x: number, y: number, z: number): [number, number, number] => [x * r, y * r, z * r];

  const body = uprightLoft(r, [
    [0.3, 1.8, 1.8, 0],
    [0.6, 1.5, 1.5, 0],
    [1.2, 1.04, 1.04, 0.02],
    [1.8, 0.62, 0.62, 0.08],
    [2.2, 0.38, 0.38, 0.2],
    [2.5, 0.13, 0.13, 0.44],
  ]);
  // Sapata quadrada do cone, fora do esquadro.
  const flange = paint(new THREE.BoxGeometry(r * 1.85, r * 0.16, r * 1.85), 4);
  flange.rotateY(0.14);
  flange.translate(0, r * 0.26, 0);

  const feet = [-1, 1].map((side) =>
    paint(foot(side * r * 0.4, r * 0.6, r * 0.2, 0, [r * 0.38, r * 0.18, r * 0.62], side < 0 ? 0 : Math.PI), 0),
  );

  // Bracinhos saindo da lateral, com luva branca de obra: balançam no passo e
  // sobem juntos no bote.
  const arms: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const spec = {
      pivot: at(side * 0.55, 1.25, 0.05),
      axis: 'x',
      swing: 0.7,
      phase: side < 0 ? Math.PI : 0,
      attack: -2.3,
      hit: 1.1,
    } as const;
    const arm = paint(new THREE.BoxGeometry(r * 0.15, r * 0.6, r * 0.15), 0);
    arm.rotateZ(side * 0.5);
    arm.translate(side * r * 0.72, r * 0.98, r * 0.05);
    const glove = paint(new THREE.BoxGeometry(r * 0.3, r * 0.28, r * 0.3), 3);
    glove.rotateZ(side * 0.5);
    glove.translate(side * r * 0.9, r * 0.66, r * 0.05);
    arms.push(rig(arm, spec), rig(glove, spec));
  }

  // Sobrancelhas em V: a cara fechada lê-se de longe.
  const brows = [-1, 1].map((side) => {
    const brow = paint(new THREE.BoxGeometry(r * 0.36, r * 0.09, r * 0.1), 2);
    brow.rotateZ(side * -0.5);
    brow.translate(side * r * 0.2, r * 1.77, r * 0.4);
    return rig(brow, { pivot: at(side * 0.2, 1.77, 0.4), axis: 'z', attack: side * -0.3 });
  });

  // Faixa de testa de fita zebrada, caída para a frente (reforça a carranca),
  // com nó atrás e duas pontas soltas que esvoaçam.
  const band = mapTo(new THREE.CylinderGeometry(r * 0.3, r * 0.37, r * 0.22, 8, 1, true), atlasDecal(0));
  band.rotateX(0.32);
  band.translate(0, r * 1.98, r * 0.12);
  const knot = paint(new THREE.BoxGeometry(r * 0.2, r * 0.18, r * 0.16), 1);
  knot.translate(0, r * 2.08, r * -0.22);
  const bandTails = [-1, 1].map((side) => {
    const tail = mapTo(new THREE.BoxGeometry(r * 0.2, r * 0.04, r * (side < 0 ? 0.95 : 0.7)), atlasDecal(0));
    tail.translate(0, 0, r * (side < 0 ? -0.475 : -0.35));
    tail.rotateX(side < 0 ? 0.35 : 0.6);
    tail.rotateY(side * -0.4);
    tail.translate(0, r * 2.08, r * -0.26);
    return rig(tail, {
      pivot: at(0, 2.08, -0.26),
      axis: 'x',
      swing: 0.3,
      freq: 2,
      phase: side < 0 ? 0 : 1.4,
      idle: 0.22,
      hit: -1.0,
      attack: 0.5,
    });
  });

  const leftEye = at(-0.21, 1.52, 0.38);
  const rightEye = at(0.2, 1.56, 0.37);
  return buildGroupedModel(
    [
      {
        material: atlasGlowMaterial(createConeRevoltadoTexture()),
        parts: [body, flange, ...feet, ...arms, ...brows, band, knot, ...bandTails],
      },
      { material: eyeWhite, parts: [eyeball(r * 0.22, ...leftEye), eyeball(r * 0.16, ...rightEye)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.09, -r * 0.22, r * 1.52, r * 0.58, 5, leftEye),
          eyeball(r * 0.065, r * 0.21, r * 1.56, r * 0.52, 5, rightEye),
        ],
      },
    ],
    styleOf({ gaitRate: 13, hop: 0.16, sway: 0.13, squash: 0.12, center: 1.1 }),
  );
}

/**
 * Rato de Entulho: pera lilás de traseiro gordo e focinho pontudo, com uma
 * TAMPINHA DE GARRAFA de capacete (que abre feito tampa quando apanha),
 * orelhonas cor-de-rosa desiguais (uma mordida), dentões amarelos, rabo
 * quebrado em zigue-zague com esparadrapo e quatro patinhas rosa em trote.
 */
export function createRatoModel(r: number, eyeWhite: THREE.Material, eyeBlack: THREE.Material): EnemyTypeModel {
  const at = (x: number, y: number, z: number): [number, number, number] => [x * r, y * r, z * r];

  const body = lyingLoft(r, [
    [-1.3, 0.6, 0.55, 0.62],
    [-0.9, 1.55, 1.25, 0.74],
    [-0.2, 1.45, 1.12, 0.68],
    [0.5, 1.05, 0.85, 0.6],
    [1.1, 0.7, 0.6, 0.52],
    [1.75, 0.2, 0.2, 0.42],
  ]);

  const nose = paint(new THREE.SphereGeometry(r * 0.15, 5, 4), 1);
  nose.translate(0, r * 0.44, r * 1.78);
  // Dentões amarelos, um comprido e um lascado para o lado.
  const leftTooth = paint(new THREE.BoxGeometry(r * 0.13, r * 0.3, r * 0.06), 3);
  leftTooth.rotateZ(0.12);
  leftTooth.translate(-r * 0.07, r * 0.22, r * 1.55);
  const rightTooth = paint(new THREE.BoxGeometry(r * 0.12, r * 0.2, r * 0.06), 3);
  rightTooth.rotateZ(-0.3);
  rightTooth.translate(r * 0.08, r * 0.26, r * 1.55);

  // Orelhonas de disco, desiguais (regra de ouro do tosco), abanando.
  const ears = [-1, 1].map((side) => {
    const radius = side < 0 ? 0.52 : 0.66;
    const y = side < 0 ? 1.2 : 1.36;
    const ear = mapTo(new THREE.CylinderGeometry(r * radius, r * radius, r * 0.09, 7), atlasDecal(1), side > 0);
    ear.rotateX(Math.PI / 2);
    ear.rotateY(side * 0.35);
    ear.translate(side * r * 0.68, r * y, r * 0.3);
    return rig(ear, {
      pivot: at(side * 0.5, 0.85, 0.3),
      axis: 'x',
      swing: 0.16,
      freq: 2,
      phase: side < 0 ? 0 : 1.3,
      idle: 0.12,
      hit: -0.8,
    });
  });

  // Capacete de tampinha: saia serrilhada + tampo com o desenho. Balança no
  // trote e ABRE para trás no tranco de dano.
  const capSpec = {
    pivot: at(0, 0.98, 0.34),
    axis: 'x',
    swing: 0.12,
    freq: 2,
    idle: 0.06,
    attack: 0.3,
    hit: -1.2,
  } as const;
  const capSide = paint(new THREE.CylinderGeometry(r * 0.4, r * 0.5, r * 0.2, 10, 1, true), 7);
  const capTop = mapTo(new THREE.CircleGeometry(r * 0.4, 10), atlasDecal(0));
  capTop.rotateX(-Math.PI / 2);
  capTop.translate(0, r * 0.1, 0);
  const cap = [capSide, capTop].map((piece) => {
    piece.rotateZ(0.16);
    piece.rotateX(0.12);
    piece.translate(0, r * 1.06, r * 0.74);
    return rig(piece, capSpec);
  });

  // Rabo quebrado em dois lugares, subindo de teimoso e chicoteando.
  const tailSpec = { pivot: at(0, 0.6, -1.15), axis: 'y', swing: 0.45, phase: 1, idle: 0.25, hit: 0.7 } as const;
  const tail = [
    paint(rod(r, [0, 0.62, -1.2], [0.28, 1.05, -2.1], 0.15, 0.11), 0),
    paint(rod(r, [0.28, 1.05, -2.1], [-0.25, 0.8, -2.95], 0.11, 0.08), 0),
    paint(rod(r, [-0.25, 0.8, -2.95], [0.12, 1.3, -3.45], 0.08, 0.03), 0),
  ];
  const tape = paint(new THREE.BoxGeometry(r * 0.3, r * 0.3, r * 0.3), 6);
  tape.rotateY(0.5);
  tape.translate(r * 0.28, r * 1.05, r * -2.1);
  for (const piece of [...tail, tape]) rig(piece, tailSpec);

  // Patinhas rosa em diagonal (trote): dianteira esquerda com traseira direita.
  const legs = [
    limb(-r * 0.55, r * 0.2, r * 0.75, r * 0.44, r * 0.2, 0),
    limb(r * 0.55, r * 0.2, r * 0.75, r * 0.44, r * 0.2, Math.PI, { attack: -1.4 }),
    limb(-r * 0.6, r * 0.2, -r * 0.7, r * 0.44, r * 0.22, Math.PI),
    limb(r * 0.6, r * 0.2, -r * 0.7, r * 0.44, r * 0.22, 0),
  ].map((leg) => paint(leg, 0));

  const leftEye = at(-0.36, 0.8, 1.08);
  const rightEye = at(0.4, 0.86, 1.02);
  return buildGroupedModel(
    [
      {
        material: atlasGlowMaterial(createRatoTexture()),
        parts: [body, nose, leftTooth, rightTooth, ...ears, ...cap, ...tail, tape, ...legs],
      },
      { material: eyeWhite, parts: [eyeball(r * 0.27, ...leftEye), eyeball(r * 0.2, ...rightEye)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.11, -r * 0.39, r * 0.82, r * 1.31, 5, leftEye),
          eyeball(r * 0.08, r * 0.43, r * 0.88, r * 1.2, 5, rightEye),
        ],
      },
    ],
    styleOf({ gaitRate: 24, hop: 0.08, sway: 0.05, squash: 0.1, lunge: 0.65, attackRate: 2.4, center: 0.7 }),
    r * 0.24,
  );
}

/**
 * Britadeira Desgovernada: carcaça amarela de cabeçote inchado e saia
 * zebrada, boca de grade pintada, bico que MARTELA o chão (pula de pogo),
 * manoplas zebradas tortas que sacodem e sobem para golpear — e a gambiarra:
 * arrasta a EXTENSÃO LARANJA com o benjamim na ponta, tem um FIO DESENCAPADO
 * soltando faísca no cocuruto e um adesivo de coração colado em cima.
 */
export function createBritadeiraModel(
  r: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const at = (x: number, y: number, z: number): [number, number, number] => [x * r, y * r, z * r];

  // Bico: ponta fina no chão, engrossando até a carcaça; entra e sai dela.
  const bit = paint(new THREE.CylinderGeometry(r * 0.24, r * 0.08, r * 0.95, 6), 0);
  bit.translate(0, r * 0.475, 0);
  rig(bit, { slide: [0, r * 0.2, 0], freq: 2, slidePhase: 1.2 });
  const collar = paint(new THREE.CylinderGeometry(r * 0.36, r * 0.3, r * 0.16, 6), 7);
  collar.translate(0, r * 0.84, 0);

  const casing = uprightLoft(
    r,
    [
      [0.8, 0.7, 0.6, 0],
      [1.05, 1.15, 0.9, 0],
      [1.9, 1.25, 1.0, 0],
      [2.3, 1.55, 1.2, 0.04],
      [2.8, 1.45, 1.1, 0.04],
      [2.96, 1.1, 0.85, 0.02],
    ],
    8,
    0.5,
  );

  // Manoplas tortas (uma mais baixa que a outra, de propósito): os braços.
  const handles: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const y = side < 0 ? 2.64 : 2.5;
    const spec = {
      pivot: at(side * 0.6, y, 0),
      axis: 'z',
      swing: 0.22,
      freq: 2,
      phase: side < 0 ? 0 : 1.6,
      attack: side * 0.95,
      hit: side * -0.7,
    } as const;
    const bar = paint(rod(r, [side * 0.55, y, 0], [side * 1.2, y + 0.06, 0], 0.09, 0.09), 0);
    const grip = mapTo(new THREE.CylinderGeometry(r * 0.17, r * 0.17, r * 0.55, 6), atlasDecal(1));
    grip.rotateZ(Math.PI / 2 - side * 0.1);
    grip.translate(side * r * 1.42, (y + 0.08) * r, 0);
    handles.push(rig(bar, spec), rig(grip, spec));
  }

  // Adesivo de coração no cocuruto e botão vermelho de emergência.
  const sticker = mapTo(new THREE.PlaneGeometry(r * 0.8, r * 0.8), atlasDecal(0));
  sticker.rotateX(-Math.PI / 2);
  sticker.rotateY(0.35);
  sticker.translate(r * 0.1, r * 2.99, r * -0.02);
  const button = paint(new THREE.CylinderGeometry(r * 0.13, r * 0.15, r * 0.14, 6), 4);
  button.rotateX(Math.PI / 2);
  button.translate(r * 0.42, r * 2.02, r * 0.56);

  // Extensão laranja arrastada no chão, com o benjamim na ponta: chicoteia.
  const cordSpec = { pivot: at(0.2, 1.25, -0.45), axis: 'y', swing: 0.3, phase: 1, idle: 0.18, hit: 0.6 } as const;
  const cordPath: Array<[number, number, number]> = [
    [0.2, 1.25, -0.45],
    [0.32, 0.3, -1.05],
    [-0.3, 0.1, -1.65],
    [0.25, 0.1, -2.25],
    [-0.08, 0.1, -2.75],
  ];
  const cord: THREE.BufferGeometry[] = [];
  for (let i = 1; i < cordPath.length; i++) cord.push(paint(rod(r, cordPath[i - 1]!, cordPath[i]!, 0.075, 0.075), 2));
  const plug = paint(new THREE.BoxGeometry(r * 0.34, r * 0.2, r * 0.34), 3);
  plug.rotateY(0.5);
  plug.translate(r * -0.12, r * 0.1, r * -2.9);
  cord.push(plug);
  for (const piece of cord) rig(piece, cordSpec);

  // Fio desencapado no cocuruto: laranja, ponta de cobre e a faísca.
  const wireSpec = {
    pivot: at(-0.45, 2.85, -0.2),
    axis: 'z',
    swing: 0.3,
    freq: 2,
    idle: 0.3,
    attack: -0.5,
    hit: 0.9,
  } as const;
  const spark = paint(new THREE.SphereGeometry(r * 0.17, 4, 2), 5);
  spark.scale(1, 1.5, 1);
  spark.translate(r * -0.78, r * 3.72, r * -0.3);
  const wire = [
    paint(rod(r, [-0.45, 2.85, -0.2], [-0.85, 3.3, -0.32], 0.07, 0.06), 2),
    paint(rod(r, [-0.85, 3.3, -0.32], [-0.78, 3.6, -0.3], 0.04, 0.03), 6),
    spark,
  ].map((piece) => rig(piece, wireSpec));

  const leftEye = at(-0.32, 2.36, 0.56);
  const rightEye = at(0.34, 2.46, 0.58);
  return buildGroupedModel(
    [
      {
        material: atlasGlowMaterial(createBritadeiraTexture()),
        parts: [casing, bit, collar, ...handles, sticker, button, ...cord, ...wire],
      },
      { material: eyeWhite, parts: [eyeball(r * 0.3, ...leftEye, 8), eyeball(r * 0.22, ...rightEye, 8)] },
      {
        material: eyeBlack,
        parts: [
          eyeball(r * 0.12, -r * 0.34, r * 2.38, r * 0.81, 5, leftEye),
          eyeball(r * 0.1, r * 0.36, r * 2.48, r * 0.76, 5, rightEye),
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
 * Pombo de Obra: pombo azul de peito estufado e papo furta-cor que voa reto e
 * nunca vira, batendo asa de pena (com as duas barras escuras), levando um
 * PÃO FRANCÊS atravessado no bico e uma ANILHA rosa na perna boa — a outra é
 * cotoco, como todo pombo de cidade. A cabeça vai e vem no ritmo do voo. A
 * altura de voo está na própria geometria.
 */
export function createPomboModel(r: number, eyeBlack: THREE.Material): EnemyTypeModel {
  const fy = 2.2;
  const flightY = r * fy;
  const at = (x: number, y: number, z: number): [number, number, number] => [x * r, y * r, z * r];

  const body = lyingLoft(r, [
    [-1.15, 0.45, 0.3, fy + 0.05],
    [-0.7, 1.15, 0.9, fy],
    [0, 1.5, 1.25, fy - 0.03],
    [0.6, 1.25, 1.15, fy + 0.08],
    [1.0, 0.7, 0.7, fy + 0.36],
  ]);

  // Cabeça, bico, pão e olhos vão e vêm JUNTOS (o cacoete do pombo).
  const bob = { slide: [0, 0, r * 0.16], freq: 2 } as const;
  const head = paint(new THREE.SphereGeometry(r * 0.45, 6, 5), 5);
  head.translate(0, flightY + r * 0.68, r * 1.08);
  const beak = paint(new THREE.ConeGeometry(r * 0.12, r * 0.4, 5), 0);
  beak.rotateX(Math.PI / 2);
  beak.translate(0, flightY + r * 0.6, r * 1.6);
  const cere = paint(new THREE.BoxGeometry(r * 0.2, r * 0.1, r * 0.14), 7);
  cere.translate(0, flightY + r * 0.7, r * 1.48);
  // Pão francês atravessado no bico: a barra dourada que se vê de cima.
  const bread = lyingLoft(
    r,
    [
      [-0.66, 0.07, 0.06, 0],
      [-0.4, 0.4, 0.34, 0],
      [0.35, 0.44, 0.36, 0],
      [0.66, 0.08, 0.07, 0],
    ],
    6,
    0.9,
    atlasDecal(1),
  );
  bread.rotateY(Math.PI / 2 + 0.18);
  bread.rotateZ(0.12);
  bread.translate(0, flightY + r * 0.56, r * 1.82);
  for (const piece of [head, beak, cere, bread]) rig(piece, bob);

  const wings = [-1, 1].map((side) =>
    featherWing(r, side, [side * 0.55, fy + 0.3, 0.05], 1.8, 1.0, 0.22, 0.75, atlasDecal(0)),
  );

  const tail = tailFan(r, 0.45, 0.95, 0.85, atlasDecal(2));
  tail.rotateX(-0.25);
  tail.translate(0, flightY + r * 0.1, -r * 0.95);
  rig(tail, { pivot: at(0, fy + 0.1, -0.95), axis: 'x', swing: 0.25, phase: 1.5, hit: 0.8 });

  // Pernas penduradas: a esquerda com a anilha, a direita é cotoco.
  const leftLegSpec = { pivot: at(-0.28, fy - 0.45, -0.1), axis: 'x', swing: 0.4, freq: 2, idle: 0.18, hit: 0.9 } as const;
  const leftLeg = [
    paint(rod(r, [-0.28, fy - 0.45, -0.1], [-0.32, fy - 1.1, -0.3], 0.06, 0.05), 0),
    paint(rod(r, [-0.3, fy - 0.72, -0.18], [-0.31, fy - 0.9, -0.24], 0.13, 0.13, 6), 1),
  ];
  const claw = paint(new THREE.BoxGeometry(r * 0.3, r * 0.06, r * 0.36), 0);
  claw.translate(-r * 0.32, flightY - r * 1.12, -r * 0.2);
  leftLeg.push(claw);
  for (const piece of leftLeg) rig(piece, leftLegSpec);
  const rightLegSpec = {
    pivot: at(0.28, fy - 0.45, -0.1),
    axis: 'x',
    swing: 0.4,
    freq: 2,
    phase: 1.7,
    idle: 0.18,
    hit: 0.9,
  } as const;
  const stumpEnd = paint(new THREE.SphereGeometry(r * 0.11, 5, 4), 6);
  stumpEnd.translate(r * 0.3, flightY - r * 0.84, -r * 0.22);
  const rightLeg = [paint(rod(r, [0.28, fy - 0.45, -0.1], [0.3, fy - 0.82, -0.22], 0.06, 0.06), 0), stumpEnd];
  for (const piece of rightLeg) rig(piece, rightLegSpec);

  // Olhos alaranjados desiguais (GDD: "olho alaranjado"); pupilas saltadas.
  const leftEye = at(-0.33, fy + 0.76, 1.22);
  const rightEye = at(0.33, fy + 0.73, 1.16);
  const bobEye = (eye: THREE.BufferGeometry, center: readonly [number, number, number]): THREE.BufferGeometry =>
    rig(eye, { pivot: center, pulse: 0.55, ...bob });
  return buildGroupedModel(
    [
      {
        material: atlasGlowMaterial(createPomboTexture()),
        parts: [
          body,
          head,
          beak,
          cere,
          bread,
          ...wings,
          tail,
          ...leftLeg,
          ...rightLeg,
          bobEye(paint(eyeball(r * 0.18, ...leftEye), 0), leftEye),
          bobEye(paint(eyeball(r * 0.24, ...rightEye), 0), rightEye),
        ],
      },
      {
        material: eyeBlack,
        parts: [
          bobEye(eyeball(r * 0.08, -r * 0.37, flightY + r * 0.78, r * 1.36, 5, leftEye), leftEye),
          bobEye(eyeball(r * 0.1, r * 0.39, flightY + r * 0.75, r * 1.34, 5, rightEye), rightEye),
        ],
      },
    ],
    styleOf({ gaitRate: 17, sway: 0.2, lean: 0.1, death: 'fall', center: 2.2, lunge: 0 }),
  );
}
