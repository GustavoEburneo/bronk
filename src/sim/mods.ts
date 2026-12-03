import type { World } from './world';

/**
 * Recalcula `world.mods` (2026-12-03): contrato ativo do orelhão × maldições
 * aceitas. Chamado só quando um dos dois muda (aceite/fim de contrato, aceite
 * de maldição) — os sistemas do tick leem o resultado pronto. Sem contrato e
 * sem maldição tudo fica exatamente 1.
 */
export function refreshMods(world: World): void {
  const mods = world.mods;
  mods.spawnRate = 1;
  mods.xp = 1;
  mods.banana = 1;
  mods.enemySpeed = 1;
  mods.enemyDamage = 1;

  const contract = world.contract;
  if (contract !== null) {
    const effect = world.data.orelhaoOffers[contract.offerIndex]!.effect;
    if (effect.kind === 'modifier') {
      mods.spawnRate *= effect.spawnRateMult;
      mods.xp *= effect.xpMult;
      mods.banana *= effect.bananaMult;
      mods.enemySpeed *= effect.enemySpeedMult;
    }
  }

  for (const curseIndex of world.curses) {
    const curse = world.data.curses[curseIndex]!;
    mods.spawnRate *= curse.spawnRateMult;
    mods.enemySpeed *= curse.enemySpeedMult;
    mods.enemyDamage *= curse.enemyDamageMult;
    mods.banana *= curse.bananaMult;
  }
}
