import * as THREE from 'three';
import type { World } from '../sim/world';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';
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
  const truck = new THREE.Group();
  truck.visible = false;
  const cabMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x2f6fd0 }));
  const bedMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x7a5a3a }));
  const cargoMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xc9944a }));
  const glassMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x8fc6d8 }));
  const darkMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x1c1d22 }));
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.9, TRUCK_WIDTH), cabMaterial);
  cab.position.set(-0.14, 1.45, 0);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.7, TRUCK_WIDTH * 0.84), glassMaterial);
  glass.position.set(0.002, 1.85, 0);
  const bed = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, TRUCK_WIDTH), bedMaterial);
  bed.position.set(-0.64, 0.85, 0);
  truck.add(cab, glass, bed);
  // Carga mal amarrada: caixotes empilhados tortos.
  const cargoSpots: [number, number, number, number][] = [
    [-0.42, 1.45, -0.5, 0.2],
    [-0.62, 1.45, 0.45, -0.3],
    [-0.84, 1.45, -0.2, 0.5],
    [-0.55, 2.15, 0.1, 0.9],
  ];
  for (const [x, y, z, turn] of cargoSpots) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.7, 0.9), cargoMaterial);
    box.position.set(x, y, z);
    box.rotation.y = turn;
    truck.add(box);
  }
  for (const side of [-1, 1]) {
    for (const along of [-0.15, -0.8]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.3, 8), darkMaterial);
      wheel.rotation.x = Math.PI / 2;
      wheel.scale.x = 0.16; // o grupo é esticado em X: roda redonda depois da escala
      wheel.position.set(along, 0.5, side * (TRUCK_WIDTH / 2));
      truck.add(wheel);
    }
  }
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
