import type { GameData } from './tables';
import { SIM_DT } from './tables';
import type { UpgradeDef, UpgradeEffect, UpgradeStatId } from './upgrades';
import { WEAPON_KINDS } from './weapons';
import { ALL_UPGRADE_STATS, baseStatValue, effectiveStatValue } from './upgrades';
import { CARD_POOL_CAPACITY } from './characters';
import type { SpawnPhase } from './enemies';
import { albumDamageBonus } from './album';
import { masteryNodes } from './mastery';

/**
 * Subárvores com formato próprio (strings, flags, zeros semânticos): o walk
 * genérico "tudo > 0" as pula; cada uma tem a sua função de validação.
 */
const WALK_SKIP_PATHS: ReadonlySet<string> = new Set([
  'gameData.upgrades',
  'gameData.talents',
  'gameData.characters',
  'gameData.maps',
  'gameData.enemyTypes',
  'gameData.album',
  'gameData.achievements',
  'gameData.orelhaoOffers',
  'gameData.relics',
  'gameData.evolutions',
  'gameData.curses',
  'gameData.mastery',
]);

/**
 * Valida a tabela de dados na inicialização. Lança `Error` nomeando o campo
 * inválido — tabela quebrada derruba o jogo no boot, nunca em runtime.
 */
export function validateGameData(data: GameData): void {
  walkFinitePositive(data, 'gameData');
  validateEnemyTypes(data);
  validateCharacters(data);
  validateMaps(data);
  validateUpgrades(data);
  validateTalents(data);
  validateAlbum(data);
  validateAchievements(data);
  validateRunExtras(data);

  // Orelhões: rampa de requisitos não vazia e crescente (a ordem É a rampa).
  const { dropChance, dropAmount, orelhaoRate } = data.bananas;
  assert(
    Number.isFinite(dropChance) && dropChance >= 0 && dropChance <= 1,
    `gameData.bananas.dropChance deve estar em [0, 1] (${dropChance})`,
  );
  assert(
    Number.isFinite(dropAmount) && dropAmount > 0,
    `gameData.bananas.dropAmount deve ser > 0 (${dropAmount})`,
  );
  assert(
    Number.isFinite(orelhaoRate) && orelhaoRate > 0,
    `gameData.bananas.orelhaoRate deve ser > 0 (${orelhaoRate})`,
  );
  const requirements = data.orelhoes.killRequirements;
  assert(requirements.length > 0, 'gameData.orelhoes.killRequirements não pode ser vazio');
  for (let i = 1; i < requirements.length; i++) {
    assert(
      requirements[i]! > requirements[i - 1]!,
      'gameData.orelhoes.killRequirements deve ser estritamente crescente',
    );
  }

  // Raspadinha: tabela de quantidades não vazia, inteiros positivos.
  const prizeCounts = data.raspadinha.prizeCounts;
  assert(prizeCounts.length > 0, 'gameData.raspadinha.prizeCounts não pode ser vazio');
  for (let i = 0; i < prizeCounts.length; i++) {
    assertPositiveInteger(prizeCounts[i]!.count, `gameData.raspadinha.prizeCounts[${i}].count`);
  }

  // Propostas do orelhão: ao menos uma, ids únicos, textos e números sãos.
  const offers = data.orelhaoOffers;
  assert(offers.length > 0, 'gameData.orelhaoOffers não pode ser vazio');
  const offerIds = new Set<string>();
  for (let i = 0; i < offers.length; i++) {
    const def = offers[i]!;
    const path = `gameData.orelhaoOffers[${i}] (${def.id || '?'})`;
    assert(def.id.length > 0, `${path}: id vazio`);
    assert(!offerIds.has(def.id), `${path}: id duplicado`);
    offerIds.add(def.id);
    assert(def.name.length > 0 && def.icon.length > 0, `${path}: name/icon vazio`);
    assert(
      def.pitch.length > 0 && def.riskLine.length > 0 && def.rewardLine.length > 0,
      `${path}: pitch/riskLine/rewardLine vazio`,
    );
    assertFinitePositive(def.durationSec, `${path}.durationSec`);
    if (def.effect.kind === 'killTarget') {
      assert(def.effect.targets.length > 0, `${path}.effect.targets não pode ser vazio`);
      for (const target of def.effect.targets) {
        assert(Number.isInteger(target) && target > 0, `${path}.effect.targets: inteiros > 0`);
      }
    } else {
      assertFinitePositive(def.effect.spawnRateMult, `${path}.effect.spawnRateMult`);
      assertFinitePositive(def.effect.xpMult, `${path}.effect.xpMult`);
      assertFinitePositive(def.effect.bananaMult, `${path}.effect.bananaMult`);
      assertFinitePositive(def.effect.enemySpeedMult, `${path}.effect.enemySpeedMult`);
    }
  }

  const { enemies, spawn, xp } = data;

  assert(xp.growthPerLevel > 1, 'gameData.xp.growthPerLevel deve ser > 1');
  assert(
    spawn.ringMinRadius < spawn.ringMaxRadius,
    'gameData.spawn.ringMinRadius deve ser < ringMaxRadius',
  );
  assert(
    Number.isInteger(enemies.maxAlive) && enemies.maxAlive <= 4096,
    'gameData.enemies.maxAlive deve ser inteiro <= 4096',
  );
  assertFinitePositive(enemies.separation.radiusScale, 'gameData.enemies.separation.radiusScale');
  assert(
    enemies.separation.pushPerTick >= 0 && enemies.separation.pushPerTick <= 1,
    'gameData.enemies.separation.pushPerTick deve estar em [0, 1]',
  );
  assert(
    Number.isInteger(xp.maxOrbs) && xp.maxOrbs <= 8192,
    'gameData.xp.maxOrbs deve ser inteiro <= 8192',
  );
  assert(
    xp.collectRadius < xp.magnetRadius,
    'gameData.xp.collectRadius deve ser < magnetRadius',
  );
}

