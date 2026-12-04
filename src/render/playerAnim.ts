import * as THREE from 'three';
import type { World } from '../sim/world';
import { SIM_DT } from '../data/tables';
import { JUMP_SPEED } from '../sim/systems/playerMovement';
import type { GroundHeightFn } from './terrain';

/**
 * ANIMAÇÃO DO JOGADOR (2026-12-04, ver DECISIONS): o boneco deixou a "onda
 * quadrada" e ganhou movimento contínuo, com cada ação LEGÍVEL — andar,
 * pular, cair, levar dano, esquivar, atacar e morrer têm pose própria.
 *
 * Este módulo extrai, do estado da sim, os SINAIS que as poses consomem
 * (`Motion`) e oferece o esqueleto compartilhado dos bípedes. Regras:
 *
 * - Nada aqui escreve na sim. Sinais com memória (mistura parado↔correndo,
 *   giro suavizado, mola do pouso) vivem no render e andam com o tempo de
 *   FRAME; os que precisam congelar com a sim (tranco de dano, janela do
 *   ataque) derivam de ticks/cooldown.
 * - A fase da passada avança com a DISTÂNCIA percorrida, não com o relógio:
 *   o pé acompanha o chão em qualquer velocidade e para junto com o boneco.
 */
export interface Motion {
  /** 0 parado … 1 na velocidade normal (passa de 1 na esquiva). Suavizado. */
  move: number;
  /** Fase da passada (rad), avança com a distância. */
  phase: number;
  /** Giro do corpo (rad), suavizado até o facing da sim. */
  yaw: number;
  /** Quanto ainda falta girar (rad, com sinal): inclina o corpo na curva. */
  turn: number;
  /** 0 no chão … 1 no ar. Suavizado. */
  air: number;
  /** Velocidade vertical normalizada: +1 saindo do chão, -1 caindo. */
  rise: number;
  /** Mola do pouso: 1 no impacto, oscila e some. */
  land: number;
  /** Tranco de dano: envelope (1 → 0) e mola (com sinal). */
  hurtKick: number;
  hurtSpring: number;
  /** 0 … 1 durante a esquiva. Suavizado. */
  dash: number;
  /** Relógio de frame (s): respiração, olhar, piscada. */
  clock: number;
  /** 1 com os olhos fechados (piscada), senão 0. */
  blink: number;
  /** Segundos desde a morte (tempo de frame — a sim congela no fim da run). */
  deadTime: number;
  /** Preparação do ataque: 0 … 1 nos instantes ANTES de a habilidade disparar. */
  windup: number;
  /** Segundos desde o último disparo da habilidade (grande = faz tempo). */
  sinceAttack: number;
}

/** Janela (s) antes do disparo em que o boneco já arma o golpe. */
const WINDUP_SECONDS = 0.2;
/** Pose de "pronto" enquanto a habilidade espera alvo com a recarga zerada. */
const READY_POSE = 0.35;

export interface MotionTracker {
  readonly motion: Motion;
  /**
   * Posiciona `group` (posição interpolada + relevo + pulo da sim) e atualiza
   * os sinais. Chamar uma vez por frame, antes de posar o boneco.
   */
  update(
    world: World,
    alpha: number,
    frameDt: number,
    group: THREE.Group,
    ground: GroundHeightFn,
  ): void;
}

