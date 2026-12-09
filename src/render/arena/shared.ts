import * as THREE from 'three';
import type { GroundHeightFn } from '../terrain';

/** Chão em malha comum às três arenas: a mesma grade assentada no relevo do mapa. */

/** Lado de um segmento do chão com relevo (u): fino o bastante para as ladeiras. */
export const GROUND_SEGMENT = 3;

/** Chão quadrado de lado `size`, subdividido e deformado pelo relevo. */
export function createGroundGeometry(size: number, ground: GroundHeightFn, segment = GROUND_SEGMENT): THREE.PlaneGeometry {
  const segments = Math.max(24, Math.round(size / segment));
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  displaceGround(geometry, ground);
  return geometry;
}

/**
 * Deforma uma malha de chão (já rotacionada para o plano XZ e TRANSLADADA
 * para a posição de mundo) com a função de altura, e recalcula as normais
 * para a luz acompanhar o morro. `lift` afasta forros decorativos do chão
 * base (complemento do polygonOffset contra z-fighting).
 */
export function displaceGround(geometry: THREE.BufferGeometry, ground: GroundHeightFn, lift = 0): void {
  const positions = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, ground(positions.getX(i), positions.getZ(i)) + lift);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
}
