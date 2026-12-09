// Fontes da UI, EMBARCADAS via fontsource (o Vite empacota os woff2, zero CDN
// em runtime). Tema "lambe-lambe de mercadinho" (2026-12-06): corpo em Barlow
// Condensed (500/600) e TODO peso 700 em Bangers, a letra de cartaz — o
// mapeamento vive em theme/cartaz.css.
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import './theme/cartaz.css';
import { injectUiTokensOnce } from './theme/tokens';
import { gameData } from './data/tables';
import { validateGameData } from './data/validate';
import type { MatchSelection, World } from './sim/world';
import { abandonRun, createWorld, isSimBlocked } from './sim/world';
import { mulberry32 } from './sim/rng';
import { createRunSignalReader } from './sim/runSignals';
import { createComboTracker } from './app/combo';
import { createDebugLog } from './app/debugLog';
import { createDecisionOverlays } from './app/decisionOverlays';
import { createFrameStats } from './app/frameStats';
import { requestMobileFullscreen } from './app/fullscreen';
import type { GameLoopHandle } from './app/gameLoop';
import { startGameLoop } from './app/gameLoop';
import { applyImpactFx } from './app/impactFx';
import { createKeyboardInput, rotateFrameToCamera } from './app/input';
import { createMatchDiagnostics } from './app/matchDiagnostics';
import { createMouseLook } from './app/mouseLook';
import { createPerf } from './app/perf';
import { buildRunRecord, closeOutRun } from './app/runCloseout';
import { createTimeFx } from './app/timeFx';
import { applyRunOverrides, applyUrlOverrides, readNumber, readRunOverrides } from './app/urlOverrides';
import { renderEnemyPortraits } from './render/enemyPortraits';
import { createRenderer } from './render/renderer';
import { setSnapEnabled } from './render/retro';
import { createAudio } from './audio/audio';
import { createMetaStore, META_STORAGE_KEY } from './meta/metaStore';
import { createSettingsStore } from './meta/settingsStore';
import { resolveLocalStorage } from './meta/storage';
import { createAccount } from './net/account';
import { supabase } from './net/supabaseClient';
import { createControlsHint } from './ui/controlsHint';
import { createDeathOverlay } from './ui/deathOverlay';
import { createDebugOverlay } from './ui/debugOverlay';
import { hasModifier } from './ui/dom';
import { formatRunTime } from './ui/format';
import { createHud } from './ui/hud';
import type { LoadingInfo } from './ui/loadingScreen';
import { createLoadingScreen } from './ui/loadingScreen';
import { createPauseOverlay } from './ui/pauseOverlay';
import type { ScreenFlowEntry } from './ui/screens/screenFlow';
import { createScreenFlow } from './ui/screens/screenFlow';
import { createTouchControls } from './ui/touchControls';

// Tokens de estilo em :root ANTES de qualquer tela/overlay nascer (todos
// consomem var(--ui-*); ver src/theme/tokens.ts).
injectUiTokensOnce();

// Overrides por URL: a lista completa está em src/app/urlOverrides.ts.
const params = new URLSearchParams(window.location.search);
const data = applyUrlOverrides(gameData, params);
validateGameData(data);
/** Sal que deriva a semente dos drops da semente da sim (streams separados). */
const DROP_SEED_SALT = 0x5eed;

// Overrides de mundo (?melhorias, ?seed, ?pos…): lidos e validados no boot.
const runOverrides = readRunOverrides(data, params);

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
// Cofre de meta-progressão (bananas + talentos), vida do APP como o renderer:
// carregado uma vez do localStorage; loja compra e fim de run credita via API.
// Conta (2026-12-06): com o backend configurado, o cofre grava num storage
// que avisa a sincronização; sem ele (testes, harness) é o localStorage puro.
// Quando o save da conta substitui o local, o cofre já carregado fica velho:
// recarrega a página — no menu na hora, numa partida só ao voltar ao menu.
let reloadForCloudSave = false;
/** Teto da espera pela sessão no boot, antes de abrir o menu mesmo assim. */
const BOOT_SESSION_WAIT_MS = 2500;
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
const impactFxDeps = {
  timeFx,
  addTrauma: (amount: number): void => renderer.addTrauma(amount),
  logEvent,
};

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
/** Combo do último frame (só para a tela de diagnóstico). */
let debugCombo = 0;
/** Maior combo da run em curso (vai para os recordes do mapa). */
let runMaxCombo = 0;

const diagnostics = createMatchDiagnostics({
  perf,
  frameStats,
  logEvent,
  renderInfo: () => renderer.debugInfo(),
  getMatchWorld: () => (appState === 'match' ? world : null),
  isPaused: () => pauseOverlay.visible,
  timeScale: () => timeFx.scale(performance.now()),
  comboCount: () => debugCombo,
});
createDebugOverlay({ log: debugLog, frames: frameStats, sections: diagnostics.buildSections });

// Retratos do álbum: os modelos da horda fotografados UMA vez, na primeira
// visita ao álbum (não pesa no boot); a UI recebe só a URL de cada um.
let enemyPortraits: Map<string, string> | null = null;
const enemyPortrait = (enemyTypeId: string): string | null => {
  enemyPortraits ??= renderEnemyPortraits(gameData.enemyTypes);
  return enemyPortraits.get(enemyTypeId) ?? null;
};

