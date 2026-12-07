// Fontes da UI, EMBARCADAS via fontsource (o Vite empacota os woff2, zero CDN
// em runtime). Tema "lambe-lambe de mercadinho" (2026-12-06): corpo em Barlow
// Condensed (500/600) e TODO peso 700 em Bangers, a letra de cartaz — o
// mapeamento vive em theme/cartaz.css.
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import './theme/cartaz.css';
import { injectUiTokensOnce } from './theme/tokens';
import type { GameData } from './data/tables';
import { gameData } from './data/tables';
import { validateGameData } from './data/validate';
import type { MatchSelection, World } from './sim/world';
import { abandonRun, createWorld, isSimBlocked } from './sim/world';
import { acceptOffer, declineOffer, openOffer } from './sim/orelhaoOffer';
import { claimScratchCard, openScratchCard } from './sim/scratchCard';
import { chooseRelic, grantRelicsById, openRelicChest, tradeChestForScratchCard } from './sim/relics';
import { buildDeathReport } from './meta/deathReport';
import { createRelicOverlay } from './ui/relicOverlay';
import type { DailyChallenge, DailyResult } from './data/daily';
import {
  brasiliaDateKey,
  dailyChallengeFor,
  dailyResultLine,
  dailyShareText,
  isDateKey,
} from './data/daily';
import { applyUpgradesById, chooseUpgrade, findUpgradeIndex, rerollChoice } from './sim/upgrades';
import { mulberry32 } from './sim/rng';
import { createKeyboardInput, rotateFrameToCamera } from './app/input';
import { createMouseLook } from './app/mouseLook';
import { createPerf } from './app/perf';
import { createFrameStats } from './app/frameStats';
import { createDebugLog } from './app/debugLog';
import type { DebugSection } from './ui/debugOverlay';
import { createDebugOverlay } from './ui/debugOverlay';
import type { GameLoopHandle } from './app/gameLoop';
import { startGameLoop } from './app/gameLoop';
import { RENDER_STAGES, createRenderer } from './render/renderer';
import { createAudio } from './audio/audio';
import { setSnapEnabled } from './render/retro';
import { createHud } from './ui/hud';
import type { DailyCloseout } from './ui/deathOverlay';
import { createDeathOverlay } from './ui/deathOverlay';
import { createUpgradeOverlay } from './ui/upgradeOverlay';
import { createPauseOverlay } from './ui/pauseOverlay';
import { createOrelhaoOverlay } from './ui/orelhaoOverlay';
import { createScratchOverlay } from './ui/scratchOverlay';
import { WeaponFxKind } from './sim/weaponState';
import { requestMobileFullscreen } from './app/fullscreen';
import { createTouchControls } from './ui/touchControls';
import { createControlsHint } from './ui/controlsHint';
import { createLoadingScreen } from './ui/loadingScreen';
import type { ScreenFlowEntry } from './ui/screens/screenFlow';
import { createScreenFlow } from './ui/screens/screenFlow';
import type { RunRecord } from './meta/metaStore';
import { createMetaStore, META_STORAGE_KEY, resolveLocalStorage } from './meta/metaStore';
import { createAccount } from './net/account';
import { supabase } from './net/supabaseClient';
import { createSettingsStore } from './meta/settingsStore';
import { buildRunCeremony } from './meta/runCeremony';
import { createRunSignalReader } from './sim/runSignals';
import { COMBO_MILESTONES, createComboTracker } from './app/combo';
import {
  BOSS_KILL_FREEZE_MS,
  BOSS_KILL_SLOW_MS,
  BOSS_KILL_SLOW_SCALE,
  HEAVY_KILL_FREEZE_MS,
  createTimeFx,
} from './app/timeFx';

// Overrides por URL para o passe de estresse, sem tocar em código:
//   ?inimigos=1000  → enemies.maxAlive
//   ?spawn=50       → spawn.baseRatePerSec (enche a tela rápido)
//   ?res=540        → altura interna de render (padrão: NATIVA da janela, teto
//                     1080 — passe gráfico de 2026-11-24)
//   ?snap=1         → religa o vertex snapping PS1 (desligado por padrão desde
//                     o passe gráfico; era o contrário)
//   ?debug=1        → mostra a linha FPS/sim/render da HUD (F3 alterna na run;
//                     lido em src/ui/hud.ts)
//   ?log=1          → abre a tela de diagnóstico no boot (a tecla ' alterna; lido em
//                     src/ui/debugOverlay.ts) — o caminho do celular
// Overrides para verificação (o estado desejado entra direto, sem jogar até o
// sorteio dar o build; valem também após o restart):
//   ?melhorias=cafe,cafe,bocao → aplica melhorias por id na criação do mundo
//   ?seed=42        → semente fixa da sim (inteiro > 0): runs reproduzíveis
//   ?proposta=bico  → abre a proposta do orelhão direto na criação do mundo
//                     (ids de src/data/orelhaoOffers.ts); id inválido → Error
//   ?raspadinha=1   → abre uma raspadinha direto na criação do mundo
//   ?bau=1          → abre um baú de relíquias direto na criação do mundo
//   ?reliquias=figa,fitinha → dá relíquias por id na criação do mundo
//                     (ids de src/data/relics.ts); id inválido → Error
//   ?maestria=2000  → credita N de XP de maestria ao personagem de
//                     ?personagem= (ou à capivara) ANTES do menu; persiste
//   ?desafio=2026-12-03 → força a data do desafio do dia (menu e partida)
//   ?pos=80,-60     → nasce em (x, z) em vez do centro: conferir um canto do
//                     mapa sem atravessá-lo a pé (vale na criação e no restart)
//   ?tempo=400      → inicia world.time em N segundos: fases tardias do
//                     cronograma de spawn (e a taxa crescente) sem jogar até
//                     lá; vale na criação E no restart
// Overrides de seleção (TECH, "Verificação jogável"):
//   ?bananas=200    → credita N bananas no cofre ANTES do menu (verificação
//                     da loja sem grind; persiste como uma run que rendeu N)
//   ?liberar=1      → ignora os BLOQUEIOS de personagem e mapa nas telas (só
//                     nesta sessão; nada é gravado no cofre)
//   ?personagem=capivara|carteiro → PULA as telas de menu e inicia a partida
//                     direto com o personagem (ids de src/data/characters.ts);
//                     id inválido → Error no boot
//   ?mapa=cidade    → mapa da partida (ids jogáveis de src/data/maps.ts);
//                     só vale junto com ?personagem= — sem ele, é ignorado
//                     (as telas mandam); padrão: o primeiro mapa jogável
// Sem ?personagem=, os demais overrides ficam guardados e aplicam-se ao mundo
// criado quando o jogador chega ao jogo pelas telas (mesmo caminho de código).
// Tokens de estilo em :root ANTES de qualquer tela/overlay nascer (todos
// consomem var(--ui-*); ver src/theme/tokens.ts).
injectUiTokensOnce();

