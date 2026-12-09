import * as THREE from 'three';

/**
 * Preparo comum das malhas instanciadas que o render reescreve todo frame
 * direto no buffer (inimigos, orbes, cartas, sombras, partículas). Chamado
 * UMA vez na criação da view; o `update` de cada uma escreve nos arrays
 * devolvidos e marca `needsUpdate`.
 */

/** Cores iniciais usuais: branco é multiplicador neutro; preto some no aditivo. */
export const INSTANCE_WHITE = new THREE.Color(1, 1, 1);
export const INSTANCE_BLACK = new THREE.Color(0, 0, 0);

/**
 * Liga a escrita dinâmica das matrizes e devolve o buffer (16 floats por
 * instância). `hidden` zera a escala de todas (partícula nasce invisível);
 * sem ele, cada instância nasce na identidade.
 *
 * O frustum culling é desligado: a esfera envolvente é a da geometria base, e
 * com ela o lote inteiro sumiria quando essa esfera saísse da câmera.
 */
export function prepareInstanceMatrices(
  mesh: THREE.InstancedMesh,
  capacity: number,
  hidden = false,
): Float32Array {
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const matrices = mesh.instanceMatrix.array as Float32Array;
  const scale = hidden ? 0 : 1;
  matrices.fill(0);
  for (let i = 0; i < capacity; i++) {
    const offset = i * 16;
    matrices[offset] = scale;
    matrices[offset + 5] = scale;
    matrices[offset + 10] = scale;
    matrices[offset + 15] = 1;
  }
  return matrices;
}

/**
 * Cria a cor por instância com `initial` em todas, liga a escrita dinâmica e
 * devolve o buffer (3 floats por instância).
 */
export function prepareInstanceColors(
  mesh: THREE.InstancedMesh,
  capacity: number,
  initial: THREE.Color,
): Float32Array {
  for (let i = 0; i < capacity; i++) mesh.setColorAt(i, initial);
  const colors = mesh.instanceColor;
  if (colors === null) throw new Error('malha instanciada sem atributo de cor');
  colors.setUsage(THREE.DynamicDrawUsage);
  return colors.array as Float32Array;
}
