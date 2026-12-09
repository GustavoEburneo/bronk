import * as THREE from 'three';
import type { World } from '../sim/world';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createLoft } from './loft';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';
import {
  createBotijaoTexture,
  createOratorioTexture,
  createSantinhoTexture,
} from './worldTextures';
import { INK_HEX } from './palette';

/**
 * Objetos de jogo da leva de 2026-12-03 que NÃO são cenário estático (por
 * isso ficam fora do lote de `staticBatch`): os BOTIJÕES (somem ao explodir e
 * voltam) e os SANTINHOS de maldição (somem ao serem aceitos). Grupos criados
 * uma vez por partida, na ordem de `world.explosives`/`world.shrines`; por
 * frame só mudam visibilidade, escala e cor — zero alocação.
 */
export interface WorldObjectsView {
  readonly group: THREE.Group;
  update(world: World): void;
}

/** Duração (em ticks da sim) do clarão da explosão. */
const BLAST_TICKS = 24;

interface BarrelSlot {
  root: THREE.Group;
  body: THREE.Group;
  tank: THREE.Mesh;
  blast: THREE.Mesh;
  ring: THREE.Mesh;
}

interface ShrineSlot {
  root: THREE.Group;
  flame: THREE.Mesh;
  halo: THREE.Mesh;
}