const params = new URLSearchParams(window.location.search);
const data = applyUrlOverrides(gameData, params);
validateGameData(data);
const startingUpgrades = readStartingUpgrades(params);
// Fail fast: id inválido em ?melhorias= estoura AQUI, no boot — sem ?personagem=
// o mundo só nasce depois das telas, e o erro tardio deixaria a tela preta.
for (const id of startingUpgrades) findUpgradeIndex(data, id);
// ?desafio=AAAA-MM-DD: força a data do desafio do dia (o menu mostra e joga
// o desafio daquele dia). Data inválida → Error no boot, como os demais.
const dailyDateOverride = params.get('desafio');
if (dailyDateOverride !== null && !isDateKey(dailyDateOverride)) {
  throw new Error(`data de desafio inválida em ?desafio=: ${dailyDateOverride}`);
}

// ?raspadinha=1: abre uma raspadinha na criação do mundo (teste do overlay).
const scratchOverride = params.get('raspadinha') === '1';
const chestOverride = params.get('bau') === '1';
const startingRelics = (params.get('reliquias') ?? '')
  .split(',')
  .map((id) => id.trim())
  .filter((id) => id.length > 0);
for (const id of startingRelics) {
  if (!data.relics.some((def) => def.id === id)) throw new Error(`relíquia desconhecida: ${id}`);
}

// ?proposta=: mesmo fail fast — o índice é resolvido AQUI, no boot.
const offerOverrideId = params.get('proposta');
const offerOverride =
  offerOverrideId === null ? -1 : data.orelhaoOffers.findIndex((def) => def.id === offerOverrideId);
if (offerOverrideId !== null && offerOverride < 0) {
  throw new Error(`proposta de orelhão desconhecida: ${offerOverrideId}`);
}
const seedOverride = readNumber(params, 'seed');
const startTimeOverride = readNumber(params, 'tempo');
const startPosOverride = readStartPosition(params);

const canvasOrNull = document.querySelector<HTMLCanvasElement>('#game');
const hudElementOrNull = document.querySelector<HTMLElement>('#hud');
if (!canvasOrNull || !hudElementOrNull) throw new Error('index.html sem #game ou #hud');
const canvas = canvasOrNull;
const hudElement = hudElementOrNull;

setSnapEnabled(params.get('snap') === '1');

// Contexto com a vida do APP, criado uma vez (TECH): renderer/câmera, input,
// mouse, HUD e overlays persistem entre partidas; a CENA entra por beginMatch.
const mouseLook = createMouseLook(canvas);
const input = createKeyboardInput(window);
const renderer = createRenderer(canvas, {
  // 0 = resolução nativa (padrão do passe gráfico 2026-11-24); ?res= força.
  renderHeight: readNumber(params, 'res') ?? 0,
  cameraLook: mouseLook,
  // Números de dano: preferência do jogador, aplicada na hora (lida por frame).
  showDamageNumbers: () => settings.showDamageNumbers,
});
const perf = createPerf();
const hud = createHud(hudElement);

// Tela de diagnóstico (tecla '): histórico de frames + registro de eventos. Os dois
// são alimentados sempre (custo desprezível); o painel só lê quando aberto.
const frameStats = createFrameStats();
const debugLog = createDebugLog();
const logEvent = (text: string): void => debugLog.push(text, performance.now());
logEvent(`jogo carregado · janela ${window.innerWidth}×${window.innerHeight}`);
window.addEventListener('error', (event) => logEvent(`ERRO: ${event.message}`));
window.addEventListener('unhandledrejection', (event) =>
  logEvent(`ERRO (promise): ${String(event.reason)}`),
);
document.addEventListener('visibilitychange', () =>
  logEvent(document.hidden ? 'aba foi para segundo plano' : 'aba voltou ao primeiro plano'),
);
canvas.addEventListener('webglcontextlost', () => logEvent('ERRO: contexto WebGL perdido'));
/** Frame acima disto entra no registro com o culpado (ms). */
const LONG_FRAME_MS = 50;
/** No máximo um aviso de frame longo a cada tanto (ms): rajada não varre o log. */
const LONG_FRAME_LOG_INTERVAL_MS = 500;
let lastLongFrameLogAt = Number.NEGATIVE_INFINITY;
/** Situação da partida no frame anterior: a troca vai para o registro. */
let lastPhase = '';
// Cofre de meta-progressão (bananas + talentos), vida do APP como o renderer:
// carregado uma vez do localStorage; loja compra e fim de run credita via API.
// Conta (2026-12-06): com o backend configurado, o cofre grava num storage
// que avisa a sincronização; sem ele (testes, harness) é o localStorage puro.
// Quando o save da conta substitui o local, o cofre já carregado fica velho:
// recarrega a página — no menu na hora, numa partida só ao voltar ao menu.
let reloadForCloudSave = false;
const account =
  supabase === null
    ? undefined
    : createAccount({
        client: supabase,
        base: resolveLocalStorage(),
        saveKey: META_STORAGE_KEY,
        onAdopt() {
          if (appState === 'menu') window.location.reload();
          else reloadForCloudSave = true;
        },
      });
