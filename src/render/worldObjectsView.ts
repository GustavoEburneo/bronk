import * as THREE from 'three';
import type { World } from '../sim/world';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';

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
  const tankMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x2f6fd0 }));
  const tankHotMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0xff5a2a, emissive: 0xb02000 }),
  );
  const capMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xc8ccd2 }));
  const warnMaterial = new THREE.MeshBasicMaterial({
    color: 0xff7a1a,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const tankGeometry = new THREE.CylinderGeometry(0.42, 0.46, 1.0, 10);
  const shoulderGeometry = new THREE.SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const capGeometry = new THREE.CylinderGeometry(0.14, 0.14, 0.22, 8);
  const ringGeometry = new THREE.RingGeometry(blastRadius - 0.35, blastRadius, 40);
  ringGeometry.rotateX(-Math.PI / 2);
  const blastGeometry = new THREE.SphereGeometry(1, 16, 10);

  const barrels: BarrelSlot[] = world.explosives.map((barrel) => {
    const root = new THREE.Group();
    root.position.set(barrel.x, ground(barrel.x, barrel.z), barrel.z);
    const body = new THREE.Group();
    const tank = new THREE.Mesh(tankGeometry, tankMaterial);
    tank.position.y = 0.5;
    const shoulder = new THREE.Mesh(shoulderGeometry, tankMaterial);
    shoulder.position.y = 1.0;
    const cap = new THREE.Mesh(capGeometry, capMaterial);
    cap.position.y = 1.45;
    body.add(tank, shoulder, cap);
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
    return { root, body, blast, ring };
  });

  // --- Santinhos ------------------------------------------------------------
  const stoneMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x6b5a7a }));
  const nicheMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x3a2c4a }));
  const flameMaterial = new THREE.MeshBasicMaterial({ color: 0xd68cff });
  const haloMaterial = new THREE.MeshBasicMaterial({
    color: 0xb56fe0,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const baseGeometry = new THREE.BoxGeometry(1.1, 0.5, 1.1);
  const nicheGeometry = new THREE.BoxGeometry(0.8, 1.2, 0.7);
  const roofGeometry = new THREE.ConeGeometry(0.78, 0.5, 4);
  roofGeometry.rotateY(Math.PI / 4);
  const flameGeometry = new THREE.OctahedronGeometry(0.2);
  const haloGeometry = new THREE.RingGeometry(
    world.data.shrines.radius - 0.2,
    world.data.shrines.radius,
    32,
  );
  haloGeometry.rotateX(-Math.PI / 2);

  const shrines: ShrineSlot[] = world.shrines.map((shrine) => {
    const root = new THREE.Group();
    root.position.set(shrine.x, ground(shrine.x, shrine.z), shrine.z);
    const base = new THREE.Mesh(baseGeometry, stoneMaterial);
    base.position.y = 0.25;
    const niche = new THREE.Mesh(nicheGeometry, nicheMaterial);
    niche.position.y = 1.1;
    const roof = new THREE.Mesh(roofGeometry, stoneMaterial);
    roof.position.y = 1.95;
    const flame = new THREE.Mesh(flameGeometry, flameMaterial);
    flame.position.y = 2.6;
    const halo = new THREE.Mesh(haloGeometry, haloMaterial);
    halo.position.y = 0.07;
    root.add(base, niche, roof, flame, halo);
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
          const tank = slot.body.children[0] as THREE.Mesh;
          const shoulder = slot.body.children[1] as THREE.Mesh;
          tank.material = blink ? tankHotMaterial : tankMaterial;
          shoulder.material = tank.material;
          slot.body.scale.setScalar(1 + t * 0.25);
        } else if (slot.body.scale.x !== 1) {
          slot.body.scale.setScalar(1);
          (slot.body.children[0] as THREE.Mesh).material = tankMaterial;
          (slot.body.children[1] as THREE.Mesh).material = tankMaterial;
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
        slot.flame.position.y = 2.6 + Math.sin(current.time * 3 + i) * 0.15;
        slot.flame.rotation.y = current.time * 2 + i;
        // Com o jogador em cima a auréola pulsa: "está aceitando".
        const active = channel.index === i;
        const pulse = active ? 1 + Math.sin(current.time * 14) * 0.08 : 1;
        slot.halo.scale.set(pulse, 1, pulse);
      }
    },
  };
}