function validateEnemyTypes(data: GameData): void {
  const types = data.enemyTypes;
  assert(types.length > 0, 'gameData.enemyTypes não pode ser vazio');
  assert(types.length <= 256, 'gameData.enemyTypes: máximo 256 tipos (typeIndex é Uint8Array)');

  const seenIds = new Set<string>();
  for (let i = 0; i < types.length; i++) {
    const def = types[i]!;
    const path = `gameData.enemyTypes[${i}] (${def.id || '?'})`;

    assert(def.id.length > 0, `${path}: id vazio`);
    assert(!seenIds.has(def.id), `${path}: id duplicado`);
    seenIds.add(def.id);
    assert(def.name.length > 0, `${path}: name vazio`);
    assert(def.icon.length > 0, `${path}: icon vazio`);

    assertFinitePositive(def.moveSpeed, `${path}.moveSpeed`);
    assertFinitePositive(def.maxHp, `${path}.maxHp`);
    assertFinitePositive(def.radius, `${path}.radius`);
    assertFinitePositive(def.contactDamage, `${path}.contactDamage`);
    assertFinitePositive(def.xpValue, `${path}.xpValue`);
    assertFinitePositive(def.spawnStateDuration, `${path}.spawnStateDuration`);
    assertFinitePositive(def.dyingStateDuration, `${path}.dyingStateDuration`);

    if (def.behavior.kind === 'flyby') {
      assertFinitePositive(def.behavior.despawnRadius, `${path}.behavior.despawnRadius`);
      assertFinitePositive(def.behavior.despawnAfter, `${path}.behavior.despawnAfter`);
      // O movimento flyby não tem clamp de arena: o despawn por raio é o que
      // impede voo fora do chão visível, então precisa caber em toda arena jogável.
      for (const map of data.maps) {
        if (!map.playable) continue;
        assert(
          def.behavior.despawnRadius <= map.arena.halfSize,
          `${path}.behavior.despawnRadius deve ser <= arena.halfSize do mapa jogável '${map.id}'`,
        );
      }
    } else if (def.behavior.kind === 'investida') {
      assertFinitePositive(def.behavior.windup, `${path}.behavior.windup`);
      assertFinitePositive(def.behavior.chargeTime, `${path}.behavior.chargeTime`);
    }
  }
}

/**
 * Valida o cronograma de spawn de UM mapa (a curva de dificuldade é dado do
 * mapa desde 2026-11-19). `basePath` nomeia o mapa nas mensagens de erro.
 */
function validateSpawnSchedule(data: GameData, schedule: SpawnPhase[], basePath: string): void {
  assert(schedule.length > 0, `${basePath} não pode ser vazio`);

  const typeIds = new Set(data.enemyTypes.map((def) => def.id));
  const bosses = bossTypeIds(data);
  for (let i = 0; i < schedule.length; i++) {
    const phase = schedule[i]!;
    const path = `${basePath}[${i}]`;

    assert(
      Number.isFinite(phase.fromTime) && phase.fromTime >= 0,
      `${path}.fromTime deve ser finito e >= 0`,
    );
    if (i === 0) {
      assert(phase.fromTime === 0, `${path}.fromTime deve começar em 0`);
    } else {
      assert(
        phase.fromTime > schedule[i - 1]!.fromTime,
        `${path}.fromTime deve ser estritamente crescente`,
      );
    }

    let totalWeight = 0;
    for (const [typeId, weight] of Object.entries(phase.weights)) {
      assert(typeIds.has(typeId), `${path}.weights: tipo desconhecido (${typeId})`);
      // Chefe só nasce pelo relógio (`MapDef.boss`), nunca no sorteio.
      assert(!bosses.has(typeId), `${path}.weights: tipo de chefe no sorteio (${typeId})`);
      assert(
        Number.isFinite(weight) && weight >= 0,
        `${path}.weights.${typeId} deve ser finito e >= 0`,
      );
      totalWeight += weight;
    }
    assert(totalWeight > 0, `${path}.weights: soma dos pesos deve ser > 0`);
  }
}

/** Ids dos tipos de CHEFE: os referenciados por `boss.typeId` de algum mapa. */
function bossTypeIds(data: GameData): Set<string> {
  const ids = new Set<string>();
  for (const map of data.maps) if (map.boss !== undefined) ids.add(map.boss.typeId);
  return ids;
}

/**
 * Maior raio entre os tipos COMUNS: todo tipo encostado precisa ser
 * atingível. Chefes ficam de fora — elite e chefe são medidos até a borda
 * (`sim/enemyRank.ts`), então o raio deles não entra nesta conta.
 */
function maxEnemyRadius(data: GameData): number {
  const bosses = bossTypeIds(data);
  let max = 0;
  for (const def of data.enemyTypes) {
    if (!bosses.has(def.id) && def.radius > max) max = def.radius;
  }
  return max;
}

/** Menor raio entre os tipos: o menor inimigo é o que a carta atravessaria. */
function minEnemyRadius(data: GameData): number {
  let min = Number.POSITIVE_INFINITY;
  for (const def of data.enemyTypes) if (def.radius < min) min = def.radius;
  return min;
}

