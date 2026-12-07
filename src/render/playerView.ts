import * as THREE from 'three';
import type { World } from '../sim/world';
import { isSimBlocked } from '../sim/world';
import type { CharacterDef } from '../data/characters';
import {
  createApronTexture,
  createBleachedHairTexture,
  createFurTexture,
  createGoldChainTexture,
  createMailUniformTexture,
  createMedalTexture,
  createSmokeTexture,
  makeRng,
} from './jankTextures';
import { applyVertexSnap } from './retro';
import { EnemyState } from '../sim/enemyState';
import type { GroundHeightFn } from './terrain';
import type { Biped } from './playerAnim';
import {
  applyBipedUpperBody,
  applyEyes,
  applyRootPose,
  createLimb,
  createMotionTracker,
  mix,
  poseBiped,
  smoothstep,
} from './playerAnim';

export interface PlayerView {
  readonly group: THREE.Group;
  /**
   * `frameDt` é o tempo de FRAME: alimenta o que segue vivo com a sim pausada
   * (respiração, piscada, ondular da fumaça, tombo da morte); posição, tranco
   * de dano e janela do ataque derivam do estado da sim e congelam com ela.
   */
  update(world: World, alpha: number, frameDt: number): void;
}

/**
 * CONVENÇÃO DE RENDER (contrato com o harness, ver TECH): o mesh do CORPO de
 * qualquer personagem recebe este nome — o spy de posição do verify:headless
 * procura por ele.
 */
const PLAYER_BODY_NAME = 'player-body';

/**
 * Janela do leque da mordida (s) — longa o bastante para o ataque ser LIDO.
 * Precisa ficar abaixo do piso de recarga (0,35 s).
 */
const BITE_FLASH_SECONDS = 0.26;
/** Janela (s) do braço do carteiro depois de soltar a carta. */
const THROW_SECONDS = 0.3;

/** Tufos da nuvem de fumaça do churrasqueiro (1 InstancedMesh = 1 draw call). */
const SMOKE_PUFF_COUNT = 16;
/**
 * Janela do "incha e solta anel" após cada pulso da fumaça (s de tempo
 * SIMULADO: congela na pausa junto com a sim). Menor que o piso de cooldown
 * (0,35 s do Café): um pulso nunca atropela a animação do anterior.
 */
const SMOKE_PULSE_SECONDS = 0.3;

/** Passada por unidade de chão (rad/u): quadrúpede troteia mais miúdo. */
const CAPIVARA_STRIDE = 2.5;
const BIPED_STRIDE = 2.1;

/**
 * Vista do player montada POR PERSONAGEM (TECH, "Estado de aplicação"): o
 * beginMatch escolhe o modelo pelo id. Visual novo = ramo novo aqui.
 */
export function createPlayerView(character: CharacterDef, ground: GroundHeightFn): PlayerView {
  switch (character.id) {
    case 'capivara':
      return createCapivaraView(ground);
    case 'carteiro':
      return createCarteiroView(ground);
    case 'churrasqueiro':
      // O pulso visual deriva de "cooldown recém-recarregado" (Motion.sinceAttack):
      // a equivalência 1:1 com o smokeFired exige cooldown base maior que a
      // janela do flash — cooldown <= janela acenderia o pulso permanentemente.
      // Blindagem contra linha futura da tabela.
      if (character.ability.cooldown <= SMOKE_PULSE_SECONDS) {
        throw new Error(
          `cooldown da fumaça (${character.ability.cooldown}s) precisa ser > ` +
            `${SMOKE_PULSE_SECONDS}s (janela do pulso visual)`,
        );
      }
      return createChurrasqueiroView(ground);
    default:
      throw new Error(`personagem sem vista de render: ${character.id}`);
  }
}

/**
 * Pisca durante a janela de invulnerabilidade; morto não pisca (com a sim
 * congelada, o seno ficaria fixo e poderia deixar o modelo invisível).
 */
function applyInvulnBlink(world: World, model: THREE.Group): void {
  // Sim bloqueada (escolha de level-up aberta): o seno também congela — sem
  // esta guarda o boneco podia ficar invisível o overlay inteiro.
  model.visible =
    isSimBlocked(world) ||
    world.player.state === 'dead' ||
    world.player.invulnTimer <= 0 ||
    Math.sin(world.time * 40) > -0.2;
}

function snapped(parameters: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  return applyVertexSnap(new THREE.MeshLambertMaterial(parameters));
}

/** Seção de um loft: elipse "quadradona" de largura `w`, altura `h`, centro em y. */
interface LoftSection {
  z: number;
  w: number;
  h: number;
  y: number;
}

/**
 * Casca low-poly esticada ao longo do Z passando pelas seções (traseiro →
 * frente), com tampas. É o que tira a capivara da "caixa": barril, cabeça e
 * focinho saem daqui. UV: u dá a volta (0 = lado +X, 0,25 = lombo, 0,75 =
 * barriga), v vai da primeira à última seção.
 */
