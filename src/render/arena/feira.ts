import * as THREE from 'three';
import {
  AWNING_VARIANTS,
  createAwningTexture,
  createCrateTexture,
  createDirtGroundTexture,
  makeRng,
} from '../jankTextures';
import { applyVertexSnap } from '../retro';
import { createNatureProps } from '../props';
import type { GroundHeightFn } from '../terrain';
import type { MapProp } from '../../data/mapProps';
import { buildMapProps } from '../mapProps';
import { createGroundGeometry } from './shared';

/**
 * Feira de Domingo tosca: chão de terra batida, mureta de caixotes na borda e
 * anel de barracas de lona listrada fora da área jogável (no lugar dos
 * prédios da cidade). Mesmas restrições do cenário da cidade: geometria
 * grande subdividida (vertex snapping PS1 deformaria o quad único) e nenhuma
 * colisão fora da arena.
 */
export function createFeiraArena(
  halfSize: number,
  ground: GroundHeightFn,
  props: readonly MapProp[],
): THREE.Group {
  const group = new THREE.Group();
  const half = halfSize;
  const size = half * 2;

  // Chão de terra batida (tile de 4×4 unidades, como o asfalto da cidade).
  const dirt = createDirtGroundTexture();
  dirt.wrapS = THREE.RepeatWrapping;
  dirt.wrapT = THREE.RepeatWrapping;
  dirt.repeat.set(half / 2, half / 2);
  const floor = new THREE.Mesh(
    createGroundGeometry(size, ground),
    applyVertexSnap(new THREE.MeshLambertMaterial({ map: dirt })),
  );
  group.add(floor);

  addCrateBorders(group, half, size);
  addMarketStalls(group, half);
  addFeiraDetails(group, half);
  // Recheio: ruas de barracas, vilas, igreja, roça, lagos, mato.
  group.add(buildMapProps(props, ground));

  return group;
}

/** Bordas da arena da feira: mureta baixa de caixotes de madeira. */
function addCrateBorders(group: THREE.Group, half: number, size: number): void {
  const crate = createCrateTexture();
  crate.wrapS = THREE.RepeatWrapping;
  crate.repeat.set(size / 2, 1);
  const material = applyVertexSnap(new THREE.MeshLambertMaterial({ map: crate }));

  // Eixo longo subdividido: as pontas ficam atrás da câmera (ver chão).
  const geometryX = new THREE.BoxGeometry(size + 1, 0.9, 0.6, 24, 1, 1);
  const geometryZ = new THREE.BoxGeometry(0.6, 0.9, size + 1, 1, 1, 24);
  for (const sign of [-1, 1]) {
    const wallZ = new THREE.Mesh(geometryX, material);
    wallZ.position.set(0, 0.45, sign * (half + 0.3));
    const wallX = new THREE.Mesh(geometryZ, material);
    wallX.position.set(sign * (half + 0.3), 0.45, 0);
    group.add(wallZ, wallX);
  }
}

/**
 * Anel de barracas fora da arena, cada uma torta e com lona de cor própria.
 * Como os prédios da cidade: atrás da névoa no centro, aparecem perto da
 * borda, sem colisão. Barraca = bancada de madeira + 4 pernas + lona de duas
 * águas (caixa fina inclinada) com variante de listra alternada.
 */
