/**
 * Overrides por URL, lidos UMA vez no boot (sem tocar em código):
 *
 *   ?inimigos=1000  → enemies.maxAlive
 *   ?spawn=50       → spawn.baseRatePerSec (enche a tela rápido)
 *   ?res=540        → altura interna de render (padrão: NATIVA da janela, teto
 *                     1080 — passe gráfico de 2026-11-24)
 *   ?snap=1         → religa o vertex snapping PS1 (desligado por padrão desde
 *                     o passe gráfico; era o contrário)
 *   ?debug=1        → mostra a linha FPS/sim/render da HUD (F3 alterna na run;
 *                     lido em src/ui/hud.ts)
 *   ?log=1          → abre a tela de diagnóstico no boot (a tecla ' alterna; lido em
 *                     src/ui/debugOverlay.ts) — o caminho do celular
 *
 * Overrides para verificação (o estado desejado entra direto, sem jogar até o
 * sorteio dar o build; valem também após o restart):
 *   ?melhorias=cafe,cafe,bocao → aplica melhorias por id na criação do mundo
 *   ?seed=42        → semente fixa da sim (inteiro > 0): runs reproduzíveis
 *   ?proposta=bico  → abre a proposta do orelhão direto na criação do mundo
 *                     (ids de src/data/orelhaoOffers.ts); id inválido → Error
 *   ?raspadinha=1   → abre uma raspadinha direto na criação do mundo
 *   ?bau=1          → abre um baú de relíquias direto na criação do mundo
 *   ?reliquias=figa,fitinha → dá relíquias por id na criação do mundo
 *                     (ids de src/data/relics.ts); id inválido → Error
 *   ?maestria=2000  → credita N de XP de maestria ao personagem de
 *                     ?personagem= (ou à capivara) ANTES do menu; persiste
 *   ?pos=80,-60     → nasce em (x, z) em vez do centro: conferir um canto do
 *                     mapa sem atravessá-lo a pé (vale na criação e no restart)
 *   ?tempo=400      → inicia world.time em N segundos: fases tardias do
 *                     cronograma de spawn (e a taxa crescente) sem jogar até
 *                     lá; vale na criação E no restart
 *
 * Overrides de seleção (TECH, "Verificação jogável"):
 *   ?bananas=200    → credita N bananas no cofre ANTES do menu (verificação
 *                     da loja sem grind; persiste como uma run que rendeu N)
 *   ?liberar=1      → ignora os BLOQUEIOS de personagem e mapa nas telas (só
 *                     nesta sessão; nada é gravado no cofre)
 *   ?personagem=capivara|carteiro → PULA as telas de menu e inicia a partida
 *                     direto com o personagem (ids de src/data/characters.ts);
 *                     id inválido → Error no boot
 *   ?mapa=cidade    → mapa da partida (ids jogáveis de src/data/maps.ts);
 *                     só vale junto com ?personagem= — sem ele, é ignorado
 *                     (as telas mandam); padrão: o primeiro mapa jogável
 *
 * Sem ?personagem=, os demais overrides ficam guardados e aplicam-se ao mundo
 * criado quando o jogador chega ao jogo pelas telas (mesmo caminho de código).
 *
 * Fail fast: id inválido (melhoria, relíquia, proposta) e posição malformada
 * estouram AQUI, no boot — sem ?personagem= o mundo só nasce depois das telas,
 * e o erro tardio deixaria a tela preta.
 */
import type { GameData } from '../data/tables';
import { openOffer } from '../sim/orelhaoOffer';
import { grantRelicsById, openRelicChest } from '../sim/relics';
import { openScratchCard } from '../sim/scratchCard';
import { applyUpgradesById, findUpgradeIndex } from '../sim/upgrades';
import type { World } from '../sim/world';

/** Bananas que a recusa da proposta aberta por `?proposta=` paga. */
const OFFER_OVERRIDE_DECLINE_REWARD = 5;

