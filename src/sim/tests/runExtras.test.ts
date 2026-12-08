import { describe, expect, it } from 'vitest';
import { validateGameData } from '../../data/validate';
import { applyAbilityHit, beginHitBatch, emitHitBatch } from '../combat';
import { EnemyRank } from '../enemyRank';
import { EnemyState } from '../enemyState';
import { chooseRelic, grantRelicsById, openRelicChest, tradeChestForScratchCard } from '../relics';
import { SIM_DT, tick } from '../tick';
import { applyUpgradesById } from '../upgrades';
import type { World } from '../world';
import { HitSource, isSimBlocked } from '../world';
import {
  IDLE_INPUT,
  cloneGameData,
  disableSpawn,
  makeTestWorld,
  mapById,
  placeEnemy,
  runTicks,
} from './helpers';

/** Mundo sem spawn aleatório, com os eventos da leva de 2026-12-03 ligados. */
function quietWorld(): World {
  return makeTestWorld({ seed: 9, data: disableSpawn(cloneGameData()) });
}

function killWithHit(world: World, i: number): void {
  world.enemies.hp[i] = 0.001;
  beginHitBatch();
  applyAbilityHit(world, i);
  emitHitBatch(world);
}

describe('tabelas da leva (relíquias, evoluções, maldições, árvore)', () => {
  it('a tabela oficial passa na validação de boot', () => {
    expect(() => validateGameData(cloneGameData())).not.toThrow();
  });

  it('evolução com melhoria desconhecida é rejeitada', () => {
    const data = cloneGameData();
    data.evolutions[0]!.requires = ['pimenta', 'nao-existe'];
    expect(() => validateGameData(data)).toThrow(/requires/);
  });

  it('nó da árvore com pré-requisito desconhecido é rejeitado', () => {
    const data = cloneGameData();
    data.mastery[0]!.branches[0]!.nodes[1]!.requires = 'fantasma';
    expect(() => validateGameData(data)).toThrow(/requires desconhecido/);
  });
});

describe('esquiva', () => {
  it('arranca na direção do movimento, dá invulnerabilidade e entra em recarga', () => {
    const world = quietWorld();
    const { dash } = world.data;
    tick(world, { moveX: 1, moveZ: 0, dash: true }, SIM_DT);
    expect(world.player.dashCount).toBe(1);
    expect(world.player.invulnTimer).toBeGreaterThan(0);
    expect(world.player.x).toBeCloseTo(dash.speed * SIM_DT, 5);

    // Segurando a tecla: uma arrancada só até a recarga acabar.
    runTicks(world, Math.ceil(dash.durationSec / SIM_DT) + 5, { moveX: 1, moveZ: 0, dash: true });
    expect(world.player.dashCount).toBe(1);
    expect(world.player.dashCooldown).toBeGreaterThan(0);

    runTicks(world, Math.ceil(world.stats.dashCooldown / SIM_DT), { moveX: 0, moveZ: 0, dash: true });
    expect(world.player.dashCount).toBe(2);
  });

  it('parado, esquiva para onde o jogador olha', () => {
    const world = quietWorld();
    world.player.facingX = 0;
    world.player.facingZ = -1;
    tick(world, { moveX: 0, moveZ: 0, dash: true }, SIM_DT);
    expect(world.player.z).toBeLessThan(0);
    expect(world.player.x).toBe(0);
  });

  it('atravessa o contato sem levar dano', () => {
    const world = quietWorld();
    placeEnemy(world, { x: 0.3, z: 0 });
    tick(world, { moveX: 1, moveZ: 0, dash: true }, SIM_DT);
    expect(world.player.hp).toBe(world.stats.maxHp);
  });

  it('sem a entrada de esquiva nada muda no movimento', () => {
    const a = quietWorld();
    const b = quietWorld();
    runTicks(a, 60, { moveX: 1, moveZ: 0.5 });
    runTicks(b, 60, { moveX: 1, moveZ: 0.5, dash: false });
    expect(b.player.x).toBe(a.player.x);
    expect(b.player.z).toBe(a.player.z);
  });
});

describe('causa da morte', () => {
  it('registra o tipo e o rank de quem deu o último golpe', () => {
    const world = quietWorld();
    const index = placeEnemy(world, { x: 0.2, z: 0, typeId: 'rato', hp: 1e6 }); // aguenta a mordida
    world.enemies.rank[index] = EnemyRank.Elite;
    tick(world, IDLE_INPUT, SIM_DT);
    const rato = world.data.enemyTypes.findIndex((type) => type.id === 'rato');
    expect(world.player.lastHitSource).toBe(rato);
    expect(world.player.lastHitRank).toBe(EnemyRank.Elite);
  });

  it('mundo novo não tem autor de golpe', () => {
    expect(quietWorld().player.lastHitSource).toBe(HitSource.None);
  });
});

