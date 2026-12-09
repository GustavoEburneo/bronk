/**
 * Arenas do jogo, uma por mapa. Cada uma mora no próprio arquivo em
 * `./arena/`; este é o ponto de entrada que o renderer importa.
 */
export { createArena } from './arena/cidade';
export { createFeiraArena } from './arena/feira';
export { createRioArena } from './arena/rio';
