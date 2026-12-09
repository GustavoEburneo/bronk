import * as THREE from 'three';
import {
  BUILDING_VARIANTS,
  createAsphaltTexture,
  createBuildingTexture,
  createCurbTexture,
  createRoadLineTexture,
  makeRng,
} from '../jankTextures';
import { applyVertexSnap } from '../retro';
import type { GroundHeightFn } from '../terrain';
import type { MapProp } from '../../data/mapProps';
import { CITY_STREET_SPACING } from '../../data/mapProps';
import { buildMapProps } from '../mapProps';
import { GROUND_SEGMENT, createGroundGeometry, displaceGround } from './shared';

/**
 * Rua de cidade tosca: asfalto rabiscado, faixas tortas, guia zebrada e prédios
 * inclinados atrás da névoa. `halfSize` vem do MapDef do mapa escolhido
 * (`gameData.arena` saiu da tabela — decisão de 2026-11-17).
 */
export function createArena(
  halfSize: number,
  ground: GroundHeightFn,
  props: readonly MapProp[],
): THREE.Group {
  const group = new THREE.Group();
  const half = halfSize;
  const size = half * 2;

  // Chão de asfalto (tile de 4×4 unidades; a repetição à vista faz parte do tosco).
  const asphalt = createAsphaltTexture();
  asphalt.wrapS = THREE.RepeatWrapping;
  asphalt.wrapT = THREE.RepeatWrapping;
  asphalt.repeat.set(half / 2, half / 2);
  // Subdividido e deformado pelo relevo (ladeiras dos bairros — 2026-12-03).
  const floor = new THREE.Mesh(
    createGroundGeometry(size, ground),
    applyVertexSnap(new THREE.MeshLambertMaterial({ map: asphalt })),
  );
  group.add(floor);

  group.add(createStreets(half, ground));
  addBorders(group, half, size);
  addBuildings(group, half);
  addCityDetails(group, half, ground);
  // Recheio do bairro: prédios, sobrados, praças, obras, carros, postes.
  group.add(buildMapProps(props, ground));

  return group;
}

/**
 * Malha de avenidas do bairro (2026-12-03): uma a cada `CITY_STREET_SPACING`
 * nos dois eixos, cada uma com a faixa amarela pintada sem capricho; e, entre
 * elas, a CALÇADA de cada quarteirão (forro de concreto mais claro). Tudo é
 * forro sobre o chão: acompanha o relevo vértice a vértice e se afasta dele
 * no depth buffer por polygonOffset + altura (sem isso pisca em z-fighting).
 */
function createStreets(half: number, ground: GroundHeightFn): THREE.Group {
  const streets = new THREE.Group();
  const size = half * 2;

  const texture = createRoadLineTexture();
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, size / 8);
  const lineMaterial = applyVertexSnap(
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const segments = Math.round(size / GROUND_SEGMENT);
  for (let offset = -half + CITY_STREET_SPACING; offset < half; offset += CITY_STREET_SPACING) {
    for (const alongX of [false, true]) {
      const geometry = new THREE.PlaneGeometry(0.45, size, 1, segments);
      geometry.rotateX(-Math.PI / 2);
      if (alongX) geometry.rotateY(Math.PI / 2);
      geometry.translate(alongX ? 0 : offset, 0, alongX ? offset : 0);
      displaceGround(geometry, ground, 0.06);
      streets.add(new THREE.Mesh(geometry, lineMaterial));
    }
  }

  const sidewalkMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      color: 0x6a6870,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const blockSize = CITY_STREET_SPACING - 11;
  const blockSegments = Math.round(blockSize / GROUND_SEGMENT);
  for (let cx = -half + CITY_STREET_SPACING / 2; cx < half; cx += CITY_STREET_SPACING) {
    for (let cz = -half + CITY_STREET_SPACING / 2; cz < half; cz += CITY_STREET_SPACING) {
      const geometry = new THREE.PlaneGeometry(blockSize, blockSize, blockSegments, blockSegments);
      geometry.rotateX(-Math.PI / 2);
      geometry.translate(cx, 0, cz);
      displaceGround(geometry, ground, 0.04);
      streets.add(new THREE.Mesh(geometry, sidewalkMaterial));
    }
  }

  return streets;
}

