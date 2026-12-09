/**
 * Única fonte de aleatoriedade da simulação. `Math.random` é proibido em
 * `src/sim`. O gerador em si mora em `src/core/rng.ts` (as tabelas de `data`
 * usam o mesmo); aqui ficam os sorteios que só a simulação faz.
 *
 * ATENÇÃO: cada helper consome o RNG numa ordem fixa. Mudar essa ordem muda
 * toda run com a mesma seed (determinism.test.ts).
 */
import type { Rng } from '../core/rng';

export { mulberry32 } from '../core/rng';
export type { Rng } from '../core/rng';

/** Fisher–Yates completo, in-place: 1 sorteio por posição, da última à segunda. */
export function shuffleInPlace(list: number[], rng: Rng): void {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const swap = list[i]!;
    list[i] = list[j]!;
    list[j] = swap;
  }
}

/**
 * Fisher–Yates parcial: sorteia `count` itens distintos para o começo da lista
 * e a trunca nesse tamanho. 1 sorteio por item escolhido.
 */
export function drawInPlace(list: number[], count: number, rng: Rng): void {
  for (let k = 0; k < count; k++) {
    const j = k + Math.floor(rng.next() * (list.length - k));
    const swap = list[k]!;
    list[k] = list[j]!;
    list[j] = swap;
  }
  list.length = count;
}
