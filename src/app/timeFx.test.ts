import { describe, expect, it } from 'vitest';
import { FREEZE_MIN_INTERVAL_MS, createTimeFx } from './timeFx';

describe('timeFx: hit-stop e câmera lenta', () => {
  it('congela pela duração pedida e volta ao normal', () => {
    const fx = createTimeFx();
    expect(fx.scale(0)).toBe(1);
    expect(fx.freeze(50, 1000)).toBe(true);
    expect(fx.scale(1000)).toBe(0);
    expect(fx.scale(1049)).toBe(0);
    expect(fx.scale(1050)).toBe(1);
  });

  it('recusa congelar de novo dentro do intervalo mínimo', () => {
    const fx = createTimeFx();
    expect(fx.freeze(50, 1000)).toBe(true);
    expect(fx.freeze(50, 1000 + FREEZE_MIN_INTERVAL_MS - 1)).toBe(false);
    expect(fx.freeze(50, 1000 + FREEZE_MIN_INTERVAL_MS)).toBe(true);
  });

  it('câmera lenta começa depois do congelamento', () => {
    const fx = createTimeFx();
    fx.freeze(100, 0);
    fx.slow(0.3, 400, 0);
    expect(fx.scale(50)).toBe(0);
    expect(fx.scale(150)).toBe(0.3);
    expect(fx.scale(499)).toBe(0.3);
    expect(fx.scale(500)).toBe(1);
  });

  it('reset cancela os efeitos', () => {
    const fx = createTimeFx();
    fx.freeze(500, 0);
    fx.reset();
    expect(fx.scale(10)).toBe(1);
  });
});