describe('mini-chefe', () => {
  function worldAtMiniBoss(): World {
    const world = quietWorld();
    world.time = mapById(world.data, 'cidade').miniBoss!.atSec;
    tick(world, IDLE_INPUT, SIM_DT);
    return world;
  }

  it('cada mapa jogável tem mini-chefe antes do chefe', () => {
    for (const map of cloneGameData().maps) {
      if (!map.playable) continue;
      expect(map.miniBoss, map.id).toBeDefined();
      expect(map.miniBoss!.atSec).toBeLessThan(map.boss!.atSec);
    }
  });

  it('nasce no horário com a vida fixa da config', () => {
    const world = worldAtMiniBoss();
    const config = mapById(world.data, 'cidade').miniBoss!;
    expect(world.miniBoss.state).toBe('alive');
    expect(world.miniBoss.maxHp).toBe(config.hp);
    let found = -1;
    for (let i = 0; i < world.enemies.count; i++) {
      if (world.enemies.rank[i] === EnemyRank.MiniBoss) found = i;
    }
    expect(found).toBeGreaterThanOrEqual(0);
    expect(world.enemies.hp[found]).toBe(config.hp);
  });

  it('derrotado: paga bananas, solta um baú e a run continua', () => {
    const world = worldAtMiniBoss();
    const config = mapById(world.data, 'cidade').miniBoss!;
    let index = -1;
    for (let i = 0; i < world.enemies.count; i++) {
      if (world.enemies.rank[i] === EnemyRank.MiniBoss) index = i;
    }
    world.enemies.state[index] = EnemyState.Chasing;
    const before = world.bananasEarned;
    world.stats.bananaDropChance = 0; // isola o prêmio fixo do drop por chance
    killWithHit(world, index);
    expect(world.miniBoss.state).toBe('defeated');
    expect(world.bananasEarned).toBe(before + config.bananas);
    expect(world.pickups).toHaveLength(1);
    expect(world.pickups[0]!.kind).toBe('bau');
    expect(world.status).toBe('running');
  });
});

describe('baú de relíquias', () => {
  it('encostar no baú abre 3 relíquias diferentes e bloqueia a sim', () => {
    const world = quietWorld();
    world.pickups.push({ x: 0.5, z: 0, kind: 'bau' });
    tick(world, IDLE_INPUT, SIM_DT);
    const choice = world.relicChoice!;
    expect(choice.options).toHaveLength(3);
    expect(new Set(choice.options).size).toBe(3);
    expect(isSimBlocked(world)).toBe(true);
  });

  it('escolher aplica o efeito e nunca repete relíquia', () => {
    const world = quietWorld();
    const seen = new Set<number>();
    for (let n = 0; n < world.data.relics.length; n++) {
      openRelicChest(world);
      if (world.relicChoice === null) break; // acabou: virou raspadinha
      const picked = world.relicChoice.options[0]!;
      expect(seen.has(picked)).toBe(false);
      seen.add(picked);
      chooseRelic(world, 0);
      expect(world.relicChoice).toBeNull();
    }
    expect(world.relics.length).toBe(seen.size);
  });

  it('relíquia mexe nos stats pela fórmula linear', () => {
    const world = quietWorld();
    const baseDamage = world.stats.abilityDamage;
    const baseHp = world.stats.maxHp;
    grantRelicsById(world, ['santo-antonio']);
    expect(world.stats.abilityDamage).toBeCloseTo(baseDamage * 1.45, 6);
    expect(world.stats.maxHp).toBe(baseHp - 20);
    expect(world.player.hp).toBeLessThanOrEqual(world.stats.maxHp);
  });

  it('trocar o baú abre a raspadinha no lugar', () => {
    const world = quietWorld();
    openRelicChest(world);
    tradeChestForScratchCard(world);
    expect(world.relicChoice).toBeNull();
    expect(world.scratchCard).not.toBeNull();
    expect(world.relics).toHaveLength(0);
  });

  it('sem relíquia sobrando, o baú vira raspadinha', () => {
    const world = quietWorld();
    grantRelicsById(world, world.data.relics.map((def) => def.id));
    openRelicChest(world);
    expect(world.relicChoice).toBeNull();
    expect(world.scratchCard).not.toBeNull();
  });
});

describe('evoluções', () => {
  it('forma quando as duas melhorias fecham o teto — e só então', () => {
    const world = quietWorld();
    applyUpgradesById(world, ['pimenta', 'pimenta', 'pimenta', 'pimenta', 'pimenta', 'dado', 'dado']);
    expect(world.evolutions).toHaveLength(0);
    const before = world.stats.abilityDamage;
    applyUpgradesById(world, ['dado']);
    const index = world.data.evolutions.findIndex((def) => def.id === 'malagueta');
    expect(world.evolutions).toEqual([index]);
    // +50% sobre a BASE, somado aos stacks (linear).
    expect(world.stats.abilityDamage).toBeCloseTo(before + world.ability.damage * 0.5, 6);
    expect(world.stats.critChance).toBeCloseTo(0.45 + 0.1, 6);
  });

  it('sem evoluções na tabela nada se forma', () => {
    const data = disableSpawn(cloneGameData());
    data.evolutions = [];
    const world = makeTestWorld({ data });
    applyUpgradesById(world, ['capa', 'capa', 'capacete', 'capacete']);
    expect(world.evolutions).toHaveLength(0);
  });
});

