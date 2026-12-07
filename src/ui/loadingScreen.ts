import { el, injectScreenThemeOnce, injectStyleOnce } from './screens/screenTheme';

/**
 * TELA DE CARREGAMENTO da partida (2026-12-07): montar a cena de um mapa
 * (`renderer.beginMatch`) desenha todas as texturas de canvas e mescla a
 * geometria do cenário de uma vez, no mesmo frame — no celular isso congela a
 * tela por um bom tempo, e antes o jogador ficava olhando o menu travado.
 * Agora o menu dá lugar a um CARTAZ do mapa ("próxima parada"): nome, frase,
 * quem vai pra rua, o chefe da casa, uma dica e a fita zebrada andando.
 *
 * Quem orquestra é o main.ts: mostra, espera o cartaz ser PINTADO, monta a
 * cena por baixo e só então manda esconder. Aqui é só a vista — DOM e CSS
 * nascem no módulo, como nos overlays. Mesma linguagem "lambe-lambe de
 * mercadinho" do resto da UI (tokens de theme/tokens.ts).
 *
 * Mora no <body>, não em #hud: o harness lê o textContent de #hud como estado.
 */

export interface LoadingInfo {
  /** Nome do mapa (título do cartaz). */
  mapName: string;
  /** Frase do mapa; ausente = sem linha de descrição. */
  tagline?: string | undefined;
  characterName: string;
  /** Nome do chefe do mapa; ausente = mapa sem chefe. */
  bossName?: string | undefined;
  /** Relógio em que o chefe chega, já formatado ("10:00"). */
  bossAt?: string | undefined;
  /** Desafio do dia: troca a chamada do cartaz. */
  daily: boolean;
}

export interface LoadingScreen {
  /** Cobrindo a tela (inclui o tempo do fade de saída)? */
  readonly visible: boolean;
  show(info: LoadingInfo): void;
  /**
   * Descola o cartaz. Respeita o tempo mínimo de exibição (cartaz que pisca
   * por 80 ms é pior que nenhum); `instant` some na hora (erro no boot).
   */
  hide(instant?: boolean): void;
}

/** Tempo mínimo (ms) com o cartaz inteiro na tela. */
const MIN_VISIBLE_MS = 900;
/** Duração (ms) do cartaz sendo arrancado — casa com a transição do CSS. */
const FADE_MS = 280;

/**
 * Dicas do camelô: só o que é REGRA do jogo hoje (GDD/DECISIONS) e vale para
 * teclado e toque — nada de nome de tecla aqui.
 */
const TIPS: readonly string[] = [
  'O ataque sai sozinho. Seu trabalho é não ficar parado.',
  'Dá pra pular por cima da horda. Use quando te cercarem.',
  'Arma nova não vem no panfleto: ela cai do caminhão. Fique de olho.',
  'Cabem 3 armas na sacola. Escolha o caixote com carinho.',
  'Não pegou o caixote a tempo? O povo leva.',
  'Todo level-up tem uma troca de panfletos grátis.',
  'Inimigo dourado é elite: apanha mais, mas paga dez vezes o XP.',
  'O orelhão tocou? Atende — e leia a proposta até o fim antes de fechar.',
  'Banana não estraga: gaste na banca do camelô entre uma run e outra.',
  'O chefe chama reforço. Limpe a rua antes dele chegar.',
];

