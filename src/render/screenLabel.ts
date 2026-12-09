import type * as THREE from 'three';

/**
 * Rótulos DOM ancorados em pontos do mundo (números de dano, rótulo do
 * orelhão) e a seta de borda que aponta para o que saiu
 * da tela. Todos recebem o ponto JÁ projetado pela câmera (NDC: -1..1 nos dois
 * eixos, z > 1 = atrás da câmera).
 */

/** Folga, em NDC, para considerar um rótulo ancorado ainda "na tela". */
const LABEL_SCREEN_MARGIN = 1.02;

/** Injeta um bloco de CSS no documento uma única vez (por `id`). */
export function injectRenderStyle(id: string, css: string): void {
  if (document.getElementById(id) !== null) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = css;
  document.head.append(style);
}

/** O ponto projetado está na frente da câmera e dentro da tela (com a folga)? */
export function isProjectedOnScreen(projected: THREE.Vector3): boolean {
  return (
    projected.z < 1 &&
    Math.abs(projected.x) <= LABEL_SCREEN_MARGIN &&
    Math.abs(projected.y) <= LABEL_SCREEN_MARGIN
  );
}

/** Posiciona `element` (absoluto, em %) sobre o ponto projetado. */
export function placeAtProjection(element: HTMLElement, projected: THREE.Vector3): void {
  element.style.left = `${((projected.x + 1) / 2) * 100}%`;
  element.style.top = `${((1 - projected.y) / 2) * 100}%`;
}

/**
 * Leva a seta para a borda da tela na direção do ponto fora dela e gira o
 * chevron para apontá-lo. `edge` é a distância ao centro em NDC (1 = borda).
 */
export function placeEdgeArrow(
  arrow: HTMLElement,
  chevron: HTMLElement,
  projected: THREE.Vector3,
  edge: number,
): void {
  // Atrás da câmera a projeção espelha: desfaz antes de mirar.
  let nx = projected.z > 1 ? -projected.x : projected.x;
  let ny = projected.z > 1 ? -projected.y : projected.y;
  const reach = Math.max(Math.abs(nx), Math.abs(ny), 1e-4);
  nx = (nx / reach) * edge;
  ny = (ny / reach) * edge;
  arrow.style.left = `${((nx + 1) / 2) * 100}%`;
  arrow.style.top = `${((1 - ny) / 2) * 100}%`;
  chevron.style.transform = `rotate(${Math.atan2(-ny, nx)}rad)`;
}