/** `strideRad`: quantos rad de passada por unidade de chão percorrida. */
export function createMotionTracker(strideRad: number): MotionTracker {
  const motion: Motion = {
    move: 0,
    phase: 0,
    yaw: 0,
    turn: 0,
    air: 0,
    rise: 0,
    land: 0,
    hurtKick: 0,
    hurtSpring: 0,
    dash: 0,
    clock: 0,
    blink: 0,
    deadTime: 0,
    windup: 0,
    sinceAttack: Infinity,
  };
  let first = true;
  let lastX = 0;
  let lastZ = 0;
  let wasAirborne = false;
  let landTime = Infinity;

  return {
    motion,
    update(world, alpha, frameDt, group, ground): void {
      const player = world.player;
      const x = player.prevX + (player.x - player.prevX) * alpha;
      const z = player.prevZ + (player.z - player.prevZ) * alpha;
      const jump = player.prevJumpOffset + (player.jumpOffset - player.prevJumpOffset) * alpha;
      group.position.set(x, ground(x, z) + jump, z);

      motion.clock += frameDt;
      // Pisca a cada ~3,4 s (e uma piscada dupla de vez em quando).
      const blinkPhase = motion.clock % 3.4;
      motion.blink = blinkPhase > 3.27 || (blinkPhase > 1.6 && blinkPhase < 1.69) ? 1 : 0;

      const targetYaw = Math.atan2(player.facingX, player.facingZ);
      if (first) {
        first = false;
        lastX = x;
        lastZ = z;
        motion.yaw = targetYaw;
      }

      // Deslocamento DESTE frame. Sim parada no meio de um passo (pausa,
      // escolha de melhoria, hit-stop): segura a pose em vez de "frear".
      const distance = Math.hypot(x - lastX, z - lastZ);
      lastX = x;
      lastZ = z;
      const simMoving = Math.hypot(player.x - player.prevX, player.z - player.prevZ) > 1e-4;
      const held = simMoving && distance < 1e-7;
      // Salto de posição (reinício, teleporte de teste) não vira corrida.
      if (!held && frameDt > 0 && distance < 3) {
        const speed = distance / frameDt;
        const target = Math.min(1.6, speed / Math.max(0.1, world.stats.moveSpeed));
        motion.move += (target - motion.move) * (1 - Math.exp(-frameDt * 14));
        motion.phase += distance * strideRad;
      }

      // Giro suave pelo caminho mais curto; o que falta girar vira inclinação.
      let turn = targetYaw - motion.yaw;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      motion.yaw += turn * (1 - Math.exp(-frameDt * 16));
      motion.turn += (turn - motion.turn) * (1 - Math.exp(-frameDt * 12));

      // Pulo: mistura rápida chão↔ar, sentido da velocidade e mola do pouso.
      const airborne = jump > 0.02;
      motion.air += ((airborne ? 1 : 0) - motion.air) * (1 - Math.exp(-frameDt * 22));
      motion.rise = Math.max(-1, Math.min(1, player.jumpVelocity / JUMP_SPEED));
      if (wasAirborne && !airborne && player.state === 'alive') landTime = 0;
      wasAirborne = airborne;
      landTime += frameDt;
      motion.land = landTime < 0.7 ? Math.exp(-landTime * 8) * Math.cos(landTime * 20) : 0;

      // Tranco de dano: derivado do tick do golpe (congela com a sim).
      const sinceHurt =
        player.lastHitTick >= 0
          ? Math.max(0, (world.tickCount - player.lastHitTick - (1 - alpha)) * SIM_DT)
          : Infinity;
      if (sinceHurt < 0.6) {
        motion.hurtKick = Math.exp(-sinceHurt * 7);
        motion.hurtSpring = motion.hurtKick * Math.cos(sinceHurt * 24);
      } else {
        motion.hurtKick = 0;
        motion.hurtSpring = 0;
      }

      motion.dash += ((player.dashTimer > 0 ? 1 : 0) - motion.dash) * (1 - Math.exp(-frameDt * 26));

      motion.deadTime = player.state === 'dead' ? motion.deadTime + frameDt : 0;

      // Ataque, derivado do cooldown (estado da sim — funciona igual com 0 ou
      // N ticks por frame): os últimos instantes da recarga ARMAM o golpe; com
      // a recarga zerada à espera de alvo, fica na pose de pronto.
      const cooldown = player.abilityCooldown;
      motion.sinceAttack = world.stats.abilityCooldown - cooldown;
      let windup = 0;
      if (player.state === 'alive') {
        if (cooldown <= 0) windup = READY_POSE;
        else if (cooldown < WINDUP_SECONDS) windup = 1 - cooldown / WINDUP_SECONDS;
      }
      // Arma suave, solta num estalo (o disparo não pode esperar o filtro).
      motion.windup =
        windup === 0 ? 0 : motion.windup + (windup - motion.windup) * (1 - Math.exp(-frameDt * 24));
    },
  };
}

/** Quique de saída (0 → 1 com dois repiques): o corpo caindo no chão. */
function bounceOut(t: number): number {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) {
    const u = t - 1.5 / d;
    return n * u * u + 0.75;
  }
  if (t < 2.5 / d) {
    const u = t - 2.25 / d;
    return n * u * u + 0.9375;
  }
  const u = t - 2.625 / d;
  return n * u * u + 0.984375;
}

/** Mistura linear. */
export function mix(from: number, to: number, weight: number): number {
  return from + (to - from) * weight;
}

