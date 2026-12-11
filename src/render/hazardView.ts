import { mix } from '../core/math';
import * as THREE from 'three';
import type { World } from '../sim/world';
import type { HazardDef } from '../data/maps';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';
import { createLaneMarks, hideLaneMarks, updateLaneMarks, vehicleYaw } from './vehicleLane';
import { createVehicleSideTexture } from './worldTextures';
import { EYE_WHITE_HEX, INK_HEX } from './palette';
import { createTiredEyeTexture, droopEyeGeometry } from './eyeTexture';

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
  // Tintas de cartaz (as mesmas da lateral pintada em worldTextures.ts).
  onibus: { body: INK_HEX.amarelo, stripe: INK_HEX.azul },
  frutas: { body: INK_HEX.verde, stripe: INK_HEX.laranja },
  mudanca: { body: 0xe9e2cf, stripe: INK_HEX.vermelho },
};

export function createHazardView(ground: GroundHeightFn): HazardView {
  const group = new THREE.Group();

  // --- Faixa: setas chapadas no chão, vermelhas, sem escrever profundidade.
  const marks = createLaneMarks(group, MARK_COUNT, 0xff3b2f);

  // --- Veículo: caixa comprida com olhos e rodas. Modelado com a frente em
  // +X e o comprimento unitário (escala X = `config.length`).
  // Repaginado em 2026-12-07: as LATERAIS ganham pintura de cartazista por
  // tipo (ônibus lotado, caminhão de melancia, baú de mudança), criada quando
  // o mapa diz qual é o veículo; teto com bagageiro na cor da faixa (é o que a
  // câmera de cima vê). Peças de mesma tinta fundidas: menos draw calls.
  const vehicle = new THREE.Group();
  vehicle.visible = false;
  const bodyMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  const stripeMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xffffff }));
  // Nasce com um pixel branco no lugar da pintura: trocar SÓ a textura depois
  // não recompila o shader no meio da partida.
  const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  blank.needsUpdate = true;
  const sideMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({
      map: blank,
      emissive: 0xffffff,
      emissiveMap: blank,
      emissiveIntensity: 0.22,
    }),
  );
  const glassMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0x9fd4e6, emissive: 0x1a3038 }),
  );
  const darkMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x1c1d22 }));
  const eyeMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: EYE_WHITE_HEX, map: createTiredEyeTexture(), emissive: 0x3a362e }),
  );

  const body = new THREE.Mesh(new THREE.BoxGeometry(1, VEHICLE_HEIGHT, VEHICLE_WIDTH), [
    bodyMaterial,
    bodyMaterial,
    bodyMaterial,
    bodyMaterial,
    sideMaterial,
    sideMaterial,
  ]);
  body.position.set(-0.5, VEHICLE_HEIGHT / 2 + 0.5, 0);
  // Bagageiro/claraboia torta no teto.
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, VEHICLE_WIDTH * 0.62), stripeMaterial);
  roof.position.set(-0.55, VEHICLE_HEIGHT + 0.6, 0.1);
  roof.rotation.y = 0.012;
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.4, VEHICLE_WIDTH + 0.1), stripeMaterial);
  bumper.position.set(0.004, 0.75, 0);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.9, VEHICLE_WIDTH * 0.84), glassMaterial);
  glass.position.set(0.002, 2.35, 0);
  const eyeParts: THREE.BufferGeometry[] = [];
  const darkParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    // Olhos esbugalhados e desiguais (regra da casa): o grupo é esticado em X,
    // então tudo aqui é achatado para compensar.
    // A pálpebra da textura mora na frente +Z da esfera: cai primeiro (um
    // olho mais que o outro) e só depois a esfera vira para a frente +X.
    const eye = droopEyeGeometry(new THREE.SphereGeometry(side < 0 ? 0.42 : 0.34, 8, 6), side < 0 ? 0.45 : 0.15, side * 0.2);
    eye.rotateY(Math.PI / 2);
    eye.scale(0.14, 1, 1);
    eye.translate(0.01, 1.5, side * 0.72);
    eyeParts.push(eye);
    // Pupila miúda e vesga: as duas puxam para o mesmo lado errado.
    const pupil = new THREE.SphereGeometry(0.1, 6, 5);
    pupil.scale(0.14, 1, 1);
    pupil.translate(0.055, side < 0 ? 1.4 : 1.52, side * 0.72 + 0.1);
    darkParts.push(pupil);
    // Sobrancelha de bravo.
    const brow = new THREE.BoxGeometry(0.012, 0.12, 0.8);
    brow.rotateX(side * 0.42);
    brow.translate(0.02, 1.98, side * 0.72);
    darkParts.push(brow);
    for (const along of [-0.2, -0.8]) {
      const wheel = new THREE.CylinderGeometry(0.58, 0.58, 0.34, 8);
      wheel.rotateX(Math.PI / 2);
      wheel.scale(0.16, 1, 1);
      wheel.translate(along, 0.58, side * (VEHICLE_WIDTH / 2));
      darkParts.push(wheel);
    }
  }
  vehicle.add(
    body,
    roof,
    bumper,
    glass,
    new THREE.Mesh(mergeGeometries(eyeParts), eyeMaterial),
    new THREE.Mesh(mergeGeometries(darkParts), darkMaterial),
  );
  group.add(vehicle);

  let paintedFor: HazardDef | null = null;

  return {
    group,
    update(world: World, alpha: number): void {
      const config = world.hazardConfig;
      const hazard = world.hazard;
      if (config === null || hazard.state === 'idle') {
        if (vehicle.visible) vehicle.visible = false;
        hideLaneMarks(marks);
        return;
      }
      if (paintedFor !== config) {
        paintedFor = config;
        bodyMaterial.color.setHex(PALETTE[config.vehicle].body);
        stripeMaterial.color.setHex(PALETTE[config.vehicle].stripe);
        // Um veículo por mapa: a pintura da lateral nasce aqui, uma vez.
        sideMaterial.map?.dispose();
        const side = createVehicleSideTexture(config.vehicle);
        sideMaterial.map = side;
        sideMaterial.emissiveMap = side;
        vehicle.scale.set(config.length, 1, 1);
      }

      const alongX = hazard.axis === 0;
      const half = world.arenaHalfSize;

      // Faixa: marcas ao longo da travessia, "correndo" no sentido do veículo.
      updateLaneMarks(
        marks,
        ground,
        world.time,
        hazard.dir,
        hazard.state === 'warning',
        alongX,
        hazard.lane,
        -half,
        half * 2,
        config.laneHalfWidth,
      );

      // Veículo: só na passagem; frente interpolada entre os dois ticks.
      vehicle.visible = hazard.state === 'passing';
      if (!vehicle.visible) return;
      const front = mix(hazard.prevPos, hazard.pos, alpha);
      const x = alongX ? front : hazard.lane;
      const z = alongX ? hazard.lane : front;
      // Altura pelo meio do veículo (no relevo do Rio ele "sobe o morro").
      const midAlong = front - hazard.dir * config.length * 0.5;
      const groundY = alongX ? ground(midAlong, hazard.lane) : ground(hazard.lane, midAlong);
      // Sacoleja: suspensão vencida.
      vehicle.position.set(x, groundY + Math.abs(Math.sin(world.time * 26)) * 0.07, z);
      // Frente do modelo é +X: gira para o eixo/sentido da travessia.
      vehicle.rotation.y = vehicleYaw(alongX, hazard.dir);
    },
  };
}
