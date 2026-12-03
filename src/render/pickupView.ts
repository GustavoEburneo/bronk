import * as THREE from 'three';
import type { World } from '../sim/world';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';

/**
 * Vista das raspadinhas no chão (2026-12-03): um bilhete dourado que gira e
 * flutua sobre um disco de luz — precisa ser lido de longe no meio da horda,
 * porque é o prêmio do elite. Grupos pré-criados e reciclados por estado
 * (`world.pickups`); zero alocação por frame.
 */
export interface PickupView {
  readonly group: THREE.Group;
  update(world: World): void;
}

/** Folga sobre o nº de elites da run (um por horário; raro acumular). */
const PICKUP_CAPACITY = 8;

export function createPickupView(ground: GroundHeightFn): PickupView {
  const group = new THREE.Group();

  const ticketMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0xf2c81e, emissive: 0x7a5a00 }),
  );
  const stripeMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0xd03c2c, emissive: 0x400c08 }),
  );
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe27a,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const ticketGeometry = new THREE.BoxGeometry(0.9, 0.55, 0.06);
  const stripeGeometry = new THREE.BoxGeometry(0.92, 0.14, 0.08);
  const glowGeometry = new THREE.CircleGeometry(0.9, 16);
  glowGeometry.rotateX(-Math.PI / 2);

  const slots: Array<{ root: THREE.Group; ticket: THREE.Group; glow: THREE.Mesh }> = [];
  for (let i = 0; i < PICKUP_CAPACITY; i++) {
    const root = new THREE.Group();
    const ticket = new THREE.Group();
    const stripe = new THREE.Mesh(stripeGeometry, stripeMaterial);
    stripe.position.y = 0.12;
    ticket.add(new THREE.Mesh(ticketGeometry, ticketMaterial), stripe);
    const glow = new THREE.Mesh(glowGeometry, glowMaterial);
    glow.position.y = 0.05;
    root.add(ticket, glow);
    root.visible = false;
    group.add(root);
    slots.push({ root, ticket, glow });
  }

  return {
    group,
    update(world: World): void {
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i]!;
        const pickup = world.pickups[i];
        if (pickup === undefined) {
          slot.root.visible = false;
          continue;
        }
        slot.root.visible = true;
        slot.root.position.set(pickup.x, ground(pickup.x, pickup.z), pickup.z);
        slot.ticket.position.y = 1.0 + Math.sin(world.time * 4 + i) * 0.18;
        slot.ticket.rotation.y = world.time * 3 + i;
        const pulse = 1 + Math.sin(world.time * 6 + i) * 0.15;
        slot.glow.scale.set(pulse, 1, pulse);
      }
    },
  };
}
