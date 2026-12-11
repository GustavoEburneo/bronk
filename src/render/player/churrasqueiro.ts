import * as THREE from 'three';
import { mix, smoothstep } from '../../core/math';
import type { World } from '../../sim/world';
import { createSmokeTexture, makeRng } from '../jankTextures';
import { createLoft } from '../loft';
import {
  createApronBellyTexture,
  createDishTowelTexture,
  createFloralShortsTexture,
  createMeatTexture,
  createStrawTexture,
  createTiozaoHeadTexture,
  createTiozaoTorsoTexture,
} from '../playerTextures';
import type { GroundHeightFn } from '../terrain';
import type { Biped } from '../playerAnim';
import { applyBipedUpperBody, applyRootPose, createMotionTracker, poseBiped } from '../playerAnim';
import type { PlayerView } from '../playerView';
import {
  BIPED_STRIDE,
  PLAYER_BODY_NAME,
  addBipedEyes,
  createEyeWhiteMaterial,
  applyInvulnBlink,
  createTaperLimb,
  createUprightLoft,
  hangingBox,
  snapped,
} from './shared';
import { EYE_BLACK_HEX } from '../palette';

/** Tufos da nuvem de fumaça do churrasqueiro (1 InstancedMesh = 1 draw call). */
const SMOKE_PUFF_COUNT = 16;
/**
 * Janela do "incha e solta anel" após cada pulso da fumaça (s de tempo
 * SIMULADO: congela na pausa junto com a sim). Menor que o piso de cooldown
 * (0,35 s do Café): um pulso nunca atropela a animação do anterior.
 */
export const SMOKE_PULSE_SECONDS = 0.3;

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
export function createChurrasqueiroView(ground: GroundHeightFn): PlayerView {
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
  const whiteMaterial = createEyeWhiteMaterial();
  const blackMaterial = snapped({ color: EYE_BLACK_HEX });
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
