/**
 * Relevo do chão POR MAPA — decisão de 2026-11-23 (mapa Rio de Janeiro):
 * O RELEVO É APRESENTAÇÃO. A sim continua 100% 2D no plano XZ (movimento,
 * alcances, colisões e knockback são centro-a-centro no plano, como sempre);
 * o render consulta esta função pura para deformar o chão e assentar player,
 * inimigos, orbes, cartas e câmera na altura local. Nenhum módulo da sim
 * importa daqui — fronteira do TECH, mesma relação do bounce dos inimigos.
 *
 * A função precisa ser BARATA (chamada por entidade por frame, pior caso
 * ~1,7k chamadas) e SUAVE (sem degraus: o vertex snapping já dá o tremor
 * PS1; relevo serrilhado deixaria entidades saltando).
 */

import type { MorroDef } from '../data/relief';
import {
  CIDADE_HALF,
  FEIRA_HALF,
  RIO_HALF,
  cidadeMorros,
  feiraMorros,
  rioMorros,
} from '../data/relief';

export { CORCOVADO_X, CORCOVADO_Z } from '../data/relief';

/** Altura do chão (u) em (x, z) do mundo. Pura e determinística. */
export type GroundHeightFn = (x: number, z: number) => number;

/** Mapa sem relevo (slots "EM BREVE", testes): altura 0 em todo lugar. */
export const flatGround: GroundHeightFn = () => 0;

/** smoothstep clássico em [0, 1]: rampa suave sem quina. */
function smooth01(t: number): number {
  const clamped = t < 0 ? 0 : t > 1 ? 1 : t;
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * Soma de morros gaussianos a partir da tabela de `data/relief.ts`. Cada morro
 * só entra na conta dentro de 3 sigmas do centro (além disso vale < 0,02% da
 * altura — invisível): com ~40 morros no Rio e milhares de consultas por
 * frame, pular os distantes é o que mantém a função barata.
 */
function makeMorros(morros: readonly MorroDef[]): GroundHeightFn {
  const count = morros.length;
  const cx = new Float64Array(count);
  const cz = new Float64Array(count);
  const amp = new Float64Array(count);
  const invSigmaSq = new Float64Array(count);
  const cutSq = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const morro = morros[i]!;
    cx[i] = morro.x;
    cz[i] = morro.z;
    amp[i] = morro.amp;
    invSigmaSq[i] = 1 / (morro.sigma * morro.sigma);
    cutSq[i] = 9 * morro.sigma * morro.sigma;
  }
  return (x, z) => {
    let height = 0;
    for (let i = 0; i < count; i++) {
      const dx = x - cx[i]!;
      const dz = z - cz[i]!;
      const distSq = dx * dx + dz * dz;
      if (distSq < cutSq[i]!) height += amp[i]! * Math.exp(-distSq * invSigmaSq[i]!);
    }
    return height;
  };
}

/**
 * Relevo dos mapas de borda reta (cidade, feira — 2026-12-03): morros da
 * tabela, DEITANDO até zero perto da borda. Tudo que mora do lado de fora
 * (anel de prédios, barracas, fazenda, guindaste) segue assentado em y = 0
 * sem saber que o mapa ganhou ladeira.
 */
function makeFlatEdgedRelief(morros: readonly MorroDef[], half: number): GroundHeightFn {
  const base = makeMorros(morros);
  const fadeStart = half - 34;
  return (x, z) => {
    const ax = x < 0 ? -x : x;
    const az = z < 0 ? -z : z;
    const edge = ax > az ? ax : az;
    if (edge >= fadeStart + 26) return 0;
    const height = base(x, z);
    return edge <= fadeStart ? height : height * (1 - smooth01((edge - fadeStart) / 26));
  };
}

export const cidadeGroundHeight: GroundHeightFn = makeFlatEdgedRelief(cidadeMorros, CIDADE_HALF);
export const feiraGroundHeight: GroundHeightFn = makeFlatEdgedRelief(feiraMorros, FEIRA_HALF);

/**
 * Relevo do Rio de Janeiro (arena halfSize 200 — ampliada em 2026-12-03; era
 * 110): o CORCOVADO é JOGÁVEL — pico de ~17 u com o Cristo no topo (arena.ts o
 * posiciona com esta mesma função; escalar até ele é a identidade do mapa) —
 * mais ~40 morros e lombadas, ondulação leve no resto, e a faixa de +Z vira
 * orla: o relevo deita até o calçadão (plano perto da borda) e, JÁ FORA da
 * arena, a areia desce ao mar. Os números casam com o cenário em arena.ts e
 * com `RIO_HALF` (data/relief.ts).
 */
const rioMorrosHeight = makeMorros(rioMorros);

export const rioGroundHeight: GroundHeightFn = (x, z) => {
  let height = rioMorrosHeight(x, z);

  // Ondulação leve de rua carioca (período longo: nada de serrilhado).
  height += 0.35 * Math.sin(x * 0.09) * Math.sin(z * 0.11);

  // Orla em +Z: o relevo deita chegando ao calçadão (os últimos 8 u planos)…
  height *= 1 - smooth01((z - (RIO_HALF - 24)) / 16);
  // …e além da borda a areia desce até o nível do mar (~ -2,1 u a 12 u dela).
  height -= 2.1 * smooth01((z - RIO_HALF) / 12);

  return height;
};

/**
 * Função de altura por id de mapa (mesmo padrão do createMapArena: mapa novo
 * com relevo = ramo novo aqui; sem ramo, o mapa é plano — padrão seguro).
 */
export function groundHeightForMap(mapId: string): GroundHeightFn {
  switch (mapId) {
    case 'cidade':
      return cidadeGroundHeight;
    case 'feira':
      return feiraGroundHeight;
    case 'rio':
      return rioGroundHeight;
    default:
      return flatGround;
  }
}
