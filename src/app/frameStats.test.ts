import { describe, expect, it } from 'vitest';
import { createFrameStats } from './frameStats';

describe('frameStats: histórico de frames da tela de diagnóstico', () => {
  it('resume média, pior frame e frames lentos', () => {
    const stats = createFrameStats(8);
    for (const ms of [10, 10, 10, 50]) stats.record(ms);
    const summary = stats.summary();
    expect(summary.count).toBe(4);
    expect(summary.avgMs).toBe(20);
    expect(summary.fps).toBe(50);
    expect(summary.worstMs).toBe(50);
    expect(summary.worstFps).toBe(20);
    expect(summary.slowFrames).toBe(1);
  });

  it('ignora delta inválido e começa vazio', () => {
    const stats = createFrameStats(4);
    stats.record(0);
    stats.record(Number.NaN);
    expect(stats.summary().count).toBe(0);
    expect(stats.summary().fps).toBe(0);
  });

  it('o anel descarta os mais antigos e visita em ordem cronológica', () => {
    const stats = createFrameStats(3);
    for (const ms of [1, 2, 3, 4, 5]) stats.record(ms);
    const seen: number[] = [];
    stats.forEach((ms) => seen.push(ms));
    expect(seen).toEqual([3, 4, 5]);
    expect(stats.summary().worstMs).toBe(5);
    stats.reset();
    expect(stats.summary().count).toBe(0);
  });
});
