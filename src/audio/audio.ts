import type { World } from '../sim/world';
import type { RunSignals } from '../sim/runSignals';
import type { HitPlayback } from './hitGate';
import { MAX_SFX_VOICES, createHitGate } from './hitGate';
import type { Music } from './music';
import { createMusic } from './music';
import type { SfxContext, Voice } from './sfx';
import {
  playBallKick,
  playCardDrop,
  playCocoFall,
  playCocoImpact,
  playComboMilestone,
  playContractLost,
  playContractWon,
  playDefeat,
  playEnemyDeath,
  playExplosion,
  playHorn,
  playLevelUp,
  playOrb,
  playPhoneAnswer,
  playPhoneRing,
  playPlayerHurt,
  playRocketFire,
  playSizzle,
  playTopHit,
  playUiClick,
  playVictory,
  playZap,
} from './sfx';
import { WeaponFxKind } from '../sim/weaponState';

/**
 * O que a apresentação sabe do frame além do world (2026-12-03): os sinais
 * por diferença de estado e o combo — calculados UMA vez pelo integrador.
 */
export interface AudioFrame {
  signals: RunSignals;
  /** Abates em sequência (combo de apresentação). */
  combo: number;
  /** Índice do marco de combo alcançado neste frame, ou -1. */
  comboMilestone: number;
}

/**
 * Áudio 100% sintetizado por WebAudio (TECH, "Áudio sintetizado") — zero
 * assets, zero dependência. Espelha o render: consome a sim (lê world.events
 * como o render lê o estado, nunca destrutivamente), e a sim NUNCA importa
 * este módulo. Todo caminho degrada para SILÊNCIO: headless/autoplay
 * bloqueado/contexto ausente não pode quebrar nada nem sujar o console.
 */
