/**
 * Constantes de regra que valem para todo mapa e personagem (não variam por
 * linha de tabela). Os sistemas da simulação só leem daqui: número de jogo
 * não mora dentro de sistema.
 */

// ——— Pulo ————————————————————————————————————————————————————————————————

/** Velocidade inicial do pulo (u/s). Ápice = SPEED²/(2·GRAVITY) ≈ 2,1 u. */
export const JUMP_SPEED = 9;
/** Gravidade do pulo (u/s²). */
export const JUMP_GRAVITY = 19;
/**
 * Altura (u) acima da qual o player passou "por cima" dos inimigos: o dano de
 * contato não acerta (contactDamage). Abaixo disso — subindo ou aterrissando —
 * o contato vale: pular não é invulnerabilidade, é janela de voo.
 */
export const JUMP_CLEAR_HEIGHT = 0.8;

// ——— Orelhões: onde o aparelho nasce ————————————————————————————————————

/** Distância mínima do player no spawn: o orelhão nunca nasce em cima dele. */
export const ORELHAO_MIN_SPAWN_DISTANCE = 20;
/** Tentativas de posição antes de aceitar a última (RNG próprio: barato). */
export const ORELHAO_MAX_PLACEMENT_ATTEMPTS = 8;
/** Margem da borda da arena (u): o aparelho nasce em área confortável. */
export const ORELHAO_EDGE_MARGIN = 6;
/** Folga do aparelho em relação ao cenário sólido (u). */
export const ORELHAO_CLEARANCE = 1.5;

// ——— Santinhos: onde nascem —————————————————————————————————————————————

/** Folga (u) entre o santinho e o cenário sólido. */
export const SHRINE_CLEARANCE = 2;
/** Margem da borda da arena (u) para o santinho. */
export const SHRINE_EDGE_MARGIN = 6;
/**
 * Quanto do próprio setor do círculo o santinho pode se deslocar (0 = todos
 * igualmente espaçados; 1 = setor inteiro, podendo encostar no vizinho).
 */
export const SHRINE_SECTOR_JITTER = 0.6;

// ——— Sinais de apresentação —————————————————————————————————————————————

/** XP mínimo do tipo para o abate contar como "pesado" (os tanques dão 6–7). */
export const HEAVY_KILL_XP = 6;
