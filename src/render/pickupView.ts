import * as THREE from 'three';
import type { World } from '../sim/world';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';

/**
 * Vista dos itens no chão (2026-12-03): o BAÚ de elite/mini-chefe ou o
 * bilhete dourado da raspadinha, girando e flutuando sobre um disco de luz — precisa ser lido de longe no meio da horda,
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

  // Baú (elite/mini-chefe): caixa de madeira com tampa e cinta dourada.
  const woodMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0x8a4f22, emissive: 0x2a1404 }),
  );
  const chestBodyGeometry = new THREE.BoxGeometry(0.95, 0.5, 0.65);
  const chestLidGeometry = new THREE.BoxGeometry(1.0, 0.24, 0.7);
  const chestBandGeometry = new THREE.BoxGeometry(0.2, 0.8, 0.72);

  const slots: Array<{
    root: THREE.Group;
    ticket: THREE.Group;
    chest: THREE.Group;
    glow: THREE.Mesh;
  }> = [];
  for (let i = 0; i < PICKUP_CAPACITY; i++) {
    const root = new THREE.Group();
    const ticket = new THREE.Group();
    const stripe = new THREE.Mesh(stripeGeometry, stripeMaterial);
    stripe.position.y = 0.12;
    ticket.add(new THREE.Mesh(ticketGeometry, ticketMaterial), stripe);
    const glow = new THREE.Mesh(glowGeometry, glowMaterial);
    glow.position.y = 0.05;
    const chest = new THREE.Group();
    const lid = new THREE.Mesh(chestLidGeometry, woodMaterial);
    lid.position.y = 0.37;
    const band = new THREE.Mesh(chestBandGeometry, ticketMaterial);
    band.position.y = 0.1;
    chest.add(new THREE.Mesh(chestBodyGeometry, woodMaterial), lid, band);
    root.add(ticket, chest, glow);
    root.visible = false;
    group.add(root);
    slots.push({ root, ticket, chest, glow });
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
        const isChest = pickup.kind === 'bau';
        slot.ticket.visible = !isChest;
        slot.chest.visible = isChest;
        const item = isChest ? slot.chest : slot.ticket;
        item.position.y = (isChest ? 0.7 : 1.0) + Math.sin(world.time * 4 + i) * 0.18;
        item.rotation.y = world.time * (isChest ? 1.5 : 3) + i;
        const pulse = 1 + Math.sin(world.time * 6 + i) * 0.15;
        slot.glow.scale.set(pulse, 1, pulse);
      }
    },
  };
}