const meta = createMetaStore(data, account?.storage ?? undefined);
// ?liberar=1: abre todo personagem e mapa nas telas, só nesta sessão.
if (params.get('liberar') === '1') meta.unlockEverything();
const bananasOverride = readNumber(params, 'bananas');
if (bananasOverride !== undefined) meta.credit(Math.floor(bananasOverride));
const masteryOverride = readNumber(params, 'maestria');
if (masteryOverride !== undefined) {
  meta.creditMasteryXp(params.get('personagem') ?? data.characters[0]!.id, masteryOverride);
}
// Vida do APP, como o renderer (TECH, "Áudio sintetizado"): o AudioContext é
// recurso finito — criado lazy no unlock(), nunca recriado por partida.
const audio = createAudio();

// Configurações do jogador (volume, sensibilidade do mouse, idioma), vida do
// APP como o cofre de meta: carregadas uma vez do localStorage. A tela
// CONFIGURAÇÕES escreve via API do cofre; quem APLICA nos donos dos efeitos é
// este módulo — no boot (valores salvos) e a cada mudança (assinatura).
const settings = createSettingsStore();
const applySettings = (): void => {
  audio.setMasterVolume(settings.volume);
  audio.setMusicVolume(settings.musicVolume);
  mouseLook.setSensitivity(settings.mouseSensitivity);
};
settings.subscribe(applySettings);
applySettings();

// Apresentação por frame (2026-12-03): sinais por diferença de estado, combo
// e efeitos de tempo. Vida do APP; todos se re-ancoram sozinhos no mundo novo.
const runSignals = createRunSignalReader();
const comboTracker = createComboTracker();
const timeFx = createTimeFx();
/** Tremor de câmera por evento (somado ao "trauma" do renderer; 0..1). */
const TRAUMA_HEAVY_KILL = 0.3;
const TRAUMA_ELITE_KILL = 0.6;
const TRAUMA_LEVEL_UP = 0.22;
const TRAUMA_COMBO_MILESTONE = 0.18;
const TRAUMA_EXPLOSION = 0.45;
const TRAUMA_WEAPON_BLAST = 0.14;

// Clique de UI: um ouvinte só para TODO botão de tela/overlay (o som é mudo
// até o áudio destravar; o próprio clique de JOGAR é o gesto que destrava).
document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.closest('button') !== null && target !== null) audio.uiClick();
});

// ---------------------------------------------------------------------------
// Máquina de estados da aplicação: 'menu' ⇄ 'match' (TECH, decidido 2026-11-17)
// Transições: startMatch (menu → loading → match) e returnToMenu (match →
// menu). 'loading' (2026-12-07) é o intervalo em que o cartaz de carregamento
// cobre a tela e a cena do mapa é montada por baixo. O world e o loop só
// existem em 'match'; quem cria/destrói o world é este módulo.
// ---------------------------------------------------------------------------
type AppState = 'menu' | 'loading' | 'match';
let appState: AppState = 'menu';
let world: World | null = null;
let selection: MatchSelection | null = null;
let loop: GameLoopHandle | null = null;
/** Desafio do dia em jogo, ou null em partida normal. */
let activeDaily: DailyChallenge | null = null;
/** Combo do último frame (só para a tela de diagnóstico). */
let debugCombo = 0;
/** Maior combo da run em curso (vai para os recordes do mapa). */
let runMaxCombo = 0;

createDebugOverlay({ log: debugLog, frames: frameStats, sections: buildDebugSections });

/** O desafio de HOJE (fuso de Brasília), ou o da data forçada por URL. */
function todaysChallenge(): DailyChallenge {
  return dailyChallengeFor(dailyDateOverride ?? brasiliaDateKey(Date.now()), data);
}

const flow = createScreenFlow((picked) => {
  // O clique de JOGAR é o gesto que destrava o autoplay (TECH, "Autoplay"):
  // o caminho normal sempre passa por aqui antes da partida.
  audio.unlock();
  startMatch(picked);
}, meta, settings, {
  describe() {
    const challenge = todaysChallenge();
    const character = data.characters.find((def) => def.id === challenge.characterId)!;
    const map = data.maps.find((def) => def.id === challenge.mapId)!;
    const best = meta.dailyBest(challenge.dateKey);
    return {
      combo: `${character.name} · ${map.name} · sem talentos`,
      best: best === null ? 'ainda sem tentativa hoje' : `melhor: ${dailyResultLine(best)}`,
    };
  },
  start() {
    audio.unlock();
    const challenge = todaysChallenge();
    startMatch({ characterId: challenge.characterId, mapId: challenge.mapId }, challenge);
  },
}, account);

const overlay = createDeathOverlay(
  () => {
    // "Jogar de novo": recria só o world, com a MESMA seleção e os mesmos
    // overrides (?melhorias/?seed valem no restart). A cena não é recriada.
    world = createStartingWorld(requireSelection());
    overlay.hide();
  },
  () => {
    // "Menu": encerra a partida e volta à SELEÇÃO DE PERSONAGEM (DECISIONS
    // 2026-11-17: re-jogar trocando de personagem é o caso comum pós-morte).
    // No desafio do dia não há personagem a trocar: volta ao início.
    returnToMenu(activeDaily !== null ? 'start' : 'character');
  },
  // Sons da cerimônia de fim de run: o overlay avisa, o áudio toca.
  { onCardReveal: () => audio.uiClick(), onAchievementReveal: () => audio.uiClick() },
);

// "Panfleto na Esquina": os callbacks releem o world atual (o restart troca o
// objeto) e checam o estado antes de agir — chamada inválida lança por
// contrato da sim, e clique + tecla podem chegar no mesmo frame.
const upgradeOverlay = createUpgradeOverlay({
  choose(optionIndex) {
    const choice = world?.upgradeChoice;
    if (world === null || choice === null || choice === undefined) return;
    if (optionIndex >= choice.options.length) return;
    chooseUpgrade(world, optionIndex);
    // Re-sincroniza já: a fila pode reabrir a escolha no mesmo instante.
    upgradeOverlay.sync(world);
    // Escolha fechou de vez (fila vazia): re-trava o ponteiro NESTE clique —
    // sem isso o jogador tinha que clicar na tela para a câmera voltar
    // (correção de 2026-11-24). Fila reaberta: a pausa segue e o lock espera.
    if (!isSimBlocked(world)) mouseLook.lock();
  },
  reroll() {
    if (world === null || world.upgradeChoice === null) return;
    if (!world.upgradeChoice.rerollAvailable) return;
    rerollChoice(world);
    upgradeOverlay.sync(world);
  },
});

