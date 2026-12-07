import * as THREE from 'three';

/**
 * Texturas "desenhadas mal" de propósito, em canvas minúsculo — o estilo do
 * jogo é o tosco assumido (ver docs/DECISIONS.md): traço torto, cores chapadas,
 * NearestFilter sem mipmap. Tudo determinístico: o visual não muda entre
 * recarregamentos.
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

export function toCrudeTexture(context: CanvasRenderingContext2D): THREE.CanvasTexture {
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

/** Asfalto com manchas, rachaduras e um chiclete. Tile pensado para 4×4 un. */
export function createAsphaltTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(64, 64);
  const rnd = makeRng(101);

  ctx.fillStyle = '#3b3b41';
  ctx.fillRect(0, 0, 64, 64);

  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#36363c' : '#404048';
    ctx.fillRect(rnd() * 64, rnd() * 64, 2 + rnd() * 6, 2 + rnd() * 5);
  }

  ctx.strokeStyle = '#2c2c31';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    let x = rnd() * 64;
    let y = rnd() * 64;
    ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      x += (rnd() - 0.5) * 18;
      y += (rnd() - 0.5) * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.fillStyle = '#4d4450';
  ctx.beginPath();
  ctx.arc(14, 46, 2.2, 0, Math.PI * 2);
  ctx.fill();

  return toCrudeTexture(ctx);
}

/** Faixa amarela de rua pintada sem capricho: cada traço sai do lugar. */
export function createRoadLineTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(8, 64);
  const rnd = makeRng(7);

  ctx.fillStyle = '#e7c53b';
  for (let y = 4; y < 60; y += 16) {
    ctx.fillRect(2 + (rnd() - 0.5) * 4, y + (rnd() - 0.5) * 3, 3 + rnd() * 2, 9 + rnd() * 3);
  }

  return toCrudeTexture(ctx);
}

/** Guia zebrada amarelo/preto com listras tortas (borda da arena). */
export function createCurbTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(32, 16);
  const rnd = makeRng(33);

  ctx.fillStyle = '#d9b23c';
  ctx.fillRect(0, 0, 32, 16);

  ctx.fillStyle = '#1c1a20';
  for (let x = -8; x < 32; x += 12) {
    const lean = 4 + rnd() * 4;
    ctx.beginPath();
    ctx.moveTo(x, 16);
    ctx.lineTo(x + lean, 0);
    ctx.lineTo(x + lean + 5, 0);
    ctx.lineTo(x + 5, 16);
    ctx.closePath();
    ctx.fill();
  }

  return toCrudeTexture(ctx);
}

/** Pelo de capivara: base marrom com rabiscos curtos (riscos de caneta). */
/**
 * Pelo da capivara de quebrada: caramelo-ferrugem (claro o bastante para não
 * sumir no asfalto). Mapeado num "loft" (u dá a volta no corpo, v vai do
 * traseiro ao peito): `body` ganha o traseiro desbotado, barriga creme, lama,
 * band-aid, cicatriz e a tatuagem torta de coração; `head` escurece rumo ao
 * focinho; `plain` é só o pelo (patas).
 */