/** Rampa suave 0→1 entre `edge0` e `edge1`. */
export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Pose do grupo RAIZ do boneco, comum a todos: giro, inclinação na corrida e
 * na curva, estica na subida do pulo, amassa no pouso e no dano, mergulho da
 * esquiva — e o tombo da morte (cai de lado quicando). `deadLift` é a altura
 * em que o corpo deitado fica apoiado no chão.
 */
export function applyRootPose(
  model: THREE.Group,
  motion: Motion,
  lean: number,
  deadLift: number,
): void {
  if (motion.deadTime > 0) {
    const fall = bounceOut(Math.min(1, motion.deadTime / 0.65));
    // Um pulinho de susto antes de desabar.
    const shock = motion.deadTime < 0.3 ? Math.sin((motion.deadTime / 0.3) * Math.PI) * 0.22 : 0;
    model.rotation.set(0, motion.yaw, (fall * Math.PI) / 2);
    model.position.y = deadLift * fall + shock;
    model.scale.set(1, 1, 1);
    return;
  }

  const move = Math.min(1, motion.move);
  const pitch =
    move * lean + motion.dash * 0.5 - motion.hurtSpring * 0.2 - motion.air * motion.rise * 0.2;
  const roll = Math.max(-0.3, Math.min(0.3, -motion.turn * 0.35));
  model.rotation.set(pitch, motion.yaw, roll);
  model.position.y = 0;

  const stretch =
    motion.air * Math.max(0, motion.rise) * 0.2 - motion.land * 0.22 - motion.hurtKick * 0.1;
  const wide = 1 - stretch * 0.5;
  model.scale.set(wide, 1 + stretch, wide * (1 + 0.25 * motion.dash));
}

// ---------------------------------------------------------------------------
// Bípedes (carteiro, churrasqueiro): esqueleto de grupos com joelho e cotovelo
// ---------------------------------------------------------------------------

/** Membro de dois segmentos: `root` gira no quadril/ombro, `joint` no joelho/cotovelo. */
export interface Limb {
  readonly root: THREE.Group;
  readonly joint: THREE.Group;
}

/** `tip` (pé/mão) entra na ponta do segundo segmento. */
export function createLimb(
  upperLength: number,
  lowerLength: number,
  thick: number,
  upperMaterial: THREE.Material,
  lowerMaterial: THREE.Material,
  tip: THREE.Object3D | null,
): Limb {
  const root = new THREE.Group();
  const upperGeometry = new THREE.BoxGeometry(thick, upperLength, thick);
  upperGeometry.translate(0, -upperLength / 2, 0);
  root.add(new THREE.Mesh(upperGeometry, upperMaterial));

  const joint = new THREE.Group();
  joint.position.y = -upperLength;
  const lowerGeometry = new THREE.BoxGeometry(thick * 0.9, lowerLength, thick * 0.9);
  lowerGeometry.translate(0, -lowerLength / 2, 0);
  joint.add(new THREE.Mesh(lowerGeometry, lowerMaterial));
  if (tip !== null) {
    tip.position.y -= lowerLength;
    joint.add(tip);
  }
  root.add(joint);
  return { root, joint };
}

/**
 * Esqueleto do bípede. `model` é a raiz (giro/inclinação); `pelvis` sobe e
 * desce na passada e carrega as pernas; `torso` torce e verga por cima dela
 * e carrega cabeça e braços. Lado "left" = -X, "right" = +X (mão do ataque).
 */
export interface Biped {
  readonly model: THREE.Group;
  readonly pelvis: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly leftArm: Limb;
  readonly rightArm: Limb;
  readonly leftLeg: Limb;
  readonly rightLeg: Limb;
  /** Olhos e pupilas: fecham na piscada, esbugalham no dano. */
  readonly eyes: readonly THREE.Object3D[];
  /** Altura do quadril com o boneco em pé. */
  readonly hipHeight: number;
}

/** Ângulos calculados pela pose base; a camada de ataque do personagem ajusta por cima. */
export interface BipedPose {
  leftShoulderX: number;
  leftShoulderZ: number;
  leftElbow: number;
  rightShoulderX: number;
  rightShoulderZ: number;
  rightElbow: number;
  torsoPitch: number;
  torsoYaw: number;
  headPitch: number;
  headYaw: number;
}

const pose: BipedPose = {
  leftShoulderX: 0,
  leftShoulderZ: 0,
  leftElbow: 0,
  rightShoulderX: 0,
  rightShoulderZ: 0,
  rightElbow: 0,
  torsoPitch: 0,
  torsoYaw: 0,
  headPitch: 0,
  headYaw: 0,
};

