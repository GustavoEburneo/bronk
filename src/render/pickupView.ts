import * as THREE from 'three';
import type { World } from '../sim/world';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createLoft } from './loft';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';
import { createChestTexture, createTicketTexture } from './worldTextures';
import { INK_HEX } from './palette';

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
const PICKUP_CAPACITY = 12;

export function createPickupView(ground: GroundHeightFn): PickupView {
  const group = new THREE.Group();

  // Repaginados em 2026-12-07 (passe de arte do mundo): tinta de cartaz,
  // textura pintada à mão e emissivo — prêmio tem de saltar do chão no
  // entardecer. Formas distintas entre si: bilhete chato que gira e baú
  // barrigudo de tampa batendo.

  // --- Raspadinha: bilhete amarelo-ovo, a face acesa pelo próprio desenho.
  const ticketTexture = createTicketTexture();
  const ticketFace = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      map: ticketTexture,
      emissive: 0xffffff,
      emissiveMap: ticketTexture,
      emissiveIntensity: 0.5,
    }),
  );
  const ticketEdge = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0xf0a800, emissive: 0x5a3c00 }),
  );
  const ticketMaterials = [ticketEdge, ticketEdge, ticketEdge, ticketEdge, ticketFace, ticketFace];
  const ticketGeometry = new THREE.BoxGeometry(1.2, 0.75, 0.07);
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe27a,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const glowGeometry = new THREE.CircleGeometry(0.9, 16);
  glowGeometry.rotateX(-Math.PI / 2);

  // --- Baú (elite/mini-chefe): caixa vermelho-oferta com tampa de barril
  // (loft deitado), cintas e cadeadão de "ouro" de camelô. A tampa bate.
  const chestTexture = createChestTexture();
  const chestMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      map: chestTexture,
      emissive: 0xffffff,
      emissiveMap: chestTexture,
      emissiveIntensity: 0.28,
      flatShading: true,
    }),
  );
  const goldMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: INK_HEX.amarelo, emissive: 0x7a5a00, flatShading: true }),
  );
  const lootGlowMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6b8 });
  const chestBodyGeometry = new THREE.BoxGeometry(1.1, 0.56, 0.74);
  // Tampa: elipse gorda esticada no X (o loft nasce no Z; gira para deitar).
  const chestLidGeometry = createLoft(
    [
      { z: -0.6, w: 0.66, h: 0.4, y: 0 },
      { z: -0.56, w: 0.8, h: 0.56, y: 0 },
      { z: 0.56, w: 0.8, h: 0.56, y: 0 },
      { z: 0.6, w: 0.66, h: 0.4, y: 0 },
    ],
    8,
    0.75,
  );
  chestLidGeometry.rotateY(Math.PI / 2);
  // Cintas + cadeado numa geometria só (um draw call para todo o "ouro").
  const goldParts: THREE.BufferGeometry[] = [];
  for (const x of [-0.34, 0.34]) {
    const band = new THREE.BoxGeometry(0.13, 0.62, 0.8);
    band.translate(x, 0, 0);
    goldParts.push(band);
  }
  const lock = new THREE.BoxGeometry(0.3, 0.34, 0.14);
  lock.rotateZ(0.14); // pendurado torto
  lock.translate(0, 0.08, 0.42);
  goldParts.push(lock);
  const chestGoldGeometry = mergeGeometries(goldParts);
  const lootGlowGeometry = new THREE.BoxGeometry(0.96, 0.05, 0.6);

  const slots: Array<{
    root: THREE.Group;
    ticket: THREE.Mesh;
    chest: THREE.Group;
    lid: THREE.Group;
    glow: THREE.Mesh;
  }> = [];
  for (let i = 0; i < PICKUP_CAPACITY; i++) {
    const root = new THREE.Group();
    const ticket = new THREE.Mesh(ticketGeometry, ticketMaterials);
    const glow = new THREE.Mesh(glowGeometry, glowMaterial);
    glow.position.y = 0.05;

    const chest = new THREE.Group();
    // A tampa gira em volta da dobradiça (aresta de trás do corpo).
    const lid = new THREE.Group();
    lid.position.set(0, 0.26, -0.37);
    const lidShell = new THREE.Mesh(chestLidGeometry, chestMaterial);
    lidShell.position.set(0, 0.02, 0.37);
    lid.add(lidShell);
    const loot = new THREE.Mesh(lootGlowGeometry, lootGlowMaterial);
    loot.position.y = 0.27;
    chest.add(
      new THREE.Mesh(chestBodyGeometry, chestMaterial),
      new THREE.Mesh(chestGoldGeometry, goldMaterial),
      loot,
      lid,
    );
    chest.scale.setScalar(1.12);

    root.add(ticket, chest, glow);
    root.visible = false;
    group.add(root);
    slots.push({ root, ticket, chest, lid, glow });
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
        if (isChest) {
          // Tampa batendo: abre num tranco e mostra o brilho de dentro.
          const flap = Math.max(0, Math.sin(world.time * 5 + i));
          slot.lid.rotation.x = -(0.06 + flap * flap * 0.3);
        } else {
          // Bilhete empinado para a câmera de cima ler a face.
          item.rotation.x = 0.3;
        }
        const pulse = 1 + Math.sin(world.time * 6 + i) * 0.15;
        slot.glow.scale.set(pulse, 1, pulse);
      }
    },
  };
}
