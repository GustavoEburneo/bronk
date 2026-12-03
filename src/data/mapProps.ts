/**
 * RECHEIO dos mapas como dado (2026-12-03, ampliação): prédios, casas,
 * barracas, árvores, pedras, lagos… gerados aqui, uma vez, por semente fixa.
 * É a fonte ÚNICA para os dois lados:
 * - a SIM lê `radius > 0` como obstáculo (círculo no plano — `sim/obstacles.ts`);
 * - o RENDER desenha cada `kind` (`render/mapProps.ts`).
 * Assim o que bloqueia é sempre o que se vê, e o layout é o mesmo em toda run.
 *
 * Regras do gerador (valem para os três mapas):
 * - `SPAWN_CLEAR`: nada sólido perto do (0,0) — a run começa em campo aberto;
 * - `SOLID_GAP`: folga mínima entre dois sólidos. É MAIOR que o diâmetro dos
 *   inimigos que colidem (`OBSTACLE_MAX_ENEMY_RADIUS` na sim): a horda sempre
 *   tem passagem entre dois obstáculos e não fica presa numa quina.
 */
import type { MorroDef } from './relief';
import {
  CIDADE_HALF,
  CORCOVADO_X,
  CORCOVADO_Z,
  FEIRA_HALF,
  RIO_HALF,
  rioMorros,
} from './relief';

export type MapPropKind =
  // cidade
  | 'predio'
  | 'esqueleto'
  | 'sobrado'
  | 'carro'
  | 'cacamba'
  | 'banca'
  | 'monte'
  | 'barreira'
  | 'ponto'
  | 'poste'
  | 'banco'
  | 'fonte'
  | 'cone'
  // natureza (todos os mapas)
  | 'arvore'
  | 'arbusto'
  | 'pedra'
  | 'coqueiro'
  // feira
  | 'barraca'
  | 'casinha'
  | 'fardo'
  | 'carroca'
  | 'poco'
  | 'igreja'
  | 'lago'
  | 'tufo'
  | 'cerca'
  | 'espantalho'
  // rio
  | 'barraco'
  | 'quiosque'
  | 'espigao';

export interface MapProp {
  kind: MapPropKind;
  x: number;
  z: number;
  /** Raio de COLISÃO no plano (u). 0 = só enfeite, atravessável. */
  radius: number;
  /** Altura aproximada (u): a câmera usa para não ficar atrás de parede. */
  height: number;
  /** Giro em Y (rad). */
  rot: number;
  /** Fator de tamanho do desenho (1 = padrão do `kind`). */
  size: number;
  /** Inteiro para o render variar cor/textura sem RNG próprio. */
  variant: number;
}

/** Raio em volta do spawn (0,0) sem nenhum sólido (u). */
export const SPAWN_CLEAR = 34;
/** Folga mínima entre as bordas de dois sólidos (u). */
export const SOLID_GAP = 2.4;
/** Margem da borda da arena para o centro de um prop (u), além do raio dele. */
const EDGE_MARGIN = 3;

/** Avenidas da cidade: uma a cada tanto (u), nos dois eixos, passando pelo 0. */
export const CITY_STREET_SPACING = 40;
/** Meia-largura da pista (u): nada sólido nasce dentro dela, salvo carro na guia. */
export const CITY_STREET_HALF_WIDTH = 5;

/** mulberry32 local: `data` não importa de `sim` (mesma fórmula de sim/rng.ts). */
function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface PlaceOptions {
  radius?: number;
  height?: number;
  rot?: number;
  size?: number;
  variant?: number;
}

/** Acumula os props de um mapa aplicando as regras de espaço. */
class Layout {
  readonly props: MapProp[] = [];
  private readonly solids: MapProp[] = [];

  constructor(
    private readonly half: number,
    readonly rnd: () => number,
  ) {}

  /** Há espaço para um sólido de raio `radius` em (x, z)? */
  fits(x: number, z: number, radius: number): boolean {
    const limit = this.half - radius - EDGE_MARGIN;
    if (x < -limit || x > limit || z < -limit || z > limit) return false;
    if (Math.hypot(x, z) < SPAWN_CLEAR + radius) return false;
    for (const other of this.solids) {
      const min = radius + other.radius + SOLID_GAP;
      const dx = x - other.x;
      const dz = z - other.z;
      if (dx * dx + dz * dz < min * min) return false;
    }
    return true;
  }

