/**
 * MALDIÇÕES opcionais (2026-12-03): "santinhos" espalhados pelo mapa. Ficar em
 * cima de um por `ShrineConfig.channelSec` aceita a maldição dele — a run fica
 * mais difícil até o fim e TODA banana ganha dali em diante rende mais. Quem
 * não quer, é só não parar em cima: nada acontece.
 *
 * Os multiplicadores entram em `world.mods`, compostos com os do contrato do
 * orelhão (`sim/mods.ts`). Números: hipótese a calibrar por playtest.
 */
export interface CurseDef {
  id: string;
  name: string;
  icon: string;
  /** Linha exibível: o custo e o prêmio. */
  line: string;
  spawnRateMult: number;
  enemySpeedMult: number;
  enemyDamageMult: number;
  /** Multiplicador das bananas por abate (o prêmio). */
  bananaMult: number;
}

export interface ShrineConfig {
  /** Santinhos por run (no máximo um por maldição da tabela). */
  count: number;
  /** Raio (u) em que o jogador conta como "em cima". */
  radius: number;
  /** Tempo (s) parado em cima para aceitar. */
  channelSec: number;
  /** Anel (u, do centro) em que eles nascem. */
  minDistance: number;
  maxDistance: number;
}

export const shrineConfig: ShrineConfig = {
  count: 3,
  radius: 1.8,
  channelSec: 2,
  minDistance: 30,
  maxDistance: 70,
};

export const curseTable: CurseDef[] = [
  {
    id: 'pressa',
    name: 'Santinho da Pressa',
    icon: '🏃',
    line: 'inimigos 20% mais rápidos · bananas +30%',
    spawnRateMult: 1,
    enemySpeedMult: 1.2,
    enemyDamageMult: 1,
    bananaMult: 1.3,
  },
  {
    id: 'lotacao',
    name: 'Santinho da Lotação',
    icon: '🚌',
    line: '35% mais inimigos · bananas +30%',
    spawnRateMult: 1.35,
    enemySpeedMult: 1,
    enemyDamageMult: 1,
    bananaMult: 1.3,
  },
  {
    id: 'mau-olhado',
    name: 'Santinho do Mau-Olhado',
    icon: '🧿',
    line: 'pancadas 40% mais fortes · bananas +40%',
    spawnRateMult: 1,
    enemySpeedMult: 1,
    enemyDamageMult: 1.4,
    bananaMult: 1.4,
  },
];
