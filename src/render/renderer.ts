import * as THREE from 'three';
import type { GameData } from '../data/tables';
import type { MatchSelection, World } from '../sim/world';
import { createArena, createFeiraArena, createRioArena } from './arena';
import type { GroundHeightFn } from './terrain';
import { groundHeightForMap } from './terrain';
import type { EnemyInstances } from './enemyInstances';
import { createEnemyInstances } from './enemyInstances';
import type { OrbInstances } from './orbInstances';
import { createOrbInstances } from './orbInstances';
import type { CardInstances } from './cardInstances';
import { createCardInstances } from './cardInstances';
import type { PlayerView } from './playerView';
import { createPlayerView } from './playerView';
import type { DamageNumbers } from './damageNumbers';
import { createDamageNumbers } from './damageNumbers';
import type { HitSparks } from './hitSparks';
import { createHitSparks } from './hitSparks';
import type { OrelhaoView } from './orelhaoView';
import { createOrelhaoView } from './orelhaoView';
import type { PickupView } from './pickupView';
import { createPickupView } from './pickupView';
import type { HazardView } from './hazardView';
import { createHazardView } from './hazardView';
import type { DeliveryView } from './deliveryView';
import { createDeliveryView } from './deliveryView';
import type { WorldObjectsView } from './worldObjectsView';
import { createWorldObjectsView } from './worldObjectsView';
import type { FollowCamera } from './followCamera';
import { createFollowCamera } from './followCamera';
import type { CameraLook } from '../app/mouseLook';
import { SKY_CLOUDS_NAME, createSky, skyForMap } from './sky';
import type { BlobShadows } from './blobShadows';
import { createBlobShadows } from './blobShadows';
import type { JuiceFx } from './juiceFx';
import { createJuiceFx } from './juiceFx';
import type { WeaponView } from './weaponView';
import { createWeaponView } from './weaponView';
import { setSnapResolution } from './retro';
import { setCrudeTextureAnisotropy } from './jankTextures';
import { batchStaticScenery } from './staticBatch';
import type { MapProp } from '../data/mapProps';

/** Janela do screen shake de dano sofrido, em ticks (~0,23 s a 60 Hz). */
const SHAKE_TICKS = 14;
/** Deslocamento máximo da câmera no tranco (u). */
const SHAKE_AMPLITUDE = 0.16;
/**
 * "Trauma" de câmera (2026-12-03): tremor genérico pedido pela apresentação
 * (abate pesado, level-up, chefe). Acumula até 1, decai linear por segundo e
 * o deslocamento usa o QUADRADO — pancadas pequenas quase não mexem, as
 * grandes sacodem. Relógio de FRAME (segue na pausa, como as partículas).
 */
const TRAUMA_DECAY_PER_SECOND = 2.2;
const TRAUMA_AMPLITUDE = 0.32;
/** Giro das nuvens em volta do céu (rad/s): uma volta a cada ~9 minutos. */
const CLOUD_DRIFT = 0.012;
/**
 * Piso de altura da luz direcional (componente Y da direção normalizada): o
 * sol do céu pode estar rasante (entardecer da cidade), mas a LUZ nos bonecos
 * não desce disso — contraluz total apagaria a leitura da horda.
 */
const MIN_LIGHT_ELEVATION = 0.62;

export interface RendererOptions {
  /**
   * Altura interna de render em pixels (largura segue o aspecto da janela).
   * 0 = NATIVA (altura da janela, teto 1080) — padrão desde o passe gráfico
   * de 2026-11-24; um valor > 0 força a altura (override ?res=, usado na
   * medição de estresse com ?res=270 e ?res=540).
   */
  renderHeight: number;
  /** Orientação da câmera, lida a cada frame (controlada pelo mouse). */
  cameraLook: CameraLook;
  /** Números de dano ligados? Lido a cada frame do cofre de configurações. */
  showDamageNumbers(): boolean;
}

