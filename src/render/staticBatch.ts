import * as THREE from 'three';
import { applyVertexSnap } from './retro';

/**
 * Fusão do cenário estático (2026-12-03, ampliação dos mapas). O cenário é
 * montado do jeito fácil — um Mesh por caixinha, centenas de materiais — e
 * isso custaria um draw call por peça: com ~1.000 props por mapa, milhares
 * por frame. Aqui tudo é refundido UMA vez, no início da partida:
 *
 * - por TRIÂNGULO, em células de `cellSize` u: cada lote cobre um pedaço do
 *   mapa e o frustum culling do three descarta os que estão fora da vista
 *   (inclusive o chão, que deixa de ser uma malha única sempre desenhada);
 * - materiais de COR CHAPADA (sem textura) viram um material só com cor por
 *   vértice — a maioria das peças do cenário cai num único lote por célula;
 * - materiais com textura, transparência ou polygonOffset seguem como são,
 *   fundidos entre si (mesma instância de material = mesmo lote).
 *
 * Resultado: draw calls do cenário = células visíveis × poucos materiais,
 * não importa quantas peças o mapa tenha.
 */

interface Bucket {
  material: THREE.Material;
  positions: number[];
  normals: number[];
  uvs: number[];
  /** Só nos lotes de cor chapada. */
  colors: number[] | null;
}

type FlatMaterial = THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;

/** Material sem nada além da cor: pode virar cor por vértice. */
function isFlatColor(material: THREE.Material): material is FlatMaterial {
  const lambert = (material as THREE.MeshLambertMaterial).isMeshLambertMaterial === true;
  const basic = (material as THREE.MeshBasicMaterial).isMeshBasicMaterial === true;
  if (!lambert && !basic) return false;
  const flat = material as FlatMaterial;
  if (flat.map !== null || flat.transparent || flat.polygonOffset) return false;
  if (flat.opacity !== 1 || flat.alphaTest > 0 || flat.side !== THREE.FrontSide) return false;
  if (!flat.fog || flat.vertexColors) return false;
  return true;
}

export function batchStaticScenery(root: THREE.Group, cellSize = 80): THREE.Group {
  root.updateMatrixWorld(true);

  const flatLambert = applyVertexSnap(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const flatBasic = applyVertexSnap(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const buckets = new Map<string, Bucket>();

  const bucketFor = (material: THREE.Material, cellX: number, cellZ: number): Bucket => {
    const flat = isFlatColor(material);
    const lambert = (material as THREE.MeshLambertMaterial).isMeshLambertMaterial === true;
    const shared = flat ? (lambert ? flatLambert : flatBasic) : material;
    const key = `${shared.uuid}|${cellX}|${cellZ}`;
    let bucket = buckets.get(key);
    if (bucket === undefined) {
      bucket = { material: shared, positions: [], normals: [], uvs: [], colors: flat ? [] : null };
      buckets.set(key, bucket);
    }
    return bucket;
  };

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  const corners = [a, b, c];

  const meshes: THREE.Mesh[] = [];
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && !(mesh as unknown as THREE.InstancedMesh).isInstancedMesh) meshes.push(mesh);
  });

  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const position = geometry.getAttribute('position');
    const normalAttribute = geometry.getAttribute('normal');
    const uvAttribute = geometry.getAttribute('uv');
    const index = geometry.getIndex();
    const vertexCount = index !== null ? index.count : position.count;
    const materials = Array.isArray(mesh.material) ? mesh.material : null;
    const groups = geometry.groups;
    normalMatrix.getNormalMatrix(mesh.matrixWorld);

    for (let offset = 0; offset + 2 < vertexCount; offset += 3) {
      // Material do triângulo: o do grupo que contém o offset, ou o único.
      let material: THREE.Material;
      if (materials === null) {
        material = mesh.material as THREE.Material;
      } else {
        let materialIndex = 0;
        for (const group of groups) {
          if (offset >= group.start && offset < group.start + group.count) {
            materialIndex = group.materialIndex ?? 0;
            break;
          }
        }
        material = materials[materialIndex]!;
      }

      const i0 = index !== null ? index.getX(offset) : offset;
      const i1 = index !== null ? index.getX(offset + 1) : offset + 1;
      const i2 = index !== null ? index.getX(offset + 2) : offset + 2;
      a.fromBufferAttribute(position, i0).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(position, i1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(position, i2).applyMatrix4(mesh.matrixWorld);

      const bucket = bucketFor(
        material,
        Math.floor((a.x + b.x + c.x) / 3 / cellSize),
        Math.floor((a.z + b.z + c.z) / 3 / cellSize),
      );
      const indices = [i0, i1, i2];
      for (let corner = 0; corner < 3; corner++) {
        const vertex = corners[corner]!;
        const source = indices[corner]!;
        bucket.positions.push(vertex.x, vertex.y, vertex.z);
        if (normalAttribute !== undefined) {
          normal.fromBufferAttribute(normalAttribute, source).applyMatrix3(normalMatrix).normalize();
          bucket.normals.push(normal.x, normal.y, normal.z);
        } else {
          bucket.normals.push(0, 1, 0);
        }
        if (uvAttribute !== undefined) {
          bucket.uvs.push(uvAttribute.getX(source), uvAttribute.getY(source));
        } else {
          bucket.uvs.push(0, 0);
        }
        if (bucket.colors !== null) {
          const color = (material as FlatMaterial).color;
          bucket.colors.push(color.r, color.g, color.b);
        }
      }
    }
  }

  const batched = new THREE.Group();
  for (const bucket of buckets.values()) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uvs, 2));
    if (bucket.colors !== null) {
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(bucket.colors, 3));
    }
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, bucket.material);
    mesh.matrixAutoUpdate = false;
    batched.add(mesh);
  }

  // As geometrias de montagem nunca foram para a GPU; soltar é só higiene.
  for (const mesh of meshes) mesh.geometry.dispose();

  // Qualquer coisa que não seja Mesh comum (InstancedMesh…) segue como estava.
  root.traverse((object) => {
    if ((object as unknown as THREE.InstancedMesh).isInstancedMesh) batched.add(object);
  });

  return batched;
}