function addMarketStalls(group: THREE.Group, half: number): void {
  const rnd = makeRng(2027);

  const woodMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x8a6a44 }));
  const crateMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ map: createCrateTexture() }),
  );
  const awningMaterials: THREE.MeshLambertMaterial[] = [];
  for (let v = 0; v < AWNING_VARIANTS; v++) {
    awningMaterials.push(
      applyVertexSnap(new THREE.MeshLambertMaterial({ map: createAwningTexture(v) })),
    );
  }

  // Uma barraca a cada ~7,5 u de borda (eram 8 por lado na arena de 60).
  const perSide = Math.max(8, Math.round(half / 7.5));
  for (let side = 0; side < 4; side++) {
    for (let slot = 0; slot < perSide; slot++) {
      const stall = new THREE.Group();
      const width = 4.5 + rnd() * 2.5;
      const depth = 2.6 + rnd() * 1.2;
      const counterH = 1 + rnd() * 0.25;
      const roofH = 2.6 + rnd() * 0.8;

      // Bancada (caixote largo) + pernas tortas.
      const counter = new THREE.Mesh(
        new THREE.BoxGeometry(width, counterH, depth),
        crateMaterial,
      );
      counter.position.y = counterH / 2;
      stall.add(counter);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(
            new THREE.BoxGeometry(0.16, roofH, 0.16),
            woodMaterial,
          );
          leg.position.set(
            sx * (width / 2 - 0.2),
            roofH / 2,
            sz * (depth / 2 - 0.15),
          );
          leg.rotation.z = (rnd() - 0.5) * 0.08;
          stall.add(leg);
        }
      }

      // Lona de duas águas: duas caixas finas inclinadas, listra da variante.
      const awning = awningMaterials[Math.floor(rnd() * AWNING_VARIANTS) % AWNING_VARIANTS]!;
      const slope = 0.42 + rnd() * 0.12;
      for (const sz of [-1, 1]) {
        const sheet = new THREE.Mesh(
          new THREE.BoxGeometry(width + 0.7, 0.08, depth / 2 + 0.55),
          awning,
        );
        sheet.position.set(0, roofH + 0.28, sz * (depth / 4 + 0.12));
        sheet.rotation.x = -sz * slope;
        stall.add(sheet);
      }

      // Posição no anel, torta como os prédios (fora da área jogável).
      const along = -half + 5 + slot * ((half * 2 - 10) / (perSide - 1)) + (rnd() - 0.5) * 3;
      const out = half + 2 + depth / 2 + rnd() * 2.5;
      stall.rotation.y = (side >= 2 ? Math.PI / 2 : 0) + (rnd() - 0.5) * 0.2;
      stall.rotation.z = (rnd() - 0.5) * 0.04;

      if (side === 0) stall.position.set(along, 0, -out);
      else if (side === 1) stall.position.set(along, 0, out);
      else if (side === 2) stall.position.set(-out, 0, along);
      else stall.position.set(out, 0, along);

      group.add(stall);
    }
  }
}

/**
 * Feira: manhã de interior. Árvores de praça atrás das barracas, varais de
 * bandeirinhas cruzando a arena de canto a canto, caixotes de fruta, a Kombi
 * do feirante, a igrejinha do largo — e uma FAZENDA inteira além da borda -X:
 * cerca de madeira, fileiras de plantação, espantalho, galinheiro e trator.
 */