export function createWorldObjectsView(world: World, ground: GroundHeightFn): WorldObjectsView {
  const group = new THREE.Group();
  const blastRadius = world.data.explosives.blastRadius;

  // --- Botijões -------------------------------------------------------------
  // Repaginados em 2026-12-07: perfil torneado de botijão de cozinha (pé,
  // barriga, ombro, gargalo) com alça de arame, azul-bic com "GÁS" pintado à
  // mão, ferrugem e etiqueta. Emissivo leve: é ARMA do cenário, tem de ler.
  const tankTexture = createBotijaoTexture();
  const tankMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      map: tankTexture,
      emissive: 0xffffff,
      emissiveMap: tankTexture,
      emissiveIntensity: 0.3,
      flatShading: true,
    }),
  );
  // Pavio aceso: a mesma pintura tingida de brasa.
  const tankHotMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      map: tankTexture,
      color: 0xff8a4a,
      emissive: 0xd02a00,
      flatShading: true,
    }),
  );
  const capMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: INK_HEX.papel, emissive: 0x4a463a, flatShading: true }),
  );
  const warnMaterial = new THREE.MeshBasicMaterial({
    color: INK_HEX.laranja,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const tankGeometry = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.001, 0),
      new THREE.Vector2(0.4, 0),
      new THREE.Vector2(0.38, 0.1),
      new THREE.Vector2(0.54, 0.24),
      new THREE.Vector2(0.56, 0.86),
      new THREE.Vector2(0.4, 1.12),
      new THREE.Vector2(0.17, 1.24),
      new THREE.Vector2(0.001, 1.26),
    ],
    9,
  );
  // Alça de arame + registro, numa peça só.
  const collar = new THREE.TorusGeometry(0.27, 0.05, 4, 8);
  collar.rotateX(Math.PI / 2);
  collar.translate(0, 1.5, 0);
  const valve = new THREE.CylinderGeometry(0.09, 0.12, 0.3, 6);
  valve.translate(0, 1.36, 0);
  const posts = [0, 2.1, 4.2].map((angle) => {
    const post = new THREE.BoxGeometry(0.06, 0.3, 0.06);
    post.translate(Math.cos(angle) * 0.27, 1.36, Math.sin(angle) * 0.27);
    return post;
  });
  const capGeometry = mergeGeometries([collar, valve, ...posts]);
  const ringGeometry = new THREE.RingGeometry(blastRadius - 0.35, blastRadius, 40);
  ringGeometry.rotateX(-Math.PI / 2);
  const blastGeometry = new THREE.SphereGeometry(1, 16, 10);

  const barrels: BarrelSlot[] = world.explosives.map((barrel, index) => {
    const root = new THREE.Group();
    root.position.set(barrel.x, ground(barrel.x, barrel.z), barrel.z);
    const body = new THREE.Group();
    const tank = new THREE.Mesh(tankGeometry, tankMaterial);
    const cap = new THREE.Mesh(capGeometry, capMaterial);
    body.add(tank, cap);
    // Cada um largado de um jeito: virado e meio tombado.
    body.rotation.set(0, index * 2.4, ((index % 3) - 1) * 0.07);
    // Faixa do raio da explosão: só aparece com o pavio aceso.
    const ring = new THREE.Mesh(ringGeometry, warnMaterial);
    ring.position.y = 0.08;
    ring.visible = false;
    // Clarão: material próprio (a opacidade de cada um anda sozinha).
    const blast = new THREE.Mesh(
      blastGeometry,
      new THREE.MeshBasicMaterial({
        color: 0xffc23a,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    blast.position.y = 0.8;
    blast.visible = false;
    root.add(body, ring, blast);
    group.add(root);
    return { root, body, tank, blast, ring };
  });

  // --- Santinhos ------------------------------------------------------------
  // Repaginados em 2026-12-07: ORATÓRIO de beira de estrada — nicho de reboco
  // lilás em casca arredondada (loft), barra de azulejo, telhadinho torto, o
  // santinho de papel na boca (aceso) e duas velas.
  const plaster = createOratorioTexture();
  const stoneMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ map: plaster, emissive: 0x241432, flatShading: true }),
  );
  const roofMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0x7a2fc0, emissive: 0x2a0a4a, flatShading: true }),
  );
  const cardTexture = createSantinhoTexture();
  const cardMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      map: cardTexture,
      emissive: 0xffffff,
      emissiveMap: cardTexture,
      emissiveIntensity: 0.55,
    }),
  );
  const candleMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: INK_HEX.papel, emissive: 0x6a6456 }),
  );
  const flameMaterial = new THREE.MeshBasicMaterial({ color: 0xd68cff });
  const haloMaterial = new THREE.MeshBasicMaterial({
    color: 0xb56fe0,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  // Corpo: base larga → nicho → topo arredondado, numa casca só (eixo Y).
  const bodyGeometry = createLoft(
    [
      { z: 0, w: 1.3, h: 1.2, y: 0 },
      { z: 0.45, w: 1.25, h: 1.15, y: 0 },
      { z: 0.5, w: 0.95, h: 0.8, y: 0 },
      { z: 1.7, w: 1.05, h: 0.85, y: 0.04 },
      { z: 2.05, w: 0.6, h: 0.6, y: 0.04 },
    ],
    6,
    0.55,
  );
  bodyGeometry.rotateX(-Math.PI / 2); // o loft nasce deitado no Z: põe de pé
  const roofGeometry = new THREE.ConeGeometry(0.95, 0.55, 4);
  roofGeometry.rotateY(Math.PI / 4);
  const cardGeometry = new THREE.PlaneGeometry(0.62, 0.93);
  const candleGeometry = mergeGeometries(
    [-0.42, 0.42].map((x, n) => {
      const candle = new THREE.CylinderGeometry(0.06, 0.07, 0.3 + n * 0.12, 5);
      candle.translate(x, 0.62 + n * 0.06, 0.42);
      return candle;
    }),
  );
  const flameGeometry = new THREE.OctahedronGeometry(0.2);
  const haloGeometry = new THREE.RingGeometry(
    world.data.shrines.radius - 0.2,
    world.data.shrines.radius,
    32,
  );
  haloGeometry.rotateX(-Math.PI / 2);

  const shrines: ShrineSlot[] = world.shrines.map((shrine, index) => {
    const root = new THREE.Group();
    root.position.set(shrine.x, ground(shrine.x, shrine.z), shrine.z);
    const shell = new THREE.Group();
    const body = new THREE.Mesh(bodyGeometry, stoneMaterial);
    const roof = new THREE.Mesh(roofGeometry, roofMaterial);
    roof.position.y = 2.2;
    roof.rotation.z = 0.08;
    const card = new THREE.Mesh(cardGeometry, cardMaterial);
    card.position.set(0, 1.12, 0.45);
    card.rotation.z = -0.06; // colado torto
    const candles = new THREE.Mesh(candleGeometry, candleMaterial);
    shell.add(body, roof, card, candles);
    // De frente para o centro do mapa (de onde o jogador costuma vir).
    shell.rotation.y = Math.atan2(-shrine.x, -shrine.z) + ((index % 3) - 1) * 0.2;
    const flame = new THREE.Mesh(flameGeometry, flameMaterial);
    flame.position.y = 2.9;
    const halo = new THREE.Mesh(haloGeometry, haloMaterial);
    halo.position.y = 0.07;
    root.add(shell, flame, halo);
    group.add(root);
    return { root, flame, halo };
  });

  return {
    group,
    update(current: World): void {
      const fuseSec = current.data.explosives.fuseSec;
      for (let i = 0; i < barrels.length; i++) {
        const slot = barrels[i]!;
        const barrel = current.explosives[i];
        if (barrel === undefined) {
          slot.root.visible = false;
          continue;
        }
        slot.root.visible = true;
        const lit = barrel.state === 'fuse';
        slot.body.visible = barrel.state !== 'cooldown';
        slot.ring.visible = lit;
        if (lit) {
          // Pavio: pisca cada vez mais rápido e incha um pouco.
          const t = 1 - barrel.timer / fuseSec;
          const blink = Math.sin(current.time * (18 + t * 40)) > 0;
          slot.tank.material = blink ? tankHotMaterial : tankMaterial;
          slot.body.scale.setScalar(1 + t * 0.25);
          // Treme no lugar: vai estourar.
          slot.body.position.x = Math.sin(current.time * 61) * 0.04 * t;
        } else if (slot.body.scale.x !== 1) {
          slot.body.scale.setScalar(1);
          slot.body.position.x = 0;
          slot.tank.material = tankMaterial;
        }
        // Clarão: esfera que cresce até o raio e some.
        const since = barrel.blastTick < 0 ? BLAST_TICKS : current.tickCount - barrel.blastTick;
        if (since >= 0 && since < BLAST_TICKS) {
          const t = since / BLAST_TICKS;
          const eased = 1 - (1 - t) * (1 - t);
          slot.blast.visible = true;
          slot.blast.scale.setScalar(Math.max(0.01, eased * blastRadius));
          (slot.blast.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - t);
        } else if (slot.blast.visible) {
          slot.blast.visible = false;
        }
      }

      const channel = current.shrineChannel;
      for (let i = 0; i < shrines.length; i++) {
        const slot = shrines[i]!;
        const shrine = current.shrines[i];
        if (shrine === undefined || shrine.taken) {
          slot.root.visible = false;
          continue;
        }
        slot.root.visible = true;
        slot.flame.position.y = 2.9 + Math.sin(current.time * 3 + i) * 0.15;
        slot.flame.rotation.y = current.time * 2 + i;
        // Com o jogador em cima a auréola pulsa: "está aceitando".
        const active = channel.index === i;
        const pulse = active ? 1 + Math.sin(current.time * 14) * 0.08 : 1;
        slot.halo.scale.set(pulse, 1, pulse);
      }
    },
  };
}
