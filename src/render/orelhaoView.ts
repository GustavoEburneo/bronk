import * as THREE from 'three';
import type { World } from '../sim/world';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { applyVertexSnap } from './retro';
import type { GroundHeightFn } from './terrain';
import { createOrelhaoTexture } from './worldTextures';

/**
 * Vista dos orelhões (2026-11-24): o aparelho laranja clássico (poste + concha
 * acústica) assentado no relevo, com um RÓTULO DOM projetado por cima dizendo
 * o requisito de abates — vermelho enquanto falta, verde pulsando quando dá
 * para atender, ✅ depois de atendido. O rótulo é a REGRA do orelhão visível
 * no mundo (sem ele o jogador não teria como saber o número).
 *
 * Grupos pré-criados na capacidade da rampa (≤ ~6) e reciclados por estado;
 * zero alocação por frame fora do texto do rótulo (throttled por mudança).
 */

export interface OrelhaoView {
  readonly group: THREE.Group;
  update(world: World, camera: THREE.PerspectiveCamera): void;
  dispose(): void;
}

const STYLE_ID = 'orelhao-view-style';
/** Distância da seta ao centro da tela, em NDC (1 = borda). */
const ARROW_EDGE = 0.86;

export function createOrelhaoView(capacity: number, ground: GroundHeightFn): OrelhaoView {
  if (document.getElementById(STYLE_ID) === null) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = ORELHAO_CSS;
    document.head.append(style);
  }

  const group = new THREE.Group();
  const layer = document.createElement('div');
  layer.className = 'orelhao-layer';
  document.body.append(layer);

  // Materiais/geometrias compartilhados entre os aparelhos.
  // Repaginado em 2026-12-07: a "orelha" virou um ovo de fibra ENORME e
  // caído para a frente, laranja de cartaz com pichação e adesivo de
  // lambe-lambe; poste torto com fita zebrada, aparelho azul e o fone fora
  // do gancho balançando no fio (mais forte quando está tocando).
  const shellTexture = createOrelhaoTexture();
  const shellWaiting = applyVertexSnap(new THREE.MeshLambertMaterial({
    map: shellTexture,
    emissive: 0xffffff,
    emissiveMap: shellTexture,
    emissiveIntensity: 0.3,
    side: THREE.DoubleSide,
    flatShading: true,
  }));
  // Atendido: a mesma concha, desbotada e apagada.
  const shellAnswered = applyVertexSnap(new THREE.MeshLambertMaterial({
    map: createOrelhaoTexture(true),
    side: THREE.DoubleSide,
    flatShading: true,
  }));
  const poleMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0x4a4a52 }));
  const tapeMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0xffd21f, emissive: 0x4a3c00 }),
  );
  const phoneMaterial = applyVertexSnap(
    new THREE.MeshLambertMaterial({ color: 0x2447d6, emissive: 0x0a1440 }),
  );
  const handsetMaterial = applyVertexSnap(new THREE.MeshLambertMaterial({ color: 0xf7f0dd, emissive: 0x3a3830 }));
  // Concha: meia-casca esticada em ovo (a "orelha" laranja icônica, exagerada).
  const shellGeometry = new THREE.SphereGeometry(0.8, 7, 5, 0, Math.PI);
  shellGeometry.scale(1, 1.2, 1.15);
  const poleGeometry = new THREE.CylinderGeometry(0.07, 0.11, 2.0, 5);
  // Duas voltas de fita zebrada no poste (remendo).
  const tapeGeometry = mergeGeometries(
    [0.5, 0.74].map((y) => {
      const turn = new THREE.CylinderGeometry(0.115, 0.125, 0.09, 5);
      turn.rotateZ(0.12);
      turn.translate(0, y - 1.0, 0);
      return turn;
    }),
  );
  const phoneGeometry = new THREE.BoxGeometry(0.34, 0.5, 0.16);
  // Fone pendurado: fio + as duas pontas do fone, com a origem no gancho.
  const cord = new THREE.BoxGeometry(0.03, 0.62, 0.03);
  cord.translate(0, -0.31, 0);
  const grip = new THREE.BoxGeometry(0.1, 0.36, 0.1);
  grip.translate(0, -0.78, 0);
  const ear = new THREE.BoxGeometry(0.16, 0.12, 0.16);
  ear.translate(0, -0.62, 0.05);
  const mouth = new THREE.BoxGeometry(0.16, 0.12, 0.16);
  mouth.translate(0, -0.95, 0.05);
  const handsetGeometry = mergeGeometries([cord, grip, ear, mouth]);

  interface Slot {
    root: THREE.Group;
    shell: THREE.Mesh;
    handset: THREE.Mesh;
    label: HTMLSpanElement;
    arrow: HTMLSpanElement;
    chevron: HTMLSpanElement;
    /** Último texto escrito (evita reescrever DOM por frame). */
    text: string;
  }
  const slots: Slot[] = [];
  for (let i = 0; i < capacity; i++) {
    const root = new THREE.Group();
    const pole = new THREE.Mesh(poleGeometry, poleMaterial);
    pole.position.y = 1.0;
    pole.rotation.z = 0.05; // torto, regra da casa
    pole.add(new THREE.Mesh(tapeGeometry, tapeMaterial));
    const shell = new THREE.Mesh(shellGeometry, shellWaiting);
    shell.position.set(0, 2.25, 0.1);
    // Abertura de frente para -Z local, com a boca caída para o chão.
    shell.rotation.set(0.22, Math.PI / 2, 0, 'YXZ');
    const phone = new THREE.Mesh(phoneGeometry, phoneMaterial);
    phone.position.set(0, 2.1, -0.12);
    const handset = new THREE.Mesh(handsetGeometry, handsetMaterial);
    handset.position.set(0.24, 2.28, -0.3);
    root.add(pole, shell, phone, handset);
    root.visible = false;
    group.add(root);

    const label = document.createElement('span');
    label.className = 'orelhao-label';
    label.hidden = true;
    layer.append(label);

    // Seta de borda (2026-12-03): aponta o aparelho PRONTO que está fora da
    // tela — sem ela o toque era ignorado sem o jogador saber onde atender.
    const arrow = document.createElement('span');
    arrow.className = 'orelhao-arrow';
    arrow.hidden = true;
    const chevron = document.createElement('span');
    chevron.className = 'orelhao-arrow-chevron';
    chevron.textContent = '➤';
    arrow.append('📞', chevron);
    layer.append(arrow);

    slots.push({ root, shell, handset, label, arrow, chevron, text: '' });
  }

  const projected = new THREE.Vector3();

  return {
    group,
    update(world: World, camera: THREE.PerspectiveCamera): void {
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i]!;
        const state = world.orelhoes[i];
        if (state === undefined) {
          slot.root.visible = false;
          slot.label.hidden = true;
          slot.arrow.hidden = true;
          continue;
        }

        slot.root.visible = true;
        const baseY = ground(state.x, state.z);
        slot.root.position.set(state.x, baseY, state.z);
        slot.shell.material = state.answered ? shellAnswered : shellWaiting;

        const ready = !state.answered && world.kills >= state.requirement;
        // Tocando e pronto para atender: o aparelho "vibra" chamando.
        slot.root.rotation.z = ready ? Math.sin(world.time * 22) * 0.07 : 0;
        // Fone fora do gancho: pêndulo preguiçoso; tocando, chacoalha.
        const swing = ready ? Math.sin(world.time * 13 + i) * 0.5 : Math.sin(world.time * 2.1 + i * 1.7) * 0.16;
        slot.handset.rotation.z = swing;
        slot.handset.rotation.x = swing * 0.4;

        // Rótulo projetado acima da concha.
        projected.set(state.x, baseY + 3.4, state.z).project(camera);
        const onScreen =
          projected.z < 1 && Math.abs(projected.x) <= 1.02 && Math.abs(projected.y) <= 1.02;
        // Run encerrada: rótulo e seta somem (ficavam acesos por cima do véu
        // da tela de fim de jogo, que não tem z-index próprio).
        if (world.status !== 'running') {
          slot.label.hidden = true;
          slot.arrow.hidden = true;
          continue;
        }
        slot.label.hidden = !onScreen;
        slot.arrow.hidden = onScreen || !ready;
        if (!onScreen) {
          if (ready) {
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
          continue;
        }
        slot.label.style.left = `${((projected.x + 1) / 2) * 100}%`;
        slot.label.style.top = `${((1 - projected.y) / 2) * 100}%`;

        const text = state.answered
          ? '✅ atendido'
          : `📞 ${Math.min(world.kills, state.requirement)}/${state.requirement} abates`;
        if (text !== slot.text) {
          slot.text = text;
          slot.label.textContent = text;
        }
        slot.label.classList.toggle('ready', ready);
        slot.label.classList.toggle('answered', state.answered);
      }
    },
    dispose(): void {
      // A concha "atendida" tem textura própria e pode não estar em nenhum
      // Mesh na hora da limpeza da cena: solta aqui.
      shellAnswered.map?.dispose();
      shellAnswered.dispose();
      layer.remove();
    },
  };
}