// Proposta do orelhão: mesmo desenho do Panfleto (callbacks releem o world e
// checam o estado; a sim lança em chamada inválida).
const orelhaoOverlay = createOrelhaoOverlay({
  accept() {
    if (world === null || world.orelhaoOffer === null) return;
    acceptOffer(world);
    resyncDecisionOverlays(world);
  },
  decline() {
    if (world === null || world.orelhaoOffer === null) return;
    declineOffer(world);
    resyncDecisionOverlays(world);
  },
});

// Raspadinha: mesmo desenho — o resgate relê o world e checa o estado.
const scratchOverlay = createScratchOverlay(() => {
  if (world === null || world.scratchCard === null) return;
  claimScratchCard(world);
  resyncDecisionOverlays(world);
});

// Baú de relíquias: mesmo desenho — levar uma ou trocar pela raspadinha.
const relicOverlay = createRelicOverlay({
  choose(optionIndex) {
    const choice = world?.relicChoice;
    if (world === null || choice === null || choice === undefined) return;
    if (optionIndex >= choice.options.length) return;
    chooseRelic(world, optionIndex);
    resyncDecisionOverlays(world);
  },
  trade() {
    if (world === null || world.relicChoice === null) return;
    tradeChestForScratchCard(world);
    resyncDecisionOverlays(world);
  },
});

/**
 * Depois de uma decisão: reconcilia os dois overlays já (a proposta resolvida
 * pode abrir o Panfleto que esperava atrás dela) e re-trava o ponteiro se a
 * sim voltou a andar.
 */
function resyncDecisionOverlays(current: World): void {
  orelhaoOverlay.sync(current);
  relicOverlay.sync(current);
  scratchOverlay.sync(current);
  upgradeOverlay.sync(current);
  if (!isSimBlocked(current)) mouseLook.lock();
}

// Menu de pausa (Esc/P na run): congela a sim via isPaused no gameLoop e
// mostra o build. As ações releem o world atual, como os outros overlays.
// Recebe o cofre de configurações: o sub-painel CONFIGURAÇÕES da pausa usa o
// mesmo panfleto do menu, e os ajustes aplicam na hora via o assinante acima.
const pauseOverlay = createPauseOverlay({
  resume() {
    pauseOverlay.hide();
    // Mesmo conserto da escolha de melhoria: o clique em Continuar re-trava
    // o ponteiro (Esc/P têm cooldown de lock no navegador; falha é silenciosa).
    mouseLook.lock();
  },
  endRun() {
    pauseOverlay.hide();
    // Vira gameOver pelo caminho normal: o afterFrame do próximo frame mostra
    // o "Fim da run" e credita as bananas — zero código especial de saída.
    if (world !== null) abandonRun(world);
  },
  exitToMenu() {
    pauseOverlay.hide();
    // Saída direta não passa pelo overlay de morte, então fecha a conta AQUI
    // (o returnToMenu solta a referência do world e bananas/figurinhas iriam
    // junto). Só com a run ainda rodando: em gameOver o afterFrame já fechou.
    if (world !== null && world.status === 'running') meta.recordRun(buildRunRecord(world));
    returnToMenu('start');
  },
}, settings);

/**
 * Alterna a pausa — só com a run rodando e sem outro overlay por cima: na
 * escolha de melhoria a sim já está pausada, e no fim de run os botões de lá
 * mandam. Compartilhado entre Esc/P e o botão de pausa do toque (celular).
 * Devolve se agiu (o keydown só faz preventDefault quando sim).
 */
function togglePause(): boolean {
  if (appState !== 'match' || world === null) return false;
  if (world.status !== 'running' || isSimBlocked(world) || overlay.visible) return false;
  if (pauseOverlay.visible) {
    // Esc/P dentro das CONFIGURAÇÕES da pausa volta ao menu de pausa; só o
    // próximo Esc/P (já no menu) retoma o jogo.
    if (!pauseOverlay.closeSettings()) pauseOverlay.hide();
  } else {
    // Solta o ponteiro para o clique alcançar os botões da pausa.
    mouseLook.unlock();
    pauseOverlay.show(world);
  }
  return true;
}

// Obs.: com o ponteiro travado, o navegador consome o primeiro Esc para
// soltar o lock; o segundo pausa (P pausa de primeira).
window.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.code !== 'Escape' && event.code !== 'KeyP') return;
  if (togglePause()) event.preventDefault();
});

// Controles de TOQUE (celular): joystick + arrasto de câmera no canvas e
// botões de pulo/pausa na camada da HUD (somem com ela no menu). Criar sempre
// é inofensivo: os listeners filtram pointerType 'touch' e os botões só
// aparecem em (pointer: coarse). Vida do APP, como teclado e mouse.
// Dica de controles das primeiras runs (some sozinha; ver o módulo).
const controlsHint = createControlsHint(document.body);
const loadingScreen = createLoadingScreen(document.body);
const touch = createTouchControls(canvas, hudElement, {
  nudgeLook: (deltaX, deltaY) => mouseLook.nudge(deltaX, deltaY),
  togglePause: () => {
    togglePause();
  },
});

// Boot: com ?personagem= válido pula as telas (ver Overrides); senão, menu.
const characterOverride = params.get('personagem');
if (characterOverride !== null) {
  // O pulo de telas não tem gesto antes da partida: o primeiro clique/tecla
  // do jogador destrava o áudio (one-shot; unlock é idempotente e nunca lança).
  const unlockOnce = (): void => {
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('keydown', unlockOnce);
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockOnce);
  window.addEventListener('keydown', unlockOnce);
  startMatch({ characterId: characterOverride, mapId: params.get('mapa') ?? undefined });
} else {
  hudElement.hidden = true;
  flow.show();
}
dismissBootSplash();

/**
 * Arranca o splash estático do index.html (o cartaz que segura a tela enquanto
 * o JS baixa): a esta altura o menu ou o cartaz da partida já está por baixo.
 */
