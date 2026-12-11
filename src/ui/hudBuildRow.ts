import { BUILD_SLOTS_MAX } from '../data/upgrades';
import { el } from './dom';

/**
 * Fileira de vagas da build na HUD (2026-12-09): sempre `BUILD_SLOTS_MAX`
 * casas — as liberadas (vazias ou ocupadas) e, com
 * cadeado, as que a Loja de Talentos ainda pode abrir. Quantas estão liberadas
 * vem da sim (`world.stats`); aqui só se desenha.
 */
export interface BuildRow {
  readonly root: HTMLElement;
  /** Recomeça a fileira vazia, com `open` vagas liberadas. */
  reset(open: number): void;
  /** Ajusta quantas vagas estão liberadas, sem mexer nas ocupadas. */
  setOpen(open: number): void;
  /** Põe o escudinho na primeira vaga livre. */
  place(node: HTMLElement): void;
}

export interface BuildRowOptions {
  /** Legenda da fileira ("Armas", "Passivas"). */
  label: string;
  /** Classes do escudinho vazio (as mesmas do ocupado, para a cor do topo). */
  slotClass: string;
  /** Ícone desbotado da vaga vazia; `null` deixa a casa em branco. */
  vacancyIcon: (() => HTMLElement) | null;
}

const LOCK_ICON = '🔒';

export function createBuildRow(options: BuildRowOptions): BuildRow {
  const track = el('div', 'hud-build-track', null);
  const root = el('div', 'hud-build-row', null);
  root.append(track);

  let slots: HTMLElement[] = [];
  let filled = 0;
  let open = 0;

  function createVacancy(index: number): HTMLElement {
    if (index >= open) return el('div', 'hud-passive hud-slot-locked', LOCK_ICON);
    const empty = el('div', `${options.slotClass} hud-slot-empty`, null);
    if (options.vacancyIcon !== null) empty.append(options.vacancyIcon());
    return empty;
  }

  /** Sem legenda visível: as casas contam a história; o resumo vai para leitores de tela. */
  function updateAriaLabel(): void {
    const locked = BUILD_SLOTS_MAX - open;
    root.setAttribute(
      'aria-label',
      `${options.label}: ${filled} de ${open} vagas` +
        (locked > 0 ? `; mais ${locked} na Loja de Talentos` : ''),
    );
  }

  return {
    root,
    reset(nextOpen: number): void {
      open = Math.min(nextOpen, BUILD_SLOTS_MAX);
      filled = 0;
      slots = [];
      track.textContent = '';
      for (let i = 0; i < BUILD_SLOTS_MAX; i++) slots.push(createVacancy(i));
      track.append(...slots);
      updateAriaLabel();
    },
    setOpen(nextOpen: number): void {
      const clamped = Math.min(nextOpen, BUILD_SLOTS_MAX);
      if (clamped === open) return;
      open = clamped;
      for (let i = filled; i < slots.length; i++) {
        const fresh = createVacancy(i);
        slots[i]!.replaceWith(fresh);
        slots[i] = fresh;
      }
      updateAriaLabel();
    },
    place(node: HTMLElement): void {
      const slot = slots[filled];
      if (slot === undefined) track.append(node);
      else {
        slot.replaceWith(node);
        slots[filled] = node;
      }
      filled++;
      updateAriaLabel();
    },
  };
}
