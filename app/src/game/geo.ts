import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _color = new THREE.Color();

export function composeMatrix(
  x: number, y: number, z: number,
  sx = 1, sy = 1, sz = 1,
  ry = 0, rx = 0, rz = 0,
): THREE.Matrix4 {
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return _m.compose(_p, _q, _s).clone();
}

export class GeoCollector {
  private lists: Record<string, THREE.BufferGeometry[]> = {};

  add(category: string, geom: THREE.BufferGeometry, color: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0): void {
    const g = geom.index ? geom.toNonIndexed() : geom.clone();
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') g.deleteAttribute(key);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(composeMatrix(x, y, z, sx, sy, sz, ry, rx, rz));
    _color.setHex(color);
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    (this.lists[category] ??= []).push(g);
  }

  buildInto(parent: THREE.Object3D, materials: Record<string, THREE.Material>, castShadow = true, receiveShadow = true): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const [cat, list] of Object.entries(this.lists)) {
      if (!list.length) continue;
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mat = materials[cat] ?? materials.matte;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow && cat !== 'glow';
      mesh.receiveShadow = receiveShadow;
      parent.add(mesh);
      meshes.push(mesh);
    }
    this.lists = {};
    return meshes;
  }
}

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
export const UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
export const UNIT_CONE4 = new THREE.ConeGeometry(0.72, 1, 4);
export const UNIT_CONE8 = new THREE.ConeGeometry(0.5, 1, 8);
export const UNIT_SPHERE = new THREE.IcosahedronGeometry(0.5, 1);

export function boxC(col: GeoCollector, cat: string, color: number, x: number, bottomY: number, z: number, w: number, h: number, d: number, ry = 0): void {
  col.add(cat, UNIT_BOX, color, x, bottomY + h / 2, z, w, h, d, ry);
}

export function cylC(col: GeoCollector, cat: string, color: number, x: number, bottomY: number, z: number, rTop: number, rBot: number, h: number): void {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, 12);
  col.add(cat, g, color, x, bottomY + h / 2, z, 1, 1, 1);
  g.dispose();
}

export function archTrim(col: GeoCollector, x: number, y: number, z: number, w: number, h: number, color: number): void {
  const r = w * 0.5;
  const legH = h - r;
  boxC(col, 'matte', color, x - r - 0.65, y, z, 1.3, legH, 0.9);
  boxC(col, 'matte', color, x + r + 0.65, y, z, 1.3, legH, 0.9);
  const torus = new THREE.TorusGeometry(r + 0.5, 0.68, 8, 20, Math.PI);
  col.add('matte', torus, color, x, y + legH, z, 1, 1, 1);
  torus.dispose();
}

export class InstanceBucket {
  private matrices: THREE.Matrix4[] = [];
  private colors: number[] = [];
  constructor(private capacityHint = 0) { void this.capacityHint; }

  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, ry = 0, rx = 0, rz = 0): void {
    this.matrices.push(composeMatrix(x, y, z, sx, sy, sz, ry, rx, rz));
    this.colors.push(color);
  }

  get count(): number { return this.matrices.length; }

  build(geometry: THREE.BufferGeometry, material: THREE.Material, castShadow = true, receiveShadow = true): THREE.InstancedMesh | null {
    if (!this.matrices.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, this.matrices.length);
    for (let i = 0; i < this.matrices.length; i++) {
      mesh.setMatrixAt(i, this.matrices[i]);
      _color.setHex(this.colors[i]);
      mesh.setColorAt(i, _color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.computeBoundingSphere();
    return mesh;
  }
}
