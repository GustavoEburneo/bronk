import { createLookSpikeFilter } from './lookSpikeFilter';

/** Orientação da câmera lida pelo render a cada frame. */
export interface CameraLook {
  readonly yaw: number;
  readonly pitch: number;
}

export interface MouseLook extends CameraLook {
  /**
   * Aplica um delta de olhar em PIXELS vindo de outra fonte de entrada (o
   * arrasto de toque do celular — ver ui/touchControls): mesma sensibilidade,
   * mesma inversão e mesmo clamp de pitch do mouse, sem exigir pointer lock.
   */
  nudge(deltaX: number, deltaY: number): void;
  /** Solta o ponteiro (ex.: ao abrir a tela de morte, que precisa de clique). */
  unlock(): void;
  /**
   * Re-trava o ponteiro no canvas (2026-11-24): chamado pelo integrador no
   * CLIQUE que fecha um overlay (escolher panfleto, Continuar da pausa) — o
   * gesto do clique autoriza o requestPointerLock, e o jogador volta direto
   * ao jogo sem ter que clicar na tela de novo. Falha silenciosa (ex.:
   * cooldown do navegador após Esc): o próximo clique no canvas resolve.
   */
  lock(): void;
  /**
   * Multiplicador sobre a sensibilidade base (1 = padrão). Quem manda o valor
   * é o integrador, lendo o cofre de configurações (a faixa clampa LÁ);
   * aqui só se descarta o inválido (não finito ou <= 0) — nunca lança.
   */
  setSensitivity(multiplier: number): void;
  dispose(): void;
}

const BASE_SENSITIVITY = 0.0025;
/** Levemente negativo: a câmera desce um pouco abaixo da cabeça e enquadra o céu. */
const MIN_PITCH = -0.05;
const MAX_PITCH = 1.3;
/** 0,4 → 0,6 em 2026-12-03: câmera mais alta, mostra o chão atrás do player. */
const INITIAL_PITCH = 0.6;

/**
 * Eventos de mousemove DESCARTADOS logo após adquirir o pointer lock: o
 * Chromium entrega o primeiro movement* com o salto do cursor do sistema até
 * o centro da tela (centenas/milhares de px), e a câmera dava um giro violento
 * a cada clique que travava o ponteiro (início de partida, fechar panfleto,
 * Continuar da pausa). Dois eventos cobrem o navegador que emite o espúrio no
 * frame seguinte ao pointerlockchange.
 */
const SUPPRESS_EVENTS_AFTER_LOCK = 2;
/**
 * Teto de |movementX/Y| por evento (px). Flick legítimo coalescido a ~60 Hz
 * fica bem abaixo disso; só os picos espúrios do navegador (lock, engasgo de
 * frame) passam de 500 — descartar o evento inteiro evita o giro fantasma.
 */
const MAX_EVENT_DELTA = 500;

/**
 * Mouse → yaw/pitch da câmera via Pointer Lock: clique no canvas captura o
 * ponteiro, Esc solta (comportamento do navegador). Sem captura, mover o
 * mouse não gira a câmera.
 */
export function createMouseLook(canvas: HTMLCanvasElement): MouseLook {
  let yaw = 0;
  let pitch = INITIAL_PITCH;
  let sensitivity = BASE_SENSITIVITY;
  /** Eventos ainda a descartar após o último lock (ver SUPPRESS_EVENTS_AFTER_LOCK). */
  let suppressEvents = 0;
  /** Picos isolados de movement* (ver lookSpikeFilter). */
  const spikeFilter = createLookSpikeFilter();
  /**
   * `unadjustedMovement` (entrada crua, sem a aceleração do sistema) é o que
   * mais reduz os picos na origem. Navegador/SO sem suporte rejeita o pedido:
   * a partir daí pedimos o lock comum.
   */
  let rawInputSupported = true;

  const onPointerLockChange = (): void => {
    // Vale para QUALQUER caminho de lock (clique no canvas, mouseLook.lock()
    // dos overlays): o primeiro movement* pós-lock é suspeito em todos.
    if (document.pointerLockElement === canvas) suppressEvents = SUPPRESS_EVENTS_AFTER_LOCK;
    // Lock ganho ou perdido: evento retido e ritmo antigos não valem mais.
    spikeFilter.reset();
  };

  const onClick = (): void => {
    if (document.pointerLockElement === canvas) return;
    try {
      // Pode rejeitar (ex.: Chrome impõe pausa após o Esc); o próximo clique resolve.
      const request = canvas.requestPointerLock as unknown as (options?: {
        unadjustedMovement: boolean;
      }) => Promise<void> | undefined;
      if (!rawInputSupported) {
        request.call(canvas)?.catch?.(() => {});
        return;
      }
      request.call(canvas, { unadjustedMovement: true })?.catch?.((error: unknown) => {
        // Sem suporte à entrada crua: desiste dela e trava do jeito comum
        // (o gesto do clique ainda vale). Outras rejeições (pausa pós-Esc)
        // seguem silenciosas: o próximo clique resolve.
        if (error instanceof DOMException && error.name === 'NotSupportedError') {
          rawInputSupported = false;
          request.call(canvas)?.catch?.(() => {});
        }
      });
    } catch {
      /* navegador sem suporte: o jogo segue com a câmera fixa */
    }
  };

  // Caminho único de aplicação de delta (mouse e toque): mesma sensibilidade,
  // mesma inversão e mesmo clamp de pitch.
  const applyDelta = (deltaX: number, deltaY: number): void => {
    yaw -= deltaX * sensitivity;
    // Vertical invertida: mouse para cima abaixa a câmera, mirando o céu.
    pitch += deltaY * sensitivity;
    if (pitch < MIN_PITCH) pitch = MIN_PITCH;
    if (pitch > MAX_PITCH) pitch = MAX_PITCH;
  };

  const onMouseMove = (event: MouseEvent): void => {
    if (document.pointerLockElement !== canvas) return;
    if (suppressEvents > 0) {
      suppressEvents--;
      return;
    }
    // Pico espúrio fora da janela do lock (engasgo de frame): descarta o
    // evento inteiro — aplicar só um eixo torceria a direção do giro.
    if (Math.abs(event.movementX) > MAX_EVENT_DELTA || Math.abs(event.movementY) > MAX_EVENT_DELTA) {
      return;
    }
    const delta = spikeFilter.push(event.movementX, event.movementY, event.timeStamp);
    if (delta.x !== 0 || delta.y !== 0) applyDelta(delta.x, delta.y);
  };

  canvas.addEventListener('click', onClick);
  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('pointerlockchange', onPointerLockChange);

  return {
    get yaw(): number {
      return yaw;
    },
    get pitch(): number {
      return pitch;
    },
    nudge(deltaX: number, deltaY: number): void {
      if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
      applyDelta(deltaX, deltaY);
    },
    lock(): void {
      onClick();
    },
    unlock(): void {
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    },
    setSensitivity(multiplier: number): void {
      if (!Number.isFinite(multiplier) || multiplier <= 0) return;
      sensitivity = BASE_SENSITIVITY * multiplier;
    },
    dispose(): void {
      canvas.removeEventListener('click', onClick);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    },
  };
}