function dismissBootSplash(): void {
  const splash = document.getElementById('boot');
  if (splash === null) return;
  splash.classList.add('is-leaving');
  window.setTimeout(() => splash.remove(), 320);
}

/**
 * Menu → partida, em dois tempos (2026-12-07): montar a cena do mapa trava a
 * thread por um bom tempo (texturas de canvas + merge do cenário), então
 * primeiro o CARTAZ de carregamento sobe e é pintado, e só depois a montagem
 * roda por baixo dele. O cartaz sai quando a cena já desenhou.
 */
function startMatch(picked: MatchSelection, daily: DailyChallenge | null = null): void {
  if (appState !== 'menu') throw new Error(`startMatch em estado ${appState}`);
  appState = 'loading';
  // Celular: a partida ocupa a tela inteira (melhor esforço; ver o módulo).
  // Fica AQUI, síncrono: tela cheia exige estar dentro do gesto do jogador.
  requestMobileFullscreen();

  flow.hide();
  hudElement.hidden = true;
  loadingScreen.show(describeMatch(picked, daily !== null));
  // Dois quadros: o primeiro aplica o DOM, o segundo garante que o cartaz já
  // foi pintado antes de a montagem segurar a thread.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      try {
        beginMatch(picked, daily);
      } catch (error) {
        // Id inválido etc.: o cartaz não pode ficar cobrindo o erro.
        loadingScreen.hide(true);
        hudElement.hidden = false;
        if (appState === 'loading') appState = 'menu';
        throw error;
      }
      loadingScreen.hide();
    });
  });
}

/** O que o cartaz de carregamento anuncia; ids desconhecidos caem no genérico
 *  (o erro de verdade estoura no beginMatch, como sempre). */
function describeMatch(picked: MatchSelection, daily: boolean): Parameters<typeof loadingScreen.show>[0] {
  const map =
    data.maps.find((def) => def.id === picked.mapId) ?? data.maps.find((def) => def.playable);
  const character = data.characters.find((def) => def.id === picked.characterId);
  const boss = map?.boss;
  const bossType = boss !== undefined ? data.enemyTypes.find((type) => type.id === boss.typeId) : undefined;
  let bossAt: string | undefined;
  if (boss !== undefined) {
    const minutes = Math.floor(boss.atSec / 60);
    bossAt = `${minutes}:${String(Math.floor(boss.atSec % 60)).padStart(2, '0')}`;
  }
  return {
    mapName: map?.name ?? 'BRonk',
    tagline: map?.tagline,
    characterName: character?.name ?? picked.characterId,
    bossName: bossType?.name,
    bossAt,
    daily,
  };
}

function beginMatch(picked: MatchSelection, daily: DailyChallenge | null): void {
  activeDaily = daily;
  // Cena antes do world: id inválido falha aqui ou no createWorld — nos dois
  // casos é Error no boot, como manda o TECH.
  renderer.beginMatch(data, picked);
  audio.beginMatch();
  selection = picked;
  world = createStartingWorld(picked);
  hudElement.hidden = false;

  loop = startGameLoop({
    getWorld: () => requireWorld(),
    // Teclado + toque mesclados (joystick vence quando ativo; pulo é OR),
    // depois rotacionados pelo yaw da câmera — um caminho só de entrada.
    sampleInput: () => rotateFrameToCamera(touch.merge(input.sample()), mouseLook.yaw),
    draw: (currentWorld, alpha, frameDt) => renderer.draw(currentWorld, alpha, frameDt),
    perf,
    // Menu de pausa aberto: a sim congela como na escolha de melhoria. Idem
    // enquanto o cartaz de carregamento cobre a tela: o render já roda por
    // baixo (compila os shaders escondido), mas o relógio só anda à vista.
    isPaused: () => pauseOverlay.visible || loadingScreen.visible,
    // Hit-stop/câmera lenta: só a escala do tempo que entra no acumulador.
    getTimeScale: () => timeFx.scale(performance.now()),
    afterFrame: (currentWorld) => {
      // Retrato de apresentação do frame, calculado UMA vez e repartido entre
      // HUD, áudio, câmera e efeitos de tempo.
      const signals = runSignals.collect(currentWorld);
      if (signals.newWorld) {
        comboTracker.reset();
        timeFx.reset();
        runMaxCombo = 0;
      }
      const combo = comboTracker.update(signals.kills, currentWorld.time);
      debugCombo = combo.count;
      if (combo.count > runMaxCombo) runMaxCombo = combo.count;
      recordDebugFrame(currentWorld, signals, combo.milestone);
      const reduceEffects = settings.reduceEffects;
      if (!reduceEffects) {
        const now = performance.now();
        if (signals.heavyKills > 0 && timeFx.freeze(HEAVY_KILL_FREEZE_MS, now)) {
          renderer.addTrauma(TRAUMA_HEAVY_KILL);
          logEvent(`hit-stop de ${HEAVY_KILL_FREEZE_MS} ms (abate pesado) — congelamento PROPOSITAL`);
        }
        // Elite/chefe no chão: parada mais longa e um respiro em câmera lenta.
        if (signals.eliteKills > 0 || signals.bossDefeated || signals.miniBossDefeated) {
          timeFx.freeze(BOSS_KILL_FREEZE_MS, now);
          timeFx.slow(BOSS_KILL_SLOW_SCALE, BOSS_KILL_SLOW_MS, now);
          renderer.addTrauma(TRAUMA_ELITE_KILL);
          logEvent(
            `hit-stop de ${BOSS_KILL_FREEZE_MS} ms + câmera lenta de ${BOSS_KILL_SLOW_MS} ms ` +
              '(elite/chefe) — PROPOSITAL',
          );
        }
        if (signals.levelUps > 0) renderer.addTrauma(TRAUMA_LEVEL_UP);
        if (signals.explosions > 0) renderer.addTrauma(TRAUMA_EXPLOSION);
        // Rojão e coco: tremor menor que o do botijão (acontecem toda hora).
        for (const kind of signals.weaponFx) {
          if (kind === WeaponFxKind.RocketBlast || kind === WeaponFxKind.CocoImpact) {
            renderer.addTrauma(TRAUMA_WEAPON_BLAST);
            break;
          }
        }
        if (combo.milestone >= 0) renderer.addTrauma(TRAUMA_COMBO_MILESTONE);
      }
      if (signals.levelUps > 0) renderer.levelUpBurst(currentWorld);
      // Marco de combo: confete no jogador (cresce com o marco; efeito leve,
      // fica de fora só o tremor quando "reduzir efeitos" está ligado).
      if (combo.milestone >= 0) renderer.comboBurst(currentWorld, (combo.milestone + 1) / 4);
      if (signals.runEnded) timeFx.reset();

      hud.update(currentWorld, perf, { signals, combo, reduceEffects });
      controlsHint.update(currentWorld);
      // O áudio lê world.events (toc de hit, com dedup por tickCount) e os
      // sinais do frame (demais sons e a batida) — nunca consome o world.
      audio.update(currentWorld, {
        signals,
        combo: combo.count,
        comboMilestone: combo.milestone,
      });
      if (
        isSimBlocked(currentWorld) &&
        !upgradeOverlay.visible &&
        !orelhaoOverlay.visible &&
        !relicOverlay.visible &&
        !scratchOverlay.visible
      ) {
        // Solta o ponteiro para o clique alcançar o overlay de decisão; ao
        // fechar, o clique que decide re-trava (resyncDecisionOverlays).
        mouseLook.unlock();
      }
      // A proposta vence o Panfleto (a sim só abre um por vez); sincronizar
      // os dois é barato e cobre a troca de um pelo outro no mesmo frame.
      orelhaoOverlay.sync(currentWorld);
      relicOverlay.sync(currentWorld);
      scratchOverlay.sync(currentWorld);
      upgradeOverlay.sync(currentWorld);
      // Morte, desistência OU vitória: o fechamento é o mesmo.
      if (currentWorld.status !== 'running' && !overlay.visible) {
        // Solta o ponteiro para o clique alcançar os botões de fim de run.
        mouseLook.unlock();
        // Fechamento ÚNICO por run (bananas, figurinhas, estatísticas e
        // conquistas): este bloco só roda na transição para o overlay
        // (visible trava até o restart/menu trocarem o world).
        // O cofre é fotografado ANTES: a cerimônia mostra o antes → depois.
        const before = { bananas: meta.bananas, albumCopies: meta.albumCopiesArray() };
        const record = buildRunRecord(currentWorld);
        const outcome = meta.recordRun(record);
        const character = currentWorld.data.characters[currentWorld.characterIndex]!;
        overlay.show(currentWorld, {
          daily: closeDaily(currentWorld),
          newAchievements: outcome.newAchievements,
          // Causa da morte + dica, recordes do mapa, maestria e a próxima meta.
          death: buildDeathReport(currentWorld) ?? undefined,
          newRecords: outcome.newRecords,
          mastery:
            outcome.masteryXp > 0
              ? {
                  characterName: character.name,
                  xp: outcome.masteryXp,
                  levelsGained: outcome.masteryLevelsGained,
                  status: meta.masteryStatus(character.id),
                }
              : undefined,
          goals: meta.nextGoals(
            {
              kills: currentWorld.kills,
              timeSec: record.timeSec,
              level: record.level,
              died: record.died,
            },
            2,
          ),
          ceremony: buildRunCeremony(data, currentWorld, before, outcome.rewardBananas),
          instant: reduceEffects,
        });
      }
    },
  });

  appState = 'match';
  frameStats.reset();
  lastPhase = '';
  logEvent(
    `partida iniciada: ${world.data.characters[world.characterIndex]!.id} em ${world.mapId}` +
      (daily !== null ? ` (desafio ${daily.dateKey})` : ''),
  );
}

