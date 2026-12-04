/**
 * Efeitos sonoros v2 (2026-12-03, GDD "Leva Dopamina e Identidade"): level-up,
 * coleta de orbe, morte de inimigo, dano no jogador, clique de UI, orelhão e
 * vinhetas de fim de run. 100% sintetizados, no molde do "toc" de hit: zero
 * assets, vozes curtas que se limpam sozinhas. Os números são hipótese de
 * ouvido deste módulo — ajustar AQUI, nunca na sim.
 */

/** Uma voz viva: fontes para parar e nós para desconectar. */
export interface Voice {
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
}

export interface SfxContext {
  ctx: AudioContext;
  /** Barramento de efeitos (já ligado ao master). */
  out: AudioNode;
  /** Ruído branco compartilhado (pré-gerado no unlock). */
  noise: AudioBuffer;
  /** Registro de vozes vivas do módulo de áudio (para o endMatch parar tudo). */
  voices: Set<Voice>;
}

interface ToneSpec {
  type: OscillatorType;
  freq: number;
  /** Frequência final (glide exponencial); ausente = nota fixa. */
  freqEnd?: number;
  /** Atraso do início em relação a agora (s). */
  delay?: number;
  attack: number;
  /** Constante de tempo do decay exponencial (s). */
  decay: number;
  /** Vida total da voz a partir do início (s). */
  stop: number;
  peak: number;
}

function register(sfx: SfxContext, longest: AudioScheduledSourceNode, voice: Voice): void {
  sfx.voices.add(voice);
  longest.onended = () => {
    sfx.voices.delete(voice);
    for (const node of voice.nodes) node.disconnect();
  };
}

function tone(sfx: SfxContext, spec: ToneSpec): void {
  const { ctx, out } = sfx;
  const t0 = ctx.currentTime + (spec.delay ?? 0);
  const osc = ctx.createOscillator();
  osc.type = spec.type;
  osc.frequency.setValueAtTime(spec.freq, t0);
  if (spec.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, spec.freqEnd), t0 + spec.stop);
  }
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(spec.peak, t0 + spec.attack);
  gain.gain.setTargetAtTime(0, t0 + spec.attack, spec.decay);
  osc.connect(gain);
  gain.connect(out);
  register(sfx, osc, { sources: [osc], nodes: [osc, gain] });
  osc.start(t0);
  osc.stop(t0 + spec.stop);
}

interface NoiseSpec {
  delay?: number;
  /** Filtro do estouro: passa-banda em `freq` (Hz) com fator `q`. */
  freq: number;
  q: number;
  decay: number;
  stop: number;
  peak: number;
}

function noiseBurst(sfx: SfxContext, spec: NoiseSpec): void {
  const { ctx, out, noise } = sfx;
  const t0 = ctx.currentTime + (spec.delay ?? 0);
  const source = ctx.createBufferSource();
  source.buffer = noise;
  source.loop = true; // o buffer tem 0,1 s; estouros mais longos dão a volta
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = spec.freq;
  filter.Q.value = spec.q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(spec.peak, t0);
  gain.gain.setTargetAtTime(0, t0, spec.decay);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  register(sfx, source, { sources: [source], nodes: [source, filter, gain] });
  source.start(t0);
  source.stop(t0 + spec.stop);
}

// ---------------------------------------------------------------------------
// Coleta de orbe: blip agudo cujo tom SOBE a cada coleta em sequência.
// ---------------------------------------------------------------------------

/** Escala pentatônica maior (semitons a partir da tônica), duas oitavas. */
const ORB_SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const ORB_BASE_FREQ = 660;

/** Frequência do blip para o degrau `step` da sequência (satura no topo). */
export function orbFrequency(step: number): number {
  const index = Math.min(Math.max(0, Math.floor(step)), ORB_SCALE.length - 1);
  return ORB_BASE_FREQ * Math.pow(2, ORB_SCALE[index]! / 12);
}