/**
 * Etapas do draw cronometradas para a tela de diagnóstico (tecla '), na ordem em
 * que rodam. A última é a chamada do three: só o lado JS (montar e enviar os
 * comandos) — o tempo que a GPU leva para desenhar NÃO aparece aqui, e sim
 * como "resto" do frame na tela de diagnóstico.
 */
export const RENDER_STAGES = [
  'jogador',
  'inimigos',
  'sombras',
  'orbes e cartas',
  'faíscas',
  'câmera',
  'partículas',
  'números e rótulos',
  'envio p/ GPU (three)',
] as const;

/** Retrato do render para a tela de diagnóstico. Objeto REUSADO a cada leitura. */
export interface RenderDebugInfo {
  /** Placa de vídeo informada pelo navegador ('?' se ele esconder). */
  gpu: string;
  /** Resolução interna de render (o CSS estica até a janela). */
  width: number;
  height: number;
  /** Do último frame desenhado. */
  drawCalls: number;
  triangles: number;
  /** Objetos vivos na GPU (sobe sem parar = vazamento). */
  geometries: number;
  textures: number;
  /** Média móvel em ms de cada etapa de `RENDER_STAGES`. */
  stageMs: Float64Array;
}

export interface GameRenderer {
  /**
   * Monta a cena da partida: arena do mapa escolhido, instâncias de inimigos/
   * orbes, vista do personagem escolhido e cartas (só quando a habilidade usa).
   * Chamar com partida já montada é bug do chamador.
   */
  beginMatch(data: GameData, selection: MatchSelection): void;
  /**
   * Desfaz TUDO que a cena da partida alocou (geometrias, materiais, texturas)
   * — ver risco "vazamento de GPU" no TECH. Loga renderer.info.memory para
   * conferência: deve voltar ao valor pós-boot.
   */
  endMatch(): void;
  /** Exige cena montada (beginMatch). */
  draw(world: World, alpha: number, frameDt: number): void;
  /** Soma tremor de câmera (0..1). Sem cena montada é no-op. */
  addTrauma(amount: number): void;
  /** Anel + faíscas + confete de level-up no jogador. Sem cena é no-op. */
  levelUpBurst(world: World): void;
  /** Festa de marco de combo no jogador (`intensity` 0..1). Sem cena é no-op. */
  comboBurst(world: World, intensity: number): void;
  /** Leitura para a tela de diagnóstico (barata; não toca na cena). */
  debugInfo(): RenderDebugInfo;
  dispose(): void;
}

/** Tudo que vive só durante uma partida (criado em beginMatch, solto em endMatch). */
interface MatchScene {
  root: THREE.Group;
  enemies: EnemyInstances;
  orbs: OrbInstances;
  /** Só existe quando o personagem equipado usa cartas. */
  cards: CardInstances | null;
  player: PlayerView;
  /** Relevo do mapa: o draw o usa para a altura do chão sob o player. */
  ground: GroundHeightFn;
  /** Céu do mapa (domo + sol + nuvens): segue a câmera no XZ a cada draw. */
  sky: THREE.Group;
  /** Grupo das nuvens dentro do céu (gira devagar a cada draw). */
  clouds: THREE.Object3D | null;
  /** Sombras de bolinha sob jogador e inimigos. */
  shadows: BlobShadows;
  /** Poeira, poof, confete, brilhos e partículas de ambiente. */
  juice: JuiceFx;
  weapons: WeaponView;
  /** Números de dano + vinheta (camada DOM; removida no endMatch). */
  damage: DamageNumbers;
  /** Faíscas de hit + explosão/anel de morte (partículas instanciadas). */
  sparks: HitSparks;
  /** Orelhões (aparelho na cena + rótulo DOM de requisito). */
  orelhoes: OrelhaoView;
  pickups: PickupView;
  hazard: HazardView;
  delivery: DeliveryView;
  /** Botijões e santinhos: nascem no 1º frame de cada mundo (posições são do world). */
  objects: WorldObjectsView | null;
  objectsWorld: World | null;
  objectsRoot: THREE.Group;
  followCamera: FollowCamera;
}

