import * as THREE from 'three';
import type { World } from '../sim/world';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createLoft } from './loft';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';
import { createDropCrateTexture, createTruckBackTexture, createTruckSideTexture } from './worldTextures';
import { paintArt, setRichText } from '../ui/itemArt';

/**
 * Vista do "CAIU DO CAMINHÃO" (2026-12-04):
 * - a FAIXA de aviso (verde — a do veículo que fere é vermelha) no trecho por
 *   onde o caminhão vai passar;
 * - o caminhãozinho de carroceria aberta, carregado de caixotes;
 * - por caixote no chão, um RÓTULO DOM dizendo o que tem dentro (ícone, nome
 *   e se é arma nova ou nível) e, com ele fora da tela, uma SETA de borda —
 *   sem isso a escolha no espaço seria às cegas, pior ainda no celular.
 *
 * Tudo pré-criado; por frame só posição/visibilidade e texto por mudança.
 */
export interface DeliveryView {
  readonly group: THREE.Group;
  update(world: World, camera: THREE.PerspectiveCamera, alpha: number): void;
  dispose(): void;
}

const STYLE_ID = 'delivery-view-style';
const MARK_COUNT = 24;
/** Rótulos/setas pré-criados (caixotes de uma entrega, com folga). */
const LABEL_CAPACITY = 6;
/** Distância da seta ao centro da tela, em NDC (1 = borda). */
const ARROW_EDGE = 0.8;
const TRUCK_WIDTH = 2.4;
/** Espalhamento da carga ao longo da carroceria, em unidades reais (u). */
const CARGO_SPREAD = 6.2;

