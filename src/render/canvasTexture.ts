import * as THREE from 'three';

/**
 * Infraestrutura das texturas desenhadas em canvas: gerador determinístico,
 * criação do contexto 2D e conversão para textura do Three.js. O CONTEÚDO
 * (o que cada textura desenha) mora em jankTextures / worldTextures /
 * playerTextures / enemyTextures*; aqui só o encanamento comum.
 */

/** RNG próprio (LCG) para o desenho das texturas: fora da sim, mas estável. */
export function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

export function makeCanvas(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('não foi possível criar o contexto 2d de textura');
  return context;
}

// Definida pelo renderer antes de as texturas serem criadas: a anisotropia é
// o que mantém chão/faixas nítidos em ângulo rasante mesmo com mipmaps.
let textureAnisotropy = 1;

export function setCrudeTextureAnisotropy(value: number): void {
  textureAnisotropy = Math.max(1, value);
}

/**
 * Banho de encardido (direção "Brasil de rua", 2026-12-09): toda textura
 * pintada à mão leva uma demão rala de poeira marrom antes de virar textura —
 * é o que tira o berrante de desenho animado de TUDO de uma vez, sem repintar
 * arquivo por arquivo. `source-atop` só tinge o que já foi pintado: o que é
 * transparente (poça de dendê, faixa de rua) continua transparente.
 */
const GRIME_WASH = 'rgba(74, 58, 36, 0.18)';

function washWithGrime(context: CanvasRenderingContext2D): void {
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-atop';
  context.fillStyle = GRIME_WASH;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  context.restore();
}

export function toCrudeTexture(context: CanvasRenderingContext2D): THREE.CanvasTexture {
  washWithGrime(context);
  const texture = new THREE.CanvasTexture(context.canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // Linear na magnificação (passe gráfico 2026-11-24, era Nearest): o traço
  // torto continua, mas sem o degrau de pixel de perto. Na minificação,
  // mipmap linear + anisotropia: sem mipmap a textura "ferve" ao longe; sem
  // anisotropia ela borra em ângulo rasante.
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = textureAnisotropy;
  return texture;
}

/**
 * Textura de canvas "crua": só o espaço de cor, com os filtros padrão do
 * Three.js e SEM anisotropia. É a das partículas e halos (sprites pequenos,
 * sempre de frente). `srgb = false` deixa o espaço de cor padrão (a sombra de
 * contato é só alfa e nasceu assim).
 */
export function toPlainTexture(context: CanvasRenderingContext2D, srgb = true): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(context.canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Parada de um gradiente: posição em [0, 1] e cor CSS. */
export type GradientStop = readonly [offset: number, color: string];

/**
 * Canvas quadrado `size`×`size` preenchido com um gradiente radial do centro
 * à borda. Devolve o contexto para quem ainda vai desenhar por cima.
 */
export function paintRadialGradient(size: number, stops: readonly GradientStop[]): CanvasRenderingContext2D {
  const context = makeCanvas(size, size);
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) gradient.addColorStop(offset, color);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return context;
}
