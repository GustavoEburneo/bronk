/**
 * Tela cheia no celular (2026-12-03). Com o aparelho deitado, a barra de
 * endereço do navegador come boa parte da altura — justamente o recurso raro
 * da HUD. Ao começar a partida (há um toque do jogador por trás: o card do
 * mapa), pedimos tela cheia.
 *
 * É melhor esforço: iPhone não tem a API para a página, e sem gesto o
 * navegador recusa — nos dois casos o jogo segue como está. Só em tela de
 * toque: no desktop ninguém pediu, e F11 já existe.
 */
export function requestMobileFullscreen(): void {
  if (window.matchMedia?.('(pointer: coarse)').matches !== true) return;
  if (document.fullscreenElement !== null) return;
  const root = document.documentElement;
  if (typeof root.requestFullscreen !== 'function') return;
  try {
    // A promessa rejeita sem gesto/permissão: silenciar é o comportamento certo.
    root.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
  } catch {
    /* navegador antigo lançando síncrono: idem */
  }
}