export function createFurTexture(kind: 'plain' | 'body' | 'head' = 'plain'): THREE.CanvasTexture {
  const S = 128;
  const ctx = makeCanvas(S, S);
  const rnd = makeRng(55);

  ctx.fillStyle = '#c9772e';
  ctx.fillRect(0, 0, S, S);

  if (kind === 'body') {
    // Barriga creme (a parte de baixo do loft fica em u≈0,75).
    ctx.fillStyle = '#e2a45c';
    ctx.fillRect(S * 0.62, 0, S * 0.26, S);
    // Traseiro desbotado (v≈0 = fundo do canvas, que vira o traseiro).
    ctx.fillStyle = '#e9b46a';
    ctx.fillRect(0, S * 0.8, S, S * 0.2);
    ctx.fillStyle = '#dc9a4c';
    for (let x = 0; x < S; x += 6) ctx.fillRect(x, S * 0.76 + rnd() * 4, 4, 6);
    // Lombo mais escuro (faixa de cima, u≈0,25).
    ctx.fillStyle = '#a85a1f';
    ctx.fillRect(S * 0.2, 0, S * 0.1, S * 0.74);
  } else if (kind === 'head') {
    // Focinho escurece para a ponta (v≈1 = topo do canvas).
    ctx.fillStyle = '#b0642a';
    ctx.fillRect(0, 0, S, S * 0.3);
    ctx.fillStyle = '#8f5226';
    ctx.fillRect(0, 0, S, S * 0.16);
    // Bochecha clara embaixo.
    ctx.fillStyle = '#e2a45c';
    ctx.fillRect(S * 0.62, S * 0.3, S * 0.26, S * 0.7);
  }

  // Pelo: risquinhos tortos.
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 150; i++) {
    const pick = rnd();
    ctx.strokeStyle = pick > 0.6 ? '#b3641f' : pick > 0.25 ? '#dd8c3c' : '#a05a22';
    const x = rnd() * S;
    const y = rnd() * S;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 5, y + 3 + rnd() * 8);
    ctx.stroke();
  }

  if (kind === 'body') {
    // Lama respingada nos dois flancos, embaixo (u≈0,95 e u≈0,55).
    ctx.fillStyle = '#4a2f1c';
    for (const cx of [S * 0.97, S * 0.03, S * 0.55]) {
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(cx + (rnd() - 0.5) * 9, S * (0.2 + rnd() * 0.5), 1.5 + rnd() * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Band-aid em X no lombo esquerdo (u≈0,36).
    ctx.save();
    ctx.translate(S * 0.38, S * 0.36);
    for (const angle of [0.6, -0.7]) {
      ctx.save();
      ctx.rotate(angle);
      ctx.fillStyle = '#f3d2a8';
      ctx.fillRect(-11, -3.5, 22, 7);
      ctx.fillStyle = '#fff3df';
      ctx.fillRect(-3.5, -3.5, 7, 7);
      ctx.strokeStyle = '#8a5a3b';
      ctx.lineWidth = 1;
      ctx.strokeRect(-11, -3.5, 22, 7);
      ctx.restore();
    }
    ctx.restore();
    // Cicatriz costurada no lombo direito (u≈0,12).
    ctx.strokeStyle = '#5b2414';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(S * 0.08, S * 0.2);
    ctx.lineTo(S * 0.15, S * 0.36);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const x = S * (0.085 + i * 0.02);
      const y = S * (0.215 + i * 0.045);
      ctx.beginPath();
      ctx.moveTo(x - 4, y + 2);
      ctx.lineTo(x + 5, y - 2);
      ctx.stroke();
    }
    // Tatuagem de cadeia no flanco direito traseiro: coração torto flechado.
    ctx.save();
    ctx.translate(S * 0.1, S * 0.58);
    ctx.rotate(Math.PI / 2 - 0.25);
    ctx.scale(1.05, 1.05);
    ctx.fillStyle = '#1d2a55';
    ctx.beginPath();
    ctx.arc(-4.5, -3, 7.5, 0, Math.PI * 2);
    ctx.arc(4.5, -3, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-12.5, -1);
    ctx.lineTo(12.5, -1);
    ctx.lineTo(0, 14);
    ctx.fill();
    ctx.fillStyle = '#c9212d';
    ctx.beginPath();
    ctx.arc(-4.5, -3, 5.5, 0, Math.PI * 2);
    ctx.arc(4.5, -3, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-10, -1);
    ctx.lineTo(10, -1);
    ctx.lineTo(0, 11);
    ctx.fill();
    ctx.strokeStyle = '#1d2a55';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-14, 8);
    ctx.lineTo(14, -9);
    ctx.stroke();
    ctx.restore();
  }

  return toCrudeTexture(ctx);
}

/** Corrente de camelô: elos alternados de "ouro" ao longo do u. */
export function createGoldChainTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(64, 8);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ffd23a' : '#b97a08';
    ctx.fillRect(i * 4, 0, 4, 8);
  }
  ctx.fillStyle = '#fff3a0';
  ctx.fillRect(0, 2, 64, 2);
  return toCrudeTexture(ctx);
}

/** Pingente do cordão: medalhão de "ouro" com um cifrão torto. */
export function createMedalTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(32, 32);
  ctx.fillStyle = '#ffcf2e';
  ctx.fillRect(0, 0, 32, 32);
  ctx.strokeStyle = '#a86a00';
  ctx.lineWidth = 3;
  ctx.strokeRect(2.5, 2.5, 27, 27);
  ctx.fillStyle = '#7a4a00';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(16, 17);
  ctx.rotate(-0.15);
  ctx.fillText('$', 0, 0);
  ctx.restore();
  return toCrudeTexture(ctx);
}

