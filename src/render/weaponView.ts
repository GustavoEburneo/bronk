import * as THREE from 'three';
import type { World } from '../sim/world';
import { CHAIN_MAX_TARGETS, ShotKind } from '../sim/weaponState';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';

/**
 * ARMAS DE RUN na tela (2026-12-03): piões em órbita, rojões, o capotão, as
 * poças de dendê, os cocos caindo (com o alvo no chão) e o raio do Gato de
 * Luz. Apresentação pura — lê `world.weapons`, nunca escreve.
 *
 * Tudo é criado UMA vez por partida, em lotes pequenos de capacidade fixa
 * (o que passar do lote só não é desenhado — a sim continua valendo); por
 * frame só mudam posição, escala, rotação e opacidade. Zero alocação.
 */
export interface WeaponView {
  readonly group: THREE.Group;
  update(world: World, alpha: number, frameDt: number): void;
}

const TOP_SLOTS = 4;
const ROCKET_SLOTS = 8;
const BALL_SLOTS = 6;
const PUDDLE_SLOTS = 5;
const DROP_SLOTS = 10;

/** Altura de voo do rojão/da bola e do pião (enfeite; a sim é 2D). */
const FLY_HEIGHT = 0.9;
const TOP_HEIGHT = 0.55;
/** Tamanho do modelo do capotão em relação ao raio de acerto. */
const BALL_VISUAL_SCALE = 0.62;
/** De que altura o coco despenca (u). */
const DROP_HEIGHT = 15;
/** Quantos ticks o raio fica na tela depois do disparo. */
const BOLT_TICKS = 9;
/** Segmentos em zigue-zague por salto do raio. */
const BOLT_STEPS = 5;

