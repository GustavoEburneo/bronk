import * as THREE from 'three';
import { mix, smoothstep } from '../../core/math';
import type { World } from '../../sim/world';
import { createEnvelopeTexture, makeRng } from '../jankTextures';
import { createLoft } from '../loft';
import {
  createCarameloTexture,
  createCarteiroCapTexture,
  createCarteiroHeadTexture,
  createCarteiroShirtTexture,
  createMailBagTexture,
  createNeckClothTexture,
  createSockTexture,
} from '../playerTextures';
import type { GroundHeightFn } from '../terrain';
import type { Biped } from '../playerAnim';
import { applyBipedUpperBody, applyRootPose, createMotionTracker, poseBiped } from '../playerAnim';
import type { PlayerView } from '../playerView';
import {
  BIPED_STRIDE,
  PLAYER_BODY_NAME,
  addBipedEyes,
  createDroopyEye,
  createEyeWhiteMaterial,
  LEFT_LID,
  RIGHT_LID,
  applyInvulnBlink,
  createTaperLimb,
  createUprightLoft,
  hangingBox,
  snapped,
} from './shared';
import { EYE_BLACK_HEX, INK_HEX } from '../palette';
import { paintEyeWhitePlain } from '../eyeTexture';
import { INK } from '../worldTextures';

/** Janela (s) do braço do carteiro depois de soltar a carta. */
const THROW_SECONDS = 0.3;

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
export function createCarteiroView(ground: GroundHeightFn): PlayerView {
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
  const brimMaterial = snapped({ color: INK_HEX.amarelo, emissive: 0x5a4600 });
  const capBlueMaterial = snapped({ color: 0x1668b8 });
  const clothMaterial = snapped({ map: createNeckClothTexture(), emissive: 0x4a4636 });
  const bagMaterial = snapped({ map: createMailBagTexture(), emissive: 0x3a1e00, flatShading: true });
  const leatherMaterial = snapped({ color: 0xa8500a });
  const bagInsideMaterial = snapped({ color: 0x3a1c08 });
  const letterMaterial = snapped({ map: createEnvelopeTexture(), emissive: 0x6a6452 });
  const shortsMaterial = snapped({ color: 0xdcc27c, flatShading: true });
  const sockMaterial = snapped({
    map: createSockTexture('#2f9df0', INK.amarelo),
    emissive: 0x3c3a32,
    flatShading: true,
  });
  const sockPlainMaterial = snapped({ color: 0xfbf7ea, emissive: 0x3c3a32, flatShading: true });
  const sneakerMaterial = snapped({ color: 0xe0382c, emissive: 0x2a0806 });
  const whiteMaterial = createEyeWhiteMaterial();
  const blackMaterial = snapped({ color: EYE_BLACK_HEX });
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
  const toothGeometry = paintEyeWhitePlain(new THREE.BoxGeometry(0.055, 0.06, 0.03));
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
    const sole = new THREE.Mesh(paintEyeWhitePlain(new THREE.BoxGeometry(0.2, 0.05, 0.36)), whiteMaterial);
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
  const dogLeftEye = createDroopyEye(0.05, LEFT_LID, whiteMaterial, 6, 4);
  dogLeftEye.position.set(-0.09, 0.14, -0.08);
  const dogRightEye = createDroopyEye(0.075, RIGHT_LID, whiteMaterial, 6, 4);
  dogRightEye.position.set(0.1, 0.15, -0.07);
  const dogPupilGeometry = new THREE.SphereGeometry(0.022, 5, 3);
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
