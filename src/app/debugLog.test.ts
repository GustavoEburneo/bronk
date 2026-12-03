import { describe, expect, it } from 'vitest';
import { createDebugLog, formatLogEntry, formatLogTime } from './debugLog';

describe('debugLog: registro de eventos da tela de diagnóstico', () => {
  it('guarda em ordem e devolve só as mais recentes', () => {
    const log = createDebugLog(10);
    log.push('a', 0);
    log.push('b', 100);
    log.push('c', 200);
    expect(log.recent(2).map((entry) => entry.text)).toEqual(['b', 'c']);
    expect(log.revision).toBe(3);
  });

  it('junta linhas iguais em sequência num contador', () => {
    const log = createDebugLog(10);
    log.push('frame longo', 0);
    log.push('frame longo', 500);
    log.push('outra', 600);
    const lines = log.recent(10);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({ atMs: 500, text: 'frame longo', count: 2 });
    expect(formatLogEntry(lines[0]!)).toBe('00:00.5  frame longo (×2)');
  });

  it('expulsa a linha mais antiga ao estourar a capacidade', () => {
    const log = createDebugLog(2);
    log.push('a', 0);
    log.push('b', 1);
    log.push('c', 2);
    expect(log.recent(10).map((entry) => entry.text)).toEqual(['b', 'c']);
  });

  it('formata a hora como minutos:segundos.décimos', () => {
    expect(formatLogTime(0)).toBe('00:00.0');
    expect(formatLogTime(83456)).toBe('01:23.4');
  });
});
