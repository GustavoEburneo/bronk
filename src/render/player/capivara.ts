import * as THREE from 'three';
import { mix } from '../../core/math';
import type { World } from '../../sim/world';
import {
  createBleachedHairTexture,
  createFurTexture,
  createGoldChainTexture,
  createMedalTexture,
  makeRng,
} from '../jankTextures';
import { createLoft } from '../loft';
import { EnemyState } from '../../sim/enemyState';
import type { GroundHeightFn } from '../terrain';
import { applyEyes, applyRootPose, createMotionTracker } from '../playerAnim';
import type { PlayerView } from '../playerView';
import {
  LEFT_LID,
  PLAYER_BODY_NAME,
  RIGHT_LID,
  applyInvulnBlink,
  createDroopyEye,
  createEyeWhiteMaterial,
  snapped,
} from './shared';
import { EYE_BLACK_HEX } from '../palette';

/**
 * Janela do leque da mordida (s) — longa o bastante para o ataque ser LIDO.
 * Precisa ficar abaixo do piso de recarga (0,35 s).
 */
const BITE_FLASH_SECONDS = 0.26;

/** Passada por unidade de chão (rad/u): quadrúpede troteia mais miúdo. */
const CAPIVARA_STRIDE = 2.5;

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
export function createCapivaraView(ground: GroundHeightFn): PlayerView {
  const group = new THREE.Group();

  const bodyFur = snapped({ map: createFurTexture('body'), flatShading: true });
  const headFur = snapped({ map: createFurTexture('head'), flatShading: true });
  const legFur = snapped({ map: createFurTexture('plain'), flatShading: true });
  const darkMaterial = snapped({ color: 0x4a2c1a, flatShading: true });
  const noseMaterial = snapped({ color: 0x4a2a1c });
  const whiteMaterial = createEyeWhiteMaterial();
  const blackMaterial = snapped({ color: EYE_BLACK_HEX });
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
  const leftEye = createDroopyEye(0.11, LEFT_LID, whiteMaterial);
  leftEye.position.set(-0.25, 0.19, 0.16);
  const rightEye = createDroopyEye(0.155, RIGHT_LID, whiteMaterial);
  rightEye.position.set(0.26, 0.21, 0.12);
  const pupilGeometry = new THREE.SphereGeometry(0.038, 6, 4);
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