const ORELHAO_CSS = `
.orelhao-layer {
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 4; /* como a camada de dano: acima do canvas, abaixo dos overlays */
}
.orelhao-label {
  position: absolute;
  transform: translate(-50%, -100%);
  /* Pilha de fonte duplicada CONSCIENTEMENTE (render não importa de ui/;
     a família é global via @fontsource no main — ver src/theme/tokens.ts e
     index.html). */
  font-family: 'Barlow Condensed', 'Arial Narrow', 'Liberation Sans Narrow',
    'Helvetica Neue', sans-serif;
  font-weight: 700; /* peso embarcado da Barlow (500/600/700 no main) */
  font-size: 14px;
  white-space: nowrap;
  /* Cores CLARAS de propósito (legibilidade sobre o 3D): o salmão pendente e
     o verde-claro pronto não têm token equivalente — ficam literais. */
  color: #ffb0a6;
  /* Contorno escuro no tom do fundo do tema (--ui-bg-0), como o damageNumbers. */
  -webkit-text-stroke: 3px rgba(12, 17, 24, 0.9);
  paint-order: stroke fill;
}
.orelhao-label.ready {
  color: #8aff7a;
  animation: orelhao-ring 0.5s steps(2) infinite;
}
.orelhao-label.answered { color: #cfc8b4; }
.orelhao-label[hidden] { display: none; }
.orelhao-arrow {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  gap: 2px;
  font-size: 22px;
  color: #8aff7a;
  -webkit-text-stroke: 3px rgba(12, 17, 24, 0.9);
  paint-order: stroke fill;
  animation: orelhao-arrow-pulse 0.5s steps(2) infinite;
}
.orelhao-arrow[hidden] { display: none; }
.orelhao-arrow-chevron { display: inline-block; font-size: 18px; }
@keyframes orelhao-arrow-pulse {
  50% { transform: translate(-50%, -50%) scale(1.2); }
}
/* Pulso só de escala (o torto do tema antigo morreu — sem rotate decorativo). */
@keyframes orelhao-ring {
  50% { transform: translate(-50%, -100%) scale(1.15); }
}
@media (prefers-reduced-motion: reduce) {
  .orelhao-label.ready, .orelhao-arrow { animation: none; }
}
`;
