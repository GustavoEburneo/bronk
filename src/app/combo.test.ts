import { describe, expect, it } from 'vitest';
import { COMBO_MILESTONES, COMBO_WINDOW_SECONDS, createComboTracker } from './combo';

describe('combo de abates (apresentação)', () => {
  it('soma abates em sequência e zera depois da janela sem abate', () => {
    const combo = createComboTracker();
    expect(combo.update(3, 1).count).toBe(3);
    expect(combo.update(2, 2).count).toBe(5);
    expect(combo.update(0, 2 + COMBO_WINDOW_SECONDS - 0.01).count).toBe(5);
    expect(combo.update(0, 2 + COMBO_WINDOW_SECONDS + 0.01).count).toBe(0);
  });

  it('relógio parado (pausa/escolha de melhoria) não derruba o combo', () => {
    const combo = createComboTracker();
    combo.update(4, 10);
    for (let i = 0; i < 600; i++) expect(combo.update(0, 10).count).toBe(4);
  });

  it('sinaliza o marco só no frame em que é cruzado', () => {
    const combo = createComboTracker();
    const first = COMBO_MILESTONES[0]!.at;
    expect(combo.update(first - 1, 1).milestone).toBe(-1);
    expect(combo.update(1, 1.1).milestone).toBe(0);
    expect(combo.update(1, 1.2).milestone).toBe(-1);
  });

  it('lote grande que pula marcos sinaliza o maior', () => {
    const combo = createComboTracker();
    expect(combo.update(COMBO_MILESTONES[2]!.at, 1).milestone).toBe(2);
  });

  it('timeLeft vai de 1 a 0 dentro da janela', () => {
    const combo = createComboTracker();
    expect(combo.update(1, 5).timeLeft).toBe(1);
    expect(combo.update(0, 5 + COMBO_WINDOW_SECONDS / 2).timeLeft).toBeCloseTo(0.5);
  });
});
