import * as THREE from 'three';
import type { GameData } from '../data/tables';
import { SIM_DT } from '../data/tables';
import type { World } from '../sim/world';
import { EnemyState } from '../sim/enemyState';
import { applyVertexSnap } from './retro';
import { EnemyRank } from '../sim/enemyRank';
import type { GroundHeightFn } from './terrain';
import { addRigInstanceAttributes } from './enemyRig';
import type { EnemyAnimStyle } from './enemyModels';
import { createEnemyTypeModel, rigged } from './enemyModels';

export interface EnemyInstances {
  /** Um InstancedMesh POR TIPO de inimigo (TECH, "Render: um InstancedMesh POR TIPO"). */
  readonly meshes: readonly THREE.InstancedMesh[];
  update(world: World, alpha: number): void;
}

const MIN_SCALE = 0.05;

/** Guarda numérica contra normalizar vetor nulo (inimigo exatamente no player). */
const MIN_FACING_DIST_SQ = 1e-12;

/**
 * Flash de hit: por quanto tempo (s) o inimigo recém-atingido fica "estourado"
 * de branco (crítico: dourado), apagando em rampa. A cor de instância
 * multiplica o material; valores > 1 clareiam a textura.
 */
const HIT_FLASH_SECONDS = 0.14;
/** Janela (s) do tranco de dano: mola amortecida no corpo e nas peças. */
const HIT_REACT_SECONDS = 0.5;
/** Distância (u) além do toque em que o inimigo já arma o bote. */
const ATTACK_REACH = 1.2;

/** Tinta de instância do elite (multiplica o material; > 1 clareia). */
const ELITE_TINT_R = 1.7;
const ELITE_TINT_G = 1.25;
const ELITE_TINT_B = 0.55;
/** Mini-chefe (2026-12-03): roxo estourado. */
const MINI_BOSS_TINT_R = 1.6;
const MINI_BOSS_TINT_G = 0.7;
const MINI_BOSS_TINT_B = 1.9;

const KIND_CHASE = 0;
const KIND_FLYBY = 1;
const KIND_CHARGE = 2;

/**
 * Hordas desenhadas em lote: 1 `InstancedMesh` POR TIPO de inimigo, cada um
 * com capacidade `enemies.maxAlive` (pior caso: horda inteira de um tipo) e
 * geometria/textura próprias. A cada frame, UMA passada no pool escreve a
 * matriz e o estado de animação de cada inimigo nos buffers do mesh do seu
 * `typeIndex`, num cursor por tipo — a instância i do mesh NÃO corresponde ao
 * slot i do pool. Sem Matrix4/Object3D por instância, sem alocação por frame.
 *
 * ANIMAÇÃO (repaginada em 2026-12-04, ver DECISIONS): tudo é DERIVADO do
 * estado da sim (`stateTime`, `hitTick`, posição) — nada é guardado por
 * inimigo no render, porque o swap-remove do pool troca os slots de lugar.
 * Por isso congela sozinha na pausa e não depende de eventos.
 *
 * - CORPO (matriz da instância): passada com pulo e gingado, inclinação,
 *   BOTE ao encostar no jogador (recua, dá o golpe, volta), TRANCO de dano
 *   (recuo + mola), mira e arrancada da investida, e as mortes (cambalhota,
 *   tombo ou queda em parafuso).
 * - PEÇAS (rig de GPU, ver enemyRig.ts): pernas, asas, rabos, rodas, olhos.
 *
 * Orientação: todo modelo é construído olhando +Z; `chase` encara o player
 * (direção interpolada por frame) e `flyby`/`investida` apontam a direção do
 * pool (`dirX`/`dirZ`).
 *
 * `ground` assenta cada inimigo na altura do relevo do mapa (apresentação —
 * ver render/terrain.ts); em mapa plano é a função constante 0.
 */
