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
import { createLoft } from './loft';
import { createNatureProps } from './props';
import type { GroundHeightFn } from './terrain';
import {
  SIGN_RECTS,
  ZEBRA_RECT,
  createWorldAtlasTexture,
  type AtlasRect,
  type SignId,
} from './worldTextures';
import { INK_HEX } from './palette';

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

  // PLACAS PINTADAS À MÃO (2026-12-07, passe de arte do mundo): todas saem de
  // UM atlas e UM material — no lote estático isso custa um draw call por
  // célula visível, não importa quantas placas o mapa tenha. Emissivo leve
  // (o próprio desenho) para a tinta ler no entardecer.
  let atlasMaterial: THREE.MeshLambertMaterial | null = null;
  const atlas = (): THREE.MeshLambertMaterial => {
    if (atlasMaterial === null) {
      const texture = createWorldAtlasTexture();
      atlasMaterial = applyVertexSnap(
        new THREE.MeshLambertMaterial({
          map: texture,
          emissive: 0xffffff,
          emissiveMap: texture,
          emissiveIntensity: 0.3,
        }),
      );
    }
    return atlasMaterial;
  };
  /** Plano unitário com o UV recortado numa região do atlas (cache por região). */
  const atlasPlanes = new Map<string, THREE.PlaneGeometry>();
  const atlasPlane = (rect: AtlasRect, share = 1): THREE.PlaneGeometry => {
    const key = `${rect[0]}|${rect[1]}|${share}`;
    let plane = atlasPlanes.get(key);
    if (plane === undefined) {
      plane = new THREE.PlaneGeometry(1, 1);
      const uv = plane.getAttribute('uv') as THREE.BufferAttribute;
      const u1 = rect[0] + (rect[2] - rect[0]) * share;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) < 0.5 ? rect[0] : u1, uv.getY(i) < 0.5 ? rect[1] : rect[3]);
      }
      atlasPlanes.set(key, plane);
    }
    return plane;
  };
  /**
   * Tabuleta de duas faces (lê de qualquer lado da câmera): tábua escura +
   * um plano pintado de cada lado. Devolve o grupo para quem quiser entortar.
   */
  const board = (
    parent: THREE.Group,
    rect: AtlasRect,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    share = 1,
  ): THREE.Group => {
    const plaque = new THREE.Group();
    plaque.position.set(x, y, z);
    box(plaque, flat(0x2a2420), w + 0.08, h + 0.08, 0.06, 0, 0, 0);
    const geometry = atlasPlane(rect, share);
    part(plaque, geometry, atlas(), w, h, 1, 0, 0, 0.04);
    const back = part(plaque, geometry, atlas(), w, h, 1, 0, 0, -0.04);
    back.rotation.y = Math.PI;
    parent.add(plaque);
    return plaque;
  };
  const sign = (
    parent: THREE.Group,
    id: SignId,
    w: number,
    x: number,
    y: number,
    z: number,
  ): THREE.Group => board(parent, SIGN_RECTS[id], w, w * 0.3125, x, y, z);
  const FEIRA_SIGNS: readonly SignId[] = ['pastel', 'caldo', 'gelo', 'tresPorDez', 'panela'];
  const KITE_COLORS = [INK_HEX.vermelho, INK_HEX.amarelo, INK_HEX.azul, INK_HEX.verde, INK_HEX.laranja];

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

  // Carro: duas cascas compartilhadas (o loft nasce no Z; gira para o +X).
  const carBody = createLoft(
    [
      { z: -1.85, w: 1.4, h: 0.45, y: 0.74 },
      { z: -1.65, w: 1.7, h: 0.8, y: 0.74 },
      { z: 0.9, w: 1.7, h: 0.82, y: 0.74 },
      { z: 1.6, w: 1.62, h: 0.62, y: 0.68 },
      { z: 1.85, w: 1.4, h: 0.4, y: 0.64 },
    ],
    6,
    0.5,
  );
  carBody.rotateY(Math.PI / 2);
  const carCabin = createLoft(
    [
      { z: -1.35, w: 1.3, h: 0.2, y: 1.16 },
      { z: -0.95, w: 1.5, h: 0.72, y: 1.4 },
      { z: 0.25, w: 1.5, h: 0.72, y: 1.4 },
      { z: 0.85, w: 1.3, h: 0.2, y: 1.16 },
    ],
    6,
    0.5,
  );
  carCabin.rotateY(Math.PI / 2);

  const WALL_COLORS = [0xe8e2d4, 0xe6c86a, 0x8fb7d9, 0xe09a8a, 0xa8cf9a, 0xd9d0c0];
  const CAR_COLORS = [INK_HEX.vermelho, INK_HEX.azul, INK_HEX.papel, 0x2b2b30, INK_HEX.amarelo, INK_HEX.verde, INK_HEX.laranja];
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
        // Carro popular em casca de loft (lataria bojuda + capota de vidro
        // escuro), faróis acesos e, em um a cada três, o colchão amarrado no
        // teto. Cor chapada: tudo cai no lote único do cenário.
        part(node, carBody, flat(CAR_COLORS[v % CAR_COLORS.length]!), 1, 1, 1, 0, 0, 0);
        part(node, carCabin, flat(0x1c2630), 1, 1, 1, 0, 0, 0);
        for (const sz of [-0.5, 0.5]) box(node, lampGlow, 0.06, 0.2, 0.3, 1.83, 0.78, sz);
        box(node, flat(INK_HEX.preto), 0.1, 0.16, 1.7, 1.84, 0.46, 0);
        wheels(node, 0.38, 1.15, 0.84);
        if (v % 3 === 0) {
          const mattress = box(node, flat(INK_HEX.papel), 2.1, 0.24, 1.3, -0.25, 1.9, 0);
          mattress.rotation.set(0, (rnd() - 0.5) * 0.3, 0.05);
          for (const sx of [-0.8, 0.3]) box(node, flat(INK_HEX.azul), 0.12, 0.28, 1.36, sx, 1.9, 0);
        }
        break;
      }
      case 'cacamba': {
        // Caçamba de entulho: boca mais larga que o fundo, letreiro de
        // disk-entulho nos dois lados e — em metade delas — o sofá que a
        // placa pediu para não jogar.
        box(node, flat(0xb4501f), 2.5, 0.9, 1.2, 0, 0.5, 0);
        box(node, flat(0x7a3410), 2.9, 0.16, 1.55, 0, 1.0, 0);
        for (const sx of [-1, 1]) {
          const lug = box(node, flat(0x7a3410), 0.18, 0.5, 0.5, sx * 1.36, 0.62, 0);
          lug.rotation.z = sx * 0.3;
        }
        for (const sz of [-1, 1]) {
          const plaque = sign(node, 'entulho', 2.1, 0, 0.5, sz * 0.63);
          plaque.rotation.z = (rnd() - 0.5) * 0.08;
        }
        if (v % 2 === 0) {
          const sofa = new THREE.Group();
          box(sofa, flat(INK_HEX.vermelho), 1.5, 0.4, 0.75, 0, 0, 0);
          box(sofa, flat(0xb3161e), 1.5, 0.7, 0.22, 0, 0.35, -0.3);
          for (const sx of [-0.72, 0.72]) box(sofa, flat(0xb3161e), 0.2, 0.34, 0.75, sx, 0.3, 0);
          box(sofa, flat(INK_HEX.amarelo), 0.5, 0.12, 0.45, 0.25, 0.24, 0.05); // almofada sobrevivente
          sofa.position.set((rnd() - 0.5) * 0.5, 1.35, 0);
          sofa.rotation.set(0.25, (rnd() - 0.5) * 0.8, 0.55);
          node.add(sofa);
        } else {
          for (let i = 0; i < 3; i++) {
            part(node, unitSphere, flat(i === 1 ? 0xd9a441 : 0x8a8a90), 0.42, 0.36, 0.42, (rnd() - 0.5) * 1.7, 1.12, (rnd() - 0.5) * 0.6);
          }
        }
        break;
      }
      case 'banca': {
        box(node, flat(0x2f6a4a), 2.4, 2.2, 1.8, 0, 1.1, 0);
        const toldo = box(node, awning(v), 2.8, 0.08, 1.1, 0, 2.2, 1.2);
        toldo.rotation.x = 0.3;
        // Letreiro em cima do teto: é o que a câmera de cima lê.
        const letreiro = sign(node, 'jornal', 2.5, 0, 2.62, 0.2);
        letreiro.rotation.z = ((v % 5) - 2) * 0.025;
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
        // Cavalete de obra: pés em A, travessa de fita zebrada e, em um a
        // cada três, a placa que explica a avenida.
        for (const sx of [-0.78, 0.78]) {
          for (const lean of [-1, 1]) {
            const leg = box(node, flat(0x4a4a52), 0.1, 1.05, 0.1, sx, 0.5, lean * 0.16);
            leg.rotation.x = -lean * 0.3;
          }
        }
        const tape = board(node, ZEBRA_RECT, 1.9, 0.3, 0, 0.86, 0, 0.42);
        tape.rotation.z = ((v % 5) - 2) * 0.03;
        if (v % 3 === 0) {
          const plaque = sign(node, 'obra', 1.7, 0, 0.42, 0);
          plaque.rotation.z = ((v % 7) - 3) * 0.02;
        } else {
          const low = board(node, ZEBRA_RECT, 1.9, 0.26, 0, 0.45, 0, 0.42);
          low.rotation.z = ((v % 4) - 1.5) * -0.04;
        }
        break;
      }
      case 'ponto': {
        for (const sx of [-1.4, 1.4]) box(node, flat(0x4a4a52), 0.1, 2.4, 0.1, sx, 1.2, -0.5);
        box(node, flat(0x3f7ad9), 3.2, 0.1, 1.5, 0, 2.45, 0);
        box(node, flat(0x6a8a9a), 3.0, 1.3, 0.06, 0, 1.4, -0.55);
        box(node, flat(WOOD), 2.2, 0.12, 0.5, 0, 0.5, -0.2);
        // Testeira do abrigo: o horário oficial da linha.
        const testeira = sign(node, 'onibus', 2.4, 0, 2.9, 0.1);
        testeira.rotation.z = ((v % 5) - 2) * 0.02;
        break;
      }
      case 'poste': {
        part(node, unitCylinder, flat(0x4a4a52), 0.1, 4.4, 0.1, 0, 2.2, 0);
        box(node, flat(0x4a4a52), 1.2, 0.12, 0.12, -0.55, 4.3, 0);
        box(node, lampGlow, 0.5, 0.2, 0.3, -1.05, 4.2, 0);
        // Mancha de luz no asfalto, sob a lâmpada.
        const pool = part(node, unitCylinder, lightPool, 2.6, 0.01, 2.6, -1.05, 0.04, 0);
        pool.userData['decal'] = true;
        // "Gato" de luz: o nó de fio preto no alto de todo poste.
        for (let i = 0; i < 3; i++) {
          const wire = box(node, flat(INK_HEX.preto), 0.7 + rnd() * 0.5, 0.05, 0.05, 0.1, 3.75 + i * 0.14, 0);
          wire.rotation.set(0, rnd() * Math.PI, (rnd() - 0.5) * 0.9);
        }
        if (v % 3 === 0) {
          // Tênis pendurado pelo cadarço no braço da lâmpada.
          box(node, flat(INK_HEX.papel), 0.03, 0.7, 0.03, -0.5, 3.9, 0);
          for (const sz of [-0.09, 0.09]) {
            const shoe = box(node, flat(sz < 0 ? INK_HEX.vermelho : INK_HEX.papel), 0.32, 0.16, 0.14, -0.46, 3.5 + sz, sz);
            shoe.rotation.z = 0.5 + sz * 3;
          }
        }
        // (Sem lambe-lambe do atlas aqui: poste tem em TODA célula do mapa, e
        // cada célula com placa custa um draw call a mais.)
        if (v % 2 === 0) {
          const paper = box(node, flat(v % 4 === 0 ? INK_HEX.amarelo : INK_HEX.papel), 0.34, 0.46, 0.03, 0, 1.55, 0.11);
          paper.rotation.z = (rnd() - 0.5) * 0.3;
          box(node, flat(INK_HEX.vermelho), 0.26, 0.1, 0.035, 0, 1.64, 0.112).rotation.z = paper.rotation.z;
        }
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
        // Cone de obra gordo, com as duas faixas brancas (lê de longe).
        part(node, unitCone, flat(INK_HEX.laranja), 0.27, 0.8, 0.27, 0, 0.43, 0);
        part(node, unitCylinder, flat(INK_HEX.papel), 0.19, 0.11, 0.19, 0, 0.3, 0);
        part(node, unitCylinder, flat(INK_HEX.papel), 0.115, 0.09, 0.115, 0, 0.52, 0);
        box(node, flat(0xe4560c), 0.58, 0.06, 0.58, 0, 0.03, 0);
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
        // Tabuleta do feirante na cumeeira da lona: lê de cima e de longe.
        const tabuleta = sign(node, FEIRA_SIGNS[v % FEIRA_SIGNS.length]!, 3.3, 0, roofH + 1.42, 0);
        tabuleta.rotation.z = ((v % 5) - 2) * 0.03;
        for (const sx of [-1.2, 1.2]) box(node, flat(WOOD), 0.1, 0.9, 0.1, sx, roofH + 0.75, 0);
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
        // Carga: melancias empilhadas (uma já rachada) e a placa do preço.
        for (let i = 0; i < 5; i++) {
          const melon = part(node, unitSphere, flat(i === 3 ? INK_HEX.vermelho : i % 2 === 0 ? INK_HEX.verde : INK_HEX.verdeFundo), 0.36, 0.3, 0.3, -0.7 + (i % 3) * 0.7, 1.42 + (i > 2 ? 0.42 : 0), i > 2 ? 0 : (rnd() - 0.5) * 0.5);
          melon.rotation.y = rnd() * Math.PI;
        }
        const preco = sign(node, 'tresPorDez', 1.7, -0.1, 2.45, -0.5);
        preco.rotation.z = -0.06;
        box(node, flat(WOOD), 0.08, 1.3, 0.08, -0.1, 1.75, -0.5);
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
        // Camisa amarela com faixa verde (de time nenhum) e remendo.
        box(node, flat(INK_HEX.amarelo), 0.74, 0.82, 0.4, 0, 1.4, 0);
        box(node, flat(INK_HEX.verde), 0.76, 0.2, 0.42, 0, 1.5, 0);
        box(node, flat(INK_HEX.vermelho), 0.2, 0.2, 0.02, 0.18, 1.2, 0.21);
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
          part(node, unitCylinder, flat(INK_HEX.azul), 0.5, 0.75, 0.5, w * 0.2, h + 0.52, w * 0.15);
          part(node, unitCylinder, flat(0x4a6cf0), 0.54, 0.08, 0.54, w * 0.2, h + 0.92, w * 0.15);
        } else {
          // Laje para alugar: a placa, a churrasqueira de tambor e a cadeira de praia.
          const placa = sign(node, 'laje', Math.min(2.6, w * 0.9), 0, h + 0.62, -w * 0.3);
          placa.rotation.z = ((v % 5) - 2) * 0.03;
          part(node, unitCylinder, flat(0x2a2420), 0.26, 0.5, 0.26, w * 0.25, h + 0.4, w * 0.2);
          part(node, unitCylinder, glow(INK_HEX.laranja), 0.22, 0.04, 0.22, w * 0.25, h + 0.67, w * 0.2);
          const chair = box(node, flat(INK_HEX.amarelo), 0.5, 0.06, 0.5, -w * 0.22, h + 0.36, w * 0.22);
          chair.rotation.y = 0.5;
          const chairBack = box(node, flat(INK_HEX.verde), 0.5, 0.5, 0.06, -w * 0.3, h + 0.6, w * 0.08);
          chairBack.rotation.set(-0.3, 0.5, 0);
        }
        if (v % 4 === 0) {
          // Pipa enroscada na antena: o losango de duas cores e a rabiola.
          const kite = new THREE.Group();
          box(kite, flat(0x4a4a52), 0.05, 2.0, 0.05, 0, 1.0, 0);
          const sail = box(kite, flat(KITE_COLORS[v % KITE_COLORS.length]!), 0.8, 0.8, 0.04, 0.15, 2.2, 0);
          sail.rotation.z = Math.PI / 4;
          const half = box(kite, flat(KITE_COLORS[(v + 2) % KITE_COLORS.length]!), 0.4, 0.4, 0.05, 0.15, 2.48, 0);
          half.rotation.z = Math.PI / 4;
          for (let i = 0; i < 4; i++) {
            box(kite, flat(i % 2 === 0 ? INK_HEX.papel : INK_HEX.vermelho), 0.14, 0.1, 0.03, 0.3 + i * 0.16, 1.55 - i * 0.2, 0);
          }
          kite.position.set(-w * 0.32, h, -w * 0.3);
          kite.rotation.set(0, rnd() * Math.PI, 0.12);
          node.add(kite);
        }
        node.rotation.z = ((v % 7) - 3) * 0.01;
        foot = 1.6;
        sink = 0.4;
        break;
      }
      case 'quiosque': {
        part(node, unitCylinder, flat(0xd8d4c8), 1.5, 1.1, 1.5, 0, 0.55, 0);
        part(node, unitCylinder, flat(0x5a3c22), 0.1, 1.6, 0.1, 0, 1.6, 0);
        part(node, unitCone, flat(0xd9a441), 2.4, 1.3, 2.4, 0, 2.7, 0);
        // Totem no bico do chapéu de palha: o que o quiosque vende (ou grita).
        // Duas tabuletas em cruz: lê de qualquer lado que a câmera vier.
        const totem = sign(node, v % 2 === 0 ? 'coco' : 'mate', 2.5, 0, 3.75, 0);
        totem.rotation.z = ((v % 5) - 2) * 0.03;
        const cross = sign(node, v % 2 === 0 ? 'mate' : 'coco', 2.5, 0, 3.75, 0);
        cross.rotation.set(0, Math.PI / 2, ((v % 3) - 1) * 0.04);
        // Cocos verdes empilhados no balcão.
        for (let i = 0; i < 4; i++) {
          const a = v + i * 0.7;
          part(node, unitSphere, flat(i % 2 === 0 ? 0x3fae3a : 0x2a8a2c), 0.22, 0.26, 0.22, Math.cos(a) * 1.15, 1.3 + (i === 3 ? 0.3 : 0), Math.sin(a) * 1.15);
        }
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
