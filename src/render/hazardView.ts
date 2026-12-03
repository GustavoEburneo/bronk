import * as THREE from 'three';
import type { World } from '../sim/world';
import type { HazardDef } from '../data/maps';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';

/**
 * Vista do veículo da cidade (2026-12-03): a FAIXA de aviso no chão (setas
 * piscando ao longo de toda a travessia, assentadas no relevo) e o veículo
 * tosco que passa por ela. Tudo pré-criado; por frame só posição/visibilidade.
 */
export interface HazardView {
  readonly group: THREE.Group;
  update(world: World, alpha: number): void;
}

/** Marcas da faixa: espaçadas ao longo da travessia inteira. */
const MARK_COUNT = 56;
const VEHICLE_WIDTH = 2.6;
const VEHICLE_HEIGHT = 2.7;

const PALETTE: Record<HazardDef['vehicle'], { body: number; stripe: number }> = {
  onibus: { body: 0xd8a51e, stripe: 0x2a4f9c },
  frutas: { body: 0x3f8f4a, stripe: 0xe8862a },
  mudanca: { body: 0xb9b2a4, stripe: 0xc0392b },
};

export function createHazardView(ground: GroundHeightFn): HazardView {
  const group = new THREE.Group();

  // --- Faixa: setas chapadas no chão, vermelhas, sem escrever profundidade.
  const markMaterial = new THREE.MeshBasicMaterial({
    color: 0xff3b2f,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const markGeometry = new THREE.PlaneGeometry(1, 1);
  markGeometry.rotateX(-Math.PI / 2);
  const marks: THREE.Mesh[] = [];
  for (let i = 0; i < MARK_COUNT; i++) {
    const mark = new THREE.Mesh(markGeometry, markMaterial);
    mark.visible = false;
    group.add(mark);
    marks.push(mark);
  }

  // --- Veículo: caixa comprida com faixa, para-brisa, olhos e rodas. Modelado
  // com a frente em +X e o comprimento unitário (escala X = `config.length`).
  const vehicle = new THREE.Group();
  vehicle.visible = false;
  const bodyMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const stripeMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const glassMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x8fc6d8 }));
  const darkMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x1c1d22 }));
  const eyeMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xf4f0e6 }));

  const body = new THREE.Mesh(new THREE.BoxGeometry(1, VEHICLE_HEIGHT, VEHICLE_WIDTH), bodyMaterial);
  body.position.set(-0.5, VEHICLE_HEIGHT / 2 + 0.5, 0);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(1.004, 0.45, VEHICLE_WIDTH + 0.04),
    stripeMaterial,
  );
  stripe.position.set(-0.5, 1.3, 0);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.9, VEHICLE_WIDTH * 0.84), glassMaterial);
  glass.position.set(0.002, 2.35, 0);
  vehicle.add(body, stripe, glass);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), eyeMaterial);
    eye.scale.set(0.14, 1, 1); // o grupo é esticado em X: achata para compensar
    eye.position.set(0.01, 1.05, side * 0.75);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), darkMaterial);
    pupil.scale.set(0.14, 1, 1);
    pupil.position.set(0.03, 1.05, side * 0.78);
    vehicle.add(eye, pupil);
    for (const along of [-0.2, -0.8]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.3, 8), darkMaterial);
      wheel.rotation.x = Math.PI / 2;
      wheel.scale.x = 0.16; // idem: roda redonda depois da escala do grupo
      wheel.position.set(along, 0.55, side * (VEHICLE_WIDTH / 2));
      vehicle.add(wheel);
    }
  }
  group.add(vehicle);

  let paintedFor: HazardDef | null = null;

  return {
    group,
    update(world: World, alpha: number): void {
      const config = world.hazardConfig;
      const hazard = world.hazard;
      if (config === null || hazard.state === 'idle') {
        if (vehicle.visible) vehicle.visible = false;
        if (marks[0]!.visible) for (const mark of marks) mark.visible = false;
        return;
      }
      if (paintedFor !== config) {
        paintedFor = config;
        bodyMaterial.color.setHex(PALETTE[config.vehicle].body);
        stripeMaterial.color.setHex(PALETTE[config.vehicle].stripe);
        vehicle.scale.set(config.length, 1, 1);
      }

      const alongX = hazard.axis === 0;
      const half = world.arenaHalfSize;

      // Faixa: marcas ao longo da travessia, "correndo" no sentido do veículo.
      const spacing = (half * 2) / MARK_COUNT;
      const scroll = ((world.time * 14 * hazard.dir) % spacing + spacing) % spacing;
      const blink = Math.sin(world.time * 18) > 0 ? 0.75 : 0.4;
      markMaterial.opacity = hazard.state === 'warning' ? blink : 0.35;
      for (let i = 0; i < MARK_COUNT; i++) {
        const mark = marks[i]!;
        const along = -half + i * spacing + scroll;
        const x = alongX ? along : hazard.lane;
        const z = alongX ? hazard.lane : along;
        mark.visible = true;
        mark.position.set(x, ground(x, z) + 0.07, z);
        mark.scale.set(
          alongX ? spacing * 0.55 : config.laneHalfWidth * 2,
          1,
          alongX ? config.laneHalfWidth * 2 : spacing * 0.55,
        );
      }

      // Veículo: só na passagem; frente interpolada entre os dois ticks.
      vehicle.visible = hazard.state === 'passing';
      if (!vehicle.visible) return;
      const front = hazard.prevPos + (hazard.pos - hazard.prevPos) * alpha;
      const x = alongX ? front : hazard.lane;
      const z = alongX ? hazard.lane : front;
      // Altura pelo meio do veículo (no relevo do Rio ele "sobe o morro").
      const midAlong = front - hazard.dir * config.length * 0.5;
      const groundY = alongX ? ground(midAlong, hazard.lane) : ground(hazard.lane, midAlong);
      vehicle.position.set(x, groundY, z);
      // Frente do modelo é +X: gira para o eixo/sentido da travessia.
      vehicle.rotation.y = alongX ? (hazard.dir > 0 ? 0 : Math.PI) : hazard.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    },
  };
}
