import * as THREE from 'three';
import type { World } from '../sim/world';
import { isSimBlocked } from '../sim/world';
import type { CharacterDef } from '../data/characters';
import {
  createBleachedHairTexture,
  createEnvelopeTexture,
  createFurTexture,
  createGoldChainTexture,
  createMedalTexture,
  createSmokeTexture,
  makeRng,
} from './jankTextures';
import type { LoftSection } from './loft';
import { createLoft } from './loft';
import {
  createApronBellyTexture,
  createCarameloTexture,
  createCarteiroCapTexture,
  createCarteiroHeadTexture,
  createCarteiroShirtTexture,
  createDishTowelTexture,
  createFloralShortsTexture,
  createMailBagTexture,
  createMeatTexture,
  createNeckClothTexture,
  createSockTexture,
  createStrawTexture,
  createTiozaoHeadTexture,
  createTiozaoTorsoTexture,
} from './playerTextures';
import { applyVertexSnap } from './retro';
import { EnemyState } from '../sim/enemyState';
import type { GroundHeightFn } from './terrain';
import type { Biped, Limb } from './playerAnim';
import {
  applyBipedUpperBody,
  applyEyes,
  applyRootPose,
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

/**
 * Loft EM PÉ (tronco, quadril, bolsa): as seções sobem pelo Y em vez de irem
 * pelo Z. Em cada seção, `z` é a ALTURA, `w` a largura (X), `h` a profundidade
 * e `y` empurra o centro para as COSTAS. UV: u=0 lado +X, 0,25 costas, 0,5
 * lado -X, 0,75 frente; v sobe da primeira à última seção.
 */
function createUprightLoft(
  sections: readonly LoftSection[],
  sides: number,
  squareness: number,
): THREE.BufferGeometry {
  const geometry = createLoft(sections, sides, squareness);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/**
 * Membro de dois segmentos AFUNILADOS (mesmo contrato do `createLimb` do
 * playerAnim, que só faz caixas): canela fina, coxa grossa. `radii` = topo e
 * base do segmento de cima, topo e base do de baixo.
 */
function createTaperLimb(
  upperLength: number,
  lowerLength: number,
  radii: readonly [number, number, number, number],
  upperMaterial: THREE.Material,
  lowerMaterial: THREE.Material,
  tip: THREE.Object3D | null,
): Limb {
  const root = new THREE.Group();
  const upperGeometry = new THREE.CylinderGeometry(radii[0], radii[1], upperLength, 6);
  upperGeometry.translate(0, -upperLength / 2, 0);
  root.add(new THREE.Mesh(upperGeometry, upperMaterial));

  const joint = new THREE.Group();
  joint.position.y = -upperLength;
  const lowerGeometry = new THREE.CylinderGeometry(radii[2], radii[3], lowerLength, 6);
  lowerGeometry.translate(0, -lowerLength / 2, 0);
  joint.add(new THREE.Mesh(lowerGeometry, lowerMaterial));
  if (tip !== null) {
    tip.position.y -= lowerLength;
    joint.add(tip);
  }
  root.add(joint);
  return { root, joint };
}

/** Caixa com o pivô numa das pontas (o que pendura e balança gira na base). */
function hangingBox(
  width: number,
  length: number,
  depth: number,
  material: THREE.Material,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(width, length, depth);
  geometry.translate(0, -length / 2, 0);
  return new THREE.Mesh(geometry, material);
}

/**
 * Carteiro DE QUEBRADA (arte refeita em 2026-12-07, mesmo passe da capivara):
 * magrelo comprido de cabeção, camisa azul-piscina ensopada de suor, bermuda,
 * um meião no joelho e o outro arriado. As assinaturas que a câmera de costas
 * lê: o BONÉ amarelo-ovo de aba enorme com o PANO DE NUCA esvoaçando, a BOLSA
 * de lona laranja estourando de cartas (maior que o tronco) e o VIRA-LATA
 * CARAMELO cravado no fundilho da bermuda, que voa feito bandeira na corrida.
 * Corre com joelho e cotovelo, torcendo os ombros; o ARREMESSO é de lançador:
 * o braço arma atrás da cabeça com a carta na mão, chicoteia para a frente e o
 * corpo acompanha. Sem anel de alcance: o feedback é a própria carta em voo.
 */
function createCarteiroView(ground: GroundHeightFn): PlayerView {
  const group = new THREE.Group();

  const shirtMaterial = snapped({ map: createCarteiroShirtTexture(), flatShading: true });
  const sleeveMaterial = snapped({ color: 0x2f9df0, flatShading: true });
  const skinMaterial = snapped({ color: 0xcf8a55, flatShading: true });
  const headMaterial = snapped({ map: createCarteiroHeadTexture(), flatShading: true });
  // Nariz e orelhas de abano queimados de sol.
  const burnMaterial = snapped({ color: 0xee5a3c, emissive: 0x3a0d06, flatShading: true });
  // Emissivo: boné, pano, cartas e meião são o que lê no entardecer.
  const capMaterial = snapped({
    map: createCarteiroCapTexture(),
    emissive: 0x5a4600,
    flatShading: true,
  });
  const brimMaterial = snapped({ color: 0xffd21f, emissive: 0x5a4600 });
  const capBlueMaterial = snapped({ color: 0x1668b8 });
  const clothMaterial = snapped({ map: createNeckClothTexture(), emissive: 0x4a4636 });
  const bagMaterial = snapped({ map: createMailBagTexture(), emissive: 0x3a1e00, flatShading: true });
  const leatherMaterial = snapped({ color: 0xa8500a });
  const bagInsideMaterial = snapped({ color: 0x3a1c08 });
  const letterMaterial = snapped({ map: createEnvelopeTexture(), emissive: 0x6a6452 });
  const shortsMaterial = snapped({ color: 0xdcc27c, flatShading: true });
  const sockMaterial = snapped({
    map: createSockTexture('#2f9df0', '#ffd21f'),
    emissive: 0x3c3a32,
    flatShading: true,
  });
  const sockPlainMaterial = snapped({ color: 0xfbf7ea, emissive: 0x3c3a32, flatShading: true });
  const sneakerMaterial = snapped({ color: 0xe0382c, emissive: 0x2a0806 });
  const whiteMaterial = snapped({ color: 0xf4f0e6 });
  const blackMaterial = snapped({ color: 0x141414 });
  const mouthMaterial = snapped({ color: 0x5a1820 });
  const dogMaterial = snapped({ map: createCarameloTexture(), emissive: 0x3a2204, flatShading: true });
  const dogPlainMaterial = snapped({ color: 0xf2a93a, emissive: 0x3a2204, flatShading: true });
  const dogDarkMaterial = snapped({ color: 0x7a4514, flatShading: true });
  const dogCreamMaterial = snapped({ color: 0xfbe2ae, emissive: 0x3a3020 });

  const HIP_HEIGHT = 0.58;
  const model = new THREE.Group();
  model.rotation.order = 'YXZ';
  const pelvis = new THREE.Group();
  pelvis.position.y = HIP_HEIGHT;
  const torso = new THREE.Group();

  // Tronco magrelo: cintura fina, ombro largo e caído para trás (corcunda de
  // quem carrega bolsa). O mesh do corpo leva o nome do contrato do harness.
  const body = new THREE.Mesh(
    createUprightLoft(
      [
        { z: -0.06, w: 0.46, h: 0.32, y: 0.0 },
        { z: 0.06, w: 0.42, h: 0.29, y: 0.0 },
        { z: 0.28, w: 0.36, h: 0.25, y: 0.01 },
        { z: 0.5, w: 0.56, h: 0.3, y: 0.04 },
        { z: 0.62, w: 0.3, h: 0.22, y: 0.04 },
      ],
      8,
      0.75,
    ),
    shirtMaterial,
  );
  body.name = PLAYER_BODY_NAME;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.14, 6), skinMaterial);
  neck.position.set(0, 0.67, 0.03);

  // Bermuda: o quadril (na pelve) e uma barra larga em cada coxa.
  const hips = new THREE.Mesh(
    createUprightLoft(
      [
        { z: -0.16, w: 0.42, h: 0.3, y: 0.0 },
        { z: -0.04, w: 0.48, h: 0.34, y: 0.01 },
        { z: 0.06, w: 0.42, h: 0.3, y: 0.0 },
      ],
      8,
      0.8,
    ),
    shortsMaterial,
  );

  // Cabeção de focinho: nariz comprido queimado, bigodinho, dente faltando.
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.97, 0.03);
  const head = new THREE.Mesh(
    createLoft(
      [
        { z: -0.27, w: 0.3, h: 0.34, y: 0.0 },
        { z: -0.15, w: 0.5, h: 0.5, y: 0.02 },
        { z: 0.1, w: 0.54, h: 0.52, y: 0.0 },
        { z: 0.25, w: 0.44, h: 0.46, y: -0.02 },
      ],
      8,
      0.7,
    ),
    headMaterial,
  );
  const noseGeometry = new THREE.ConeGeometry(0.075, 0.3, 5);
  noseGeometry.rotateX(Math.PI / 2);
  const nose = new THREE.Mesh(noseGeometry, burnMaterial);
  nose.position.set(0.02, -0.05, 0.36);
  nose.rotation.set(0.25, 0.12, 0);
  const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.04), blackMaterial);
  mustache.position.set(0.01, -0.125, 0.25);
  mustache.rotation.z = 0.1;
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.03), mouthMaterial);
  mouth.position.set(0.02, -0.19, 0.235);
  mouth.rotation.z = 0.12;
  const toothGeometry = new THREE.BoxGeometry(0.055, 0.06, 0.03);
  const leftTooth = new THREE.Mesh(toothGeometry, whiteMaterial);
  leftTooth.position.set(-0.03, -0.17, 0.25);
  leftTooth.rotation.z = 0.2;
  const rightTooth = new THREE.Mesh(toothGeometry, whiteMaterial);
  rightTooth.position.set(0.09, -0.165, 0.25);
  rightTooth.rotation.z = -0.1;
  // Orelhas de abano, vermelhas de sol: de costas, saem dos dois lados do boné.
  const earGeometry = new THREE.BoxGeometry(0.06, 0.2, 0.15);
  const leftEar = new THREE.Mesh(earGeometry, burnMaterial);
  leftEar.position.set(-0.3, -0.03, -0.03);
  leftEar.rotation.set(0, 0.6, -0.15);
  const rightEar = new THREE.Mesh(earGeometry, burnMaterial);
  rightEar.position.set(0.3, -0.01, -0.03);
  rightEar.rotation.set(0, -0.6, 0.15);
  // Olhos esbugalhados de tamanhos diferentes (regra de ouro do tosco).
  const eyes = addBipedEyes(
    headGroup,
    whiteMaterial,
    blackMaterial,
    { radius: 0.1, x: -0.14, y: 0.06, z: 0.2 },
    { radius: 0.15, x: 0.16, y: 0.09, z: 0.18 },
  );

  // BONÉ num grupo próprio: sacode no passo e descola da cabeça na queda.
  const cap = new THREE.Group();
  const crownGeometry = new THREE.SphereGeometry(0.31, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2);
  crownGeometry.scale(1, 0.78, 1.04);
  const capCrown = new THREE.Mesh(crownGeometry, capMaterial);
  capCrown.position.set(0, 0.13, -0.01);
  // Aba de vinte centímetros, torta.
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.035, 0.4), brimMaterial);
  capBrim.position.set(0, 0.17, 0.44);
  capBrim.rotation.set(0.1, 0, 0.05);
  const capButton = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 0.07), capBlueMaterial);
  capButton.position.set(0, 0.375, -0.01);
  // PANO DE NUCA: dois gomos pendurados na carneira de trás (chicoteiam).
  const clothUpper = new THREE.Group();
  clothUpper.position.set(0, 0.14, -0.31);
  const clothLower = new THREE.Group();
  clothLower.position.y = -0.15;
  clothLower.add(hangingBox(0.4, 0.2, 0.02, clothMaterial));
  clothUpper.add(hangingBox(0.36, 0.15, 0.02, clothMaterial), clothLower);
  cap.add(capCrown, capBrim, capButton, clothUpper);
  const CAP_TILT = 0.12; // boné torto de propósito
  headGroup.add(head, nose, mustache, mouth, leftTooth, rightTooth, leftEar, rightEar, cap);

  // BOLSA maior que o tronco, pendurada no quadril de trás: o pivô é a argola
  // da alça (balança dali), a boca vai aberta com as cartas sobrando.
  const bagGroup = new THREE.Group();
  const BAG_Y = 0.3;
  bagGroup.position.set(-0.3, BAG_Y, -0.08);
  const BAG_LEAN = -0.14;
  const bag = new THREE.Mesh(
    createUprightLoft(
      [
        { z: -0.52, w: 0.26, h: 0.4, y: 0.0 },
        { z: -0.44, w: 0.38, h: 0.58, y: 0.0 },
        { z: -0.2, w: 0.42, h: 0.62, y: 0.0 },
        { z: -0.03, w: 0.32, h: 0.54, y: 0.0 },
      ],
      8,
      0.7,
    ),
    bagMaterial,
  );
  bag.position.x = -0.1;
  const bagInside = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.44), bagInsideMaterial);
  bagInside.position.set(-0.1, -0.022, 0);
  // Aba aberta, caída para fora.
  const bagFlap = new THREE.Group();
  bagFlap.position.set(-0.27, -0.04, 0);
  bagFlap.add(hangingBox(0.03, 0.3, 0.5, leatherMaterial));
  const FLAP_REST = -0.3;
  // Cartas sobrando pela boca, em leque torto (as faces viradas para a câmera).
  const letters: THREE.Mesh[] = [];
  const letterTilt: number[] = [];
  const letterRise: number[] = [];
  const letterRng = makeRng(1717);
  const letterGeometry = new THREE.BoxGeometry(0.26, 0.19, 0.015);
  for (let i = 0; i < 7; i++) {
    const letter = new THREE.Mesh(letterGeometry, letterMaterial);
    const rise = 0.03 + letterRng() * 0.1;
    letter.position.set(-0.1 + (letterRng() - 0.5) * 0.08, rise, -0.2 + i * 0.066);
    const tilt = (letterRng() - 0.5) * 0.9;
    letter.rotation.set((letterRng() - 0.5) * 0.5, (letterRng() - 0.5) * 0.7, tilt);
    letters.push(letter);
    letterTilt.push(tilt);
    letterRise.push(rise);
  }
  bagGroup.add(bag, bagInside, bagFlap, ...letters);
  // Uma carta que ESCAPA da bolsa na corrida e fica para trás, rodopiando
  // (ciclo fechado na fase da passada: para junto com o boneco).
  const looseLetter = new THREE.Mesh(letterGeometry, letterMaterial);
  looseLetter.visible = false;
  // Alça atravessada: argola achatada do ombro direito ao quadril esquerdo.
  const strapGeometry = new THREE.TorusGeometry(0.3, 0.028, 4, 10);
  strapGeometry.rotateY(Math.PI / 2);
  strapGeometry.scale(1.6, 1, 0.62);
  const strap = new THREE.Mesh(strapGeometry, leatherMaterial);
  strap.position.set(-0.05, 0.43, 0.02);
  strap.rotation.z = -1.03;

  const makeHand = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), skinMaterial);
  const ARM_RADII = [0.085, 0.07, 0.055, 0.045] as const;
  const leftArm = createTaperLimb(0.26, 0.26, ARM_RADII, sleeveMaterial, skinMaterial, makeHand());
  leftArm.root.position.set(-0.3, 0.54, 0.03);
  const rightArm = createTaperLimb(0.26, 0.26, ARM_RADII, sleeveMaterial, skinMaterial, makeHand());
  rightArm.root.position.set(0.3, 0.54, 0.03);
  // A carta na mão: só aparece enquanto o braço arma o arremesso.
  const handCard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.02), letterMaterial);
  handCard.position.set(0, -0.36, 0.05);
  handCard.visible = false;
  rightArm.joint.add(handCard);

  // Tênis vermelho encardido de sola branca.
  const makeSneaker = (): THREE.Group => {
    const sneaker = new THREE.Group();
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.36), whiteMaterial);
    sole.position.set(0, 0.025, 0.07);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.3), sneakerMaterial);
    upper.position.set(0, 0.09, 0.05);
    sneaker.add(sole, upper);
    return sneaker;
  };
  const shortsLegGeometry = new THREE.CylinderGeometry(0.1, 0.13, 0.2, 6);
  shortsLegGeometry.translate(0, -0.08, 0);
  // Perna esquerda: o meião ARRIOU e embolou no tornozelo.
  const leftLeg = createTaperLimb(0.29, 0.29, [0.075, 0.06, 0.055, 0.045], skinMaterial, skinMaterial, makeSneaker());
  leftLeg.root.position.set(-0.13, 0, 0);
  const slumpedSock = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.1, 6), sockPlainMaterial);
  slumpedSock.position.y = -0.23;
  leftLeg.joint.add(slumpedSock);
  // Perna direita: meião esticado até o joelho.
  const rightLeg = createTaperLimb(0.29, 0.29, [0.075, 0.06, 0.075, 0.06], skinMaterial, sockMaterial, makeSneaker());
  rightLeg.root.position.set(0.13, 0, 0);
  leftLeg.root.add(new THREE.Mesh(shortsLegGeometry, shortsMaterial));
  rightLeg.root.add(new THREE.Mesh(shortsLegGeometry, shortsMaterial));

  // VIRA-LATA CARAMELO cravado no fundilho: o pivô é a BOCA (ele gira dali);
  // o corpo vai para trás (-Z). Parado, pendura; na corrida, voa.
  const dog = new THREE.Group();
  dog.position.set(0.03, -0.04, -0.17);
  dog.scale.setScalar(1.15);
  const DOG_REST = -1.0;
  const dogBody = new THREE.Mesh(
    createLoft(
      [
        { z: -0.52, w: 0.12, h: 0.12, y: 0.02 },
        { z: -0.44, w: 0.25, h: 0.23, y: 0.0 },
        { z: -0.27, w: 0.28, h: 0.26, y: -0.01 },
        { z: -0.13, w: 0.2, h: 0.2, y: 0.0 },
      ],
      6,
      0.8,
    ),
    dogMaterial,
  );
  const dogHead = new THREE.Mesh(
    createLoft(
      [
        { z: -0.19, w: 0.2, h: 0.2, y: 0.01 },
        { z: -0.11, w: 0.3, h: 0.26, y: 0.03 },
        { z: -0.03, w: 0.25, h: 0.21, y: 0.02 },
      ],
      6,
      0.75,
    ),
    dogPlainMaterial,
  );
  const dogSnout = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.11, 0.1), dogCreamMaterial);
  dogSnout.position.set(0, 0, 0.01);
  // Olhos esbugalhados desiguais também no cachorro (regra da casa).
  const dogLeftEye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), whiteMaterial);
  dogLeftEye.position.set(-0.09, 0.14, -0.08);
  const dogRightEye = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 4), whiteMaterial);
  dogRightEye.position.set(0.1, 0.15, -0.07);
  const dogPupilGeometry = new THREE.SphereGeometry(0.03, 5, 3);
  const dogLeftPupil = new THREE.Mesh(dogPupilGeometry, blackMaterial);
  dogLeftPupil.position.set(-0.09, 0.175, -0.05);
  const dogRightPupil = new THREE.Mesh(dogPupilGeometry, blackMaterial);
  dogRightPupil.position.set(0.11, 0.2, -0.03);
  // Orelhas com pivô na base: uma em pé, uma caída.
  const dogEarGeometry = new THREE.BoxGeometry(0.1, 0.15, 0.03);
  dogEarGeometry.translate(0, 0.075, 0);
  const dogLeftEar = new THREE.Mesh(dogEarGeometry, dogDarkMaterial);
  dogLeftEar.position.set(-0.13, 0.1, -0.15);
  const dogRightEar = new THREE.Mesh(dogEarGeometry, dogDarkMaterial);
  dogRightEar.position.set(0.13, 0.1, -0.15);
  const dogTailGeometry = new THREE.BoxGeometry(0.045, 0.22, 0.045);
  dogTailGeometry.translate(0, 0.11, 0);
  const dogTail = new THREE.Mesh(dogTailGeometry, dogPlainMaterial);
  dogTail.position.set(0, 0.07, -0.5);
  const dogLegGeometry = new THREE.CylinderGeometry(0.04, 0.03, 0.17, 5);
  dogLegGeometry.translate(0, -0.085, 0);
  const dogPawGeometry = new THREE.BoxGeometry(0.07, 0.04, 0.08);
  dogPawGeometry.translate(0, -0.18, 0.01);
  const dogLegs: THREE.Mesh[] = [];
  for (const [x, z] of [
    [-0.09, -0.2],
    [0.09, -0.2],
    [-0.09, -0.42],
    [0.09, -0.42],
  ] as const) {
    const leg = new THREE.Mesh(dogLegGeometry, dogPlainMaterial);
    leg.add(new THREE.Mesh(dogPawGeometry, dogCreamMaterial));
    leg.position.set(x, -0.08, z);
    dogLegs.push(leg);
  }
  dog.add(
    dogBody,
    dogHead,
    dogSnout,
    dogLeftEye,
    dogRightEye,
    dogLeftPupil,
    dogRightPupil,
    dogLeftEar,
    dogRightEar,
    dogTail,
    ...dogLegs,
  );

  torso.add(body, neck, headGroup, bagGroup, strap, leftArm.root, rightArm.root);
  pelvis.add(torso, hips, dog, leftLeg.root, rightLeg.root);
  model.add(pelvis, looseLetter);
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

  // Molas das peças penduradas (tempo de FRAME: seguem vivas na pausa, como a
  // respiração). Estado escalar — nada é alocado no update.
  let bagSwing = 0;
  let bagSwingVel = 0;
  let clothSway = 0;
  let clothSwayVel = 0;
  let dogSwing = DOG_REST;
  let dogSwingVel = 0;

  return {
    group,
    update(world: World, alpha: number, frameDt: number): void {
      const alive = world.player.state === 'alive';
      tracker.update(world, alpha, frameDt, group, ground);
      applyRootPose(model, motion, 0.16, 0.42);
      const pose = poseBiped(biped, motion, 0.85);

      const run = Math.min(1, motion.move);
      const idle = 1 - run;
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

      const air = motion.air;
      const dash = motion.dash;
      const crouch = Math.max(0, motion.land);
      const falling = air * Math.max(0, -motion.rise);
      const sway = Math.sin(motion.phase - 0.7);
      // Morto: tudo que pendura despenca (a bolsa esparrama as cartas).
      const spill = Math.min(1, motion.deadTime * 3);
      // Molas (passo fixo limitado: frame longo não explode a integração).
      const step = Math.min(frameDt, 1 / 30);

      // BOLSA: balança atrasada em relação ao passo, sobe na queda do pulo,
      // fica para trás na esquiva, bate no pouso e incha no arremesso.
      const bagTarget =
        -sway * 0.34 * run + 0.6 * falling - 0.4 * dash + 0.35 * crouch - 0.5 * motion.hurtSpring;
      bagSwingVel += ((bagTarget - bagSwing) * 90 - bagSwingVel * 7) * step;
      bagSwing += bagSwingVel * step;
      bagGroup.rotation.set(
        Math.max(-0.9, Math.min(0.9, bagSwing)),
        0,
        BAG_LEAN - 0.3 * falling - 0.25 * motion.hurtKick + motion.turn * 0.3,
      );
      bagGroup.position.y = BAG_Y + Math.cos(motion.phase * 2 - 0.7) * 0.03 * run;
      bagGroup.scale.setScalar(bagScale);
      bagFlap.rotation.z = FLAP_REST - Math.abs(bagSwing) * 0.9 - 0.7 * falling - 0.6 * (bagScale - 1);
      // Cartas: chacoalham no passo, pulam para fora no arremesso e no susto.
      const pop = (bagScale - 1) * 0.5 + 0.12 * falling + 0.1 * motion.hurtKick;
      for (let i = 0; i < letters.length; i++) {
        const letter = letters[i]!;
        letter.rotation.z =
          letterTilt[i]! + Math.sin(motion.phase * 2 + i * 1.3) * 0.16 * run + bagSwing * 0.5 + spill * (i - 3) * 0.4;
        letter.position.y =
          letterRise[i]! + pop * (0.6 + 0.2 * (i % 3)) + Math.abs(Math.sin(motion.phase + i)) * 0.03 * run;
      }

      // Carta escapando: sai da boca da bolsa, sobe um tico, cai e some lá atrás.
      const escaping = alive && run > 0.5 && air < 0.3;
      looseLetter.visible = escaping;
      if (escaping) {
        const flight = (motion.phase * 0.07) % 1;
        const fade = flight > 0.8 ? (1 - flight) / 0.2 : Math.min(1, flight * 8);
        looseLetter.position.set(
          -0.42 - Math.sin(flight * 9) * 0.22,
          0.95 + Math.sin(flight * Math.PI) * 0.3 - flight * 0.85,
          -0.15 - flight * 1.7,
        );
        looseLetter.rotation.set(flight * 11, flight * 5, flight * 8);
        looseLetter.scale.setScalar(fade);
      }

      // BONÉ: sacode no passo, levanta na queda, quase voa no dano.
      cap.rotation.z = CAP_TILT - sway * 0.06 * run - motion.hurtSpring * 0.3;
      cap.position.y = 0.14 * falling + 0.1 * motion.hurtKick;
      // PANO DE NUCA: estende para trás com a velocidade, sobe na queda,
      // chicoteia no dano — sempre atrasado, com a ponta tremulando.
      const clothTarget =
        0.12 + 0.95 * run + 0.5 * dash + 1.3 * falling - 0.25 * air * Math.max(0, motion.rise) - 0.7 * motion.hurtSpring;
      clothSwayVel += ((clothTarget - clothSway) * 120 - clothSwayVel * 9) * step;
      clothSway += clothSwayVel * step;
      const flutter = Math.sin(motion.clock * 17) * 0.1 * run + Math.sin(motion.clock * 1.9) * 0.04 * idle;
      clothUpper.rotation.set(Math.max(-0.1, clothSway * 0.75), 0, -motion.turn * 0.4);
      clothLower.rotation.x = clothSway * 0.5 + clothSwayVel * 0.03 + flutter;

      // CACHORRO: pendurado pela boca. Parado, pende e sacode a presa; na
      // corrida, estica para trás feito bandeira; na queda, sobe; no pouso,
      // bate nas pernas. O rabo abana sempre — para ele é brincadeira.
      const dogTarget =
        DOG_REST + 1.05 * run + 0.35 * dash + 1.0 * falling - 0.3 * air * Math.max(0, motion.rise) -
        0.4 * crouch + 0.5 * motion.hurtSpring;
      dogSwingVel += ((dogTarget - dogSwing) * 70 - dogSwingVel * 6) * step;
      dogSwing += dogSwingVel * step;
      const tug = Math.sin(motion.clock * 13) * 0.14 * idle * (1 - air);
      dog.rotation.set(
        Math.max(-1.35, Math.min(0.7, dogSwing)),
        Math.sin(motion.phase - 1.1) * 0.4 * run - motion.turn * 0.7 + tug,
        Math.sin(motion.phase * 2) * 0.16 * run + tug * 1.5,
      );
      dogTail.rotation.set(-0.7, 0, Math.sin(motion.clock * 19) * 0.6);
      const earLag = Math.max(-1, Math.min(1, dogSwingVel * 0.12));
      dogLeftEar.rotation.set(-0.5 - 0.6 * run + earLag, 0, 0.5);
      dogRightEar.rotation.set(-1.9 - 0.3 * run + earLag, 0, -0.3);
      for (let i = 0; i < dogLegs.length; i++) {
        dogLegs[i]!.rotation.x =
          Math.sin(motion.clock * 15 + i * 1.7) * (0.25 + 0.45 * run) + (i < 2 ? 0.5 : -0.5) * run;
      }

      applyInvulnBlink(world, model);
    },
  };
}

