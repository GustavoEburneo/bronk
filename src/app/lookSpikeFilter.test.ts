import { describe, expect, it } from 'vitest';
import { createLookSpikeFilter } from './lookSpikeFilter';

/** Empurra eventos a cada `stepMs` e soma o que o filtro deixou passar. */
function feed(events: Array<[number, number]>, stepMs = 8): { x: number; y: number } {
  const filter = createLookSpikeFilter();
  let x = 0;
  let y = 0;
  events.forEach(([dx, dy], i) => {
    const out = filter.push(dx, dy, i * stepMs);
    x += out.x;
    y += out.y;
  });
  return { x, y };
}

describe('filtro de pico do olhar', () => {
  it('movimento normal passa intacto', () => {
    expect(feed([[3, 1], [5, -2], [8, 0], [12, 3], [6, 1]])).toEqual({ x: 34, y: 3 });
  });

  it('pico isolado no meio de movimento lento é descartado', () => {
    expect(feed([[3, 0], [4, 0], [320, 10], [4, 0], [3, 0]])).toEqual({ x: 14, y: 0 });
  });

  it('pico seguido de solavanco de volta: só o pico some', () => {
    expect(feed([[2, 0], [250, 0], [-6, 0], [2, 0]])).toEqual({ x: -2, y: 0 });
  });

  it('pico seguido de parada (nenhum evento na janela) é descartado', () => {
    const filter = createLookSpikeFilter();
    filter.push(2, 0, 0);
    expect(filter.push(300, 0, 8)).toEqual({ x: 0, y: 0 });
    expect(filter.push(200, 0, 400)).toEqual({ x: 0, y: 0 }); // novo suspeito, do repouso
    expect(filter.push(180, 0, 408)).toEqual({ x: 380, y: 0 }); // este continuou: vale
  });

  it('flick de verdade que acelera aos poucos passa inteiro, sem atraso', () => {
    const events: Array<[number, number]> = [[10, 0], [35, 2], [90, 4], [180, 6], [240, 5], [150, 2], [40, 0]];
    expect(feed(events)).toEqual({ x: 745, y: 19 });
  });

  it('flick brusco saindo do repouso é retido um evento e aplicado inteiro', () => {
    const filter = createLookSpikeFilter();
    expect(filter.push(160, 0, 0)).toEqual({ x: 0, y: 0 });
    expect(filter.push(210, 5, 8)).toEqual({ x: 370, y: 5 });
    expect(filter.push(190, 0, 16)).toEqual({ x: 190, y: 0 });
  });

  it('abaixo do piso absoluto nada é suspeito', () => {
    expect(feed([[1, 0], [95, 0], [1, 0]])).toEqual({ x: 97, y: 0 });
  });

  it('reset esquece o evento retido', () => {
    const filter = createLookSpikeFilter();
    filter.push(300, 0, 0);
    filter.reset();
    expect(filter.push(200, 0, 8)).toEqual({ x: 0, y: 0 }); // retido de novo, não somado ao antigo
    expect(filter.push(150, 0, 16)).toEqual({ x: 350, y: 0 });
  });
});
