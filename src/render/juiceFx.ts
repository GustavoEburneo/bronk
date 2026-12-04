import * as THREE from 'three';
import type { World } from '../sim/world';
import { EnemyState } from '../sim/enemyState';
import { EnemyRank, enemyRadius } from '../sim/enemyRank';
import { makeRng } from './jankTextures';
import type { GroundHeightFn } from './terrain';
import { ShotKind, WEAPON_FX_CAPACITY, WeaponFxKind } from '../sim/weaponState';

/**
 * "Suco" visual da partida (passe gráfico de 2026-12-03): tudo que não é
 * faísca de hit (essa segue em hitSparks.ts) e existe para a tela RESPONDER
 * ao jogador. Apresentação pura — lê o world, nunca escreve nele.
 *
 * - BRILHOS (billboards aditivos): clarão de impacto, cintilar de orbe
 *   coletado, coluna de level-up, estrelinhas de elite/chefe, dano sofrido.
 * - POOF (billboards de nuvem de gibi, recorte seco por alphaTest): poeira
 *   dos passos e do pouso do pulo, nuvem cômica quando o inimigo morre.
 * - CONFETE (quadradinhos que tombam no ar e pousam no chão): level-up nas
 *   cores da bandeira, marco de combo, abate de elite/chefe.
 * - AMBIENTE (pontos suaves que vivem em volta do jogador): brasa de obra na
 *   cidade, pólen na feira, maresia no Rio — a cena deixa de ser "parada".
 *
 * Orçamento (padrão da casa): 4 InstancedMesh = 4 draw calls, capacidade
 * fixa em ring buffer, zero alocação por frame. Relógio de FRAME (como as
 * faíscas): as partículas terminam de cair mesmo com a sim pausada; só a
 * EMISSÃO dos passos usa o tempo da sim (parado não levanta poeira).
 */
export interface JuiceFx {
  /** Meshes a adicionar na raiz da cena da partida (disposeHierarchy os solta). */
  readonly meshes: readonly THREE.Object3D[];
  /** Chamar DEPOIS do followCamera (os billboards usam a orientação da câmera). */
  update(world: World, camera: THREE.Camera, frameDt: number): void;
  /** Festa de level-up em (x, z): confete da bandeira + coluna de luz. */
  levelUp(x: number, z: number): void;
  /** Festa menor (marco de combo): `intensity` 0..1 escala a quantidade. */
  celebrate(x: number, z: number, intensity: number): void;
}

const GLOW_CAPACITY = 288;
const PUFF_CAPACITY = 112;
const CONFETTI_CAPACITY = 200;
const AMBIENT_COUNT = 64;

/** Teto de partículas NOVAS por frame, por malha (pulso em massa não zera o anel). */
const MAX_GLOW_SPAWNS = 90;
const MAX_PUFF_SPAWNS = 40;

/** Intervalo entre nuvenzinhas de passo (s de tempo SIMULADO). */
const STEP_INTERVAL = 0.14;
/** Caixa do ambiente em volta do jogador (u): largura/profundidade e altura. */
const AMBIENT_SPAN = 46;
const AMBIENT_HEIGHT = 9;

/** Verde, amarelo, azul e branco da bandeira (lineares, puxados para o vivo). */
const FLAG_COLORS: ReadonlyArray<readonly [number, number, number]> = [
  [0.0, 0.5, 0.1],
  [1.0, 0.72, 0.0],
  [0.03, 0.2, 0.85],
  [0.9, 0.9, 0.9],
];

interface AmbientDef {
  /** Cor (aditiva) do ponto. */
  color: readonly [number, number, number];
  /** Velocidade vertical média (u/s; negativa cai). */
  rise: number;
  /** Deriva horizontal constante (vento), em u/s. */
  windX: number;
  windZ: number;
  size: number;
}

/** Cor da poeira do chão e o ambiente, por mapa (mapa novo = ramo novo). */
function lookForMap(mapId: string): {
  dust: readonly [number, number, number];
  ambient: AmbientDef;
} {
  switch (mapId) {
    case 'feira':
      // Terra batida: poeira marrom-clara; pólen amarelo boiando devagar.
      return {
        dust: [0.78, 0.62, 0.44],
        ambient: { color: [0.5, 0.42, 0.1], rise: 0.12, windX: 0.5, windZ: 0.2, size: 0.07 },
      };
    case 'rio':
      // Areia/calçadão: poeira clara; maresia branca atravessando de lado.
      return {
        dust: [0.95, 0.88, 0.7],
        ambient: { color: [0.7, 0.75, 0.8], rise: 0.05, windX: 1.4, windZ: 0.5, size: 0.06 },
      };
    default:
      // Asfalto de obra: poeira cinza; brasas alaranjadas subindo.
      return {
        dust: [0.62, 0.6, 0.62],
        ambient: { color: [1.5, 0.6, 0.15], rise: 0.7, windX: 0.25, windZ: -0.15, size: 0.06 },
      };
  }
}

function makeCanvas(size: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('não foi possível criar o contexto 2d das partículas');
  return context;
}