  /**
   * Coloca o prop se couber (sólido) ou sempre (enfeite dentro da arena).
   * Devolve se colocou.
   */
  add(kind: MapPropKind, x: number, z: number, options: PlaceOptions = {}): boolean {
    const radius = options.radius ?? 0;
    if (radius > 0) {
      if (!this.fits(x, z, radius)) return false;
    } else {
      const limit = this.half - 1;
      if (x < -limit || x > limit || z < -limit || z > limit) return false;
    }
    const prop: MapProp = {
      kind,
      x,
      z,
      radius,
      height: options.height ?? 0,
      rot: options.rot ?? 0,
      size: options.size ?? 1,
      variant: options.variant ?? Math.floor(this.rnd() * 1000),
    };
    this.props.push(prop);
    if (radius > 0) this.solids.push(prop);
    return true;
  }

  /** Espalha até `count` props em posições sorteadas na arena inteira. */
  scatter(
    count: number,
    kind: MapPropKind,
    make: () => PlaceOptions,
    accept: (x: number, z: number) => boolean = () => true,
  ): void {
    let placed = 0;
    const span = this.half * 2 - 8;
    for (let attempt = 0; attempt < count * 12 && placed < count; attempt++) {
      const x = (this.rnd() - 0.5) * span;
      const z = (this.rnd() - 0.5) * span;
      if (!accept(x, z)) continue;
      if (this.add(kind, x, z, make())) placed++;
    }
  }

  /** Bosque: `count` árvores em disco de raio `spread` em volta de (cx, cz). */
  grove(cx: number, cz: number, spread: number, count: number, kind: MapPropKind = 'arvore'): void {
    for (let i = 0; i < count; i++) {
      const angle = this.rnd() * Math.PI * 2;
      const dist = Math.sqrt(this.rnd()) * spread;
      this.add(kind, cx + Math.cos(angle) * dist, cz + Math.sin(angle) * dist, this.tree());
    }
  }

  /** Árvore de tamanho sorteado: o tronco é o obstáculo, a copa não. */
  tree(): PlaceOptions {
    const size = 0.9 + this.rnd() * 1.0;
    return { radius: 0.45 * size, height: 4 * size, size, rot: this.rnd() * Math.PI * 2 };
  }

  /** Pedra de tamanho sorteado (as grandes viram obstáculo de verdade). */
  rock(): PlaceOptions {
    const size = 0.8 + this.rnd() * 1.8;
    return { radius: 0.75 * size, height: 0.8 * size, size, rot: this.rnd() * Math.PI };
  }
}

// ---------------------------------------------------------------------------
// Avenida em Obras: malha de avenidas a cada 40 u e um quarteirão por célula
// ---------------------------------------------------------------------------

type BlockKind = 'predios' | 'sobrados' | 'praca' | 'obra' | 'estacionamento';

function pickBlock(roll: number): BlockKind {
  if (roll < 0.3) return 'predios';
  if (roll < 0.55) return 'sobrados';
  if (roll < 0.7) return 'praca';
  if (roll < 0.86) return 'obra';
  return 'estacionamento';
}