function addFeiraDetails(group: THREE.Group, half: number): void {
  const rnd = makeRng(1964);
  const nature = createNatureProps();

  // Árvores de praça no anel de fora, entre as barracas.
  for (let i = 0; i < Math.round(half / 4); i++) {
    const tree = nature.arvore(rnd);
    const side = i % 4;
    const along = (rnd() - 0.5) * (half * 2 - 12);
    const out = half + 6 + rnd() * 9;
    if (side === 0) tree.position.set(along, 0, -out);
    else if (side === 1) tree.position.set(along, 0, out);
    else if (side === 2) tree.position.set(-out, 0, along);
    else tree.position.set(out, 0, along);
    tree.scale.setScalar(1.1 + rnd() * 0.7);
    group.add(tree);
  }

  // Varais de bandeirinhas nas DIAGONAIS do LARGO central (altura ~7 u: por
  // cima de todo mundo), pendurados em postes de madeira nos 4 cantos dele —
  // o largo é a antiga arena inteira; o mapa ampliado cresce em volta.
  const madeiraMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x8a6a44 }));
  const posteGeometry = new THREE.CylinderGeometry(0.08, 0.11, 7.4, 5);
  const corner = 30;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const poste = new THREE.Mesh(posteGeometry, madeiraMaterial);
      poste.position.set(sx * corner, 3.7, sz * corner);
      poste.rotation.z = (rnd() - 0.5) * 0.06;
      group.add(poste);
    }
  }
  const bandeiraGeometry = new THREE.BoxGeometry(0.55, 0.45, 0.05);
  const bandeiraMaterials = [0xd94f4f, 0x3f7ad9, 0xe8c23a, 0x4da84a, 0xd9742a].map((color) =>
    applyVertexSnap(new THREE.MeshLambertMaterial({ color })),
  );
  for (const diag of [1, -1]) {
    const fromX = -corner;
    const fromZ = -corner * diag;
    const toX = corner;
    const toZ = corner * diag;
    const flags = 32;
    const angle = Math.atan2(toZ - fromZ, toX - fromX);
    for (let i = 1; i < flags; i++) {
      const t = i / flags;
      const bandeira = new THREE.Mesh(
        bandeiraGeometry,
        bandeiraMaterials[i % bandeiraMaterials.length]!,
      );
      bandeira.position.set(
        fromX + (toX - fromX) * t,
        7.1 - 2.2 * (4 * t * (1 - t)), // barriga do varal
        fromZ + (toZ - fromZ) * t,
      );
      bandeira.rotation.y = -angle;
      bandeira.rotation.z = (rnd() - 0.5) * 0.3;
      group.add(bandeira);
    }
  }

  // Caixotes de fruta na boca das barracas (por fora da mureta).
  const caixoteMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ map: createCrateTexture() }));
  const caixoteGeometry = new THREE.BoxGeometry(1.1, 0.5, 0.8);
  const frutaGeometry = new THREE.SphereGeometry(0.18, 6, 5);
  const frutaMaterials = [0xe8862a, 0x9ac23a, 0x2f7a3a, 0xd9b02a].map((color) =>
    applyVertexSnap(new THREE.MeshLambertMaterial({ color })),
  );
  for (let i = 0; i < 10; i++) {
    const side = i % 4;
    const along = (rnd() - 0.5) * (half * 2 - 16);
    const out = half + 1.8 + rnd() * 2.5;
    const banca = new THREE.Group();
    const caixote = new THREE.Mesh(caixoteGeometry, caixoteMaterial);
    caixote.position.y = 0.25;
    banca.add(caixote);
    for (let f = 0; f < 3; f++) {
      const fruta = new THREE.Mesh(frutaGeometry, frutaMaterials[(i + f) % frutaMaterials.length]!);
      fruta.position.set((f - 1) * 0.3, 0.6, (rnd() - 0.5) * 0.3);
      banca.add(fruta);
    }
    if (side === 0) banca.position.set(along, 0, -out);
    else if (side === 1) banca.position.set(along, 0, out);
    else if (side === 2) banca.position.set(-out, 0, along);
    else banca.position.set(out, 0, along);
    banca.rotation.y = rnd() * Math.PI;
    group.add(banca);
  }

  // Kombi do feirante, estacionada de qualquer jeito atrás das barracas.
  const kombi = new THREE.Group();
  const kombiCorpo = new THREE.Mesh(
    new THREE.BoxGeometry(4.0, 1.7, 1.8),
    applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xd8e2e4 })),
  );
  kombiCorpo.position.y = 1.15;
  const kombiFaixa = new THREE.Mesh(
    new THREE.BoxGeometry(4.02, 0.7, 1.82),
    applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x3f7ad9 })),
  );
  kombiFaixa.position.y = 0.75;
  const kombiJanelas = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.5, 1.86),
    applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x2a3038 })),
  );
  kombiJanelas.position.y = 1.65;
  kombi.add(kombiCorpo, kombiFaixa, kombiJanelas);
  const rodaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x1c1a20 }));
  const rodaGeometry = new THREE.CylinderGeometry(0.35, 0.35, 0.25, 8);
  for (const sx of [-1.3, 1.3]) {
    for (const sz of [-0.95, 0.95]) {
      const roda = new THREE.Mesh(rodaGeometry, rodaMaterial);
      roda.rotation.x = Math.PI / 2;
      roda.position.set(sx, 0.35, sz);
      kombi.add(roda);
    }
  }
  kombi.position.set(14, 0, half + 6.5);
  kombi.rotation.y = 0.5;
  group.add(kombi);

  // Igrejinha do largo, o marco do mapa, atrás das barracas de +X.
  const igrejaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xe8e2d4 }));
  const telhaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xa05238 }));
  const igreja = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(6, 3.5, 8), igrejaMaterial);
  nave.position.y = 1.75;
  const telhado = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.4, 4), telhaMaterial);
  telhado.position.y = 4.7;
  telhado.rotation.y = Math.PI / 4;
  telhado.scale.z = 1.3;
  const torreIgreja = new THREE.Mesh(new THREE.BoxGeometry(2, 6.5, 2), igrejaMaterial);
  torreIgreja.position.set(0, 3.25, 4.6);
  const torreTopo = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.4, 4), telhaMaterial);
  torreTopo.position.set(0, 7.2, 4.6);
  torreTopo.rotation.y = Math.PI / 4;
  const cruzV = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.1), igrejaMaterial);
  cruzV.position.set(0, 8.3, 4.6);
  const cruzH = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.1), igrejaMaterial);
  cruzH.position.set(0, 8.4, 4.6);
  igreja.add(nave, telhado, torreIgreja, torreTopo, cruzV, cruzH);
  igreja.position.set(half + 12, 0, -8);
  igreja.rotation.y = -Math.PI / 2 + 0.1;
  group.add(igreja);

  // FAZENDA além da borda -X: cerca com porteira, plantação em fileiras,
  // espantalho, galinheiro e o tratorzinho.
  for (const sz of [-1, 1]) {
    const cerca = nature.cerca(42);
    cerca.rotation.y = Math.PI / 2;
    cerca.position.set(-(half + 4), 0, sz * 24);
    group.add(cerca);
  }
  const tufoGeometry = new THREE.ConeGeometry(0.35, 0.75, 5);
  const tufoMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x4d8a3a }));
  for (let row = 0; row < 5; row++) {
    for (let p = 0; p < 9; p++) {
      const tufo = new THREE.Mesh(tufoGeometry, tufoMaterial);
      tufo.position.set(
        -(half + 9 + row * 3.2) + (rnd() - 0.5) * 0.6,
        0.35,
        -18 + p * 4.5 + (rnd() - 0.5) * 1.2,
      );
      tufo.rotation.y = rnd() * Math.PI;
      group.add(tufo);
    }
  }
  // Espantalho de braços abertos no meio da roça.
  const espantalho = new THREE.Group();
  const estaca = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.2, 5), madeiraMaterial);
  estaca.position.y = 1.1;
  const bracos = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.1), madeiraMaterial);
  bracos.position.y = 1.65;
  const camisa = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.8, 0.4),
    applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xb04038 })),
  );
  camisa.position.y = 1.4;
  const palhaMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xd9c27a }));
  const cabeca = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 5), palhaMaterial);
  cabeca.position.y = 2.1;
  const chapeu = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.35, 6), palhaMaterial);
  chapeu.position.y = 2.42;
  espantalho.add(estaca, bracos, camisa, cabeca, chapeu);
  espantalho.position.set(-(half + 14), 0, -26);
  espantalho.rotation.y = 0.4;
  espantalho.rotation.z = 0.06;
  group.add(espantalho);
  // Galinheiro (o mapa tem galinha de sobra).
  const galinheiro = new THREE.Group();
  const casinha = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 1.2), madeiraMaterial);
  casinha.position.y = 0.6;
  const telhadoGalinheiro = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 1.5), telhaMaterial);
  telhadoGalinheiro.position.y = 1.28;
  telhadoGalinheiro.rotation.z = 0.12;
  const portinha = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.5, 0.05),
    applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x2a2420 })),
  );
  portinha.position.set(0, 0.35, 0.62);
  galinheiro.add(casinha, telhadoGalinheiro, portinha);
  galinheiro.position.set(-(half + 8), 0, -31);
  galinheiro.rotation.y = -0.3;
  group.add(galinheiro);
  // Tratorzinho vermelho parado na roça.
  const trator = new THREE.Group();
  const tratorCorpo = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 1.0, 1.3),
    applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xb04038 })),
  );
  tratorCorpo.position.y = 0.95;
  const chamine = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.6, 5), rodaMaterial);
  chamine.position.set(0.8, 1.7, 0);
  trator.add(tratorCorpo, chamine);
  const rodaTraseiraGeometry = new THREE.CylinderGeometry(0.62, 0.62, 0.3, 8);
  for (const sz of [-0.8, 0.8]) {
    const tras = new THREE.Mesh(rodaTraseiraGeometry, rodaMaterial);
    tras.rotation.x = Math.PI / 2;
    tras.position.set(-0.7, 0.62, sz);
    const frente = new THREE.Mesh(rodaGeometry, rodaMaterial);
    frente.rotation.x = Math.PI / 2;
    frente.position.set(0.85, 0.35, sz);
    trator.add(tras, frente);
  }
  trator.position.set(-(half + 18), 0, 8);
  trator.rotation.y = 2.1;
  group.add(trator);
}