export function createDeliveryView(ground: GroundHeightFn): DeliveryView {
  if (document.getElementById(STYLE_ID) === null) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = DELIVERY_CSS;
    document.head.append(style);
  }

  const group = new THREE.Group();
  const layer = document.createElement('div');
  layer.className = 'delivery-layer';
  document.body.append(layer);

  // --- Faixa: marcas chapadas no chão, verdes.
  const markMaterial = new THREE.MeshBasicMaterial({
    color: 0x58e06a,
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

  // --- Caminhão: frente em +X, comprimento unitário (escala X = `length`).
  // Repaginado em 2026-12-07: caminhão BICUDO de feira — cabine azul-bic em
  // casca de loft com capô de nariz, carroceria de tábua verde com letreiro de
  // cartazista nas laterais e frase de para-choque atrás. Peças de mesma tinta
  // fundidas numa geometria (menos draw calls que as caixas de antes).
  const truck = new THREE.Group();
  truck.visible = false;
  const flat = (color: number, emissive = 0x000000): THREE.MeshLambertMaterial =>
    applyVertexSnap(new THREE.MeshLambertMaterial({ color, emissive, flatShading: true }));
  const painted = (texture: THREE.Texture): THREE.MeshLambertMaterial =>
    applyVertexSnap(
      new THREE.MeshLambertMaterial({
        map: texture,
        emissive: 0xffffff,
        emissiveMap: texture,
        emissiveIntensity: 0.25,
      }),
    );
  const cabMaterial = flat(0x2447d6, 0x0a1440);
  const woodMaterial = flat(0x0b6b34);
  const glassMaterial = flat(0x9fd4e6, 0x1a3038);
  const darkMaterial = flat(0x1c1d22);
  const chromeMaterial = flat(0xf7f0dd, 0x3a3830);
  const lightMaterial = new THREE.MeshBasicMaterial({ color: 0xffe27a });
  const sideMaterial = painted(createTruckSideTexture());
  const backMaterial = painted(createTruckBackTexture());
  const cargoMaterial = painted(createDropCrateTexture());

  // Cabine: o loft nasce ao longo do Z; gira para o nariz apontar em +X.
  const cabGeometry = createLoft(
    [
      { z: -0.3, w: TRUCK_WIDTH * 0.92, h: 2.0, y: 1.6 },
      { z: -0.17, w: TRUCK_WIDTH, h: 2.15, y: 1.65 },
      { z: -0.155, w: TRUCK_WIDTH * 0.92, h: 1.1, y: 1.12 }, // degrau do para-brisa
      { z: -0.03, w: TRUCK_WIDTH * 0.84, h: 1.0, y: 1.05 },
      { z: 0, w: TRUCK_WIDTH * 0.66, h: 0.7, y: 1.0 },
    ],
    8,
    0.45,
  );
  cabGeometry.rotateY(Math.PI / 2);
  const cab = new THREE.Mesh(cabGeometry, cabMaterial);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.8, TRUCK_WIDTH * 0.8), glassMaterial);
  glass.position.set(-0.158, 2.1, 0);
  // Carroceria: laterais com o letreiro, traseira com a frase de para-choque.
  const bed = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.95, TRUCK_WIDTH), [
    woodMaterial,
    backMaterial,
    woodMaterial,
    woodMaterial,
    sideMaterial,
    sideMaterial,
  ]);
  bed.position.set(-0.65, 1.1, 0);

  // Tudo que é preto (chassi + rodas) numa peça; idem faróis + giroflex.
  const darkParts: THREE.BufferGeometry[] = [];
  const chassis = new THREE.BoxGeometry(0.94, 0.26, TRUCK_WIDTH * 0.7);
  chassis.translate(-0.5, 0.55, 0);
  darkParts.push(chassis);
  for (const side of [-1, 1]) {
    for (const along of [-0.14, -0.8]) {
      const wheel = new THREE.CylinderGeometry(0.56, 0.56, 0.34, 8);
      wheel.rotateX(Math.PI / 2);
      wheel.scale(0.16, 1, 1); // o grupo é esticado em X: roda redonda depois da escala
      wheel.translate(along, 0.56, side * (TRUCK_WIDTH / 2));
      darkParts.push(wheel);
    }
  }
  const lightParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const lamp = new THREE.SphereGeometry(0.24, 6, 4);
    lamp.scale(0.14, 1, 1);
    lamp.translate(-0.006, 1.02, side * 0.62);
    lightParts.push(lamp);
  }
  const beacon = new THREE.BoxGeometry(0.05, 0.22, 0.9);
  beacon.translate(-0.24, 2.76, 0);
  lightParts.push(beacon);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, TRUCK_WIDTH * 0.98), chromeMaterial);
  bumper.position.set(-0.005, 0.62, 0);

  // Carga mal amarrada: caixotes empilhados tortos, sacudindo juntos.
  const cargoSpots: [number, number, number, number][] = [
    [-0.42, 1.92, -0.5, 0.2],
    [-0.62, 1.92, 0.45, -0.3],
    [-0.84, 1.92, -0.2, 0.5],
    [-0.55, 2.62, 0.1, 0.9],
  ];
  // Geometria em unidades REAIS (o Mesh desfaz a escala X do grupo em
  // `scaledFor`): girar caixa dentro do grupo esticado a entortava em tábua.
  const cargoParts = cargoSpots.map(([x, y, z, turn]) => {
    const box = new THREE.BoxGeometry(0.95, 0.7, 0.9);
    box.rotateY(turn);
    box.translate((x + 0.6) * CARGO_SPREAD, y - 1.57, z);
    return box;
  });
  const cargo = new THREE.Mesh(mergeGeometries(cargoParts), cargoMaterial);
  cargo.position.set(-0.6, 1.57, 0); // pivô no piso da carroceria
  truck.add(
    cab,
    glass,
    bed,
    new THREE.Mesh(mergeGeometries(darkParts), darkMaterial),
    new THREE.Mesh(mergeGeometries(lightParts), lightMaterial),
    bumper,
    cargo,
  );
  group.add(truck);

  interface LabelSlot {
    label: HTMLSpanElement;
    arrow: HTMLSpanElement;
    chevron: HTMLSpanElement;
    icon: HTMLSpanElement;
    text: string;
  }
  const labels: LabelSlot[] = [];
  for (let i = 0; i < LABEL_CAPACITY; i++) {
    const label = document.createElement('span');
    label.className = 'delivery-label';
    label.hidden = true;
    const arrow = document.createElement('span');
    arrow.className = 'delivery-arrow';
    arrow.hidden = true;
    const icon = document.createElement('span');
    const chevron = document.createElement('span');
    chevron.className = 'delivery-arrow-chevron';
    chevron.textContent = '➤';
    arrow.append(icon, chevron);
    layer.append(label, arrow);
    labels.push({ label, arrow, chevron, icon, text: '' });
  }

  const projected = new THREE.Vector3();
  let scaledFor = -1;

  function hideLabels(from: number): void {
    for (let i = from; i < labels.length; i++) {
      labels[i]!.label.hidden = true;
      labels[i]!.arrow.hidden = true;
    }
  }

  return {
    group,
    update(world: World, camera: THREE.PerspectiveCamera, alpha: number): void {
      const config = world.deliveryConfig;
      const delivery = world.delivery;

      // --- Faixa e caminhão.
      if (config === null || delivery.state === 'idle') {
        if (truck.visible) truck.visible = false;
        if (marks[0]!.visible) for (const mark of marks) mark.visible = false;
      } else {
        if (scaledFor !== config.length) {
          scaledFor = config.length;
          truck.scale.set(config.length, 1, 1);
          cargo.scale.x = 1 / config.length;
        }
        const alongX = delivery.axis === 0;
        const spacing = (config.runway * 2) / MARK_COUNT;
        const scroll = (((world.time * 14 * delivery.dir) % spacing) + spacing) % spacing;
        markMaterial.opacity =
          delivery.state === 'warning' ? (Math.sin(world.time * 18) > 0 ? 0.75 : 0.4) : 0.35;
        for (let i = 0; i < MARK_COUNT; i++) {
          const mark = marks[i]!;
          const along = delivery.center - config.runway + i * spacing + scroll;
          const x = alongX ? along : delivery.lane;
          const z = alongX ? delivery.lane : along;
          mark.visible = true;
          mark.position.set(x, ground(x, z) + 0.07, z);
          mark.scale.set(
            alongX ? spacing * 0.55 : config.laneHalfWidth * 2,
            1,
            alongX ? config.laneHalfWidth * 2 : spacing * 0.55,
          );
        }

        truck.visible = delivery.state === 'passing';
        if (truck.visible) {
          const front = delivery.prevPos + (delivery.pos - delivery.prevPos) * alpha;
          const mid = front - delivery.dir * config.length * 0.5;
          const x = alongX ? front : delivery.lane;
          const z = alongX ? delivery.lane : front;
          const groundY = alongX ? ground(mid, delivery.lane) : ground(delivery.lane, mid);
          // Sacoleja: é por isso que a carga cai.
          truck.position.set(x, groundY + Math.abs(Math.sin(world.time * 30)) * 0.08, z);
          // A carga balança fora de fase com o caminhão (mal amarrada).
          cargo.rotation.x = Math.sin(world.time * 17) * 0.09;
          cargo.rotation.z = Math.sin(world.time * 23 + 1) * 0.012;
          truck.rotation.y = alongX
            ? delivery.dir > 0
              ? 0
              : Math.PI
            : delivery.dir > 0
              ? -Math.PI / 2
              : Math.PI / 2;
        }
      }

      // --- Rótulos e setas dos caixotes no chão.
      if (world.status !== 'running') {
        hideLabels(0);
        return;
      }
      let used = 0;
      for (let i = 0; i < world.pickups.length && used < labels.length; i++) {
        const pickup = world.pickups[i]!;
        if (pickup.kind !== 'caixote') continue;
        const slot = labels[used++]!;

        const def = pickup.upgradeIndex >= 0 ? world.data.upgrades[pickup.upgradeIndex] : undefined;
        const level = def === undefined ? 0 : (world.upgradeStacks[pickup.upgradeIndex] ?? 0);
        const artId = def?.id ?? 'raspadinha';
        const artCategory = def === undefined ? 'solto' : 'arma';
        const fallback = def?.icon ?? '🎟️';
        const text =
          def === undefined
            ? 'Raspadinha'
            : level === 0
              ? `${def.name} · ARMA NOVA`
              : `${def.name} · NÍVEL ${level + 1}`;
        if (text !== slot.text) {
          slot.text = text;
          setRichText(slot.label, text, [artId, artCategory, fallback]);
          paintArt(slot.icon, artId, artCategory, fallback);
        }
        const hurry = pickup.expiresAt - world.time <= 5;
        slot.label.classList.toggle('hurry', hurry);

        projected.set(pickup.x, ground(pickup.x, pickup.z) + 1.7, pickup.z).project(camera);
        const onScreen =
          projected.z < 1 && Math.abs(projected.x) <= 1.02 && Math.abs(projected.y) <= 1.02;
        slot.label.hidden = !onScreen;
        slot.arrow.hidden = onScreen;
        if (onScreen) {
          slot.label.style.left = `${((projected.x + 1) / 2) * 100}%`;
          slot.label.style.top = `${((1 - projected.y) / 2) * 100}%`;
          continue;
        }
        // Atrás da câmera a projeção espelha: desfaz antes de mirar.
        let nx = projected.z > 1 ? -projected.x : projected.x;
        let ny = projected.z > 1 ? -projected.y : projected.y;
        const reach = Math.max(Math.abs(nx), Math.abs(ny), 1e-4);
        nx = (nx / reach) * ARROW_EDGE;
        ny = (ny / reach) * ARROW_EDGE;
        slot.arrow.style.left = `${((nx + 1) / 2) * 100}%`;
        slot.arrow.style.top = `${((1 - ny) / 2) * 100}%`;
        slot.chevron.style.transform = `rotate(${Math.atan2(-ny, nx)}rad)`;
      }
      hideLabels(used);
    },
    dispose(): void {
      layer.remove();
    },
  };
}

