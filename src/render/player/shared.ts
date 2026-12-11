import * as THREE from 'three';
import type { World } from '../../sim/world';
import { isSimBlocked } from '../../sim/world';
import type { LoftSection } from '../loft';
import { createLoft } from '../loft';
import { createTiredEyeTexture, droopEyeGeometry } from '../eyeTexture';
import { EYE_WHITE_HEX } from '../palette';
import { applyVertexSnap } from '../retro';
import type { Limb } from '../playerAnim';

/**
 * Peças comuns às vistas dos personagens: convenções do harness, materiais e
 * as primitivas de corpo dos bípedes. Cada personagem mora no próprio arquivo.
 */

/**
 * CONVENÇÃO DE RENDER (contrato com o harness, ver TECH): o mesh do CORPO de
 * qualquer personagem recebe este nome — o spy de posição do verify:headless
 * procura por ele.
 */
export const PLAYER_BODY_NAME = 'player-body';

/** Passada dos bípedes por unidade de chão (rad/u). */
export const BIPED_STRIDE = 2.1;

/**
 * Pisca durante a janela de invulnerabilidade; morto não pisca (com a sim
 * congelada, o seno ficaria fixo e poderia deixar o modelo invisível).
 */
export function applyInvulnBlink(world: World, model: THREE.Group): void {
  // Sim bloqueada (escolha de level-up aberta): o seno também congela — sem
  // esta guarda o boneco podia ficar invisível o overlay inteiro.
  model.visible =
    isSimBlocked(world) ||
    world.player.state === 'dead' ||
    world.player.invulnTimer <= 0 ||
    Math.sin(world.time * 40) > -0.2;
}

export function snapped(parameters: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  return applyVertexSnap(new THREE.MeshLambertMaterial(parameters));
}

/**
 * Branco do olho dos personagens: a mesma textura de olho cansado dos inimigos
 * (veias, pálpebra, olheira). Peça que reusa este material sem ser olho passa
 * por `paintEyeWhitePlain`.
 */
export function createEyeWhiteMaterial(): THREE.MeshLambertMaterial {
  return snapped({ color: EYE_WHITE_HEX, map: createTiredEyeTexture() });
}

/** Queda e inclinação da pálpebra (rad): o olho ESQUERDO é o caído, o direito só desconfia. */
export const LEFT_LID = { droop: 0.42, slant: 0.22 } as const;
export const RIGHT_LID = { droop: 0.12, slant: -0.14 } as const;

/** Globo ocular com a pálpebra já caída (a esfera é girada antes de ir para o lugar). */
export function createDroopyEye(
  radius: number,
  lid: { readonly droop: number; readonly slant: number },
  material: THREE.Material,
  widthSegments = 8,
  heightSegments = 6,
): THREE.Mesh {
  const geometry = droopEyeGeometry(new THREE.SphereGeometry(radius, widthSegments, heightSegments), lid.droop, lid.slant);
  return new THREE.Mesh(geometry, material);
}

/** Pupila miúda dos bípedes e o desvio de cada uma (vesgo: uma para o nariz e para baixo, outra para cima). */
const BIPED_PUPIL_RADIUS = 0.034;
const BIPED_PUPIL_GAZE = [
  { lid: LEFT_LID, inward: 0.8, lift: -0.02 },
  { lid: RIGHT_LID, inward: 1.02, lift: 0.025 },
] as const;

/** Peças de cabeça comuns aos bípedes: devolve os olhos para piscar/esbugalhar. */
export function addBipedEyes(
  headGroup: THREE.Group,
  whiteMaterial: THREE.Material,
  blackMaterial: THREE.Material,
  left: { radius: number; x: number; y: number; z: number },
  right: { radius: number; x: number; y: number; z: number },
): THREE.Object3D[] {
  const pupilGeometry = new THREE.SphereGeometry(BIPED_PUPIL_RADIUS, 6, 4);
  const eyes: THREE.Object3D[] = [];
  [left, right].forEach((spec, index) => {
    const gaze = BIPED_PUPIL_GAZE[index]!;
    const eye = createDroopyEye(spec.radius, gaze.lid, whiteMaterial);
    eye.position.set(spec.x, spec.y, spec.z);
    const pupil = new THREE.Mesh(pupilGeometry, blackMaterial);
    pupil.position.set(spec.x * gaze.inward, spec.y + gaze.lift, spec.z + spec.radius * 0.9);
    eyes.push(eye, pupil);
  });
  headGroup.add(...eyes);
  return eyes;
}

/**
 * Loft EM PÉ (tronco, quadril, bolsa): as seções sobem pelo Y em vez de irem
 * pelo Z. Em cada seção, `z` é a ALTURA, `w` a largura (X), `h` a profundidade
 * e `y` empurra o centro para as COSTAS. UV: u=0 lado +X, 0,25 costas, 0,5
 * lado -X, 0,75 frente; v sobe da primeira à última seção.
 */
export function createUprightLoft(
  sections: readonly LoftSection[],
  sides: number,
  squareness: number,
): THREE.BufferGeometry {
  const geometry = createLoft(sections, sides, squareness);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/**
 * Membro de dois segmentos AFUNILADOS (mesmo contrato `Limb` do playerAnim):
 * canela fina, coxa grossa. `radii` = topo e
 * base do segmento de cima, topo e base do de baixo.
 */
export function createTaperLimb(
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
export function hangingBox(
  width: number,
  length: number,
  depth: number,
  material: THREE.Material,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(width, length, depth);
  geometry.translate(0, -length / 2, 0);
  return new THREE.Mesh(geometry, material);
}
