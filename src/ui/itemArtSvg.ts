/**
 * Montador dos ícones: junta o desenho da tabela com o selo da categoria e
 * gera o SVG (duas camadas — cor deslocada + contorno tremido), com cache por
 * `categoria:id`. Regras de estilo: ver `itemArt.ts`.
 */
import { ALIAS, ART } from './itemArtData';
import type { Art, Backdrop } from './itemArtPaths';
import { INK, OUTLINE, n, p } from './itemArtPaths';

// --- Categorias (o selo de fundo diz O QUE o item é) -----------------------

export type ArtCategory =
  | 'passiva'
  | 'arma'
  | 'reliquia'
  | 'fusao'
  | 'maldicao'
  | 'proposta'
  | 'talento'
  | 'maestria'
  | 'solto';

const CATEGORY_BG: Record<ArtCategory, readonly [Backdrop, string]> = {
  passiva: ['blob', 'B'],
  arma: ['burst', 'R'],
  reliquia: ['seal', 'V'],
  fusao: ['burst', 'O'],
  maldicao: ['card', 'V'],
  proposta: ['blob', 'G'],
  talento: ['seal', 'G'],
  maestria: ['blob', 'K'],
  solto: ['none', ''],
};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function backdropPath(kind: Backdrop, seed: number): string {
  switch (kind) {
    case 'burst': {
      // Splash de oferta: pontas de tamanhos desiguais, recortado à tesoura.
      const points: number[] = [];
      const spikes = 11;
      for (let i = 0; i < spikes * 2; i++) {
        const jitter = ((seed >>> (i % 24)) & 3) * 0.6;
        const radius = i % 2 === 0 ? 23.5 - jitter : 17 + jitter;
        const angle = (i / (spikes * 2)) * Math.PI * 2 + (seed % 7) * 0.1;
        points.push(24 + Math.cos(angle) * radius, 24 + Math.sin(angle) * radius);
      }
      return p(...points);
    }
    case 'seal': {
      // Selo de cartório: borda de ondinhas.
      const bumps = 12;
      let d = '';
      for (let i = 0; i <= bumps; i++) {
        const angle = (i / bumps) * Math.PI * 2;
        const x = 24 + Math.cos(angle) * 20.5;
        const y = 24 + Math.sin(angle) * 20.5;
        d += i === 0 ? `M${n(x)} ${n(y)}` : `A4.6 4.6 0 0 1 ${n(x)} ${n(y)}`;
      }
      return `${d}Z`;
    }
    case 'card':
      return p(7, 3, 42, 5, 41, 45, 6, 43);
    case 'blob':
      return 'M7 9q17 -7 35 -1q5 15 0 32q-18 6 -36 -1q-5 -15 1 -30Z';
    case 'none':
      return '';
  }
}

function buildSvg(id: string, art: Art, category: ArtCategory): string {
  const seed = hash(id);
  const [bgKind, bgInk] = art.bg ?? CATEGORY_BG[category];
  const tilt = ((seed % 13) - 6) * 0.9;
  const hasBg = bgKind !== 'none';

  let fills = '';
  let lines = '';
  let shine = '';
  for (const [ink, d] of art.shapes) {
    if (ink === '!') {
      shine += `<path d="${d}"/>`;
    } else if (ink === '.') {
      lines += `<path d="${d}" fill="${OUTLINE}"/>`;
    } else {
      if (ink !== '-') fills += `<path d="${d}" fill="${INK[ink] ?? '#f0f'}"/>`;
      lines += `<path d="${d}"/>`;
    }
  }

  const bgPath = backdropPath(bgKind, seed);
  const backdrop = hasBg
    ? `<path d="${bgPath}" fill="${INK[bgInk] ?? '#888'}" transform="translate(1.6 1.4)"/>` +
      `<path d="${bgPath}" fill="url(#h)" transform="translate(1.6 1.4)"/>` +
      `<path d="${bgPath}" fill="none" stroke="${OUTLINE}" stroke-width="1.7" stroke-linejoin="round"/>`
    : '';
  // Com selo, o desenho encolhe para caber dentro dele; solto, ocupa a prancha.
  const fit = hasBg ? 'translate(24 24) scale(.74) translate(-24 -24)' : '';

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">` +
    `<defs>` +
    `<filter id="w" x="-8%" y="-8%" width="116%" height="116%">` +
    `<feTurbulence type="fractalNoise" baseFrequency=".11" numOctaves="1" seed="${seed % 97}"/>` +
    `<feDisplacementMap in="SourceGraphic" scale="1.7" xChannelSelector="R" yChannelSelector="G"/>` +
    `</filter>` +
    `<pattern id="h" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(${20 + (seed % 40)})">` +
    `<circle cx="1" cy="1" r=".75" fill="#000" opacity=".24"/></pattern>` +
    `</defs>` +
    `<g filter="url(#w)">` +
    backdrop +
    `<g transform="rotate(${n(tilt)} 24 24) ${fit}">` +
    `<g transform="translate(1.5 1.2)">${fills}</g>` +
    `<g fill="none" stroke="${OUTLINE}" stroke-width="${hasBg ? 2.7 : 2.3}" stroke-linejoin="round" stroke-linecap="round">${lines}</g>` +
    `<g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" opacity=".85">${shine}</g>` +
    `</g></g></svg>`
  );
}

/** Existe desenho próprio para este id? */
export function hasArt(id: string): boolean {
  return ART[ALIAS[id] ?? id] !== undefined;
}

const svgCache = new Map<string, string>();

/** SVG completo do item (string), ou `null` se não há desenho. */
export function artSvg(id: string, category: ArtCategory = 'solto'): string | null {
  const key = `${category}:${id}`;
  const cached = svgCache.get(key);
  if (cached !== undefined) return cached;
  const aliased = ALIAS[id];
  let art = ART[aliased ?? id];
  if (art === undefined) return null;
  // Apelido herda o desenho, mas veste o selo da categoria de quem pediu.
  if (aliased !== undefined && category !== 'solto') art = { shapes: art.shapes };
  const svg = buildSvg(id, art, category);
  svgCache.set(key, svg);
  return svg;
}

const urlCache = new Map<string, string>();

/** `url("data:image/svg+xml,…")` do item para `background-image`, ou `null` sem desenho. */
export function artUrl(id: string, category: ArtCategory): string | null {
  const key = `${category}:${id}`;
  let url = urlCache.get(key);
  if (url === undefined) {
    const svg = artSvg(id, category);
    if (svg === null) return null;
    url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    urlCache.set(key, url);
  }
  return url;
}