/**
 * Encerra a partida e volta às telas. `entry`: 'character' no caminho da morte
 * (re-jogar trocando de personagem é o caso comum — DECISIONS 2026-11-17);
 * 'start' no "Sair pro menu principal" da pausa (o jogador pediu o menu).
 */
function returnToMenu(entry: ScreenFlowEntry = 'character'): void {
  if (appState !== 'match') throw new Error(`returnToMenu em estado ${appState}`);

  loop?.stop();
  loop = null;
  overlay.hide();
  pauseOverlay.hide();
  controlsHint.hide();
  renderer.endMatch();
  audio.endMatch();
  // Pools da sim são arrays simples: soltar a referência basta.
  world = null;
  selection = null;
  activeDaily = null;
  hudElement.hidden = true;

  appState = 'menu';
  // O save da conta chegou durante a partida: agora dá para recarregar.
  if (reloadForCloudSave) {
    window.location.reload();
    return;
  }
  flow.show(entry);
  logEvent('partida encerrada: de volta ao menu');
}

// ---------------------------------------------------------------------------
// Tela de diagnóstico (tecla '): o que entra no registro e o que o painel mostra
// ---------------------------------------------------------------------------

/** Situação da partida numa palavra (a troca dela vai para o registro). */
function matchPhase(current: World): string {
  if (current.status !== 'running') return current.status === 'victory' ? 'vitória' : 'fim da run';
  if (pauseOverlay.visible) return 'pausado';
  if (current.orelhaoOffer !== null) return 'proposta do orelhão aberta';
  if (current.relicChoice !== null) return 'baú de relíquias aberto';
  if (current.scratchCard !== null) return 'raspadinha aberta';
  if (current.upgradeChoice !== null) return 'escolha de melhoria aberta';
  return 'rodando';
}

