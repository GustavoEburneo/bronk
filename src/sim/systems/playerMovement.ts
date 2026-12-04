import type { World } from '../world';
import type { InputFrame } from '../tick';
import { pushOutOfObstacles, pushed } from '../obstacles';

/** Velocidade inicial do pulo (u/s). Ápice = SPEED²/(2·GRAVITY) ≈ 2,1 u. */
export const JUMP_SPEED = 9;
/** Gravidade do pulo (u/s²). */
const JUMP_GRAVITY = 19;
/**
 * Altura (u) acima da qual o player passou "por cima" dos inimigos: o dano de
 * contato não acerta (contactDamage). Abaixo disso — subindo ou aterrissando —
 * o contato vale: pular não é invulnerabilidade, é janela de voo.
 */
export const JUMP_CLEAR_HEIGHT = 0.8;

export function updatePlayerMovement(world: World, input: InputFrame, dt: number): void {
  const { player } = world;

  let moveX = input.moveX;
  let moveZ = input.moveZ;
  const length = Math.hypot(moveX, moveZ);
  // Entrada é apresentação: pode chegar fora do círculo unitário. Diagonal não acelera.
  if (length > 1) {
    moveX /= length;
    moveZ /= length;
  }

  // ESQUIVA (2026-12-03): arrancada curta com invulnerabilidade. Dispara na
  // direção do movimento (parado: para onde o player olha), trava a direção
  // até o fim e só volta depois da recarga (`stats.dashCooldown`). Sem a
  // entrada `dash`, nada aqui muda um bit do movimento de antes.
  const dash = world.data.dash;
  if (player.dashCooldown > 0) player.dashCooldown -= dt;
  if (input.dash === true && player.dashTimer <= 0 && player.dashCooldown <= 0) {
    if (length > 0) {
      const inputLength = Math.hypot(moveX, moveZ);
      player.dashDirX = moveX / inputLength;
      player.dashDirZ = moveZ / inputLength;
    } else {
      player.dashDirX = player.facingX;
      player.dashDirZ = player.facingZ;
    }
    player.dashTimer = dash.durationSec;
    player.dashCooldown = world.stats.dashCooldown;
    player.dashCount++;
    if (player.invulnTimer < dash.iFramesSec) player.invulnTimer = dash.iFramesSec;
  }

  if (player.dashTimer > 0) {
    player.dashTimer -= dt;
    player.x += player.dashDirX * dash.speed * dt;
    player.z += player.dashDirZ * dash.speed * dt;
    player.facingX = player.dashDirX;
    player.facingZ = player.dashDirZ;
  } else if (length > 0) {
    player.x += moveX * world.stats.moveSpeed * dt;
    player.z += moveZ * world.stats.moveSpeed * dt;
    const facingLength = Math.hypot(moveX, moveZ);
    player.facingX = moveX / facingLength;
    player.facingZ = moveZ / facingLength;
  }

  // Cenário sólido (2026-12-03): prédio, árvore, lago… empurram para fora.
  // Antes do clamp da arena, que tem a palavra final. O pulo não passa por
  // cima: são altos demais.
  if (pushOutOfObstacles(world.obstacles, player.x, player.z, world.stats.playerRadius)) {
    player.x = pushed.x;
    player.z = pushed.z;
  }

  const limit = world.arenaHalfSize - world.stats.playerRadius;
  if (player.x > limit) player.x = limit;
  if (player.x < -limit) player.x = -limit;
  if (player.z > limit) player.z = limit;
  if (player.z < -limit) player.z = -limit;

  // Pulo (2026-11-24, da sim — esquiva o contato lá no alto): segurar a tecla
  // dá pulinhos contínuos (novo impulso só APOIADO); a queda integra sempre.
  if (input.jump === true && player.jumpOffset === 0 && player.jumpVelocity <= 0) {
    player.jumpVelocity = JUMP_SPEED;
  }
  if (player.jumpOffset > 0 || player.jumpVelocity > 0) {
    player.jumpVelocity -= JUMP_GRAVITY * dt;
    player.jumpOffset += player.jumpVelocity * dt;
    if (player.jumpOffset <= 0) {
      player.jumpOffset = 0;
      player.jumpVelocity = 0;
    }
  }
}