export function createEnemyInstances(data: GameData, ground: GroundHeightFn): EnemyInstances {
  const capacity = data.enemies.maxAlive;
  const eliteScale = data.elite.scale;

  // Materiais dos olhos compartilhados entre os tipos. O dispose da cena é
  // idempotente (ver disposeHierarchy no renderer): compartilhar é seguro.
  const eyeWhite = rigged(applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xf4f0e6 })));
  const eyeBlack = rigged(applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x141414 })));

  const types = data.enemyTypes;
  const meshes: THREE.InstancedMesh[] = [];
  const matricesPerType: Float32Array[] = [];
  const colorsPerType: Float32Array[] = [];
  const animPerType: THREE.InstancedBufferAttribute[] = [];
  const clockPerType: THREE.InstancedBufferAttribute[] = [];
  const styles: EnemyAnimStyle[] = [];
  const kinds: number[] = [];
  const windups: number[] = [];
  const chargeTimes: number[] = [];

  const white = new THREE.Color(1, 1, 1);
  for (const type of types) {
    const model = createEnemyTypeModel(type, eyeWhite, eyeBlack);
    const rigAttributes = addRigInstanceAttributes(model.geometry, capacity);
    const mesh = new THREE.InstancedMesh(model.geometry, model.material, capacity);
    // A esfera envolvente é a da geometria base: sem isto, a horda inteira
    // some quando essa esfera sai do frustum.
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Cor por instância (flash de hit): nasce branca (multiplicador neutro).
    for (let i = 0; i < capacity; i++) mesh.setColorAt(i, white);
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);

    // Buffer nasce zerado: inicializa identidade uma vez. O update reescreve
    // sempre os mesmos 12 elementos (rotação × escala + translação); a última
    // linha permanece a da identidade.
    const matrices = mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < capacity; i++) {
      const offset = i * 16;
      matrices[offset] = 1;
      matrices[offset + 5] = 1;
      matrices[offset + 10] = 1;
      matrices[offset + 15] = 1;
    }

    meshes.push(mesh);
    matricesPerType.push(matrices);
    colorsPerType.push(mesh.instanceColor!.array as Float32Array);
    animPerType.push(rigAttributes.anim);
    clockPerType.push(rigAttributes.clock);
    styles.push(model.style);
    const behavior = type.behavior;
    kinds.push(
      behavior.kind === 'chase' ? KIND_CHASE : behavior.kind === 'flyby' ? KIND_FLYBY : KIND_CHARGE,
    );
    windups.push(behavior.kind === 'investida' ? behavior.windup : 0);
    chargeTimes.push(behavior.kind === 'investida' ? behavior.chargeTime : 0);
  }

  // Cursor de escrita por tipo, reutilizado (zero alocação por frame).
  const cursors = new Int32Array(types.length);

  return {
    meshes,
    update(world: World, alpha: number): void {
      const enemies = world.enemies;
      const player = world.player;
      const playerX = player.prevX + (player.x - player.prevX) * alpha;
      const playerZ = player.prevZ + (player.z - player.prevZ) * alpha;
      const playerRadius = world.stats.playerRadius;
      // O render desenha "atrás" do tick atual: tempos da sim voltam essa fração.
      const back = (1 - alpha) * SIM_DT;

      cursors.fill(0);

      for (let i = 0; i < enemies.count; i++) {
        const typeIndex = enemies.typeIndex[i]!;
        const type = types[typeIndex]!;
        const style = styles[typeIndex]!;
        const matrices = matricesPerType[typeIndex]!;
        const slot = cursors[typeIndex]!;
        const offset = slot * 16;
        cursors[typeIndex]!++;

        const rank = enemies.rank[i]!;
        const state = enemies.state[i]!;
        const t = Math.max(0, enemies.stateTime[i]! - back);

        // Elite/mini-chefe: o corpo acompanha o raio efetivo da sim.
        let scale = 1;
        if (rank === EnemyRank.Elite) scale = eliteScale;
        else if (rank === EnemyRank.MiniBoss && world.miniBossConfig !== null) {
          scale = world.miniBossConfig.scale;
        }
        /** Raio visual: a régua de todo deslocamento do corpo. */
        const reach = type.radius * scale;

        const x = enemies.prevX[i]! + (enemies.posX[i]! - enemies.prevX[i]!) * alpha;
        const z = enemies.prevZ[i]! + (enemies.posZ[i]! - enemies.prevZ[i]!) * alpha;

        // Vetor unitário até o jogador (bote e recuo de dano usam os dois sentidos).
        const dx = playerX - x;
        const dz = playerZ - z;
        const distSq = dx * dx + dz * dz;
        let toPlayerX = 0;
        let toPlayerZ = 1;
        let dist = 0;
        if (distSq > MIN_FACING_DIST_SQ) {
          dist = Math.sqrt(distSq);
          toPlayerX = dx / dist;
          toPlayerZ = dz / dist;
        }

        // Facing: quem persegue encara o player; voo e investida, a direção do pool.
        const kind = kinds[typeIndex]!;
        let sin = toPlayerX;
        let cos = toPlayerZ;
        if (kind !== KIND_CHASE) {
          sin = enemies.dirX[i]!;
          cos = enemies.dirZ[i]!;
        }

        // Pose do corpo (matriz) e das peças (rig), montadas por estado.
        let stretchX = 1;
        let stretchY = 1;
        let stretchZ = 1;
        let pitch = 0; // + = tomba para a frente
        let roll = 0;
        let twirl = 0; // giro extra em torno de Y
        let forward = 0; // deslocamento ao longo do facing
        let away = 0; // deslocamento para LONGE do jogador
        let lift = 0;
        let pivotHeight = 0; // > 0: gira em torno do centro, não dos pés
        let gait = t * style.gaitRate;
        let moving = 0;
        let attack = 0;
        let hit = 0;

        // Tranco de dano: mola amortecida a partir do tick do golpe.
        const hitTick = enemies.hitTick[i]!;
        const sinceHit =
          hitTick >= 0 ? Math.max(0, (world.tickCount - hitTick) * SIM_DT - back) : Infinity;

        if (state === EnemyState.Spawning) {
          // NASCE com estalo: passa do tamanho, estica e gira até assentar.
          const k = Math.min(1, t / type.spawnStateDuration);
          const u = k - 1;
          scale *= Math.max(MIN_SCALE, 1 + 2.7 * u * u * u + 1.7 * u * u);
          const pop = Math.sin(Math.PI * k) * (1 - k);
          stretchY = 1 + 0.45 * pop;
          stretchX = stretchZ = 1 - 0.2 * pop;
          twirl = u * u * 3.2;
          if (style.death === 'fall') {
            // Voador chega mergulhando de cima, já batendo asa.
            lift = reach * 1.6 * u * u;
            moving = 1;
          }
        } else if (state === EnemyState.Dying) {
          const k = Math.min(1, t / type.dyingStateDuration);
          // As peças se debatem no ar: pernas pedalando, olhos esbugalhados.
          gait = t * style.gaitRate * 2;
          moving = 1;
          hit = 1 - k;
          if (style.death === 'flip') {
            // Leva o golpe, sobe de cambalhota para trás e some no ar.
            lift = reach * 1.5 * 4 * k * (1 - k);
            pivotHeight = reach * style.center;
            pitch = -k * 5.6;
            away = reach * 1.3 * k;
            stretchX = stretchZ = 1 + 0.25 * (1 - k);
            if (k > 0.55) scale *= Math.max(MIN_SCALE, 1 - (k - 0.55) / 0.45);
          } else if (style.death === 'tip') {
            // Pesado: tomba de lado feito armário (lado sorteado pela posição).
            const ease = k * k * (3 - 2 * k);
            roll = ease * 1.5 * ((Math.floor(Math.abs(x) * 3.7) & 1) === 0 ? 1 : -1);
            away = reach * 0.4 * ease;
            stretchY = 1 - 0.2 * ease;
            if (k > 0.7) scale *= Math.max(MIN_SCALE, 1 - (k - 0.7) / 0.3);
          } else {
            // Voador abatido: cai em parafuso de bico para baixo.
            pivotHeight = reach * style.center;
            lift = -pivotHeight * k * k;
            roll = k * 7.5;
            pitch = k * 1.1;
            if (k > 0.7) scale *= Math.max(MIN_SCALE, 1 - (k - 0.7) / 0.3);
          }
        } else {
          if (kind === KIND_CHASE) {
            // PASSADA: pulo a cada pisada, gingado de um pé para o outro.
            moving = 1;
            const step = Math.abs(Math.sin(gait));
            lift = reach * style.hop * step;
            stretchY = 1 + style.squash * (step - 0.5);
            stretchX = stretchZ = 1 - style.squash * 0.5 * (step - 0.5);
            roll = style.sway * Math.sin(gait);
            pitch = style.lean + 0.03 * Math.sin(gait * 2);

            // BOTE: perto do jogador, arma para trás, dá o golpe e volta.
            const gap = dist - (playerRadius + reach);
            if (gap < ATTACK_REACH && style.lunge > 0) {
              const closeness = 1 - Math.max(0, gap) / ATTACK_REACH;
              const near = closeness * closeness * (3 - 2 * closeness);
              const cycle = (t * style.attackRate) % 1;
              let thrust: number; // -0.3 (armado) … 1 (golpe)
              let raise: number; // 1 (peças erguidas) … -0.7 (descida)
              if (cycle < 0.5) {
                const a = cycle / 0.5;
                thrust = -0.3 * a * a;
                raise = a * (2 - a);
              } else if (cycle < 0.62) {
                const b = (cycle - 0.5) / 0.12;
                thrust = -0.3 + 1.3 * b;
                raise = 1 - 1.7 * b;
              } else {
                const d = 1 - (cycle - 0.62) / 0.38;
                thrust = d * d;
                raise = -0.7 * d * d;
              }
              forward += reach * style.lunge * thrust * near;
              pitch += 0.45 * thrust * near;
              const bite = Math.max(0, thrust) * near;
              stretchZ *= 1 + 0.22 * bite;
              stretchY *= 1 - 0.12 * bite;
              attack = raise * near;
            }
          } else if (kind === KIND_FLYBY) {
            // VOO: bate asa, flutua e adorna; perto do jogador, mergulha.
            moving = 1;
            lift = reach * 0.22 * Math.sin(t * 2.3);
            roll = style.sway * Math.sin(t * 1.7);
            const gap = dist - (playerRadius + reach);
            const closeness = gap < 2.5 ? 1 - Math.max(0, gap) / 2.5 : 0;
            pitch = style.lean + 0.32 * closeness;
            lift -= reach * 0.5 * closeness;
            attack = closeness;
          } else {
            // INVESTIDA: o ciclo mira→arrancada sai do mesmo `stateTime` da sim.
            const windup = windups[typeIndex]!;
            const chargeTime = chargeTimes[typeIndex]!;
            const cycleTime = windup + chargeTime;
            const laps = Math.floor(t / cycleTime);
            const phase = t - laps * cycleTime;
            // Rodas: giram só na arrancada, mais o "queimar pneu" da mira.
            const lapGait = chargeTime * style.gaitRate + style.burnout;
            if (phase < windup) {
              // MIRA (telegraph): recua, empina, treme cada vez mais.
              const w = phase / windup;
              gait = laps * lapGait + style.burnout * w * w;
              attack = w;
              forward = -reach * 0.4 * w * w + reach * 0.05 * w * Math.sin(t * 55);
              roll = 0.07 * w * Math.sin(t * 47);
              pitch = -0.3 * w * style.rear;
              stretchY = 1 - 0.14 * w;
              stretchX = stretchZ = 1 + 0.07 * w;
              // Quem quica (a bola) quica no lugar, cada vez mais baixo e rápido.
              const bounce = Math.abs(Math.sin(phase * (9 + 6 * w)));
              lift = reach * style.hop * bounce * (1 - 0.4 * w);
              stretchY *= 1 + style.squash * (bounce - 0.5);
            } else {
              // ARRANCADA: estica para a frente no disparo e segue inclinado.
              const c = phase - windup;
              gait = laps * lapGait + style.burnout + c * style.gaitRate;
              moving = 1;
              const burst = Math.exp(-c * 7);
              pitch = style.lean + 0.3 * burst * style.rear;
              stretchZ = 1.06 + 0.3 * burst;
              stretchY = 1 - 0.15 * burst;
              forward = reach * 0.3 * burst;
              const bounce = Math.abs(Math.sin(c * 18));
              lift = reach * style.hop * 0.35 * bounce;
              stretchY *= 1 + style.squash * 0.6 * (bounce - 0.5);
            }
          }

          // TRANCO DE DANO: recua do jogador, verga para trás e balança.
          if (sinceHit < HIT_REACT_SECONDS) {
            const kick = Math.exp(-sinceHit * 8);
            const spring = kick * Math.cos(sinceHit * 26);
            const amount = style.flinch;
            away += reach * 0.4 * kick * amount;
            pitch -= 0.5 * spring * amount;
            stretchX *= 1 + 0.2 * spring * amount;
            stretchZ *= 1 + 0.2 * spring * amount;
            stretchY *= 1 - 0.2 * spring * amount;
            hit = spring;
          }
        }

        // Cor: flash de hit apagando em rampa sobre a tinta do rank.
        const colors = colorsPerType[typeIndex]!;
        const colorOffset = slot * 3;
        let baseR = 1;
        let baseG = 1;
        let baseB = 1;
        if (rank === EnemyRank.MiniBoss) {
          // Mini-chefe: tinta roxa (não confunde com o dourado do elite).
          baseR = MINI_BOSS_TINT_R;
          baseG = MINI_BOSS_TINT_G;
          baseB = MINI_BOSS_TINT_B;
        } else if (rank === EnemyRank.Elite) {
          // Elite: tinta dourada fixa (lê-se de longe no meio da horda).
          baseR = ELITE_TINT_R;
          baseG = ELITE_TINT_G;
          baseB = ELITE_TINT_B;
        }
        if (sinceHit < HIT_FLASH_SECONDS) {
          const flash = 1 - sinceHit / HIT_FLASH_SECONDS;
          const crit = enemies.hitCrit[i]! === 1;
          baseR += ((crit ? 3.2 : 2.6) - baseR) * flash;
          baseG += ((crit ? 2.1 : 2.6) - baseG) * flash;
          baseB += ((crit ? 0.9 : 2.6) - baseB) * flash;
        }
        colors[colorOffset] = baseR;
        colors[colorOffset + 1] = baseG;
        colors[colorOffset + 2] = baseB;

        // Estado das peças para o shader.
        const anim = animPerType[typeIndex]!.array as Float32Array;
        const animOffset = slot * 4;
        anim[animOffset] = gait;
        anim[animOffset + 1] = moving;
        anim[animOffset + 2] = attack;
        anim[animOffset + 3] = hit;
        (clockPerType[typeIndex]!.array as Float32Array)[slot] = t;

        // M = T · Ry(facing + giro) · Rx(pitch) · Rz(roll) · S, escrita direto
        // no buffer (column-major do three).
        let yawSin = sin;
        let yawCos = cos;
        if (twirl !== 0) {
          const twirlSin = Math.sin(twirl);
          const twirlCos = Math.cos(twirl);
          yawSin = sin * twirlCos + cos * twirlSin;
          yawCos = cos * twirlCos - sin * twirlSin;
        }
        const pitchSin = Math.sin(pitch);
        const pitchCos = Math.cos(pitch);
        const rollSin = Math.sin(roll);
        const rollCos = Math.cos(roll);
        const upX = -yawCos * rollSin + yawSin * pitchSin * rollCos;
        const upY = pitchCos * rollCos;
        const upZ = yawSin * rollSin + yawCos * pitchSin * rollCos;
        const scaleX = scale * stretchX;
        const scaleY = scale * stretchY;
        const scaleZ = scale * stretchZ;

        matrices[offset] = (yawCos * rollCos + yawSin * pitchSin * rollSin) * scaleX;
        matrices[offset + 1] = pitchCos * rollSin * scaleX;
        matrices[offset + 2] = (-yawSin * rollCos + yawCos * pitchSin * rollSin) * scaleX;
        matrices[offset + 4] = upX * scaleY;
        matrices[offset + 5] = upY * scaleY;
        matrices[offset + 6] = upZ * scaleY;
        matrices[offset + 8] = yawSin * pitchCos * scaleZ;
        matrices[offset + 9] = -pitchSin * scaleZ;
        matrices[offset + 10] = yawCos * pitchCos * scaleZ;
        // Pivô no centro do corpo (cambalhota/parafuso): compensa a rotação.
        matrices[offset + 12] = x + sin * forward - toPlayerX * away - upX * pivotHeight;
        matrices[offset + 13] = ground(x, z) + lift + pivotHeight - upY * pivotHeight;
        matrices[offset + 14] = z + cos * forward - toPlayerZ * away - upZ * pivotHeight;
      }

      for (let t = 0; t < meshes.length; t++) {
        const mesh = meshes[t]!;
        const count = cursors[t]!;
        mesh.count = count;
        if (count > 0) {
          mesh.instanceMatrix.needsUpdate = true;
          mesh.instanceColor!.needsUpdate = true;
          // Só o trecho vivo sobe para a GPU (o resto do buffer está parado).
          const anim = animPerType[t]!;
          anim.clearUpdateRanges();
          anim.addUpdateRange(0, count * 4);
          anim.needsUpdate = true;
          const clock = clockPerType[t]!;
          clock.clearUpdateRanges();
          clock.addUpdateRange(0, count);
          clock.needsUpdate = true;
        }
      }
    },
  };
}