function createLoft(sections: readonly LoftSection[], sides: number, squareness: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ring = sides + 1;
  const last = sections.length - 1;
  for (let s = 0; s <= last; s++) {
    const section = sections[s]!;
    for (let i = 0; i <= sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(
        Math.sign(cos) * Math.pow(Math.abs(cos), squareness) * section.w * 0.5,
        section.y + Math.sign(sin) * Math.pow(Math.abs(sin), squareness) * section.h * 0.5,
        section.z,
      );
      uvs.push(i / sides, s / last);
    }
  }
  for (let s = 0; s < last; s++) {
    for (let i = 0; i < sides; i++) {
      const a = s * ring + i;
      const b = a + 1;
      const c = a + ring;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  // Tampas (leque a partir do centro de cada ponta).
  // Vértices próprios, com UV PLANAR num cantinho da ponta da textura — reusar
  // os do anel esticaria uma única linha de pixels pela tampa inteira.
  for (const end of [0, last]) {
    const section = sections[end]!;
    const vEdge = end === 0 ? 0.08 : 0.92;
    const center = positions.length / 3;
    positions.push(0, section.y, section.z);
    uvs.push(0.3, vEdge);
    for (let i = 0; i <= sides; i++) {
      const source = (end * ring + i) * 3;
      const x = positions[source]!;
      const y = positions[source + 1]!;
      positions.push(x, y, section.z);
      uvs.push(0.3 + (x / section.w) * 0.3, vEdge + ((y - section.y) / section.h) * 0.14);
    }
    for (let i = 0; i < sides; i++) {
      if (end === 0) indices.push(center, center + 2 + i, center + 1 + i);
      else indices.push(center, center + 1 + i, center + 2 + i);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Capivara DE QUEBRADA (arte refeita em 2026-12-06, ver DECISIONS): tronco em
 * barril com o traseiro alto e largo, cabeça retangular de focinho rombudo,
 * olhos esbugalhados no alto, dentões laranja tortos — e as assinaturas que a
 * câmera de costas lê: moicano descolorido ("nevou") da testa à nuca, cordão
 * de "ouro" de camelô com medalhão e chinelo de dedo verde-e-amarelo nas patas
 * da frente (uma tira arrebentada). Troteia em diagonal com o lombo
 * balançando, orelhas abanando, topete atrasando e o cordão pendulando; no
 * pulo estica feito super-herói; a MORDIDA arma (cabeça recua, boca abre), dá
 * o bote na direção do alvo e fecha num estalo.
 */
function createCapivaraView(ground: GroundHeightFn): PlayerView {
  const group = new THREE.Group();

  const bodyFur = snapped({ map: createFurTexture('body'), flatShading: true });
  const headFur = snapped({ map: createFurTexture('head'), flatShading: true });
  const legFur = snapped({ map: createFurTexture('plain'), flatShading: true });
  const darkMaterial = snapped({ color: 0x4a2c1a, flatShading: true });
  const noseMaterial = snapped({ color: 0x4a2a1c });
  const whiteMaterial = snapped({ color: 0xf4f0e6 });
  const blackMaterial = snapped({ color: 0x141414 });
  const tongueMaterial = snapped({ color: 0xe0567a });
  const mouthMaterial = snapped({ color: 0x7a1f2b });
  // Incisivo de capivara é laranja de verdade; aqui, laranja-nicotina.
  const toothMaterial = snapped({ color: 0xf59a1b, emissive: 0x4a2400 });
  const toothPaleMaterial = snapped({ color: 0xffc247, emissive: 0x4a2a00 });
  // Emissivo: o platinado e o "ouro" precisam ler no entardecer e de longe.
  const hairMaterial = snapped({
    map: createBleachedHairTexture(),
    emissive: 0x8a864e,
    flatShading: true,
  });
  const goldMaterial = snapped({
    map: createGoldChainTexture(),
    emissive: 0x6b4700,
    flatShading: true,
  });
  const medalMaterial = snapped({ map: createMedalTexture(), emissive: 0x5a3c00 });
  const soleMaterial = snapped({ color: 0x0fae4e, emissive: 0x04351a });
  const strapMaterial = snapped({ color: 0xffd800, emissive: 0x4a3c00 });

  const capybara = new THREE.Group();
  capybara.rotation.order = 'YXZ';

  // Tronco: tudo pendura nele (o lombo balança e leva pernas e cabeça junto).
  const trunk = new THREE.Group();
  const TRUNK_HEIGHT = 0.52;
  trunk.position.y = TRUNK_HEIGHT;

  // Barril: traseiro alto e largo, afinando para o pescoço.
  const body = new THREE.Mesh(
    createLoft(
      [
        { z: -0.6, w: 0.42, h: 0.4, y: 0.06 },
        { z: -0.5, w: 0.8, h: 0.68, y: 0.08 },
        { z: -0.24, w: 0.9, h: 0.76, y: 0.09 },
        { z: 0.1, w: 0.8, h: 0.64, y: 0.03 },
        { z: 0.36, w: 0.64, h: 0.54, y: 0.02 },
        { z: 0.52, w: 0.46, h: 0.44, y: 0.06 },
      ],
      8,
      0.72,
    ),
    bodyFur,
  );
  body.name = PLAYER_BODY_NAME;

  // Cotoco de rabo.
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.14, 4), darkMaterial);
  tail.geometry.rotateX(-Math.PI / 2);
  tail.position.set(0, 0.22, -0.6);

  // Cabeça: tijolo alto de focinho rombudo e comprido.
  const headGroup = new THREE.Group();
  const HEAD_Z = 0.52;
  headGroup.position.set(0, 0.3, HEAD_Z);

  const head = new THREE.Mesh(
    createLoft(
      [
        { z: -0.24, w: 0.4, h: 0.4, y: 0.0 },
        { z: -0.1, w: 0.58, h: 0.56, y: 0.02 },
        { z: 0.14, w: 0.54, h: 0.54, y: 0.0 },
        { z: 0.42, w: 0.44, h: 0.44, y: -0.05 },
        { z: 0.58, w: 0.4, h: 0.36, y: -0.08 },
      ],
      8,
      0.6,
    ),
    headFur,
  );
  // Fuça: almofada escura na ponta com duas narinas.
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.075, 0.05), noseMaterial);
  nose.position.set(0, 0.045, 0.585);
  nose.rotation.z = 0.06;
  const nostrilGeometry = new THREE.BoxGeometry(0.055, 0.04, 0.03);
  const leftNostril = new THREE.Mesh(nostrilGeometry, blackMaterial);
  leftNostril.position.set(-0.055, 0.04, 0.605);
  const rightNostril = new THREE.Mesh(nostrilGeometry, blackMaterial);
  rightNostril.position.set(0.06, 0.05, 0.605);

  // Dentões laranja, grandes e tortos: um comprido, um lascado para o lado.
  const leftToothGeometry = new THREE.BoxGeometry(0.11, 0.24, 0.05);
  leftToothGeometry.translate(0, -0.12, 0);
  const leftTooth = new THREE.Mesh(leftToothGeometry, toothMaterial);
  leftTooth.position.set(-0.065, -0.2, 0.55);
  leftTooth.rotation.set(-0.12, 0, 0.1);
  const rightToothGeometry = new THREE.BoxGeometry(0.1, 0.17, 0.05);
  rightToothGeometry.translate(0, -0.085, 0);
  const rightTooth = new THREE.Mesh(rightToothGeometry, toothPaleMaterial);
  rightTooth.position.set(0.06, -0.2, 0.55);
  rightTooth.rotation.set(-0.2, 0, -0.22);

  // Mandíbula que abre para baixo, com céu da boca vermelho e língua.
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.22, 0.2);
  const jawGeometry = new THREE.BoxGeometry(0.32, 0.08, 0.34);
  jawGeometry.translate(0, -0.04, 0.17);
  const mouthGeometry = new THREE.BoxGeometry(0.26, 0.02, 0.3);
  mouthGeometry.translate(0, 0.005, 0.17);
  const tongueGeometry = new THREE.BoxGeometry(0.16, 0.03, 0.26);
  tongueGeometry.translate(0, 0.025, 0.2);
  const lowerToothGeometry = new THREE.BoxGeometry(0.12, 0.08, 0.04);
  lowerToothGeometry.translate(0, 0.03, 0.33);
  jaw.add(
    new THREE.Mesh(jawGeometry, darkMaterial),
    new THREE.Mesh(mouthGeometry, mouthMaterial),
    new THREE.Mesh(tongueGeometry, tongueMaterial),
    new THREE.Mesh(lowerToothGeometry, toothPaleMaterial),
  );

  // Olhos esbugalhados no ALTO da cabeça, de tamanhos diferentes (regra de
  // ouro do tosco), cada pupila olhando para um lado.
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), whiteMaterial);
  leftEye.position.set(-0.25, 0.19, 0.16);
  const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.155, 8, 6), whiteMaterial);
  rightEye.position.set(0.26, 0.21, 0.12);
  const pupilGeometry = new THREE.SphereGeometry(0.05, 6, 4);
  const leftPupil = new THREE.Mesh(pupilGeometry, blackMaterial);
  leftPupil.position.set(-0.31, 0.2, 0.24);
  const rightPupil = new THREE.Mesh(pupilGeometry, blackMaterial);
  rightPupil.position.set(0.33, 0.25, 0.24);
  const eyes = [leftEye, rightEye, leftPupil, rightPupil];

  // Orelhinhas lá atrás, com pivô na base: abanam, deitam na corrida,
  // arrepiam no susto.
  const earGeometry = new THREE.BoxGeometry(0.13, 0.13, 0.07);
  earGeometry.translate(0, 0.065, 0);
  const leftEar = new THREE.Mesh(earGeometry, darkMaterial);
  leftEar.position.set(-0.23, 0.24, -0.12);
  const rightEar = new THREE.Mesh(earGeometry, darkMaterial);
  rightEar.position.set(0.23, 0.24, -0.12);

  // MOICANO DESCOLORIDO: espetos tortos da testa à nuca (cabeça) e mais dois
  // descendo o cangote (tronco). Cada espeto gira na base e atrasa no vento.
  const spikes: THREE.Mesh[] = [];
  const spikeLean: number[] = [];
  const hairRng = makeRng(404);
  const makeSpike = (parent: THREE.Object3D, y: number, z: number, height: number): void => {
    // Lâmina (cone de 4 lados achatado): em fila, vira uma crista contínua.
    const geometry = new THREE.ConeGeometry(0.13, height, 4);
    geometry.rotateY(Math.PI / 4);
    geometry.scale(0.5, 1, 1);
    geometry.translate(0, height / 2, 0);
    const spike = new THREE.Mesh(geometry, hairMaterial);
    spike.position.set((hairRng() - 0.5) * 0.06, y, z);
    spike.rotation.z = (hairRng() - 0.5) * 0.55;
    spikeLean.push(spike.rotation.z);
    spikes.push(spike);
    parent.add(spike);
  };
  makeSpike(headGroup, 0.22, 0.3, 0.2);
  makeSpike(headGroup, 0.24, 0.2, 0.32);
  makeSpike(headGroup, 0.26, 0.09, 0.44);
  makeSpike(headGroup, 0.27, -0.02, 0.5);
  makeSpike(headGroup, 0.25, -0.13, 0.4);
  makeSpike(headGroup, 0.2, -0.22, 0.28);
  // Cangote e espinhaço: é o que a câmera de cima enxerga.
  makeSpike(trunk, 0.28, 0.3, 0.3);
  makeSpike(trunk, 0.32, 0.18, 0.26);
  makeSpike(trunk, 0.36, 0.05, 0.22);
  makeSpike(trunk, 0.4, -0.08, 0.17);
  makeSpike(trunk, 0.42, -0.2, 0.12);

  headGroup.add(
    head,
    nose,
    leftNostril,
    rightNostril,
    leftTooth,
    rightTooth,
    jaw,
    ...eyes,
    leftEar,
    rightEar,
  );

  // CORDÃO DE CAMELÔ: argola grossa pendurada no cangote (o pivô fica na
  // nuca — o cordão pendula e salta a partir dali) com um medalhão no peito.
  const chain = new THREE.Group();
  chain.position.set(0, 0.3, 0.36);
  const CHAIN_REST = -0.3;
  const chainRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.065, 5, 12), goldMaterial);
  chainRing.position.y = -0.27;
  chainRing.scale.set(1.08, 1, 1);
  const medal = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.19, 0.04), medalMaterial);
  medal.position.set(0.02, -0.66, 0.03);
  medal.rotation.z = 0.2;
  chain.add(chainRing, medal);

  // Patas curtas com pivô no quadril (geometria deslocada para girar no topo).
  const legGeometry = new THREE.CylinderGeometry(0.11, 0.08, 0.3, 6);
  legGeometry.translate(0, -0.15, 0);
  const frontPawGeometry = new THREE.BoxGeometry(0.19, 0.07, 0.24);
  frontPawGeometry.translate(0, -0.3, 0.04);
  const backPawGeometry = new THREE.BoxGeometry(0.2, 0.1, 0.26);
  backPawGeometry.translate(0, -0.33, 0.04);
  const makeLeg = (x: number, z: number, pawGeometry: THREE.BufferGeometry): THREE.Mesh => {
    const leg = new THREE.Mesh(legGeometry, legFur);
    leg.add(new THREE.Mesh(pawGeometry, darkMaterial));
    leg.position.set(x, -0.14, z);
    return leg;
  };
  const frontLeft = makeLeg(-0.26, 0.34, frontPawGeometry);
  const frontRight = makeLeg(0.26, 0.34, frontPawGeometry);
  const backLeft = makeLeg(-0.3, -0.34, backPawGeometry);
  const backRight = makeLeg(0.3, -0.34, backPawGeometry);

  // CHINELO DE DEDO verde-e-amarelo nas da frente: a sola gira no bico (bate
  // no calcanhar a cada passo). O esquerdo está com a tira arrebentada.
  const soleGeometry = new THREE.BoxGeometry(0.27, 0.045, 0.4);
  soleGeometry.translate(0, -0.0225, -0.17);
  const strapGeometry = new THREE.BoxGeometry(0.035, 0.035, 0.24);
  strapGeometry.translate(0, 0, -0.12);
  const makeFlipFlop = (leg: THREE.Mesh, broken: boolean): THREE.Group => {
    const flop = new THREE.Group();
    flop.position.set(0, -0.335, 0.2);
    flop.add(new THREE.Mesh(soleGeometry, soleMaterial));
    const inner = new THREE.Mesh(strapGeometry, strapMaterial);
    inner.position.set(0, 0.075, -0.02);
    inner.rotation.set(0.12, 0.55, 0);
    const outer = new THREE.Mesh(strapGeometry, strapMaterial);
    outer.position.set(0, 0.075, -0.02);
    if (broken) outer.rotation.set(-1.1, -0.9, 0);
    else outer.rotation.set(0.12, -0.55, 0);
    flop.add(inner, outer);
    leg.add(flop);
    return flop;
  };
  const leftFlop = makeFlipFlop(frontLeft, true);
  const rightFlop = makeFlipFlop(frontRight, false);

  trunk.add(body, headGroup, chain, tail, frontLeft, frontRight, backLeft, backRight);
  capybara.add(trunk);
  group.add(capybara);

  // Arco da mordida: feedback ESPECÍFICO da mordida, que é de ALVO ÚNICO
  // (DECISIONS 2026-11-18) — um anel cheio leria como dano em área (a
  // linguagem da fumaça do churrasqueiro), o que seria falso. O arco aponta ao
  // alvo e sua ponta expande até o alcance real: direção + alcance, sem
  // prometer área. Geometria centrada em θ=0 (+X); o rotation.z do update gira
  // o arco até o alvo. Leque largo em aditivo, com um fio branco na borda de
  // fora — a "dentada".
  const BITE_ARC = Math.PI / 1.9;
  const biteArc = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 1, 18, 1, -BITE_ARC / 2, BITE_ARC),
    new THREE.MeshBasicMaterial({
      color: 0xffc21a,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  biteArc.rotation.x = -Math.PI / 2;
  biteArc.position.y = 0.12;
  biteArc.visible = false;
  const biteEdge = new THREE.Mesh(
    new THREE.RingGeometry(0.88, 1.04, 18, 1, -BITE_ARC / 2, BITE_ARC),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  // Filho do arco: herda rotação e escala; um tico à frente para não brigar no z.
  biteEdge.position.z = 0.02;
  biteArc.add(biteEdge);
  group.add(biteArc);

  const biteMaterial = biteArc.material as THREE.MeshBasicMaterial;
  const biteEdgeMaterial = biteEdge.material as THREE.MeshBasicMaterial;

  const tracker = createMotionTracker(CAPIVARA_STRIDE);
  const motion = tracker.motion;

  // Molas das peças penduradas (tempo de FRAME: seguem vivas na pausa, como a
  // respiração). Estado escalar — nada é alocado no update.
  let chainSwing = 0;
  let chainSwingVel = 0;
  let hairSway = 0;
  let hairSwayVel = 0;

  return {
    group,
    update(world: World, alpha: number, frameDt: number): void {
      const player = world.player;
      tracker.update(world, alpha, frameDt, group, ground);
      applyRootPose(capybara, motion, 0.05, 0.42);
      applyEyes(eyes, motion);
      applyInvulnBlink(world, capybara);

      if (player.state === 'dead') {
        // Tombada de lado, patas duras para o ar (uma ainda treme), língua de
        // fora, topete murcho, cordão largado no chão e um chinelo pendurado.
        const twitch = Math.sin(motion.deadTime * 21) * Math.exp(-motion.deadTime * 1.6) * 0.5;
        trunk.position.set(0, TRUNK_HEIGHT, 0);
        trunk.rotation.set(0, 0, 0);
        trunk.scale.set(1, 1, 1);
        frontLeft.rotation.set(-0.5, 0, 0);
        frontRight.rotation.set(-0.3 + twitch, 0, 0);
        backLeft.rotation.set(0.4, 0, 0);
        backRight.rotation.set(0.6 - twitch, 0, 0);
        headGroup.position.z = HEAD_Z;
        headGroup.rotation.set(0.25, 0, 0.2);
        headGroup.scale.setScalar(1);
        jaw.rotation.x = 0.55;
        leftEar.rotation.set(-0.9, 0, 0);
        rightEar.rotation.set(-0.9, 0, 0);
        for (let i = 0; i < spikes.length; i++) {
          spikes[i]!.rotation.x = -0.5;
          spikes[i]!.rotation.z = spikeLean[i]! + 0.7;
        }
        chain.rotation.set(CHAIN_REST - 0.3, 0, 0.55);
        leftFlop.rotation.x = 0.9;
        rightFlop.rotation.x = 0.25 + twitch;
        biteArc.visible = false;
        return;
      }

      const run = Math.min(1, motion.move);
      const idle = 1 - run;
      const air = motion.air;
      const dash = motion.dash;
      const crouch = Math.max(0, motion.land);
      const grounded = 1 - air;
      const sin = Math.sin(motion.phase);
      const cos2 = Math.cos(motion.phase * 2);
      const breath = Math.sin(motion.clock * 2.1);

      // LOMBO: sobe no meio da passada, embala para a frente e para trás,
      // rebola; parado, respira; no pouso, afunda e volta na mola.
      let trunkY =
        TRUNK_HEIGHT + (0.5 - 0.5 * cos2) * 0.07 * run * grounded + breath * 0.008 * idle - crouch * 0.14;
      let trunkZ = 0;
      trunk.rotation.set(
        cos2 * 0.05 * run * grounded,
        sin * 0.08 * run * grounded,
        sin * 0.045 * run * grounded,
      );
      trunk.scale.set(1 + breath * 0.02 * idle, 1 + breath * 0.03 * idle, 1);

      // PATAS: trote em diagonal, contínuo.
      let frontL = -sin * 0.85 * run;
      let backR = -sin * 0.85 * run;
      let frontR = sin * 0.85 * run;
      let backL = sin * 0.85 * run;
      // No ar: subindo, estica as da frente para a frente e as de trás para
      // trás; caindo, as da frente já buscam o chão.
      const frontAir = -0.75 - 0.55 * motion.rise;
      const backAir = 0.55 + 0.65 * motion.rise;
      frontL = mix(frontL, frontAir, air);
      frontR = mix(frontR, frontAir + 0.2, air);
      backL = mix(backL, backAir, air);
      backR = mix(backR, backAir - 0.2, air);
      // Esquiva: bote esticado.
      frontL = mix(frontL, -1.45, dash);
      frontR = mix(frontR, -1.3, dash);
      backL = mix(backL, 1.35, dash);
      backR = mix(backR, 1.5, dash);
      // Pouso e susto: as patas abrem para os lados.
      const splay = crouch * 0.45 + motion.hurtKick * 0.5;

      // CABEÇA: compensa o embalo do lombo; parada, olha em volta e fareja;
      // no dano, chicoteia para trás.
      let headZ = HEAD_Z;
      let headPitch =
        -cos2 * 0.08 * run * grounded +
        Math.sin(motion.clock * 1.1) * 0.05 * idle -
        motion.hurtSpring * 0.5 -
        air * motion.rise * 0.25;
      let headYaw = Math.sin(motion.clock * 0.55) * 0.35 * idle * grounded;
      let headScale = 1;
      let jawOpen = 0.12 * air + 0.5 * motion.hurtKick;
      // Empurrão que o bote dá nas peças penduradas (cordão e topete).
      let lunge = 0;

      // ---- MORDIDA ----------------------------------------------------------
      const sinceBite = motion.sinceAttack;
      const biting = sinceBite >= 0 && sinceBite <= BITE_FLASH_SECONDS;
      const windup = motion.windup;
      if (biting || windup > 0.02) {
        // Direção do Chasing mais próximo — a MESMA regra de alvo da sim,
        // replicada aqui só como feedback (não é regra de dano): se o alvo
        // morreu entre o tick e o frame, aponta o vizinho. Sem inimigo: o
        // facing. Sem alocação (scan no pool).
        let bestDistSq = Infinity;
        let dirX = player.facingX;
        let dirZ = player.facingZ;
        const enemies = world.enemies;
        for (let i = 0; i < enemies.count; i++) {
          if (enemies.state[i] !== EnemyState.Chasing) continue;
          const dx = enemies.posX[i]! - player.x;
          const dz = enemies.posZ[i]! - player.z;
          const distSq = dx * dx + dz * dz;
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            dirX = dx;
            dirZ = dz;
          }
        }
        // A cabeça vira para o alvo (até onde o pescoço deixa).
        let aim = Math.atan2(dirX, dirZ) - motion.yaw;
        aim -= Math.round(aim / (Math.PI * 2)) * Math.PI * 2;
        aim = Math.max(-1.3, Math.min(1.3, aim));

        // ARMA: cabeça recua e ergue, boca escancara, corpo senta para trás.
        headYaw = mix(headYaw, aim, windup);
        headZ -= 0.1 * windup;
        headPitch -= 0.3 * windup;
        jawOpen = Math.max(jawOpen, 0.9 * windup);
        trunkZ -= 0.08 * windup;
        trunkY -= 0.03 * windup;
        frontL += 0.25 * windup;
        frontR += 0.25 * windup;
        lunge -= 0.4 * windup;

        if (biting) {
          const progress = sinceBite / BITE_FLASH_SECONDS;
          const thrust = (1 - progress) * (1 - progress);
          // BOTE: cabeça dispara para a frente, a boca fecha num estalo (os
          // primeiros 20% da janela), o corpo vai junto e as de trás empurram.
          headYaw = mix(headYaw, aim, 1 - progress * progress);
          headZ += 0.34 * thrust;
          headPitch += 0.22 * thrust;
          headScale = 1 + 0.3 * thrust;
          jawOpen = progress < 0.2 ? 0.9 * (1 - progress / 0.2) : 0;
          trunkZ += 0.16 * thrust;
          backL += 0.7 * thrust;
          backR += 0.7 * thrust;
          lunge += 1.3 * thrust;

          // Abre rápido até o alcance real (ease-out) e segura lá enquanto apaga.
          const open = 1 - (1 - progress) * (1 - progress);
          const radius = world.stats.abilityRange * Math.max(open, 0.3);
          // Com rotation.x=-π/2 (ordem XYZ), o ângulo de mundo do arco é -rotation.z.
          biteArc.rotation.z = -Math.atan2(dirZ, dirX);
          biteArc.visible = true;
          biteArc.scale.setScalar(radius);
          biteMaterial.opacity = 0.9 * (1 - progress);
          biteEdgeMaterial.opacity = 1 - progress * progress;
        } else {
          biteArc.visible = false;
        }
      } else {
        biteArc.visible = false;
      }

      trunk.position.set(0, trunkY, trunkZ);
      frontLeft.rotation.set(frontL, 0, -splay);
      frontRight.rotation.set(frontR, 0, splay);
      backLeft.rotation.set(backL, 0, -splay);
      backRight.rotation.set(backR, 0, splay);
      headGroup.position.z = headZ;
      headGroup.rotation.set(headPitch, headYaw, 0);
      headGroup.scale.setScalar(headScale);
      jaw.rotation.x = jawOpen;

      // ORELHAS: abanam no passo, deitam com a velocidade, dão uma tremida de
      // vez em quando parada e arrepiam para os lados no susto.
      const pinned = 0.45 * run + 0.5 * air + 0.5 * dash;
      const flick = Math.pow(Math.max(0, Math.sin(motion.clock * 1.7)), 24) * 0.7 * idle;
      const earFlap = Math.sin(motion.phase * 2 + 1) * 0.22 * run;
      const earOut = 0.7 * motion.hurtKick;
      leftEar.rotation.set(-pinned + earFlap - flick, 0, earOut);
      rightEar.rotation.set(-pinned - earFlap, 0, -earOut);
      tail.rotation.y = Math.sin(motion.clock * 11) * (0.15 + 0.5 * run);

      // Molas (passo fixo limitado: frame longo não explode a integração).
      const step = Math.min(frameDt, 1 / 30);

      // TOPETE: deita para trás com a velocidade, chicoteia no bote e no
      // dano, levanta na queda — sempre ATRASADO (mola), com um tremelique
      // por espeto no passo.
      const hairTarget =
        -0.55 * run - 0.5 * dash + 0.5 * air * -motion.rise - 0.9 * lunge + 0.8 * motion.hurtSpring;
      hairSwayVel += ((hairTarget - hairSway) * 140 - hairSwayVel * 11) * step;
      hairSway += hairSwayVel * step;
      const hairRoll = Math.max(-0.5, Math.min(0.5, motion.turn * 0.8));
      for (let i = 0; i < spikes.length; i++) {
        const spike = spikes[i]!;
        const wobble =
          Math.sin(motion.phase * 2 - i * 0.7) * 0.1 * run + Math.sin(motion.clock * 2.3 + i) * 0.03 * idle;
        spike.rotation.x = hairSway * (0.6 + 0.12 * i) + wobble;
        spike.rotation.z = spikeLean[i]! + hairRoll;
      }

      // CORDÃO: pendula no trote, fica para trás no bote, sobe na cara na
      // queda do pulo e bate no peito no pouso.
      const chainTarget =
        cos2 * 0.22 * run * grounded - 0.5 * lunge + 0.7 * air * -motion.rise - 0.35 * dash + 0.5 * crouch;
      chainSwingVel += ((chainTarget - chainSwing) * 90 - chainSwingVel * 7) * step;
      chainSwing += chainSwingVel * step;
      chain.rotation.set(
        CHAIN_REST + Math.max(-0.5, Math.min(0.9, chainSwing)),
        0,
        sin * 0.16 * run * grounded - motion.turn * 0.4,
      );

      // CHINELO: a sola desgruda do pé quando a pata vai para trás/sobe e
      // estala de volta — mais solto no esquerdo, que está arrebentado.
      const slap = run * grounded;
      leftFlop.rotation.x = Math.max(0, frontL) * 0.75 * slap + 0.5 * air + 0.3 * dash;
      rightFlop.rotation.x = Math.max(0, frontR) * 0.5 * slap + 0.35 * air + 0.3 * dash;
    },
  };
}

/** Peças de cabeça comuns aos bípedes: devolve os olhos para piscar/esbugalhar. */
function addBipedEyes(
  headGroup: THREE.Group,
  whiteMaterial: THREE.Material,
  blackMaterial: THREE.Material,
  left: { radius: number; x: number; y: number; z: number },
  right: { radius: number; x: number; y: number; z: number },
): THREE.Object3D[] {
  const pupilGeometry = new THREE.SphereGeometry(0.045, 6, 4);
  const eyes: THREE.Object3D[] = [];
  for (const spec of [left, right]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(spec.radius, 8, 6), whiteMaterial);
    eye.position.set(spec.x, spec.y, spec.z);
    const pupil = new THREE.Mesh(pupilGeometry, blackMaterial);
    pupil.position.set(spec.x * 1.08, spec.y + 0.01, spec.z + spec.radius * 0.85);
    eyes.push(eye, pupil);
  }
  headGroup.add(...eyes);
  return eyes;
}