const STYLE_ID = 'loading-screen-style';
const CSS = `
#loading-screen {
  position: fixed;
  inset: 0;
  z-index: 40; /* acima de telas (5), overlays (10) e ajustes (30) */
  display: grid;
  place-items: center;
  padding: 18px;
  box-sizing: border-box;
  overflow: hidden;
  color: var(--ui-text);
  /* Muro de tapume com retícula e a sombra de cartazes velhos arrancados. */
  background:
    var(--ui-halftone) 0 0 / 9px 9px,
    linear-gradient(160deg, var(--ui-bg-1), var(--ui-bg-0) 55%, #c98c2c);
  opacity: 1;
  transition: opacity ${FADE_MS}ms ease-in;
  -webkit-user-select: none;
  user-select: none;
}
#loading-screen[hidden] { display: none; }
#loading-screen.is-leaving { opacity: 0; pointer-events: none; }
#loading-screen.is-leaving .ld-poster {
  transform: rotate(5deg) translateY(46px) scale(0.96);
}

/* Restos de cartaz colados no muro (só enfeite; ficam atrás da folha). */
.ld-scrap {
  position: absolute;
  background: var(--ui-panel-2);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  opacity: 0.5;
}
.ld-scrap-a { width: 34vmin; height: 44vmin; left: -6vmin; top: -8vmin; transform: rotate(-11deg); }
.ld-scrap-b {
  width: 30vmin; height: 22vmin; right: -5vmin; bottom: 9vmin; transform: rotate(8deg);
  background: var(--ui-yellow);
}
.ld-scrap-c {
  width: 22vmin; height: 30vmin; right: 12vmin; top: -12vmin; transform: rotate(14deg);
  background: var(--ui-panel);
}

.ld-stack {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
  width: min(640px, 100%);
}

/* A folha: cartaz de oferta colado torto. */
.ld-poster {
  box-sizing: border-box;
  width: 100%;
  padding: 26px 28px 22px;
  text-align: center;
  transform: rotate(-1.4deg);
  transition: transform ${FADE_MS}ms ease-in;
  animation: ld-slap 0.32s cubic-bezier(0.2, 1.5, 0.4, 1) both;
}
@keyframes ld-slap {
  from { transform: rotate(-7deg) scale(1.12); opacity: 0; }
  to { transform: rotate(-1.4deg) scale(1); opacity: 1; }
}

.ld-kicker {
  display: inline-block;
  padding: 3px 12px 2px;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--ui-led);
  background: var(--ui-led-bg);
  border-radius: 3px 8px 4px 9px / 8px 3px 9px 4px;
  transform: rotate(1.2deg);
}
.ld-map {
  margin: 10px 0 6px;
  font-size: clamp(38px, 9vw, 76px);
  font-weight: 700;
  line-height: 0.98;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--ui-red);
  -webkit-text-stroke: 3px var(--ui-ink);
  paint-order: stroke fill;
  text-shadow: 5px 5px 0 var(--ui-ink);
}
.ld-tagline {
  margin: 0 auto;
  max-width: 46ch;
  font-size: clamp(15px, 2.4vw, 19px);
  line-height: 1.25;
  color: var(--ui-text-dim);
}

/* Etiquetas de preço: quem vai e quem espera lá no fim. */
.ld-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px 14px;
  margin: 16px 0 18px;
}
.ld-tag {
  display: flex;
  flex-direction: column;
  padding: 5px 14px 4px;
  background: var(--ui-yellow);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  box-shadow: 3px 3px 0 0 var(--ui-ink);
  transform: rotate(-1.5deg);
}
.ld-tag:nth-child(2) { transform: rotate(1.8deg); background: var(--ui-panel-hover); }
.ld-tag-label {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ui-text-dim);
}
.ld-tag-value {
  font-size: clamp(19px, 3.2vw, 25px);
  font-weight: 700;
  letter-spacing: 0.03em;
  line-height: 1.05;
}

/* Selo de oferta no canto: a hora do chefe. */
.ld-burst {
  position: absolute;
  top: -30px;
  right: -22px;
  width: 104px;
  height: 104px;
  display: grid;
  place-content: center;
  text-align: center;
  color: var(--ui-danger-ink);
  background: var(--ui-red);
  transform: rotate(12deg);
  clip-path: polygon(50% 0, 61% 12%, 75% 5%, 79% 20%, 95% 21%, 90% 36%, 100% 50%, 90% 64%,
    95% 79%, 79% 80%, 75% 95%, 61% 88%, 50% 100%, 39% 88%, 25% 95%, 21% 80%, 5% 79%, 10% 64%,
    0 50%, 10% 36%, 5% 21%, 21% 20%, 25% 5%, 39% 12%);
  animation: ld-throb 1.1s ease-in-out infinite;
}
.ld-burst[hidden] { display: none; }
.ld-burst small { font-size: 11px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; }
.ld-burst b { font-size: 27px; font-weight: 700; line-height: 0.95; letter-spacing: 0.03em; }
@keyframes ld-throb {
  50% { transform: rotate(8deg) scale(1.07); }
}

/* Fita zebrada de obra ANDANDO: o "progresso" (a montagem é um bloco só,
   não há porcentagem honesta para mostrar). */
.ld-tape {
  height: 20px;
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: 4px 9px 5px 8px / 8px 4px 9px 5px;
  background: repeating-linear-gradient(135deg,
    var(--ui-ink) 0 14px, var(--ui-yellow) 14px 28px);
  background-size: 39.6px 100%;
  animation: ld-march 0.55s linear infinite;
}
@keyframes ld-march {
  to { background-position: 39.6px 0; }
}
.ld-status {
  margin: 8px 0 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}
.ld-status::after {
  content: '';
  display: inline-block;
  width: 1.2em;
  text-align: left;
  animation: ld-dots 1.2s steps(1) infinite;
}
@keyframes ld-dots {
  0% { content: ''; }
  25% { content: '.'; }
  50% { content: '..'; }
  75% { content: '...'; }
}

/* Bilhete da dica: papel kraft rasgado, colado por baixo do cartaz. */
.ld-tip {
  box-sizing: border-box;
  max-width: 92%;
  padding: 8px 16px 7px;
  font-size: clamp(15px, 2.3vw, 18px);
  line-height: 1.25;
  text-align: center;
  background: var(--ui-panel-2);
  border: var(--ui-line) solid var(--ui-edge);
  border-radius: var(--ui-wobble);
  box-shadow: var(--ui-off) var(--ui-blue);
  transform: rotate(1.1deg);
}
.ld-tip b {
  margin-right: 7px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--ui-red);
}

/* Celular deitado: a altura é o recurso raro. */
@media (max-height: 460px) {
  #loading-screen { padding: 8px 14px; }
  .ld-stack { gap: 10px; width: min(720px, 100%); }
  .ld-poster { padding: 16px 20px 12px; }
  .ld-map { margin: 4px 0 2px; font-size: clamp(30px, 11vh, 46px); -webkit-text-stroke-width: 2px; }
  .ld-tagline { display: none; }
  .ld-tags { margin: 8px 0 10px; }
  .ld-tape { height: 14px; }
  .ld-status { margin-top: 4px; font-size: 13px; }
  .ld-burst { top: -18px; right: -10px; width: 84px; height: 84px; }
  .ld-burst b { font-size: 22px; }
}
@media (max-width: 520px) {
  .ld-burst { top: -34px; right: -8px; width: 84px; height: 84px; }
  .ld-burst b { font-size: 22px; }
}

@media (prefers-reduced-motion: reduce) {
  #loading-screen, #loading-screen * {
    animation: none !important;
    transition: none !important;
  }
}
`;

