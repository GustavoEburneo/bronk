/**
 * RELEVO como dado (2026-12-03, ampliação dos mapas): a lista de morros de cada
 * mapa. Mora em `data` porque DOIS lados a consomem sem se tocarem —
 * - `render/terrain.ts` monta a função de altura (o relevo segue sendo
 *   APRESENTAÇÃO: a sim é 2D no plano e nunca lê altura);
 * - `data/mapProps.ts` usa os centros para vestir os morros (favela na
 *   encosta, mata em volta) sem importar nada do render.
 */

/** Morro gaussiano: altura `amp` no centro (u), espalhamento `sigma` (u). */
export interface MorroDef {
  x: number;
  z: number;
  amp: number;
  sigma: number;
}

/** Meia-arena de cada mapa: `data/maps.ts` e o relevo casam por estes números. */
export const CIDADE_HALF = 160;
export const FEIRA_HALF = 150;
export const RIO_HALF = 200;

/** Centro do pico do Corcovado jogável (o Cristo fica aqui — render/arena.ts). */
export const CORCOVADO_X = -62;
export const CORCOVADO_Z = -76;

/**
 * Cidade: ladeiras largas nos bairros de fora. O miolo (a antiga arena de
 * raio 60) segue plano — é o cruzamento das avenidas, onde a run começa.
 */
export const cidadeMorros: readonly MorroDef[] = [
  { x: -100, z: -92, amp: 6.5, sigma: 30 },
  { x: 104, z: -98, amp: 5.0, sigma: 26 },
  { x: 106, z: 84, amp: 7.0, sigma: 32 },
  { x: -92, z: 100, amp: 5.5, sigma: 28 },
  { x: 0, z: -112, amp: 4.0, sigma: 24 },
  { x: -112, z: 5, amp: 4.5, sigma: 24 },
  { x: 112, z: -8, amp: 3.5, sigma: 22 },
  { x: 8, z: 108, amp: 4.0, sigma: 24 },
];

/** Feira: colinas de interior em volta do largo (plano no centro). */
export const feiraMorros: readonly MorroDef[] = [
  { x: -95, z: -85, amp: 7.0, sigma: 30 },
  { x: 98, z: -90, amp: 5.5, sigma: 28 },
  { x: 95, z: 88, amp: 6.0, sigma: 30 },
  { x: -88, z: 95, amp: 8.0, sigma: 34 },
  { x: 0, z: -104, amp: 4.0, sigma: 22 },
  { x: -104, z: 0, amp: 4.5, sigma: 24 },
  { x: 104, z: 5, amp: 4.0, sigma: 22 },
  { x: 5, z: 102, amp: 4.5, sigma: 24 },
];

/**
 * Rio: os 20 morros originais do miolo (2026-11-23) + o anel novo da
 * ampliação — maciços altos nos cantos, os Dois Irmãos rumo à orla e
 * lombadas espalhadas. O primeiro é o Corcovado (sigma largo: dá para subir).
 */
export const rioMorros: readonly MorroDef[] = [
  { x: CORCOVADO_X, z: CORCOVADO_Z, amp: 17, sigma: 26 },
  { x: 70, z: -40, amp: 6.0, sigma: 18 },
  { x: 30, z: -85, amp: 7.0, sigma: 17 },
  { x: -90, z: -90, amp: 6.0, sigma: 16 },
  { x: 95, z: -85, amp: 5.5, sigma: 15 },
  { x: -80, z: 50, amp: 5.0, sigma: 16 },
  { x: 90, z: 30, amp: 4.5, sigma: 14 },
  { x: -95, z: -25, amp: 4.5, sigma: 13 },
  { x: 0, z: -65, amp: 4.0, sigma: 13 },
  { x: -55, z: 10, amp: 3.6, sigma: 12 },
  { x: 55, z: -60, amp: 3.5, sigma: 11 },
  { x: -20, z: -40, amp: 3.5, sigma: 12 },
  { x: 60, z: 60, amp: 3.2, sigma: 12 },
  { x: -60, z: 75, amp: 3.0, sigma: 12 },
  { x: 45, z: 5, amp: 3.0, sigma: 11 },
  { x: 8, z: 52, amp: 2.8, sigma: 11 },
  { x: 85, z: 80, amp: 2.6, sigma: 10 },
  { x: -35, z: 55, amp: 2.5, sigma: 10 },
  { x: -15, z: 25, amp: 2.4, sigma: 10 },
  { x: 18, z: -28, amp: 2.2, sigma: 9 },
  // Anel da ampliação (2026-12-03).
  { x: -150, z: -150, amp: 14, sigma: 30 },
  { x: 150, z: -150, amp: 12, sigma: 28 },
  { x: -160, z: -40, amp: 9, sigma: 24 },
  { x: 160, z: -20, amp: 10, sigma: 26 },
  { x: -150, z: 60, amp: 11, sigma: 26 },
  { x: 150, z: 90, amp: 8, sigma: 22 },
  { x: -110, z: 128, amp: 12, sigma: 19 }, // Dois Irmãos (o maior)
  { x: -132, z: 138, amp: 10, sigma: 17 }, // Dois Irmãos (o menor)
  { x: 0, z: -160, amp: 10, sigma: 28 },
  { x: 80, z: -150, amp: 7, sigma: 20 },
  { x: -60, z: -160, amp: 6, sigma: 18 },
  { x: 120, z: -110, amp: 6, sigma: 18 },
  { x: -130, z: -110, amp: 7, sigma: 20 },
  { x: 60, z: 130, amp: 5, sigma: 16 },
  { x: -20, z: 120, amp: 5, sigma: 16 },
  { x: 130, z: 150, amp: 6, sigma: 18 },
  { x: 20, z: -120, amp: 5, sigma: 16 },
  { x: 110, z: -40, amp: 5, sigma: 16 },
];