function validateCharacters(data: GameData): void {
  const characters = data.characters;
  assert(characters.length > 0, 'gameData.characters não pode ser vazio');

  // Bloqueios (data/unlocks.ts): toda conquista de desbloqueio existe, e ao
  // menos um personagem nasce liberado — senão ninguém joga a primeira run.
  const achievementIds = new Set(data.achievements.map((def) => def.id));
  assert(
    characters.some((def) => def.unlockAchievementId === undefined),
    'gameData.characters: pelo menos um personagem precisa nascer liberado',
  );
  for (const def of characters) {
    if (def.unlockAchievementId === undefined) continue;
    assert(
      achievementIds.has(def.unlockAchievementId),
      `gameData.characters (${def.id}): unlockAchievementId desconhecido: ${def.unlockAchievementId}`,
    );
  }

  const seenIds = new Set<string>();
  for (let i = 0; i < characters.length; i++) {
    const def = characters[i]!;
    const path = `gameData.characters[${i}] (${def.id || '?'})`;

    assert(def.id.length > 0, `${path}: id vazio`);
    assert(!seenIds.has(def.id), `${path}: id duplicado`);
    seenIds.add(def.id);
    assert(def.name.length > 0, `${path}: name vazio`);
    assert(def.tagline.length > 0, `${path}: tagline vazia`);

    walkFinitePositive(def.stats, `${path}.stats`);

    const ability = def.ability;
    assertFinitePositive(ability.damage, `${path}.ability.damage`);
    assertFinitePositive(ability.cooldown, `${path}.ability.cooldown`);
    assertFinitePositive(ability.range, `${path}.ability.range`);

    if (ability.kind === 'mordida' || ability.kind === 'fumaca') {
      // Mordida e fumaça usam a mesma convenção (centro-a-centro <= range):
      // um alcance menor que a soma dos raios nunca atingiria nem um inimigo
      // encostado no player — habilidade inútil é erro de tabela. O extremo é
      // o MAIOR raio da tabela de tipos: todo tipo encostado é atingível.
      assert(
        ability.range > def.stats.radius + maxEnemyRadius(data),
        `${path}.ability.range deve ser maior que stats.radius + MAX(enemyTypes.radius)`,
      );
    } else {
      assertFinitePositive(ability.projectileSpeed, `${path}.ability.projectileSpeed`);
      assertFinitePositive(ability.cardRadius, `${path}.ability.cardRadius`);
      assert(
        Number.isInteger(ability.maxLive) && ability.maxLive >= 1 && ability.maxLive <= 128,
        `${path}.ability.maxLive deve ser inteiro em [1, 128]`,
      );
      assert(
        ability.maxLive <= CARD_POOL_CAPACITY,
        `${path}.ability.maxLive deve ser <= CARD_POOL_CAPACITY (${CARD_POOL_CAPACITY})`,
      );
      // Anti-tunneling: a carta não pode atravessar NEM O MENOR inimigo num
      // só tick — o extremo é o MENOR raio da tabela de tipos.
      assert(
        ability.projectileSpeed * SIM_DT < ability.cardRadius + minEnemyRadius(data),
        `${path}.ability.projectileSpeed causa tunneling: ` +
          `projectileSpeed × SIM_DT deve ser < cardRadius + MIN(enemyTypes.radius)`,
      );
    }
  }
}