/** Topete descolorido ("nevou"): platinado com a raiz escura aparecendo. */
export function createBleachedHairTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(16, 32);
  const rnd = makeRng(77);
  ctx.fillStyle = '#fff6b8';
  ctx.fillRect(0, 0, 16, 32);
  ctx.fillStyle = '#f2d75c';
  for (let i = 0; i < 14; i++) ctx.fillRect(rnd() * 16, rnd() * 22, 1.5, 4 + rnd() * 6);
  // Raiz por fazer (v≈0 = base do cone = fundo do canvas).
  ctx.fillStyle = '#8a4d1d';
  ctx.fillRect(0, 25, 16, 7);
  ctx.fillStyle = '#c98a3a';
  for (let x = 0; x < 16; x += 3) ctx.fillRect(x, 22 + rnd() * 3, 2, 4);
  return toCrudeTexture(ctx);
}

/**
 * Envelope mal desenhado (carta do carteiro): papel amarelado, borda tracejada
 * torta, selo quadrado, linhas de "endereço" rabiscadas e o V da aba atrás.
 */
export function createEnvelopeTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(64, 48);
  const rnd = makeRng(2211);

  ctx.fillStyle = '#f3ead1';
  ctx.fillRect(0, 0, 64, 48);

  // Borda "aérea" tracejada vermelha/azul, cada traço fora do lugar.
  for (let x = 2; x < 62; x += 7) {
    ctx.fillStyle = (x / 7) % 2 === 0 ? '#cf3f36' : '#3a5ba8';
    ctx.fillRect(x + (rnd() - 0.5) * 2, 1 + (rnd() - 0.5) * 2, 4, 3);
    ctx.fillRect(x + (rnd() - 0.5) * 2, 44 + (rnd() - 0.5) * 2, 4, 3);
  }

  // Aba do envelope: V torto.
  ctx.strokeStyle = '#c9b98f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(3, 6);
  ctx.lineTo(33 + (rnd() - 0.5) * 6, 26 + (rnd() - 0.5) * 4);
  ctx.lineTo(61, 6);
  ctx.stroke();

  // Selo colado torto no canto, com rabisco dentro.
  ctx.save();
  ctx.translate(50, 12);
  ctx.rotate(0.12);
  ctx.fillStyle = '#d9842e';
  ctx.fillRect(-6, -6, 12, 12);
  ctx.strokeStyle = '#fff3b0';
  ctx.lineWidth = 1;
  ctx.strokeRect(-4.5, -4.5, 9, 9);
  ctx.restore();

  // Linhas de endereço: riscos que não dizem nada.
  ctx.strokeStyle = '#4a4238';
  ctx.lineWidth = 1;
  for (let line = 0; line < 3; line++) {
    const y = 28 + line * 5 + (rnd() - 0.5) * 2;
    ctx.beginPath();
    ctx.moveTo(8, y);
    ctx.lineTo(8 + 20 + rnd() * 18, y + (rnd() - 0.5) * 2);
    ctx.stroke();
  }

  return toCrudeTexture(ctx);
}

/**
 * Fumaça de churrasco: cinza encardido com blobs mais claros e mais escuros,
 * como nuvem rabiscada de giz — vai nos tufos da nuvem do churrasqueiro.
 */
export function createSmokeTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(32, 32);
  const rnd = makeRng(606);

  ctx.fillStyle = '#9b958e';
  ctx.fillRect(0, 0, 32, 32);

  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#aba49b' : '#847e77';
    ctx.beginPath();
    ctx.arc(rnd() * 32, rnd() * 32, 2 + rnd() * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Riscos de "cheirinho de churrasco" subindo.
  ctx.strokeStyle = '#b8b2a8';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const x = 4 + rnd() * 24;
    const y = 8 + rnd() * 18;
    ctx.beginPath();
    ctx.moveTo(x, y + 5);
    ctx.quadraticCurveTo(x + 3, y + 2, x, y);
    ctx.stroke();
  }

  return toCrudeTexture(ctx);
}

/**
 * Terra batida de feira: marrom pisoteado com manchas, riscos de vassoura e
 * restos de feira (folha de couve, casca de fruta). Tile pensado para 4×4 un,
 * como o asfalto.
 */
export function createDirtGroundTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(64, 64);
  const rnd = makeRng(1119);

  ctx.fillStyle = '#8a6a44';
  ctx.fillRect(0, 0, 64, 64);

  // Manchas de terra mais seca/mais úmida.
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#7e5f3c' : '#96754d';
    ctx.fillRect(rnd() * 64, rnd() * 64, 3 + rnd() * 7, 2 + rnd() * 6);
  }

  // Riscos de vassoura/pisoteio: traços curtos meio paralelos.
  ctx.strokeStyle = '#6f5334';
  ctx.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    const x = rnd() * 64;
    const y = rnd() * 64;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 6 + rnd() * 8, y + (rnd() - 0.5) * 4);
    ctx.stroke();
  }

  // Restos de feira: uma folha de couve e uma casca de banana pisadas.
  ctx.fillStyle = 'rgba(90, 128, 62, 0.7)';
  ctx.beginPath();
  ctx.arc(46, 18, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(214, 177, 62, 0.7)';
  ctx.fillRect(12, 50, 7, 3);

  return toCrudeTexture(ctx);
}

