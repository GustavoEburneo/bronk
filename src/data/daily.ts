/**
 * Desafio do dia (2026-12-03): a MESMA run para todo mundo num dia — semente,
 * personagem e mapa saem de um hash da data. Módulo puro: quem lê o relógio é
 * o integrador (`main.ts`), que passa a chave do dia.
 */
import type { GameData } from './tables';

export interface DailyChallenge {
  /** "AAAA-MM-DD" no fuso de Brasília. */
  dateKey: string;
  /** Semente da simulação (inteiro > 0). */
  seed: number;
  characterId: string;
  mapId: string;
}

/** Resultado de uma tentativa (o que o cofre guarda como melhor do dia). */
export interface DailyResult {
  timeSec: number;
  kills: number;
  level: number;
  won: boolean;
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
/** Brasília é UTC−3 o ano inteiro (sem horário de verão desde 2019). */
const BRASILIA_OFFSET_MS = -3 * 60 * 60 * 1000;

/** Chave "AAAA-MM-DD" do dia em Brasília para um instante (ms desde a época). */
export function brasiliaDateKey(nowMs: number): string {
  return new Date(nowMs + BRASILIA_OFFSET_MS).toISOString().slice(0, 10);
}

/** A chave tem o formato de data E é um dia que existe? */
export function isDateKey(value: string): boolean {
  if (!DATE_KEY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** FNV-1a de 32 bits: hash estável entre máquinas e navegadores. */
function hash32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** O desafio do dia `dateKey`. Lança em chave inválida (bug do chamador). */
export function dailyChallengeFor(dateKey: string, data: GameData): DailyChallenge {
  if (!isDateKey(dateKey)) throw new Error(`data de desafio inválida: ${dateKey}`);
  const maps = data.maps.filter((map) => map.playable);
  // Hashes independentes: o mapa não fica amarrado ao personagem.
  const character = data.characters[hash32(`${dateKey}:personagem`) % data.characters.length]!;
  const map = maps[hash32(`${dateKey}:mapa`) % maps.length]!;
  return {
    dateKey,
    seed: hash32(`${dateKey}:seed`) || 1,
    characterId: character.id,
    mapId: map.id,
  };
}

/**
 * `candidate` é melhor que `best`? Vitória ganha de derrota; entre vitórias,
 * a mais RÁPIDA; entre derrotas, a que durou MAIS (desempate: mais abates).
 */
export function isBetterDaily(candidate: DailyResult, best: DailyResult | null): boolean {
  if (best === null) return true;
  if (candidate.won !== best.won) return candidate.won;
  if (candidate.timeSec !== best.timeSec) {
    return candidate.won ? candidate.timeSec < best.timeSec : candidate.timeSec > best.timeSec;
  }
  return candidate.kills > best.kills;
}

function clock(seconds: number): string {
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Resumo de uma linha de um resultado ("🏆 9:41 · 812 abates · Nv 23"). */
export function dailyResultLine(result: DailyResult): string {
  const head = result.won ? '🏆 venceu em' : '💀 durou';
  return `${head} ${clock(result.timeSec)} · ${result.kills} abates · Nv ${result.level}`;
}

/** Texto para compartilhar (sem dado pessoal: só o desafio e o resultado). */
export function dailyShareText(
  challenge: DailyChallenge,
  result: DailyResult,
  data: GameData,
): string {
  const character = data.characters.find((def) => def.id === challenge.characterId);
  const map = data.maps.find((def) => def.id === challenge.mapId);
  return (
    `BRonk — Desafio do dia ${challenge.dateKey}\n` +
    `${character?.name ?? challenge.characterId} em ${map?.name ?? challenge.mapId}\n` +
    dailyResultLine(result)
  );
}
