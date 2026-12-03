import { describe, expect, it } from 'vitest';
import { gameData } from '../data/tables';
import { buildRunCeremony } from './runCeremony';

const TYPES = gameData.enemyTypes.length;
const zeros = (): number[] => new Array<number>(TYPES).fill(0);

describe('resumo da cerimônia de fim de run', () => {
  it('lista só as figurinhas que caíram, na ordem da tabela', () => {
    const earned = zeros();
    earned[2] = 1;
    earned[0] = 3;
    const ceremony = buildRunCeremony(
      gameData,
      { bananasEarned: 40, cardsEarned: earned },
      { bananas: 100, albumCopies: zeros() },
      15,
    );
    expect(ceremony.cards.map((card) => card.name)).toEqual([
      gameData.enemyTypes[0]!.name,
      gameData.enemyTypes[2]!.name,
    ]);
    expect(ceremony.cards[0]!.count).toBe(3);
    expect(ceremony.bananasBefore).toBe(100);
    expect(ceremony.bananasEarned).toBe(40);
    expect(ceremony.rewardBananas).toBe(15);
  });

  it('marca NOVA só na primeira cópia da vida', () => {
    const earned = zeros();
    earned[0] = 1;
    earned[1] = 1;
    const before = zeros();
    before[1] = 2;
    const ceremony = buildRunCeremony(
      gameData,
      { bananasEarned: 0, cardsEarned: earned },
      { bananas: 0, albumCopies: before },
      0,
    );
    expect(ceremony.cards[0]!.isNew).toBe(true);
    expect(ceremony.cards[1]!.isNew).toBe(false);
  });

  it('avisa o degrau de álbum alcançado e cala quando o degrau não muda', () => {
    const tiers = gameData.album.tiers;
    const earned = zeros();
    earned[0] = 1; // 4 → 5 cópias: cruza o 2º degrau
    earned[1] = 1; // 2 → 3 cópias: segue no 1º degrau
    const before = zeros();
    before[0] = tiers[1]!.copies - 1;
    before[1] = 2;
    const ceremony = buildRunCeremony(
      gameData,
      { bananasEarned: 0, cardsEarned: earned },
      { bananas: 0, albumCopies: before },
      0,
    );
    expect(ceremony.cards[0]!.tierReached).toBe(tiers[1]!.damageBonus);
    expect(ceremony.cards[1]!.tierReached).toBeNull();
  });
});