/** Sapato na ponta da perna (bico para a frente). */
function createShoe(material: THREE.Material): THREE.Mesh {
  const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.32), material);
  shoe.position.set(0, 0.05, 0.07);
  return shoe;
}

/**
 * Carteiro: cabeça grande com olhos esbugalhados desiguais, boné torto e a
 * bolsa de carteiro desproporcional sacudindo no quadril. Corre com joelho e
 * cotovelo, torcendo os ombros; o ARREMESSO é de lançador: o braço arma atrás
 * da cabeça com a carta na mão, chicoteia para a frente e o corpo acompanha.
 * Sem anel de alcance: o resto do feedback é a própria carta em voo.
 */
function createCarteiroView(ground: GroundHeightFn): PlayerView {
  const group = new THREE.Group();

  const uniformMaterial = snapped({ map: createMailUniformTexture() });
  const skinMaterial = snapped({ color: 0xe0a46c });
  const capMaterial = snapped({ color: 0x2c4e73 });
  const bagMaterial = snapped({ color: 0x7a4e2a });
  const flapMaterial = snapped({ color: 0x95643a });
  const pantsMaterial = snapped({ color: 0x33415a });
  const whiteMaterial = snapped({ color: 0xf4f0e6 });
  const blackMaterial = snapped({ color: 0x141414 });

  const HIP_HEIGHT = 0.52;
  const model = new THREE.Group();
  model.rotation.order = 'YXZ';
  const pelvis = new THREE.Group();
  pelvis.position.y = HIP_HEIGHT;
  const torso = new THREE.Group();

  // Tronco: o mesh do corpo leva o nome do contrato do harness.
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 0.34), uniformMaterial);
  body.name = PLAYER_BODY_NAME;
  body.position.y = 0.33;

  // Cabeça desproporcional com boné torto.
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.93, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 0.45), skinMaterial);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.12), skinMaterial);
  nose.position.set(0.03, -0.05, 0.26);
  // Olhos esbugalhados de tamanhos diferentes (regra de ouro do tosco).
  const eyes = addBipedEyes(
    headGroup,
    whiteMaterial,
    blackMaterial,
    { radius: 0.1, x: -0.14, y: 0.07, z: 0.21 },
    { radius: 0.14, x: 0.16, y: 0.1, z: 0.19 },
  );
  // Boné num grupo próprio: sacode no passo e descola da cabeça na queda.
  const cap = new THREE.Group();
  const capCrown = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.18, 0.5), capMaterial);
  capCrown.position.set(0, 0.28, -0.02);
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.3), capMaterial);
  capBrim.position.set(0, 0.2, 0.32);
  cap.add(capCrown, capBrim);
  const CAP_TILT = 0.12; // boné torto de propósito
  headGroup.add(head, nose, cap);

  // Bolsa de carteiro desproporcional no quadril, com aba e alça atravessada.
  const bagGroup = new THREE.Group();
  const BAG_Y = 0.2;
  bagGroup.position.set(-0.42, BAG_Y, 0);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.5), bagMaterial);
  const bagFlap = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.16, 0.53), flapMaterial);
  bagFlap.position.y = 0.16;
  bagGroup.add(bag, bagFlap);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 0.06), flapMaterial);
  strap.position.set(-0.14, 0.48, 0.19);
  strap.rotation.z = 0.55;

  const makeHand = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), skinMaterial);
  const leftArm = createLimb(0.25, 0.25, 0.14, uniformMaterial, skinMaterial, makeHand());
  leftArm.root.position.set(-0.36, 0.6, 0);
  const rightArm = createLimb(0.25, 0.25, 0.14, uniformMaterial, skinMaterial, makeHand());
  rightArm.root.position.set(0.36, 0.6, 0);
  // A carta na mão: só aparece enquanto o braço arma o arremesso.
  const handCard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.02), whiteMaterial);
  handCard.position.set(0, -0.36, 0.05);
  handCard.visible = false;
  rightArm.joint.add(handCard);

  const leftLeg = createLimb(0.26, 0.26, 0.17, pantsMaterial, pantsMaterial, createShoe(blackMaterial));
  leftLeg.root.position.set(-0.15, 0, 0);
  const rightLeg = createLimb(0.26, 0.26, 0.17, pantsMaterial, pantsMaterial, createShoe(blackMaterial));
  rightLeg.root.position.set(0.15, 0, 0);

  torso.add(body, headGroup, bagGroup, strap, leftArm.root, rightArm.root);
  pelvis.add(torso, leftLeg.root, rightLeg.root);
  model.add(pelvis);
  group.add(model);

  const biped: Biped = {
    model,
    pelvis,
    torso,
    head: headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    eyes,
    hipHeight: HIP_HEIGHT,
  };
  const tracker = createMotionTracker(BIPED_STRIDE);
  const motion = tracker.motion;

  return {
    group,
    update(world: World, alpha: number, frameDt: number): void {
      const alive = world.player.state === 'alive';
      tracker.update(world, alpha, frameDt, group, ground);
      applyRootPose(model, motion, 0.16, 0.42);
      const pose = poseBiped(biped, motion, 0.85);

      const run = Math.min(1, motion.move);
      let bagScale = 1;
      if (alive) {
        // Depois de soltar a carta: o braço chicoteia de trás da cabeça até
        // cruzar o corpo, os ombros giram junto e o outro braço compensa.
        const sinceThrow = motion.sinceAttack;
        if (sinceThrow >= 0 && sinceThrow <= THROW_SECONDS) {
          const progress = sinceThrow / THROW_SECONDS;
          const whip = 1 - Math.pow(1 - progress, 4);
          const hold = 1 - smoothstep(0.55, 1, progress);
          pose.rightShoulderX = mix(pose.rightShoulderX, mix(-2.9, 0.55, whip), hold);
          pose.rightElbow = mix(pose.rightElbow, mix(-1.4, -0.05, whip), hold);
          pose.rightShoulderZ = mix(pose.rightShoulderZ, 0.1, hold);
          pose.leftShoulderX = mix(pose.leftShoulderX, 0.9 * whip, hold);
          pose.torsoYaw += mix(0.55, -0.6, whip) * hold;
          pose.torsoPitch += 0.3 * whip * hold;
          pose.headPitch += 0.12 * whip * hold;
          bagScale = 1 + 0.3 * (1 - progress);
        }
        // Antes do disparo: arma o braço atrás da cabeça, carta na mão.
        const windup = motion.windup;
        if (windup > 0) {
          pose.rightShoulderX = mix(pose.rightShoulderX, -2.9, windup);
          pose.rightElbow = mix(pose.rightElbow, -1.4, windup);
          pose.rightShoulderZ = mix(pose.rightShoulderZ, 0.25, windup);
          pose.leftShoulderX = mix(pose.leftShoulderX, -0.9, windup);
          pose.torsoYaw += 0.55 * windup;
          pose.torsoPitch -= 0.12 * windup;
        }
        handCard.visible = windup > 0.15;
      } else {
        handCard.visible = false;
      }
      applyBipedUpperBody(biped, motion, pose);

      // Bolsa: balança atrasada em relação ao passo e incha no arremesso.
      const sway = Math.sin(motion.phase - 0.7);
      bagGroup.rotation.x = -sway * 0.3 * run;
      bagGroup.position.y = BAG_Y + Math.cos(motion.phase * 2 - 0.7) * 0.03 * run;
      bagGroup.scale.setScalar(bagScale);
      // Boné: sacode no passo, levanta na queda, quase voa no dano.
      cap.rotation.z = CAP_TILT - sway * 0.06 * run - motion.hurtSpring * 0.3;
      cap.position.y = 0.14 * motion.air * Math.max(0, -motion.rise) + 0.1 * motion.hurtKick;

      applyInvulnBlink(world, model);
    },
  };
}