/**
 * Pose de corpo inteiro do bípede a partir dos sinais: parado (respira, olha
 * em volta), correndo (pernas com joelho, braços em oposição, quadril e
 * ombros torcendo um contra o outro), no ar (encolhe as pernas, braços para
 * cima; caindo, bate os braços), pouso (agacha), esquiva (mergulho), dano
 * (braços abrem, cabeça chicoteia) e morto (esparramado, perna tremendo).
 *
 * Pernas e pelve são aplicadas aqui. Braços, tronco e cabeça voltam em
 * `BipedPose` (objeto reutilizado) para o personagem somar o ataque e chamar
 * `applyBipedUpperBody`.
 */
export function poseBiped(biped: Biped, motion: Motion, armSwing: number): BipedPose {
  const { pelvis, leftLeg, rightLeg } = biped;

  if (motion.deadTime > 0) {
    // Esparramado; uma perna ainda dá uns espasmos antes de sossegar.
    const twitch = Math.sin(motion.deadTime * 21) * Math.exp(-motion.deadTime * 1.6) * 0.5;
    pelvis.position.y = biped.hipHeight;
    pelvis.rotation.set(0, 0, 0);
    leftLeg.root.rotation.x = -0.5;
    leftLeg.joint.rotation.x = 0.9;
    rightLeg.root.rotation.x = 0.25 + twitch;
    rightLeg.joint.rotation.x = 0.3 + Math.abs(twitch);
    pose.leftShoulderX = -2.6;
    pose.leftShoulderZ = -0.5;
    pose.leftElbow = -0.4;
    pose.rightShoulderX = 0.4;
    pose.rightShoulderZ = 1.2;
    pose.rightElbow = -0.9;
    pose.torsoPitch = 0;
    pose.torsoYaw = 0;
    pose.headPitch = -0.3;
    pose.headYaw = 0.5;
    return pose;
  }

  const run = Math.min(1, motion.move);
  const idle = 1 - run;
  const sin = Math.sin(motion.phase);
  const cos = Math.cos(motion.phase);
  const breath = Math.sin(motion.clock * 2.3);
  const air = motion.air;
  const dash = motion.dash;
  const crouch = Math.max(0, motion.land);

  // CORRIDA: coxas em oposição; o joelho dobra quando a perna vem para a frente.
  let leftThigh = -sin * 0.95 * run;
  let rightThigh = sin * 0.95 * run;
  let leftKnee = (0.3 + 1.0 * Math.max(0, cos)) * run;
  let rightKnee = (0.3 + 1.0 * Math.max(0, -cos)) * run;

  // NO AR: uma perna encolhida, a outra solta (pulo de desenho animado).
  leftThigh = mix(leftThigh, -1.15, air);
  leftKnee = mix(leftKnee, 1.7, air);
  rightThigh = mix(rightThigh, 0.3 - 0.4 * motion.rise, air);
  rightKnee = mix(rightKnee, 0.8, air);

  // ESQUIVA: passada escancarada, uma perna na frente e a outra esticada atrás.
  leftThigh = mix(leftThigh, -1.3, dash);
  leftKnee = mix(leftKnee, 0.5, dash);
  rightThigh = mix(rightThigh, 1.0, dash);
  rightKnee = mix(rightKnee, 0.2, dash);

  // POUSO: agacha (joelhos dobram, quadril desce) e volta na mola.
  leftThigh -= crouch * 0.7;
  rightThigh -= crouch * 0.7;
  leftKnee += crouch * 1.3;
  rightKnee += crouch * 1.3;

  leftLeg.root.rotation.x = leftThigh;
  leftLeg.joint.rotation.x = leftKnee;
  rightLeg.root.rotation.x = rightThigh;
  rightLeg.joint.rotation.x = rightKnee;
  // Parado, os pés abrem um pouco (base); correndo, alinham.
  leftLeg.root.rotation.z = -0.06 * idle;
  rightLeg.root.rotation.z = 0.06 * idle;

  // PELVE: sobe no meio da passada, desce no apoio; ginga e torce com as pernas.
  const stride = (0.5 - 0.5 * Math.cos(motion.phase * 2)) * run * (1 - air);
  pelvis.position.y =
    biped.hipHeight + stride * 0.07 - 0.04 * run + breath * 0.006 * idle - crouch * 0.16;
  pelvis.rotation.set(0, -sin * 0.14 * run * (1 - air), sin * 0.05 * run + Math.sin(motion.clock * 0.9) * 0.02 * idle);

  // BRAÇOS: opostos às pernas, cotovelo dobrado (mais quando vem à frente).
  const swing = armSwing * run;
  pose.leftShoulderX = sin * swing;
  pose.rightShoulderX = -sin * swing;
  pose.leftElbow = -(0.5 + 0.45 * Math.max(0, -sin)) * run - 0.08 * idle;
  pose.rightElbow = -(0.5 + 0.45 * Math.max(0, sin)) * run - 0.08 * idle;
  pose.leftShoulderZ = -0.07 - 0.03 * breath * idle;
  pose.rightShoulderZ = 0.07 + 0.03 * breath * idle;

  // No ar os braços sobem; caindo, batem feito asa.
  const flail = Math.max(0, -motion.rise) * Math.sin(motion.clock * 30) * 0.35;
  const raise = air * (2.0 + 0.5 * motion.rise + flail);
  pose.leftShoulderX = mix(pose.leftShoulderX, 0, air);
  pose.rightShoulderX = mix(pose.rightShoulderX, 0, air);
  pose.leftElbow = mix(pose.leftElbow, -0.25, air);
  pose.rightElbow = mix(pose.rightElbow, -0.25, air);
  pose.leftShoulderZ -= raise;
  pose.rightShoulderZ += raise;

  // Esquiva: braços largados para trás.
  pose.leftShoulderX = mix(pose.leftShoulderX, 1.3, dash);
  pose.rightShoulderX = mix(pose.rightShoulderX, 1.3, dash);
  pose.leftElbow = mix(pose.leftElbow, -0.1, dash);
  pose.rightElbow = mix(pose.rightElbow, -0.1, dash);

  // Pouso e dano: braços abrem para equilibrar / com o susto.
  const fling = crouch * 0.5 + motion.hurtKick * 1.2;
  pose.leftShoulderZ -= fling;
  pose.rightShoulderZ += fling;

  // TRONCO: ombros torcem contra o quadril; verga para trás no dano.
  pose.torsoYaw = sin * 0.24 * run * (1 - air);
  pose.torsoPitch = crouch * 0.25 - motion.hurtSpring * 0.16 + dash * 0.25;

  // CABEÇA: compensa a torção (olha para a frente), balança no passo; parado,
  // olha em volta devagar; no dano, chicoteia para trás.
  pose.headYaw = -pose.torsoYaw * 0.7 + Math.sin(motion.clock * 0.6) * 0.3 * idle * (1 - air);
  pose.headPitch =
    cos * 0.05 * run - motion.hurtSpring * 0.35 - air * motion.rise * 0.2 - dash * 0.3;
  return pose;
}