const flow = createScreenFlow((picked) => {
  // O clique de JOGAR é o gesto que destrava o autoplay (TECH, "Autoplay"):
  // o caminho normal sempre passa por aqui antes da partida.
  audio.unlock();
  startMatch(picked);
}, meta, settings, account, enemyPortrait);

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
    returnToMenu('character');
  },
  // Sons da cerimônia de fim de run: o overlay avisa, o áudio toca.
  { onCardReveal: () => audio.uiClick(), onAchievementReveal: () => audio.uiClick() },
);

// Overlays de decisão (Panfleto, orelhão, raspadinha, baú): ver o módulo.
const decisionOverlays = createDecisionOverlays({
  getWorld: () => world,
  lockPointer: () => mouseLook.lock(),
});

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
    if (world !== null && world.status === 'running') {
      meta.recordRun(buildRunRecord(world, runMaxCombo));
    }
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
  if (event.repeat || hasModifier(event)) return;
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
  dismissBootSplash();
} else {
  hudElement.hidden = true;
  const openMenu = (): void => {
    flow.show();
    dismissBootSplash();
  };
  if (account === undefined) {
    openMenu();
  } else {
    // Sem sessão o menu abre na tela de conta: espera o cliente restaurar a
    // sessão guardada (o cartaz do boot segura a tela) para não mandar ao
    // login quem já está logado. O teto cobre rede lenta na renovação.
    const sessionWait = new Promise<void>((resolve) => window.setTimeout(resolve, BOOT_SESSION_WAIT_MS));
    void Promise.race([account.ready, sessionWait]).then(openMenu);
  }
}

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
function startMatch(picked: MatchSelection): void {
  if (appState !== 'menu') throw new Error(`startMatch em estado ${appState}`);
  appState = 'loading';
  // Celular: a partida ocupa a tela inteira (melhor esforço; ver o módulo).
  // Fica AQUI, síncrono: tela cheia exige estar dentro do gesto do jogador.
  requestMobileFullscreen();

  flow.hide();
  hudElement.hidden = true;
  loadingScreen.show(describeMatch(picked));
  // Dois quadros: o primeiro aplica o DOM, o segundo garante que o cartaz já
  // foi pintado antes de a montagem segurar a thread.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      try {
        beginMatch(picked);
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
function describeMatch(picked: MatchSelection): LoadingInfo {
  const map =
    data.maps.find((def) => def.id === picked.mapId) ?? data.maps.find((def) => def.playable);
  const character = data.characters.find((def) => def.id === picked.characterId);
  const boss = map?.boss;
  const bossType = boss !== undefined ? data.enemyTypes.find((type) => type.id === boss.typeId) : undefined;
  const bossAt = boss !== undefined ? formatRunTime(boss.atSec) : undefined;
  return {
    mapName: map?.name ?? 'BRonk',
    tagline: map?.tagline,
    characterName: character?.name ?? picked.characterId,
    bossName: bossType?.name,
    bossAt,
  };
}

function beginMatch(picked: MatchSelection): void {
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
      diagnostics.recordFrame(currentWorld, signals, combo.milestone);
      const reduceEffects = settings.reduceEffects;
      if (!reduceEffects) applyImpactFx(impactFxDeps, signals, combo.milestone);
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
      if (isSimBlocked(currentWorld) && !decisionOverlays.anyVisible) {
        // Solta o ponteiro para o clique alcançar o overlay de decisão; ao
        // fechar, o clique que decide re-trava (ver decisionOverlays).
        mouseLook.unlock();
      }
      decisionOverlays.sync(currentWorld);
      // Morte, desistência OU vitória: o fechamento é o mesmo.
      if (currentWorld.status !== 'running' && !overlay.visible) {
        // Solta o ponteiro para o clique alcançar os botões de fim de run.
        mouseLook.unlock();
        // Fechamento ÚNICO por run: este bloco só roda na transição para o
        // overlay (visible trava até o restart/menu trocarem o world).
        overlay.show(
          currentWorld,
          closeOutRun(data, meta, currentWorld, runMaxCombo, reduceEffects),
        );
      }
    },
  });

  appState = 'match';
  diagnostics.beginMatch();
  logEvent(`partida iniciada: ${world.data.characters[world.characterIndex]!.id} em ${world.mapId}`);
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

function requireWorld(): World {
  if (world === null) throw new Error('world ausente com o loop rodando');
  return world;
}

function requireSelection(): MatchSelection {
  if (selection === null) throw new Error('seleção ausente com a partida ativa');
  return selection;
}

function createStartingWorld(matchSelection: MatchSelection): World {
  const simSeed = Math.floor(runOverrides.seed ?? newSeed());
  const freshWorld = createWorld(
    data,
    mulberry32(simSeed),
    // Talentos e álbum entram em TODA partida (inclusive no restart, que relê
    // o cofre — a run recém-fechada pode ter rendido figurinhas novas).
    // dropSeed derivado da semente da sim: com ?seed= a run inteira (drops
    // incluídos) é reproduzível, sem compartilhar o MESMO stream do RNG.
    {
      ...matchSelection,
      talentRanks: meta.talentRanksArray(),
      albumCopies: meta.albumCopiesArray(),
      // Árvore de habilidades do personagem.
      masterySources: meta.masterySources(matchSelection.characterId),
      dropSeed: (simSeed ^ DROP_SEED_SALT) >>> 0,
    },
  );
  applyRunOverrides(freshWorld, runOverrides);
  return freshWorld;
}

function newSeed(): number {
  // Fora da sim a aleatoriedade é livre; dentro dela, só via Rng injetado.
  return (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
}
