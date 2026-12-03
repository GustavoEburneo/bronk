/**
 * Batida da run (2026-12-03, GDD "Leva Dopamina e Identidade"): sequenciador
 * de passos 100% sintetizado. As CAMADAS entram conforme a intensidade da
 * partida (inimigos vivos + combo), então a música cresce junto com a horda:
 *
 *   0,00+  ganzá (chocalho em colcheias, bem baixo)
 *   0,15+  bumbo
 *   0,40+  baixo
 *   0,70+  tamborim (teleco-teco sincopado)
 *
 * Agendamento no relógio do AudioContext com uma janela curta de antecedência
 * (padrão "lookahead"): o `update` roda por frame e só agenda as notas que
 * caem na janela — frame lento não desafina o tempo.
 */

/** Passos por compasso (semicolcheias em 4/4). */
export const STEPS = 16;
const BPM = 126;
const STEP_SECONDS = 60 / BPM / 4;
/** Antecedência de agendamento: cobre frames de até ~0,25 s. */
const LOOKAHEAD_SECONDS = 0.3;

export const LAYER_THRESHOLDS = { ganza: 0, bumbo: 0.15, baixo: 0.4, tamborim: 0.7 } as const;

/** Padrões por passo (1 = toca). */
const BUMBO = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0];
const GANZA = [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0];
const TAMBORIM = [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1];
/** Baixo: semitons acima de lá (55 Hz); -1 = silêncio. */
const BAIXO = [0, -1, -1, 0, -1, -1, 3, -1, -1, -1, 5, -1, -1, 3, -1, -1];

export interface MusicLayers {
  ganza: boolean;
  bumbo: boolean;
  baixo: boolean;
  tamborim: boolean;
}

/** Camadas ligadas para uma intensidade 0..1 (puro; testável sem WebAudio). */
export function layersFor(intensity: number): MusicLayers {
  return {
    ganza: intensity >= LAYER_THRESHOLDS.ganza,
    bumbo: intensity >= LAYER_THRESHOLDS.bumbo,
    baixo: intensity >= LAYER_THRESHOLDS.baixo,
    tamborim: intensity >= LAYER_THRESHOLDS.tamborim,
  };
}

export interface Music {
  /** Começa a tocar (idempotente). */
  start(): void;
  /** Para de agendar; as notas já agendadas (≤ 0,3 s) terminam sozinhas. */
  stop(): void;
  /** Intensidade-alvo 0..1; suavizada internamente. */
  setIntensity(value: number): void;
  /** Agenda as notas da janela; chamado 1×/frame. */
  update(): void;
}

export function createMusic(ctx: AudioContext, out: AudioNode, noise: AudioBuffer): Music {
  let playing = false;
  let nextStepAt = 0;
  let step = 0;
  let target = 0;
  let intensity = 0;

  function hit(at: number, freq: number, freqEnd: number, decay: number, peak: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, at);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, at + decay * 3);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, at);
    gain.gain.setTargetAtTime(0, at, decay);
    osc.connect(gain);
    gain.connect(out);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(at);
    osc.stop(at + decay * 6);
  }

  function shake(at: number, freq: number, decay: number, peak: number): void {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, at);
    gain.gain.setTargetAtTime(0, at, decay);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    source.start(at);
    source.stop(at + Math.min(0.09, decay * 6));
  }

  function bass(at: number, semitone: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 55 * Math.pow(2, semitone / 12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.5, at + 0.01);
    gain.gain.setTargetAtTime(0, at + 0.01, 0.07);
    osc.connect(gain);
    gain.connect(out);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(at);
    osc.stop(at + 0.4);
  }

  function scheduleStep(index: number, at: number): void {
    const layers = layersFor(intensity);
    if (layers.ganza && GANZA[index] === 1) shake(at, 6500, 0.012, index % 4 === 0 ? 0.1 : 0.06);
    if (layers.bumbo && BUMBO[index] === 1) hit(at, 120, 45, 0.05, 0.75);
    if (layers.baixo && BAIXO[index]! >= 0) bass(at, BAIXO[index]!);
    if (layers.tamborim && TAMBORIM[index] === 1) hit(at, 1250, 900, 0.012, 0.16);
  }

  return {
    start(): void {
      if (playing) return;
      playing = true;
      step = 0;
      nextStepAt = ctx.currentTime + 0.05;
    },
    stop(): void {
      playing = false;
    },
    setIntensity(value: number): void {
      target = Math.min(1, Math.max(0, value));
    },
    update(): void {
      if (!playing) return;
      // Sobe rápido (a horda chegou), desce devagar (a música não "desliga").
      intensity += (target - intensity) * (target > intensity ? 0.08 : 0.01);
      const now = ctx.currentTime;
      // Aba em segundo plano: não agenda a rajada do tempo perdido.
      if (nextStepAt < now - STEP_SECONDS) nextStepAt = now;
      while (nextStepAt < now + LOOKAHEAD_SECONDS) {
        scheduleStep(step, Math.max(nextStepAt, now));
        step = (step + 1) % STEPS;
        nextStepAt += STEP_SECONDS;
      }
    },
  };
}