/** Overrides que valem em TODO mundo criado na sessão (inclusive no restart). */
export interface RunOverrides {
  /** `?melhorias=`: ids aplicados na criação do mundo. */
  startingUpgrades: string[];
  /** `?reliquias=`: ids dados na criação do mundo. */
  startingRelics: string[];
  /** `?proposta=`: índice em `data.orelhaoOffers`, ou -1 sem override. */
  offerIndex: number;
  /** `?raspadinha=1`. */
  openScratchCard: boolean;
  /** `?bau=1`. */
  openRelicChest: boolean;
  /** `?seed=`: semente fixa da sim. */
  seed: number | undefined;
  /** `?tempo=`: world.time inicial (s). */
  startTime: number | undefined;
  /** `?pos=x,z`: posição inicial do jogador. */
  startPosition: { x: number; z: number } | null;
}

/** Número > 0 de um parâmetro da URL; ausente, não numérico ou ≤ 0 → undefined. */
export function readNumber(search: URLSearchParams, key: string): number | undefined {
  const raw = search.get(key);
  if (raw === null) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** Lista de ids separados por vírgula (`a, b,,c` → `['a','b','c']`); ausente → `[]`. */
function readIdList(search: URLSearchParams, key: string): string[] {
  return (search.get(key) ?? '')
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

/** Cópia das tabelas com `?inimigos=` e `?spawn=` aplicados (a base não muda). */
export function applyUrlOverrides(base: GameData, search: URLSearchParams): GameData {
  const copy = structuredClone(base);
  const maxAlive = readNumber(search, 'inimigos');
  if (maxAlive !== undefined) copy.enemies.maxAlive = Math.floor(maxAlive);
  const spawnRate = readNumber(search, 'spawn');
  if (spawnRate !== undefined) copy.spawn.baseRatePerSec = spawnRate;
  return copy;
}

/** Lê e VALIDA os overrides de mundo contra as tabelas já com overrides. */
export function readRunOverrides(data: GameData, search: URLSearchParams): RunOverrides {
  const startingUpgrades = readIdList(search, 'melhorias');
  for (const id of startingUpgrades) findUpgradeIndex(data, id);

  const startingRelics = readIdList(search, 'reliquias');
  for (const id of startingRelics) {
    if (!data.relics.some((def) => def.id === id)) throw new Error(`relíquia desconhecida: ${id}`);
  }

  const offerId = search.get('proposta');
  const offerIndex =
    offerId === null ? -1 : data.orelhaoOffers.findIndex((def) => def.id === offerId);
  if (offerId !== null && offerIndex < 0) {
    throw new Error(`proposta de orelhão desconhecida: ${offerId}`);
  }

  return {
    startingUpgrades,
    startingRelics,
    offerIndex,
    openScratchCard: search.get('raspadinha') === '1',
    openRelicChest: search.get('bau') === '1',
    seed: readNumber(search, 'seed'),
    startTime: readNumber(search, 'tempo'),
    startPosition: readStartPosition(search),
  };
}

/** Aplica os overrides a um mundo recém-criado (criação e restart). */
export function applyRunOverrides(world: World, overrides: RunOverrides): void {
  // ?tempo=: createWorld não conhece tempo de partida — tudo que depende dele
  // (taxa de spawn e fase do cronograma em enemySpawn) lê world.time, e o
  // spawnAccumulator parte de 0 como num mundo novo. Setar o relógio basta.
  if (overrides.startTime !== undefined) world.time = overrides.startTime;
  // ?pos=: só a posição do player muda (o primeiro tick já o tira de dentro
  // de um obstáculo e o prende à arena).
  const position = overrides.startPosition;
  if (position !== null) {
    world.player.x = position.x;
    world.player.z = position.z;
    world.player.prevX = position.x;
    world.player.prevZ = position.z;
  }
  applyUpgradesById(world, overrides.startingUpgrades);
  grantRelicsById(world, overrides.startingRelics);
  // ?proposta=: abre como se o 1º orelhão tivesse sido atendido.
  if (overrides.offerIndex >= 0) {
    openOffer(world, overrides.offerIndex, 0, OFFER_OVERRIDE_DECLINE_REWARD);
  }
  // ?raspadinha=1: abre um cartão direto (como se um elite tivesse caído).
  else if (overrides.openScratchCard) openScratchCard(world);
  // ?bau=1: abre um baú de relíquias direto (como se um elite tivesse caído).
  else if (overrides.openRelicChest) openRelicChest(world);
}
