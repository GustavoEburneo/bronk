import * as THREE from 'three';
import { rig } from './enemyRig';
import type { RigSpec } from './enemyRig';
import type { EnemyTypeModel } from './enemyParts';
import { buildGroupedModel, styleOf, vehicleEyes } from './enemyParts';
import { block, atlasMaterial, lyingShell, slab, uprightShell } from './enemyModelsRio';
import type { AtlasRegion } from './enemyTexturesRioChefes';
import {
  createBetoneiraAtlas,
  createCarroOvoAtlas,
  createTrioAtlas,
  mapBoxUv,
  mapPlanarUv,
  mapUv,
  paintFlat,
} from './enemyTexturesRioChefes';

// ---------------------------------------------------------------------------
// Chefes (passe de arte 2026-12-07 — mesma receita da capivara; as peças de
// casca/chapa/atlas moram em enemyModelsRio.ts e enemyTexturesRioChefes.ts)
// ---------------------------------------------------------------------------

type Point = readonly [number, number, number];

/**
 * Roda de pneu pintado (a calota torta do atlas mostra o giro) + travessa
 * saltada. Gira no próprio eixo conforme a fase (fase = distância / raio).
 */
function tire(
  radius: number,
  width: number,
  x: number,
  z: number,
  face: AtlasRegion,
  lug: AtlasRegion,
): THREE.BufferGeometry[] {
  const tyre = mapPlanarUv(new THREE.CylinderGeometry(radius, radius, width, 10).rotateZ(Math.PI / 2), face, 2, 1);
  const bar = paintFlat(new THREE.BoxGeometry(width * 1.2, radius * 0.36, radius * 1.1), lug);
  return [tyre, bar].map((part) => {
    part.translate(x, radius, z);
    return rig(part, { pivot: [x, radius, z], axis: 'x', spin: 1 });
  });
}

/** Barra fina de `from` a `to` (cabo, mastro torto, varal). */
function bar(tint: AtlasRegion, from: Point, to: Point, thick: number): THREE.BufferGeometry {
  const delta = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const box = paintFlat(new THREE.BoxGeometry(thick, thick, delta.length()), tint);
  box.lookAt(delta);
  box.translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2);
  return box;
}

/** Escorrido em relevo: cone de ponta para baixo pendurado em `top`. */
function stalactite(region: AtlasRegion, top: Point, radius: number, length: number): THREE.BufferGeometry {
  const cone = mapUv(new THREE.ConeGeometry(radius, length, 5), region);
  cone.rotateX(Math.PI);
  cone.translate(top[0], top[1] - length / 2, top[2]);
  return cone;
}

/**
 * CHEFE da Avenida — Betoneira Desgovernada: cabine amarelo-ouro cabeçuda
 * tremendo com o motor, grade de dentes, capacete de obra torto no teto e
 * giroflex; o tambor PICHADO de faixa em espiral roda no eixo inclinado e
 * derrama CONCRETO — escorre pela boca, pela bica e pelo para-brisa. Atrás,
 * frase de para-choque pintada à mão. Dimensões derivadas do raio.
 */