/**
 * Churrasqueiro DE LAJE (arte refeita em 2026-12-07, mesmo passe da capivara):
 * tiozão em barril, SEM CAMISA, com o bronzeado de regata (ombro e braço cor
 * de camarão, o resto branco-leite), bermuda de tactel florida e chinelo com
 * meia. As assinaturas que a câmera de costas lê: CHAPÉU DE PALHA desfiado de
 * fita vermelha, o ESPETÃO de picanha erguido feito tocha, o PANO DE PRATO
 * xadrez no ombro e, nas costas brancas, a tatuagem "MÃE", o tapa estalado e o
 * laço do avental. De frente: avental "BEIJE O CHEFE" esticado na barriga (que
 * balança no passo), bigodão e olhos esbugalhados desiguais. A habilidade é
 * lida pelo CORPO e pela NUVEM:
 *
 * - Antes do pulso ele INSPIRA: verga para trás, estufa o peito e ergue o
 *   espeto; no disparo SOPRA: dobra para a frente, bochechas estufadas, e
 *   desce o espeto num golpe.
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

  const torsoMaterial = snapped({ map: createTiozaoTorsoTexture(), emissive: 0x2a1c12, flatShading: true });
  const skinMaterial = snapped({ color: 0xe9643c, emissive: 0x2a0c04, flatShading: true });
  const headMaterial = snapped({ map: createTiozaoHeadTexture(), emissive: 0x2a0c04, flatShading: true });
  const noseMaterial = snapped({ color: 0xd9302a, emissive: 0x4a0806, flatShading: true });
  // Emissivo: avental, palha, pano e gordura são o que lê no entardecer.
  const bellyMaterial = snapped({ map: createApronBellyTexture(), emissive: 0x3a3628, flatShading: true });
  const apronMaterial = snapped({ color: 0xfff3d6, emissive: 0x3a3628 });
  const shortsMaterial = snapped({ map: createFloralShortsTexture(), emissive: 0x04302a, flatShading: true });
  const strawMaterial = snapped({ map: createStrawTexture(), emissive: 0x5a4a14, flatShading: true });
  const bandMaterial = snapped({ color: 0xe8242c, emissive: 0x3a0606, flatShading: true });
  const towelMaterial = snapped({ map: createDishTowelTexture(), emissive: 0x4a4438 });
  const meatMaterial = snapped({ map: createMeatTexture(), emissive: 0x4a1606 });
  const fatMaterial = snapped({ color: 0xffe08a, emissive: 0x5a4a14 });
  const sausageMaterial = snapped({ color: 0xf0622a, emissive: 0x4a1404, flatShading: true });
  const sockMaterial = snapped({ color: 0xfbf7ea, emissive: 0x3c3a32, flatShading: true });
  const slideMaterial = snapped({ color: 0x1b57d6, emissive: 0x04103a });
  const hairMaterial = snapped({ color: 0x4a4744 });
  const whiteMaterial = snapped({ color: 0xf4f0e6 });
  const blackMaterial = snapped({ color: 0x141414 });
  const woodMaterial = snapped({ color: 0x6b4423 });
  const metalMaterial = snapped({ color: 0xc8ccd2, emissive: 0x2a2c30 });

  const HIP_HEIGHT = 0.46;
  const model = new THREE.Group();
  model.rotation.order = 'YXZ';
  const pelvis = new THREE.Group();
  pelvis.position.y = HIP_HEIGHT;
  const torso = new THREE.Group();

  // Tronco em barril: largo na cintura, ombro redondo, cangote grosso. O mesh
  // do corpo leva o nome do contrato do harness.
  const body = new THREE.Mesh(
    createUprightLoft(
      [
        { z: 0.0, w: 0.74, h: 0.56, y: 0.0 },
        { z: 0.14, w: 0.9, h: 0.68, y: -0.02 },
        { z: 0.34, w: 0.88, h: 0.64, y: -0.01 },
        { z: 0.52, w: 0.8, h: 0.48, y: 0.03 },
        { z: 0.63, w: 0.44, h: 0.36, y: 0.04 },
      ],
      10,
      0.8,
    ),
    torsoMaterial,
  );
  body.name = PLAYER_BODY_NAME;

  // Barriga estufando o avental: churrasqueiro prova o próprio tempero.
  const bellyGeometry = new THREE.SphereGeometry(0.35, 8, 6);
  bellyGeometry.scale(1.08, 0.98, 0.9);
  const belly = new THREE.Mesh(bellyGeometry, bellyMaterial);
  const BELLY_Y = 0.2;
  belly.position.set(0, BELLY_Y, 0.2);

  // Bermudão florido: o quadril (na pelve) e uma barra larga em cada coxa.
  const hips = new THREE.Mesh(
    createUprightLoft(
      [
        { z: -0.2, w: 0.62, h: 0.46, y: 0.0 },
        { z: -0.06, w: 0.74, h: 0.56, y: 0.0 },
        { z: 0.06, w: 0.7, h: 0.52, y: 0.0 },
      ],
      8,
      0.8,
    ),
    shortsMaterial,
  );

  // LAÇO DO AVENTAL nas costas: duas alças e duas pontas soltas (balançam).
  const bow = new THREE.Group();
  bow.position.set(0.02, 0.28, -0.34);
  const bowLoopGeometry = new THREE.BoxGeometry(0.16, 0.09, 0.04);
  const bowLeft = new THREE.Mesh(bowLoopGeometry, apronMaterial);
  bowLeft.position.set(-0.1, 0.02, 0);
  bowLeft.rotation.z = -0.35;
  const bowRight = new THREE.Mesh(bowLoopGeometry, apronMaterial);
  bowRight.position.set(0.1, 0.03, 0);
  bowRight.rotation.z = 0.3;
  const bowKnot = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.06), apronMaterial);
  const bowTailLeft = hangingBox(0.05, 0.24, 0.02, apronMaterial);
  const bowTailRight = hangingBox(0.05, 0.18, 0.02, apronMaterial);
  bow.add(bowLeft, bowRight, bowKnot, bowTailLeft, bowTailRight);

  // PANO DE PRATO xadrez no ombro direito: uma ponta curta na frente, o resto
  // descendo pelas costas em dois gomos (chicoteiam).
  const towel = new THREE.Group();
  towel.position.set(0.27, 0.6, 0);
  const towelTop = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.5), towelMaterial);
  towelTop.position.set(0, 0, 0.0);
  towelTop.rotation.z = -0.2;
  const towelFront = hangingBox(0.22, 0.14, 0.02, towelMaterial);
  towelFront.position.set(0, 0, 0.25);
  towelFront.rotation.x = -0.2;
  const towelBack = new THREE.Group();
  towelBack.position.set(0, 0, -0.25);
  const towelTip = new THREE.Group();
  towelTip.position.y = -0.2;
  towelTip.add(hangingBox(0.24, 0.18, 0.02, towelMaterial));
  towelBack.add(hangingBox(0.22, 0.2, 0.02, towelMaterial), towelTip);
  towel.add(towelTop, towelFront, towelBack);

  // Cabeça larga de papada, nariz de pinga e bigodão caído.
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.9, 0.03);
  const head = new THREE.Mesh(
    createLoft(
      [
        { z: -0.25, w: 0.38, h: 0.36, y: 0.0 },
        { z: -0.13, w: 0.58, h: 0.5, y: 0.0 },
        { z: 0.1, w: 0.62, h: 0.52, y: -0.01 },
        { z: 0.25, w: 0.52, h: 0.46, y: -0.03 },
      ],
      8,
      0.7,
    ),
    headMaterial,
  );
  const chinGeometry = new THREE.SphereGeometry(0.2, 6, 4);
  chinGeometry.scale(1.3, 0.6, 1.1);
  const chin = new THREE.Mesh(chinGeometry, skinMaterial);
  chin.position.set(0, -0.25, 0.08);
  // Pneuzinho de nuca: dois rolos embaixo do chapéu.
  const rollGeometry = new THREE.CylinderGeometry(0.06, 0.06, 0.4, 5);
  rollGeometry.rotateZ(Math.PI / 2);
  const napeRollTop = new THREE.Mesh(rollGeometry, skinMaterial);
  napeRollTop.position.set(0, -0.1, -0.24);
  const napeRollBottom = new THREE.Mesh(rollGeometry, skinMaterial);
  napeRollBottom.position.set(0, -0.21, -0.21);
  napeRollBottom.scale.x = 1.15;
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), noseMaterial);
  nose.position.set(-0.02, -0.03, 0.3);
  // Bigodão: duas metades caídas, tortas.
  const mustacheGeometry = new THREE.BoxGeometry(0.2, 0.1, 0.08);
  const mustacheLeft = new THREE.Mesh(mustacheGeometry, hairMaterial);
  mustacheLeft.position.set(-0.1, -0.15, 0.27);
  mustacheLeft.rotation.z = 0.4;
  const mustacheRight = new THREE.Mesh(mustacheGeometry, hairMaterial);
  mustacheRight.position.set(0.09, -0.16, 0.27);
  mustacheRight.rotation.z = -0.5;
  const browGeometry = new THREE.BoxGeometry(0.2, 0.05, 0.05);
  const browLeft = new THREE.Mesh(browGeometry, hairMaterial);
  browLeft.position.set(-0.16, 0.23, 0.27);
  browLeft.rotation.z = -0.3;
  const browRight = new THREE.Mesh(browGeometry, hairMaterial);
  browRight.position.set(0.15, 0.17, 0.28);
  browRight.rotation.z = 0.15;
  const earGeometry = new THREE.BoxGeometry(0.07, 0.17, 0.12);
  const leftEar = new THREE.Mesh(earGeometry, noseMaterial);
  leftEar.position.set(-0.32, -0.02, 0);
  const rightEar = new THREE.Mesh(earGeometry, noseMaterial);
  rightEar.position.set(0.32, 0, 0);
  // Olhos esbugalhados de tamanhos diferentes (regra de ouro do tosco).
  const eyes = addBipedEyes(
    headGroup,
    whiteMaterial,
    blackMaterial,
    { radius: 0.13, x: -0.15, y: 0.09, z: 0.2 },
    { radius: 0.09, x: 0.15, y: 0.06, z: 0.22 },
  );

  // CHAPÉU DE PALHA num grupo próprio: balança atrasado e descola na queda.
  // A aba é ondulada (a altura da borda varia com o ângulo) e desfiada.
  const hat = new THREE.Group();
  const HAT_TILT_X = -0.12;
  const HAT_TILT_Z = -0.14; // chapéu torto de propósito
  const brimGeometry = new THREE.CylinderGeometry(0.5, 0.5, 0.03, 10);
  const brimPositions = brimGeometry.attributes.position!;
  for (let i = 0; i < brimPositions.count; i++) {
    const x = brimPositions.getX(i);
    const z = brimPositions.getZ(i);
    if (x * x + z * z < 0.04) continue;
    const angle = Math.atan2(z, x);
    brimPositions.setY(
      i,
      brimPositions.getY(i) + Math.sin(angle * 3 + 0.7) * 0.05 + Math.sin(angle * 5) * 0.025,
    );
  }
  brimGeometry.computeVertexNormals();
  const hatBrim = new THREE.Mesh(brimGeometry, strawMaterial);
  hatBrim.position.y = 0.24;
  const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.22, 8), strawMaterial);
  hatCrown.position.y = 0.35;
  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.295, 0.08, 8), bandMaterial);
  hatBand.position.y = 0.29;
  hat.add(hatBrim, hatCrown, hatBand);
  const strawRng = makeRng(505);
  const strandGeometry = new THREE.BoxGeometry(0.16, 0.02, 0.025);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + strawRng() * 0.5;
    const strand = new THREE.Mesh(strandGeometry, strawMaterial);
    strand.position.set(Math.cos(angle) * 0.52, 0.24 + (strawRng() - 0.3) * 0.08, Math.sin(angle) * 0.52);
    strand.rotation.set(0, -angle + (strawRng() - 0.5) * 0.9, (strawRng() - 0.5) * 0.8);
    hat.add(strand);
  }
  headGroup.add(
    head,
    chin,
    napeRollTop,
    napeRollBottom,
    nose,
    mustacheLeft,
    mustacheRight,
    browLeft,
    browRight,
    leftEar,
    rightEar,
    hat,
  );

  const makeHand = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 0.15), skinMaterial);
  const ARM_RADII = [0.115, 0.095, 0.09, 0.07] as const;
  const leftArm = createTaperLimb(0.25, 0.24, ARM_RADII, skinMaterial, skinMaterial, makeHand());
  leftArm.root.position.set(-0.45, 0.5, 0.02);
  const rightArm = createTaperLimb(0.25, 0.24, ARM_RADII, skinMaterial, skinMaterial, makeHand());
  rightArm.root.position.set(0.45, 0.5, 0.02);

  // ESPETÃO preso na mão direita, erguido feito tocha (acompanha antebraço e
  // golpe): cabo, vareta e a fila — picanha, linguiça, picanha, pão de alho.
  const skewer = new THREE.Group();
  skewer.position.set(0, -0.3, 0.02);
  skewer.rotation.set(-1.6, 0, 0.8);
  skewer.scale.setScalar(1.3);
  const skewerHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 5), woodMaterial);
  const skewerRod = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.95, 0.025), metalMaterial);
  skewerRod.position.y = -0.52;
  skewer.add(skewerHandle, skewerRod);
  const chunks: THREE.Group[] = [];
  const makePicanha = (y: number, size: number): void => {
    const chunk = new THREE.Group();
    chunk.position.y = y;
    const meat = new THREE.Mesh(new THREE.BoxGeometry(0.22 * size, 0.14 * size, 0.17 * size), meatMaterial);
    const fat = new THREE.Mesh(new THREE.BoxGeometry(0.23 * size, 0.145 * size, 0.035 * size), fatMaterial);
    fat.position.z = -0.095 * size;
    chunk.add(meat, fat);
    chunks.push(chunk);
    skewer.add(chunk);
  };
  makePicanha(-0.32, 1.1);
  const sausage = new THREE.Group();
  sausage.position.y = -0.51;
  const sausageGeometry = new THREE.CylinderGeometry(0.06, 0.06, 0.26, 6);
  sausageGeometry.rotateZ(Math.PI / 2);
  sausage.add(new THREE.Mesh(sausageGeometry, sausageMaterial));
  chunks.push(sausage);
  skewer.add(sausage);
  makePicanha(-0.69, 0.95);
  const garlicBread = new THREE.Group();
  garlicBread.position.y = -0.87;
  garlicBread.add(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.1), fatMaterial));
  chunks.push(garlicBread);
  skewer.add(garlicBread);
  rightArm.joint.add(skewer);

  // Chinelo de tira COM MEIA.
  const makeSlide = (): THREE.Group => {
    const slide = new THREE.Group();
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.36), slideMaterial);
    sole.position.set(0, 0.018, 0.07);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.28), sockMaterial);
    foot.position.set(0, 0.075, 0.06);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.07, 0.11), slideMaterial);
    strap.position.set(0, 0.09, 0.11);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.14, 6), sockMaterial);
    cuff.position.set(0, 0.17, 0);
    slide.add(sole, foot, strap, cuff);
    return slide;
  };
  const LEG_RADII = [0.09, 0.07, 0.065, 0.05] as const;
  const shortsLegGeometry = new THREE.CylinderGeometry(0.13, 0.16, 0.2, 7);
  shortsLegGeometry.translate(0, -0.08, 0);
  const leftLeg = createTaperLimb(0.23, 0.23, LEG_RADII, skinMaterial, skinMaterial, makeSlide());
  leftLeg.root.position.set(-0.18, 0, 0);
  const rightLeg = createTaperLimb(0.23, 0.23, LEG_RADII, skinMaterial, skinMaterial, makeSlide());
  rightLeg.root.position.set(0.18, 0, 0);
  leftLeg.root.add(new THREE.Mesh(shortsLegGeometry, shortsMaterial));
  rightLeg.root.add(new THREE.Mesh(shortsLegGeometry, shortsMaterial));

  torso.add(body, belly, bow, towel, headGroup, leftArm.root, rightArm.root);
  pelvis.add(torso, hips, leftLeg.root, rightLeg.root);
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

  // Molas das peças penduradas (tempo de FRAME: seguem vivas na pausa, como a
  // respiração). Estado escalar — nada é alocado no update.
  let towelSway = 0;
  let towelSwayVel = 0;
  let hatSway = 0;
  let hatSwayVel = 0;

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
        // Espeto empunhado à frente (o braço da mão balança menos).
        pose.rightShoulderX = pose.rightShoulderX * 0.45 - 0.25;
        pose.rightElbow = mix(pose.rightElbow, -1.3, 0.85);

        // SOPRO: dobra para a frente e desce o espeto num golpe.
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
        // INSPIRA antes do pulso: verga para trás, espeto no alto.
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

      const air = motion.air;
      const falling = air * Math.max(0, -motion.rise);
      // Molas (passo fixo limitado: frame longo não explode a integração).
      const step = Math.min(frameDt, 1 / 30);

      // CHAPÉU: balança atrasado, tomba para trás com a velocidade, levanta na
      // queda, quase voa no dano e no sopro.
      const hatTarget = 0.16 * run + 0.3 * motion.dash + 0.4 * falling - 0.45 * motion.hurtSpring - 0.5 * kick;
      hatSwayVel += ((hatTarget - hatSway) * 110 - hatSwayVel * 8) * step;
      hatSway += hatSwayVel * step;
      hat.rotation.set(
        HAT_TILT_X - hatSway,
        0,
        HAT_TILT_Z - Math.sin(motion.phase - 0.8) * 0.09 * run - motion.hurtSpring * 0.3,
      );
      hat.position.y = 0.16 * falling + 0.1 * motion.hurtKick + 0.08 * kick;

      // PANO DE PRATO e pontas do laço: estendem para trás com a velocidade,
      // sobem na queda e chicoteiam no sopro — sempre atrasados.
      const towelTarget =
        0.08 + 0.75 * run + 0.5 * motion.dash + 1.2 * falling + 0.9 * kick - 0.3 * windup - 0.6 * motion.hurtSpring;
      towelSwayVel += ((towelTarget - towelSway) * 100 - towelSwayVel * 8) * step;
      towelSway += towelSwayVel * step;
      const flutter = Math.sin(motion.clock * 15) * 0.1 * run;
      towelBack.rotation.x = Math.max(-0.05, towelSway * 0.8);
      towelTip.rotation.x = towelSway * 0.5 + towelSwayVel * 0.03 + flutter;
      bowTailLeft.rotation.set(Math.max(-0.05, towelSway * 0.9 - flutter), 0, -0.3 - motion.turn * 0.4);
      bowTailRight.rotation.set(Math.max(-0.05, towelSway * 0.7 + flutter), 0, 0.35 - motion.turn * 0.4);

      // ESPETO: as peças giram frouxas na vareta e saltam no golpe.
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;
        chunk.rotation.y = i * 1.1 + Math.sin(motion.phase * 2 + i * 1.9) * 0.35 * run + towelSway * 0.4;
        chunk.scale.setScalar(1 + 0.25 * kick);
      }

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