const AWNING_PALETTE = ['#cf3f36', '#3a5ba8', '#d9a62e', '#4e8a52'];

export const AWNING_VARIANTS = AWNING_PALETTE.length;

/**
 * Lona de barraca de feira: listras verticais cor/branco pintadas sem
 * capricho (cada listra sai do prumo), com encardido de poeira na barra.
 */
export function createAwningTexture(variant: number): THREE.CanvasTexture {
  const ctx = makeCanvas(64, 48);
  const rnd = makeRng(2026 + variant * 31);

  ctx.fillStyle = '#efe8d8';
  ctx.fillRect(0, 0, 64, 48);

  ctx.fillStyle = AWNING_PALETTE[variant % AWNING_PALETTE.length]!;
  for (let x = 0; x < 64; x += 16) {
    const lean = (rnd() - 0.5) * 5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 8, 0);
    ctx.lineTo(x + 8 + lean, 48);
    ctx.lineTo(x + lean, 48);
    ctx.closePath();
    ctx.fill();
  }

  // Barra encardida de poeira da rua.
  ctx.fillStyle = 'rgba(70, 58, 40, 0.3)';
  for (let i = 0; i < 8; i++) {
    ctx.fillRect(rnd() * 64, 40 + rnd() * 8, 4 + rnd() * 7, 2 + rnd() * 3);
  }

  return toCrudeTexture(ctx);
}

/**
 * Caixote de feira: tábuas de madeira tortas com frestas escuras e nós —
 * vira a mureta da borda da arena da feira.
 */
export function createCrateTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(32, 16);
  const rnd = makeRng(808);

  ctx.fillStyle = '#b08954';
  ctx.fillRect(0, 0, 32, 16);

  // Tábuas horizontais com frestas tortas.
  ctx.strokeStyle = '#6e5231';
  ctx.lineWidth = 1;
  for (const y of [5, 11]) {
    ctx.beginPath();
    ctx.moveTo(0, y + (rnd() - 0.5) * 2);
    ctx.lineTo(32, y + (rnd() - 0.5) * 2);
    ctx.stroke();
  }
  // Ripas verticais das pontas e um nó de madeira.
  ctx.fillStyle = '#9a7646';
  ctx.fillRect(1, 0, 3, 16);
  ctx.fillRect(28, 0, 3, 16);
  ctx.fillStyle = '#5c431f';
  ctx.beginPath();
  ctx.arc(14 + rnd() * 6, 6 + rnd() * 5, 1.4, 0, Math.PI * 2);
  ctx.fill();

  return toCrudeTexture(ctx);
}

const BUILDING_PALETTE = ['#4f7ca8', '#d9b23c', '#c97b8e', '#6a9a6d'];

export const BUILDING_VARIANTS = BUILDING_PALETTE.length;

/** Fachada de prédio: janelas desalinhadas (algumas acesas) e porta fora do eixo. */
export function createBuildingTexture(variant: number): THREE.CanvasTexture {
  const ctx = makeCanvas(48, 64);
  const rnd = makeRng(900 + variant * 17);

  ctx.fillStyle = BUILDING_PALETTE[variant % BUILDING_PALETTE.length]!;
  ctx.fillRect(0, 0, 48, 64);

  // Platibanda torta.
  ctx.fillStyle = 'rgba(20, 18, 24, 0.35)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(48, 0);
  ctx.lineTo(48, 5 + rnd() * 3);
  ctx.lineTo(0, 3 + rnd() * 3);
  ctx.closePath();
  ctx.fill();

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) {
      ctx.fillStyle = rnd() > 0.72 ? '#ffd96b' : '#22242c';
      ctx.fillRect(
        6 + col * 14 + (rnd() - 0.5) * 4,
        11 + row * 12 + (rnd() - 0.5) * 3,
        7 + (rnd() - 0.5) * 2,
        6 + (rnd() - 0.5) * 2,
      );
    }
  }

  ctx.fillStyle = '#2b2430';
  ctx.fillRect(20 + (rnd() - 0.5) * 6, 56, 9, 8);

  return toCrudeTexture(ctx);
}

/**
 * Chão do Rio: grama de morro rala com terra aparecendo e trilhas pisoteadas.
 * Tile pensado para 4×4 un, como o asfalto e a terra batida.
 */
