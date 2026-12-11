import * as THREE from 'three';
import { rig } from './enemyRig';
import type { RigSpec } from './enemyRig';
import type { EnemyTypeModel } from './enemyParts';
import { buildGroupedModel, eyeball, foot, limb, pupil, styleOf, wheel } from './enemyParts';
// Peças do passe de arte (casca de loft, atlas, asa de pena) moram com os
// modelos da Avenida — mesma receita, mesmo dia.
import { featherWing, lyingLoft, mapTo, paint, rod, atlasGlowMaterial, tailFan, uprightLoft } from './enemyModelsAvenida';
import {
  atlasDecal,
  createAbacaxiTexture,
  createCarrinhoTexture,
  createGalinhaTexture,
  createMaritacaAtlasTexture,
} from './enemyTexturesAvenidaFeira';

// ---------------------------------------------------------------------------
// Feira de Domingo
// ---------------------------------------------------------------------------

/**
 * Galinha de Quintal — de briga: corpo creme malhado de ferrugem, PESCOÇO
 * PELADO cor-de-rosa esticado para a frente (com band-aid), cabeça pequena de
 * crista enorme e caída, barbela, ESPORÃO nas duas pernas, rabo de três penas
 * preto-esverdeadas empinado e asas que abrem na bicada. Cabeça e pescoço
 * ciscam juntos.
 */
