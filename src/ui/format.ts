/**
 * Formatação de texto exibido ao jogador (pt-BR). Toda tela e overlay usa
 * estas funções: o mesmo valor aparece escrito do mesmo jeito em todo lugar.
 */

/** Segundos → "m:ss" (relógio de run, recordes, hora do chefe). */
export function formatRunTime(seconds: number): string {
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const secondsPart = total % 60;
  return `${minutes}:${String(secondsPart).padStart(2, '0')}`;
}

/** Número com até 1 casa, vírgula pt-BR, sem zero à toa (8, 12,5). */
export function formatNumber(value: number): string {
  return (Math.round(value * 10) / 10).toString().replace('.', ',');
}

/** Percentual exibível de uma fração (0.05 → "5%"). */
export function percentLabel(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** Plural regular em "s": `plural(1, 'ponto')` → "ponto"; `plural(3, 'ponto')` → "pontos". */
export function plural(count: number, singular: string): string {
  return count === 1 ? singular : `${singular}s`;
}
