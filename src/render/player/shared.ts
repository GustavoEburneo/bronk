import * as THREE from 'three';
import type { World } from '../../sim/world';
import { isSimBlocked } from '../../sim/world';
import type { LoftSection } from '../loft';
import { createLoft } from '../loft';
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

/** Peças de cabeça comuns aos bípedes: devolve os olhos para piscar/esbugalhar. */
export function addBipedEyes(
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