function validateMaps(data: GameData): void {
  const maps = data.maps;
  assert(maps.length > 0, 'gameData.maps não pode ser vazio');

  const seenIds = new Set<string>();
  let playableCount = 0;
  for (let i = 0; i < maps.length; i++) {
    const def = maps[i]!;
    const path = `gameData.maps[${i}] (${def.id || '?'})`;

    assert(def.id.length > 0, `${path}: id vazio`);
    assert(!seenIds.has(def.id), `${path}: id duplicado`);
    seenIds.add(def.id);
    assert(def.name.length > 0, `${path}: name vazio`);
    if (def.tagline !== undefined) {
      assert(def.tagline.length > 0, `${path}: tagline vazia (omita o campo se não há descrição)`);
    }
    assertFinitePositive(def.arena.halfSize, `${path}.arena.halfSize`);
    if (def.playable) {
      playableCount++;
      assert(
        data.spawn.ringMaxRadius < def.arena.halfSize,
        `${path}: spawn.ringMaxRadius deve ser < arena.halfSize`,
      );
      // Recheio do mapa: todo prop dentro da arena e com números sãos (a sim
      // monta a grade de obstáculos a partir daqui).
      const props = def.props ?? [];
      for (let p = 0; p < props.length; p++) {
        const prop = props[p]!;
        const propPath = `${path}.props[${p}] (${prop.kind})`;
        assert(
          Number.isFinite(prop.x) && Number.isFinite(prop.z) && Number.isFinite(prop.rot),
          `${propPath}: posição/giro inválidos`,
        );
        assert(Number.isFinite(prop.radius) && prop.radius >= 0, `${propPath}: radius deve ser >= 0`);
        assert(Number.isFinite(prop.height) && prop.height >= 0, `${propPath}: height deve ser >= 0`);
        assertFinitePositive(prop.size, `${propPath}.size`);
        assert(
          Math.max(Math.abs(prop.x), Math.abs(prop.z)) + prop.radius <= def.arena.halfSize,
          `${propPath}: fora da arena`,
        );
      }
      // A curva de dificuldade é do mapa: jogável sem cronograma não abre.
      assert(
        def.spawnSchedule !== undefined,
        `${path}: mapa jogável precisa de spawnSchedule`,
      );
      validateSpawnSchedule(data, def.spawnSchedule!, `${path}.spawnSchedule`);
    } else if (def.spawnSchedule !== undefined) {
      // Slot "EM BREVE" com cronograma: valida também (vai virar jogável).
      validateSpawnSchedule(data, def.spawnSchedule, `${path}.spawnSchedule`);
    }

    // Elite e chefe (2026-12-03): tipos existentes, horários e números sãos.
    const typeIds = new Set(data.enemyTypes.map((type) => type.id));
    const bosses = bossTypeIds(data);
    if (def.miniBoss !== undefined) {
      const mini = def.miniBoss;
      assert(typeIds.has(mini.typeId), `${path}.miniBoss.typeId desconhecido (${mini.typeId})`);
      assert(!bosses.has(mini.typeId), `${path}.miniBoss.typeId não pode ser um chefe`);
      assert(mini.name.length > 0, `${path}.miniBoss.name vazio`);
      assertFinitePositive(mini.atSec, `${path}.miniBoss.atSec`);
      assertFinitePositive(mini.hp, `${path}.miniBoss.hp`);
      assertFinitePositive(mini.damageMult, `${path}.miniBoss.damageMult`);
      assertFinitePositive(mini.xpMult, `${path}.miniBoss.xpMult`);
      assertFinitePositive(mini.scale, `${path}.miniBoss.scale`);
      assert(mini.bananas >= 0, `${path}.miniBoss.bananas deve ser >= 0`);
      if (def.boss !== undefined) {
        assert(mini.atSec < def.boss.atSec, `${path}.miniBoss.atSec deve vir antes do chefe`);
      }
    }
    for (const [index, spot] of (def.explosives ?? []).entries()) {
      assert(
        Math.abs(spot.x) < def.arena.halfSize && Math.abs(spot.z) < def.arena.halfSize,
        `${path}.explosives[${index}] fora da arena`,
      );
    }
    if (def.elite !== undefined) {
      const elite = def.elite;
      assert(typeIds.has(elite.typeId), `${path}.elite.typeId desconhecido (${elite.typeId})`);
      assert(!bosses.has(elite.typeId), `${path}.elite.typeId não pode ser um chefe`);
      const eliteType = data.enemyTypes.find((type) => type.id === elite.typeId)!;
      assert(
        eliteType.radius * data.elite.scale < def.arena.halfSize,
        `${path}.elite: raio escalado não cabe na arena`,
      );
      for (let t = 0; t < elite.atSec.length; t++) {
        assertFinitePositive(elite.atSec[t]!, `${path}.elite.atSec[${t}]`);
        if (t > 0) {
          assert(
            elite.atSec[t]! > elite.atSec[t - 1]!,
            `${path}.elite.atSec deve ser estritamente crescente`,
          );
        }
      }
    }
    if (def.hazard !== undefined) {
      const hazard = def.hazard;
      assert(hazard.name.length > 0 && hazard.icon.length > 0, `${path}.hazard: name/icon vazio`);
      for (const field of [
        'firstAtSec',
        'minGapSec',
        'maxGapSec',
        'warnSec',
        'laneHalfWidth',
        'length',
        'speed',
        'enemyDamage',
        'playerDamage',
      ] as const) {
        assertFinitePositive(hazard[field], `${path}.hazard.${field}`);
      }
      assert(hazard.maxGapSec >= hazard.minGapSec, `${path}.hazard: maxGapSec < minGapSec`);
      assert(
        hazard.laneHalfWidth < def.arena.halfSize,
        `${path}.hazard.laneHalfWidth não cabe na arena`,
      );
    }
    if (def.delivery !== undefined) {
      const delivery = def.delivery;
      for (const field of [
        'warnSec',
        'speed',
        'length',
        'laneHalfWidth',
        'runway',
        'laneOffset',
        'crateSpacing',
        'crateLifeSec',
      ] as const) {
        assertFinitePositive(delivery[field], `${path}.delivery.${field}`);
      }
      assertPositiveInteger(delivery.crateCount, `${path}.delivery.crateCount`);
      assert(delivery.atSec.length > 0, `${path}.delivery.atSec não pode ser vazio`);
      for (let t = 0; t < delivery.atSec.length; t++) {
        assertFinitePositive(delivery.atSec[t]!, `${path}.delivery.atSec[${t}]`);
        if (t > 0) {
          assert(
            delivery.atSec[t]! > delivery.atSec[t - 1]!,
            `${path}.delivery.atSec deve ser estritamente crescente`,
          );
        }
        if (def.boss !== undefined) {
          assert(
            delivery.atSec[t]! < def.boss.atSec,
            `${path}.delivery.atSec[${t}] precisa ser antes do chefe`,
          );
        }
      }
      assert(
        delivery.laneOffset + delivery.crateSpacing * delivery.crateCount < def.arena.halfSize,
        `${path}.delivery não cabe na arena`,
      );
    }
    if (def.boss !== undefined) {
      const boss = def.boss;
      assert(typeIds.has(boss.typeId), `${path}.boss.typeId desconhecido (${boss.typeId})`);
      assert(
        typeIds.has(boss.summonTypeId) && !bosses.has(boss.summonTypeId),
        `${path}.boss.summonTypeId desconhecido ou chefe (${boss.summonTypeId})`,
      );
      assertFinitePositive(boss.atSec, `${path}.boss.atSec`);
      assertPositiveInteger(boss.summonCount, `${path}.boss.summonCount`);
      assertFinitePositive(boss.summonEverySec, `${path}.boss.summonEverySec`);
      assertFinitePositive(boss.summonRadius, `${path}.boss.summonRadius`);
      assert(
        Number.isFinite(boss.spawnRateMult) && boss.spawnRateMult > 0 && boss.spawnRateMult <= 1,
        `${path}.boss.spawnRateMult deve estar em (0, 1]`,
      );
      assertPositiveInteger(boss.victoryBananas, `${path}.boss.victoryBananas`);
    }
  }

  assert(playableCount >= 1, 'gameData.maps deve ter ao menos 1 mapa jogável');

  // Bloqueios (data/unlocks.ts): o mapa exigido existe, é jogável e TEM chefe
  // (sem chefe não há vitória e o próximo nunca abriria); e ao menos um mapa
  // jogável nasce aberto.
  assert(
    maps.some((def) => def.playable && def.unlockAfterWinning === undefined),
    'gameData.maps: pelo menos um mapa jogável precisa nascer liberado',
  );
  for (const def of maps) {
    if (def.unlockAfterWinning === undefined) continue;
    const required = maps.find((entry) => entry.id === def.unlockAfterWinning);
    assert(
      required !== undefined && required.playable && required.boss !== undefined && required.id !== def.id,
      `gameData.maps (${def.id}): unlockAfterWinning precisa ser OUTRO mapa jogável com chefe`,
    );
  }
}