const DELIVERY_CSS = `
.delivery-layer {
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 4; /* como a camada do orelhão: acima do canvas, abaixo dos overlays */
}
.delivery-label {
  position: absolute;
  transform: translate(-50%, -100%);
  /* Pilha de fonte duplicada CONSCIENTEMENTE (render não importa de ui/). */
  font-family: 'Barlow Condensed', 'Arial Narrow', 'Liberation Sans Narrow',
    'Helvetica Neue', sans-serif;
  font-weight: 700;
  font-size: 15px;
  white-space: nowrap;
  color: #b6ffa8;
  -webkit-text-stroke: 3px rgba(12, 17, 24, 0.9);
  paint-order: stroke fill;
}
.delivery-label.hurry {
  color: #ffd27a;
  animation: delivery-hurry 0.4s steps(2) infinite;
}
.delivery-label[hidden] { display: none; }
.delivery-arrow {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 22px;
  color: #b6ffa8;
  -webkit-text-stroke: 3px rgba(12, 17, 24, 0.9);
  paint-order: stroke fill;
}
.delivery-arrow[hidden] { display: none; }
.delivery-arrow-chevron { display: inline-block; font-size: 18px; }
@keyframes delivery-hurry {
  50% { transform: translate(-50%, -100%) scale(1.12); }
}
@media (max-width: 720px) {
  .delivery-label { font-size: 13px; }
}
@media (prefers-reduced-motion: reduce) {
  .delivery-label.hurry { animation: none; }
}
`;
