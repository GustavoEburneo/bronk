import type { AbilityDef } from '../data/characters';

/**
 * Exibíveis da habilidade equipada, por ramo da união (exaustivo por tipo).
 * A HUD e o menu de pausa mostram a mesma carta da habilidade.
 */
export const ABILITY_DISPLAY: Record<AbilityDef['kind'], { icon: string; label: string }> = {
  mordida: { icon: '🦷', label: 'Mordida' },
  cartas: { icon: '🃏', label: 'Cartas' },
  fumaca: { icon: '💨', label: 'Fumaça' },
};