export function createLoadingScreen(parent: HTMLElement): LoadingScreen {
  injectScreenThemeOnce();
  injectStyleOnce(STYLE_ID, CSS);

  const root = el('div', '', null);
  root.id = 'loading-screen';
  root.hidden = true;
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  for (const scrap of ['a', 'b', 'c']) root.append(el('div', `ld-scrap ld-scrap-${scrap}`, null));

  const stack = el('div', 'ld-stack', null);
  const poster = el('div', 'ld-poster sb-panel sb-raised', null);

  const burst = el('div', 'ld-burst', null);
  const burstTime = el('b', '', null);
  burst.append(el('small', '', 'chefe às'), burstTime);

  const kicker = el('span', 'ld-kicker', null);
  const mapName = el('h1', 'ld-map', null);
  const tagline = el('p', 'ld-tagline', null);

  const tags = el('div', 'ld-tags', null);
  const makeTag = (label: string): { tag: HTMLElement; value: HTMLElement } => {
    const tag = el('div', 'ld-tag', null);
    const value = el('span', 'ld-tag-value', null);
    tag.append(el('span', 'ld-tag-label', label), value);
    return { tag, value };
  };
  const who = makeTag('quem vai pra rua');
  const boss = makeTag('chefe da casa');
  tags.append(who.tag, boss.tag);

  poster.append(
    burst,
    kicker,
    mapName,
    tagline,
    tags,
    el('div', 'ld-tape', null),
    el('p', 'ld-status', 'montando a barraca'),
  );

  const tip = el('p', 'ld-tip', null);
  const tipText = document.createTextNode('');
  tip.append(el('b', '', 'DICA DO CAMELÔ'), tipText);

  stack.append(poster, tip);
  root.append(stack);
  parent.append(root);

  let visible = false;
  let shownAt = 0;
  let hideTimer = 0;
  // Dica em rodízio (começa num ponto qualquer): não repete até dar a volta.
  let tipIndex = Math.floor(Math.random() * TIPS.length);

  const finish = (): void => {
    window.clearTimeout(hideTimer);
    hideTimer = 0;
    root.hidden = true;
    root.classList.remove('is-leaving');
    visible = false;
  };

  return {
    get visible(): boolean {
      return visible;
    },
    show(info: LoadingInfo): void {
      window.clearTimeout(hideTimer);
      hideTimer = 0;
      kicker.textContent = info.daily ? 'desafio do dia' : 'próxima parada';
      mapName.textContent = info.mapName;
      tagline.textContent = info.tagline ?? '';
      tagline.hidden = info.tagline === undefined;
      who.value.textContent = info.characterName;
      boss.tag.hidden = info.bossName === undefined;
      boss.value.textContent = info.bossName ?? '';
      burst.hidden = info.bossAt === undefined;
      burstTime.textContent = info.bossAt ?? '';
      tipIndex = (tipIndex + 1) % TIPS.length;
      tipText.data = TIPS[tipIndex]!;

      root.classList.remove('is-leaving');
      root.hidden = false;
      visible = true;
      shownAt = performance.now();
    },
    hide(instant = false): void {
      if (!visible) return;
      if (instant) {
        finish();
        return;
      }
      if (hideTimer !== 0) return;
      const wait = Math.max(0, MIN_VISIBLE_MS - (performance.now() - shownAt));
      hideTimer = window.setTimeout(() => {
        root.classList.add('is-leaving');
        hideTimer = window.setTimeout(finish, FADE_MS);
      }, wait);
    },
  };
}