export function playOrb(sfx: SfxContext, step: number): void {
  tone(sfx, {
    type: 'sine',
    freq: orbFrequency(step),
    attack: 0.004,
    decay: 0.035,
    stop: 0.16,
    peak: 0.22,
  });
}

// ---------------------------------------------------------------------------
// Level-up: arpejo maior ascendente, brilhante.
// ---------------------------------------------------------------------------

const LEVEL_UP_NOTES = [523.25, 659.25, 783.99, 1046.5]; // dó–mi–sol–dó

export function playLevelUp(sfx: SfxContext): void {
  LEVEL_UP_NOTES.forEach((freq, i) => {
    tone(sfx, {
      type: 'triangle',
      freq,
      delay: i * 0.07,
      attack: 0.006,
      decay: i === LEVEL_UP_NOTES.length - 1 ? 0.16 : 0.07,
      stop: i === LEVEL_UP_NOTES.length - 1 ? 0.7 : 0.3,
      peak: 0.34,
    });
  });
}

// ---------------------------------------------------------------------------
// Morte de inimigo: estouro de ruído com um "pop" grave por baixo.
// ---------------------------------------------------------------------------

export function playEnemyDeath(sfx: SfxContext, heavy: boolean): void {
  noiseBurst(sfx, {
    freq: heavy ? 700 : 1500 + Math.random() * 700,
    q: 0.9,
    decay: heavy ? 0.07 : 0.03,
    stop: heavy ? 0.4 : 0.16,
    peak: heavy ? 0.5 : 0.26,
  });
  tone(sfx, {
    type: 'sine',
    freq: heavy ? 150 : 300,
    freqEnd: heavy ? 50 : 110,
    attack: 0.003,
    decay: heavy ? 0.08 : 0.035,
    stop: heavy ? 0.4 : 0.16,
    peak: heavy ? 0.5 : 0.2,
  });
}

// ---------------------------------------------------------------------------
// Dano no jogador: batida grave e seca, com um raspão de ruído.
// ---------------------------------------------------------------------------

export function playPlayerHurt(sfx: SfxContext): void {
  tone(sfx, {
    type: 'sawtooth',
    freq: 150,
    freqEnd: 55,
    attack: 0.003,
    decay: 0.06,
    stop: 0.3,
    peak: 0.5,
  });
  noiseBurst(sfx, { freq: 420, q: 0.7, decay: 0.04, stop: 0.2, peak: 0.34 });
}

// ---------------------------------------------------------------------------
// UI: clique curto.
// ---------------------------------------------------------------------------

export function playUiClick(sfx: SfxContext): void {
  tone(sfx, { type: 'square', freq: 880, attack: 0.002, decay: 0.012, stop: 0.07, peak: 0.12 });
}

// ---------------------------------------------------------------------------
// Figurinha: plim duplo.
// ---------------------------------------------------------------------------

export function playCardDrop(sfx: SfxContext): void {
  tone(sfx, { type: 'sine', freq: 1318.5, attack: 0.004, decay: 0.06, stop: 0.3, peak: 0.26 });
  tone(sfx, {
    type: 'sine',
    freq: 1760,
    delay: 0.08,
    attack: 0.004,
    decay: 0.09,
    stop: 0.42,
    peak: 0.26,
  });
}

// ---------------------------------------------------------------------------
// Orelhão: toque de telefone (duas notas alternadas) e "atendeu".
// ---------------------------------------------------------------------------

export function playPhoneRing(sfx: SfxContext): void {
  for (let i = 0; i < 6; i++) {
    tone(sfx, {
      type: 'square',
      freq: i % 2 === 0 ? 1400 : 1150,
      delay: i * 0.055,
      attack: 0.003,
      decay: 0.02,
      stop: 0.06,
      peak: 0.13,
    });
  }
}

