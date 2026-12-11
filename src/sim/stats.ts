import type { GameData } from '../data/tables';
import type { CharacterDef } from '../data/characters';
import type { StatSource } from '../data/upgrades';
import { effectiveStatValue } from '../data/upgrades';
import type { World } from './world';

/**
 * Stats efetivos do player: base do personagem equipado + melhorias aplicadas,
 * pela regra linear de `data/upgrades.ts`. Os stat-alvos `ability.*` resolvem
 * contra a habilidade equipada (mordida da capivara, cartas do carteiro,
 * fumaça do churrasqueiro).
 * É um cache recalculado só quando uma melhoria é aplicada — os sistemas do
 * tick leem daqui, nunca recalculam por frame.
 */
export interface EffectiveStats {
  abilityDamage: number;
  abilityRange: number;
  abilityCooldown: number;
  /** Chance de crítico por inimigo atingido (fração 0..1; base 0). */
  critChance: number;
  /** Empurrão por acerto de habilidade (u; base 0). */
  knockback: number;
  moveSpeed: number;
  maxHp: number;
  contactIFrames: number;
  /** Redução PLANA do dano de contato por golpe (HP; base 0). */
  contactArmor: number;
  /** Regeneração contínua (HP/s; base 0). */
  hpRegenPerSec: number;
  /** Raio do player (cache da base; nenhuma melhoria o altera hoje). */
  playerRadius: number;
  magnetRadius: number;
  /** Multiplicador sobre o `xpValue` de cada orbe coletado (base 1). */
  xpGainMultiplier: number;
  /** Recarga da esquiva (s). */
  dashCooldown: number;
  /** Acessórios de arma: projéteis/ataques a mais por arma (inteiro; base 0). */
  weaponExtraCount: number;
  /** Multiplicadores sobre a recarga e a área do nível de cada arma (base 1). */
  weaponCooldownMultiplier: number;
  weaponAreaMultiplier: number;
  /** Chance (0..1) de um abate soltar banana (base `data.bananas.dropChance`). */
  bananaDropChance: number;
  /** Bananas por drop (base `data.bananas.dropAmount`). */
  bananaDropAmount: number;
  /** Vagas da build: armas e passivas DIFERENTES que cabem na run (inteiros). */
  weaponSlots: number;
  passiveSlots: number;
}

export function createEffectiveStats(
  data: GameData,
  character: CharacterDef,
  stacks: readonly number[],
  talentRanks: readonly number[],
  extras: readonly StatSource[] = [],
): EffectiveStats {
  const stats = {
    abilityDamage: 0,
    abilityRange: 0,
    abilityCooldown: 0,
    critChance: 0,
    knockback: 0,
    moveSpeed: 0,
    maxHp: 0,
    contactIFrames: 0,
    contactArmor: 0,
    hpRegenPerSec: 0,
    playerRadius: 0,
    magnetRadius: 0,
    xpGainMultiplier: 0,
    dashCooldown: 0,
    weaponExtraCount: 0,
    weaponCooldownMultiplier: 1,
    weaponAreaMultiplier: 1,
    bananaDropChance: 0,
    bananaDropAmount: 0,
    weaponSlots: 0,
    passiveSlots: 0,
  };
  fillEffectiveStats(data, character, stacks, talentRanks, extras, stats);
  return stats;
}

/** Recalcula `world.stats` in-place (sem alocar) a partir dos stacks atuais. */
export function recomputeEffectiveStats(world: World): void {
  const character = world.data.characters[world.characterIndex]!;
  fillEffectiveStats(
    world.data,
    character,
    world.upgradeStacks,
    world.talentRanks,
    world.extraSources,
    world.stats,
  );
}

function fillEffectiveStats(
  data: GameData,
  character: CharacterDef,
  stacks: readonly number[],
  talentRanks: readonly number[],
  extras: readonly StatSource[],
  out: EffectiveStats,
): void {
  out.abilityDamage = effectiveStatValue(data, character, 'ability.damage', stacks, talentRanks, extras);
  out.abilityRange = effectiveStatValue(data, character, 'ability.range', stacks, talentRanks, extras);
  out.abilityCooldown = effectiveStatValue(
    data,
    character,
    'ability.cooldown',
    stacks, talentRanks, extras);
  out.critChance = effectiveStatValue(data, character, 'ability.critChance', stacks, talentRanks, extras);
  out.knockback = effectiveStatValue(data, character, 'ability.knockback', stacks, talentRanks, extras);
  out.moveSpeed = effectiveStatValue(data, character, 'player.moveSpeed', stacks, talentRanks, extras);
  out.maxHp = effectiveStatValue(data, character, 'player.maxHp', stacks, talentRanks, extras);
  out.contactIFrames = effectiveStatValue(
    data,
    character,
    'player.contactIFrames',
    stacks, talentRanks, extras);
  out.contactArmor = effectiveStatValue(data, character, 'player.contactArmor', stacks, talentRanks, extras);
  out.hpRegenPerSec = effectiveStatValue(data, character, 'player.hpRegen', stacks, talentRanks, extras);
  out.playerRadius = character.stats.radius;
  out.magnetRadius = effectiveStatValue(data, character, 'xp.magnetRadius', stacks, talentRanks, extras);
  out.xpGainMultiplier = effectiveStatValue(
    data,
    character,
    'xp.gainMultiplier',
    stacks, talentRanks, extras);
  out.dashCooldown = effectiveStatValue(data, character, 'dash.cooldown', stacks, talentRanks, extras);
  out.weaponExtraCount = Math.round(
    effectiveStatValue(data, character, 'weapon.count', stacks, talentRanks, extras),
  );
  out.weaponCooldownMultiplier = effectiveStatValue(
    data,
    character,
    'weapon.cooldown',
    stacks, talentRanks, extras);
  out.weaponAreaMultiplier = effectiveStatValue(data, character, 'weapon.area', stacks, talentRanks, extras);
  out.bananaDropChance = effectiveStatValue(data, character, 'banana.dropChance', stacks, talentRanks, extras);
  out.bananaDropAmount = effectiveStatValue(data, character, 'banana.dropAmount', stacks, talentRanks, extras);
  out.weaponSlots = Math.round(
    effectiveStatValue(data, character, 'build.weaponSlots', stacks, talentRanks, extras),
  );
  out.passiveSlots = Math.round(
    effectiveStatValue(data, character, 'build.passiveSlots', stacks, talentRanks, extras),
  );
}
