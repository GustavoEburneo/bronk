import * as THREE from 'three';
import type { MapProp } from '../data/mapProps';
import {
  AWNING_VARIANTS,
  BUILDING_VARIANTS,
  FAVELA_VARIANTS,
  createAwningTexture,
  createBuildingTexture,
  createCrateTexture,
  createFavelaTexture,
  makeRng,
} from './jankTextures';
import { applyVertexSnap } from './retro';
import { createNatureProps } from './props';
import type { GroundHeightFn } from './terrain';

/**
 * Desenho do RECHEIO dos mapas (2026-12-03): um grupo de primitivas toscas
 * por `kind` de `data/mapProps.ts`, assentado no relevo. O que aparece aqui é
 * exatamente o que a sim trata como obstáculo (mesma lista, mesmo raio).
 *
 * Nada aqui se preocupa com draw call: são milhares de caixinhas com
 * materiais de cor chapada, e `batchStaticScenery` (staticBatch.ts) refunde
 * tudo em poucos lotes depois. Por isso as geometrias são UNITÁRIAS e
 * compartilhadas (escala no Mesh) e os materiais saem de um cache por cor.
 */
export function buildMapProps(props: readonly MapProp[], ground: GroundHeightFn): THREE.Group {
  const group = new THREE.Group();
  if (props.length === 0) return group;

  const nature = createNatureProps();
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 8);
  const unitCone = new THREE.ConeGeometry(1, 1, 7);
  const unitRoof = new THREE.ConeGeometry(1, 1, 4);
  const unitSphere = new THREE.SphereGeometry(1, 6, 5);

  const flatCache = new Map<number, THREE.MeshLambertMaterial>();
  const flat = (color: number): THREE.MeshLambertMaterial => {
    let material = flatCache.get(color);
    if (material === undefined) {
      material = applyVertexSnap(new THREE.MeshLambertMaterial({ color }));
      flatCache.set(color, material);
    }
    return material;
  };
  const glow = (color: number): THREE.MeshBasicMaterial =>
    applyVertexSnap(new THREE.MeshBasicMaterial({ color }));

  // Texturas criadas sob demanda: cada mapa só paga pelas que usa.
  const lazy = <T>(count: number, make: (variant: number) => T): ((variant: number) => T) => {
    const cache: (T | undefined)[] = new Array<T | undefined>(count).fill(undefined);
    return (variant) => {
      const index = variant % count;
      cache[index] ??= make(index);
      return cache[index]!;
    };
  };
  const textured = (texture: THREE.Texture): THREE.MeshLambertMaterial =>
    applyVertexSnap(new THREE.MeshLambertMaterial({ map: texture }));
  const buildingWall = lazy(BUILDING_VARIANTS, (v) => textured(createBuildingTexture(v)));
  const favelaWall = lazy(FAVELA_VARIANTS, (v) => textured(createFavelaTexture(v)));
  const awning = lazy(AWNING_VARIANTS, (v) => textured(createAwningTexture(v)));
  const crate = lazy(1, () => textured(createCrateTexture()));

  const lampGlow = glow(0xffd98a);
  const waterGlow = glow(0x3f8ab8);
  const lightPool = new THREE.MeshBasicMaterial({
    color: 0xffc96b,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const lakeMaterial = applyVertexSnap(
    new THREE.MeshBasicMaterial({
      color: 0x2f6f8f,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  const shoreMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      color: 0x7a6a4a,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  /** Adiciona uma primitiva unitária escalada ao grupo do prop. */
  const part = (
    parent: THREE.Group,
    geometry: THREE.BufferGeometry,
    material: THREE.Material | THREE.Material[],
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(sx, sy, sz);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const box = (
    parent: THREE.Group,
    material: THREE.Material | THREE.Material[],
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => part(parent, unitBox, material, w, h, d, x, y, z);

  const WALL_COLORS = [0xe8e2d4, 0xe6c86a, 0x8fb7d9, 0xe09a8a, 0xa8cf9a, 0xd9d0c0];
  const CAR_COLORS = [0xc23a32, 0x2f5fb0, 0xd8d8d8, 0x2b2b30, 0xe0b020, 0x3a8a5a, 0x8a8f96];
  const ROOF_TILE = 0xa05238;
  const WOOD = 0x8a6a44;
  const DARK = 0x2a2420;
  const CONCRETE = 0x8f8a82;
  const STONE = 0x8a8880;
  const STRAW = 0xd9c27a;
  const roofGray = flat(0x3a3230);

  /** Caixa com textura de fachada nas 4 paredes e laje lisa em cima/embaixo. */
  const tower = (
    parent: THREE.Group,
    wall: THREE.Material,
    roof: THREE.Material,
    w: number,
    h: number,
    d: number,
  ): void => {
    box(parent, [wall, wall, roof, roof, wall, wall], w, h, d, 0, h / 2, 0);
  };

  const wheels = (parent: THREE.Group, radius: number, dx: number, dz: number, x0 = 0): void => {
    for (const sx of [-dx, dx]) {
      for (const sz of [-dz, dz]) {
        const wheel = part(parent, unitCylinder, flat(0x1c1a20), radius, 0.24, radius, x0 + sx, radius, sz);
        wheel.rotation.x = Math.PI / 2;
      }
    }
  };

  for (const prop of props) {
    const node = new THREE.Group();
    const rnd = makeRng(prop.variant * 7919 + 13);
    const v = prop.variant;
    /** Quanto o prop afunda no chão (encosta: o lado do morro engole a base). */
    let sink = 0.05;
    /** Raio do "pé" para assentar no ponto mais baixo do terreno sob ele. */
    let foot = 0;

    switch (prop.kind) {
      // --- Cidade ---------------------------------------------------------
      case 'predio':
      case 'espigao': {
        const w = prop.radius * (prop.kind === 'predio' ? 1.5 : 1.55);
        const d = prop.radius * (prop.kind === 'predio' ? 1.4 : 1.3);
        tower(node, buildingWall(v), roofGray, w, prop.height, d);
        // Caixa d'água / casa de máquinas no terraço.
        box(node, flat(0x4a4a52), 1.8, 1.3, 1.8, (rnd() - 0.5) * (w - 2.4), prop.height + 0.65, (rnd() - 0.5) * (d - 2.4));
        if (prop.kind === 'espigao') {
          // Marquise na base, de frente para o calçadão.
          box(node, flat(0xcfc8b4), w + 0.6, 0.25, 1.6, 0, 3.2, d / 2 + 0.6);
        }
        node.rotation.z = ((v % 7) - 3) * 0.006; // torto, regra da casa
        foot = prop.radius * 0.8;
        sink = 0.3;
        break;
      }
      case 'esqueleto': {
        for (let floor = 0; floor < 3; floor++) {
          box(node, flat(CONCRETE), 9, 0.5, 7.6, 0, 4 + floor * 4, 0);
        }
        for (const sx of [-4, 4]) {
          for (const sz of [-3.3, 3.3]) box(node, flat(CONCRETE), 0.5, 12.5, 0.5, sx, 6.25, sz);
        }
        // Andaime na frente.
        for (const sx of [-2.2, 2.2]) box(node, flat(0x7a8086), 0.12, 6.5, 0.12, sx, 3.25, 4.3);
        for (const level of [2.2, 4.4]) box(node, flat(WOOD), 4.6, 0.1, 0.7, 0, level, 4.3);
        foot = 4.5;
        sink = 0.3;
        break;
      }
      case 'sobrado': {
        const w = 4.6;
        const d = 4.4;
        const h = prop.height;
        box(node, flat(WALL_COLORS[v % WALL_COLORS.length]!), w, h, d, 0, h / 2, 0);
        const roof = part(node, unitRoof, flat(ROOF_TILE), 3.7, 1.5, 3.7, 0, h + 0.75, 0);
        roof.rotation.y = Math.PI / 4;
        box(node, flat(DARK), 0.95, 1.7, 0.1, -1.1, 0.85, d / 2 + 0.03);
        const floors = h > 4.6 ? 2 : 1;
        for (let floor = 0; floor < floors; floor++) {
          const y = floors === 1 ? h * 0.62 : 1.5 + floor * 2.3;
          box(node, flat(0x3a4a5a), 0.9, 0.8, 0.08, 1.0, y, d / 2 + 0.03);
          box(node, flat(0x3a4a5a), 0.08, 0.8, 0.9, w / 2 + 0.03, y, 0);
        }
        foot = 2.6;
        sink = 0.25;
        break;
      }
      case 'carro': {
        box(node, flat(CAR_COLORS[v % CAR_COLORS.length]!), 3.6, 0.8, 1.6, 0, 0.72, 0);
        box(node, flat(0x2a3038), 1.9, 0.62, 1.44, -0.2, 1.42, 0);
        wheels(node, 0.34, 1.15, 0.82);
        break;
      }
      case 'cacamba': {
        box(node, flat(0xb0582a), 2.6, 1.0, 1.3, 0, 0.55, 0);
        for (let i = 0; i < 2; i++) {
          part(node, unitSphere, flat(0x8a8a90), 0.4, 0.4, 0.4, (rnd() - 0.5) * 1.6, 1.1, (rnd() - 0.5) * 0.6);
        }
        break;
      }
      case 'banca': {
        box(node, flat(0x2f6a4a), 2.4, 2.2, 1.8, 0, 1.1, 0);
        const toldo = box(node, awning(v), 2.8, 0.08, 1.1, 0, 2.2, 1.2);
        toldo.rotation.x = 0.3;
        // Revistas na frente: tirinhas coloridas.
        for (let i = 0; i < 4; i++) {
          box(node, flat([0xd94f4f, 0x3f7ad9, 0xe8c23a, 0x4da84a][i]!), 0.45, 0.5, 0.06, -0.8 + i * 0.53, 1.3, 0.93);
        }
        break;
      }
      case 'monte': {
        part(node, unitCone, flat(v % 2 === 0 ? 0xc9a86a : 0x8a8a90), 1.9, 1.4, 1.9, 0, 0.65, 0);
        break;
      }
      case 'barreira': {
        box(node, flat(0xe8742a), 1.8, 0.9, 0.45, 0, 0.45, 0);
        box(node, flat(0xf0ece0), 1.82, 0.24, 0.47, 0, 0.55, 0);
        break;
      }
      case 'ponto': {
        for (const sx of [-1.4, 1.4]) box(node, flat(0x4a4a52), 0.1, 2.4, 0.1, sx, 1.2, -0.5);
        box(node, flat(0x3f7ad9), 3.2, 0.1, 1.5, 0, 2.45, 0);
        box(node, flat(0x6a8a9a), 3.0, 1.3, 0.06, 0, 1.4, -0.55);
        box(node, flat(WOOD), 2.2, 0.12, 0.5, 0, 0.5, -0.2);
        break;
      }
      case 'poste': {
        part(node, unitCylinder, flat(0x4a4a52), 0.1, 4.4, 0.1, 0, 2.2, 0);
        box(node, flat(0x4a4a52), 1.2, 0.12, 0.12, -0.55, 4.3, 0);
        box(node, lampGlow, 0.5, 0.2, 0.3, -1.05, 4.2, 0);
        // Mancha de luz no asfalto, sob a lâmpada.
        const pool = part(node, unitCylinder, lightPool, 2.6, 0.01, 2.6, -1.05, 0.04, 0);
        pool.userData['decal'] = true;
        node.rotation.z = ((v % 9) - 4) * 0.006;
        break;
      }
      case 'banco': {
        box(node, flat(WOOD), 1.8, 0.1, 0.5, 0, 0.45, 0);
        box(node, flat(WOOD), 1.8, 0.5, 0.08, 0, 0.8, -0.24);
        for (const sx of [-0.75, 0.75]) box(node, flat(0x4a4a52), 0.1, 0.45, 0.45, sx, 0.22, 0);
        break;
      }
      case 'fonte': {
        part(node, unitCylinder, flat(STONE), 2.1, 0.6, 2.1, 0, 0.3, 0);
        part(node, unitCylinder, waterGlow, 1.8, 0.06, 1.8, 0, 0.62, 0);
        part(node, unitCylinder, flat(STONE), 0.3, 1.7, 0.3, 0, 0.85, 0);
        part(node, unitCylinder, flat(STONE), 0.85, 0.16, 0.85, 0, 1.7, 0);
        break;
      }
      case 'cone': {
        part(node, unitCone, flat(0xe8742a), 0.22, 0.7, 0.22, 0, 0.38, 0);
        box(node, flat(0xe8742a), 0.5, 0.06, 0.5, 0, 0.03, 0);
        node.rotation.z = ((v % 5) - 2) * 0.05;
        break;
      }

      // --- Natureza -------------------------------------------------------
      case 'arvore': {
        const tree = nature.arvore(rnd);
        tree.scale.setScalar(prop.size);
        node.add(tree);
        sink = 0.15;
        break;
      }
      case 'coqueiro': {
        const palm = nature.coqueiro(rnd);
        palm.scale.setScalar(prop.size);
        node.add(palm);
        break;
      }
      case 'pedra': {
        const rock = nature.pedra(rnd);
        rock.scale.multiplyScalar(prop.size);
        rock.position.y *= prop.size;
        node.add(rock);
        sink = 0.3;
        break;
      }
      case 'arbusto': {
        const s = prop.size;
        part(node, unitSphere, flat(v % 2 === 0 ? 0x3f6d2e : 0x4d7a35), 0.9 * s, 0.6 * s, 0.9 * s, 0, 0.4 * s, 0);
        break;
      }

      // --- Feira ----------------------------------------------------------
      case 'barraca': {
        const width = 4.6;
        const depth = 2.8;
        const roofH = 2.9;
        box(node, crate(0), width, 1.05, depth, 0, 0.52, 0);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const leg = box(node, flat(WOOD), 0.16, roofH, 0.16, sx * (width / 2 - 0.2), roofH / 2, sz * (depth / 2 - 0.15));
            leg.rotation.z = (rnd() - 0.5) * 0.08;
          }
        }
        const slope = 0.42 + rnd() * 0.12;
        for (const sz of [-1, 1]) {
          const sheet = box(node, awning(v), width + 0.7, 0.08, depth / 2 + 0.55, 0, roofH + 0.28, sz * (depth / 4 + 0.12));
          sheet.rotation.x = -sz * slope;
        }
        // Mercadoria em cima da bancada.
        for (let i = 0; i < 5; i++) {
          part(node, unitSphere, flat([0xe8862a, 0x9ac23a, 0xd9b02a, 0xc23a32][(v + i) % 4]!), 0.2, 0.2, 0.2, -1.6 + i * 0.8, 1.2, 0.4);
        }
        node.rotation.z = ((v % 7) - 3) * 0.008;
        break;
      }
      case 'casinha': {
        const w = 4.6;
        const d = 4.2;
        const h = 2.6;
        const wall = flat(WALL_COLORS[v % WALL_COLORS.length]!);
        box(node, wall, w, h, d, 0, h / 2, 0);
        // Telhado de duas águas: duas chapas de telha + o oitão fechando o vão.
        for (const sz of [-1, 1]) {
          const slab = box(node, flat(ROOF_TILE), w + 0.5, 0.14, d / 2 + 0.7, 0, h + 0.62, sz * (d / 4 + 0.1));
          slab.rotation.x = -sz * 0.55;
        }
        box(node, wall, w - 0.1, 0.9, d * 0.45, 0, h + 0.35, 0);
        box(node, flat(DARK), 0.95, 1.7, 0.1, 0, 0.85, d / 2 + 0.03);
        for (const sx of [-1.5, 1.5]) box(node, flat(0x3a4a5a), 0.8, 0.8, 0.08, sx, 1.5, d / 2 + 0.03);
        if (v % 3 === 0) box(node, flat(0x9a6a5a), 0.5, 1.3, 0.5, 1.4, h + 1.2, -0.8);
        foot = 2.6;
        sink = 0.25;
        break;
      }
      case 'fardo': {
        const bale = part(node, unitCylinder, flat(STRAW), 0.8, 1.5, 0.8, 0, 0.8, 0);
        bale.rotation.z = Math.PI / 2;
        break;
      }
      case 'carroca': {
        box(node, flat(WOOD), 2.2, 0.5, 1.3, 0, 0.95, 0);
        wheels(node, 0.6, 0, 0.8);
        for (const sz of [-0.5, 0.5]) {
          const shaft = box(node, flat(WOOD), 1.8, 0.08, 0.08, 1.9, 0.7, sz);
          shaft.rotation.z = -0.25;
        }
        break;
      }
      case 'poco': {
        part(node, unitCylinder, flat(STONE), 1.0, 0.9, 1.0, 0, 0.45, 0);
        part(node, unitCylinder, flat(0x1c2a3a), 0.8, 0.04, 0.8, 0, 0.9, 0);
        for (const sx of [-0.9, 0.9]) box(node, flat(WOOD), 0.12, 2.0, 0.12, sx, 1.0, 0);
        const roof = box(node, flat(ROOF_TILE), 2.3, 0.1, 1.6, 0, 2.1, 0);
        roof.rotation.x = 0.18;
        break;
      }
      case 'igreja': {
        const white = flat(0xe8e2d4);
        const tile = flat(ROOF_TILE);
        box(node, white, 7, 4.4, 9.5, 0, 2.2, 0);
        const roof = part(node, unitRoof, tile, 5.4, 2.8, 7, 0, 5.8, 0);
        roof.rotation.y = Math.PI / 4;
        box(node, white, 2.4, 8, 2.4, 0, 4, 5.4);
        const steeple = part(node, unitRoof, tile, 1.9, 1.7, 1.9, 0, 8.85, 5.4);
        steeple.rotation.y = Math.PI / 4;
        box(node, white, 0.12, 1.2, 0.12, 0, 10.2, 5.4);
        box(node, white, 0.6, 0.12, 0.12, 0, 10.4, 5.4);
        box(node, flat(DARK), 1.3, 2.2, 0.1, 0, 1.1, 6.63);
        foot = 4.5;
        sink = 0.3;
        break;
      }
      case 'lago': {
        // Disco de água assentado no relevo (vértice a vértice) + margem de
        // lama em volta. Geometria própria, já em coordenadas de mundo.
        for (const [radius, material, lift] of [
          [prop.radius + 1.2, shoreMaterial, 0.05],
          [prop.radius, lakeMaterial, 0.09],
        ] as const) {
          const disc = new THREE.CircleGeometry(radius, 22);
          disc.rotateX(-Math.PI / 2);
          disc.translate(prop.x, 0, prop.z);
          const positions = disc.getAttribute('position') as THREE.BufferAttribute;
          const level = ground(prop.x, prop.z);
          for (let i = 0; i < positions.count; i++) {
            // A água é plana no nível do centro; só sobe onde o chão a cobriria.
            const terrain = ground(positions.getX(i), positions.getZ(i));
            positions.setY(i, Math.max(level, terrain) + lift);
          }
          group.add(new THREE.Mesh(disc, material));
        }
        continue; // já está em coordenadas de mundo: não passa pelo assentamento
      }
      case 'tufo': {
        part(node, unitCone, flat(0x4d8a3a), 0.35, 0.75, 0.35, 0, 0.36, 0);
        break;
      }
      case 'cerca': {
        node.add(nature.cerca(prop.size));
        break;
      }
      case 'espantalho': {
        part(node, unitCylinder, flat(WOOD), 0.08, 2.2, 0.08, 0, 1.1, 0);
        box(node, flat(WOOD), 1.8, 0.1, 0.1, 0, 1.65, 0);
        box(node, flat(0xb04038), 0.7, 0.8, 0.4, 0, 1.4, 0);
        part(node, unitSphere, flat(STRAW), 0.28, 0.28, 0.28, 0, 2.1, 0);
        part(node, unitCone, flat(STRAW), 0.45, 0.35, 0.45, 0, 2.42, 0);
        node.rotation.z = 0.06;
        break;
      }

      // --- Rio ------------------------------------------------------------
      case 'barraco': {
        const w = 2.9 * prop.size;
        const h = prop.height;
        box(node, favelaWall(v), w, h, w, 0, h / 2, 0);
        box(node, flat(0x9a938a), w + 0.3, 0.14, w + 0.3, 0, h + 0.07, 0);
        if (v % 3 === 0) {
          // Puxadinho: o segundo andar menor, com outra cor, fora de prumo.
          const top = box(node, favelaWall(v + 1), w * 0.7, 1.8, w * 0.75, w * 0.1, h + 1.04, -w * 0.08);
          top.rotation.y = 0.12;
          box(node, flat(0x9a938a), w * 0.75, 0.12, w * 0.8, w * 0.1, h + 2.0, -w * 0.08);
        } else if (v % 3 === 1) {
          // Caixa d'água azul na laje.
          part(node, unitCylinder, flat(0x3f7ad9), 0.45, 0.7, 0.45, w * 0.2, h + 0.5, w * 0.15);
        }
        node.rotation.z = ((v % 7) - 3) * 0.01;
        foot = 1.6;
        sink = 0.4;
        break;
      }
      case 'quiosque': {
        part(node, unitCylinder, flat(0xd8d4c8), 1.5, 1.1, 1.5, 0, 0.55, 0);
        part(node, unitCylinder, flat(0x5a3c22), 0.1, 1.6, 0.1, 0, 1.6, 0);
        part(node, unitCone, flat(0xc2a95a), 2.4, 1.3, 2.4, 0, 2.7, 0);
        node.rotation.z = ((v % 5) - 2) * 0.015;
        break;
      }
      default: {
        const unhandled: never = prop.kind;
        throw new Error(`prop de mapa sem desenho: ${String(unhandled)}`);
      }
    }

    // Assenta no relevo: props largos descem até o ponto MAIS BAIXO do chão
    // sob o pé, para nenhum canto ficar no ar na encosta.
    let base = ground(prop.x, prop.z);
    if (foot > 0) {
      base = Math.min(
        base,
        ground(prop.x + foot, prop.z),
        ground(prop.x - foot, prop.z),
        ground(prop.x, prop.z + foot),
        ground(prop.x, prop.z - foot),
      );
    }
    node.position.set(prop.x, base - sink, prop.z);
    node.rotation.y = prop.rot;
    group.add(node);
  }

  return group;
}
