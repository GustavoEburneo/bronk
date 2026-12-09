import * as THREE from 'three';
import {
  AWNING_VARIANTS,
  FAVELA_VARIANTS,
  createAwningTexture,
  createCalcadaoTexture,
  createFavelaTexture,
  createMorroGroundTexture,
  createSandTexture,
  makeRng,
} from '../jankTextures';
import { applyVertexSnap } from '../retro';
import { createNatureProps } from '../props';
import type { GroundHeightFn } from '../terrain';
import { CORCOVADO_X, CORCOVADO_Z } from '../terrain';
import type { MapProp } from '../../data/mapProps';
import { buildMapProps } from '../mapProps';
import { createGroundGeometry, displaceGround } from './shared';

export function createRioArena(
  halfSize: number,
  ground: GroundHeightFn,
  props: readonly MapProp[],
): THREE.Group {
  const group = new THREE.Group();
  const half = halfSize;
  const size = half * 2;

  // Chão de morro deformado pelo relevo, estendido além da borda para dar
  // base aos cartões-postais (128×128 segmentos: com halfSize 110 isso dá
  // ~2,2 u por segmento — as lombadas pequenas do relevo têm sigma ~9 u e
  // precisam disso para o chão não divergir dos pés das entidades, que usam a
  // função exata; as pontas atrás da câmera não deformam com o vertex snapping).
  const morroGround = createMorroGroundTexture();
  morroGround.wrapS = THREE.RepeatWrapping;
  morroGround.wrapT = THREE.RepeatWrapping;
  morroGround.repeat.set((half + 30) / 2, (half + 30) / 2);
  // ~2,3 u por segmento em qualquer tamanho de arena (eram 128 fixos).
  const floorGeometry = createGroundGeometry(size + 60, ground, 2.3);
  const floor = new THREE.Mesh(
    floorGeometry,
    applyVertexSnap(new THREE.MeshLambertMaterial({ map: morroGround })),
  );
  group.add(floor);

  addCalcadao(group, half, ground);
  addPraia(group, half, ground);
  addMureta(group, half, size, ground);
  addCristoNoCorcovado(group, ground);
  addPaoDeAcucar(group, half);
  addCasarioDoMorro(group, half, ground);
  addRioDetails(group, half, ground);
  // Recheio: favela nas encostas, espigões da orla, quiosques, mata e pedras.
  group.add(buildMapProps(props, ground));

  return group;
}

/**
 * Soma a altura do relevo ao Y de cada vértice (geometria já TRANSLADADA para
 * a posição de mundo). Diferente de displaceGround, PRESERVA a forma: usada na
 * mureta, que acompanha o morro sem deixar de ser uma mureta. As normais
 * originais ficam (o cisalhamento vertical é leve; recalcular arredondaria a
 * caixa).
 */
function raiseOnGround(geometry: THREE.BufferGeometry, ground: GroundHeightFn): void {
  const positions = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, positions.getY(i) + ground(positions.getX(i), positions.getZ(i)));
  }
  positions.needsUpdate = true;
}

/**
 * Calçadão de Copacabana: faixa com a onda de pedra portuguesa colada na
 * borda +Z, POR DENTRO da arena (o relevo deita ali — ver rioGroundHeight).
 * Forro sobre o chão: polygonOffset + lift, como as faixas da avenida.
 */
function addCalcadao(group: THREE.Group, half: number, ground: GroundHeightFn): void {
  const texture = createCalcadaoTexture();
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set((half * 2) / 8, 1);
  const material = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      map: texture,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  const geometry = new THREE.PlaneGeometry(half * 2, 6, Math.round(half / 2.3), 2);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, half - 3);
  displaceGround(geometry, ground, 0.06);
  group.add(new THREE.Mesh(geometry, material));
}

/**
 * Praia além da borda +Z: areia descendo ao mar (o declive vem da função de
 * altura), lâmina d'água plana e guarda-sóis de lona listrada tortos.
 */