/** Bordas da arena viram guia de calçada zebrada (amarelo/preto torto). */
function addBorders(group: THREE.Group, half: number, size: number): void {
  const curb = createCurbTexture();
  curb.wrapS = THREE.RepeatWrapping;
  curb.repeat.set(size / 4, 1);
  const material = applyVertexSnap(new THREE.MeshLambertMaterial({ map: curb }));

  // Eixo longo subdividido: as pontas ficam atrás da câmera (ver chão).
  const geometryX = new THREE.BoxGeometry(size + 1, 1, 0.5, 24, 1, 1);
  const geometryZ = new THREE.BoxGeometry(0.5, 1, size + 1, 1, 1, 24);
  for (const sign of [-1, 1]) {
    const wallZ = new THREE.Mesh(geometryX, material);
    wallZ.position.set(0, 0.5, sign * (half + 0.25));
    const wallX = new THREE.Mesh(geometryZ, material);
    wallX.position.set(sign * (half + 0.25), 0.5, 0);
    group.add(wallZ, wallX);
  }
}

/**
 * Anel de prédios fora da arena, cada um levemente girado e inclinado (torto de
 * propósito). Ficam atrás da névoa no centro e aparecem quando o jogador chega
 * perto da borda. Sem colisão: estão fora da área jogável.
 */
function addBuildings(group: THREE.Group, half: number): void {
  const rnd = makeRng(2026);

  const roofMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x3a3230 }));
  const wallMaterials: THREE.MeshLambertMaterial[] = [];
  for (let v = 0; v < BUILDING_VARIANTS; v++) {
    wallMaterials.push(
      applyVertexSnap(new THREE.MeshLambertMaterial({ map: createBuildingTexture(v) })),
    );
  }

  // Um prédio a cada ~8,5 u de borda (eram 7 por lado na arena de 60).
  const perSide = Math.max(7, Math.round(half / 8.5));
  for (let side = 0; side < 4; side++) {
    for (let slot = 0; slot < perSide; slot++) {
      const width = 6 + rnd() * 5;
      const height = 6 + rnd() * 12;
      const depth = 5 + rnd() * 4;
      const along = -half + 6 + slot * ((half * 2 - 12) / (perSide - 1)) + (rnd() - 0.5) * 4;
      const out = half + 2.5 + depth / 2 + rnd() * 3;

      const wall = wallMaterials[Math.floor(rnd() * BUILDING_VARIANTS) % BUILDING_VARIANTS]!;
      const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), [
        wall,
        wall,
        roofMaterial,
        roofMaterial,
        wall,
        wall,
      ]);

      building.rotation.y = (side >= 2 ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.14;
      building.rotation.z = (rnd() - 0.5) * 0.05;

      if (side === 0) building.position.set(along, height / 2 - 0.2, -out);
      else if (side === 1) building.position.set(along, height / 2 - 0.2, out);
      else if (side === 2) building.position.set(-out, height / 2 - 0.2, along);
      else building.position.set(out, height / 2 - 0.2, along);

      group.add(building);
    }
  }
}

// ---------------------------------------------------------------------------
// Rio de Janeiro (2026-11-23): o primeiro mapa com RELEVO. O chão é a malha
// deformada pela MESMA função de altura que o resto do render usa para
// assentar as entidades (render/terrain.ts) — chão e pés nunca divergem.
// Revisão de 2026-11-23: o CORCOVADO virou RELEVO JOGÁVEL (pico dentro da
// arena, com o Cristo decorativo plantado no topo pela mesma função de
// altura — "escalar" é andar morro acima; o Cristo não colide, como todo o
// cenário). Cartões-postais que seguem fora da área jogável: Pão de Açúcar
// com bondinho, casario colorido no morro e a orla de Copacabana (calçadão de
// onda, areia, guarda-sóis e mar) na borda +Z. Sem colisão, como os prédios.
// ---------------------------------------------------------------------------