describe('botijões', () => {
  function worldWithBarrel(): World {
    const data = disableSpawn(cloneGameData());
    mapById(data, 'cidade').explosives = [{ x: 3, z: 0 }];
    return makeTestWorld({ data });
  }

  it('longe do jogador o botijão não acende', () => {
    const world = worldWithBarrel();
    runTicks(world, 120);
    expect(world.explosives[0]!.state).toBe('ready');
    expect(world.explosions).toBe(0);
  });

  it('encostar acende o pavio; a explosão fere quem está no raio e poupa o jogador', () => {
    const world = worldWithBarrel();
    const { explosives } = world.data;
    world.player.x = 2.2;
    const near = placeEnemy(world, { x: 3 + explosives.blastRadius - 1, z: 0, typeId: 'britadeira' });
    const far = placeEnemy(world, { x: 3 + explosives.blastRadius + 4, z: 0, typeId: 'britadeira' });
    const nearHp = world.enemies.hp[near]!;
    const farHp = world.enemies.hp[far]!;
    world.data.enemyTypes.forEach((type) => (type.moveSpeed = 0));
    world.data.enemyTypes.forEach((type) => (type.contactDamage = 0.0001));

    tick(world, IDLE_INPUT, SIM_DT);
    expect(world.explosives[0]!.state).toBe('fuse');
    runTicks(world, Math.ceil(explosives.fuseSec / SIM_DT) + 1);
    expect(world.explosions).toBe(1);
    expect(world.explosives[0]!.state).toBe('cooldown');
    expect(world.enemies.hp[near]).toBe(nearHp - explosives.damage);
    expect(world.enemies.hp[far]).toBe(farHp);
    expect(world.player.hp).toBeGreaterThan(world.stats.maxHp - 1);
  });

  it('volta depois do tempo de respawn', () => {
    const world = worldWithBarrel();
    const { explosives } = world.data;
    world.player.x = 2.2;
    tick(world, IDLE_INPUT, SIM_DT);
    world.player.x = -40;
    runTicks(world, Math.ceil((explosives.fuseSec + explosives.respawnSec) / SIM_DT) + 3);
    expect(world.explosives[0]!.state).toBe('ready');
  });
});

describe('santinhos e maldições', () => {
  it('a run nasce com um santinho por maldição, fora do miolo', () => {
    const world = quietWorld();
    expect(world.shrines).toHaveLength(world.data.shrines.count);
    expect(new Set(world.shrines.map((shrine) => shrine.curseIndex)).size).toBe(world.shrines.length);
    for (const shrine of world.shrines) {
      expect(Math.hypot(shrine.x, shrine.z)).toBeGreaterThan(10);
    }
  });

  it('passar correndo não aceita; ficar em cima pelo tempo todo aceita', () => {
    const world = quietWorld();
    const shrine = world.shrines[0]!;
    const curse = world.data.curses[shrine.curseIndex]!;
    const channelTicks = Math.ceil(world.data.shrines.channelSec / SIM_DT);

    world.player.x = shrine.x;
    world.player.z = shrine.z;
    runTicks(world, Math.floor(channelTicks / 2));
    world.player.x = shrine.x + 30;
    runTicks(world, 2);
    expect(world.curses).toHaveLength(0);
    expect(world.mods.banana).toBe(1);

    world.player.x = shrine.x;
    runTicks(world, channelTicks + 3);
    expect(world.curses).toEqual([shrine.curseIndex]);
    expect(shrine.taken).toBe(true);
    expect(world.mods.banana).toBeCloseTo(curse.bananaMult, 9);
    expect(world.mods.enemySpeed).toBeCloseTo(curse.enemySpeedMult, 9);
    expect(world.mods.enemyDamage).toBeCloseTo(curse.enemyDamageMult, 9);
  });

  it('maldição sobrevive ao fim de um contrato do orelhão', () => {
    const world = quietWorld();
    const index = world.data.curses.findIndex((def) => def.id === 'pressa');
    world.curses.push(index);
    const offer = world.data.orelhaoOffers.findIndex((def) => def.effect.kind === 'modifier');
    world.contract = {
      offerIndex: offer,
      remainingSec: SIM_DT,
      durationSec: 1,
      killsAtStart: 0,
      killTarget: 0,
    };
    runTicks(world, 3);
    expect(world.contract).toBeNull();
    expect(world.mods.enemySpeed).toBeCloseTo(world.data.curses[index]!.enemySpeedMult, 9);
  });

  it('sem santinhos configurados o mundo nasce sem nenhum', () => {
    const data = cloneGameData();
    data.shrines.count = 0;
    expect(makeTestWorld({ data }).shrines).toHaveLength(0);
  });
});
