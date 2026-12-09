import { EPSILON } from '../core/math';
import type { MapProp } from '../data/mapProps';

/**
 * Obstáculos do mapa (2026-12-03): os props sólidos de `data/mapProps.ts`
 * viram CÍRCULOS no plano. Colidir = ser empurrado para fora do círculo — sem
 * física, sem ricochete; quem anda contra um obstáculo escorrega em volta dele.
 *
 * Grade uniforme montada uma vez no `createWorld`: cada célula lista os
 * obstáculos que podem tocar algo cujo CENTRO esteja nela, então a consulta
 * por entidade olha uma célula só. Zero alocação por tick.
 */
export interface ObstacleField {
  readonly count: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly radius: Float32Array;
  /** Altura do prop (u): o render usa para a câmera não ficar atrás de parede. */
  readonly height: Float32Array;
  readonly cellSize: number;
  /** Células por lado da grade. */
  readonly cols: number;
  /** Coordenada do canto da grade (−halfSize). */
  readonly origin: number;
  /** Célula `c` ocupa `cellItems[cellStart[c] .. cellStart[c + 1])`. */
  readonly cellStart: Int32Array;
  readonly cellItems: Int32Array;
}

/**
 * Só inimigos até este raio colidem com o cenário. Os grandes (tanques,
 * elites, chefe) passam por cima de tudo: a folga entre obstáculos
 * (`SOLID_GAP` em data/mapProps.ts) é maior que o DIÂMETRO de quem colide, e
 * um corpo mais largo que a folga ficaria preso na quina entre dois prédios.
 */
export const OBSTACLE_MAX_ENEMY_RADIUS = 1;

/**
 * Folga de um DROP (orbe, raspadinha) em relação ao cenário: inimigo grande
 * atravessa parede e pode morrer dentro de um prédio — o que ele solta é
 * empurrado para fora, ao alcance do jogador.
 */
export const DROP_CLEARANCE = 0.6;

const CELL_SIZE = 16;
/** Maior raio de quem consulta (jogador ou inimigo que colide), com sobra. */
const QUERY_MARGIN = OBSTACLE_MAX_ENEMY_RADIUS + 0.5;

export function buildObstacleField(props: readonly MapProp[], halfSize: number): ObstacleField {
  const solids = props.filter((prop) => prop.radius > 0);
  const count = solids.length;
  const x = new Float32Array(count);
  const z = new Float32Array(count);
  const radius = new Float32Array(count);
  const height = new Float32Array(count);
  const cols = Math.max(1, Math.ceil((halfSize * 2) / CELL_SIZE));
  const origin = -halfSize;
  const clampCell = (value: number): number => {
    const cell = Math.floor((value - origin) / CELL_SIZE);
    return cell < 0 ? 0 : cell >= cols ? cols - 1 : cell;
  };

  // Duas passadas (contar, depois preencher): listas por célula em um buffer só.
  const cellStart = new Int32Array(cols * cols + 1);
  const forEachCell = (i: number, visit: (cell: number) => void): void => {
    const reach = radius[i]! + QUERY_MARGIN;
    const x0 = clampCell(x[i]! - reach);
    const x1 = clampCell(x[i]! + reach);
    const z0 = clampCell(z[i]! - reach);
    const z1 = clampCell(z[i]! + reach);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) visit(cz * cols + cx);
  };
  for (let i = 0; i < count; i++) {
    const prop = solids[i]!;
    x[i] = prop.x;
    z[i] = prop.z;
    radius[i] = prop.radius;
    height[i] = prop.height;
    forEachCell(i, (cell) => {
      cellStart[cell + 1] = cellStart[cell + 1]! + 1;
    });
  }
  for (let cell = 0; cell < cols * cols; cell++) {
    cellStart[cell + 1] = cellStart[cell + 1]! + cellStart[cell]!;
  }
  const cellItems = new Int32Array(cellStart[cols * cols]!);
  const cursor = cellStart.slice(0, cols * cols);
  for (let i = 0; i < count; i++) {
    forEachCell(i, (cell) => {
      cellItems[cursor[cell]!] = i;
      cursor[cell] = cursor[cell]! + 1;
    });
  }

  return { count, x, z, radius, height, cellSize: CELL_SIZE, cols, origin, cellStart, cellItems };
}

/** Resultado de `pushOutOfObstacles` (REUSADO: leia antes da próxima chamada). */
export const pushed = { x: 0, z: 0 };

/**
 * Empurra o círculo (x, z, bodyRadius) para fora dos obstáculos da célula
 * dele e deixa a posição corrigida em `pushed`. Devolve se algo mudou —
 * quando `false`, `pushed` nem é tocado e o chamador não escreve nada (mapa
 * sem obstáculo por perto não muda um bit).
 */
export function pushOutOfObstacles(
  field: ObstacleField,
  x: number,
  z: number,
  bodyRadius: number,
): boolean {
  if (field.count === 0) return false;
  let cx = Math.floor((x - field.origin) / field.cellSize);
  let cz = Math.floor((z - field.origin) / field.cellSize);
  if (cx < 0) cx = 0;
  else if (cx >= field.cols) cx = field.cols - 1;
  if (cz < 0) cz = 0;
  else if (cz >= field.cols) cz = field.cols - 1;
  const cell = cz * field.cols + cx;
  const end = field.cellStart[cell + 1]!;
  let moved = false;
  for (let n = field.cellStart[cell]!; n < end; n++) {
    const i = field.cellItems[n]!;
    const min = field.radius[i]! + bodyRadius;
    const dx = x - field.x[i]!;
    const dz = z - field.z[i]!;
    const distSq = dx * dx + dz * dz;
    if (distSq >= min * min) continue;
    const dist = Math.sqrt(distSq);
    if (dist > EPSILON) {
      x = field.x[i]! + (dx / dist) * min;
      z = field.z[i]! + (dz / dist) * min;
    } else {
      // Exatamente no centro: qualquer direção serve, desde que fixa.
      x = field.x[i]! + min;
    }
    moved = true;
  }
  if (moved) {
    pushed.x = x;
    pushed.z = z;
  }
  return moved;
}

/**
 * Posição livre para ALGO QUE NASCE em (x, z) — drop, orbe, orelhão,
 * santinho: a própria posição, ou a borda do obstáculo que a cobre. Devolve
 * sempre `pushed` (REUSADO: copie x e z antes da próxima chamada). Entidade
 * que se move todo tick usa `pushOutOfObstacles` direto, que não escreve nada
 * quando não há o que corrigir.
 */
export function spotOutsideObstacles(
  field: ObstacleField,
  x: number,
  z: number,
  clearance: number,
): Readonly<{ x: number; z: number }> {
  if (!pushOutOfObstacles(field, x, z, clearance)) {
    pushed.x = x;
    pushed.z = z;
  }
  return pushed;
}