/**
 * Cidade: detalhe de obra no entardecer. Postes de luz ACESOS ao longo das
 * avenidas (lâmpada Basic + mancha de luz no asfalto — o céu do mapa é o
 * entardecer de sky.ts), bueiros no chão, e fora da borda o canteiro de
 * obras: guindaste, prédio em esqueleto, andaimes nos prédios, caçambas de
 * entulho, montes de areia/brita e placas zebradas. (As faixas de pedestre
 * de 2026-11-24 saíram no mesmo dia, a pedido do autor.)
 */
function addCityDetails(group: THREE.Group, half: number, ground: GroundHeightFn): void {
  const rnd = makeRng(1930);

  // Bueiros: círculos escuros espalhados no asfalto.
  const bueiroMaterial = applyVertexSnap(
    new THREE.MeshBasicMaterial({
      color: 0x26242a,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const bueiroGeometry = new THREE.CircleGeometry(0.5, 8);
  for (let i = 0; i < Math.round(half / 3); i++) {
    const bueiro = new THREE.Mesh(bueiroGeometry, bueiroMaterial);
    bueiro.rotation.x = -Math.PI / 2;
    // Na pista de uma avenida (a malha de CITY_STREET_SPACING), nunca na calçada.
    const street = Math.round(((rnd() - 0.5) * (half * 2 - 60)) / CITY_STREET_SPACING) * CITY_STREET_SPACING;
    const along = (rnd() - 0.5) * (half * 2 - 16);
    const x = i % 2 === 0 ? street + 2.4 : along;
    const z = i % 2 === 0 ? along : street - 2.4;
    bueiro.position.set(x, ground(x, z) + 0.07, z);
    group.add(bueiro);
  }

  // Os postes de luz acesos agora vêm do recheio do mapa (data/mapProps.ts,
  // kind 'poste'): um a cada 20 u em TODAS as avenidas.
  const posteMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x4a4a52 }));

  // Caçambas de entulho tortas junto à guia, por fora.
  const cacambaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xb0582a }));
  const entulhoMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x8a8a90 }));
  const cacambaGeometry = new THREE.BoxGeometry(2.6, 1.0, 1.3);
  const entulhoGeometry = new THREE.SphereGeometry(0.4, 5, 4);
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const x = i < 2 ? side * (half + 1.6) : -30 + i * 20;
    const z = i < 2 ? -20 + i * 30 : side * (half + 1.6);
    const cacamba = new THREE.Group();
    const caixa = new THREE.Mesh(cacambaGeometry, cacambaMaterial);
    caixa.position.y = 0.55;
    cacamba.add(caixa);
    for (let e = 0; e < 2; e++) {
      const entulho = new THREE.Mesh(entulhoGeometry, entulhoMaterial);
      entulho.position.set((rnd() - 0.5) * 1.6, 1.1, (rnd() - 0.5) * 0.6);
      cacamba.add(entulho);
    }
    cacamba.rotation.y = (i < 2 ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.3;
    cacamba.position.set(x, 0, z);
    group.add(cacamba);
  }

  // Montes de areia e brita do canteiro, fora da borda.
  const areiaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xc9a86a }));
  const britaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x8a8a90 }));
  const monteGeometry = new THREE.ConeGeometry(1.8, 1.3, 7);
  for (let i = 0; i < 5; i++) {
    const monte = new THREE.Mesh(monteGeometry, i % 2 === 0 ? areiaMaterial : britaMaterial);
    const side = Math.floor(rnd() * 4);
    const along = (rnd() - 0.5) * (half * 2 - 20);
    const out = half + 2 + rnd() * 3;
    if (side === 0) monte.position.set(along, 0.6, -out);
    else if (side === 1) monte.position.set(along, 0.6, out);
    else if (side === 2) monte.position.set(-out, 0.6, along);
    else monte.position.set(out, 0.6, along);
    monte.rotation.y = rnd() * Math.PI;
    group.add(monte);
  }

  // Guindaste amarelo: o marco da obra, recortado contra o entardecer.
  const guindasteMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xd9a21b }));
  const escuroMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x3a3630 }));
  const torre = new THREE.Mesh(new THREE.BoxGeometry(1.4, 28, 1.4), guindasteMaterial);
  torre.position.set(-(half + 16), 14, -18);
  const lanca = new THREE.Mesh(new THREE.BoxGeometry(20, 1.0, 1.0), guindasteMaterial);
  lanca.position.set(-(half + 16) + 7, 27.8, -18);
  lanca.rotation.y = 0.2;
  const contrapeso = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 1.6), escuroMaterial);
  contrapeso.position.set(-(half + 16) - 4.5, 27.6, -17.2);
  const cabo = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 11, 4), escuroMaterial);
  cabo.position.set(-(half + 16) + 15.6, 22, -16.2);
  const gancho = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.5), escuroMaterial);
  gancho.position.set(-(half + 16) + 15.6, 16.2, -16.2);
  group.add(torre, lanca, contrapeso, cabo, gancho);

  // Prédio em esqueleto de concreto ao lado do guindaste.
  const concretoMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x8f8a82 }));
  const lajeGeometry = new THREE.BoxGeometry(10, 0.5, 8);
  const pilarGeometry = new THREE.BoxGeometry(0.5, 12.5, 0.5);
  for (let andar = 0; andar < 3; andar++) {
    const laje = new THREE.Mesh(lajeGeometry, concretoMaterial);
    laje.position.set(-(half + 10), 4 + andar * 4, 0);
    laje.rotation.y = 0.08;
    group.add(laje);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pilar = new THREE.Mesh(pilarGeometry, concretoMaterial);
      pilar.position.set(-(half + 10) + sx * 4.4, 6.25, sz * 3.4);
      group.add(pilar);
    }
  }

  // Andaimes na frente de dois prédios (tubos + tábuas).
  const tuboMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x7a8086 }));
  const tabuaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x8a6a44 }));
  const tuboVGeometry = new THREE.BoxGeometry(0.12, 6.5, 0.12);
  const tuboHGeometry = new THREE.BoxGeometry(4.6, 0.1, 0.1);
  const tabuaGeometry = new THREE.BoxGeometry(4.6, 0.1, 0.7);
  for (const [ax, az, turn] of [
    [10, -(half + 2.4), 0],
    [-(half + 2.4), 14, Math.PI / 2],
  ] as const) {
    const andaime = new THREE.Group();
    for (const sx of [-2.2, 2.2]) {
      for (const sz of [-0.4, 0.4]) {
        const tubo = new THREE.Mesh(tuboVGeometry, tuboMaterial);
        tubo.position.set(sx, 3.25, sz);
        andaime.add(tubo);
      }
    }
    for (const level of [2.2, 4.4]) {
      for (const sz of [-0.4, 0.4]) {
        const barra = new THREE.Mesh(tuboHGeometry, tuboMaterial);
        barra.position.set(0, level + 0.35, sz);
        andaime.add(barra);
      }
      const tabua = new THREE.Mesh(tabuaGeometry, tabuaMaterial);
      tabua.position.set(0, level, 0);
      tabua.rotation.z = (rnd() - 0.5) * 0.04;
      andaime.add(tabua);
    }
    andaime.rotation.y = turn + (rnd() - 0.5) * 0.08;
    andaime.position.set(ax, 0, az);
    group.add(andaime);
  }

  // Placas de obra zebradas (a mesma zebra da guia) em cavaletes.
  const placaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ map: createCurbTexture() }));
  const pernaGeometry = new THREE.BoxGeometry(0.1, 1.0, 0.1);
  const placaGeometry = new THREE.BoxGeometry(2.2, 0.9, 0.1);
  for (let i = 0; i < 4; i++) {
    const placa = new THREE.Group();
    const tabela = new THREE.Mesh(placaGeometry, placaMaterial);
    tabela.position.y = 1.2;
    placa.add(tabela);
    for (const sx of [-0.9, 0.9]) {
      const perna = new THREE.Mesh(pernaGeometry, posteMaterial);
      perna.position.set(sx, 0.5, 0);
      placa.add(perna);
    }
    const corner = i % 4;
    const cx = (corner % 2 === 0 ? -1 : 1) * (half - 6);
    const cz = (corner < 2 ? -1 : 1) * (half + 1.8);
    placa.position.set(cx, 0, cz);
    placa.rotation.y = (rnd() - 0.5) * 0.6;
    placa.rotation.z = (rnd() - 0.5) * 0.08;
    group.add(placa);
  }
}