function buildCidade(): MapProp[] {
  const layout = new Layout(CIDADE_HALF, makeRandom(0xc1dade));
  const rnd = layout.rnd;
  const blocks = (CIDADE_HALF * 2) / CITY_STREET_SPACING;

  for (let bi = 0; bi < blocks; bi++) {
    for (let bj = 0; bj < blocks; bj++) {
      const cx = -CIDADE_HALF + (bi + 0.5) * CITY_STREET_SPACING;
      const cz = -CIDADE_HALF + (bj + 0.5) * CITY_STREET_SPACING;
      // Os 4 quarteirões do miolo são praça: a run começa em campo aberto.
      const central = Math.abs(cx) < CITY_STREET_SPACING && Math.abs(cz) < CITY_STREET_SPACING;
      const kind = central ? 'praca' : pickBlock(rnd());

      switch (kind) {
        case 'predios':
          for (const ox of [-8, 8]) {
            for (const oz of [-8, 8]) {
              layout.add('predio', cx + ox + (rnd() - 0.5), cz + oz + (rnd() - 0.5), {
                radius: 5.2,
                height: 8 + rnd() * 14,
                rot: (rnd() - 0.5) * 0.14,
              });
            }
          }
          break;
        case 'sobrados':
          for (const ox of [-10, 0, 10]) {
            for (const oz of [-10, 0, 10]) {
              if (ox === 0 && oz === 0) {
                // Quintal no meio do quarteirão.
                layout.add('arvore', cx, cz, layout.tree());
                continue;
              }
              layout.add('sobrado', cx + ox + (rnd() - 0.5), cz + oz + (rnd() - 0.5), {
                radius: 3.2,
                height: 3.4 + rnd() * 2.4,
                rot: Math.floor(rnd() * 4) * (Math.PI / 2) + (rnd() - 0.5) * 0.12,
              });
            }
          }
          break;
        case 'praca': {
          layout.add('fonte', cx, cz, { radius: 2.2, height: 1.2 });
          for (let i = 0; i < 4; i++) {
            const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
            layout.add('banco', cx + Math.cos(angle) * 5, cz + Math.sin(angle) * 5, {
              rot: -angle + Math.PI / 2,
            });
          }
          for (let i = 0; i < 9; i++) {
            const angle = (i / 9) * Math.PI * 2 + rnd() * 0.4;
            const dist = 9 + rnd() * 4.5;
            layout.add('arvore', cx + Math.cos(angle) * dist, cz + Math.sin(angle) * dist, layout.tree());
          }
          for (let i = 0; i < 6; i++) {
            layout.add('arbusto', cx + (rnd() - 0.5) * 26, cz + (rnd() - 0.5) * 26, {
              size: 0.7 + rnd() * 0.7,
            });
          }
          break;
        }
        case 'obra': {
          layout.add('esqueleto', cx - 6, cz - 5, { radius: 5.6, height: 12, rot: (rnd() - 0.5) * 0.2 });
          for (let i = 0; i < 3; i++) {
            layout.add('monte', cx + 4 + rnd() * 8, cz - 10 + i * 9 + rnd() * 2, {
              radius: 1.7,
              height: 1.4,
              rot: rnd() * Math.PI,
            });
          }
          for (let i = 0; i < 2; i++) {
            layout.add('cacamba', cx - 10 + i * 9, cz + 9 + rnd() * 3, {
              radius: 1.5,
              height: 1.4,
              rot: (rnd() - 0.5) * 0.5,
            });
          }
          for (let i = 0; i < 4; i++) {
            layout.add('barreira', cx - 12 + i * 8, cz + 14.2, { radius: 0.9, height: 1, rot: (rnd() - 0.5) * 0.3 });
          }
          for (let i = 0; i < 8; i++) {
            layout.add('cone', cx + (rnd() - 0.5) * 28, cz + (rnd() - 0.5) * 28, { rot: rnd() * 6 });
          }
          break;
        }
        case 'estacionamento':
          for (const oz of [-8, 8]) {
            for (let slot = 0; slot < 5; slot++) {
              if (rnd() < 0.25) continue; // vaga vazia
              layout.add('carro', cx - 11 + slot * 5.5, cz + oz, {
                radius: 1.5,
                height: 1.6,
                rot: Math.PI / 2 + (rnd() - 0.5) * 0.2,
              });
            }
          }
          layout.add('banca', cx + 12, cz, { radius: 1.6, height: 2.6, rot: -Math.PI / 2 });
          break;
      }
    }
  }

  // Mobiliário das avenidas: poste aceso a cada 20 u, alternando o lado, e
  // de vez em quando um carro estacionado na guia ou um ponto de ônibus.
  const curb = CITY_STREET_HALF_WIDTH + 0.9;
  for (let street = -CIDADE_HALF + CITY_STREET_SPACING; street < CIDADE_HALF; street += CITY_STREET_SPACING) {
    let flip = 1;
    for (let along = -CIDADE_HALF + 10; along < CIDADE_HALF; along += 20) {
      flip = -flip;
      // Cruzamento não tem poste (os dois eixos brigariam pelo mesmo canto).
      const nearCrossing =
        Math.abs(((along % CITY_STREET_SPACING) + CITY_STREET_SPACING) % CITY_STREET_SPACING) < 7 ||
        Math.abs(((along % CITY_STREET_SPACING) + CITY_STREET_SPACING) % CITY_STREET_SPACING) > 33;
      if (!nearCrossing) {
        // Avenida ao longo de X (em z = street) e ao longo de Z (em x = street).
        layout.add('poste', along, street + flip * curb, { rot: flip > 0 ? Math.PI / 2 : -Math.PI / 2, height: 0 });
        layout.add('poste', street + flip * curb, along, { rot: flip > 0 ? Math.PI : 0, height: 0 });
      }
      const side = rnd() < 0.5 ? -1 : 1;
      const offset = side * (CITY_STREET_HALF_WIDTH - 1.2);
      const roll = rnd();
      if (roll < 0.22) {
        layout.add('carro', along + 5, street + offset, { radius: 1.5, height: 1.6, rot: (rnd() - 0.5) * 0.12 });
      } else if (roll < 0.4) {
        layout.add('carro', street + offset, along + 5, {
          radius: 1.5,
          height: 1.6,
          rot: Math.PI / 2 + (rnd() - 0.5) * 0.12,
        });
      } else if (roll < 0.46) {
        layout.add('ponto', along + 5, street + side * (curb + 1.4), {
          radius: 1.6,
          height: 2.6,
          rot: side > 0 ? Math.PI : 0,
        });
      } else if (roll < 0.52) {
        layout.add('cone', along + 5, street + offset * 0.5, {});
      }
    }
  }

  return layout.props;
}

