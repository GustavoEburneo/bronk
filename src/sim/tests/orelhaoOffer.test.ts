/**
 * Propostas e contratos do orelhão (2026-12-03): aceitar/recusar, prazo e
 * meta do Bico, multiplicadores temporários no ponto de leitura, e a ordem
 * proposta → Panfleto.
 */
import { describe, expect, it } from 'vitest';
import { isSimBlocked } from '../world';
import { acceptOffer, declineOffer, findOfferIndex, openOffer } from '../orelhaoOffer';
import { openPendingUpgradeChoice } from '../upgrades';
import { SIM_DT } from '../tick';
import { cloneGameData, disableSpawn, makeTestWorld, placeEnemy, runTicks } from './helpers';

function quietWorld() {
  return makeTestWorld({ seed: 3, data: disableSpawn(cloneGameData()) });
}

describe('proposta do orelhão', () => {
  it('chamada sem proposta aberta lança (bug do chamador)', () => {
    const world = quietWorld();
    expect(() => acceptOffer(world)).toThrow();
    expect(() => declineOffer(world)).toThrow();
  });

  it('proposta aberta bloqueia a sim; recusar paga e desbloqueia', () => {
    const world = quietWorld();
    openOffer(world, findOfferIndex(world, 'rush'), 0, 15);
    expect(isSimBlocked(world)).toBe(true);
    declineOffer(world);
    expect(isSimBlocked(world)).toBe(false);
    expect(world.bananasEarned).toBe(15);
    expect(world.contract).toBeNull();
  });

  it('a meta do Bico segue a rampa pela ordem do orelhão e satura no fim', () => {
    const world = quietWorld();
    const bico = findOfferIndex(world, 'bico');
    const def = world.data.orelhaoOffers[bico]!;
    if (def.effect.kind !== 'killTarget') throw new Error('bico deveria ser killTarget');
    openOffer(world, bico, 1, 0);
    expect(world.orelhaoOffer!.killTarget).toBe(def.effect.targets[1]);
    declineOffer(world);
    openOffer(world, bico, 99, 0);
    expect(world.orelhaoOffer!.killTarget).toBe(def.effect.targets.at(-1));
  });

  it('proposta vence o Panfleto: o level-up da fila abre só depois da decisão', () => {
    const world = quietWorld();
    openOffer(world, findOfferIndex(world, 'rush'), 0, 5);
    world.pendingLevelUps = 1;
    openPendingUpgradeChoice(world);
    expect(world.upgradeChoice).toBeNull();
    acceptOffer(world);
    expect(world.upgradeChoice).not.toBeNull();
  });
});

describe('contrato do orelhão', () => {
  it('Bico cumprido rende +1 escolha de panfleto e encerra o contrato', () => {
    const world = quietWorld();
    openOffer(world, findOfferIndex(world, 'bico'), 0, 5);
    const target = world.orelhaoOffer!.killTarget;
    acceptOffer(world);
    expect(world.contract).not.toBeNull();

    world.kills += target - 1;
    runTicks(world, 1);
    expect(world.contract).not.toBeNull();

    world.kills += 1;
    runTicks(world, 1);
    expect(world.contract).toBeNull();
    expect(world.contractsWon).toBe(1);
    // A escolha extra abriu no fim do mesmo tick, sem subir de nível.
    expect(world.upgradeChoice).not.toBeNull();
    expect(world.player.level).toBe(1);
    // Recusada a proposta, nenhuma banana do orelhão foi paga.
    expect(world.bananasEarned).toBe(0);
  });

  it('Bico que estoura o prazo falha sem prêmio', () => {
    const world = quietWorld();
    const bico = findOfferIndex(world, 'bico');
    openOffer(world, bico, 0, 5);
    acceptOffer(world);
    const duration = world.data.orelhaoOffers[bico]!.durationSec;
    runTicks(world, Math.ceil(duration / SIM_DT) + 2);
    expect(world.contract).toBeNull();
    expect(world.contractsLost).toBe(1);
    expect(world.contractsWon).toBe(0);
    expect(world.pendingLevelUps).toBe(0);
  });

  it('Hora do Rush liga os multiplicadores e os devolve a 1 no fim do prazo', () => {
    const world = quietWorld();
    const rush = findOfferIndex(world, 'rush');
    openOffer(world, rush, 0, 5);
    acceptOffer(world);
    expect(world.mods.spawnRate).toBe(2);
    expect(world.mods.xp).toBe(2);

    const duration = world.data.orelhaoOffers[rush]!.durationSec;
    runTicks(world, Math.ceil(duration / SIM_DT) + 2);
    expect(world.contract).toBeNull();
    expect(world.mods).toEqual({ spawnRate: 1, xp: 1, banana: 1, enemySpeed: 1, enemyDamage: 1 });
    expect(world.contractsWon).toBe(1);
  });

  it('Hora do Rush dobra de fato a taxa de spawn', () => {
    const data = cloneGameData();
    data.spawn.baseRatePerSec = 10;
    data.spawn.rateGrowthPerMinute = 0.0001;
    const plain = makeTestWorld({ seed: 5, data: structuredClone(data) });
    const rushed = makeTestWorld({ seed: 5, data: structuredClone(data) });
    plain.player.hp = rushed.player.hp = 1e9;
    openOffer(rushed, findOfferIndex(rushed, 'rush'), 0, 0);
    acceptOffer(rushed);
    runTicks(plain, 120);
    runTicks(rushed, 120);
    // 2 s a 10/s = ~20 spawns; em dobro, ~40.
    expect(rushed.enemies.count).toBeGreaterThanOrEqual(plain.enemies.count * 2 - 1);
  });

  it('Cobrança acelera os inimigos e triplica as bananas por abate', () => {
    const world = quietWorld();
    openOffer(world, findOfferIndex(world, 'cobranca'), 0, 0);
    acceptOffer(world);
    expect(world.mods.enemySpeed).toBe(1.5);

    const index = placeEnemy(world, { x: 10, z: 0 });
    const speed = world.data.enemyTypes[0]!.moveSpeed;
    runTicks(world, 1);
    expect(10 - world.enemies.posX[index]!).toBeCloseTo(speed * 1.5 * SIM_DT, 5);

    // Drop dentro do contrato (chance forçada a 100%): 3 bananas no lugar de 1.
    world.stats.bananaDropChance = 1;
    placeEnemy(world, { x: 0.5, z: 0, hp: 1 });
    const before = world.bananasEarned;
    runTicks(world, 60);
    expect(world.bananasEarned - before).toBeGreaterThanOrEqual(3 * world.data.bananas.dropAmount);
  });

  it('orelhão atendido com contrato em andamento paga direto, sem proposta', () => {
    const data = disableSpawn(cloneGameData());
    data.orelhoes.firstAtSec = 0.1;
    data.orelhoes.killRequirements = [5];
    const world = makeTestWorld({ seed: 7, data });
    runTicks(world, Math.ceil(0.5 / SIM_DT));
    const orelhao = world.orelhoes[0]!;

    openOffer(world, findOfferIndex(world, 'rush'), 0, 0);
    acceptOffer(world);
    world.kills = 5;
    world.player.x = world.player.prevX = orelhao.x;
    world.player.z = world.player.prevZ = orelhao.z;
    runTicks(world, 1);
    expect(orelhao.answered).toBe(true);
    expect(world.orelhaoOffer).toBeNull();
    // Requisito 5 na cotação do orelhão, com piso de 1.
    expect(world.bananasEarned).toBe(Math.max(1, Math.round(5 * world.data.bananas.orelhaoRate)));
  });
});
