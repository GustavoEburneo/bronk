import * as THREE from 'three';
import type { EnemyTypeDef } from '../data/enemies';
import { addRigInstanceAttributes } from './enemyRig';
import { createEnemyTypeModel, rigged } from './enemyModels';
import { applyVertexSnap } from './retro';
import { DEFAULT_LIGHT, EYE_BLACK_HEX, EYE_WHITE_HEX } from './palette';

/**
 * Retratos dos inimigos para a UI (álbum de figurinhas): o MESMO modelo da
 * horda (geometria, atlas e materiais de `createEnemyTypeModel`), fotografado
 * parado em 3/4 com a luz da partida, fundo transparente. Assim a figurinha é
 * o bicho do jogo, não um emoji — e tipo novo ganha figurinha de graça.
 *
 * Usa um contexto WebGL TEMPORÁRIO, descartado ao fim: o renderer do app não
 * é tocado (a cena de partida e o tamanho dele ficam como estão) e nada fica
 * na GPU depois. Chamar uma vez e guardar o resultado (quem chama memoiza).
 *
 * Devolve id do tipo → data URL (PNG). Sem WebGL, devolve o mapa vazio e a UI
 * cai no ícone da tabela.
 */

/** Lado (px) do retrato; a UI reduz — sobra nitidez para tela de DPI alto. */
const PORTRAIT_SIZE = 192;
/** Folga em volta do modelo (fração do maior lado enquadrado). */
const MARGIN = 0.08;
/** De onde a câmera olha (o modelo encara +Z): 3/4 de frente, um pouco de cima. */
const VIEW_DIRECTION = new THREE.Vector3(0.62, 0.38, 1).normalize();

export function renderEnemyPortraits(types: readonly EnemyTypeDef[]): Map<string, string> {
  const portraits = new Map<string, string>();

  const canvas = document.createElement('canvas');
  canvas.width = PORTRAIT_SIZE;
  canvas.height = PORTRAIT_SIZE;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return portraits;
  }

  try {
    renderer.setPixelRatio(1);
    renderer.setSize(PORTRAIT_SIZE, PORTRAIT_SIZE, false);
    renderer.setClearColor(0x000000, 0);
    // Mesmo tone mapping e mesmas luzes da partida (renderer.ts): a cor da
    // figurinha bate com a do bicho na arena.
    renderer.toneMapping = THREE.ACESFilmicToneMapping;

    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight(DEFAULT_LIGHT.sun, DEFAULT_LIGHT.sunIntensity);
    sun.position.set(12, 20, 6);
    scene.add(new THREE.HemisphereLight(
        DEFAULT_LIGHT.skyTint,
        DEFAULT_LIGHT.groundTint,
        DEFAULT_LIGHT.hemisphereIntensity,
      ), sun);

    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const eyeWhite = rigged(applyVertexSnap(new THREE.MeshLambertMaterial({ color: EYE_WHITE_HEX })));
    const eyeBlack = rigged(applyVertexSnap(new THREE.MeshLambertMaterial({ color: EYE_BLACK_HEX })));

    const identity = new THREE.Matrix4();
    const center = new THREE.Vector3();
    const vertex = new THREE.Vector3();

    for (const type of types) {
      const model = createEnemyTypeModel(type, eyeWhite, eyeBlack);
      // O shader do rig lê atributos POR INSTÂNCIA: 1 instância com tudo em
      // zero = pose de repouso (sem eles o WebGL entregaria lixo ao shader).
      addRigInstanceAttributes(model.geometry, 1);
      const mesh = new THREE.InstancedMesh(model.geometry, model.material, 1);
      mesh.setMatrixAt(0, identity);
      mesh.frustumCulled = false;
      scene.add(mesh);

      // Enquadra o modelo: câmera ortográfica olhando o centro da caixa, com
      // o quadro justo na projeção dos VÉRTICES (a caixa sobra demais em bicho
      // de asa aberta) e centrado nela.
      model.geometry.computeBoundingBox();
      const box = model.geometry.boundingBox!;
      box.getCenter(center);
      const distance = box.min.distanceTo(box.max) + 1;
      camera.position.copy(center).addScaledVector(VIEW_DIRECTION, distance);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const positions = model.geometry.getAttribute('position');
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i).applyMatrix4(camera.matrixWorldInverse);
        minX = Math.min(minX, vertex.x);
        maxX = Math.max(maxX, vertex.x);
        minY = Math.min(minY, vertex.y);
        maxY = Math.max(maxY, vertex.y);
      }
      const half = (Math.max(maxX - minX, maxY - minY) / 2) * (1 + MARGIN);
      const midX = (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;
      camera.left = midX - half;
      camera.right = midX + half;
      camera.top = midY + half;
      camera.bottom = midY - half;
      camera.far = distance * 2;
      camera.updateProjectionMatrix();

      renderer.render(scene, camera);
      portraits.set(type.id, canvas.toDataURL('image/png'));

      scene.remove(mesh);
      model.geometry.dispose();
      for (const material of Array.isArray(model.material) ? model.material : [model.material]) {
        if (material === eyeWhite || material === eyeBlack) continue;
        (material as THREE.MeshLambertMaterial).map?.dispose();
        material.dispose();
      }
    }

    eyeWhite.dispose();
    eyeBlack.dispose();
  } catch (error) {
    // Retrato é enfeite: falhou no meio, a UI usa o ícone da tabela no resto.
    console.warn('[render] retratos de inimigo indisponíveis', error);
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return portraits;
}