export function createBetoneiraModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const { map, at } = createBetoneiraAtlas();
  const rumble: RigSpec = { slide: [0, r * 0.012, 0], freq: 5 };

  const chassis = block(at.chassis, [r * 1.15, r * 0.2, r * 2.3], [0, r * 0.45, -r * 0.1]);

  // Cabine: mais larga em cima e avançada (cabeçuda), para-brisa na tampa.
  const cab = lyingShell(
    [
      { z: r * 0.32, w: r * 1.2, h: r * 0.8, y: 0 },
      { z: r * 0.55, w: r * 1.34, h: r * 0.96, y: r * 0.03 },
      { z: r * 0.92, w: r * 1.4, h: r * 1.02, y: r * 0.05 },
      { z: r * 1.06, w: r * 1.26, h: r * 0.86, y: 0 },
    ],
    8,
    0.4,
    at.cab,
    at.cabFront,
  );
  cab.translate(0, r * 0.98, 0);
  rig(cab, rumble);

  const bumper = mapBoxUv(new THREE.BoxGeometry(r * 1.5, r * 0.24, r * 0.16), { pz: at.bumper }, at.chassis);
  bumper.rotateZ(-0.05);
  bumper.translate(0, r * 0.48, r * 1.13);
  rig(bumper, { pivot: [-r * 0.7, r * 0.48, r * 1.13], axis: 'z', idle: 0.015, hit: 0.2 });
  const lamps = [-1, 1].map((side) =>
    rig(block(at.lamp, [r * 0.2, r * 0.13, r * 0.07], [side * r * 0.5, r * 0.68, r * 1.07]), rumble),
  );

  // Capacete de obra torto em cima do teto: quica com a marcha, voa no tranco.
  const hatBase: Point = [r * 0.36, r * 1.5, r * 0.62];
  const hatRig: RigSpec = { pivot: hatBase, axis: 'z', swing: 0.1, freq: 2, idle: 0.05, hit: 0.6 };
  const hat = [
    paintFlat(new THREE.SphereGeometry(r * 0.3, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), at.hat),
    paintFlat(new THREE.CylinderGeometry(r * 0.38, r * 0.38, r * 0.05, 8), at.hat).translate(0, r * 0.02, r * 0.1),
    block(at.hatStripe, [r * 0.09, r * 0.08, r * 0.56], [0, r * 0.28, 0]),
  ].map((part) => {
    part.rotateZ(0.22);
    part.rotateX(0.1);
    part.translate(...hatBase);
    return rig(part, hatRig);
  });

  // Giroflex laranja girando.
  const beaconAt: Point = [-r * 0.42, r * 1.6, r * 0.62];
  const beacon = [
    paintFlat(new THREE.CylinderGeometry(r * 0.09, r * 0.12, r * 0.18, 6), at.beacon),
    paintFlat(new THREE.BoxGeometry(r * 0.36, r * 0.06, r * 0.09), at.lamp),
  ].map((part) => {
    part.translate(...beaconAt);
    return rig(part, { pivot: beaconAt, axis: 'y', spin: 2.5, pulse: 0.6 });
  });

  // Escapamento em pé tremendo, com a tampinha batendo.
  const exhaust = rig(
    paintFlat(new THREE.CylinderGeometry(r * 0.07, r * 0.07, r * 1.0, 6), at.steel).translate(
      r * 0.76,
      r * 1.3,
      r * 0.25,
    ),
    rumble,
  );
  const exhaustCap = block(at.chassis, [r * 0.2, r * 0.03, r * 0.2], [r * 0.76, r * 1.82, r * 0.25]);
  rig(exhaustCap, { pivot: [r * 0.76, r * 1.82, r * 0.15], axis: 'x', swing: 0.5, freq: 3, idle: 0.2, hit: 0.9 });

  // Retrovisores-orelha.
  const mirrors = [-1, 1].map((side) =>
    rig(block(at.chassis, [r * 0.07, r * 0.32, r * 0.22], [side * r * 0.82, r * 1.2, r * 0.95]), {
      pivot: [side * r * 0.7, r * 1.2, r * 0.95],
      axis: 'y',
      idle: side * 0.12,
      hit: side * 0.7,
    }),
  );

  // Tambor: casca bojuda com a boca para trás e para cima. Tambor e pás
  // giram juntos em torno do eixo inclinado.
  const tilt = 0.28;
  const drumCenter: Point = [0, r * 1.25, -r * 0.38];
  const drumRig: RigSpec = {
    pivot: drumCenter,
    axis: [0, -Math.sin(tilt), Math.cos(tilt)],
    spin: 1.6,
  };
  const drum = lyingShell(
    [
      { z: -r * 0.85, w: r * 0.55, h: r * 0.55, y: 0 },
      { z: -r * 0.7, w: r * 0.72, h: r * 0.72, y: 0 },
      { z: -r * 0.25, w: r * 1.32, h: r * 1.32, y: 0 },
      { z: r * 0.2, w: r * 1.44, h: r * 1.44, y: 0 },
      { z: r * 0.55, w: r * 1.1, h: r * 1.1, y: 0 },
      { z: r * 0.72, w: r * 0.6, h: r * 0.6, y: 0 },
    ],
    10,
    1,
    at.drum,
    undefined,
    at.drumMouth,
  );
  // Pás na casca do tambor: sem elas o giro de um bojo liso não aparece.
  const blades: THREE.BufferGeometry[] = [];
  for (let n = 0; n < 3; n++) {
    const angle = (n / 3) * Math.PI * 2;
    const blade = paintFlat(new THREE.BoxGeometry(r * 0.12, r * 0.1, r * 0.95), at.blade);
    blade.translate(0, r * 0.7, -r * 0.02);
    blade.rotateZ(angle);
    blades.push(blade);
  }
  for (const part of [drum, ...blades]) {
    part.rotateX(tilt);
    part.translate(...drumCenter);
    rig(part, drumRig);
  }

  // Bica com concreto e os escorridos: pingam na marcha e esticam no tranco.
  const chute = mapBoxUv(new THREE.BoxGeometry(r * 0.36, r * 0.08, r * 0.62), { py: at.concrete }, at.steel);
  chute.rotateX(-0.8);
  chute.translate(0, r * 1.02, -r * 1.46);
  rig(chute, { pivot: [0, r * 1.22, -r * 1.27], axis: 'x', idle: 0.08, hit: 0.5 });
  const drips: THREE.BufferGeometry[] = [];
  const dripSpots: ReadonlyArray<readonly [number, number, number, number, number]> = [
    // x, y, z, raio, comprimento — boca do tambor…
    [-0.18, 1.24, -1.25, 0.09, 0.36],
    [0.2, 1.26, -1.24, 0.08, 0.28],
    [0.02, 0.84, -1.66, 0.1, 0.42],
    // …e a frente do teto, por cima do para-brisa.
    [-0.56, 1.5, 1.08, 0.1, 0.42],
    [-0.02, 1.52, 1.1, 0.12, 0.6],
    [0.12, 1.5, 1.08, 0.08, 0.26],
    [0.55, 1.5, 1.08, 0.09, 0.32],
  ];
  dripSpots.forEach(([x, y, z, radius, length], i) => {
    const top: Point = [x * r, y * r, z * r];
    drips.push(
      rig(stalactite(at.concrete, top, radius * r, length * r), {
        pivot: top,
        axis: 'x',
        slide: [0, -r * 0.04, 0],
        freq: 2,
        slidePhase: i * 1.7,
        idle: 0.05,
        phase: i,
        hit: 0.5,
        pulse: 0.5,
      }),
    );
  });
  // Poça no teto (de onde escorre o para-brisa) e a gota que nunca cai.
  const roofBlob = mapUv(new THREE.SphereGeometry(r * 0.3, 6, 4), at.concrete);
  roofBlob.scale(1.9, 0.35, 1.0);
  roofBlob.translate(-r * 0.05, r * 1.52, r * 0.84);
  rig(roofBlob, rumble);
  const drop = mapUv(new THREE.SphereGeometry(r * 0.1, 5, 4), at.concrete);
  drop.translate(0.02 * r, r * 0.32, -r * 1.66);
  rig(drop, { slide: [0, -r * 0.12, 0], freq: 2, slidePhase: 0.6 });

  // Frase de para-choque na traseira.
  const phrase = mapBoxUv(new THREE.BoxGeometry(r * 1.02, r * 0.26, r * 0.06), { nz: at.phrase }, at.chassis);
  phrase.rotateZ(0.04);
  phrase.translate(0, r * 0.5, -r * 1.36);
  rig(phrase, { pivot: [0, r * 0.63, -r * 1.36], axis: 'x', swing: 0.08, freq: 2, hit: -0.5 });

  // Seis rodas: eixo dianteiro e truque traseiro.
  const wheelRadius = r * 0.3;
  const wheels = [0.72, -0.5, -1.02].flatMap((z) =>
    [-1, 1].flatMap((side) => tire(wheelRadius, r * 0.22, side * r * 0.62, z * r, at.wheel, at.cabPaint)),
  );

  const eyes = vehicleEyes(r, r * 1.14, r * 1.07);
  return buildGroupedModel(
    [
      {
        material: atlasMaterial(map),
        parts: [
          chassis,
          cab,
          bumper,
          drum,
          ...blades,
          chute,
          ...drips,
          roofBlob,
          drop,
          phrase,
          exhaust,
          exhaustCap,
          ...mirrors,
          ...wheels,
        ],
      },
      { material: atlasMaterial(map, 0.5), parts: [...lamps, ...hat, ...beacon] },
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
 * CHEFE da Feira — Carro do Ovo: lata velha creme enferrujada com a porta de
 * outra cor e o capô no primer (com um ovo estalado). No teto, o megafone
 * listrado torto varrendo o bairro (e INCHANDO na mira) e a placa "OLHA O
 * OVO!"; na caçamba, a pilha de bandejas bamba com os ovos pulando; nas
 * laterais, a faixa "OVO 30 POR 10" pintada à mão.
 */
export function createCarroOvoModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const { map, at } = createCarroOvoAtlas();

  // Lataria: capô caído na frente, caçamba atrás; grade e lanternas nas tampas.
  const body = lyingShell(
    [
      { z: -r * 0.98, w: r * 1.0, h: r * 0.34, y: r * 0.04 },
      { z: -r * 0.9, w: r * 1.18, h: r * 0.46, y: r * 0.02 },
      { z: -r * 0.2, w: r * 1.24, h: r * 0.5, y: 0 },
      { z: r * 0.45, w: r * 1.2, h: r * 0.48, y: -r * 0.01 },
      { z: r * 0.88, w: r * 1.12, h: r * 0.4, y: -r * 0.05 },
      { z: r * 1.0, w: r * 1.0, h: r * 0.32, y: -r * 0.08 },
    ],
    8,
    0.4,
    at.body,
    at.front,
    at.rear,
  );
  body.translate(0, r * 0.6, 0);

  // Cabine afunilada, vidros em volta e o teto visto de cima.
  const cabin = uprightShell(
    [
      { y: r * 0.8, w: r * 1.1, d: r * 1.0, z: r * 0.05 },
      { y: r * 1.28, w: r * 0.9, d: r * 0.72, z: 0 },
    ],
    8,
    0.4,
    at.cabin,
    at.roof,
  );

  // Megafone torto no teto (a voz que acorda o bairro).
  const megaBase: Point = [r * 0.3, r * 1.34, r * 0.1];
  const megaRig: RigSpec = { pivot: megaBase, axis: 'y', idle: 0.3, pulse: 0.7, hit: 0.4 };
  const mega = lyingShell(
    [
      { z: -r * 0.32, w: r * 0.16, h: r * 0.16, y: 0 },
      { z: -r * 0.12, w: r * 0.2, h: r * 0.2, y: 0 },
      { z: r * 0.12, w: r * 0.3, h: r * 0.3, y: 0 },
      { z: r * 0.42, w: r * 0.62, h: r * 0.62, y: 0 },
      { z: r * 0.5, w: r * 0.72, h: r * 0.72, y: 0 },
    ],
    8,
    1,
    at.mega,
    at.megaMouth,
  );
  mega.rotateX(-0.12);
  mega.rotateY(0.5);
  mega.rotateZ(0.14);
  mega.translate(megaBase[0], r * 1.72, megaBase[2] + r * 0.08);
  rig(mega, megaRig);
  const megaPole = rig(bar(at.dark, megaBase, [megaBase[0] - r * 0.04, r * 1.7, megaBase[2]], r * 0.07), megaRig);

  // Placa de madeira no fundo do teto, virada para a frente.
  const signHinge: Point = [-r * 0.2, r * 1.3, -r * 0.3];
  const sign = mapBoxUv(new THREE.BoxGeometry(r * 0.9, r * 0.34, r * 0.05), { pz: at.sign, nz: at.sign }, at.wood);
  sign.translate(0, r * 0.4, 0);
  const signParts = [
    sign,
    block(at.wood, [r * 0.06, r * 0.3, r * 0.04], [-r * 0.3, r * 0.14, -r * 0.03]),
    block(at.wood, [r * 0.06, r * 0.3, r * 0.04], [r * 0.3, r * 0.14, -r * 0.03]),
  ].map((part) => {
    part.rotateZ(-0.07);
    part.rotateX(-0.3);
    part.translate(...signHinge);
    return rig(part, { pivot: signHinge, axis: 'x', swing: 0.07, freq: 2, idle: 0.05, hit: -0.6 });
  });

  // Pilha de bandejas na caçamba: quanto mais alta, mais balança.
  const stackBase: Point = [0, r * 0.85, -r * 0.72];
  const traySides = { px: at.traySide, nx: at.traySide, pz: at.traySide, nz: at.traySide, py: at.trayTop };
  const jitter = [0.02, -0.05, 0.04, -0.02, 0.06, -0.04];
  const trays = jitter.map((offset, i) => {
    const tray = mapBoxUv(new THREE.BoxGeometry(r * 0.86, r * 0.1, r * 0.6), traySides, at.wood);
    tray.rotateY(offset * 3);
    tray.translate(offset * r, stackBase[1] + r * (0.05 + i * 0.1), stackBase[2]);
    return rig(tray, {
      pivot: stackBase,
      axis: 'z',
      swing: 0.022 * (i + 1),
      phase: 0.5,
      idle: 0.008 * (i + 1),
      hit: -0.05 * (i + 1),
    });
  });
  // Ovos soltos em cima, pulando.
  const eggs: THREE.BufferGeometry[] = [];
  for (let n = 0; n < 5; n++) {
    const x = r * (-0.3 + (n % 3) * 0.28);
    const z = stackBase[2] + r * (n < 3 ? 0.14 : -0.14);
    const y = stackBase[1] + r * 0.72;
    const egg = paintFlat(new THREE.SphereGeometry(r * 0.11, 5, 4), n === 3 ? at.eggTan : at.egg);
    egg.scale(1, 1.3, 1);
    egg.translate(x, y, z);
    eggs.push(
      rig(egg, { pivot: [x, y, z], slide: [0, r * 0.09, 0], freq: 0.5, slidePhase: n * 1.9, pulse: 0.3 }),
    );
  }
  // Ovo estalado no capô (a gema acende).
  const friedWhite = paintFlat(new THREE.CylinderGeometry(r * 0.2, r * 0.23, r * 0.03, 7), at.egg);
  friedWhite.rotateX(0.2);
  friedWhite.translate(-r * 0.3, r * 0.83, r * 0.62);
  const yolk = paintFlat(new THREE.SphereGeometry(r * 0.09, 5, 4), at.yolk);
  yolk.scale(1, 0.6, 1);
  yolk.translate(-r * 0.3, r * 0.86, r * 0.62);

  // Faixas laterais pintadas à mão, presas só por cima.
  const banners = [-1, 1].map((side) => {
    const banner = mapBoxUv(
      new THREE.BoxGeometry(r * 0.03, r * 0.36, r * 1.05),
      side > 0 ? { px: at.banner } : { nx: at.banner },
      at.paint,
    );
    banner.rotateX(side * 0.05);
    banner.translate(side * r * 0.645, r * 0.72, -r * 0.38);
    return rig(banner, {
      pivot: [side * r * 0.645, r * 0.9, -r * 0.38],
      axis: 'z',
      swing: side * 0.1,
      freq: 2,
      idle: side * 0.04,
      hit: -side * 0.5,
    });
  });

  // Para-choque pendurado de um lado só.
  const bumper = block(at.chrome, [r * 1.2, r * 0.1, r * 0.1], [r * 0.6, 0, 0]);
  bumper.rotateZ(-0.12);
  bumper.translate(-r * 0.6, r * 0.42, r * 1.03);
  rig(bumper, { pivot: [-r * 0.6, r * 0.42, r * 1.03], axis: 'z', swing: 0.06, freq: 3, idle: 0.03, hit: -0.3 });

  // Antena de arame com fitinha.
  const antennaBase: Point = [-r * 0.42, r * 1.26, -r * 0.1];
  const antennaRig: RigSpec = { pivot: antennaBase, axis: 'x', swing: 0.3, freq: 2, idle: 0.15, hit: 0.9 };
  const antenna = [
    bar(at.dark, antennaBase, [-r * 0.46, r * 2.1, -r * 0.2], r * 0.03),
    block(at.rope, [r * 0.03, r * 0.14, r * 0.3], [-r * 0.46, r * 2.02, -r * 0.37]),
  ].map((part) => rig(part, antennaRig));

  const wheelRadius = r * 0.26;
  const wheels = [-1, 1].flatMap((side) =>
    [-1, 1].flatMap((end) =>
      tire(
        wheelRadius,
        r * 0.18,
        side * r * 0.6,
        end * r * 0.62,
        side < 0 && end > 0 ? at.wheelBare : at.wheelCap,
        side < 0 && end > 0 ? at.dark : at.chrome,
      ),
    ),
  );

  const eyes = vehicleEyes(r, r * 0.8, r * 0.9);
  return buildGroupedModel(
    [
      {
        material: atlasMaterial(map),
        parts: [body, cabin, megaPole, ...signParts, ...trays, friedWhite, ...banners, bumper, ...antenna, ...wheels],
      },
      { material: atlasMaterial(map, 0.45), parts: [mega, ...eggs, yolk] },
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

/** Serpentina: fita ondulada saindo de x = 0, deitada (lê-se de cima). */
function ribbon(length: number, width: number, waves: number): THREE.BufferGeometry {
  const steps = waves * 2;
  const top: Array<[number, number]> = [];
  const bottom: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * length;
    const z = (i % 2 === 0 ? -1 : 1) * width * 0.9 * Math.min(1, i);
    top.push([x, z + width / 2]);
    bottom.unshift([x, z - width / 2]);
  }
  return slab([...top, ...bottom], width * 0.25);
}

/**
 * CHEFE do Rio — Trio Elétrico Sem Freio: caminhão-palco que pula no grave.
 * PAREDÃO de caixas nas laterais e na frente, com os cones batendo no ritmo;
 * em cima, palco com a faixa do bloco de guarda-corpo, treliça de LUZES
 * coloridas varrendo, varal de lâmpadas, globo espelhado, duas cornetas e
 * SERPENTINA voando para todo lado.
 */
export function createTrioModel(
  r: number,
  moveSpeed: number,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const { map, at } = createTrioAtlas();
  const party = [at.pink, at.yellow, at.cyan, at.lime, at.orange, at.white];

  // Baú com o paredão pintado, saia de bandeirinha e a cabine boquiaberta.
  const trailer = mapBoxUv(
    new THREE.BoxGeometry(r * 1.15, r * 0.85, r * 1.55),
    { px: at.panel, nx: at.panel, pz: at.stack, nz: at.stack },
    at.purple,
  );
  trailer.translate(0, r * 0.95, -r * 0.3);
  const skirt = mapBoxUv(new THREE.BoxGeometry(r * 1.2, r * 0.24, r * 2.1), { px: at.skirt, nx: at.skirt }, at.dark);
  skirt.translate(0, r * 0.44, -r * 0.1);
  const cab = lyingShell(
    [
      { z: r * 0.48, w: r * 1.1, h: r * 0.75, y: 0 },
      { z: r * 0.8, w: r * 1.16, h: r * 0.82, y: 0 },
      { z: r * 1.05, w: r * 1.1, h: r * 0.7, y: -r * 0.03 },
      { z: r * 1.16, w: r * 1.0, h: r * 0.52, y: -r * 0.08 },
    ],
    8,
    0.4,
    at.cab,
    at.cabFront,
  );
  cab.translate(0, r * 0.72, 0);
  const bumper = block(at.chrome, [r * 1.2, r * 0.14, r * 0.12], [0, r * 0.4, r * 1.18]);

  // Cones em relevo batendo para fora no ritmo (4 batidas por volta de fase):
  // 3 por lateral, em cima das caixonas pintadas, e 2 na frente, sobre a cabine.
  const cones: THREE.BufferGeometry[] = [];
  const speaker = (radius: number, at3: Point, out: Point, phase: number): void => {
    const cone = mapPlanarUv(new THREE.CylinderGeometry(radius * 0.8, radius, r * 0.08, 8), at.cone, 0, 2);
    if (out[0] !== 0) cone.rotateZ(-Math.sign(out[0]) * (Math.PI / 2));
    else cone.rotateX(Math.PI / 2);
    cone.translate(...at3);
    cones.push(
      rig(cone, {
        pivot: at3,
        slide: [out[0] * r * 0.05, 0, out[2] * r * 0.05],
        freq: 4,
        slidePhase: phase,
        pulse: 0.35,
      }),
    );
  };
  for (const side of [-1, 1]) {
    [0.21, -0.3, -0.81].forEach((z, n) => speaker(r * 0.21, [side * r * 0.6, r * 0.85, z * r], [side, 0, 0], n * 0.5));
    speaker(r * 0.17, [side * r * 0.29, r * 1.17, r * 0.5], [0, 0, 1], 1 + side);
  }

  // Palco: tábua pintada; a faixa do bloco faz de guarda-corpo nas laterais.
  const deck = mapBoxUv(new THREE.BoxGeometry(r * 1.3, r * 0.08, r * 1.7), { py: at.deck }, at.pink);
  deck.translate(0, r * 1.42, -r * 0.3);
  const banners = [-1, 1].map((side) => {
    const banner = mapBoxUv(
      new THREE.BoxGeometry(r * 0.04, r * 0.28, r * 1.62),
      side > 0 ? { px: at.banner, nx: at.banner } : { nx: at.banner, px: at.banner },
      at.yellow,
    );
    banner.rotateZ(-side * 0.12);
    banner.translate(side * r * 0.67, r * 1.58, -r * 0.3);
    return rig(banner, {
      pivot: [side * r * 0.65, r * 1.46, -r * 0.3],
      axis: 'z',
      swing: side * 0.05,
      freq: 4,
      hit: -side * 0.4,
    });
  });

  // Treliça no fundo do palco com os canhões de luz varrendo a avenida.
  const trussY = r * 2.2;
  const trussZ = -r * 1.0;
  const truss = [
    block(at.chrome, [r * 0.07, r * 0.76, r * 0.07], [-r * 0.6, r * 1.84, trussZ]),
    block(at.chrome, [r * 0.07, r * 0.76, r * 0.07], [r * 0.6, r * 1.84, trussZ]),
    block(at.chrome, [r * 1.34, r * 0.09, r * 0.09], [0, trussY, trussZ]),
  ];
  const lightTints = [at.red, at.yellow, at.lime, at.cyan, at.pink];
  const lights = lightTints.map((tint, i) => {
    const x = (i - 2) * r * 0.27;
    const light = paintFlat(new THREE.BoxGeometry(r * 0.17, r * 0.17, r * 0.24), tint);
    light.translate(0, -r * 0.14, r * 0.06);
    light.rotateX(0.6);
    light.translate(x, trussY, trussZ);
    return rig(light, {
      pivot: [x, trussY, trussZ],
      axis: 'x',
      swing: 0.3,
      freq: 2,
      phase: i * 1.3,
      idle: 0.4,
      attack: -0.6,
      pulse: 0.5,
    });
  });
  // Globo espelhado em cima da treliça.
  const globeAt: Point = [0, trussY + r * 0.24, trussZ];
  const globe = paintFlat(new THREE.SphereGeometry(r * 0.19, 6, 4), at.white);
  globe.translate(...globeAt);
  rig(globe, { pivot: globeAt, axis: 'y', spin: 0.6, idle: 0.6, pulse: 0.4 });

  // Cornetas na frente do palco, varrendo cada uma para um lado.
  const horns: THREE.BufferGeometry[] = [];
  const posts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const base: Point = [side * r * 0.5, r * 1.46, r * 0.4];
    const horn = lyingShell(
      [
        { z: -r * 0.2, w: r * 0.1, h: r * 0.1, y: 0 },
        { z: 0, w: r * 0.16, h: r * 0.16, y: 0 },
        { z: r * 0.26, w: r * 0.5, h: r * 0.5, y: 0 },
        { z: r * 0.32, w: r * 0.58, h: r * 0.58, y: 0 },
      ],
      8,
      1,
      at.horn,
      at.hornMouth,
    );
    horn.rotateX(-0.18);
    horn.rotateY(side * 0.35);
    horn.translate(base[0], r * 1.88, base[2]);
    horns.push(rig(horn, { pivot: base, axis: 'y', idle: side * 0.35, pulse: 0.5, hit: 0.4 }));
    posts.push(block(at.chrome, [r * 0.07, r * 0.36, r * 0.07], [base[0], r * 1.64, base[2]]));
  }

  // Varal de lâmpadas da treliça até as cornetas, com barriga no meio.
  const wires: THREE.BufferGeometry[] = [];
  const bulbs: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const from: Point = [side * r * 0.6, trussY, trussZ];
    const to: Point = [side * r * 0.5, r * 1.82, r * 0.4];
    const along = (t: number): Point => [
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t - Math.sin(Math.PI * t) * r * 0.16,
      from[2] + (to[2] - from[2]) * t,
    ];
    wires.push(bar(at.dark, from, along(0.5), r * 0.025), bar(at.dark, along(0.5), to, r * 0.025));
    for (let n = 0; n < 5; n++) {
      const spot = along((n + 0.7) / 5.4);
      const bulb = paintFlat(new THREE.BoxGeometry(r * 0.1, r * 0.1, r * 0.1), party[(n + (side > 0 ? 2 : 0)) % 5]!);
      bulb.rotateZ(Math.PI / 4);
      bulb.translate(spot[0], spot[1] - r * 0.05, spot[2]);
      bulbs.push(rig(bulb, { pivot: spot, slide: [0, r * 0.03, 0], freq: 2, slidePhase: n * 1.1, pulse: 0.7 }));
    }
  }

  // Serpentina: fitas presas na treliça e nas cornetas, abanando no vento.
  const streamers: ReadonlyArray<readonly [Point, number, number, number]> = [
    // ponto de amarra, rumo (rad em torno do Y), caída (rad), comprimento
    [[-0.6, 2.24, -1.0], 2.67, 0.35, 1.25],
    [[0.6, 2.24, -1.0], 0.47, 0.3, 1.4],
    [[-0.28, 2.26, -1.0], -1.86, 0.55, 1.5],
    [[0.34, 2.26, -1.0], -1.15, 0.45, 1.3],
    [[-0.5, 1.84, 0.4], -2.85, 0.85, 1.15],
    [[0.5, 1.84, 0.4], -0.2, 0.95, 1.0],
  ];
  const ribbons = streamers.map(([tie, heading, droop, length], i) => {
    const pivot: Point = [tie[0] * r, tie[1] * r, tie[2] * r];
    const strip = paintFlat(ribbon(length * r, r * 0.16, 4), party[i % party.length]!);
    strip.rotateZ(-droop);
    strip.rotateY(heading);
    strip.translate(...pivot);
    return rig(strip, { pivot, axis: 'y', swing: 0.2, phase: i * 1.7, idle: 0.3, hit: i % 2 === 0 ? 0.7 : -0.7 });
  });

  const wheelRadius = r * 0.26;
  const wheels = [0.82, -0.55, -1.02].flatMap((z) =>
    [-1, 1].flatMap((side) => tire(wheelRadius, r * 0.2, side * r * 0.6, z * r, at.wheel, at.yellow)),
  );

  const eyes = vehicleEyes(r, r * 0.92, r * 1.1);
  return buildGroupedModel(
    [
      { material: atlasMaterial(map), parts: [trailer, skirt, cab, bumper, deck, ...truss, ...posts, ...wires, ...wheels] },
      {
        material: atlasMaterial(map, 0.55),
        parts: [...cones, ...banners, ...lights, globe, ...horns, ...bulbs, ...ribbons],
      },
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