/**
 * Melhorias têm formato próprio: textos exibíveis, flags, campos zeráveis
 * (ex.: `flatPerStack` 0 em efeito só-percentual) e o teto infinito do
 * fallback. Nada aqui é caso especial de um item: as regras valem para
 * qualquer entrada que cumpra o mesmo papel.
 */
function validateUpgrades(data: GameData): void {
  const upgrades = data.upgrades;
  assert(upgrades.length > 0, 'gameData.upgrades não pode ser vazio');

  const characterIds = new Set(data.characters.map((def) => def.id));
  const seenIds = new Set<string>();
  const validStats = new Set<UpgradeStatId>(ALL_UPGRADE_STATS);
  let fallbackCount = 0;

  for (let i = 0; i < upgrades.length; i++) {
    const def = upgrades[i]!;
    const path = `gameData.upgrades[${i}] (${def.id || '?'})`;

    assert(def.id.length > 0, `${path}: id vazio`);
    assert(!seenIds.has(def.id), `${path}: id duplicado`);
    seenIds.add(def.id);
    assert(def.name.length > 0, `${path}: name vazio`);
    assert(def.effectLine.length > 0, `${path}: effectLine vazia`);
    assert(
      def.effect !== undefined || def.healOnPick !== undefined || def.weapon !== undefined,
      `${path}: melhoria sem efeito contínuo, cura instantânea nem arma`,
    );
    if (def.weapon !== undefined) validateWeapon(def, path);

    if (def.characterId !== undefined) {
      assert(
        characterIds.has(def.characterId),
        `${path}: characterId desconhecido (${def.characterId})`,
      );
    }

    if (def.healOnPick !== undefined) {
      assert(
        Number.isFinite(def.healOnPick) && def.healOnPick > 0,
        `${path}: healOnPick deve ser finito e > 0`,
      );
    }

    if (def.isFallback === true) {
      fallbackCount++;
      assert(
        def.maxStacks === Number.POSITIVE_INFINITY,
        `${path}: fallback deve ter maxStacks Infinity`,
      );
      // Teto infinito + efeito contínuo faria o stat crescer sem limite.
      assert(def.effect === undefined, `${path}: fallback não pode ter efeito contínuo`);
    } else {
      assert(
        Number.isInteger(def.maxStacks) && def.maxStacks >= 1,
        `${path}: maxStacks deve ser inteiro >= 1`,
      );
    }

    const effect = def.effect;
    if (effect !== undefined) {
      assert(validStats.has(effect.stat), `${path}: stat desconhecido (${effect.stat})`);
      assert(
        Number.isFinite(effect.percentPerStack) && Number.isFinite(effect.flatPerStack),
        `${path}: percentPerStack e flatPerStack devem ser finitos`,
      );
      assert(
        effect.percentPerStack !== 0 || effect.flatPerStack !== 0,
        `${path}: efeito sem percentual nem valor absoluto`,
      );
      if (effect.min !== undefined && effect.max !== undefined) {
        assert(effect.min < effect.max, `${path}: min deve ser < max`);
      }
      // Efeito só-percentual sobre stat de base 0 é no-op garantido (base 0
      // obriga flatPerStack — regra dos stats derivados, TECH 2026-11-18).
      if (effect.flatPerStack === 0) {
        for (const character of data.characters) {
          if (def.characterId !== undefined && def.characterId !== character.id) continue;
          assert(
            baseStatValue(data, character, effect.stat) !== 0,
            `${path}: efeito só-percentual sobre stat de base 0 (${effect.stat}) é no-op`,
          );
        }
      }
    }
  }

  assert(
    fallbackCount === 1,
    `gameData.upgrades deve ter exatamente 1 fallback (tem ${fallbackCount})`,
  );

  // Sanidade dos clamps, POR PERSONAGEM (ability.* depende do equipado):
  // nenhum stat pode zerar ou virar negativo nem com todas as melhorias
  // aplicáveis àquele personagem no teto de stacks.
  for (const character of data.characters) {
    const maxedStacks = upgrades.map((def) => {
      if (def.isFallback === true) return 0;
      if (def.characterId !== undefined && def.characterId !== character.id) return 0;
      return def.maxStacks;
    });
    for (const stat of ALL_UPGRADE_STATS) {
      const atCap = effectiveStatValue(data, character, stat, maxedStacks);
      if (baseStatValue(data, character, stat) === 0) {
        // Stat derivado de base 0 (armor, regen, crit, knockback): 0 é valor
        // legítimo (sem a melhoria no pool); só o negativo quebra o jogo.
        assert(
          atCap >= 0,
          `gameData.upgrades: stat ${stat} fica < 0 (${atCap}) com todos os stacks ` +
            `no teto (personagem ${character.id})`,
        );
      } else {
        assert(
          atCap > 0,
          `gameData.upgrades: stat ${stat} fica <= 0 (${atCap}) com todos os stacks ` +
            `no teto (personagem ${character.id})`,
        );
      }
    }
  }
}

