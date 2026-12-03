import { describe, expect, it } from 'vitest';
import { gameData } from './tables';
import {
  brasiliaDateKey,
  dailyChallengeFor,
  dailyResultLine,
  dailyShareText,
  isBetterDaily,
  isDateKey,
} from './daily';

describe('desafio do dia', () => {
  it('a mesma data dá sempre o mesmo desafio; ids válidos e mapa jogável', () => {
    const a = dailyChallengeFor('2026-12-03', gameData);
    const b = dailyChallengeFor('2026-12-03', gameData);
    expect(a).toEqual(b);
    expect(a.seed).toBeGreaterThan(0);
    expect(Number.isInteger(a.seed)).toBe(true);
    expect(gameData.characters.some((def) => def.id === a.characterId)).toBe(true);
    expect(gameData.maps.some((def) => def.id === a.mapId && def.playable)).toBe(true);
  });

  it('ao longo de 60 dias as sementes não repetem e todo personagem e mapa aparecem', () => {
    const seeds = new Set<number>();
    const characters = new Set<string>();
    const maps = new Set<string>();
    const start = Date.UTC(2026, 11, 1, 12);
    for (let day = 0; day < 60; day++) {
      const challenge = dailyChallengeFor(brasiliaDateKey(start + day * 86_400_000), gameData);
      seeds.add(challenge.seed);
      characters.add(challenge.characterId);
      maps.add(challenge.mapId);
    }
    expect(seeds.size).toBe(60);
    expect(characters.size).toBe(gameData.characters.length);
    expect(maps.size).toBe(gameData.maps.filter((map) => map.playable).length);
  });

  it('o dia vira à meia-noite de Brasília (03:00 UTC)', () => {
    expect(brasiliaDateKey(Date.UTC(2026, 11, 4, 2, 59))).toBe('2026-12-03');
    expect(brasiliaDateKey(Date.UTC(2026, 11, 4, 3, 0))).toBe('2026-12-04');
  });

  it('chave inválida é recusada', () => {
    expect(isDateKey('2026-12-03')).toBe(true);
    expect(isDateKey('2026-02-30')).toBe(false);
    expect(isDateKey('03/12/2026')).toBe(false);
    expect(() => dailyChallengeFor('ontem', gameData)).toThrow(/inválida/);
  });

  it('melhor resultado: vitória > derrota; vitória mais rápida; derrota mais longa', () => {
    const lost = { timeSec: 300, kills: 200, level: 10, won: false };
    const won = { timeSec: 700, kills: 900, level: 25, won: true };
    expect(isBetterDaily(lost, null)).toBe(true);
    expect(isBetterDaily(won, lost)).toBe(true);
    expect(isBetterDaily(lost, won)).toBe(false);
    expect(isBetterDaily({ ...won, timeSec: 650 }, won)).toBe(true);
    expect(isBetterDaily({ ...won, timeSec: 750 }, won)).toBe(false);
    expect(isBetterDaily({ ...lost, timeSec: 320 }, lost)).toBe(true);
    expect(isBetterDaily({ ...lost, timeSec: 100 }, lost)).toBe(false);
    expect(isBetterDaily({ ...lost, kills: 201 }, lost)).toBe(true);
    expect(isBetterDaily(lost, lost)).toBe(false);
  });

  it('textos do resultado', () => {
    const result = { timeSec: 581.7, kills: 812, level: 23, won: true };
    expect(dailyResultLine(result)).toBe('🏆 venceu em 9:41 · 812 abates · Nv 23');
    const challenge = dailyChallengeFor('2026-12-03', gameData);
    const text = dailyShareText(challenge, result, gameData);
    expect(text).toContain('Desafio do dia 2026-12-03');
    expect(text.split('\n')).toHaveLength(3);
  });
});