export function createGalinhaModel(
  r: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const at = (x: number, y: number, z: number): [number, number, number] => [x * r, y * r, z * r];

  // Corpo rechonchudo de traseiro empinado (galinha apressada).
  const body = lyingLoft(r, [
    [-1.2, 0.5, 0.5, 1.42],
    [-0.75, 1.5, 1.45, 1.12],
    [-0.1, 1.85, 1.75, 0.98],
    [0.55, 1.5, 1.5, 1.06],
    [0.95, 0.75, 0.75, 1.32],
  ]);

  // Pescoço, cabeça, crista, bico e olhos ciscam JUNTOS em torno do papo.
  const neckSpec: RigSpec = {
    pivot: at(0, 1.45, 0.75),
    axis: 'x',
    swing: 0.22,
    freq: 2,
    attack: 0.7,
    hit: -0.6,
  };
  const neck = mapTo(rod(r, [0, 1.3, 0.78], [0, 2.16, 1.5], 0.32, 0.2, 6), atlasDecal(0));
  const head = paint(new THREE.SphereGeometry(r * 0.42, 6, 5), 4);
  head.translate(0, r * 2.28, r * 1.6);

  // Crista de três lâminas, grande demais e caída para um lado.
  const crest = [
    { z: 1.37, height: 0.5, lean: -0.5 },
    { z: 1.62, height: 0.68, lean: -0.1 },
    { z: 1.87, height: 0.46, lean: 0.45 },
  ].map((spec) => {
    const blade = paint(new THREE.BoxGeometry(r * 0.1, r * spec.height, r * 0.3), 0);
    blade.translate(0, (r * spec.height) / 2, 0);
    blade.rotateX(spec.lean);
    blade.rotateZ(-0.35);
    blade.translate(r * 0.03, r * 2.59, r * spec.z);
    return blade;
  });
  const wattles = [-1, 1].map((side) => {
    const wattle = paint(new THREE.BoxGeometry(r * 0.14, r * (side < 0 ? 0.36 : 0.26), r * 0.12), 0);
    wattle.translate(side * r * 0.1, r * 1.91, r * 1.94);
    return wattle;
  });
  const beak = paint(new THREE.ConeGeometry(r * 0.17, r * 0.52, 5), 1);
  beak.rotateX(Math.PI / 2);
  beak.translate(0, r * 2.21, r * 2.18);

  // Olhos pela peça comum (pálpebra caída, pupila vesga, sobrancelha): o
  // laço abaixo troca o rig deles pelo do pescoço.
  const leftSocket: [number, number, number] = [-r * 0.33, r * 2.39, r * 1.8];
  const rightSocket: [number, number, number] = [r * 0.34, r * 2.35, r * 1.74];
  const leftEye = eyeball(r * 0.22, ...leftSocket);
  const rightEye = eyeball(r * 0.29, ...rightSocket);
  const leftPupil = pupil(r * 0.09, -r * 0.36, r * 2.41, r * 1.99, leftSocket);
  const rightPupil = pupil(r * 0.12, r * 0.38, r * 2.37, r * 1.99, rightSocket);

  for (const part of [neck, head, ...crest, ...wattles, beak, leftEye, rightEye, leftPupil, rightPupil]) {
    rig(part, neckSpec);
  }

  // Rabo empinado: três penas em leque, abanando no contratempo.
  const tail = [-1, 0, 1].map((fan) => {
    const feather = mapTo(new THREE.BoxGeometry(r * 0.36, r * (fan === 0 ? 1.35 : 1.05), r * 0.06), atlasDecal(2));
    feather.translate(0, (r * (fan === 0 ? 1.35 : 1.05)) / 2, 0);
    feather.rotateZ(fan * -0.5);
    feather.rotateX(-0.75);
    feather.translate(fan * r * 0.12, r * 1.5, -r * 0.95);
    return rig(feather, {
      pivot: at(0, 1.4, -0.9),
      axis: 'x',
      swing: 0.25,
      freq: 2,
      phase: Math.PI + fan * 0.5,
      idle: 0.08,
      hit: 0.7,
    });
  });

  // Asas coladas no corpo: batem no passo e ABREM na hora da bicada.
  const wings = [-1, 1].map((side) => {
    const flap = mapTo(new THREE.SphereGeometry(r * 0.64, 6, 4), atlasDecal(1));
    flap.scale(0.22, 0.8, 1.05);
    flap.translate(side * r * 0.98, r * 1.05, -r * 0.15);
    return rig(flap, {
      pivot: at(side * 0.88, 1.5, -0.15),
      axis: 'z',
      swing: side * 0.32,
      freq: 2,
      attack: side * 1.3,
      hit: side * 1.1,
      idle: side * 0.05,
    });
  });

  // Pernas finas, pés de três dedos (uma caixa chata, sem luxo) e o esporão.
  const legs: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const phase = side < 0 ? 0 : Math.PI;
    const x = side * r * 0.34;
    legs.push(paint(limb(x, r * 0.2, -r * 0.05, r * 0.6, r * 0.13, phase, { swing: 1.0 }), 1));
    legs.push(paint(foot(x, r * 0.2, -r * 0.05, -r * 0.4, [r * 0.34, r * 0.08, r * 0.44], phase, { swing: 1.0 }), 1));
    const spur = paint(new THREE.ConeGeometry(r * 0.08, r * 0.36, 4), 5);
    spur.rotateX(-Math.PI / 2 - 0.4);
    spur.translate(x, -r * 0.2, -r * 0.28);
    legs.push(rig(spur, { pivot: [x, r * 0.2, -r * 0.05], axis: 'x', swing: 1.0, phase, hit: 0.5 }));
  }

  return buildGroupedModel(
    [
      {
        material: atlasGlowMaterial(createGalinhaTexture()),
        parts: [body, neck, head, ...crest, ...wattles, beak, ...tail, ...wings, ...legs],
      },
      { material: eyeWhite, parts: [leftEye, rightEye] },
      { material: eyeBlack, parts: [leftPupil, rightPupil] },
    ],
    styleOf({ gaitRate: 21, hop: 0.12, sway: 0.1, lean: 0.14, squash: 0.12, lunge: 0.6, attackRate: 2.4, center: 1.3 }),
    r * 0.4,
  );
}

/**
 * Carrinho de Feira Desembestado: a sacola de XADREZ DE FEIRA no ferro
 * amarelo, de zíper-boca arreganhado, TRANSBORDANDO — alface, penca de
 * banana caindo pela frente, tomate e cebolinha em pé —, com uma sacolinha
 * de plástico pendurada no puxador. Duas rodas desiguais e um rodízio torto
 * na frente que GIRAM (e queimam pneu na mira). Rola, não pula.
 */
