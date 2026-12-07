import * as THREE from 'three';

/** Seção de um loft: elipse "quadradona" de largura `w`, altura `h`, centro em y. */
export interface LoftSection {
  z: number;
  w: number;
  h: number;
  y: number;
}

/**
 * Casca low-poly esticada ao longo do Z passando pelas seções (traseiro →
 * frente), com tampas. É o que tira a capivara da "caixa": barril, cabeça e
 * focinho saem daqui. UV: u dá a volta (0 = lado +X, 0,25 = lombo, 0,75 =
 * barriga), v vai da primeira à última seção.
 */
export function createLoft(sections: readonly LoftSection[], sides: number, squareness: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const ring = sides + 1;
  const last = sections.length - 1;
  for (let s = 0; s <= last; s++) {
    const section = sections[s]!;
    for (let i = 0; i <= sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      positions.push(
        Math.sign(cos) * Math.pow(Math.abs(cos), squareness) * section.w * 0.5,
        section.y + Math.sign(sin) * Math.pow(Math.abs(sin), squareness) * section.h * 0.5,
        section.z,
      );
      uvs.push(i / sides, s / last);
    }
  }
  for (let s = 0; s < last; s++) {
    for (let i = 0; i < sides; i++) {
      const a = s * ring + i;
      const b = a + 1;
      const c = a + ring;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  // Tampas (leque a partir do centro de cada ponta).
  // Vértices próprios, com UV PLANAR num cantinho da ponta da textura — reusar
  // os do anel esticaria uma única linha de pixels pela tampa inteira.
  for (const end of [0, last]) {
    const section = sections[end]!;
    const vEdge = end === 0 ? 0.08 : 0.92;
    const center = positions.length / 3;
    positions.push(0, section.y, section.z);
    uvs.push(0.3, vEdge);
    for (let i = 0; i <= sides; i++) {
      const source = (end * ring + i) * 3;
      const x = positions[source]!;
      const y = positions[source + 1]!;
      positions.push(x, y, section.z);
      uvs.push(0.3 + (x / section.w) * 0.3, vEdge + ((y - section.y) / section.h) * 0.14);
    }
    for (let i = 0; i < sides; i++) {
      if (end === 0) indices.push(center, center + 2 + i, center + 1 + i);
      else indices.push(center, center + 1 + i, center + 2 + i);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