// ---------------------------------------------------------------------------
// Feira de Domingo: largo no centro, ruas de barracas, vilas, roça e lagos
// ---------------------------------------------------------------------------

function buildFeira(): MapProp[] {
  const layout = new Layout(FEIRA_HALF, makeRandom(0xfe17a));
  const rnd = layout.rnd;

  // Quatro RUAS DE BARRACAS saindo do largo, uma para cada lado: duas
  // fileiras de frente uma para a outra, com o corredor no meio.
  for (const [ax, az] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    for (let dist = 40; dist <= 104; dist += 7.8) {
      for (const lateral of [-7.5, 7.5]) {
        if (rnd() < 0.12) continue; // ponto vago na fileira
        const x = ax * dist + az * lateral;
        const z = az * dist + ax * lateral;
        // A barraca olha para o corredor.
        const facing = ax !== 0 ? (lateral > 0 ? Math.PI : 0) : lateral > 0 ? -Math.PI / 2 : Math.PI / 2;
        layout.add('barraca', x, z, { radius: 2.6, height: 3.4, rot: facing + (rnd() - 0.5) * 0.14 });
      }
    }
  }

  // Igrejinha do largo: o marco do mapa, agora DENTRO da arena.
  layout.add('igreja', 74, -74, { radius: 6, height: 9, rot: -Math.PI / 4 });

  // VILAS: casinhas em roda de um poço, com quintal de árvore e cerca.
  for (const [vx, vz] of [
    [74, -100],
    [100, -62],
    [-78, -78],
    [78, 82],
    [-84, 70],
    [-118, -28],
    [118, 34],
    [-30, 122],
    [34, -124],
  ] as const) {
    layout.add('poco', vx, vz, { radius: 1.3, height: 2.2 });
    const houses = 6 + Math.floor(rnd() * 4);
    for (let i = 0; i < houses; i++) {
      const angle = (i / houses) * Math.PI * 2 + rnd() * 0.5;
      const dist = 11 + rnd() * 10;
      layout.add('casinha', vx + Math.cos(angle) * dist, vz + Math.sin(angle) * dist, {
        radius: 3.1,
        height: 3.6,
        // De frente para o poço.
        rot: Math.atan2(-Math.cos(angle), -Math.sin(angle)) + (rnd() - 0.5) * 0.3,
      });
    }
    layout.grove(vx, vz, 26, 7);
    layout.add('cerca', vx + 24, vz + (rnd() - 0.5) * 10, { size: 12, rot: Math.PI / 2 + (rnd() - 0.5) * 0.3 });
    layout.add('carroca', vx + (rnd() - 0.5) * 12, vz - 7 - rnd() * 4, {
      radius: 1.6,
      height: 1.5,
      rot: rnd() * Math.PI * 2,
    });
  }

  // LAGOS: não dá para atravessar a nado — contornar é a jogada.
  for (const [lx, lz, lr] of [
    [-52, 44, 9],
    [56, 46, 7],
    [-48, -112, 8],
    [126, -112, 9],
  ] as const) {
    if (!layout.add('lago', lx, lz, { radius: lr, height: 0, size: lr })) continue;
    for (let i = 0; i < 7; i++) {
      const angle = rnd() * Math.PI * 2;
      const dist = lr + 3.4 + rnd() * 3;
      const make = rnd() < 0.5 ? layout.rock() : layout.tree();
      layout.add(rnd() < 0.5 ? 'pedra' : 'arvore', lx + Math.cos(angle) * dist, lz + Math.sin(angle) * dist, make);
    }
  }

  // ROÇA: canteiros de plantação (atravessáveis), espantalho e fardos de feno.
  for (const [fx, fz, turn] of [
    [-122, 104, 0],
    [120, 108, 1],
    [-124, -118, 1],
    [44, 112, 0],
    [-36, -78, 0],
    [126, -20, 1],
    [-128, 30, 0],
  ] as const) {
    for (let row = 0; row < 6; row++) {
      for (let p = 0; p < 9; p++) {
        const u = (row - 2.5) * 3.2;
        const v = (p - 4) * 2.6 + (rnd() - 0.5) * 0.8;
        layout.add('tufo', fx + (turn === 0 ? u : v), fz + (turn === 0 ? v : u), { rot: rnd() * Math.PI });
      }
    }
    layout.add('espantalho', fx, fz, { rot: rnd() * Math.PI * 2 });
    for (let i = 0; i < 4; i++) {
      layout.add('fardo', fx + (rnd() - 0.5) * 30, fz + (rnd() < 0.5 ? -1 : 1) * (14 + rnd() * 4), {
        radius: 1.2,
        height: 1.4,
        rot: rnd() * Math.PI,
      });
    }
    layout.add('cerca', fx, fz + 13, { size: 22, rot: 0 });
  }

  // Mato solto entre uma coisa e outra.
  layout.scatter(150, 'arvore', () => layout.tree());
  layout.scatter(55, 'pedra', () => layout.rock());
  layout.scatter(90, 'arbusto', () => ({ size: 0.6 + rnd() * 0.9, rot: rnd() * 6 }));
  layout.scatter(26, 'fardo', () => ({ radius: 1.2, height: 1.4, rot: rnd() * Math.PI }));

  return layout.props;
}