export function createWeaponView(ground: GroundHeightFn): WeaponView {
  const group = new THREE.Group();

  // --- Piões: cone de madeira de ponta para baixo, faixa colorida e ponteira. --
  const woodMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xc98a3c }));
  const stripeMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xd62828 }));
  const tipMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xb8bcc4 }));
  const topBody = new THREE.ConeGeometry(0.42, 0.78, 10);
  topBody.rotateX(Math.PI);
  const topBand = new THREE.CylinderGeometry(0.44, 0.36, 0.14, 10);
  const topTip = new THREE.CylinderGeometry(0.035, 0.035, 0.34, 6);
  const topTrail = new THREE.RingGeometry(0.5, 0.72, 20);
  topTrail.rotateX(-Math.PI / 2);
  const trailMaterial = new THREE.MeshBasicMaterial({
    color: 0xffd36a,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const tops: THREE.Group[] = [];
  for (let n = 0; n < TOP_SLOTS; n++) {
    const top = new THREE.Group();
    const body = new THREE.Mesh(topBody, woodMaterial);
    body.position.y = 0.39;
    const band = new THREE.Mesh(topBand, stripeMaterial);
    band.position.y = 0.68;
    const tip = new THREE.Mesh(topTip, tipMaterial);
    tip.position.y = 0.92;
    const trail = new THREE.Mesh(topTrail, trailMaterial);
    trail.position.y = 0.05;
    top.add(body, band, tip, trail);
    top.visible = false;
    tops.push(top);
    group.add(top);
  }

  // --- Rojões: tubo vermelho com ponta amarela e vareta. -----------------------
  const rocketBody = new THREE.CylinderGeometry(0.11, 0.11, 0.7, 8);
  rocketBody.rotateX(Math.PI / 2);
  const rocketNose = new THREE.ConeGeometry(0.15, 0.3, 8);
  rocketNose.rotateX(Math.PI / 2);
  const rocketStick = new THREE.CylinderGeometry(0.02, 0.02, 0.9, 4);
  rocketStick.rotateX(Math.PI / 2);
  const rocketMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xd92b2b }));
  const noseMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xffd400 }));
  const flameMaterial = new THREE.MeshBasicMaterial({ color: 0xffb030 });
  const flameGeometry = new THREE.OctahedronGeometry(0.16);
  const rockets: THREE.Group[] = [];
  for (let n = 0; n < ROCKET_SLOTS; n++) {
    const rocket = new THREE.Group();
    const body = new THREE.Mesh(rocketBody, rocketMaterial);
    const nose = new THREE.Mesh(rocketNose, noseMaterial);
    nose.position.z = 0.5;
    const stick = new THREE.Mesh(rocketStick, woodMaterial);
    stick.position.set(0, -0.1, -0.5);
    const flame = new THREE.Mesh(flameGeometry, flameMaterial);
    flame.position.z = -0.45;
    rocket.add(body, nose, stick, flame);
    rocket.visible = false;
    rockets.push(rocket);
    group.add(rocket);
  }

  // --- Capotão: bola branca facetada com os gomos marcados em preto. -----------
  const ballGeometry = new THREE.IcosahedronGeometry(1, 1);
  const ballMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0xf4f1e8, flatShading: true }),
  );
  const seamGeometry = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.02, 0));
  const seamMaterial = new THREE.LineBasicMaterial({ color: 0x15171c });
  const balls: THREE.Group[] = [];
  for (let n = 0; n < BALL_SLOTS; n++) {
    const ball = new THREE.Group();
    ball.add(new THREE.Mesh(ballGeometry, ballMaterial), new THREE.LineSegments(seamGeometry, seamMaterial));
    ball.visible = false;
    balls.push(ball);
    group.add(ball);
  }

  // --- Poças de dendê: disco laranja com a borda mais clara. -------------------
  const puddleGeometry = new THREE.CircleGeometry(1, 28);
  puddleGeometry.rotateX(-Math.PI / 2);
  const puddleRimGeometry = new THREE.RingGeometry(0.86, 1, 28);
  puddleRimGeometry.rotateX(-Math.PI / 2);
  interface PuddleSlot {
    root: THREE.Group;
    fill: THREE.MeshBasicMaterial;
    rim: THREE.MeshBasicMaterial;
  }
  const puddles: PuddleSlot[] = [];
  for (let n = 0; n < PUDDLE_SLOTS; n++) {
    const fill = new THREE.MeshBasicMaterial({
      color: 0xe0660c,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const rim = new THREE.MeshBasicMaterial({
      color: 0xffc23a,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    const root = new THREE.Group();
    const disc = new THREE.Mesh(puddleGeometry, fill);
    const edge = new THREE.Mesh(puddleRimGeometry, rim);
    edge.position.y = 0.01;
    root.add(disc, edge);
    root.visible = false;
    puddles.push({ root, fill, rim });
    group.add(root);
  }

  // --- Cocos: o coco caindo + o alvo no chão (anel que fecha até o impacto). ---
  const cocoGeometry = new THREE.IcosahedronGeometry(0.55, 1);
  const cocoMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0x5b3a1c, flatShading: true }),
  );
  const targetGeometry = new THREE.RingGeometry(0.9, 1, 32);
  targetGeometry.rotateX(-Math.PI / 2);
  const targetFillGeometry = new THREE.CircleGeometry(1, 32);
  targetFillGeometry.rotateX(-Math.PI / 2);
  interface DropSlot {
    coco: THREE.Mesh;
    ring: THREE.Mesh;
    fill: THREE.Mesh;
    fillMaterial: THREE.MeshBasicMaterial;
  }
  const targetMaterial = new THREE.MeshBasicMaterial({
    color: 0xff4a2a,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const drops: DropSlot[] = [];
  for (let n = 0; n < DROP_SLOTS; n++) {
    const fillMaterial = new THREE.MeshBasicMaterial({
      color: 0xff4a2a,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    const coco = new THREE.Mesh(cocoGeometry, cocoMaterial);
    const ring = new THREE.Mesh(targetGeometry, targetMaterial);
    const fill = new THREE.Mesh(targetFillGeometry, fillMaterial);
    coco.visible = false;
    ring.visible = false;
    fill.visible = false;
    drops.push({ coco, ring, fill, fillMaterial });
    group.add(coco, ring, fill);
  }

  // --- Raio do Gato de Luz: segmentos em zigue-zague, refeitos a cada frame. ---
  const boltVertices = CHAIN_MAX_TARGETS * BOLT_STEPS * 2;
  const boltPositions = new Float32Array(boltVertices * 3);
  const boltGeometry = new THREE.BufferGeometry();
  const boltAttribute = new THREE.BufferAttribute(boltPositions, 3);
  boltAttribute.setUsage(THREE.DynamicDrawUsage);
  boltGeometry.setAttribute('position', boltAttribute);
  const boltMaterial = new THREE.LineBasicMaterial({
    color: 0xcfe8ff,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const bolt = new THREE.LineSegments(boltGeometry, boltMaterial);
  bolt.frustumCulled = false;
  bolt.visible = false;
  // Segunda passada deslocada: engrossa o raio (linha de GPU tem 1 px).
  const boltGlow = new THREE.LineSegments(
    boltGeometry,
    new THREE.LineBasicMaterial({
      color: 0x5aa8ff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  boltGlow.frustumCulled = false;
  boltGlow.visible = false;
  boltGlow.position.y = 0.07;
  group.add(bolt, boltGlow);

  // Sorteio barato só de apresentação (o zigue-zague muda a cada frame).
  let jitterSeed = 1;
  function jitter(): number {
    jitterSeed = (jitterSeed * 1664525 + 1013904223) >>> 0;
    return jitterSeed / 4294967296 - 0.5;
  }

  let clock = 0;

  return {
    group,
    update(world: World, alpha: number, frameDt: number): void {
      clock += frameDt;
      const state = world.weapons;
      const { player } = world;
      const playerX = player.prevX + (player.x - player.prevX) * alpha;
      const playerZ = player.prevZ + (player.z - player.prevZ) * alpha;

      // Piões: mesma conta da sim (ângulo + k/n da volta), em volta do jogador.
      for (let k = 0; k < TOP_SLOTS; k++) {
        const top = tops[k]!;
        if (k >= state.orbitCount || world.status !== 'running') {
          top.visible = false;
          continue;
        }
        const angle = state.orbitAngle + (k / state.orbitCount) * Math.PI * 2;
        const x = playerX + Math.cos(angle) * state.orbitRadius;
        const z = playerZ + Math.sin(angle) * state.orbitRadius;
        top.visible = true;
        top.position.set(x, ground(x, z) + TOP_HEIGHT + Math.sin(clock * 9 + k) * 0.05, z);
        top.rotation.set(Math.sin(clock * 5 + k) * 0.16, clock * 22, Math.cos(clock * 5 + k) * 0.16);
      }

      const shots = state.shots;
      let rocketCount = 0;
      let ballCount = 0;
      let puddleCount = 0;
      let dropCount = 0;
      for (let n = 0; n < shots.count; n++) {
        const kind = shots.kind[n]!;
        const x = shots.prevX[n]! + (shots.x[n]! - shots.prevX[n]!) * alpha;
        const z = shots.prevZ[n]! + (shots.z[n]! - shots.prevZ[n]!) * alpha;
        const lifeFraction = shots.maxLife[n]! > 0 ? shots.life[n]! / shots.maxLife[n]! : 0;

        if (kind === ShotKind.Rocket) {
          if (rocketCount >= ROCKET_SLOTS) continue;
          const rocket = rockets[rocketCount++]!;
          rocket.visible = true;
          rocket.position.set(x, ground(x, z) + FLY_HEIGHT, z);
          rocket.rotation.y = Math.atan2(shots.dirX[n]!, shots.dirZ[n]!);
          rocket.rotation.z = clock * 14;
          // Chama do rabo piscando.
          rocket.children[3]!.scale.setScalar(0.8 + Math.abs(Math.sin(clock * 40 + n)) * 0.9);
        } else if (kind === ShotKind.Ball) {
          if (ballCount >= BALL_SLOTS) continue;
          const ball = balls[ballCount++]!;
          const radius = shots.area[n]!;
          ball.visible = true;
          // Menor que a área de acerto: no raio cheio a bola tapava a tela.
          const size = radius * BALL_VISUAL_SCALE;
          ball.scale.setScalar(size);
          ball.position.set(x, ground(x, z) + size + 0.15, z);
          // Rola no sentido do chute.
          ball.rotation.set(clock * 16 * shots.dirZ[n]!, 0, -clock * 16 * shots.dirX[n]!);
        } else if (kind === ShotKind.Puddle) {
          if (puddleCount >= PUDDLE_SLOTS) continue;
          const puddle = puddles[puddleCount++]!;
          const radius = shots.area[n]!;
          // Abre rápido ao cair, ferve (pulsa de leve) e some no fim.
          const open = Math.min(1, (1 - lifeFraction) * 9);
          const fade = Math.min(1, lifeFraction * 5);
          const boil = 1 + Math.sin(clock * 7 + n * 1.7) * 0.03;
          puddle.root.visible = true;
          puddle.root.position.set(x, ground(x, z) + 0.06 + n * 0.004, z);
          puddle.root.scale.set(radius * open * boil, 1, radius * open * boil);
          puddle.fill.opacity = 0.55 * fade;
          puddle.rim.opacity = (0.55 + Math.sin(clock * 11 + n) * 0.25) * fade;
        } else {
          if (dropCount >= DROP_SLOTS) continue;
          const drop = drops[dropCount++]!;
          const radius = shots.area[n]!;
          const base = ground(x, z);
          const fall = lifeFraction * lifeFraction; // acelera na queda
          drop.coco.visible = true;
          drop.coco.position.set(x, base + 0.5 + fall * DROP_HEIGHT, z);
          drop.coco.rotation.set(clock * 9, clock * 5, 0);
          drop.ring.visible = true;
          drop.ring.position.set(x, base + 0.07, z);
          drop.ring.scale.set(radius, 1, radius);
          drop.fill.visible = true;
          drop.fill.position.set(x, base + 0.06, z);
          // O miolo do alvo cresce até a borda: "vai cair AGORA".
          const fill = Math.max(0.05, 1 - lifeFraction) * radius;
          drop.fill.scale.set(fill, 1, fill);
          drop.fillMaterial.opacity = 0.18 + (1 - lifeFraction) * 0.3;
        }
      }
      for (let n = rocketCount; n < ROCKET_SLOTS; n++) rockets[n]!.visible = false;
      for (let n = ballCount; n < BALL_SLOTS; n++) balls[n]!.visible = false;
      for (let n = puddleCount; n < PUDDLE_SLOTS; n++) puddles[n]!.root.visible = false;
      for (let n = dropCount; n < DROP_SLOTS; n++) {
        const drop = drops[n]!;
        drop.coco.visible = false;
        drop.ring.visible = false;
        drop.fill.visible = false;
      }

      // Raio: do jogador ao 1º alvo e de alvo em alvo, tremendo a cada frame.
      const chain = state.chain;
      const since = chain.tick < 0 ? BOLT_TICKS : world.tickCount - chain.tick;
      if (since < 0 || since >= BOLT_TICKS || chain.count === 0) {
        bolt.visible = false;
        boltGlow.visible = false;
        return;
      }
      let vertex = 0;
      for (let hop = 0; hop < chain.count; hop++) {
        const fromX = chain.x[hop]!;
        const fromZ = chain.z[hop]!;
        const toX = chain.x[hop + 1]!;
        const toZ = chain.z[hop + 1]!;
        let lastX = fromX;
        let lastZ = fromZ;
        let lastY = ground(fromX, fromZ) + 1;
        for (let step = 1; step <= BOLT_STEPS; step++) {
          const t = step / BOLT_STEPS;
          const end = step === BOLT_STEPS;
          const x = fromX + (toX - fromX) * t + (end ? 0 : jitter() * 0.9);
          const z = fromZ + (toZ - fromZ) * t + (end ? 0 : jitter() * 0.9);
          const y = ground(x, z) + 1 + (end ? 0 : jitter() * 0.9);
          boltPositions[vertex++] = lastX;
          boltPositions[vertex++] = lastY;
          boltPositions[vertex++] = lastZ;
          boltPositions[vertex++] = x;
          boltPositions[vertex++] = y;
          boltPositions[vertex++] = z;
          lastX = x;
          lastY = y;
          lastZ = z;
        }
      }
      boltGeometry.setDrawRange(0, vertex / 3);
      boltAttribute.needsUpdate = true;
      const fade = 1 - since / BOLT_TICKS;
      boltMaterial.opacity = fade;
      (boltGlow.material as THREE.LineBasicMaterial).opacity = fade * 0.9;
      bolt.visible = true;
      boltGlow.visible = true;
    },
  };
}