/**
 * Contexto de render com a vida do APP: o WebGLRenderer, a câmera e o resize
 * são criados UMA vez (evita churn de contexto WebGL por partida — TECH). A
 * cena de cada partida entra e sai por beginMatch/endMatch.
 */
export function createRenderer(canvas: HTMLCanvasElement, options: RendererOptions): GameRenderer {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    // Antialias ligado (passe gráfico 2026-11-24): com a resolução interna
    // nativa, a serrilha deixou de ser estilo e virou ruído.
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  // Tone mapping fílmico: segura o estouro do flash de hit (cores > 1) e dá
  // profundidade às cores chapadas — parte do passe "mais realista".
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = false;
  // Antes de criar arena/vistas: as texturas leem este valor ao nascer.
  setCrudeTextureAnisotropy(renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  // Cor de fundo e da névoa trocadas POR MAPA no beginMatch, sempre para a cor
  // do HORIZONTE do céu do mapa (sky.ts): o cenário some fundindo no céu.
  const background = new THREE.Color(0x14121a);
  scene.background = background;
  // Névoa de AMBIENTE, não de cortina (2026-11-24, era 38..70): a vista
  // alcança longe — morros, cartões-postais e o cenário inteiro à vista; o
  // anel de spawn (24..32 u) sempre esteve dentro da vista limpa mesmo.
  const fog = new THREE.Fog(0x14121a, 60, 170);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(
    90,
    window.innerWidth / window.innerHeight,
    0.5,
    400,
  );

  const hemisphere = new THREE.HemisphereLight(0xcfd8ff, 0x403429, 1.1);
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.6);
  sun.position.set(12, 20, 6);
  scene.add(hemisphere, sun);
  const lightDirection = new THREE.Vector3();

  let match: MatchScene | null = null;

  // Tela de toque (celular/tablet): teto de altura interna menor — a GPU de
  // celular não segura 1080p com antialias, e no tamanho físico da tela a
  // nitidez extra não aparece. ?res= segue mandando em qualquer aparelho.
  const maxRenderHeight = window.matchMedia('(pointer: coarse)').matches ? 720 : 1080;

  const applySize = (): void => {
    // Sem override: resolução nativa da janela (teto acima — o custo além
    // dele não compra nitidez perceptível no estilo do jogo).
    const targetHeight =
      options.renderHeight > 0 ? options.renderHeight : Math.min(window.innerHeight, maxRenderHeight);
    const height = Math.max(90, Math.round(targetHeight));
    const width = Math.max(160, Math.round((window.innerWidth / window.innerHeight) * height));
    // updateStyle=false: o CSS mantém o canvas em tela cheia e faz o upscale.
    renderer.setSize(width, height, false);
    setSnapResolution(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  applySize();
  window.addEventListener('resize', applySize);

  function beginMatch(data: GameData, selection: MatchSelection): void {
    if (match !== null) {
      throw new Error('beginMatch com cena de partida já montada — faltou endMatch');
    }

    // Mesmas regras de resolução do createWorld; validar aqui também dá erro
    // claro no boot mesmo se a ordem de chamada mudar.
    const character = data.characters.find((def) => def.id === selection.characterId);
    if (character === undefined) {
      throw new Error(`personagem desconhecido no render: ${selection.characterId}`);
    }
    const map =
      selection.mapId === undefined
        ? data.maps.find((def) => def.playable)
        : data.maps.find((def) => def.id === selection.mapId);
    if (map === undefined || !map.playable) {
      throw new Error(`mapa inválido no render: ${selection.mapId ?? '(nenhum jogável)'}`);
    }

    const root = new THREE.Group();
    // Relevo do mapa (apresentação — ver render/terrain.ts): a MESMA função
    // deforma o chão e assenta player, inimigos, orbes, cartas e câmera.
    const ground = groundHeightForMap(map.id);
    // Cenário inteiro (chão, bordas, anel externo e recheio) refundido em
    // poucos lotes por célula do mapa — ver staticBatch.ts.
    const arena = batchStaticScenery(
      createMapArena(map.id, map.arena.halfSize, ground, map.props ?? []),
    );
    const enemies = createEnemyInstances(data, ground);
    const orbs = createOrbInstances(data, ground);
    const cards = character.ability.kind === 'cartas' ? createCardInstances(ground) : null;
    const player = createPlayerView(character, ground);
    // Por partida: zera o amortecimento (a câmera nasce em cima do spawn).
    // O relevo entra para a colisão câmera×morro.
    const followCamera = createFollowCamera(camera, ground);

    // Céu do mapa: o domo segue a câmera (draw); névoa e fundo casam com o
    // horizonte dele — sem isso o cenário sumiria contra uma cor estranha.
    const skyDef = skyForMap(map.id);
    const sky = createSky(skyDef);
    background.setHex(skyDef.horizon);
    fog.color.setHex(skyDef.horizon);
    // Luz da hora do dia do mapa (sky.ts): direção do sol do céu, com piso de
    // altura para os bonecos nunca ficarem em contraluz total.
    sun.color.setHex(skyDef.light.sun);
    sun.intensity = skyDef.light.sunIntensity;
    lightDirection.set(...skyDef.sunDirection).normalize();
    if (lightDirection.y < MIN_LIGHT_ELEVATION) {
      lightDirection.y = MIN_LIGHT_ELEVATION;
      lightDirection.normalize();
    }
    sun.position.copy(lightDirection).multiplyScalar(30);
    hemisphere.color.setHex(skyDef.light.skyTint);
    hemisphere.groundColor.setHex(skyDef.light.groundTint);
    hemisphere.intensity = skyDef.light.hemisphereIntensity;

    const shadows = createBlobShadows(data, ground, -lightDirection.x, -lightDirection.z);
    const juice = createJuiceFx(map.id, ground);

    root.add(arena, sky, shadows.mesh, player.group);
    for (const orbMesh of orbs.meshes) root.add(orbMesh);
    // Um InstancedMesh por TIPO de inimigo (TECH, "Render: um InstancedMesh POR TIPO").
    for (const enemyMesh of enemies.meshes) root.add(enemyMesh);
    if (cards !== null) root.add(cards.mesh);
    scene.add(root);

    const orelhoes = createOrelhaoView(data.orelhoes.killRequirements.length, ground);
    root.add(orelhoes.group);
    const pickups = createPickupView(ground);
    root.add(pickups.group);
    const hazard = createHazardView(ground);
    root.add(hazard.group);
    const delivery = createDeliveryView(ground);
    root.add(delivery.group);
    const weapons = createWeaponView(ground);
    root.add(weapons.group);

    const sparks = createHitSparks(ground);
    for (const sparkMesh of sparks.meshes) root.add(sparkMesh);
    for (const juiceMesh of juice.meshes) root.add(juiceMesh);

    match = {
      root,
      enemies,
      orbs,
      cards,
      player,
      ground,
      sky,
      clouds: sky.getObjectByName(SKY_CLOUDS_NAME) ?? null,
      shadows,
      juice,
      weapons,
      damage: createDamageNumbers(ground),
      sparks,
      orelhoes,
      pickups,
      hazard,
      delivery,
      objects: null,
      objectsWorld: null,
      objectsRoot: root,
      followCamera,
    };
  }

  function endMatch(): void {
    if (match === null) {
      throw new Error('endMatch sem cena de partida montada');
    }
    scene.remove(match.root);
    disposeHierarchy(match.root);
    match.damage.dispose();
    match.orelhoes.dispose();
    match.delivery.dispose();
    match = null;
    // Conferência do risco "vazamento de GPU" (TECH): deve voltar ao pós-boot.
    console.log(
      `[render] endMatch — renderer.info.memory: geometries=${renderer.info.memory.geometries} ` +
        `textures=${renderer.info.memory.textures}`,
    );
  }

  let trauma = 0;
  let traumaClock = 0;

  // Diagnóstico (tecla '): cronômetro por etapa do draw. Um performance.now() por
  // etapa (~9 por frame) custa microssegundos — fica sempre ligado.
  const debug: RenderDebugInfo = {
    gpu: readGpuName(renderer),
    width: 0,
    height: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    stageMs: new Float64Array(RENDER_STAGES.length),
  };
  let stageStart = 0;
  let stageIndex = 0;
  /** Fecha a etapa corrente (média móvel, mesma suavização do perf). */
  const endStage = (): void => {
    const now = performance.now();
    debug.stageMs[stageIndex] =
      debug.stageMs[stageIndex]! + (now - stageStart - debug.stageMs[stageIndex]!) * 0.05;
    stageIndex++;
    stageStart = now;
  };

  return {
    beginMatch,
    endMatch,
    addTrauma(amount: number): void {
      if (match === null) return;
      trauma = Math.min(1, trauma + Math.max(0, amount));
    },
    levelUpBurst(world: World): void {
      if (match === null) return;
      match.sparks.levelUp(world.player.x, world.player.z);
      match.juice.levelUp(world.player.x, world.player.z);
    },
    comboBurst(world: World, intensity: number): void {
      if (match === null) return;
      match.juice.celebrate(world.player.x, world.player.z, intensity);
    },
    draw(world: World, alpha: number, frameDt: number): void {
      if (match === null) {
        throw new Error('draw sem cena de partida — beginMatch não foi chamado');
      }
      // O pulo agora é estado da SIM (player.jumpOffset): o playerView já o
      // soma à altura do chão; o render não tem física própria.
      stageIndex = 0;
      stageStart = performance.now();
      match.player.update(world, alpha, frameDt);
      endStage();
      match.enemies.update(world, alpha);
      endStage();
      match.shadows.update(world, alpha, match.player.group.position.x, match.player.group.position.z);
      endStage();
      match.orbs.update(world, alpha);
      match.cards?.update(world, alpha, frameDt);
      match.weapons.update(world, alpha, frameDt);
      endStage();
      match.sparks.update(world, frameDt);
      endStage();
      match.followCamera.update(
        match.player.group.position.x,
        // Altura do CHÃO sob o player (sem o pulo: a câmera não quica junto).
        match.ground(match.player.group.position.x, match.player.group.position.z),
        match.player.group.position.z,
        options.cameraLook.yaw,
        options.cameraLook.pitch,
        frameDt,
        world.obstacles,
      );
      endStage();
      // Depois do followCamera: os billboards usam a orientação desta câmera.
      match.juice.update(world, camera, frameDt);
      endStage();
      // Screen shake ao SOFRER dano (2026-11-26): tranco translacional curto
      // DEPOIS do followCamera (lookAt já orientou a câmera; deslocar a posição
      // agora não re-mira). Deriva do estado da sim (lastHitTick/time): congela
      // com a pausa e re-ancora sozinho no restart. Decai quadrático na mesma
      // janela curta; fases dessincronizadas evitam vaivém diagonal uniforme.
      const sinceHit = world.tickCount - world.player.lastHitTick;
      if (world.player.lastHitTick >= 0 && sinceHit < SHAKE_TICKS) {
        const decay = 1 - sinceHit / SHAKE_TICKS;
        const strength = SHAKE_AMPLITUDE * decay * decay;
        const t = world.time * 66;
        camera.position.x += Math.sin(t * 1.1) * strength;
        camera.position.y += Math.sin(t * 1.7 + 1.3) * strength * 0.7;
        camera.position.z += Math.cos(t * 1.3 + 2.1) * strength;
      }
      if (trauma > 0) {
        traumaClock += frameDt;
        const strength = TRAUMA_AMPLITUDE * trauma * trauma;
        const t = traumaClock * 61;
        camera.position.x += Math.sin(t * 1.3) * strength;
        camera.position.y += Math.sin(t * 1.9 + 0.7) * strength * 0.6;
        camera.position.z += Math.cos(t * 1.1 + 1.9) * strength;
        trauma = Math.max(0, trauma - TRAUMA_DECAY_PER_SECOND * frameDt);
      }
      // O céu segue a câmera no plano: o domo (raio 150 < far 400) envolve a
      // vista em qualquer canto do mapa, de qualquer tamanho de arena.
      match.sky.position.set(camera.position.x, 0, camera.position.z);
      if (match.clouds !== null) match.clouds.rotation.y += CLOUD_DRIFT * frameDt;
      match.damage.update(world, camera, options.showDamageNumbers());
      match.orelhoes.update(world, camera);
      // Botijões e santinhos dependem do WORLD (posições sorteadas na
      // criação): recriados quando o mundo troca (restart), não por partida.
      if (match.objectsWorld !== world) {
        if (match.objects !== null) {
          match.objectsRoot.remove(match.objects.group);
          disposeHierarchy(match.objects.group);
        }
        match.objects = createWorldObjectsView(world, match.ground);
        match.objectsWorld = world;
        match.objectsRoot.add(match.objects.group);
      }
      match.objects?.update(world);
      match.pickups.update(world);
      match.hazard.update(world, alpha);
      match.delivery.update(world, camera, alpha);
      endStage();
      renderer.render(scene, camera);
      endStage();
    },
    debugInfo(): RenderDebugInfo {
      debug.width = renderer.domElement.width;
      debug.height = renderer.domElement.height;
      // info.render zera a cada render(): aqui são os números do último frame.
      debug.drawCalls = renderer.info.render.calls;
      debug.triangles = renderer.info.render.triangles;
      debug.geometries = renderer.info.memory.geometries;
      debug.textures = renderer.info.memory.textures;
      return debug;
    },
    dispose(): void {
      if (match !== null) endMatch();
      window.removeEventListener('resize', applySize);
      renderer.dispose();
    },
  };
}

/**
 * Nome da placa de vídeo. "SwiftShader", "llvmpipe" ou "Basic Render Driver"
 * aqui significam render por SOFTWARE (aceleração de hardware desligada ou
 * driver ausente) — a causa mais comum de FPS baixo sem culpa do jogo.
 */
function readGpuName(renderer: THREE.WebGLRenderer): string {
  try {
    const gl = renderer.getContext();
    const extension = gl.getExtension('WEBGL_debug_renderer_info');
    const name: unknown = gl.getParameter(
      extension !== null ? extension.UNMASKED_RENDERER_WEBGL : gl.RENDERER,
    );
    return typeof name === 'string' && name.length > 0 ? name : '?';
  } catch {
    return '?';
  }
}

/**
 * Cenário por id de mapa (mesmo padrão do createEnemyTypeModel: mapa novo =
 * ramo novo aqui; mapa jogável sem cenário é erro claro no boot, nunca rua
 * de cidade silenciosa no lugar errado).
 */
function createMapArena(
  mapId: string,
  halfSize: number,
  ground: GroundHeightFn,
  props: readonly MapProp[],
): THREE.Group {
  switch (mapId) {
    case 'cidade':
      return createArena(halfSize, ground, props);
    case 'feira':
      return createFeiraArena(halfSize, ground, props);
    case 'rio':
      return createRioArena(halfSize, ground, props);
    default:
      throw new Error(`mapa sem cenário: ${mapId}`);
  }
}

/**
 * Libera geometria, materiais e texturas de toda a hierarquia da partida.
 * dispose() em three é idempotente: recursos compartilhados entre meshes
 * (materiais da capivara, fachadas dos prédios) podem ser liberados mais de
 * uma vez sem efeito colateral.
 */
function disposeHierarchy(root: THREE.Object3D): void {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const map = (material as THREE.MeshLambertMaterial).map;
      if (map !== null && map !== undefined) map.dispose();
      material.dispose();
    }
    // InstancedMesh guarda buffers próprios (instanceMatrix) fora da geometria.
    if ((mesh as unknown as THREE.InstancedMesh).isInstancedMesh) {
      (mesh as unknown as THREE.InstancedMesh).dispose();
    }
  });
}
