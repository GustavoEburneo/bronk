/**
 * Registro de eventos da tela de diagnóstico (tecla '): "o que está acontecendo"
 * em linhas com hora — partida, level-up, hit-stop, frame longo, erro. Anel de
 * capacidade fixa: linha nova expulsa a mais antiga. Linhas IGUAIS em
 * sequência viram uma só com contador (×N), para uma rajada não varrer o
 * resto do histórico.
 */

export const DEBUG_LOG_CAPACITY = 200;

export interface DebugLogEntry {
  /** Relógio de quem registrou (ms desde o carregamento da página). */
  atMs: number;
  text: string;
  /** Repetições consecutivas da mesma linha (1 = única). */
  count: number;
}

export interface DebugLog {
  push(text: string, atMs: number): void;
  /** Até `max` linhas mais recentes, da mais antiga para a mais nova. */
  recent(max: number): DebugLogEntry[];
  /** Muda a cada `push`: quem exibe só redesenha quando isto mudou. */
  readonly revision: number;
}

export function createDebugLog(capacity: number = DEBUG_LOG_CAPACITY): DebugLog {
  const entries: DebugLogEntry[] = [];
  let revision = 0;

  return {
    push(text: string, atMs: number): void {
      revision++;
      const last = entries[entries.length - 1];
      if (last !== undefined && last.text === text) {
        last.count++;
        last.atMs = atMs;
        return;
      }
      entries.push({ atMs, text, count: 1 });
      if (entries.length > capacity) entries.shift();
    },
    recent(max: number): DebugLogEntry[] {
      return entries.slice(Math.max(0, entries.length - max));
    },
    get revision(): number {
      return revision;
    },
  };
}

/** `83456` → `01:23.4` (minutos:segundos.décimos desde o carregamento). */
export function formatLogTime(atMs: number): string {
  const tenths = Math.max(0, Math.floor(atMs / 100));
  const minutes = Math.floor(tenths / 600);
  const seconds = Math.floor((tenths % 600) / 10);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths % 10}`;
}

export function formatLogEntry(entry: DebugLogEntry): string {
  const repeat = entry.count > 1 ? ` (×${entry.count})` : '';
  return `${formatLogTime(entry.atMs)}  ${entry.text}${repeat}`;
}