/**
 * Valida a tabela de talentos (Loja de Talentos). Mesmas regras de sanidade
 * das melhorias onde o formato coincide, mais as da loja: custos por nível
 * (inteiros > 0, nunca decrescentes) com `length === maxRank`.
 */
function validateTalents(data: GameData): void {
  const talents = data.talents;
  const seenIds = new Set<string>();
  const validStats = new Set<UpgradeStatId>(ALL_UPGRADE_STATS);

  for (let i = 0; i < talents.length; i++) {
    const def = talents[i]!;
    const path = `gameData.talents[${i}] (${def.id || '?'})`;

    assert(def.id.length > 0, `${path}: id vazio`);
    assert(!seenIds.has(def.id), `${path}: id duplicado`);
    seenIds.add(def.id);
    assert(def.name.length > 0, `${path}: name vazio`);
    assert(def.effectLine.length > 0, `${path}: effectLine vazia`);
    assert(def.icon.length > 0, `${path}: icon vazio`);
    assert(
      Number.isInteger(def.maxRank) && def.maxRank >= 1,
      `${path}: maxRank deve ser inteiro >= 1`,
    );

    assert(
      def.costPerRank.length === def.maxRank,
      `${path}: costPerRank deve ter maxRank entradas (tem ${def.costPerRank.length})`,
    );
    for (let r = 0; r < def.costPerRank.length; r++) {
      const cost = def.costPerRank[r]!;
      assert(
        Number.isInteger(cost) && cost > 0,
        `${path}: costPerRank[${r}] deve ser inteiro > 0`,
      );
      if (r > 0) {
        assert(
          cost >= def.costPerRank[r - 1]!,
          `${path}: costPerRank não pode decrescer (nível ${r + 1} mais barato que o ${r})`,
        );
      }
    }

    const effect = def.effect;
    assert(validStats.has(effect.stat), `${path}: stat desconhecido (${effect.stat})`);
    assert(
      Number.isFinite(effect.percentPerStack) && Number.isFinite(effect.flatPerStack),
      `${path}: percentPerStack e flatPerStack devem ser finitos`,
    );
    assert(
      effect.percentPerStack !== 0 || effect.flatPerStack !== 0,
      `${path}: efeito sem percentual nem valor absoluto`,
    );
    if (effect.min !== undefined && effect.max !== undefined) {
      assert(effect.min < effect.max, `${path}: min deve ser < max`);
    }
    // Mesma regra das melhorias: percentual puro sobre base 0 é no-op.
    if (effect.flatPerStack === 0) {
      for (const character of data.characters) {
        assert(
          baseStatValue(data, character, effect.stat) !== 0,
          `${path}: efeito só-percentual sobre stat de base 0 (${effect.stat}) é no-op`,
        );
      }
    }
  }

  // Sanidade dos clamps com TUDO no teto: melhorias E talentos maximizados
  // não podem zerar/negativar stat algum (por personagem, como nas melhorias).
  const maxedRanks = talents.map((def) => def.maxRank);
  for (const character of data.characters) {
    const maxedStacks = data.upgrades.map((def) => {
      if (def.isFallback === true) return 0;
      if (def.characterId !== undefined && def.characterId !== character.id) return 0;
      return def.maxStacks;
    });
    for (const stat of ALL_UPGRADE_STATS) {
      const atCap = effectiveStatValue(data, character, stat, maxedStacks, maxedRanks);
      if (baseStatValue(data, character, stat) === 0) {
        assert(
          atCap >= 0,
          `gameData.talents: stat ${stat} fica < 0 (${atCap}) com melhorias e talentos ` +
            `no teto (personagem ${character.id})`,
        );
      } else {
        assert(
          atCap > 0,
          `gameData.talents: stat ${stat} fica <= 0 (${atCap}) com melhorias e talentos ` +
            `no teto (personagem ${character.id})`,
        );
      }
    }
  }
}

/**
 * Valida o Álbum de Figurinhas: chance de drop em (0, 1] e degraus
 * estritamente crescentes em cópias E em bônus (degrau que não melhora o
 * anterior é erro de tabela).
 */
function validateAlbum(data: GameData): void {
  const album = data.album;
  assert(
    Number.isFinite(album.dropChance) && album.dropChance > 0 && album.dropChance <= 1,
    'gameData.album.dropChance deve estar em (0, 1]',
  );
  assert(album.tiers.length > 0, 'gameData.album.tiers não pode ser vazio');

  for (let i = 0; i < album.tiers.length; i++) {
    const tier = album.tiers[i]!;
    const path = `gameData.album.tiers[${i}]`;
    assert(Number.isInteger(tier.copies) && tier.copies >= 1, `${path}.copies deve ser inteiro >= 1`);
    assert(
      Number.isFinite(tier.damageBonus) && tier.damageBonus > 0,
      `${path}.damageBonus deve ser finito e > 0`,
    );
    if (i > 0) {
      assert(
        tier.copies > album.tiers[i - 1]!.copies,
        `${path}.copies deve ser estritamente crescente`,
      );
      assert(
        tier.damageBonus > album.tiers[i - 1]!.damageBonus,
        `${path}.damageBonus deve ser estritamente crescente`,
      );
    }
  }

  // Sanidade da função de bônus: abaixo do 1º degrau não há bônus.
  assert(
    albumDamageBonus(album, album.tiers[0]!.copies - 1) === 0,
    'gameData.album: cópias abaixo do 1º degrau devem dar bônus 0',
  );
}

/**
 * Valida as conquistas: ids únicos, exibíveis presentes, prêmio inteiro >= 0
 * e condição sã (números positivos; `enemyTypeId` existente na tabela).
 */