export interface GameAudio {
  /** Idempotente; tenta criar/resumir o AudioContext. NUNCA lança. */
  unlock(): void;
  /** Zera estado de partida (dedup por tick, throttle). */
  beginMatch(): void;
  /** Para e desconecta TODA voz viva; nada vaza entre partidas. */
  endMatch(): void;
  /**
   * Lê world.events (toc de hit) e os sinais do frame (demais sons e batida);
   * chamado 1×/frame no afterFrame do gameLoop.
   */
  update(world: World, frame: AudioFrame): void;
  /** 0..1 — ligado ao slider de volume da tela CONFIGURAÇÕES (via main.ts). */
  setMasterVolume(v: number): void;
  /** 0..1 — volume só da batida (slider próprio nas CONFIGURAÇÕES). */
  setMusicVolume(v: number): void;
  /** Clique de UI (botões de telas e overlays). Mudo se o áudio não destravou. */
  uiClick(): void;
  /** Fecha o AudioContext (vida do app). */
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Síntese do "toc" de hit (caráter no GDD "Áudio v1"; números finais são
// hipótese de ouvido deste módulo — ajustar aqui, nunca na sim).
// ---------------------------------------------------------------------------

/** Ganho master conservador, calibrado de ouvido; o volume escolhido na tela
 * CONFIGURAÇÕES multiplica por cima (setMasterVolume). */
const MASTER_GAIN_DEFAULT = 0.3;

/** Fundamental do toc sorteada por hit em [180, 240] Hz (GDD: ≈ ±15%). */
const TOC_FREQ_MIN = 180;
const TOC_FREQ_MAX = 240;
/** Re-sorteia uma vez se o novo pitch sair a < 3% do anterior (anti-enjoo). */
const TOC_FREQ_MIN_DELTA = 0.03;

/** Pico do envelope do corpo do toc; ±20% sorteado por reprodução. */
const TOC_PEAK_GAIN = 0.4;
const TOC_GAIN_JITTER = 0.2;

/** Ataque < 5 ms (GDD): rampa linear até o pico. */
const TOC_ATTACK_SECONDS = 0.003;
/**
 * Constante de tempo do decay exponencial do corpo. τ = 13 ms deixa o toc a
 * ~1% do pico aos ~60 ms — dentro dos 40–80 ms do GDD, seco, sem cauda.
 */
const TOC_DECAY_TAU = 0.013;
/** Vida total da voz; o oscilador para aqui e dispara a auto-limpeza. */
const TOC_STOP_SECONDS = 0.09;

/** Estalo de ruído do ataque: ~10 ms de ruído branco, decay bem curto. */
const CLICK_GAIN_RATIO = 0.7; // relativo ao pico do corpo
const CLICK_DECAY_TAU = 0.004;
const CLICK_STOP_SECONDS = 0.03;

/**
 * Modulações do evento (GDD "Áudio v1"):
 * - `count >= 3` → −30% pitch, +25% ganho ("acertei o bolo", pulso pesado);
 * - `critCount > 0` → −25% pitch, +30% ganho (feedback do Dado Viciado).
 * Quando as DUAS valem, o CRÍTICO vence (decisão documentada): o som é o
 * único feedback do crítico na v1 — perder a leitura do Dado custa mais do
 * que perder a do bolo, que já tem feedback visual (a horda morrendo).
 */
const HEAVY_HIT_COUNT = 3;
const HEAVY_PITCH_MULT = 0.7;
const HEAVY_GAIN_MULT = 1.25;
const CRIT_PITCH_MULT = 0.75;
const CRIT_GAIN_MULT = 1.3;

/** Buffer de ruído compartilhado (pré-gerado no unlock; zero alocação por disparo). */
const NOISE_BUFFER_SECONDS = 0.1;

/** Ganho do barramento da batida sob o master (a música fica ATRÁS dos efeitos). */
const MUSIC_GAIN = 0.5;

/** Intervalos mínimos (s, relógio real) entre sons repetitivos. */
const ORB_MIN_INTERVAL = 0.045;
const DEATH_MIN_INTERVAL = 0.07;
/** Sem coleta por este tempo, a sequência de tons do orbe recomeça do grave. */
const ORB_CHAIN_RESET_SECONDS = 0.6;

/** Inimigos vivos que saturam a parcela de "horda" da intensidade da batida. */
const MUSIC_FULL_HORDE = 220;
/** Combo que satura a parcela de "combo" da intensidade da batida. */
const MUSIC_FULL_COMBO = 60;

/** Intervalo mínimo entre dois sons da MESMA arma (s reais). */
const WEAPON_MIN_INTERVAL = 0.09;
/** O pião acerta o tempo todo: o tique dele é bem mais espaçado. */
const WEAPON_TOP_MIN_INTERVAL = 0.22;

/** Quantos tipos de efeito de arma existem (dimensiona o throttle por tipo). */
const WEAPON_FX_KIND_COUNT = Object.keys(WeaponFxKind).length;

/** Som de um efeito de arma de run (`WeaponFxKind`). */
function playWeaponFx(sfx: SfxContext, kind: number): void {
  switch (kind) {
    case WeaponFxKind.RocketFire:
      playRocketFire(sfx);
      break;
    case WeaponFxKind.RocketBlast:
      playExplosion(sfx, true);
      break;
    case WeaponFxKind.BallKick:
      playBallKick(sfx);
      break;
    case WeaponFxKind.ChainZap:
      playZap(sfx);
      break;
    case WeaponFxKind.PuddleDrop:
      playSizzle(sfx);
      break;
    case WeaponFxKind.CocoFall:
      playCocoFall(sfx);
      break;
    case WeaponFxKind.CocoImpact:
      playCocoImpact(sfx);
      break;
    case WeaponFxKind.TopHit:
      playTopHit(sfx);
      break;
    default:
      break;
  }
}

export function createAudio(): GameAudio {
  const gate = createHitGate();
  const voices = new Set<Voice>();

  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let sfxBus: GainNode | null = null;
  let musicBus: GainNode | null = null;
  let music: Music | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let sfxContext: SfxContext | null = null;
  let masterVolume = 1;
  let musicVolume = 1;
  let orbStep = 0;
  let lastOrbAt = Number.NEGATIVE_INFINITY;
  let lastDeathAt = Number.NEGATIVE_INFINITY;
  /** Último toque de cada som de arma (índice = `WeaponFxKind`), em s reais. */
  const lastWeaponAt = new Float64Array(WEAPON_FX_KIND_COUNT).fill(Number.NEGATIVE_INFINITY);
  let disposed = false;
  let lastBaseFreq = 0;

  function unlock(): void {
    if (disposed) return;
    try {
      if (ctx === null) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (Ctor === undefined) return; // ambiente sem WebAudio: mudo em silêncio
        ctx = new Ctor();
        master = ctx.createGain();
        master.gain.value = MASTER_GAIN_DEFAULT * masterVolume;
        master.connect(ctx.destination);
        // Dois barramentos sob o master: efeitos e batida (volume próprio).
        sfxBus = ctx.createGain();
        sfxBus.connect(master);
        musicBus = ctx.createGain();
        musicBus.gain.value = MUSIC_GAIN * musicVolume;
        musicBus.connect(master);
        noiseBuffer = createNoiseBuffer(ctx);
        music = createMusic(ctx, musicBus, noiseBuffer);
      }
      if (ctx.state === 'suspended') {
        // resume() sem gesto rejeita a promise: engolir é a degradação certa.
        void ctx.resume().catch(() => {});
      }
    } catch {
      // Qualquer falha de WebAudio degrada para silêncio — nunca lança,
      // nunca loga (console limpo é contrato do verify:headless).
      ctx = null;
      master = null;
      sfxBus = null;
      musicBus = null;
      music = null;
      noiseBuffer = null;
    }
  }

  /** Contexto pronto para tocar efeitos, ou null (mudo/suspenso). */
  function readySfx(): SfxContext | null {
    if (ctx === null || sfxBus === null || noiseBuffer === null) return null;
    if (ctx.state !== 'running') return null; // suspenso: agendar soaria atrasado
    // Reaproveita o mesmo objeto enquanto o contexto for o mesmo (roda todo frame).
    const stale =
      sfxContext === null ||
      sfxContext.ctx !== ctx ||
      sfxContext.out !== sfxBus ||
      sfxContext.noise !== noiseBuffer;
    if (stale) {
      sfxContext = { ctx, out: sfxBus, noise: noiseBuffer, voices };
    }
    return sfxContext;
  }

  /** Toca protegendo o frame: falha de síntese degrada para silêncio. */
  function safely(play: () => void): void {
    try {
      play();
    } catch {
      // nunca lança, nunca loga (console limpo é contrato do verify:headless)
    }
  }

  function resetMatchState(): void {
    gate.reset();
    orbStep = 0;
    lastOrbAt = Number.NEGATIVE_INFINITY;
    lastDeathAt = Number.NEGATIVE_INFINITY;
    lastWeaponAt.fill(Number.NEGATIVE_INFINITY);
  }

  function stopVoice(voice: Voice): void {
    for (const source of voice.sources) {
      try {
        source.onended = null;
        source.stop();
      } catch {
        // stop() em fonte já parada lança em algumas implementações — ignorar.
      }
    }
    for (const node of voice.nodes) node.disconnect();
  }

  /** Sorteio de apresentação (Math.random é permitido AQUI, nunca na sim). */
  function rollBaseFreq(): number {
    let freq = TOC_FREQ_MIN + Math.random() * (TOC_FREQ_MAX - TOC_FREQ_MIN);
    if (lastBaseFreq > 0 && Math.abs(freq - lastBaseFreq) / lastBaseFreq < TOC_FREQ_MIN_DELTA) {
      // Nunca dois tocs seguidos idênticos: re-sorteia UMA vez (GDD).
      freq = TOC_FREQ_MIN + Math.random() * (TOC_FREQ_MAX - TOC_FREQ_MIN);
    }
    lastBaseFreq = freq;
    return freq;
  }

  function playToc(context: AudioContext, out: AudioNode, noise: AudioBuffer, hit: HitPlayback): void {
    let pitchMult = 1;
    let gainMult = 1;
    if (hit.critCount > 0) {
      pitchMult = CRIT_PITCH_MULT;
      gainMult = CRIT_GAIN_MULT;
    } else if (hit.count >= HEAVY_HIT_COUNT) {
      pitchMult = HEAVY_PITCH_MULT;
      gainMult = HEAVY_GAIN_MULT;
    }

    const freq = rollBaseFreq() * pitchMult;
    const peak =
      TOC_PEAK_GAIN * gainMult * (1 + (Math.random() * 2 - 1) * TOC_GAIN_JITTER);
    const t0 = context.currentTime;

    // Corpo: triângulo com ataque de 3 ms e decay exponencial — o "toc".
    const osc = context.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const oscGain = context.createGain();
    oscGain.gain.setValueAtTime(0, t0);
    oscGain.gain.linearRampToValueAtTime(peak, t0 + TOC_ATTACK_SECONDS);
    oscGain.gain.setTargetAtTime(0, t0 + TOC_ATTACK_SECONDS, TOC_DECAY_TAU);
    osc.connect(oscGain);
    oscGain.connect(out);

    // Estalo: ~10 ms do buffer de ruído compartilhado no ataque.
    const click = context.createBufferSource();
    click.buffer = noise;
    const clickGain = context.createGain();
    clickGain.gain.setValueAtTime(peak * CLICK_GAIN_RATIO, t0);
    clickGain.gain.setTargetAtTime(0, t0, CLICK_DECAY_TAU);
    click.connect(clickGain);
    clickGain.connect(out);

    const voice: Voice = { sources: [osc, click], nodes: [osc, oscGain, click, clickGain] };
    voices.add(voice);
    // Auto-limpeza no fim da voz; o corpo (osc) é a fonte mais longa.
    osc.onended = () => {
      voices.delete(voice);
      for (const node of voice.nodes) node.disconnect();
    };

    osc.start(t0);
    osc.stop(t0 + TOC_STOP_SECONDS);
    click.start(t0);
    click.stop(t0 + CLICK_STOP_SECONDS);
  }

  return {
    unlock,

    beginMatch(): void {
      resetMatchState();
    },

    endMatch(): void {
      // Espelho do dispose do render: nenhum nó sobrevive à partida.
      for (const voice of voices) stopVoice(voice);
      voices.clear();
      music?.stop();
      resetMatchState();
    },

    update(world: World, frame: AudioFrame): void {
      // O gate roda SEMPRE (mesmo mudo): dedup por tickCount e throttle ficam
      // coerentes, e destravar o áudio no meio da partida não re-toca nada.
      const now = performance.now() / 1000;
      const hits = gate.collect(world, now);
      const sfx = readySfx();
      if (sfx === null) return;

      for (const hit of hits) {
        if (voices.size >= MAX_SFX_VOICES) break; // teto: descarta, nunca enfileira
        safely(() => playToc(sfx.ctx, sfx.out, sfx.noise, hit));
      }

      const { signals } = frame;
      if (signals.newWorld) {
        orbStep = 0;
        if (world.status === 'running') music?.start();
      }

      // Repetitivos (orbe, morte): throttle por relógio real + teto de vozes.
      if (signals.orbs > 0 && now - lastOrbAt >= ORB_MIN_INTERVAL && voices.size < MAX_SFX_VOICES) {
        if (now - lastOrbAt > ORB_CHAIN_RESET_SECONDS) orbStep = 0;
        lastOrbAt = now;
        const step = orbStep++;
        safely(() => playOrb(sfx, step));
      }
      if (signals.heavyKills > 0) {
        lastDeathAt = now;
        safely(() => playEnemyDeath(sfx, true));
      } else if (
        signals.kills > 0 &&
        now - lastDeathAt >= DEATH_MIN_INTERVAL &&
        voices.size < MAX_SFX_VOICES
      ) {
        lastDeathAt = now;
        safely(() => playEnemyDeath(sfx, false));
      }

      // Raros e importantes: tocam sempre (não disputam o teto de vozes).
      if (signals.levelUps > 0) safely(() => playLevelUp(sfx));
      if (signals.hurt) safely(() => playPlayerHurt(sfx));
      if (signals.cardDrops.length > 0) safely(() => playCardDrop(sfx));
      if (signals.orelhoesRinging > 0) safely(() => playPhoneRing(sfx));
      if (signals.orelhoesAnswered > 0) safely(() => playPhoneAnswer(sfx));
      if (signals.hazardWarnings > 0) safely(() => playHorn(sfx));
      if (signals.scratchCards > 0) safely(() => playCardDrop(sfx));
      if (signals.contractsWon > 0) safely(() => playContractWon(sfx));
      if (signals.contractsLost > 0) safely(() => playContractLost(sfx));
      // Botijão do mapa: mesma explosão do rojão, sem o pipocar de fogos.
      if (signals.explosions > 0) safely(() => playExplosion(sfx, false));
      // Armas de run: no máximo um som por tipo a cada intervalo (vários
      // disparos no mesmo frame viram um som só) e respeitando o teto de vozes.
      for (let n = 0; n < signals.weaponFx.length; n++) {
        const kind = signals.weaponFx[n]!;
        const gap = kind === WeaponFxKind.TopHit ? WEAPON_TOP_MIN_INTERVAL : WEAPON_MIN_INTERVAL;
        if (now - lastWeaponAt[kind]! < gap || voices.size >= MAX_SFX_VOICES) continue;
        lastWeaponAt[kind] = now;
        safely(() => playWeaponFx(sfx, kind));
      }
      if (frame.comboMilestone >= 0) {
        const tier = frame.comboMilestone;
        safely(() => playComboMilestone(sfx, tier));
      }
      if (signals.runEnded) {
        music?.stop();
        const won = world.status === 'victory';
        safely(() => (won ? playVictory(sfx) : playDefeat(sfx)));
      }

      // Batida: cresce com a horda e com o combo.
      if (music !== null) {
        const horde = Math.min(1, world.enemies.count / MUSIC_FULL_HORDE);
        const combo = Math.min(1, frame.combo / MUSIC_FULL_COMBO);
        music.setIntensity(horde * 0.75 + combo * 0.25);
        // try direto (sem `safely`): este trecho roda todo frame, sem closure.
        try {
          music.update();
        } catch {
          // falha de síntese degrada para silêncio
        }
      }
    },

    setMasterVolume(v: number): void {
      masterVolume = Math.min(1, Math.max(0, v));
      if (master !== null) master.gain.value = MASTER_GAIN_DEFAULT * masterVolume;
    },

    setMusicVolume(v: number): void {
      musicVolume = Math.min(1, Math.max(0, v));
      if (musicBus !== null) musicBus.gain.value = MUSIC_GAIN * musicVolume;
    },

    uiClick(): void {
      const sfx = readySfx();
      if (sfx === null) return;
      safely(() => playUiClick(sfx));
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      for (const voice of voices) stopVoice(voice);
      voices.clear();
      music?.stop();
      music = null;
      sfxBus?.disconnect();
      musicBus?.disconnect();
      sfxBus = null;
      musicBus = null;
      master?.disconnect();
      master = null;
      noiseBuffer = null;
      if (ctx !== null) {
        try {
          void ctx.close().catch(() => {});
        } catch {
          // fechar contexto já fechado lança em algumas implementações
        }
        ctx = null;
      }
    },
  };
}

/** Ruído branco pré-gerado uma vez no unlock e compartilhado entre as vozes. */
function createNoiseBuffer(context: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(context.sampleRate * NOISE_BUFFER_SECONDS));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
  return buffer;
}
