import { WEAPON_FX_CAPACITY } from './weaponState';
import type { World } from './world';

/**
 * Sinais de APRESENTAÇÃO de um frame (2026-12-03): o que aconteceu na run
 * desde o frame anterior, derivado por DIFERENÇA DE ESTADO do world (contadores
 * e marcas de tick), nunca de `world.events` — o array de eventos guarda só o
 * lote do último tick e perde o que houve em frames com vários ticks.
 *
 * Leitor puro: não escreve no world, não consome RNG, não tem relógio. Vive ao
 * lado da sim (e não em `audio`/`ui`/`app`) porque os três consomem o mesmo
 * retrato do frame; quem coleta é o integrador (main.ts), UMA vez por frame.
 */
export interface RunSignals {
  /** Mundo trocado (restart/partida nova): linha de base refeita, sem sinais. */
  newWorld: boolean;
  /** Níveis ganhos no frame. */
  levelUps: number;
  /** Orbes de XP coletados no frame. */
  orbs: number;
  /** Abates no frame (todos os tipos). */
  kills: number;
  /** Abates de tipos "pesados" (`xpValue >= HEAVY_KILL_XP`): pedem hit-stop. */
  heavyKills: number;
  /** O jogador sofreu um golpe no frame. */
  hurt: boolean;
  /** Tipos (índice em `data.enemyTypes`) das figurinhas que caíram no frame. */
  cardDrops: number[];
  /** Orelhões que começaram a tocar no frame. */
  orelhoesRinging: number;
  /** Orelhões atendidos no frame. */
  orelhoesAnswered: number;
  /** Contratos do orelhão cumpridos / perdidos no frame. */
  contractsWon: number;
  contractsLost: number;
  /** Elites que chegaram / foram abatidos no frame. */
  eliteSpawns: number;
  eliteKills: number;
  /** O chefe chegou / foi derrotado neste frame. */
  bossArrived: boolean;
  bossDefeated: boolean;
  /** Veículo da cidade: aviso (buzina) dado no frame. */
  hazardWarnings: number;
  /** "Caiu do Caminhão": entregas anunciadas (buzina) no frame. */
  deliveryWarnings: number;
  /**
   * Caixotes pegos no frame e o conteúdo do último (índice em
   * `data.upgrades`; −1 = virou raspadinha).
   */
  cratesTaken: number;
  crateContent: number;
  /** Entregas que venceram sem ninguém pegar ("o povo levou"). */
  deliveriesExpired: number;
  /** Raspadinhas recolhidas do chão no frame. */
  scratchCards: number;
  /** A run acabou neste frame (morte, desistência ou vitória). */
  runEnded: boolean;
  /** Leva de 2026-12-03 ————————————————————————————————————————————— */
  /** Esquivas disparadas no frame. */
  dashes: number;
  /** O mini-chefe chegou / caiu neste frame. */
  miniBossArrived: boolean;
  miniBossDefeated: boolean;
  /** Evoluções formadas no frame (índices em `data.evolutions`). */
  evolutions: number[];
  /** Relíquias recebidas no frame (índices em `data.relics`). */
  relics: number[];
  /** Botijões que explodiram no frame. */
  explosions: number;
  /**
   * Efeitos das armas de run desde o último frame (`WeaponFxKind`, na ordem
   * em que saíram): o áudio toca um som por tipo, a câmera treme nas explosões.
   */
  weaponFx: number[];
  /** Maldições aceitas no frame (índices em `data.curses`). */
  curses: number[];
  /** Santinho em que o jogador ACABOU de pisar (índice em `world.shrines`), ou -1. */
  shrineEntered: number;
}

/** XP mínimo do tipo para o abate contar como "pesado" (os tanques dão 6–7). */
export const HEAVY_KILL_XP = 6;

export interface RunSignalReader {
  /**
   * Compara o world com a linha de base do frame anterior e devolve os sinais.
   * O objeto devolvido é REUSADO a cada chamada (zero alocação por frame):
   * quem precisar guardar algo copia.
   */
  collect(world: World): RunSignals;
}