function validateAchievements(data: GameData): void {
  const achievements = data.achievements;
  assert(achievements.length > 0, 'gameData.achievements não pode ser vazio');

  const typeIds = new Set(data.enemyTypes.map((def) => def.id));
  const seenIds = new Set<string>();
  for (let i = 0; i < achievements.length; i++) {
    const def = achievements[i]!;
    const path = `gameData.achievements[${i}] (${def.id || '?'})`;

    assert(def.id.length > 0, `${path}: id vazio`);
    assert(!seenIds.has(def.id), `${path}: id duplicado`);
    seenIds.add(def.id);
    assert(def.name.length > 0, `${path}: name vazio`);
    assert(def.description.length > 0, `${path}: description vazia`);
    assert(def.icon.length > 0, `${path}: icon vazio`);
    assert(
      Number.isInteger(def.reward) && def.reward >= 0,
      `${path}: reward deve ser inteiro >= 0`,
    );

    const condition = def.condition;
    switch (condition.kind) {
      case 'lifetimeKills':
        if (condition.enemyTypeId !== undefined) {
          assert(
            typeIds.has(condition.enemyTypeId),
            `${path}: enemyTypeId desconhecido (${condition.enemyTypeId})`,
          );
        }
        assertPositiveInteger(condition.count, `${path}.condition.count`);
        break;
      case 'runsPlayed':
      case 'lifetimeBananas':
      case 'runKills':
      case 'talentRanksBought':
      case 'talentsMaxed':
      case 'charactersPlayed':
      case 'mapsPlayed':
      case 'albumCards':
      case 'albumTypesCollected':
      case 'albumSetsMaxed':
      case 'victories':
      case 'mapsWon':
      case 'scratchCards':
      case 'eliteKills':
        assertPositiveInteger(condition.count, `${path}.condition.count`);
        break;
      case 'mapWon':
        assert(
          data.maps.some((map) => map.id === condition.mapId && map.boss !== undefined),
          `${path}: mapId desconhecido ou sem chefe (${condition.mapId})`,
        );
        break;
      case 'runTime':
      case 'runDeathUnder':
        assertFinitePositive(condition.seconds, `${path}.condition.seconds`);
        break;
      case 'runLevel':
        assertPositiveInteger(condition.level, `${path}.condition.level`);
        break;
      default: {
        const unhandled: never = condition;
        throw new Error(`${path}: condição sem validação: ${JSON.stringify(unhandled)}`);
      }
    }
  }
}

/**
 * Tabelas da leva de 2026-12-03: relíquias, evoluções, maldições e árvores de
 * habilidades. Todas usam `UpgradeEffect`, validado por `assertEffect`.
 */
function validateRunExtras(data: GameData): void {
  const validStats: ReadonlySet<string> = new Set<UpgradeStatId>(ALL_UPGRADE_STATS);
  const assertEffect = (effect: UpgradeEffect, path: string): void => {
    assert(validStats.has(effect.stat), `${path}: stat desconhecido (${effect.stat})`);
    assert(
      Number.isFinite(effect.percentPerStack) && Number.isFinite(effect.flatPerStack),
      `${path}: percentPerStack e flatPerStack devem ser finitos`,
    );
    assert(
      effect.percentPerStack !== 0 || effect.flatPerStack !== 0,
      `${path}: efeito sem percentual nem valor absoluto`,
    );
    if (effect.flatPerStack === 0) {
      for (const character of data.characters) {
        assert(
          baseStatValue(data, character, effect.stat) !== 0,
          `${path}: efeito só-percentual sobre stat de base 0 (${effect.stat}) é no-op`,
        );
      }
    }
  };
  const assertUniqueIds = (items: readonly { id: string }[], path: string): void => {
    const seen = new Set<string>();
    for (const item of items) {
      assert(item.id.length > 0, `${path}: id vazio`);
      assert(!seen.has(item.id), `${path}: id duplicado (${item.id})`);
      seen.add(item.id);
    }
  };

  assertUniqueIds(data.relics, 'gameData.relics');
  data.relics.forEach((def, i) => {
    const path = `gameData.relics[${i}] (${def.id})`;
    assert(def.name.length > 0 && def.effectLine.length > 0, `${path}: nome/efeito vazio`);
    assert(def.effects.length > 0, `${path}: sem efeito`);
    def.effects.forEach((effect) => assertEffect(effect, path));
  });

  assertUniqueIds(data.evolutions, 'gameData.evolutions');
  const upgradeIds = new Map(data.upgrades.map((def) => [def.id, def]));
  data.evolutions.forEach((def, i) => {
    const path = `gameData.evolutions[${i}] (${def.id})`;
    assert(def.name.length > 0 && def.effectLine.length > 0, `${path}: nome/efeito vazio`);
    assert(def.effects.length > 0, `${path}: sem efeito`);
    def.effects.forEach((effect) => assertEffect(effect, path));
    assert(def.requires[0] !== def.requires[1], `${path}: as duas melhorias devem ser diferentes`);
    for (const id of def.requires) {
      const upgrade = upgradeIds.get(id);
      assert(upgrade !== undefined, `${path}: melhoria desconhecida em requires (${id})`);
      assert(
        upgrade !== undefined && Number.isFinite(upgrade.maxStacks),
        `${path}: melhoria sem teto não pode formar evolução (${id})`,
      );
    }
  });

  assertUniqueIds(data.curses, 'gameData.curses');
  data.curses.forEach((def, i) => {
    const path = `gameData.curses[${i}] (${def.id})`;
    assert(def.name.length > 0 && def.line.length > 0, `${path}: nome/linha vazio`);
    assertFinitePositive(def.spawnRateMult, `${path}.spawnRateMult`);
    assertFinitePositive(def.enemySpeedMult, `${path}.enemySpeedMult`);
    assertFinitePositive(def.enemyDamageMult, `${path}.enemyDamageMult`);
    assert(def.bananaMult >= 1, `${path}.bananaMult deve ser >= 1 (maldição tem de pagar)`);
  });
  assert(
    data.shrines.minDistance <= data.shrines.maxDistance,
    'gameData.shrines: minDistance deve ser <= maxDistance',
  );

  const characterIds = new Set(data.characters.map((def) => def.id));
  const treeOwners = new Set<string>();
  data.mastery.forEach((tree, t) => {
    const path = `gameData.mastery[${t}] (${tree.characterId})`;
    assert(characterIds.has(tree.characterId), `${path}: personagem desconhecido`);
    assert(!treeOwners.has(tree.characterId), `${path}: árvore duplicada`);
    treeOwners.add(tree.characterId);
    const nodes = masteryNodes(tree);
    assert(nodes.length > 0, `${path}: árvore vazia`);
    assertUniqueIds(nodes, path);
    const nodeIds = new Set(nodes.map((node) => node.id));
    for (const node of nodes) {
      assertPositiveInteger(node.maxRank, `${path}.${node.id}.maxRank`);
      assertEffect(node.effect, `${path}.${node.id}`);
      if (node.requires !== undefined) {
        assert(
          nodeIds.has(node.requires) && node.requires !== node.id,
          `${path}.${node.id}: requires desconhecido (${node.requires})`,
        );
      }
    }
  });

  // Nenhum stat pode zerar com TUDO no teto: melhorias + relíquias + evoluções
  // + a árvore do personagem (a soma é linear; o pior caso é ter tudo).
  for (const character of data.characters) {
    const maxedStacks = data.upgrades.map((def) => {
      if (def.isFallback === true) return 0;
      if (def.characterId !== undefined && def.characterId !== character.id) return 0;
      return def.maxStacks;
    });
    const maxedTalents = data.talents.map((def) => def.maxRank);
    const extras = [
      ...data.relics.flatMap((def) => def.effects.map((effect) => ({ effect, count: 1 }))),
      ...data.evolutions.flatMap((def) => def.effects.map((effect) => ({ effect, count: 1 }))),
      ...data.mastery
        .filter((tree) => tree.characterId === character.id)
        .flatMap((tree) => masteryNodes(tree))
        .map((node) => ({ effect: node.effect, count: node.maxRank })),
    ];
    for (const stat of ALL_UPGRADE_STATS) {
      const atCap = effectiveStatValue(data, character, stat, maxedStacks, maxedTalents, extras);
      const base = baseStatValue(data, character, stat);
      if (base === 0) {
        assert(atCap >= 0, `stat ${stat} fica < 0 com tudo no teto (personagem ${character.id})`);
      } else {
        assert(
          atCap > 0,
          `stat ${stat} zera (${atCap}) com melhorias, relíquias, evoluções e árvore no teto ` +
            `(personagem ${character.id})`,
        );
      }
    }
  }
}