/** Aplica braços, tronco, cabeça e olhos — depois de o personagem ajustar a pose. */
export function applyBipedUpperBody(biped: Biped, motion: Motion, finalPose: BipedPose): void {
  const { torso, head, leftArm, rightArm } = biped;
  leftArm.root.rotation.set(finalPose.leftShoulderX, 0, finalPose.leftShoulderZ);
  leftArm.joint.rotation.x = finalPose.leftElbow;
  rightArm.root.rotation.set(finalPose.rightShoulderX, 0, finalPose.rightShoulderZ);
  rightArm.joint.rotation.x = finalPose.rightElbow;

  const run = Math.min(1, motion.move);
  const breath = Math.sin(motion.clock * 2.3) * (1 - run);
  torso.rotation.set(finalPose.torsoPitch, finalPose.torsoYaw, -Math.sin(motion.phase) * 0.04 * run);
  torso.scale.set(1 + breath * 0.012, 1 + breath * 0.02, 1 + breath * 0.025);
  head.rotation.set(finalPose.headPitch, finalPose.headYaw, 0);

  applyEyes(biped.eyes, motion);
}

/** Olhos: fecham na piscada (e mortos), esbugalham no susto do dano. */
export function applyEyes(eyes: readonly THREE.Object3D[], motion: Motion): void {
  const closed = motion.deadTime > 0.4 || (motion.blink === 1 && motion.hurtKick < 0.05);
  const bulge = 1 + 0.5 * motion.hurtKick;
  for (const eye of eyes) eye.scale.set(bulge, closed ? 0.12 : bulge, bulge);
}
