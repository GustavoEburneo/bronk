import * as THREE from 'three';
import { mod } from '../core/math';
import type { GroundHeightFn } from './terrain';

/**
 * Faixa do veículo que cruza a arena (`hazardView.ts`): as marcas de aviso
 * pintadas no chão ao longo da travessia e a orientação do modelo.
 */

/** Velocidade com que as marcas "correm" no sentido do veículo (u/s). */
const MARK_SCROLL_SPEED = 14;
/** Frequência do pisca-pisca do aviso (rad/s). */
const MARK_BLINK_RATE = 18;
const MARK_OPACITY_BLINK_ON = 0.75;
const MARK_OPACITY_BLINK_OFF = 0.4;
/** Opacidade com o veículo já passando (o aviso acabou). */
const MARK_OPACITY_PASSING = 0.35;
/** Quanto do espaçamento cada marca ocupa ao longo da faixa. */
const MARK_FILL = 0.55;
/** Altura das marcas sobre o chão (evita briga de profundidade). */
const MARK_LIFT = 0.07;

export interface LaneMarks {
  readonly meshes: readonly THREE.Mesh[];
  readonly material: THREE.MeshBasicMaterial;
}

/** Cria `count` marcas chapadas (invisíveis) e as adiciona a `group`. */
export function createLaneMarks(group: THREE.Group, count: number, color: number): LaneMarks {
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const meshes: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const mark = new THREE.Mesh(geometry, material);
    mark.visible = false;
    group.add(mark);
    meshes.push(mark);
  }
  return { meshes, material };
}

/** Esconde a faixa inteira (no-op barato se já estiver escondida). */
export function hideLaneMarks(marks: LaneMarks): void {
  if (!marks.meshes[0]!.visible) return;
  for (const mark of marks.meshes) mark.visible = false;
}

/**
 * Assenta as marcas no relevo ao longo do trecho `[start, start + length)` do
 * eixo de travessia, correndo no sentido `dir`. `alongX` diz se a travessia é
 * no eixo X (a faixa fica em `z = lane`) ou no Z (`x = lane`). Durante o aviso
 * a faixa pisca; com o veículo passando fica fraca e fixa.
 */
export function updateLaneMarks(
  marks: LaneMarks,
  ground: GroundHeightFn,
  time: number,
  dir: number,
  warning: boolean,
  alongX: boolean,
  lane: number,
  start: number,
  length: number,
  laneHalfWidth: number,
): void {
  const count = marks.meshes.length;
  const spacing = length / count;
  const scroll = mod(time * MARK_SCROLL_SPEED * dir, spacing);
  const blink = Math.sin(time * MARK_BLINK_RATE) > 0 ? MARK_OPACITY_BLINK_ON : MARK_OPACITY_BLINK_OFF;
  marks.material.opacity = warning ? blink : MARK_OPACITY_PASSING;
  for (let i = 0; i < count; i++) {
    const mark = marks.meshes[i]!;
    const along = start + i * spacing + scroll;
    const x = alongX ? along : lane;
    const z = alongX ? lane : along;
    mark.visible = true;
    mark.position.set(x, ground(x, z) + MARK_LIFT, z);
    mark.scale.set(
      alongX ? spacing * MARK_FILL : laneHalfWidth * 2,
      1,
      alongX ? laneHalfWidth * 2 : spacing * MARK_FILL,
    );
  }
}

/** Giro em Y de um modelo com a frente em +X para o eixo e o sentido da travessia. */
export function vehicleYaw(alongX: boolean, dir: number): number {
  if (alongX) return dir > 0 ? 0 : Math.PI;
  return dir > 0 ? -Math.PI / 2 : Math.PI / 2;
}