export function createCarrinhoModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const at = (x: number, y: number, z: number): [number, number, number] => [x * r, y * r, z * r];

  const bag = uprightLoft(
    r,
    [
      [0.6, 1.2, 1.3, 0],
      [1.0, 1.5, 1.6, 0],
      [1.9, 1.7, 1.8, 0.05],
      [2.25, 1.55, 1.65, 0.08],
    ],
    8,
    0.5,
  );

  // A feira transbordando: cada item chacoalha no seu tempo.
  const lettuce = mapTo(new THREE.SphereGeometry(r * 0.62, 6, 4), atlasDecal(0));
  lettuce.scale(1, 0.7, 1);
  lettuce.rotateZ(0.2);
  lettuce.translate(-r * 0.32, r * 2.42, r * 0.3);
  rig(lettuce, { pivot: at(-0.32, 2.2, 0.3), axis: 'z', swing: 0.1, freq: 2, idle: 0.07, hit: 0.5 });

  const bananas = [-1, 0, 1].map((fan) => {
    const banana = mapTo(new THREE.BoxGeometry(r * 0.2, r * 0.2, r * 0.85, 1, 1, 2), atlasDecal(2));
    // Curva de banana: o meio sobe.
    const position = banana.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(position.getZ(i)) < r * 0.1) position.setY(i, position.getY(i) + r * 0.12);
    }
    banana.translate(0, 0, r * 0.42);
    banana.rotateX(0.45);
    banana.rotateY(fan * 0.32);
    banana.translate(r * (0.42 + fan * 0.04), r * 2.4, r * 0.3);
    return rig(banana, { pivot: at(0.42, 2.35, 0.3), axis: 'x', swing: 0.14, freq: 2, phase: fan, hit: -0.7 });
  });

  const tomatoes = [
    [0.4, 2.42, -0.25, 0.24],
    [0.02, 2.5, -0.12, 0.2],
  ].map(([x, y, z, size]) => {
    const tomato = paint(new THREE.SphereGeometry(r * size!, 5, 4), 5);
    tomato.translate(r * x!, r * y!, r * z!);
    return tomato;
  });

  const chives = [
    { x: -0.35, z: -0.5, height: 1.5, lean: 0.25 },
    { x: -0.12, z: -0.6, height: 1.25, lean: -0.1 },
    { x: -0.55, z: -0.35, height: 1.1, lean: 0.5 },
  ].map((spec, index) => {
    const chive = paint(new THREE.ConeGeometry(r * 0.09, r * spec.height, 4), 7);
    chive.translate(0, (r * spec.height) / 2, 0);
    chive.rotateZ(spec.lean);
    chive.rotateX(-0.25);
    chive.translate(r * spec.x, r * 2.2, r * spec.z);
    return rig(chive, {
      pivot: at(spec.x, 2.2, spec.z),
      axis: 'z',
      swing: 0.2,
      freq: 2,
      phase: index * 1.4,
      idle: 0.14,
      hit: index % 2 === 0 ? 0.8 : -0.8,
    });
  });

  // Ferro amarelo: dois montantes tortos e o puxador, bambos.
  const frameSpec = { pivot: at(0, 0.9, -0.9), axis: 'x', idle: 0.04, hit: 0.45, attack: -0.25 } as const;
  const frame = [
    paint(rod(r, [-0.6, 0.6, -0.8], [-0.62, 3.05, -1.3], 0.08, 0.08), 0),
    paint(rod(r, [0.6, 0.6, -0.8], [0.62, 2.9, -1.3], 0.08, 0.08), 0),
    paint(rod(r, [-0.75, 3.07, -1.3], [0.75, 2.88, -1.3], 0.1, 0.1), 0),
  ].map((piece) => rig(piece, frameSpec));
  const axle = paint(rod(r, [-0.9, 0.42, -0.5], [0.9, 0.36, -0.5], 0.07, 0.07), 0);
  const fork = paint(rod(r, [0, 0.7, 0.55], [0.06, 0.26, 0.78], 0.08, 0.06), 0);

  // Sacolinha de plástico pendurada no puxador: o pêndulo do carrinho.
  const sack = mapTo(new THREE.BoxGeometry(r * 0.55, r * 0.75, r * 0.34), atlasDecal(1));
  const sackPosition = sack.getAttribute('position');
  for (let i = 0; i < sackPosition.count; i++) {
    if (sackPosition.getY(i) > 0) sackPosition.setXYZ(i, sackPosition.getX(i) * 0.3, sackPosition.getY(i), sackPosition.getZ(i) * 0.4);
  }
  sack.translate(r * 0.3, r * 2.58, -r * 1.42);
  rig(sack, { pivot: at(0.3, 2.96, -1.32), axis: 'x', swing: 0.5, phase: 0.8, idle: 0.2, hit: 1.1, attack: 0.6 });

  // Rodas desiguais + rodízio dianteiro menor e torto (o culpado do desembesto).
  const casterRadius = r * 0.26;
  const wheels: THREE.BufferGeometry[] = [paint(wheel(casterRadius, r * 0.18, r * 0.06, r * 0.8, 1, 0.22), 1)];
  for (const side of [-1, 1]) {
    const radius = r * (side < 0 ? 0.46 : 0.37);
    const spin = casterRadius / radius;
    wheels.push(paint(wheel(radius, r * 0.2, side * r * 0.95, -r * 0.5, spin), 1));
    // Calota amarela: sem ela o giro de um pneu preto não se lê.
    const hub = paint(new THREE.BoxGeometry(r * 0.08, radius * 1.5, radius * 0.5), 0);
    hub.translate(side * r * 1.08, radius, -r * 0.5);
    wheels.push(rig(hub, { pivot: [side * r * 1.08, radius, -r * 0.5], axis: 'x', spin }));
  }

  const leftEye = at(-0.4, 1.95, 0.9);
  const rightEye = at(0.42, 2.02, 0.92);
  return buildGroupedModel(
    [
      {
        material: atlasGlowMaterial(createCarrinhoTexture()),
        parts: [bag, lettuce, ...bananas, ...tomatoes, ...chives, ...frame, axle, fork, sack, ...wheels],
      },
      { material: eyeWhite, parts: [eyeball(r * 0.3, ...leftEye, 8), eyeball(r * 0.22, ...rightEye, 8)] },
      {
        material: eyeBlack,
        parts: [
          pupil(r * 0.12, -r * 0.42, r * 1.97, r * 1.15, leftEye),
          pupil(r * 0.09, r * 0.44, r * 2.04, r * 1.1, rightEye),
        ],
      },
    ],
    styleOf({
      gaitRate: moveSpeed / casterRadius,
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
 * Abacaxi Casca-Grossa: pera dourada de losangos sobre dois pés chatos que
 * marcham pesado, com o ÓCULOS ESCURO torto escorregado para baixo dos olhos
 * bravos, sorriso de dente de ouro pintado, coroa de folhas desgrenhada, e a
 * PLACA DE FEIRA de cartolina neon ("3 POR 10") fincada nas costas,
 * balançando. Bracinhos de folha sobem para o tapa.
 */
export function createAbacaxiModel(
  r: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const at = (x: number, y: number, z: number): [number, number, number] => [x * r, y * r, z * r];

  // Corpo de pera gorda (tanque parrudo).
  const body = uprightLoft(r, [
    [0.1, 0.9, 0.9, 0],
    [0.5, 1.75, 1.7, 0],
    [1.3, 2.05, 1.95, 0],
    [2.1, 1.75, 1.7, 0],
    [2.65, 1.2, 1.15, 0],
    [2.9, 0.7, 0.7, 0],
  ]);

  // Coroa: lâminas tortas desiguais, cada folha balançando no seu tempo.
  const leafSpecs = [
    { x: 0, z: 0, lean: 0.05, tilt: 0, h: 1.5 },
    { x: 0.26, z: 0.08, lean: -0.55, tilt: 0.1, h: 1.15 },
    { x: -0.28, z: 0.05, lean: 0.6, tilt: 0.15, h: 1.25 },
    { x: 0.08, z: 0.28, lean: -0.15, tilt: 0.6, h: 1.0 },
    { x: -0.08, z: -0.28, lean: 0.2, tilt: -0.55, h: 1.3 },
    { x: 0.3, z: -0.2, lean: -0.9, tilt: -0.3, h: 0.95 },
    { x: -0.32, z: -0.18, lean: 1.0, tilt: -0.2, h: 0.9 },
  ] as const;
  const leaves = leafSpecs.map((spec, index) => {
    const leaf = mapTo(new THREE.ConeGeometry(r * 0.24, r * spec.h, 4), atlasDecal(2));
    leaf.scale(1, 1, 0.4);
    leaf.translate(0, (r * spec.h) / 2, 0);
    leaf.rotateZ(spec.lean);
    leaf.rotateX(spec.tilt);
    leaf.translate(r * spec.x, r * 2.82, r * spec.z);
    return rig(leaf, {
      pivot: at(spec.x, 2.82, spec.z),
      axis: 'z',
      swing: 0.2,
      freq: 2,
      phase: index * 1.3,
      idle: 0.12,
      hit: index % 2 === 0 ? 0.7 : -0.7,
    });
  });

  const arms = [-1, 1].map((side) => {
    const arm = mapTo(new THREE.ConeGeometry(r * 0.19, r * 0.9, 4), atlasDecal(2));
    arm.rotateZ(Math.PI);
    arm.translate(side * r * 1.08, r * 1.3, r * 0.1);
    return rig(arm, {
      pivot: at(side * 1.0, 1.72, 0.1),
      axis: 'x',
      swing: 0.5,
      phase: side < 0 ? Math.PI : 0,
      attack: -2.4,
      hit: 0.9,
    });
  });

  const feet = [-1, 1].map((side) =>
    paint(foot(side * r * 0.45, r * 0.45, 0, -r * 0.22, [r * 0.46, r * 0.24, r * 0.7], side < 0 ? 0 : Math.PI), 4),
  );

  // Óculos escuro torto, escorregado para o "nariz": pula no tranco de dano.
  const shadesSpec = {
    pivot: at(0, 1.8, 0.9),
    axis: 'z',
    swing: 0.05,
    freq: 2,
    idle: 0.03,
    attack: -0.14,
    hit: 0.5,
  } as const;
  const shades: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const lens = mapTo(new THREE.BoxGeometry(r * 0.66, r * 0.44, r * 0.1), atlasDecal(3));
    lens.translate(side * r * 0.38, 0, 0);
    shades.push(lens);
  }
  shades.push(paint(new THREE.BoxGeometry(r * 0.2, r * 0.09, r * 0.08), 2));
  for (const piece of shades) {
    piece.rotateZ(0.13);
    piece.translate(0, r * 1.8, r * 0.97);
  }
  shades.push(
    paint(rod(r, [-0.7, 1.72, 0.95], [-0.98, 1.84, 0.1], 0.04, 0.04), 2),
    paint(rod(r, [0.7, 1.9, 0.95], [0.98, 1.98, 0.1], 0.04, 0.04), 2),
  );
  for (const piece of shades) rig(piece, shadesSpec);

  // Placa de feira fincada nas costas: cartolina neon num sarrafo.
  const signSpec = { pivot: at(-0.85, 1.9, -0.5), axis: 'x', swing: 0.1, freq: 2, idle: 0.06, hit: 0.7 } as const;
  const stick = paint(rod(r, [-0.85, 1.9, -0.5], [-1.4, 3.1, -0.7], 0.06, 0.06), 5);
  const board = mapTo(new THREE.BoxGeometry(r * 1.6, r * 0.8, r * 0.05), atlasDecal(0, 2));
  board.rotateX(-0.3);
  board.rotateZ(0.16);
  board.translate(-r * 1.45, r * 3.3, -r * 0.68);
  const sign = [stick, board].map((piece) => rig(piece, signSpec));

  // Olhos bravos por cima do óculos: brancos desiguais, pupilas apertadas.
  const leftEye = at(-0.32, 2.3, 0.68);
  const rightEye = at(0.34, 2.38, 0.66);
  return buildGroupedModel(
    [
      { material: atlasGlowMaterial(createAbacaxiTexture()), parts: [body, ...leaves, ...arms, ...feet, ...shades, ...sign] },
      { material: eyeWhite, parts: [eyeball(r * 0.28, ...leftEye, 8), eyeball(r * 0.21, ...rightEye, 8)] },
      {
        material: eyeBlack,
        parts: [
          pupil(r * 0.085, -r * 0.34, r * 2.3, r * 0.92, leftEye),
          pupil(r * 0.07, r * 0.36, r * 2.38, r * 0.84, rightEye),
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
 * Maritaca Tagarela: verde-limão de cara amarela e ombro vermelho, cabeçuda,
 * com a CRISTA BAGUNÇADA de quem acabou de brigar no fio, bico laranja em
 * gancho com a mandíbula MATRAQUEANDO sem parar, asa de ponta azul batendo
 * rápido, rabo comprido e MEIO MAMÃO roubado da banca pendurado nas patas.
 */
export function createMaritacaModel(r: number, eyeBlack: THREE.Material): EnemyTypeModel {
  const fy = 2.2;
  const flightY = r * fy;
  const at = (x: number, y: number, z: number): [number, number, number] => [x * r, y * r, z * r];

  const body = lyingLoft(r, [
    [-1.0, 0.4, 0.3, fy],
    [-0.55, 1.0, 0.85, fy],
    [0, 1.3, 1.1, fy],
    [0.55, 1.15, 1.05, fy + 0.1],
    [0.9, 0.8, 0.8, fy + 0.3],
  ]);

  // Cabeçona: amarela no cocuruto, verde embaixo (pedaço da frente do atlas).
  const head = mapTo(new THREE.SphereGeometry(r * 0.54, 6, 5), [0, 1 - 30 / 128, 1, 1 - 2 / 128]);
  head.translate(0, flightY + r * 0.64, r * 1.0);

  // Bico curvo: cone para a frente + gancho para baixo; a mandíbula matraqueia.
  const beakTop = paint(new THREE.ConeGeometry(r * 0.2, r * 0.5, 5), 0);
  beakTop.rotateX(Math.PI / 2);
  beakTop.translate(0, flightY + r * 0.62, r * 1.6);
  const beakHook = paint(new THREE.ConeGeometry(r * 0.12, r * 0.32, 5), 0);
  beakHook.rotateX(Math.PI);
  beakHook.translate(0, flightY + r * 0.46, r * 1.78);
  const jawSpec = {
    pivot: at(0, fy + 0.42, 1.36),
    axis: 'x',
    swing: 0.35,
    freq: 3,
    attack: 0.5,
    hit: 0.7,
  } as const;
  const jaw = paint(new THREE.BoxGeometry(r * 0.24, r * 0.08, r * 0.36), 0);
  jaw.translate(0, flightY + r * 0.32, r * 1.52);
  const tongue = paint(new THREE.BoxGeometry(r * 0.12, r * 0.05, r * 0.28), 3);
  tongue.translate(0, flightY + r * 0.39, r * 1.52);
  // A boca aberta de base: a receita soma o vai-e-vem em cima.
  for (const piece of [jaw, tongue]) {
    piece.translate(0, -(flightY + r * 0.42), -r * 1.36);
    piece.rotateX(0.4);
    piece.translate(0, flightY + r * 0.42, r * 1.36);
    rig(piece, jawSpec);
  }

  // Crista bagunçada: espetos amarelos e vermelhos, cada um para um lado.
  const crestSpecs = [
    { z: 1.25, lean: 0.9, side: 0.2, h: 0.5, color: 2 },
    { z: 1.1, lean: 0.4, side: -0.5, h: 0.75, color: 1 },
    { z: 0.95, lean: -0.1, side: 0.45, h: 0.9, color: 2 },
    { z: 0.8, lean: -0.5, side: -0.2, h: 0.8, color: 1 },
    { z: 0.68, lean: -0.95, side: 0.6, h: 0.6, color: 2 },
    { z: 0.6, lean: -1.3, side: -0.4, h: 0.5, color: 1 },
  ] as const;
  const crest = crestSpecs.map((spec, index) => {
    const spike = paint(new THREE.ConeGeometry(r * 0.11, r * spec.h, 3), spec.color);
    spike.translate(0, (r * spec.h) / 2, 0);
    spike.rotateZ(spec.side);
    spike.rotateX(spec.lean);
    spike.translate(0, flightY + r * 1.08, r * spec.z);
    return rig(spike, {
      pivot: at(0, fy + 1.08, spec.z),
      axis: 'x',
      swing: 0.25,
      freq: 2,
      phase: index * 1.1,
      idle: 0.2,
      hit: -0.9,
    });
  });

  const wings = [-1, 1].map((side) =>
    featherWing(r, side, [side * 0.5, fy + 0.28, 0.05], 1.8, 0.95, 0.22, 0.85, atlasDecal(0)),
  );

  // Cauda longa de maritaca: uma pena comprida e duas menores abertas.
  const tailSpec = { pivot: at(0, fy + 0.08, -0.85), axis: 'x', swing: 0.3, phase: 1.5, hit: 0.8 } as const;
  const tail = [
    { yaw: 0, length: 1.7, root: 0.42, tip: 0.2 },
    { yaw: 0.32, length: 1.15, root: 0.2, tip: 0.1 },
    { yaw: -0.36, length: 1.0, root: 0.2, tip: 0.1 },
  ].map((spec) => {
    const feather = tailFan(r, spec.root, spec.tip, spec.length, atlasDecal(1));
    feather.rotateX(-0.18);
    feather.rotateY(spec.yaw);
    feather.translate(0, flightY + r * 0.08, -r * 0.85);
    return rig(feather, tailSpec);
  });

  // Meio mamão nas patas, com o corte virado para a frente: balança no voo.
  const lootSpec = { pivot: at(0, fy - 0.42, 0.15), axis: 'x', swing: 0.3, freq: 2, idle: 0.16, hit: 0.9 } as const;
  const papaya = lyingLoft(
    r,
    [
      [-0.62, 0.2, 0.14, 0],
      [-0.35, 0.64, 0.3, 0],
      [0.22, 0.7, 0.32, 0],
      [0.58, 0.3, 0.16, 0],
    ],
    6,
    0.9,
    atlasDecal(2),
  );
  papaya.rotateY(Math.PI / 2 + 0.15);
  papaya.rotateX(0.75);
  papaya.translate(0, flightY - r * 1.0, r * 0.38);
  const loot = [
    papaya,
    paint(rod(r, [-0.24, fy - 0.42, 0.12], [-0.28, fy - 0.9, 0.32], 0.06, 0.06), 0),
    paint(rod(r, [0.24, fy - 0.42, 0.12], [0.28, fy - 0.9, 0.32], 0.06, 0.06), 0),
  ].map((piece) => rig(piece, lootSpec));

  // Olhos de anel branco, desiguais, com pupila miúda de doida.
  const leftEye = at(-0.38, fy + 0.78, 1.26);
  const rightEye = at(0.38, fy + 0.75, 1.2);
  return buildGroupedModel(
    [
      {
        material: atlasGlowMaterial(createMaritacaAtlasTexture()),
        parts: [
          body,
          head,
          beakTop,
          beakHook,
          jaw,
          tongue,
          ...crest,
          ...wings,
          ...tail,
          ...loot,
          paint(eyeball(r * 0.2, ...leftEye), 7),
          paint(eyeball(r * 0.27, ...rightEye), 7),
        ],
      },
      {
        material: eyeBlack,
        parts: [
          pupil(r * 0.07, -r * 0.42, flightY + r * 0.8, r * 1.42, leftEye),
          pupil(r * 0.09, r * 0.45, flightY + r * 0.77, r * 1.42, rightEye),
        ],
      },
    ],
    styleOf({ gaitRate: 23, sway: 0.24, lean: 0.12, death: 'fall', center: 2.2, lunge: 0 }),
  );
}
