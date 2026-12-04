import * as THREE from 'three';
import type { World } from '../sim/world';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';

/**
 * Vista dos itens no chão (2026-12-03): o BAÚ de elite/mini-chefe ou o
 * bilhete dourado da raspadinha, girando e flutuando sobre um disco de luz — precisa ser lido de longe no meio da horda,
 * porque é o prêmio do elite. Grupos pré-criados e reciclados por estado
 * (`world.pickups`); zero alocação por frame.
 *
 * CAIXOTE do "Caiu do Caminhão" (2026-12-04): caixote de feira aberto sobre um
 * disco verde; não gira (está no chão, caiu do caminhão) e pisca quando o
 * prazo está acabando. O que tem dentro quem diz é o rótulo de
 * `render/deliveryView.ts`.
 */
export interface PickupView {
  readonly group: THREE.Group;
  update(world: World): void;
}

/** Folga sobre o nº de elites da run (um por horário; raro acumular) + os caixotes de uma entrega. */
const PICKUP_CAPACITY = 12;
/** O caixote pisca nos últimos segundos antes de "o povo levar". */
const CRATE_BLINK_SEC = 5;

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

  // Caixote de feira: fundo e quatro ripas, aberto em cima.
  const crateMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0xc9944a, emissive: 0x3a2408 }),
  );
  const crateGlowMaterial = new THREE.MeshBasicMaterial({
    color: 0x8aff7a,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });
  const crateFloorGeometry = new THREE.BoxGeometry(1.2, 0.1, 1.2);
  const crateSideGeometry = new THREE.BoxGeometry(1.2, 0.6, 0.1);
  const crateGlowGeometry = new THREE.CircleGeometry(1.5, 20);
  crateGlowGeometry.rotateX(-Math.PI / 2);

  const slots: Array<{
    root: THREE.Group;
    ticket: THREE.Group;
    chest: THREE.Group;
    crate: THREE.Group;
    glow: THREE.Mesh;
    crateGlow: THREE.Mesh;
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
    const crate = new THREE.Group();
    const crateFloor = new THREE.Mesh(crateFloorGeometry, crateMaterial);
    crateFloor.position.y = 0.05;
    crate.add(crateFloor);
    for (let side = 0; side < 4; side++) {
      const plank = new THREE.Mesh(crateSideGeometry, crateMaterial);
      const angle = (side * Math.PI) / 2;
      plank.position.set(Math.sin(angle) * 0.55, 0.38, Math.cos(angle) * 0.55);
      plank.rotation.y = angle;
      crate.add(plank);
    }
    const crateGlow = new THREE.Mesh(crateGlowGeometry, crateGlowMaterial);
    crateGlow.position.y = 0.06;
    root.add(ticket, chest, crate, glow, crateGlow);
    root.visible = false;
    group.add(root);
    slots.push({ root, ticket, chest, crate, glow, crateGlow });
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
        const isCrate = pickup.kind === 'caixote';
        slot.crate.visible = isCrate;
        slot.crateGlow.visible = isCrate;
        slot.glow.visible = !isCrate;
        if (isCrate) {
          slot.ticket.visible = false;
          slot.chest.visible = false;
          const left = pickup.expiresAt - world.time;
          // Prazo acabando: o caixote some e volta (forma, não só cor).
          slot.crate.visible = left > CRATE_BLINK_SEC || Math.sin(world.time * 20) > -0.3;
          slot.crate.rotation.y = i * 0.7;
          const beat = 1 + Math.sin(world.time * 5 + i) * 0.12;
          slot.crateGlow.scale.set(beat, 1, beat);
          continue;
        }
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
