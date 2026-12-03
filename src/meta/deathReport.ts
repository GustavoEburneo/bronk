import type { World } from '../sim/world';
import { HitSource } from '../sim/world';
import { EnemyRank } from '../sim/enemyRank';
import { EnemyState } from '../sim/enemyState';

/**
 * CAUSA DA MORTE + DICA (2026-12-03): a tela de fim diz o que matou e o que
 * tentar na próxima — a morte vira aula, não só placar. Leitura pura do world
 * já congelado (nada aqui escreve nele).
 */
export interface DeathReport {
  /** Ex.: "Cercado por 9 inimigos — o golpe final foi de Rato de Entulho". */
  cause: string;
  /** Ex.: "Não pare de andar: use a esquiva (Shift) para furar o cerco". */
  tip: string;
}

/** Raio (u) em volta do jogador que conta como "cercado". */
const SURROUND_RADIUS = 4.5;
/** Inimigos nesse raio a partir dos quais a morte foi por cerco. */
const SURROUND_COUNT = 7;
/** Acima disto a tela diz "mais de N" (o número exato vira ruído). */
const SURROUND_SHOWN_MAX = 30;
/** Morte antes disso (s) ganha a dica de começo de run. */
const EARLY_DEATH_SEC = 60;

/** null quando a run não acabou em morte (vitória ou desistência). */
export function buildDeathReport(world: World): DeathReport | null {
  if (world.player.state !== 'dead') return null;
  const { player, enemies, data } = world;

  if (player.lastHitSource === HitSource.Hazard) {
    const vehicle = world.hazardConfig;
    const name = vehicle === null ? 'um veículo' : `${vehicle.icon} ${vehicle.name}`;
    return {
      cause: `Atropelado por ${name}`,
      tip: 'Quando a buzina tocar, a faixa aparece no chão: saia de lado — o pulo não desvia, a esquiva (Shift) atravessa.',
    };
  }

  let nearby = 0;
  for (let i = 0; i < enemies.count; i++) {
    if (enemies.state[i] !== EnemyState.Chasing) continue;
    const dx = enemies.posX[i]! - player.x;
    const dz = enemies.posZ[i]! - player.z;
    if (dx * dx + dz * dz <= SURROUND_RADIUS * SURROUND_RADIUS) nearby++;
  }

  const type = data.enemyTypes[player.lastHitSource];
  if (type === undefined) {
    return { cause: 'O expediente acabou', tip: 'Fique em movimento e pegue os orbes de XP: nível é sobrevivência.' };
  }
  const killer = `${type.icon} ${type.name}`;

  if (player.lastHitRank === EnemyRank.Boss) {
    return {
      cause: `Derrubado pelo chefe: ${killer}`,
      tip: 'Não troque pancada parado: bata e saia. Os reforços que ele convoca viram XP — limpe-os primeiro.',
    };
  }
  if (player.lastHitRank === EnemyRank.MiniBoss) {
    return {
      cause: `Derrubado pelo mini-chefe (${killer} gigante)`,
      tip: 'Leve-o até um botijão e exploda na cara dele; guarde a esquiva (Shift) para quando ele encostar.',
    };
  }
  if (player.lastHitRank === EnemyRank.Elite) {
    return {
      cause: `Derrubado por um elite: ${killer}`,
      tip: 'Elite bate 50% mais forte e é lento: ande em círculo em volta dele e deixe a habilidade trabalhar.',
    };
  }
  if (nearby >= SURROUND_COUNT) {
    return {
      cause: `Cercado por ${nearby > SURROUND_SHOWN_MAX ? `mais de ${SURROUND_SHOWN_MAX}` : nearby} inimigos — o golpe final foi de ${killer}`,
      tip: 'Tente não parar de andar. Quando o cerco fechar, a esquiva (Shift) atravessa a horda sem levar dano.',
    };
  }
  if (world.curses.length > 0 && world.time >= EARLY_DEATH_SEC) {
    const names = world.curses.map((index) => data.curses[index]!.name).join(', ');
    return {
      cause: `${killer} cobrou a promessa (${names})`,
      tip: 'Maldição paga mais banana, mas a conta chega: pegue quando o build já estiver redondo.',
    };
  }
  if (world.time < EARLY_DEATH_SEC) {
    return {
      cause: `Pego por ${killer} logo no começo`,
      tip: 'Nos primeiros minutos, ande em círculos largos e recolha XP: as primeiras melhorias decidem a run.',
    };
  }

  switch (type.behavior.kind) {
    case 'flyby':
      return {
        cause: `Atingido em cheio por ${killer}`,
        tip: 'Voador vem em linha reta e não faz curva: um passo de lado basta. Ficar parado é o que ele quer.',
      };
    case 'investida':
      return {
        cause: `Atropelado pela investida de ${killer}`,
        tip: 'Ele para e mira antes de arrancar: mude de direção nessa pausa, ou pule — no alto do pulo ele passa por baixo.',
      };
    case 'chase':
      return type.moveSpeed >= 4.5
        ? {
            cause: `Alcançado por ${killer}`,
            tip: 'Os rápidos são frágeis: vire e bata neles em vez de correr — fugir em linha reta não funciona.',
          }
        : {
            cause: `Esmagado por ${killer}`,
            tip: 'Os lentos batem forte: não encoste. Mantenha distância e use o cenário (botijões!) para limpar.',
          };
    default: {
      const unhandled: never = type.behavior;
      throw new Error(`comportamento sem dica: ${JSON.stringify(unhandled)}`);
    }
  }
}