export function createRunSignalReader(): RunSignalReader {
  const signals: RunSignals = {
    newWorld: false,
    levelUps: 0,
    orbs: 0,
    kills: 0,
    heavyKills: 0,
    hurt: false,
    cardDrops: [],
    orelhoesRinging: 0,
    orelhoesAnswered: 0,
    contractsWon: 0,
    contractsLost: 0,
    eliteSpawns: 0,
    eliteKills: 0,
    bossArrived: false,
    bossDefeated: false,
    hazardWarnings: 0,
    deliveryWarnings: 0,
    cratesTaken: 0,
    crateContent: -1,
    deliveriesExpired: 0,
    scratchCards: 0,
    runEnded: false,
    dashes: 0,
    miniBossArrived: false,
    miniBossDefeated: false,
    evolutions: [],
    relics: [],
    explosions: 0,
    weaponFx: [],
    curses: [],
    shrineEntered: -1,
  };

  let lastWorld: World | null = null;
  let lastTickCount = 0;
  let level = 0;
  let orbs = 0;
  let kills = 0;
  let killsByType: number[] = [];
  let cardsByType: number[] = [];
  let lastHitTick = -1;
  let orelhoes = 0;
  let orelhoesAnswered = 0;
  let contractsWon = 0;
  let contractsLost = 0;
  let elitesSpawned = 0;
  let elitesKilled = 0;
  let bossState: World['boss']['state'] = 'pending';
  let pickupsCollected = 0;
  let hazardWarnings = 0;
  let deliveriesStarted = 0;
  let cratesTaken = 0;
  let deliveriesExpired = 0;
  let running = true;
  let dashCount = 0;
  let miniBossState: World['miniBoss']['state'] = 'pending';
  let evolutions = 0;
  let relics = 0;
  let explosions = 0;
  let weaponFxTotal = 0;
  let curses = 0;
  let shrineIndex = -1;

  function countAnswered(world: World): number {
    let n = 0;
    for (const o of world.orelhoes) if (o.answered) n++;
    return n;
  }

  function rebase(world: World): void {
    lastWorld = world;
    lastTickCount = world.tickCount;
    level = world.player.level;
    orbs = world.orbsCollected;
    kills = world.kills;
    killsByType = [...world.killsByType];
    cardsByType = [...world.cardsEarned];
    lastHitTick = world.player.lastHitTick;
    orelhoes = world.orelhoes.length;
    orelhoesAnswered = countAnswered(world);
    contractsWon = world.contractsWon;
    contractsLost = world.contractsLost;
    elitesSpawned = world.elitesSpawned;
    elitesKilled = world.elitesKilled;
    bossState = world.boss.state;
    pickupsCollected = world.pickupsCollected;
    hazardWarnings = world.hazard.warnings;
    deliveriesStarted = world.delivery.started;
    cratesTaken = world.delivery.taken;
    deliveriesExpired = world.delivery.expired;
    running = world.status === 'running';
    dashCount = world.player.dashCount;
    miniBossState = world.miniBoss.state;
    evolutions = world.evolutions.length;
    relics = world.relics.length;
    explosions = world.explosions;
    weaponFxTotal = world.weapons.fx.total;
    curses = world.curses.length;
    shrineIndex = world.shrineChannel.index;
  }

  return {
    collect(world: World): RunSignals {
      signals.levelUps = 0;
      signals.orbs = 0;
      signals.kills = 0;
      signals.heavyKills = 0;
      signals.hurt = false;
      signals.cardDrops.length = 0;
      signals.orelhoesRinging = 0;
      signals.orelhoesAnswered = 0;
      signals.contractsWon = 0;
      signals.contractsLost = 0;
      signals.eliteSpawns = 0;
      signals.eliteKills = 0;
      signals.bossArrived = false;
      signals.bossDefeated = false;
      signals.scratchCards = 0;
      signals.hazardWarnings = 0;
      signals.deliveryWarnings = 0;
      signals.cratesTaken = 0;
      signals.crateContent = -1;
      signals.deliveriesExpired = 0;
      signals.runEnded = false;
      signals.dashes = 0;
      signals.miniBossArrived = false;
      signals.miniBossDefeated = false;
      signals.evolutions.length = 0;
      signals.relics.length = 0;
      signals.explosions = 0;
      signals.weaponFx.length = 0;
      signals.curses.length = 0;
      signals.shrineEntered = -1;

      // Mundo novo (referência trocada ou relógio andando para trás): a
      // linha de base é o estado de agora — build de `?melhorias=`/`?tempo=`
      // não vira uma rajada de sinais no primeiro frame.
      signals.newWorld = world !== lastWorld || world.tickCount < lastTickCount;
      if (signals.newWorld) {
        rebase(world);
        return signals;
      }

      signals.levelUps = world.player.level - level;
      signals.orbs = world.orbsCollected - orbs;
      signals.kills = world.kills - kills;
      signals.hurt = world.player.lastHitTick !== lastHitTick && world.player.lastHitTick >= 0;

      if (signals.kills > 0) {
        const types = world.data.enemyTypes;
        for (let t = 0; t < types.length; t++) {
          const diff = (world.killsByType[t] ?? 0) - (killsByType[t] ?? 0);
          if (diff > 0 && types[t]!.xpValue >= HEAVY_KILL_XP) signals.heavyKills += diff;
        }
      }
      for (let t = 0; t < world.cardsEarned.length; t++) {
        const diff = (world.cardsEarned[t] ?? 0) - (cardsByType[t] ?? 0);
        for (let n = 0; n < diff; n++) signals.cardDrops.push(t);
      }

      signals.orelhoesRinging = world.orelhoes.length - orelhoes;
      signals.orelhoesAnswered = countAnswered(world) - orelhoesAnswered;
      signals.contractsWon = world.contractsWon - contractsWon;
      signals.contractsLost = world.contractsLost - contractsLost;
      signals.eliteSpawns = world.elitesSpawned - elitesSpawned;
      signals.eliteKills = world.elitesKilled - elitesKilled;
      signals.bossArrived = bossState === 'pending' && world.boss.state !== 'pending';
      signals.bossDefeated = bossState !== 'defeated' && world.boss.state === 'defeated';
      signals.scratchCards = world.pickupsCollected - pickupsCollected;
      signals.hazardWarnings = world.hazard.warnings - hazardWarnings;
      signals.deliveryWarnings = world.delivery.started - deliveriesStarted;
      signals.cratesTaken = world.delivery.taken - cratesTaken;
      signals.crateContent = world.delivery.lastTaken;
      signals.deliveriesExpired = world.delivery.expired - deliveriesExpired;
      signals.runEnded = running && world.status !== 'running';
      signals.dashes = world.player.dashCount - dashCount;
      signals.miniBossArrived = miniBossState === 'pending' && world.miniBoss.state !== 'pending';
      signals.miniBossDefeated =
        miniBossState !== 'defeated' && world.miniBoss.state === 'defeated';
      for (let n = evolutions; n < world.evolutions.length; n++) {
        signals.evolutions.push(world.evolutions[n]!);
      }
      for (let n = relics; n < world.relics.length; n++) signals.relics.push(world.relics[n]!);
      signals.explosions = world.explosions - explosions;
      {
        // Anel de capacidade fixa: se saiu mais do que cabe, valem os últimos.
        const fx = world.weapons.fx;
        const from = Math.max(weaponFxTotal, fx.total - WEAPON_FX_CAPACITY);
        for (let n = from; n < fx.total; n++) {
          signals.weaponFx.push(fx.kind[n % WEAPON_FX_CAPACITY]!);
        }
      }
      for (let n = curses; n < world.curses.length; n++) signals.curses.push(world.curses[n]!);
      if (world.shrineChannel.index !== shrineIndex && world.shrineChannel.index >= 0) {
        signals.shrineEntered = world.shrineChannel.index;
      }

      rebase(world);
      return signals;
    },
  };
}