/** Uma vez por frame de partida: histórico de frames + eventos no registro. */
function recordDebugFrame(
  current: World,
  signals: ReturnType<typeof runSignals.collect>,
  comboMilestone: number,
): void {
  const frameMs = perf.lastFrameMs;
  frameStats.record(frameMs);
  const now = performance.now();
  if (frameMs > LONG_FRAME_MS && now - lastLongFrameLogAt >= LONG_FRAME_LOG_INTERVAL_MS) {
    lastLongFrameLogAt = now;
    // "resto" = o que sobra depois da sim e do render: GPU, navegador, coleta
    // de lixo, outra aba — tudo que NÃO é código do jogo rodando.
    const rest = Math.max(0, frameMs - perf.lastSimMs - perf.lastRenderMs);
    logEvent(
      `FRAME LONGO ${frameMs.toFixed(0)} ms (sim ${perf.lastSimMs.toFixed(1)}, ` +
        `render ${perf.lastRenderMs.toFixed(1)}, resto ${rest.toFixed(0)})`,
    );
  }

  const phase = matchPhase(current);
  if (phase !== lastPhase) {
    if (lastPhase !== '' || phase !== 'rodando') logEvent(`estado: ${phase}`);
    lastPhase = phase;
  }

  if (signals.newWorld) return;
  if (signals.levelUps > 0) logEvent(`subiu para o nível ${current.player.level}`);
  if (comboMilestone >= 0) {
    const milestone = COMBO_MILESTONES[comboMilestone]!;
    logEvent(`combo ×${milestone.at}: "${milestone.shout}"`);
  }
  for (const typeIndex of signals.cardDrops) {
    logEvent(`figurinha caiu: ${current.data.enemyTypes[typeIndex]?.name ?? typeIndex}`);
  }
  if (signals.eliteSpawns > 0) logEvent('elite chegou');
  if (signals.eliteKills > 0) logEvent('elite abatido');
  if (signals.bossArrived) logEvent('chefe chegou');
  if (signals.bossDefeated) logEvent('chefe derrotado');
  if (signals.orelhoesRinging > 0) logEvent('orelhão tocando');
  if (signals.orelhoesAnswered > 0) logEvent('orelhão atendido');
  if (signals.contractsWon > 0) logEvent('contrato do orelhão cumprido');
  if (signals.contractsLost > 0) logEvent('contrato do orelhão perdido');
  if (signals.hazardWarnings > 0) logEvent('veículo vindo (buzina)');
  if (signals.deliveryWarnings > 0) logEvent('caiu do caminhão (entrega de arma)');
  if (signals.cratesTaken > 0) logEvent('caixote pego');
  if (signals.deliveriesExpired > 0) logEvent('o povo levou os caixotes');
  if (signals.scratchCards > 0) logEvent('baú/raspadinha recolhido');
  if (signals.miniBossArrived) logEvent('mini-chefe chegou');
  if (signals.miniBossDefeated) logEvent('mini-chefe derrotado');
  if (signals.explosions > 0) logEvent('botijão explodiu');
  for (const index of signals.evolutions) {
    logEvent(`evolução formada: ${current.data.evolutions[index]?.name ?? index}`);
  }
  for (const index of signals.relics) {
    logEvent(`relíquia: ${current.data.relics[index]?.name ?? index}`);
  }
  for (const index of signals.curses) {
    logEvent(`maldição aceita: ${current.data.curses[index]?.name ?? index}`);
  }
  if (signals.runEnded) {
    logEvent(
      `run encerrada (${current.status}) aos ${current.time.toFixed(0)} s · ` +
        `${current.kills} abates · nível ${current.player.level}`,
    );
  }
}

function ms(value: number): string {
  return `${value.toFixed(2)} ms`;
}

/** Seções do painel de diagnóstico (chamado a 4 Hz, só com ele aberto). */
function buildDebugSections(): DebugSection[] {
  const info = renderer.debugInfo();
  const scene: DebugSection = {
    title: 'VÍDEO',
    side: 'right',
    rows: [
      ['placa de vídeo', info.gpu],
      ['resolução interna', `${info.width}×${info.height} (janela ${window.innerWidth}×${window.innerHeight})`],
      ['draw calls', String(info.drawCalls)],
      ['triângulos', String(info.triangles)],
      ['objetos na GPU', `${info.geometries} geometrias · ${info.textures} texturas`],
    ],
  };
  const current = world;
  if (appState !== 'match' || current === null) {
    return [
      { title: 'DESEMPENHO', rows: [['estado', 'no menu — o FPS é medido só na partida']] },
      scene,
    ];
  }

  const summary = frameStats.summary();
  const rest = Math.max(0, summary.avgMs - perf.simMs - perf.renderMs);
  const stageRows = RENDER_STAGES.map(
    (name, index) => [`  ${name}`, ms(info.stageMs[index]!)] as const,
  );
  return [
    {
      title: 'DESEMPENHO',
      rows: [
        ['FPS', `${summary.fps.toFixed(0)} (frame médio ${summary.avgMs.toFixed(1)} ms)`],
        ['pior frame', `${summary.worstMs.toFixed(0)} ms (${summary.worstFps.toFixed(0)} FPS)`],
        ['frames lentos', `${summary.slowFrames} de ${summary.count} (> 25 ms)`],
        ['gargalo', bottleneck(summary.fps, perf.simMs, perf.renderMs, rest)],
      ],
    },
    {
      title: 'CUSTO POR FRAME (média)',
      rows: [
        ['simulação', ms(perf.simMs)],
        ['render (código)', ms(perf.renderMs)],
        ...stageRows,
        ['resto (GPU/navegador)', ms(rest)],
      ],
    },
    {
      title: 'PARTIDA',
      rows: [
        ['estado', matchPhase(current)],
        ['tempo', `${current.time.toFixed(1)} s · tick ${current.tickCount}`],
        ['escala de tempo', timeScaleLabel(timeFx.scale(performance.now()))],
        ['inimigos', `${current.enemies.count} de ${current.data.enemies.maxAlive}`],
        ['orbes · cartas', `${current.orbs.count} · ${current.cards.count}`],
        ['jogador', `nível ${current.player.level} · vida ${Math.ceil(current.player.hp)}/${Math.ceil(current.stats.maxHp)}`],
        ['abates · combo', `${current.kills} · ×${debugCombo}`],
      ],
    },
    scene,
  ];
}

function timeScaleLabel(scale: number): string {
  if (scale === 0) return '0 — hit-stop (congelado de propósito)';
  if (scale < 1) return `${scale} — câmera lenta (de propósito)`;
  return '1 (normal)';
}

/**
 * Quem está segurando o FPS, em português claro. Com o FPS cheio o "resto" é
 * só o navegador esperando o próximo quadro do monitor — não é gargalo.
 */