// ---------------------------------------------------------------------------
// Rio de Janeiro: favela nas encostas, espigões na orla, mata e pedras
// ---------------------------------------------------------------------------

function buildRio(): MapProp[] {
  const layout = new Layout(RIO_HALF, makeRandom(0x510de));
  const rnd = layout.rnd;
  /** A orla (calçadão) começa aqui: daqui para +Z só coisa de praia. */
  const orla = RIO_HALF - 26;

  // FAVELA: barracos empilhados na encosta de alguns morros (anel entre o
  // terço e a borda do morro — o cume fica livre para se chegar lá em cima).
  const favelas: readonly MorroDef[] = [
    rioMorros[1]!, // Morro leste
    rioMorros[3]!, // canto noroeste antigo
    rioMorros[5]!, // sudoeste
    rioMorros[20]!, // maciço noroeste
    rioMorros[21]!, // maciço nordeste
    rioMorros[23]!, // leste alto
    rioMorros[24]!, // oeste alto
    rioMorros[26]!, // Dois Irmãos
    rioMorros[28]!, // norte
  ];
  for (const morro of favelas) {
    const houses = Math.round(morro.sigma * 1.1);
    for (let i = 0; i < houses; i++) {
      const angle = rnd() * Math.PI * 2;
      const dist = morro.sigma * (0.4 + rnd() * 0.75);
      layout.add('barraco', morro.x + Math.cos(angle) * dist, morro.z + Math.sin(angle) * dist, {
        radius: 1.9,
        height: 2.2 + rnd() * 2.6,
        rot: (rnd() - 0.5) * 0.6,
        size: 0.85 + rnd() * 0.4,
      });
    }
  }

  // ESPIGÕES da orla: a parede de prédios de frente para o mar, com vãos.
  for (let x = -RIO_HALF + 16; x <= RIO_HALF - 16; x += 19) {
    if (rnd() < 0.2) continue; // um vão de rua até a praia
    layout.add('espigao', x + (rnd() - 0.5) * 3, orla - 12 + (rnd() - 0.5) * 4, {
      radius: 5.4,
      height: 13 + rnd() * 13,
      rot: (rnd() - 0.5) * 0.1,
    });
  }

  // Calçadão: quiosques e a fileira de coqueiros.
  for (let x = -RIO_HALF + 30; x <= RIO_HALF - 30; x += 46) {
    layout.add('quiosque', x + (rnd() - 0.5) * 8, RIO_HALF - 10, { radius: 1.9, height: 3.2 });
  }
  for (let x = -RIO_HALF + 10; x <= RIO_HALF - 10; x += 11) {
    const size = 1.0 + rnd() * 0.35;
    layout.add('coqueiro', x + (rnd() - 0.5) * 5, RIO_HALF - 5.5 + (rnd() - 0.5) * 2, {
      radius: 0.35,
      height: 4.5 * size,
      size,
      rot: rnd() * Math.PI * 2,
    });
  }

  // Mata atlântica e pedras: em todo canto, menos na orla e no mirante do Cristo.
  const wild = (x: number, z: number): boolean =>
    z < orla - 22 && Math.hypot(x - CORCOVADO_X, z - CORCOVADO_Z) > 9;
  // Bosques fechados ao pé dos maciços…
  for (const morro of [rioMorros[0]!, rioMorros[20]!, rioMorros[22]!, rioMorros[25]!, rioMorros[29]!]) {
    const angle = rnd() * Math.PI * 2;
    const dist = morro.sigma * 1.25;
    layout.grove(morro.x + Math.cos(angle) * dist, morro.z + Math.sin(angle) * dist, 16, 16);
  }
  // …e o resto espalhado.
  layout.scatter(230, 'arvore', () => layout.tree(), wild);
  layout.scatter(85, 'pedra', () => layout.rock(), wild);
  layout.scatter(110, 'arbusto', () => ({ size: 0.6 + rnd() * 0.9, rot: rnd() * 6 }), wild);
  layout.scatter(26, 'coqueiro', () => ({ radius: 0.35, height: 4.5, rot: rnd() * 6 }), (_x, z) => z > orla - 40 && z < orla - 20);

  return layout.props;
}

