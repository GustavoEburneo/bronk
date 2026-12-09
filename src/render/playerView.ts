import type * as THREE from 'three';
import type { World } from '../sim/world';
import type { CharacterDef } from '../data/characters';
import type { GroundHeightFn } from './terrain';
import { createCapivaraView } from './player/capivara';
import { createCarteiroView } from './player/carteiro';
import { SMOKE_PULSE_SECONDS, createChurrasqueiroView } from './player/churrasqueiro';

export interface PlayerView {
  readonly group: THREE.Group;
  /**
   * `frameDt` é o tempo de FRAME: alimenta o que segue vivo com a sim pausada
   * (respiração, piscada, ondular da fumaça, tombo da morte); posição, tranco
   * de dano e janela do ataque derivam do estado da sim e congelam com ela.
   */
  update(world: World, alpha: number, frameDt: number): void;
}

/**
 * Vista do player montada POR PERSONAGEM (TECH, "Estado de aplicação"): o
 * beginMatch escolhe o modelo pelo id. Visual novo = ramo novo aqui.
 */
export function createPlayerView(character: CharacterDef, ground: GroundHeightFn): PlayerView {
  switch (character.id) {
    case 'capivara':
      return createCapivaraView(ground);
    case 'carteiro':
      return createCarteiroView(ground);
    case 'churrasqueiro':
      // O pulso visual deriva de "cooldown recém-recarregado" (Motion.sinceAttack):
      // a equivalência 1:1 com o smokeFired exige cooldown base maior que a
      // janela do flash — cooldown <= janela acenderia o pulso permanentemente.
      // Blindagem contra linha futura da tabela.
      if (character.ability.cooldown <= SMOKE_PULSE_SECONDS) {
        throw new Error(
          `cooldown da fumaça (${character.ability.cooldown}s) precisa ser > ` +
            `${SMOKE_PULSE_SECONDS}s (janela do pulso visual)`,
        );
      }
      return createChurrasqueiroView(ground);
    default:
      throw new Error(`personagem sem vista de render: ${character.id}`);
  }
}