function addPraia(group: THREE.Group, half: number, ground: GroundHeightFn): void {
  const rnd = makeRng(1962);

  const sand = createSandTexture();
  sand.wrapS = THREE.RepeatWrapping;
  sand.wrapT = THREE.RepeatWrapping;
  sand.repeat.set((half + 30) / 2, 5);
  const sandGeometry = new THREE.PlaneGeometry(half * 2 + 60, 20, Math.round(half / 2.3), 6);
  sandGeometry.rotateX(-Math.PI / 2);
  sandGeometry.translate(0, 0, half + 10);
  displaceGround(sandGeometry, ground, 0.05);
  const sandMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      map: sand,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  group.add(new THREE.Mesh(sandGeometry, sandMaterial));

  // Mar: lâmina plana acima da areia afundada (a areia chega a ~-2,1; o mar
  // cobre a partir de -1,95). Basic, não Lambert: água "brilha" como os orbes.
  const seaGeometry = new THREE.PlaneGeometry(half * 2 + 160, 90, 24, 4);
  seaGeometry.rotateX(-Math.PI / 2);
  const sea = new THREE.Mesh(
    seaGeometry,
    applyVertexSnap(new THREE.MeshBasicMaterial({ color: 0x1f4e6e })),
  );
  sea.position.set(0, -1.95, half + 12 + 45);
  group.add(sea);

  // Guarda-sóis tortos na faixa de areia, com a lona listrada das barracas.
  const poleMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x8a6a44 }));
  // Uma lona por variante, compartilhada (era uma textura nova por guarda-sol).
  const lonaMaterials: THREE.MeshLambertMaterial[] = [];
  for (let v = 0; v < AWNING_VARIANTS; v++) {
    lonaMaterials.push(applyVertexSnap(new THREE.MeshLambertMaterial({ map: createAwningTexture(v) })));
  }
  const umbrellas = Math.round(half / 8);
  for (let i = 0; i < umbrellas; i++) {
    const x = -half + 8 + i * ((half * 2 - 16) / (umbrellas - 1)) + (rnd() - 0.5) * 5;
    const z = half + 3.5 + rnd() * 5;
    const base = ground(x, z);

    const umbrella = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 5), poleMaterial);
    pole.position.y = 1.2;
    const top = new THREE.Mesh(
      new THREE.ConeGeometry(1.6, 0.8, 7),
      lonaMaterials[Math.floor(rnd() * AWNING_VARIANTS) % AWNING_VARIANTS]!,
    );
    top.position.y = 2.4;
    umbrella.add(pole, top);
    umbrella.position.set(x, base, z);
    umbrella.rotation.z = (rnd() - 0.5) * 0.3; // enterrado de qualquer jeito
    group.add(umbrella);
  }
}

/**
 * Mureta branca baixa do calçadão em volta da arena (a borda jogável). Cada
 * trecho é transladado para a posição de mundo e ERGUIDO pelo relevo
 * (raiseOnGround): nos morros da borda a mureta sobe junto em vez de ficar
 * enterrada. Eixo longo bem subdividido (48) para acompanhar as encostas.
 */
function addMureta(group: THREE.Group, half: number, size: number, ground: GroundHeightFn): void {
  const material = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xcfc8b4 }));
  for (const sign of [-1, 1]) {
    const wallSegments = Math.round(size / 2.3);
    const geometryX = new THREE.BoxGeometry(size + 1, 0.7, 0.45, wallSegments, 1, 1);
    geometryX.translate(0, 0.35, sign * (half + 0.22));
    raiseOnGround(geometryX, ground);
    const geometryZ = new THREE.BoxGeometry(0.45, 0.7, size + 1, 1, 1, wallSegments);
    geometryZ.translate(sign * (half + 0.22), 0.35, 0);
    raiseOnGround(geometryZ, ground);
    group.add(new THREE.Mesh(geometryX, material), new THREE.Mesh(geometryZ, material));
  }
}

/**
 * Cristo de braços abertos no TOPO do Corcovado jogável (revisão 2026-11-23):
 * a montanha agora é o próprio relevo (pico em CORCOVADO_X/Z — terrain.ts), e
 * o Cristo de primitivas brancas é plantado na altura que a MESMA função de
 * altura dá para o pico — subir o morro leva até os pés dele. Decorativo, sem
 * colisão, como todo o cenário. Aparece da névoa durante a subida.
 */
function addCristoNoCorcovado(group: THREE.Group, ground: GroundHeightFn): void {
  const stoneMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xe8e4da }));

  // Cristo: pedestal + túnica (cone truncado) + braços abertos + cabeça.
  const cristo = new THREE.Group();
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.4), stoneMaterial);
  pedestal.position.y = 1.1;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 6.5, 6), stoneMaterial);
  body.position.y = 2.2 + 3.25;
  const arms = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.9, 1.0), stoneMaterial);
  arms.position.y = 7.6;
  arms.rotation.z = 0.04; // um braço levemente mais alto: o tosco da casa
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.75, 6, 5), stoneMaterial);
  head.position.y = 8.9;
  cristo.add(pedestal, body, arms, head);
  // No pico do relevo, de frente para o centro da arena (o Cristo olha a
  // cidade): yaw = direção do pico ao (0,0). Pedestal meio afundado no morro
  // (-0.3) para não flutuar na curvatura do topo.
  cristo.position.set(CORCOVADO_X, ground(CORCOVADO_X, CORCOVADO_Z) - 0.3, CORCOVADO_Z);
  cristo.rotation.y = Math.atan2(-CORCOVADO_X, -CORCOVADO_Z);
  group.add(cristo);
}