export function createMorroGroundTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(64, 64);
  const rnd = makeRng(2111);

  ctx.fillStyle = '#5a7a3e';
  ctx.fillRect(0, 0, 64, 64);

  // Manchas de grama mais seca/mais viva.
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#4e6c36' : '#6a8a48';
    ctx.fillRect(rnd() * 64, rnd() * 64, 3 + rnd() * 7, 2 + rnd() * 6);
  }

  // Terra aparecendo onde o morro foi mais pisado.
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#8a6a44' : '#7e5f3c';
    ctx.fillRect(rnd() * 64, rnd() * 64, 4 + rnd() * 8, 3 + rnd() * 5);
  }

  // Tufos de capim: tracinhos verticais tortos.
  ctx.strokeStyle = '#3f5c2c';
  ctx.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    const x = rnd() * 64;
    const y = rnd() * 64;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rnd() - 0.5) * 3, y - 3 - rnd() * 3);
    ctx.stroke();
  }

  return toCrudeTexture(ctx);
}

/**
 * Calçadão de Copacabana: a onda de pedra portuguesa preto-e-branco, pintada
 * sem capricho (ondas fora de fase e grossura irregular). Repete no eixo X.
 */
export function createCalcadaoTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(64, 64);
  const rnd = makeRng(1565);

  ctx.fillStyle = '#e8e2d2';
  ctx.fillRect(0, 0, 64, 64);

  // Duas ondas pretas atravessando o tile (período = largura: o tile emenda).
  ctx.strokeStyle = '#2a2824';
  for (const phase of [10, 42]) {
    ctx.lineWidth = 9 + rnd() * 3;
    ctx.beginPath();
    for (let x = 0; x <= 64; x += 4) {
      const y = phase + Math.sin((x / 64) * Math.PI * 2) * 11;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Juntas das pedrinhas: pontilhado claro por cima de tudo.
  ctx.fillStyle = 'rgba(255, 252, 240, 0.25)';
  for (let i = 0; i < 70; i++) {
    ctx.fillRect(rnd() * 64, rnd() * 64, 1.5, 1.5);
  }

  return toCrudeTexture(ctx);
}

/** Areia de praia clara com conchinhas e pontinhos de sujeira de feriadão. */
export function createSandTexture(): THREE.CanvasTexture {
  const ctx = makeCanvas(64, 64);
  const rnd = makeRng(1904);

  ctx.fillStyle = '#d9c38c';
  ctx.fillRect(0, 0, 64, 64);

  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = rnd() > 0.5 ? '#cdb77f' : '#e4d09c';
    ctx.fillRect(rnd() * 64, rnd() * 64, 2 + rnd() * 6, 2 + rnd() * 4);
  }

  // Pontinhos: conchas, biscoito caído e marcas de pé.
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = rnd() > 0.7 ? '#f0e8d4' : '#b89f6a';
    ctx.fillRect(rnd() * 64, rnd() * 64, 1.5, 1.5);
  }

  return toCrudeTexture(ctx);
}

const FAVELA_PALETTE = ['#c05c4a', '#4e8a52', '#3a5ba8', '#d9a62e', '#b05a8a', '#50a8a0'];

export const FAVELA_VARIANTS = FAVELA_PALETTE.length;

/**
 * Casinha de morro: parede colorida com janelinha torta e marca de reboco —
 * o casario empilhado do Rio (variante = cor da parede).
 */
export function createFavelaTexture(variant: number): THREE.CanvasTexture {
  const ctx = makeCanvas(32, 32);
  const rnd = makeRng(1808 + variant * 47);

  ctx.fillStyle = FAVELA_PALETTE[variant % FAVELA_PALETTE.length]!;
  ctx.fillRect(0, 0, 32, 32);

  // Reboco faltando: manchas de tijolo/cimento cru.
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(146, 94, 66, 0.55)' : 'rgba(150, 150, 140, 0.45)';
    ctx.fillRect(rnd() * 32, rnd() * 32, 4 + rnd() * 7, 3 + rnd() * 5);
  }

  // Janelinha torta (escura) com batente branco caindo de um lado.
  const wx = 8 + rnd() * 12;
  const wy = 8 + rnd() * 10;
  ctx.fillStyle = '#f0ead8';
  ctx.fillRect(wx - 1.5, wy - 1.5, 11, 10);
  ctx.fillStyle = '#241f28';
  ctx.fillRect(wx + (rnd() - 0.5) * 2, wy, 8, 7);

  return toCrudeTexture(ctx);
}