/**
 * Churrasqueiro: barrigudo de avental manchado (a barriga balança no passo),
 * chapéu de cozinheiro torto, espátula empunhada à frente, olhos esbugalhados
 * desiguais. A habilidade é lida pelo CORPO e pela NUVEM:
 *
 * - Antes do pulso ele INSPIRA: verga para trás, estufa o peito e ergue a
 *   espátula; no disparo SOPRA: dobra para a frente, bochechas estufadas, e
 *   desce a espátula num golpe.
 * - O ANEL DE BORDA é a informação de jogo — escalado todo frame por
 *   `stats.abilityRange`, comunica o raio REAL do pulso (Bocão o alarga).
 * - Os tufos redemoinham DENTRO do raio e são enfeite sem hitbox; ondulam com
 *   o relógio de frame mesmo na pausa (padrão aceito do giro das cartas), mas
 *   posição do centro e raio derivam da sim e congelam com ela.
 * - O pulso é derivado do cooldown (Motion.sinceAttack): a sim só recarrega o
 *   cooldown quando um `smokeFired` real saiu (sem alvo ele segura em 0),
 *   então "cooldown recém-cheio" equivale ao evento — e funciona com 0 ou N
 *   ticks por frame, sem depender da vida curta de `world.events`.
 */
function createChurrasqueiroView(ground: GroundHeightFn): PlayerView {
  const group = new THREE.Group();

  const apronMaterial = snapped({ map: createApronTexture() });
  const skinMaterial = snapped({ color: 0xc98a58 });
  const hatMaterial = snapped({ color: 0xece6d8 });
  const pantsMaterial = snapped({ color: 0x4a3a30 });
  const whiteMaterial = snapped({ color: 0xf4f0e6 });
  const blackMaterial = snapped({ color: 0x141414 });
  const woodMaterial = snapped({ color: 0x6b4423 });
  const metalMaterial = snapped({ color: 0xb8bcc2 });

  const HIP_HEIGHT = 0.52;
  const model = new THREE.Group();
  model.rotation.order = 'YXZ';
  const pelvis = new THREE.Group();
  pelvis.position.y = HIP_HEIGHT;
  const torso = new THREE.Group();

  // Tronco: o mesh do corpo leva o nome do contrato do harness.
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.65, 0.4), apronMaterial);
  body.name = PLAYER_BODY_NAME;
  body.position.y = 0.33;

  // Barriga estufando o avental: churrasqueiro prova o próprio tempero.
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), apronMaterial);
  const BELLY_Y = 0.22;
  belly.position.set(0, BELLY_Y, 0.15);

  // Cabeça com bochechas de baforada e chapéu de cozinheiro torto.
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.93, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.46, 0.46), skinMaterial);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), skinMaterial);
  nose.position.set(-0.02, -0.04, 0.27);
  // Bigodão torto sob o nariz.
  const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.06), blackMaterial);
  mustache.position.set(0, -0.14, 0.25);
  mustache.rotation.z = -0.09;
  // Olhos esbugalhados de tamanhos diferentes (regra de ouro do tosco).
  const eyes = addBipedEyes(
    headGroup,
    whiteMaterial,
    blackMaterial,
    { radius: 0.13, x: -0.15, y: 0.09, z: 0.21 },
    { radius: 0.09, x: 0.15, y: 0.06, z: 0.22 },
  );
  // Chapéu num grupo próprio: balança atrasado e descola na queda.
  const hat = new THREE.Group();
  const hatBase = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.48), hatMaterial);
  hatBase.position.set(0.02, 0.27, 0);
  hatBase.rotation.z = -0.14; // chapéu torto de propósito
  const hatTop = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.3, 0.54), hatMaterial);
  hatTop.position.set(0.07, 0.46, 0);
  hatTop.rotation.z = -0.18;
  hat.add(hatBase, hatTop);
  headGroup.add(head, nose, mustache, hat);

  const makeHand = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.14), skinMaterial);
  const leftArm = createLimb(0.25, 0.25, 0.15, apronMaterial, skinMaterial, makeHand());
  leftArm.root.position.set(-0.4, 0.6, 0);
  const rightArm = createLimb(0.25, 0.25, 0.15, apronMaterial, skinMaterial, makeHand());
  rightArm.root.position.set(0.4, 0.6, 0);

  // Espátula presa na mão direita: acompanha antebraço e golpe.
  const spatulaHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.05), woodMaterial);
  spatulaHandle.position.set(0, -0.4, 0.02);
  const spatulaBlade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.03), metalMaterial);
  spatulaBlade.position.set(0, -0.66, 0.02);
  rightArm.joint.add(spatulaHandle, spatulaBlade);

  const leftLeg = createLimb(0.26, 0.26, 0.18, pantsMaterial, pantsMaterial, createShoe(blackMaterial));
  leftLeg.root.position.set(-0.16, 0, 0);
  const rightLeg = createLimb(0.26, 0.26, 0.18, pantsMaterial, pantsMaterial, createShoe(blackMaterial));
  rightLeg.root.position.set(0.16, 0, 0);

  torso.add(body, belly, headGroup, leftArm.root, rightArm.root);
  pelvis.add(torso, leftLeg.root, rightLeg.root);
  model.add(pelvis);
  group.add(model);

  const biped: Biped = {
    model,
    pelvis,
    torso,
    head: headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    eyes,
    hipHeight: HIP_HEIGHT,
  };
  const tracker = createMotionTracker(BIPED_STRIDE);
  const motion = tracker.motion;

  // --- Nuvem de fumaça (fora do grupo do modelo: não pisca com os i-frames) ---

  // Tufos em lote: 1 InstancedMesh, matrizes escritas direto no buffer — zero
  // alocação por frame, mesmo padrão de cardInstances.
  const puffs = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.26, 0),
    new THREE.MeshLambertMaterial({
      map: createSmokeTexture(),
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
    SMOKE_PUFF_COUNT,
  );
  puffs.frustumCulled = false;
  puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const puffMatrices = puffs.instanceMatrix.array as Float32Array;
  for (let i = 0; i < SMOKE_PUFF_COUNT; i++) puffMatrices[i * 16 + 15] = 1;

  // Parâmetros fixos por tufo, sorteados uma vez (determinístico, fora da sim).
  const rnd = makeRng(808);
  const puffAngle = new Float32Array(SMOKE_PUFF_COUNT);
  const puffRadiusFrac = new Float32Array(SMOKE_PUFF_COUNT);
  const puffHeight = new Float32Array(SMOKE_PUFF_COUNT);
  const puffScale = new Float32Array(SMOKE_PUFF_COUNT);
  const puffSpin = new Float32Array(SMOKE_PUFF_COUNT);
  for (let i = 0; i < SMOKE_PUFF_COUNT; i++) {
    puffAngle[i] = (i / SMOKE_PUFF_COUNT) * Math.PI * 2;
    puffRadiusFrac[i] = 0.25 + rnd() * 0.7;
    puffHeight[i] = 0.25 + rnd() * 0.9;
    puffScale[i] = 0.7 + rnd() * 0.8;
    // Metade gira para cada lado: redemoinho, não carrossel.
    puffSpin[i] = (0.4 + rnd() * 0.5) * (i % 2 === 0 ? 1 : -1);
  }

  // Anel de borda: A informação de jogo — raio REAL do pulso (stats.abilityRange).
  const rangeRing = new THREE.Mesh(
    new THREE.RingGeometry(0.93, 1, 40),
    new THREE.MeshBasicMaterial({
      color: 0xd8d2c4,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  rangeRing.rotation.x = -Math.PI / 2;
  rangeRing.position.y = 0.05;

  // Anel de choque do pulso: expande do centro até a borda e some.
  const pulseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1, 40),
    new THREE.MeshBasicMaterial({
      color: 0xf5efdd,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  pulseRing.rotation.x = -Math.PI / 2;
  pulseRing.position.y = 0.07;
  pulseRing.visible = false;

  group.add(puffs, rangeRing, pulseRing);

  const rangeRingMaterial = rangeRing.material as THREE.MeshBasicMaterial;
  const pulseRingMaterial = pulseRing.material as THREE.MeshBasicMaterial;

  // Relógio de render da ondulação: segue na pausa (padrão do giro das cartas).
  let swirlTime = 0;

  return {
    group,
    update(world: World, alpha: number, frameDt: number): void {
      swirlTime += frameDt;
      const alive = world.player.state === 'alive';
      tracker.update(world, alpha, frameDt, group, ground);
      applyRootPose(model, motion, 0.13, 0.44);
      const pose = poseBiped(biped, motion, 0.7);

      // Pulso derivado do cooldown (equivale ao smokeFired, ver doc da função).
      const sincePulse = motion.sinceAttack;
      const pulsing = alive && sincePulse >= 0 && sincePulse <= SMOKE_PULSE_SECONDS;
      const kick = pulsing ? 1 - sincePulse / SMOKE_PULSE_SECONDS : 0;
      const windup = alive ? motion.windup : 0;
      const run = Math.min(1, motion.move);

      if (alive) {
        // Espátula empunhada à frente (o braço da mão balança menos).
        pose.rightShoulderX = pose.rightShoulderX * 0.45 - 0.25;
        pose.rightElbow = mix(pose.rightElbow, -1.3, 0.85);

        // SOPRO: dobra para a frente e desce a espátula num golpe.
        if (pulsing) {
          const progress = 1 - kick;
          const whip = 1 - Math.pow(1 - progress, 4);
          const hold = 1 - smoothstep(0.5, 1, progress);
          pose.rightShoulderX = mix(pose.rightShoulderX, mix(-2.8, 0.2, whip), hold);
          pose.rightElbow = mix(pose.rightElbow, mix(-0.3, -0.5, whip), hold);
          pose.leftShoulderZ -= 0.8 * kick;
          pose.torsoPitch += 0.5 * kick * kick;
          pose.headPitch += 0.15 * kick;
        }
        // INSPIRA antes do pulso: verga para trás, espátula no alto.
        if (windup > 0) {
          pose.rightShoulderX = mix(pose.rightShoulderX, -2.8, windup);
          pose.rightElbow = mix(pose.rightElbow, -0.3, windup);
          pose.leftShoulderZ -= 0.7 * windup;
          pose.leftShoulderX = mix(pose.leftShoulderX, 0.5, windup);
          pose.torsoPitch -= 0.28 * windup;
          pose.headPitch -= 0.3 * windup;
        }
      }
      applyBipedUpperBody(biped, motion, pose);

      // Peito estufa na inspiração; bochechas estufam na baforada.
      torso.scale.x *= 1 + 0.1 * windup;
      torso.scale.z *= 1 + 0.14 * windup;
      headGroup.scale.setScalar(1 + 0.4 * kick);

      // Barriga: balança atrasada no passo e quica no sopro e no pouso.
      const jiggle =
        Math.cos(motion.phase * 2 - 0.9) * 0.07 * run +
        kick * Math.cos(sincePulse * 34) * 0.2 +
        motion.land * 0.18;
      belly.position.y = BELLY_Y - jiggle * 0.4;
      belly.scale.set(1 + jiggle * 0.5, 1 - jiggle, 1 + jiggle * 0.6);
      // Chapéu: balança atrasado, levanta na queda, quase voa no dano.
      hat.rotation.z = -Math.sin(motion.phase - 0.8) * 0.09 * run - motion.hurtSpring * 0.3;
      hat.position.y = 0.16 * motion.air * Math.max(0, -motion.rise) + 0.1 * motion.hurtKick;

      applyInvulnBlink(world, model);

      const range = world.stats.abilityRange;

      // Borda = raio real; morto não promete alcance de nada.
      rangeRing.visible = alive;
      rangeRing.scale.setScalar(range);
      rangeRingMaterial.opacity = 0.3 + 0.45 * kick;

      pulseRing.visible = pulsing;
      if (pulsing) {
        const progress = 1 - kick;
        pulseRing.scale.setScalar(range * (0.3 + 0.7 * progress));
        pulseRingMaterial.opacity = 0.75 * (1 - progress);
      }

      // Tufos: redemoinho SEMPRE dentro do raio real (a nuvem não pode sugerir
      // alcance que o pulso não tem; a folga de 0,55 u cobre o raio do tufo).
      const reach = range - 0.55;
      for (let i = 0; i < SMOKE_PUFF_COUNT; i++) {
        const offset = i * 16;
        const angle = puffAngle[i]! + swirlTime * puffSpin[i]!;
        const radius = puffRadiusFrac[i]! * reach;
        const scale =
          puffScale[i]! * (1 + 0.1 * Math.sin(swirlTime * 3 + i)) * (1 + 0.45 * kick);
        puffMatrices[offset] = scale;
        puffMatrices[offset + 5] = scale;
        puffMatrices[offset + 10] = scale;
        puffMatrices[offset + 12] = Math.cos(angle) * radius;
        puffMatrices[offset + 13] = puffHeight[i]! + Math.sin(swirlTime * 2 + i * 1.7) * 0.08;
        puffMatrices[offset + 14] = Math.sin(angle) * radius;
      }
      puffs.instanceMatrix.needsUpdate = true;
    },
  };
}