/**
 * Pão de Açúcar atrás do canto +X/-Z: os dois morros arredondados (Urca na
 * frente, Pão de Açúcar atrás) e o bondinho pendurado no cabo entre eles.
 */
function addPaoDeAcucar(group: THREE.Group, half: number): void {
  const rockMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x6e6256 }));

  // Meia-elipsoide: esfera esticada no Y e afundada — a silhueta do bloco.
  const urca = new THREE.Mesh(new THREE.SphereGeometry(9, 8, 7), rockMaterial);
  urca.scale.set(1, 1.6, 0.9);
  urca.position.set(half + 10, 5.5, -30);
  const pao = new THREE.Mesh(new THREE.SphereGeometry(12, 8, 7), rockMaterial);
  pao.scale.set(1, 1.9, 0.9);
  pao.position.set(half + 26, 9, -14);
  group.add(urca, pao);

  // Bondinho: cabo reto entre os topos e a cabininha pendurada no meio.
  const top1 = new THREE.Vector3(half + 10, 19.2, -30);
  const top2 = new THREE.Vector3(half + 26, 30, -14);
  const span = new THREE.Vector3().subVectors(top2, top1);
  const cable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, span.length(), 4),
    applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x2a2824 })),
  );
  cable.position.copy(top1).addScaledVector(span, 0.5);
  cable.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    span.clone().normalize(),
  );
  const car = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.1, 1.6),
    applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xd9d4c4 })),
  );
  car.position.copy(top1).addScaledVector(span, 0.45);
  car.position.y -= 0.9;
  group.add(cable, car);
}

/**
 * Casario colorido atrás da borda -X: caixinhas com a textura de casinha (cor
 * própria por variante) e laje de concreto. Cada casinha é ASSENTADA no chão
 * real (`ground`, meio enterrada para a encosta não deixar canto no ar) —
 * correção de 2026-11-23: o degrau artificial `out * 0.55` que simulava a
 * encosta deixava o casario FLUTUANDO acima do chão deformado de verdade.
 * Quem dá a subida agora é o próprio relevo (morros oeste em terrain.ts).
 */
function addCasarioDoMorro(group: THREE.Group, half: number, ground: GroundHeightFn): void {
  const rnd = makeRng(2127);
  const lajeMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x9a938a }));
  const wallMaterials: THREE.MeshLambertMaterial[] = [];
  for (let v = 0; v < FAVELA_VARIANTS; v++) {
    wallMaterials.push(
      applyVertexSnap(new THREE.MeshLambertMaterial({ map: createFavelaTexture(v) })),
    );
  }

  const casas = Math.round(half / 3.2);
  for (let i = 0; i < casas; i++) {
    const out = 3 + rnd() * 16; // distância além da borda (dentro do chão estendido)
    const x = -(half + out);
    const z = (rnd() - 0.5) * (half * 1.6);
    const w = 1.8 + rnd() * 1.2;
    const h = 1.8 + rnd() * 1.4;
    const d = 1.8 + rnd() * 1.2;
    // No chão REAL, meio enterrada (-0.35): na encosta o lado morro engole a
    // base e o lado vale não mostra canto flutuando.
    const base = ground(x, z) - 0.35;

    const house = new THREE.Group();
    const wall = wallMaterials[Math.floor(rnd() * FAVELA_VARIANTS) % FAVELA_VARIANTS]!;
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall);
    box.position.y = h / 2;
    const laje = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.14, d + 0.3), lajeMaterial);
    laje.position.y = h + 0.07;
    house.add(box, laje);
    house.position.set(x, base, z);
    house.rotation.y = (rnd() - 0.5) * 0.5;
    house.rotation.z = (rnd() - 0.5) * 0.06;
    group.add(house);
  }
}

// ---------------------------------------------------------------------------
// Ambientação pesada por mapa (2026-11-24): cada mapa ganha o recheio da sua
// identidade — a cidade é OBRA no entardecer (postes acesos, guindaste,
// andaimes, caçambas), a feira é MANHÃ DE INTERIOR (árvores, bandeirinhas,
// frutas e uma fazenda inteira no fundo) e o Rio é ORLA + MATA (coqueiros,
// mata nas encostas, barcos, quiosques). Tudo cenário SEM COLISÃO, no estilo
// tosco da casa; props dentro da arena são finos (postes, troncos) — o
// atravessar faz parte do jank assumido.
// ---------------------------------------------------------------------------

/**
 * Rio: orla + mata. Coqueiros no calçadão (dentro da arena — tronco fino,
 * atravessável como todo cenário) e na areia, mata atlântica e pedras nas
 * ENCOSTAS dos morros (amostragem por rejeição na própria função de altura:
 * nunca no plano do spawn, nunca no cume do Corcovado), barcos no mar,
 * quiosques e trave de futebol na praia, e o anel de mureta do mirante em
 * volta do Cristo no topo.
 */
