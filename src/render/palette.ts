/**
 * Cores numéricas compartilhadas pelos materiais do render. As tintas de
 * cartaz são as MESMAS de `INK` em worldTextures.ts (lá em string, para o
 * canvas) e de `theme/tokens.ts` — o render não importa de theme/ui, então a
 * cópia é consciente: mudou uma, mude as três.
 */
export const INK_HEX = {
  preto: 0x15120f,
  papel: 0xf7f0dd,
  verde: 0x12a150,
  verdeFundo: 0x0b6b34,
  amarelo: 0xffd21f,
  azul: 0x2447d6,
  vermelho: 0xe4202a,
  laranja: 0xff7a1a,
} as const;

/** Olhos esbugalhados da casa (jogador e inimigos): branco sujo e pupila. */
export const EYE_WHITE_HEX = 0xf4f0e6;
export const EYE_BLACK_HEX = 0x141414;

/**
 * Luz padrão da cena: a que vale antes de o céu do mapa aplicar a dele, a dos
 * retratos de inimigo e a do céu de mapa desconhecido.
 */
export const DEFAULT_LIGHT = {
  /** Fundo e névoa (quase preto arroxeado). */
  backdrop: 0x14121a,
  sun: 0xfff2d8,
  sunIntensity: 1.6,
  skyTint: 0xcfd8ff,
  groundTint: 0x403429,
  hemisphereIntensity: 1.1,
} as const;