function toTexture(context: CanvasRenderingContext2D): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(context.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Ponto de luz suave com um "cruzado" discreto de estrelinha. */
function createGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const context = makeCanvas(size);
  const half = size / 2;
  const core = context.createRadialGradient(half, half, 0, half, half, half);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.22, 'rgba(255,255,255,0.75)');
  core.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = core;
  context.fillRect(0, 0, size, size);
  // Raios finos em cruz: lê como "brilho de prêmio", não como bolinha.
  context.globalCompositeOperation = 'lighter';
  for (const horizontal of [true, false]) {
    const flare = horizontal
      ? context.createLinearGradient(0, half, size, half)
      : context.createLinearGradient(half, 0, half, size);
    flare.addColorStop(0, 'rgba(255,255,255,0)');
    flare.addColorStop(0.5, 'rgba(255,255,255,0.7)');
    flare.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = flare;
    if (horizontal) context.fillRect(0, half - 1.5, size, 3);
    else context.fillRect(half - 1.5, 0, 3, size);
  }
  return toTexture(context);
}

/** Nuvem de gibi mal recortada: bolotas brancas com contorno escuro grosso. */
function createPuffTexture(): THREE.CanvasTexture {
  const size = 64;
  const context = makeCanvas(size);
  const blobs: ReadonlyArray<readonly [number, number, number]> = [
    [24, 36, 15],
    [40, 38, 14],
    [32, 25, 14],
    [19, 26, 9],
    [46, 27, 9],
  ];
  context.fillStyle = '#4a4a50';
  for (const [x, y, r] of blobs) {
    context.beginPath();
    context.arc(x, y, r + 3.5, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = '#ffffff';
  for (const [x, y, r] of blobs) {
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }
  // Sombra chapada embaixo (o "volume" de desenho animado).
  context.globalCompositeOperation = 'source-atop';
  context.fillStyle = 'rgba(120,120,135,0.35)';
  context.beginPath();
  context.ellipse(32, 48, 26, 9, 0, 0, Math.PI * 2);
  context.fill();
  return toTexture(context);
}

/** Buffers de uma malha instanciada já preparados para escrita direta. */
function prepareInstanced(mesh: THREE.InstancedMesh, capacity: number): {
  matrices: Float32Array;
  colors: Float32Array;
} {
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const black = new THREE.Color(0, 0, 0);
  for (let i = 0; i < capacity; i++) mesh.setColorAt(i, black);
  mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  const matrices = mesh.instanceMatrix.array as Float32Array;
  // Nasce com escala 0 (invisível) e w = 1.
  matrices.fill(0);
  for (let i = 0; i < capacity; i++) matrices[i * 16 + 15] = 1;
  return { matrices, colors: mesh.instanceColor!.array as Float32Array };
}

export function createJuiceFx(mapId: string, ground: GroundHeightFn): JuiceFx {
  const look = lookForMap(mapId);
  const rnd = makeRng(20261203);
  const quad = new THREE.PlaneGeometry(1, 1);

  // --- Brilhos (aditivos) ------------------------------------------------------
  const glowTexture = createGlowTexture();
  const glowMesh = new THREE.InstancedMesh(
    quad,
    new THREE.MeshBasicMaterial({
      map: glowTexture,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
    GLOW_CAPACITY,
  );
  const glow = prepareInstanced(glowMesh, GLOW_CAPACITY);
  const gx = new Float32Array(GLOW_CAPACITY);
  const gy = new Float32Array(GLOW_CAPACITY);
  const gz = new Float32Array(GLOW_CAPACITY);
  const gvx = new Float32Array(GLOW_CAPACITY);
  const gvy = new Float32Array(GLOW_CAPACITY);
  const gvz = new Float32Array(GLOW_CAPACITY);
  const gAge = new Float32Array(GLOW_CAPACITY).fill(Infinity);
  const gLife = new Float32Array(GLOW_CAPACITY).fill(1);
  const gSize = new Float32Array(GLOW_CAPACITY);
  const gGravity = new Float32Array(GLOW_CAPACITY);
  const gR = new Float32Array(GLOW_CAPACITY);
  const gG = new Float32Array(GLOW_CAPACITY);
  const gB = new Float32Array(GLOW_CAPACITY);
  let glowCursor = 0;
  let glowSpawned = 0;

  function spawnGlow(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    gravity: number,
    r: number,
    g: number,
    b: number,
  ): void {
    if (glowSpawned >= MAX_GLOW_SPAWNS) return;
    glowSpawned++;
    const i = glowCursor;
    glowCursor = (glowCursor + 1) % GLOW_CAPACITY;
    gx[i] = x;
    gy[i] = y;
    gz[i] = z;
    gvx[i] = vx;
    gvy[i] = vy;
    gvz[i] = vz;
    gAge[i] = 0;
    gLife[i] = life;
    gSize[i] = size;
    gGravity[i] = gravity;
    gR[i] = r;
    gG[i] = g;
    gB[i] = b;
  }

  // --- Poof (nuvem de gibi, recorte seco) ---------------------------------------
  const puffMesh = new THREE.InstancedMesh(
    quad,
    new THREE.MeshBasicMaterial({ map: createPuffTexture(), alphaTest: 0.5 }),
    PUFF_CAPACITY,
  );
  const puff = prepareInstanced(puffMesh, PUFF_CAPACITY);
  const px = new Float32Array(PUFF_CAPACITY);
  const py = new Float32Array(PUFF_CAPACITY);
  const pz = new Float32Array(PUFF_CAPACITY);
  const pvx = new Float32Array(PUFF_CAPACITY);
  const pvy = new Float32Array(PUFF_CAPACITY);
  const pvz = new Float32Array(PUFF_CAPACITY);
  const pAge = new Float32Array(PUFF_CAPACITY).fill(Infinity);
  const pLife = new Float32Array(PUFF_CAPACITY).fill(1);
  const pSize = new Float32Array(PUFF_CAPACITY);
  const pRoll = new Float32Array(PUFF_CAPACITY);
  let puffCursor = 0;
  let puffSpawned = 0;

  function spawnPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    r: number,
    g: number,
    b: number,
  ): void {
    if (puffSpawned >= MAX_PUFF_SPAWNS) return;
    puffSpawned++;
    const i = puffCursor;
    puffCursor = (puffCursor + 1) % PUFF_CAPACITY;
    px[i] = x;
    py[i] = y;
    pz[i] = z;
    pvx[i] = vx;
    pvy[i] = vy;
    pvz[i] = vz;
    pAge[i] = 0;
    pLife[i] = life;
    pSize[i] = size;
    pRoll[i] = (rnd() - 0.5) * 1.2;
    const offset = i * 3;
    puff.colors[offset] = r;
    puff.colors[offset + 1] = g;
    puff.colors[offset + 2] = b;
  }

  /** Anel de nuvenzinhas abrindo no chão (pouso do pulo, morte de grandão). */
  function spawnPuffRing(x: number, z: number, count: number, speed: number, size: number): void {
    const y = ground(x, z) + size * 0.35;
    const start = rnd() * Math.PI * 2;
    for (let n = 0; n < count; n++) {
      const angle = start + (n / count) * Math.PI * 2;
      spawnPuff(
        x + Math.cos(angle) * 0.2,
        y,
        z + Math.sin(angle) * 0.2,
        Math.cos(angle) * speed,
        0.5 + rnd() * 0.5,
        Math.sin(angle) * speed,
        size * (0.8 + rnd() * 0.4),
        0.38 + rnd() * 0.16,
        look.dust[0],
        look.dust[1],
        look.dust[2],
      );
    }
  }

  // --- Confete (quadradinhos tombando) -------------------------------------------
  const confettiMesh = new THREE.InstancedMesh(
    quad,
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    CONFETTI_CAPACITY,
  );
  const confetti = prepareInstanced(confettiMesh, CONFETTI_CAPACITY);
  const cx = new Float32Array(CONFETTI_CAPACITY);
  const cy = new Float32Array(CONFETTI_CAPACITY);
  const cz = new Float32Array(CONFETTI_CAPACITY);
  const cvx = new Float32Array(CONFETTI_CAPACITY);
  const cvy = new Float32Array(CONFETTI_CAPACITY);
  const cvz = new Float32Array(CONFETTI_CAPACITY);
  const cAge = new Float32Array(CONFETTI_CAPACITY).fill(Infinity);
  const cLife = new Float32Array(CONFETTI_CAPACITY).fill(1);
  const cSize = new Float32Array(CONFETTI_CAPACITY);
  const cTilt = new Float32Array(CONFETTI_CAPACITY);
  const cYaw = new Float32Array(CONFETTI_CAPACITY);
  const cSpin = new Float32Array(CONFETTI_CAPACITY);
  let confettiCursor = 0;

  function spawnConfetti(
    x: number,
    y: number,
    z: number,
    spread: number,
    lift: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const i = confettiCursor;
    confettiCursor = (confettiCursor + 1) % CONFETTI_CAPACITY;
    const angle = rnd() * Math.PI * 2;
    const horizontal = (0.3 + rnd()) * spread;
    cx[i] = x;
    cy[i] = y;
    cz[i] = z;
    cvx[i] = Math.cos(angle) * horizontal;
    cvz[i] = Math.sin(angle) * horizontal;
    cvy[i] = lift * (0.6 + rnd() * 0.7);
    cAge[i] = 0;
    cLife[i] = 2.4 + rnd() * 1.4;
    cSize[i] = 0.1 + rnd() * 0.09;
    cTilt[i] = rnd() * Math.PI * 2;
    cYaw[i] = rnd() * Math.PI * 2;
    cSpin[i] = (rnd() < 0.5 ? -1 : 1) * (7 + rnd() * 9);
    const offset = i * 3;
    confetti.colors[offset] = r;
    confetti.colors[offset + 1] = g;
    confetti.colors[offset + 2] = b;
  }

  function spawnFlagConfetti(x: number, y: number, z: number, count: number, spread: number, lift: number): void {
    for (let n = 0; n < count; n++) {
      const color = FLAG_COLORS[n % FLAG_COLORS.length]!;
      spawnConfetti(x, y, z, spread, lift, color[0], color[1], color[2]);
    }
  }

  // --- Ambiente (pontos em volta do jogador) -------------------------------------
  const ambientMesh = new THREE.InstancedMesh(
    quad,
    new THREE.MeshBasicMaterial({
      map: glowTexture,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
    AMBIENT_COUNT,
  );
  const ambient = prepareInstanced(ambientMesh, AMBIENT_COUNT);
  // Posição dentro da caixa [0, SPAN) × [0, HEIGHT) × [0, SPAN); a caixa "anda"
  // com o jogador por módulo — as partículas nunca são recriadas.
  const ax = new Float32Array(AMBIENT_COUNT);
  const ay = new Float32Array(AMBIENT_COUNT);
  const az = new Float32Array(AMBIENT_COUNT);
  const aPhase = new Float32Array(AMBIENT_COUNT);
  for (let i = 0; i < AMBIENT_COUNT; i++) {
    ax[i] = rnd() * AMBIENT_SPAN;
    ay[i] = rnd() * AMBIENT_HEIGHT;
    az[i] = rnd() * AMBIENT_SPAN;
    aPhase[i] = rnd() * Math.PI * 2;
  }
  let ambientClock = 0;

  // --- Linha de base dos gatilhos (re-ancorada em mundo novo) ---------------------
  let lastWorld: World | null = null;
  let nextTick = 0;
  let orbsSeen = 0;
  let lastStepTime = 0;
  let wasAirborne = false;
  let weaponFxSeen = 0;

  function levelUp(x: number, z: number): void {
    const base = ground(x, z);
    spawnFlagConfetti(x, base + 1.2, z, 72, 3.4, 8.5);
    // Coluna de luz: brilhos dourados subindo em espiral em volta do jogador.
    for (let n = 0; n < 22; n++) {
      const angle = (n / 22) * Math.PI * 4;
      const radius = 0.5 + (n % 3) * 0.22;
      spawnGlow(
        x + Math.cos(angle) * radius,
        base + 0.15 + n * 0.05,
        z + Math.sin(angle) * radius,
        -Math.sin(angle) * 1.4,
        3.2 + rnd() * 2.6,
        Math.cos(angle) * 1.4,
        0.5 + rnd() * 0.35,
        0.7 + rnd() * 0.4,
        0,
        2.6,
        2.0,
        0.5,
      );
    }
    // Clarão grande e curto no centro.
    spawnGlow(x, base + 1, z, 0, 0, 0, 5.5, 0.28, 0, 1.6, 1.4, 0.6);
  }

  function celebrate(x: number, z: number, intensity: number): void {
    const amount = Math.max(0, Math.min(1, intensity));
    spawnFlagConfetti(x, ground(x, z) + 1.3, z, Math.round(14 + 30 * amount), 2.6, 6.5);
    spawnGlow(x, ground(x, z) + 1, z, 0, 0, 0, 3 + 2 * amount, 0.22, 0, 1.5, 1.2, 0.4);
  }

  function emitWorldEvents(world: World): void {
    const player = world.player;
    const enemies = world.enemies;
    const types = world.data.enemyTypes;

    // Golpes desde o último frame (mesma janela [nextTick, tickCount) das faíscas).
    for (let i = 0; i < enemies.count; i++) {
      const hitTick = enemies.hitTick[i]!;
      if (hitTick < nextTick || hitTick >= world.tickCount) continue;
      const x = enemies.posX[i]!;
      const z = enemies.posZ[i]!;
      const type = types[enemies.typeIndex[i]!]!;
      const radius = enemyRadius(world, i);
      const base = ground(x, z);
      const centerY = base + radius * (type.behavior.kind === 'flyby' ? 2.2 : 1.0);
      const crit = enemies.hitCrit[i]! === 1;

      if (enemies.state[i] !== EnemyState.Dying) {
        // Clarão de impacto: um "pá!" curtinho no ponto do golpe.
        if (crit) spawnGlow(x, centerY, z, 0, 0, 0, radius * 4.2, 0.14, 0, 2.4, 1.3, 0.3);
        else spawnGlow(x, centerY, z, 0, 0, 0, radius * 2.8, 0.1, 0, 1.5, 1.3, 0.8);
        continue;
      }

      // Morte: nuvem de gibi no lugar do corpo + clarão.
      const big = enemies.rank[i] !== EnemyRank.Normal;
      const puffs = big ? 9 : 3;
      for (let n = 0; n < puffs; n++) {
        const angle = rnd() * Math.PI * 2;
        const speed = (0.6 + rnd() * 1.4) * (big ? 1.8 : 1);
        spawnPuff(
          x + Math.cos(angle) * radius * 0.4,
          centerY + (rnd() - 0.3) * radius * 0.6,
          z + Math.sin(angle) * radius * 0.4,
          Math.cos(angle) * speed,
          0.8 + rnd() * 1.4,
          Math.sin(angle) * speed,
          radius * (1.5 + rnd() * 0.9),
          0.34 + rnd() * 0.2,
          0.96,
          0.95,
          0.92,
        );
      }
      spawnGlow(x, centerY, z, 0, 0, 0, radius * 5, 0.16, 0, 2.2, 1.5, 0.6);
      if (big) {
        // Elite/chefe no chão: chuva de confete dourado, anel de poeira e
        // estrelinhas que sobem — o prêmio tem de parecer prêmio.
        for (let n = 0; n < 46; n++) {
          const gold = n % 3 === 0;
          spawnConfetti(x, centerY, z, 4.2, 9, 1.0, gold ? 0.72 : 0.12, gold ? 0.0 : 0.08);
        }
        spawnPuffRing(x, z, 10, 4.2, radius * 1.6);
        for (let n = 0; n < 16; n++) {
          const angle = rnd() * Math.PI * 2;
          const speed = 1.5 + rnd() * 3;
          spawnGlow(
            x,
            centerY,
            z,
            Math.cos(angle) * speed,
            3 + rnd() * 4,
            Math.sin(angle) * speed,
            0.5 + rnd() * 0.4,
            0.6 + rnd() * 0.5,
            7,
            2.6,
            2.0,
            0.5,
          );
        }
      }
    }

    // Orbes de XP coletados: cintilar verde subindo do jogador.
    const collected = world.orbsCollected - orbsSeen;
    orbsSeen = world.orbsCollected;
    if (collected > 0) {
      const base = ground(player.x, player.z) + player.jumpOffset;
      const sparkles = Math.min(collected, 5) * 2;
      for (let n = 0; n < sparkles; n++) {
        const angle = rnd() * Math.PI * 2;
        const radius = 0.25 + rnd() * 0.4;
        spawnGlow(
          player.x + Math.cos(angle) * radius,
          base + 0.3 + rnd() * 0.5,
          player.z + Math.sin(angle) * radius,
          Math.cos(angle) * 0.6,
          2.2 + rnd() * 1.8,
          Math.sin(angle) * 0.6,
          0.3 + rnd() * 0.22,
          0.36 + rnd() * 0.22,
          0,
          0.5,
          2.4,
          0.9,
        );
      }
    }

    // Dano sofrido: estouro vermelho no corpo do jogador.
    if (player.lastHitTick >= nextTick && player.lastHitTick < world.tickCount) {
      const base = ground(player.x, player.z) + player.jumpOffset + 0.7;
      for (let n = 0; n < 10; n++) {
        const angle = rnd() * Math.PI * 2;
        const speed = 2 + rnd() * 2.6;
        spawnGlow(
          player.x,
          base,
          player.z,
          Math.cos(angle) * speed,
          1.5 + rnd() * 3,
          Math.sin(angle) * speed,
          0.3 + rnd() * 0.2,
          0.3 + rnd() * 0.18,
          9,
          2.6,
          0.3,
          0.2,
        );
      }
      spawnGlow(player.x, base, player.z, 0, 0, 0, 3.2, 0.14, 0, 2.2, 0.3, 0.2);
    }

    // Passos e pouso do pulo (só vivo, e só com a sim andando).
    const airborne = player.jumpOffset > 0.02;
    if (player.state === 'alive') {
      if (wasAirborne && !airborne) spawnPuffRing(player.x, player.z, 8, 3.0, 0.75);
      const moved = Math.hypot(player.x - player.prevX, player.z - player.prevZ) > 1e-4;
      if (moved && !airborne && world.time - lastStepTime >= STEP_INTERVAL) {
        lastStepTime = world.time;
        const side = (rnd() - 0.5) * 0.3;
        // Um pouco ATRÁS do corpo, de lado aleatório: poeira de calcanhar.
        const backX = -player.facingX * 0.35 + player.facingZ * side;
        const backZ = -player.facingZ * 0.35 - player.facingX * side;
        const x = player.x + backX;
        const z = player.z + backZ;
        spawnPuff(
          x,
          ground(x, z) + 0.12,
          z,
          -player.facingX * 0.5,
          0.55 + rnd() * 0.3,
          -player.facingZ * 0.5,
          0.5 + rnd() * 0.25,
          0.42 + rnd() * 0.16,
          look.dust[0],
          look.dust[1],
          look.dust[2],
        );
      }
    }
    wasAirborne = airborne;
  }

  /** Cores de fogos de São João (lineares, aditivas): vermelho, ouro, verde, azul. */
  const FIREWORK_COLORS: ReadonlyArray<readonly [number, number, number]> = [
    [2.6, 0.5, 0.3],
    [2.6, 1.9, 0.3],
    [0.4, 2.4, 0.6],
    [0.5, 1.1, 2.8],
  ];

  /** Estouro radial de brilhos com gravidade (fagulha de explosão). */
  function sparkBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    size: number,
    r: number,
    g: number,
    b: number,
  ): void {
    for (let n = 0; n < count; n++) {
      const angle = rnd() * Math.PI * 2;
      const out = (0.4 + rnd() * 0.6) * speed;
      spawnGlow(
        x,
        y,
        z,
        Math.cos(angle) * out,
        1.5 + rnd() * speed * 0.7,
        Math.sin(angle) * out,
        size * (0.7 + rnd() * 0.6),
        0.35 + rnd() * 0.35,
        9,
        r,
        g,
        b,
      );
    }
  }

  /**
   * ARMAS DE RUN (2026-12-03): partículas dos efeitos que a sim publicou no
   * anel `world.weapons.fx` desde o último frame + os rastros contínuos
   * (fagulha do rojão, bolha do dendê). A geometria das armas em si mora em
   * `weaponView.ts`.
   */
  function emitWeaponFx(world: World, frameDt: number): void {
    const state = world.weapons;
    const fx = state.fx;
    const from = Math.max(weaponFxSeen, fx.total - WEAPON_FX_CAPACITY);
    for (let n = from; n < fx.total; n++) {
      const slot = n % WEAPON_FX_CAPACITY;
      const x = fx.x[slot]!;
      const z = fx.z[slot]!;
      const size = fx.size[slot]!;
      const base = ground(x, z);
      switch (fx.kind[slot]) {
        case WeaponFxKind.RocketFire:
          // Faísca do pavio no jogador + fumacinha.
          sparkBurst(x, base + 0.9, z, 6, 2.2, 0.3, 2.6, 1.5, 0.3);
          spawnPuff(x, base + 0.8, z, 0, 0.9, 0, 0.7, 0.4, 0.85, 0.85, 0.85);
          break;
        case WeaponFxKind.RocketBlast: {
          // Clarão + fogos coloridos + anel de fumaça.
          spawnGlow(x, base + 0.9, z, 0, 0, 0, size * 3.4, 0.2, 0, 2.8, 1.7, 0.5);
          const color = FIREWORK_COLORS[n % FIREWORK_COLORS.length]!;
          sparkBurst(x, base + 0.9, z, 16, size * 2.6, 0.42, color[0], color[1], color[2]);
          sparkBurst(x, base + 0.9, z, 6, size * 1.6, 0.3, 2.8, 2.6, 2.2);
          spawnPuffRing(x, z, 7, size * 1.5, 0.9);
          break;
        }
        case WeaponFxKind.BallKick:
          // Poeira do chute e um estalo branco na chuteira.
          spawnPuffRing(x, z, 5, 2.4, 0.55);
          spawnGlow(x, base + 0.6, z, 0, 0, 0, 2.2, 0.1, 0, 2.2, 2.2, 2.0);
          break;
        case WeaponFxKind.ChainZap: {
          // Faísca azul em cada inimigo do raio (os pontos estão em `chain`).
          const chain = state.chain;
          for (let hop = 1; hop <= chain.count; hop++) {
            const hx = chain.x[hop]!;
            const hz = chain.z[hop]!;
            const hy = ground(hx, hz) + 1;
            spawnGlow(hx, hy, hz, 0, 0, 0, 2.6, 0.14, 0, 1.2, 1.9, 3.0);
            sparkBurst(hx, hy, hz, 4, 3.2, 0.24, 1.3, 2.0, 3.0);
          }
          break;
        }
        case WeaponFxKind.PuddleDrop:
          // Respingo de azeite quente subindo + vapor.
          sparkBurst(x, base + 0.2, z, 12, size * 1.3, 0.34, 2.8, 1.3, 0.2);
          spawnPuff(x, base + 0.5, z, 0, 1.4, 0, 1.1, 0.5, 0.95, 0.9, 0.8);
          break;
        case WeaponFxKind.CocoFall:
          break; // o alvo no chão e o coco são do weaponView
        case WeaponFxKind.CocoImpact:
          // Racha: lascas marrons e brancas, água de coco e poeira em anel.
          spawnGlow(x, base + 0.6, z, 0, 0, 0, size * 2.6, 0.14, 0, 2.4, 2.3, 2.0);
          for (let c = 0; c < 12; c++) {
            const white = c % 3 === 0;
            spawnConfetti(x, base + 0.5, z, size * 1.3, 6.5, white ? 0.92 : 0.3, white ? 0.9 : 0.17, white ? 0.85 : 0.07);
          }
          sparkBurst(x, base + 0.4, z, 6, size * 1.6, 0.26, 1.6, 2.2, 2.4);
          spawnPuffRing(x, z, 8, size * 1.7, 0.85);
          break;
        case WeaponFxKind.TopHit:
          // Lasquinha de madeira onde o pião ralou.
          sparkBurst(x, base + 0.6, z, 3, 2.4, 0.22, 2.6, 2.0, 0.6);
          break;
        default:
          break;
      }
    }
    weaponFxSeen = fx.total;

    // Rastros contínuos (taxa por segundo de FRAME; parado o mundo, param).
    if (world.status !== 'running') return;
    const shots = state.shots;
    for (let n = 0; n < shots.count; n++) {
      const kind = shots.kind[n]!;
      const x = shots.x[n]!;
      const z = shots.z[n]!;
      if (kind === ShotKind.Rocket) {
        // Rabo de fagulhas atrás do rojão.
        spawnGlow(
          x - shots.dirX[n]! * 0.5,
          ground(x, z) + 0.9,
          z - shots.dirZ[n]! * 0.5,
          -shots.dirX[n]! * 2 + (rnd() - 0.5) * 1.5,
          (rnd() - 0.3) * 1.5,
          -shots.dirZ[n]! * 2 + (rnd() - 0.5) * 1.5,
          0.3 + rnd() * 0.2,
          0.22 + rnd() * 0.12,
          3,
          2.8,
          1.5,
          0.3,
        );
      } else if (kind === ShotKind.Puddle && rnd() < frameDt * 9) {
        // Bolha estourando em algum ponto da poça.
        const angle = rnd() * Math.PI * 2;
        const reach = Math.sqrt(rnd()) * shots.area[n]! * 0.9;
        const bx = x + Math.cos(angle) * reach;
        const bz = z + Math.sin(angle) * reach;
        spawnGlow(bx, ground(bx, bz) + 0.12, bz, 0, 1.6 + rnd() * 1.2, 0, 0.24 + rnd() * 0.16, 0.32, 3, 2.8, 1.4, 0.2);
      } else if (kind === ShotKind.Ball && rnd() < frameDt * 30) {
        // Poeira levantada pelo bolão.
        spawnPuff(x, ground(x, z) + 0.2, z, 0, 0.6, 0, 0.5, 0.3, look.dust[0], look.dust[1], look.dust[2]);
      }
    }
  }

  return {
    meshes: [ambientMesh, puffMesh, confettiMesh, glowMesh],
    levelUp,
    celebrate,
    update(world: World, camera: THREE.Camera, frameDt: number): void {
      // Mundo novo (restart troca a referência; o relógio recomeça): re-ancora
      // os gatilhos sem disparar nada pelo estado inicial.
      if (world !== lastWorld || world.tickCount < nextTick) {
        lastWorld = world;
        nextTick = world.tickCount;
        orbsSeen = world.orbsCollected;
        lastStepTime = world.time;
        wasAirborne = false;
        weaponFxSeen = world.weapons.fx.total;
      }
      glowSpawned = 0;
      puffSpawned = 0;
      emitWorldEvents(world);
      emitWeaponFx(world, frameDt);
      nextTick = world.tickCount;

      // Base do billboard: eixos direita/cima da câmera (matriz já atualizada
      // pelo lookAt do followCamera + updateMatrixWorld abaixo).
      camera.updateMatrixWorld();
      const view = camera.matrixWorld.elements;
      const rx = view[0]!;
      const ry = view[1]!;
      const rz = view[2]!;
      const ux = view[4]!;
      const uy = view[5]!;
      const uz = view[6]!;
      const fx = view[8]!;
      const fy = view[9]!;
      const fz = view[10]!;

      // --- Brilhos: some por COR (aditivo → preto é invisível) -------------------
      for (let i = 0; i < GLOW_CAPACITY; i++) {
        const offset = i * 16;
        if (gAge[i]! >= gLife[i]!) {
          glow.matrices[offset] = 0;
          glow.matrices[offset + 1] = 0;
          glow.matrices[offset + 2] = 0;
          glow.matrices[offset + 4] = 0;
          glow.matrices[offset + 5] = 0;
          glow.matrices[offset + 6] = 0;
          continue;
        }
        gAge[i] = gAge[i]! + frameDt;
        gx[i] = gx[i]! + gvx[i]! * frameDt;
        gy[i] = gy[i]! + gvy[i]! * frameDt;
        gz[i] = gz[i]! + gvz[i]! * frameDt;
        gvy[i] = gvy[i]! - gGravity[i]! * frameDt;
        const t = Math.min(1, gAge[i]! / gLife[i]!);
        const fade = (1 - t) * (1 - t);
        const s = gSize[i]! * (0.55 + 0.45 * (1 - t));
        glow.matrices[offset] = rx * s;
        glow.matrices[offset + 1] = ry * s;
        glow.matrices[offset + 2] = rz * s;
        glow.matrices[offset + 4] = ux * s;
        glow.matrices[offset + 5] = uy * s;
        glow.matrices[offset + 6] = uz * s;
        glow.matrices[offset + 8] = fx * s;
        glow.matrices[offset + 9] = fy * s;
        glow.matrices[offset + 10] = fz * s;
        glow.matrices[offset + 12] = gx[i]!;
        glow.matrices[offset + 13] = gy[i]!;
        glow.matrices[offset + 14] = gz[i]!;
        const colorOffset = i * 3;
        glow.colors[colorOffset] = gR[i]! * fade;
        glow.colors[colorOffset + 1] = gG[i]! * fade;
        glow.colors[colorOffset + 2] = gB[i]! * fade;
      }
      glowMesh.instanceMatrix.needsUpdate = true;
      glowMesh.instanceColor!.needsUpdate = true;

      // --- Poof: estala grande e encolhe até sumir (sem alpha: recorte seco) -----
      for (let i = 0; i < PUFF_CAPACITY; i++) {
        const offset = i * 16;
        if (pAge[i]! >= pLife[i]!) {
          puff.matrices[offset] = 0;
          puff.matrices[offset + 1] = 0;
          puff.matrices[offset + 2] = 0;
          puff.matrices[offset + 4] = 0;
          puff.matrices[offset + 5] = 0;
          puff.matrices[offset + 6] = 0;
          puff.matrices[offset + 10] = 0;
          continue;
        }
        pAge[i] = pAge[i]! + frameDt;
        // Arrasto forte: a nuvem dispara e freia (leitura de desenho animado).
        const drag = Math.exp(-3.2 * frameDt);
        pvx[i] = pvx[i]! * drag;
        pvz[i] = pvz[i]! * drag;
        px[i] = px[i]! + pvx[i]! * frameDt;
        py[i] = py[i]! + pvy[i]! * frameDt;
        pz[i] = pz[i]! + pvz[i]! * frameDt;
        const t = Math.min(1, pAge[i]! / pLife[i]!);
        const envelope = t < 0.18 ? 0.45 + (t / 0.18) * 0.55 : 1 - ((t - 0.18) / 0.82) ** 2;
        const s = pSize[i]! * envelope;
        const cos = Math.cos(pRoll[i]!) * s;
        const sin = Math.sin(pRoll[i]!) * s;
        puff.matrices[offset] = rx * cos + ux * sin;
        puff.matrices[offset + 1] = ry * cos + uy * sin;
        puff.matrices[offset + 2] = rz * cos + uz * sin;
        puff.matrices[offset + 4] = ux * cos - rx * sin;
        puff.matrices[offset + 5] = uy * cos - ry * sin;
        puff.matrices[offset + 6] = uz * cos - rz * sin;
        puff.matrices[offset + 8] = fx * s;
        puff.matrices[offset + 9] = fy * s;
        puff.matrices[offset + 10] = fz * s;
        puff.matrices[offset + 12] = px[i]!;
        puff.matrices[offset + 13] = py[i]!;
        puff.matrices[offset + 14] = pz[i]!;
      }
      puffMesh.instanceMatrix.needsUpdate = true;
      puffMesh.instanceColor!.needsUpdate = true;

      // --- Confete: tomba no ar, plana e deita no chão ---------------------------
      for (let i = 0; i < CONFETTI_CAPACITY; i++) {
        const offset = i * 16;
        if (cAge[i]! >= cLife[i]!) {
          confetti.matrices[offset] = 0;
          confetti.matrices[offset + 1] = 0;
          confetti.matrices[offset + 2] = 0;
          confetti.matrices[offset + 4] = 0;
          confetti.matrices[offset + 5] = 0;
          confetti.matrices[offset + 6] = 0;
          continue;
        }
        cAge[i] = cAge[i]! + frameDt;
        const floor = ground(cx[i]!, cz[i]!) + 0.04;
        if (cy[i]! <= floor && cvy[i]! <= 0) {
          // Pousou: deita e fica até a vida acabar.
          cy[i] = floor;
          cTilt[i] = Math.PI / 2;
          cSpin[i] = 0;
        } else {
          const drag = Math.exp(-1.6 * frameDt);
          cvx[i] = cvx[i]! * drag;
          cvz[i] = cvz[i]! * drag;
          // Papel não cai como pedra: gravidade leve com velocidade terminal.
          cvy[i] = Math.max(-2.4, cvy[i]! - 11 * frameDt);
          cx[i] = cx[i]! + cvx[i]! * frameDt;
          cy[i] = cy[i]! + cvy[i]! * frameDt;
          cz[i] = cz[i]! + cvz[i]! * frameDt;
          cTilt[i] = cTilt[i]! + cSpin[i]! * frameDt;
          cYaw[i] = cYaw[i]! + cSpin[i]! * 0.37 * frameDt;
        }
        // Some encolhendo nos últimos 20% da vida.
        const t = cAge[i]! / cLife[i]!;
        const s = cSize[i]! * (t > 0.8 ? Math.max(0, (1 - t) / 0.2) : 1);
        const sa = Math.sin(cTilt[i]!);
        const ca = Math.cos(cTilt[i]!);
        const sb = Math.sin(cYaw[i]!);
        const cb = Math.cos(cYaw[i]!);
        // R = Ry(yaw) · Rx(tilt); colunas 0 e 1 escaladas (o quad é XY).
        confetti.matrices[offset] = cb * s;
        confetti.matrices[offset + 1] = 0;
        confetti.matrices[offset + 2] = -sb * s;
        confetti.matrices[offset + 4] = sb * sa * s * 1.5;
        confetti.matrices[offset + 5] = ca * s * 1.5;
        confetti.matrices[offset + 6] = cb * sa * s * 1.5;
        confetti.matrices[offset + 8] = sb * ca;
        confetti.matrices[offset + 9] = -sa;
        confetti.matrices[offset + 10] = cb * ca;
        confetti.matrices[offset + 12] = cx[i]!;
        confetti.matrices[offset + 13] = cy[i]!;
        confetti.matrices[offset + 14] = cz[i]!;
      }
      confettiMesh.instanceMatrix.needsUpdate = true;
      confettiMesh.instanceColor!.needsUpdate = true;

      // --- Ambiente: caixa que acompanha o jogador por módulo --------------------
      ambientClock += frameDt;
      const def = look.ambient;
      const originX = world.player.x - AMBIENT_SPAN / 2;
      const originZ = world.player.z - AMBIENT_SPAN / 2;
      const baseY = ground(world.player.x, world.player.z) + 0.3;
      for (let i = 0; i < AMBIENT_COUNT; i++) {
        const phase = aPhase[i]!;
        ax[i] = ax[i]! + (def.windX + Math.sin(ambientClock * 0.7 + phase) * 0.35) * frameDt;
        az[i] = az[i]! + (def.windZ + Math.cos(ambientClock * 0.6 + phase) * 0.35) * frameDt;
        ay[i] = ay[i]! + def.rise * (0.6 + 0.8 * Math.abs(Math.sin(phase))) * frameDt;
        // Posição no mundo: a mesma partícula reaparece do outro lado da caixa.
        const wx = originX + mod(ax[i]! - originX, AMBIENT_SPAN);
        const wz = originZ + mod(az[i]! - originZ, AMBIENT_SPAN);
        const wy = baseY + mod(ay[i]!, AMBIENT_HEIGHT);
        const twinkle = 0.55 + 0.45 * Math.sin(ambientClock * 2.3 + phase * 3);
        const s = def.size * (2.2 + 1.6 * twinkle);
        const offset = i * 16;
        ambient.matrices[offset] = rx * s;
        ambient.matrices[offset + 1] = ry * s;
        ambient.matrices[offset + 2] = rz * s;
        ambient.matrices[offset + 4] = ux * s;
        ambient.matrices[offset + 5] = uy * s;
        ambient.matrices[offset + 6] = uz * s;
        ambient.matrices[offset + 8] = fx * s;
        ambient.matrices[offset + 9] = fy * s;
        ambient.matrices[offset + 10] = fz * s;
        ambient.matrices[offset + 12] = wx;
        ambient.matrices[offset + 13] = wy;
        ambient.matrices[offset + 14] = wz;
        const colorOffset = i * 3;
        ambient.colors[colorOffset] = def.color[0] * twinkle;
        ambient.colors[colorOffset + 1] = def.color[1] * twinkle;
        ambient.colors[colorOffset + 2] = def.color[2] * twinkle;
      }
      ambientMesh.instanceMatrix.needsUpdate = true;
      ambientMesh.instanceColor!.needsUpdate = true;
    },
  };
}

/** Módulo sempre positivo (o % do JS devolve negativo para dividendo negativo). */
function mod(value: number, span: number): number {
  return ((value % span) + span) % span;
}