/** Buzina do veículo da cidade: duas buzinadas de acorde áspero. */
export function playHorn(sfx: SfxContext): void {
  for (const delay of [0, 0.34]) {
    for (const freq of [311.13, 392]) {
      tone(sfx, {
        type: 'sawtooth',
        freq,
        delay,
        attack: 0.01,
        decay: 0.2,
        stop: 0.3,
        peak: 0.2,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// "Caiu do Caminhão": buzina alegre de entrega (três notas subindo, bem
// diferente da buzina grave do veículo que fere), arma nova e "o povo levou".
// ---------------------------------------------------------------------------

export function playDeliveryHorn(sfx: SfxContext): void {
  [523.25, 659.25, 783.99, 659.25, 783.99].forEach((freq, i) => {
    tone(sfx, {
      type: 'square',
      freq,
      delay: i * 0.11,
      attack: 0.006,
      decay: 0.08,
      stop: 0.2,
      peak: 0.16,
    });
  });
}

export function playCrateTaken(sfx: SfxContext): void {
  [392, 523.25, 659.25, 1046.5].forEach((freq, i) => {
    tone(sfx, {
      type: 'triangle',
      freq,
      delay: i * 0.06,
      attack: 0.005,
      decay: i === 3 ? 0.2 : 0.06,
      stop: i === 3 ? 0.6 : 0.25,
      peak: 0.3,
    });
  });
}

export function playCrateLost(sfx: SfxContext): void {
  [392, 329.63, 261.63].forEach((freq, i) => {
    tone(sfx, {
      type: 'sawtooth',
      freq,
      delay: i * 0.14,
      attack: 0.01,
      decay: 0.12,
      stop: 0.3,
      peak: 0.14,
    });
  });
}

export function playPhoneAnswer(sfx: SfxContext): void {
  tone(sfx, { type: 'triangle', freq: 392, attack: 0.004, decay: 0.05, stop: 0.2, peak: 0.3 });
  tone(sfx, {
    type: 'triangle',
    freq: 587.33,
    delay: 0.09,
    attack: 0.004,
    decay: 0.09,
    stop: 0.4,
    peak: 0.3,
  });
}

export function playContractWon(sfx: SfxContext): void {
  [659.25, 783.99, 1046.5].forEach((freq, i) => {
    tone(sfx, {
      type: 'triangle',
      freq,
      delay: i * 0.06,
      attack: 0.004,
      decay: 0.08,
      stop: 0.4,
      peak: 0.28,
    });
  });
}

export function playContractLost(sfx: SfxContext): void {
  tone(sfx, { type: 'sawtooth', freq: 233, freqEnd: 110, attack: 0.006, decay: 0.12, stop: 0.5, peak: 0.26 });
}

// ---------------------------------------------------------------------------
// Marco de combo: nota curta e brilhante, mais aguda a cada marco.
// ---------------------------------------------------------------------------

export function playComboMilestone(sfx: SfxContext, tier: number): void {
  const base = 440 * Math.pow(2, Math.min(tier, 6) / 6);
  tone(sfx, { type: 'square', freq: base, attack: 0.004, decay: 0.05, stop: 0.22, peak: 0.16 });
  tone(sfx, {
    type: 'square',
    freq: base * 1.5,
    delay: 0.06,
    attack: 0.004,
    decay: 0.08,
    stop: 0.34,
    peak: 0.16,
  });
}

// ---------------------------------------------------------------------------
// Fim de run: derrota (descida) e vitória (fanfarra curta).
// ---------------------------------------------------------------------------

export function playDefeat(sfx: SfxContext): void {
  [392, 329.63, 261.63, 196].forEach((freq, i) => {
    tone(sfx, {
      type: 'triangle',
      freq,
      delay: i * 0.16,
      attack: 0.01,
      decay: 0.14,
      stop: 0.7,
      peak: 0.3,
    });
  });
}

export function playVictory(sfx: SfxContext): void {
  [523.25, 523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    tone(sfx, {
      type: 'square',
      freq,
      delay: i * 0.12,
      attack: 0.006,
      decay: i === 4 ? 0.3 : 0.08,
      stop: i === 4 ? 1.2 : 0.3,
      peak: 0.2,
    });
  });
}

// ---------------------------------------------------------------------------
// Armas de run (2026-12-03) e explosões: um som curto por tipo de efeito.
// ---------------------------------------------------------------------------

/** Rojão saindo: assobio que sobe + chiado do pavio. */
export function playRocketFire(sfx: SfxContext): void {
  tone(sfx, { type: 'sawtooth', freq: 520, freqEnd: 1900, attack: 0.01, decay: 0.09, stop: 0.26, peak: 0.07 });
  noiseBurst(sfx, { freq: 5200, q: 1.2, decay: 0.07, stop: 0.22, peak: 0.07 });
}

/**
 * Explosão (rojão, coco não — botijão sim): baque grave + estouro de ruído e,
 * no rojão, o pipocar de fogos por cima (`festive`).
 */
export function playExplosion(sfx: SfxContext, festive: boolean): void {
  tone(sfx, { type: 'sine', freq: 150, freqEnd: 38, attack: 0.004, decay: 0.12, stop: 0.42, peak: 0.42 });
  noiseBurst(sfx, { freq: 420, q: 0.7, decay: 0.11, stop: 0.4, peak: 0.34 });
  if (!festive) return;
  for (let n = 0; n < 3; n++) {
    noiseBurst(sfx, { delay: 0.07 + n * 0.055, freq: 3600 + n * 900, q: 2.5, decay: 0.022, stop: 0.09, peak: 0.12 });
  }
}

/** Chute no capotão: baque de couro, seco. */
export function playBallKick(sfx: SfxContext): void {
  tone(sfx, { type: 'sine', freq: 210, freqEnd: 70, attack: 0.003, decay: 0.05, stop: 0.16, peak: 0.34 });
  noiseBurst(sfx, { freq: 1100, q: 1.4, decay: 0.018, stop: 0.07, peak: 0.16 });
}

/** Gato de Luz: estalo elétrico descendo, com zumbido em dois tempos. */
export function playZap(sfx: SfxContext): void {
  tone(sfx, { type: 'square', freq: 1700, freqEnd: 180, attack: 0.002, decay: 0.05, stop: 0.16, peak: 0.07 });
  tone(sfx, { type: 'sawtooth', delay: 0.05, freq: 2300, freqEnd: 400, attack: 0.002, decay: 0.035, stop: 0.12, peak: 0.05 });
  noiseBurst(sfx, { freq: 6200, q: 3, decay: 0.03, stop: 0.12, peak: 0.12 });
}

/** Dendê caindo na brasa: chiado de fritura + bolha. */
export function playSizzle(sfx: SfxContext): void {
  noiseBurst(sfx, { freq: 5200, q: 0.9, decay: 0.16, stop: 0.55, peak: 0.1 });
  tone(sfx, { type: 'sine', delay: 0.05, freq: 210, freqEnd: 380, attack: 0.01, decay: 0.05, stop: 0.16, peak: 0.1 });
}

/** Coco despencando: assobio que desce. */
export function playCocoFall(sfx: SfxContext): void {
  tone(sfx, { type: 'sine', freq: 1500, freqEnd: 420, attack: 0.02, decay: 0.3, stop: 0.6, peak: 0.05 });
}

/** Coco rachando no chão: "toc" oco de madeira + baque. */
export function playCocoImpact(sfx: SfxContext): void {
  tone(sfx, { type: 'triangle', freq: 330, freqEnd: 150, attack: 0.002, decay: 0.045, stop: 0.16, peak: 0.34 });
  tone(sfx, { type: 'sine', freq: 110, freqEnd: 50, attack: 0.004, decay: 0.08, stop: 0.26, peak: 0.26 });
  noiseBurst(sfx, { freq: 800, q: 1.1, decay: 0.035, stop: 0.14, peak: 0.2 });
}

/** Pião ralando alguém: tique de madeira bem curto. */
export function playTopHit(sfx: SfxContext): void {
  tone(sfx, { type: 'triangle', freq: 980, freqEnd: 620, attack: 0.002, decay: 0.02, stop: 0.07, peak: 0.1 });
}