function bottleneck(fps: number, simMs: number, renderMs: number, restMs: number): string {
  if (fps <= 0) return 'medindo…';
  if (fps >= 55) return 'nenhum (limitado pelo monitor)';
  if (restMs >= simMs && restMs >= renderMs) return 'GPU/navegador (fora do código do jogo)';
  return simMs >= renderMs ? 'simulação (lógica do jogo)' : 'render (código de desenho)';
}

function requireWorld(): World {
  if (world === null) throw new Error('world ausente com o loop rodando');
  return world;
}

function requireSelection(): MatchSelection {
  if (selection === null) throw new Error('seleção ausente com a partida ativa');
  return selection;
}

/** Fecha a conta da run lendo o world (o cofre credita e avalia conquistas). */
function buildRunRecord(currentWorld: World): RunRecord {
  return {
    characterId: currentWorld.data.characters[currentWorld.characterIndex]!.id,
    mapId: currentWorld.mapId,
    timeSec: currentWorld.time,
    level: currentWorld.player.level,
    // Morte de verdade, não desistência: a Rapidinha exige morrer.
    died: currentWorld.player.state === 'dead',
    bananasEarned: currentWorld.bananasEarned,
    killsByType: currentWorld.killsByType,
    cardsEarned: currentWorld.cardsEarned,
    won: currentWorld.status === 'victory',
    scratchCards: currentWorld.scratchCardsClaimed,
    eliteKills: currentWorld.elitesKilled,
    maxCombo: runMaxCombo,
    daily: activeDaily !== null,
  };
}

/**
 * Desafio do dia: registra a tentativa no cofre (só o melhor fica) e monta a
 * faixa da tela de fim. Fora do desafio, undefined.
 */
function closeDaily(currentWorld: World): DailyCloseout | undefined {
  const challenge = activeDaily;
  if (challenge === null) return undefined;
  const result: DailyResult = {
    timeSec: Math.floor(currentWorld.time),
    kills: currentWorld.kills,
    level: currentWorld.player.level,
    won: currentWorld.status === 'victory',
  };
  const improved = meta.recordDaily(challenge.dateKey, result);
  const best = meta.dailyBest(challenge.dateKey) ?? result;
  return {
    headline: `📅 Desafio do dia ${challenge.dateKey}${improved ? ' — novo recorde!' : ''}`,
    bestLine: `melhor: ${dailyResultLine(best)}`,
    shareText: dailyShareText(challenge, result, data),
  };
}

function createStartingWorld(matchSelection: MatchSelection): World {
  // Desafio do dia: a semente é a do dia (igual para todos) e talentos/álbum
  // entram ZERADOS — a run tem de ser a mesma em qualquer cofre.
  const daily = activeDaily;
  const simSeed = daily !== null ? daily.seed : Math.floor(seedOverride ?? newSeed());
  const freshWorld = createWorld(
    data,
    mulberry32(simSeed),
    // Talentos e álbum entram em TODA partida (inclusive no restart, que relê
    // o cofre — a run recém-fechada pode ter rendido figurinhas novas).
    // dropSeed derivado da semente da sim: com ?seed= a run inteira (drops
    // incluídos) é reproduzível, sem compartilhar o MESMO stream do RNG.
    {
      ...matchSelection,
      talentRanks: daily !== null ? data.talents.map(() => 0) : meta.talentRanksArray(),
      albumCopies: daily !== null ? data.enemyTypes.map(() => 0) : meta.albumCopiesArray(),
      // Árvore de habilidades do personagem (zerada no desafio, como os talentos).
      masterySources: daily !== null ? [] : meta.masterySources(matchSelection.characterId),
      dropSeed: (simSeed ^ 0x5eed) >>> 0,
    },
  );
  // ?tempo=: createWorld não conhece tempo de partida — tudo que depende dele
  // (taxa de spawn e fase do cronograma em enemySpawn) lê world.time, e o
  // spawnAccumulator parte de 0 como num mundo novo. Setar o relógio basta.
  if (startTimeOverride !== undefined) freshWorld.time = startTimeOverride;
  // ?pos=: só a posição do player muda (o primeiro tick já o tira de dentro
  // de um obstáculo e o prende à arena).
  if (startPosOverride !== null) {
    freshWorld.player.x = startPosOverride.x;
    freshWorld.player.z = startPosOverride.z;
    freshWorld.player.prevX = startPosOverride.x;
    freshWorld.player.prevZ = startPosOverride.z;
  }
  applyUpgradesById(freshWorld, startingUpgrades);
  grantRelicsById(freshWorld, startingRelics);
  // ?proposta=: abre como se o 1º orelhão tivesse sido atendido (recusa = 5).
  if (offerOverride >= 0) openOffer(freshWorld, offerOverride, 0, 5);
  // ?raspadinha=1: abre um cartão direto (como se um elite tivesse caído).
  else if (scratchOverride) openScratchCard(freshWorld);
  // ?bau=1: abre um baú de relíquias direto (como se um elite tivesse caído).
  else if (chestOverride) openRelicChest(freshWorld);
  return freshWorld;
}

function newSeed(): number {
  // Fora da sim a aleatoriedade é livre; dentro dela, só via Rng injetado.
  return (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
}

function readStartingUpgrades(search: URLSearchParams): string[] {
  const raw = search.get('melhorias');
  if (raw === null) return [];
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
}

function readStartPosition(search: URLSearchParams): { x: number; z: number } | null {
  const raw = search.get('pos');
  if (raw === null) return null;
  const [x, z] = raw.split(',').map(Number);
  if (x === undefined || z === undefined || !Number.isFinite(x) || !Number.isFinite(z)) {
    throw new Error(`posição inválida em ?pos= (use x,z): ${raw}`);
  }
  return { x, z };
}

function readNumber(search: URLSearchParams, key: string): number | undefined {
  const raw = search.get(key);
  if (raw === null) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function applyUrlOverrides(base: GameData, search: URLSearchParams): GameData {
  const copy = structuredClone(base);
  const maxAlive = readNumber(search, 'inimigos');
  if (maxAlive !== undefined) copy.enemies.maxAlive = Math.floor(maxAlive);
  const spawnRate = readNumber(search, 'spawn');
  if (spawnRate !== undefined) copy.spawn.baseRatePerSec = spawnRate;
  return copy;
}