/** Recheio de cada mapa, gerado uma vez no carregamento do módulo. */
export const cidadeProps: MapProp[] = buildCidade();
export const feiraProps: MapProp[] = buildFeira();
export const rioProps: MapProp[] = buildRio();

/**
 * Botijões (cenário como arma, 2026-12-03): pontos livres de cenário sólido,
 * espalhados do miolo até o meio do mapa, sem dois colados. Gerados uma vez,
 * com RNG próprio — a lista é dado do mapa, como os props.
 */
function buildExplosives(
  props: readonly MapProp[],
  half: number,
  seed: number,
  count: number,
): { x: number; z: number }[] {
  const rnd = makeRandom(seed);
  const result: { x: number; z: number }[] = [];
  const maxDistance = Math.min(half - 12, 110);
  for (let attempt = 0; attempt < count * 60 && result.length < count; attempt++) {
    const angle = rnd() * Math.PI * 2;
    const distance = EXPLOSIVE_MIN_DISTANCE + rnd() * (maxDistance - EXPLOSIVE_MIN_DISTANCE);
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    let free = true;
    for (const prop of props) {
      if (prop.radius <= 0) continue;
      const min = prop.radius + EXPLOSIVE_CLEARANCE;
      const dx = x - prop.x;
      const dz = z - prop.z;
      if (dx * dx + dz * dz < min * min) {
        free = false;
        break;
      }
    }
    if (!free) continue;
    for (const other of result) {
      if (Math.hypot(x - other.x, z - other.z) < EXPLOSIVE_SPACING) {
        free = false;
        break;
      }
    }
    if (free) result.push({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
  }
  return result;
}

/** O mais perto do centro (u): longe o bastante para não nascer em cima. */
const EXPLOSIVE_MIN_DISTANCE = 12;
/** Folga (u) até o cenário sólido e entre dois botijões. */
const EXPLOSIVE_CLEARANCE = 3;
const EXPLOSIVE_SPACING = 14;

export const cidadeExplosives = buildExplosives(cidadeProps, CIDADE_HALF, 0xb07a, 22);
export const feiraExplosives = buildExplosives(feiraProps, FEIRA_HALF, 0xb07b, 20);
export const rioExplosives = buildExplosives(rioProps, RIO_HALF, 0xb07c, 24);