function addRioDetails(group: THREE.Group, half: number, ground: GroundHeightFn): void {
  const rnd = makeRng(2016);
  const nature = createNatureProps();

  // Coqueiros da areia, já fora da arena.
  for (let i = 0; i < Math.round(half / 14); i++) {
    const palm = nature.coqueiro(rnd);
    const x = -half + 20 + rnd() * (half * 2 - 40);
    const z = half + 4 + rnd() * 5;
    palm.position.set(x, ground(x, z), z);
    group.add(palm);
  }

  // Coqueiros do calçadão, mata e pedras das encostas agora vêm do recheio
  // do mapa (data/mapProps.ts) — e são obstáculo de verdade.

  // Barcos no mar (y do mar: -1.95 — ver addPraia), dois deles à vela.
  const cascoGeometry = new THREE.BoxGeometry(3.2, 0.8, 1.4);
  const cascoColors = [0x3f7ad9, 0xd9742a, 0x4da84a, 0xd8d4c8];
  const mastroGeometry = new THREE.CylinderGeometry(0.06, 0.06, 2.6, 5);
  const velaGeometry = new THREE.BoxGeometry(0.06, 1.6, 1.1);
  const velaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xe8e4da }));
  const mastroMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x5a3c22 }));
  const barcos = 9;
  for (let i = 0; i < barcos; i++) {
    const barco = new THREE.Group();
    const casco = new THREE.Mesh(
      cascoGeometry,
      applyVertexSnap(new THREE.MeshLambertMaterial({ color: cascoColors[i % cascoColors.length]! })),
    );
    casco.position.y = 0.25;
    barco.add(casco);
    if (i % 2 === 0) {
      const mastro = new THREE.Mesh(mastroGeometry, mastroMaterial);
      mastro.position.y = 1.7;
      const vela = new THREE.Mesh(velaGeometry, velaMaterial);
      vela.position.set(0.35, 1.9, 0);
      barco.add(mastro, vela);
    }
    barco.position.set(
      -half + 20 + (i * (half * 2 - 40)) / (barcos - 1) + (rnd() - 0.5) * 16,
      -1.7,
      half + 24 + rnd() * 18,
    );
    barco.rotation.y = rnd() * Math.PI * 2;
    barco.rotation.z = (rnd() - 0.5) * 0.08;
    group.add(barco);
  }

  // Quiosques de praia (balcão redondo + chapéu de palha) e trave de futebol.
  const palhaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xc2a95a }));
  const balcaoMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xd8d4c8 }));
  for (const qx of [-148, -92, -34, 42, 96, 150]) {
    const quiosque = new THREE.Group();
    const balcao = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 1.1, 8), balcaoMaterial);
    balcao.position.y = 0.55;
    const chapeu = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.3, 8), palhaMaterial);
    chapeu.position.y = 2.7;
    const esteio = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 5), mastroMaterial);
    esteio.position.y = 1.6;
    quiosque.add(balcao, chapeu, esteio);
    const qz = half + 4.5;
    quiosque.position.set(qx, ground(qx, qz), qz);
    quiosque.rotation.z = (rnd() - 0.5) * 0.06;
    group.add(quiosque);
  }
  const traveMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xe8e4da }));
  const trave = new THREE.Group();
  const traveGeometry = new THREE.BoxGeometry(0.1, 1.7, 0.1);
  for (const sx of [-1.6, 1.6]) {
    const posteTrave = new THREE.Mesh(traveGeometry, traveMaterial);
    posteTrave.position.set(sx, 0.85, 0);
    trave.add(posteTrave);
  }
  const travessao = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.1, 0.1), traveMaterial);
  travessao.position.y = 1.7;
  trave.add(travessao);
  const traveZ = half + 7;
  trave.position.set(-58, ground(-58, traveZ), traveZ);
  trave.rotation.y = 0.15;
  group.add(trave);

  // Mirante do Corcovado: anel de muretinhas em volta do Cristo, assentadas
  // no relevo — a recompensa visual de chegar ao topo.
  const miranteMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xcfc8b4 }));
  const muretinhaGeometry = new THREE.BoxGeometry(3.2, 0.5, 0.3);
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const mx = CORCOVADO_X + Math.cos(angle) * 6.5;
    const mz = CORCOVADO_Z + Math.sin(angle) * 6.5;
    const muretinha = new THREE.Mesh(muretinhaGeometry, miranteMaterial);
    muretinha.position.set(mx, ground(mx, mz) + 0.2, mz);
    muretinha.rotation.y = -angle + Math.PI / 2;
    group.add(muretinha);
  }
}
