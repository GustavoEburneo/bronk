/**
 * Cores numéricas compartilhadas pelos materiais do render. As tintas de
 * cartaz são as MESMAS de `INK` em worldTextures.ts (lá em string, para o
 * canvas) e de `theme/tokens.ts` — o render não importa de theme/ui, então a
 * cópia é consciente: mudou uma, mude as três.
 */
export const INK_HEX = {
  preto: 0x1a1612,
  papel: 0xe4d6b0,
  verde: 0x3f8a4a,
  verdeFundo: 0x2c5a36,
  amarelo: 0xe0b021,
  azul: 0x2f4a9c,
  vermelho: 0xc2291f,
  laranja: 0xd9691e,
} as const;

/**
 * Olhos esbugalhados da casa (jogador e inimigos): branco amarelado de quem
 * não dormiu (as veias e a pálpebra vêm da textura de `eyeTexture.ts`) e pupila.
 */
export const EYE_WHITE_HEX = 0xf0e2c2;
export const EYE_BLACK_HEX = 0x141414;

/**
 * Luz padrão da cena: a que vale antes de o céu do mapa aplicar a dele, a dos
 * retratos de inimigo e a do céu de mapa desconhecido.
 */
export const DEFAULT_LIGHT = {
  /** Fundo e névoa (quase preto arroxeado). */
  backdrop: 0x14121a,
  // Sol de mormaço: branco puxado para a poeira, não o amarelo de desenho.
  sun: 0xf2e2c0,
  sunIntensity: 1.6,
  skyTint: 0xc4c8d6,
  groundTint: 0x45382a,
  // Um tanto acima do que era (1.1): compensa o banho de encardido das
  // texturas (canvasTexture.ts) para a leitura de inimigo não escurecer.
  hemisphereIntensity: 1.17,
} as const;