function assertPositiveInteger(value: number, fieldPath: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${fieldPath} deve ser inteiro >= 1 (recebeu ${value})`);
  }
}

function walkFinitePositive(node: object, path: string): void {
  for (const [key, value] of Object.entries(node)) {
    const fieldPath = `${path}.${key}`;
    if (WALK_SKIP_PATHS.has(fieldPath)) continue;
    if (typeof value === 'number') {
      assertFinitePositive(value, fieldPath);
    } else if (typeof value === 'object' && value !== null) {
      walkFinitePositive(value, fieldPath);
    } else {
      throw new Error(`${fieldPath} tem tipo inesperado (${typeof value})`);
    }
  }
}

function assertFinitePositive(value: number, fieldPath: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${fieldPath} deve ser um número finito e positivo (recebeu ${value})`);
  }
}

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

/**
 * Arma de run (2026-12-03): um nível por stack, números finitos e positivos,
 * e os campos que cada desenho realmente usa preenchidos.
 */
function validateWeapon(def: UpgradeDef, path: string): void {
  const weapon = def.weapon!;
  assert(WEAPON_KINDS.includes(weapon.kind), `${path}: desenho de arma desconhecido (${weapon.kind})`);
  assert(def.effect === undefined, `${path}: arma não pode ter efeito contínuo de stat`);
  assert(def.isFallback !== true, `${path}: arma não pode ser o fallback`);
  assert(
    weapon.levels.length === def.maxStacks,
    `${path}: arma precisa de um nível por stack (${weapon.levels.length} níveis, ${def.maxStacks} stacks)`,
  );
  if (weapon.kind !== 'orbit') assertFinitePositive(weapon.range, `${path}.weapon.range`);
  if (weapon.kind === 'orbit' || weapon.kind === 'rocket' || weapon.kind === 'ball') {
    assertFinitePositive(weapon.speed, `${path}.weapon.speed`);
  }
  if (weapon.kind !== 'orbit' && weapon.kind !== 'chain') {
    assertFinitePositive(weapon.duration, `${path}.weapon.duration`);
  }
  if (weapon.kind === 'orbit' || weapon.kind === 'rocket') {
    assertFinitePositive(weapon.hitRadius, `${path}.weapon.hitRadius`);
  }
  weapon.levels.forEach((level, n) => {
    const levelPath = `${path}.weapon.levels[${n}]`;
    assertFinitePositive(level.damage, `${levelPath}.damage`);
    assertFinitePositive(level.cooldown, `${levelPath}.cooldown`);
    assertFinitePositive(level.area, `${levelPath}.area`);
    assert(Number.isInteger(level.count) && level.count >= 1, `${levelPath}.count deve ser inteiro >= 1`);
    assert(level.line.length > 0, `${levelPath}.line vazia`);
  });
}
