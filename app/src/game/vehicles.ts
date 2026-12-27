import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GeoCollector } from './geo';
import { createPlateTexture, createTaxiSignTexture } from './textures';

export type CarStyle = 'petit' | 'grand' | 'suv' | 'sport';

export interface CarEntity {
  id: number;
  group: THREE.Group;
  paintMat: THREE.MeshStandardMaterial;
  brakeMat: THREE.MeshStandardMaterial;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  steer: number;
  wheelSpin: number;
  color: number;
  style: CarStyle;
  label: string;
  baseMaxSpeed: number;
}

interface CarPrototypes {
  paintGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
  glassGeo: THREE.BufferGeometry;
  signGeo: THREE.BufferGeometry;
  plateGeo: THREE.BufferGeometry;
  headGeo: THREE.BufferGeometry;
  tailGeo: THREE.BufferGeometry;
  wheelGeo: THREE.BufferGeometry;
  signMat: THREE.MeshStandardMaterial;
  plateMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  tireMat: THREE.MeshStandardMaterial;
}

function coloredNonIndexed(g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const geo = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal'].includes(k)) geo.deleteAttribute(k);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  geo.applyMatrix4(m);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

let cachedProto: CarPrototypes | null = null;

function getProto(): CarPrototypes {
  if (cachedProto) return cachedProto;
  const b = new THREE.BoxGeometry(1, 1, 1);
  const paint: THREE.BufferGeometry[] = [];
  const pAdd = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, col = 0xffffff) => {
    paint.push(coloredNonIndexed(b, col, x, y, z, sx, sy, sz, rx));
  };
  // Painted chassis, hood, trunk, roof and pillars (windows stay open behind glass)
  pAdd(0, 0.74, 0, 2.02, 0.58, 4.4);
  pAdd(0, 1.05, -1.48, 1.92, 0.14, 1.3, -0.06);
  pAdd(0, 1.04, 1.72, 1.94, 0.15, 0.92);
  pAdd(0, 1.68, 0.12, 1.78, 0.13, 2.28);
  // Pillars
  for (const sx of [-1, 1]) {
    pAdd(sx * 0.86, 1.34, -0.95, 0.13, 0.66, 0.18, -0.35);
    pAdd(sx * 0.86, 1.34, 0.18, 0.1, 0.66, 0.16);
    pAdd(sx * 0.86, 1.34, 1.2, 0.15, 0.66, 0.24, 0.32);
    // Mirrors and door handles
    pAdd(sx * 1.06, 1.2, -0.8, 0.24, 0.14, 0.24);
    pAdd(sx * 1.02, 0.98, -0.15, 0.04, 0.05, 0.24, 0, 0xd7dde2);
    pAdd(sx * 1.02, 0.98, 0.82, 0.04, 0.05, 0.24, 0, 0xd7dde2);
  }

  const trimParts: THREE.BufferGeometry[] = [
    coloredNonIndexed(b, 0x242a31, 0, 0.47, -2.2, 2.06, 0.24, 0.2),
    coloredNonIndexed(b, 0x242a31, 0, 0.47, 2.2, 2.06, 0.24, 0.2),
    coloredNonIndexed(b, 0xcbd3da, 0, 0.58, -2.31, 1.9, 0.06, 0.04),
    coloredNonIndexed(b, 0xcbd3da, 0, 0.58, 2.31, 1.9, 0.06, 0.04),
    coloredNonIndexed(b, 0x171d24, 0, 0.82, -2.21, 0.95, 0.28, 0.05),
    coloredNonIndexed(b, 0xd5dce2, 0, 0.78, -2.24, 0.88, 0.03, 0.03),
    coloredNonIndexed(b, 0xd5dce2, 0, 0.88, -2.24, 0.88, 0.03, 0.03),
    coloredNonIndexed(b, 0x2b323a, 0, 0.45, 0, 1.8, 0.16, 4.0),
  ];
  const glassParts: THREE.BufferGeometry[] = [
    coloredNonIndexed(b, 0xffffff, 0, 1.34, 0.1, 1.72, 0.58, 2.16),
    coloredNonIndexed(b, 0xffffff, 0, 1.34, -1.04, 1.66, 0.54, 0.06, -0.34),
  ];
  const signParts: THREE.BufferGeometry[] = [];
  const sb = new THREE.BoxGeometry(1.08, 0.3, 0.38);
  // Use UV-mapped box for sign directly
  void sb;
  const signMeshGeo = new THREE.BoxGeometry(1.05, 0.28, 0.36);
  signMeshGeo.translate(0, 1.92, 0.12);
  signParts.push(signMeshGeo.toNonIndexed());
  // Keep UVs on sign geometry: merge separately via non-color geometry
  signParts.length = 0;
  const sGeo = new THREE.BoxGeometry(1.05, 0.28, 0.36);
  sGeo.translate(0, 1.92, 0.12);

  const plates: THREE.BufferGeometry[] = [];
  for (const z of [-2.32, 2.32]) {
    const pg = new THREE.PlaneGeometry(0.64, 0.17);
    pg.translate(0, 0.62, z);
    if (z < 0) pg.rotateY(Math.PI); // keep centered around origin then translate back
    if (z < 0) { pg.translate(0, 0, -z * 0); }
    plates.push(pg);
  }
  // Rebuild plate positions cleanly after rotation around local origin
  plates.length = 0;
  const pf = new THREE.PlaneGeometry(0.64, 0.17);
  pf.rotateY(Math.PI); pf.translate(0, 0.62, -2.32);
  const pb = new THREE.PlaneGeometry(0.64, 0.17);
  pb.translate(0, 0.62, 2.32);
  plates.push(pf, pb);

  const wheelParts: THREE.BufferGeometry[] = [];
  const tire = new THREE.CylinderGeometry(0.39, 0.39, 0.3, 16);
  tire.rotateZ(Math.PI / 2);
  wheelParts.push(coloredNonIndexed(tire, 0x1b1e23, 0, 0, 0));
  const hub = new THREE.CylinderGeometry(0.23, 0.23, 0.315, 12);
  hub.rotateZ(Math.PI / 2);
  wheelParts.push(coloredNonIndexed(hub, 0xc7d0d8, 0, 0, 0));
  const hubCenter = new THREE.CylinderGeometry(0.08, 0.08, 0.325, 8);
  hubCenter.rotateZ(Math.PI / 2);
  wheelParts.push(coloredNonIndexed(hubCenter, 0x59636d, 0, 0, 0));

  const headParts: THREE.BufferGeometry[] = [
    coloredNonIndexed(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10), 0xffffff, -0.7, 0.92, -2.2, 1, 1, 1, Math.PI / 2),
    coloredNonIndexed(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10), 0xffffff, 0.7, 0.92, -2.2, 1, 1, 1, Math.PI / 2),
  ];
  const tailParts: THREE.BufferGeometry[] = [
    coloredNonIndexed(b, 0xffffff, -0.76, 0.92, 2.2, 0.34, 0.18, 0.08),
    coloredNonIndexed(b, 0xffffff, 0.76, 0.92, 2.2, 0.34, 0.18, 0.08),
  ];

  const mergePlain = (parts: THREE.BufferGeometry[]) => {
    const out = mergeGeometries(parts, false)!;
    parts.forEach((p) => p.dispose());
    return out;
  };

  cachedProto = {
    paintGeo: mergePlain(paint),
    trimGeo: mergePlain(trimParts),
    glassGeo: mergePlain(glassParts),
    signGeo: sGeo,
    plateGeo: mergePlain(plates),
    headGeo: mergePlain(headParts),
    tailGeo: mergePlain(tailParts),
    wheelGeo: mergePlain(wheelParts),
    signMat: new THREE.MeshStandardMaterial({ map: createTaxiSignTexture(), roughness: 0.6 }),
    plateMat: new THREE.MeshStandardMaterial({ map: createPlateTexture(), roughness: 0.6 }),
    trimMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 }),
    glassMat: new THREE.MeshStandardMaterial({ color: 0x1d3344, roughness: 0.14, metalness: 0.6 }),
    headMat: new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffe6a3, emissiveIntensity: 0.75 }),
    tireMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }),
  };
  return cachedProto;
}

export function createCar(id: number, color: number, style: CarStyle, label: string): CarEntity {
  const p = getProto();
  const group = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({ color, roughness: style === 'sport' ? 0.28 : 0.42, metalness: style === 'sport' ? 0.45 : 0.18 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0xd92b2b, emissive: 0xff1e14, emissiveIntensity: 0.55, roughness: 0.4 });

  const paintMesh = new THREE.Mesh(p.paintGeo, paintMat);
  paintMesh.castShadow = true;
  paintMesh.receiveShadow = true;
  group.add(paintMesh);
  group.add(new THREE.Mesh(p.trimGeo, p.trimMat));
  group.add(new THREE.Mesh(p.glassGeo, p.glassMat));
  group.add(new THREE.Mesh(p.plateGeo, p.plateMat));

  if (style === 'petit' || style === 'grand') {
    group.add(new THREE.Mesh(p.signGeo, p.signMat));
  }
  if (style === 'grand') {
    // Classic roof luggage rack
    const rack = new GeoCollector();
    rack.add('m', new THREE.BoxGeometry(1, 1, 1), 0x2b3138, -0.72, 1.83, 0.1, 0.05, 0.16, 2.1);
    rack.add('m', new THREE.BoxGeometry(1, 1, 1), 0x2b3138, 0.72, 1.83, 0.1, 0.05, 0.16, 2.1);
    for (const zz of [-0.85, 0, 0.85]) rack.add('m', new THREE.BoxGeometry(1, 1, 1), 0x2b3138, 0, 1.85, zz, 1.5, 0.04, 0.04);
    const rackMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.6 });
    rack.buildInto(group, { m: rackMat });
  }
  if (style === 'sport') {
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.08, 0.32), paintMat);
    spoiler.position.set(0, 1.28, 2.05);
    group.add(spoiler);
  }
  if (style === 'suv') {
    group.scale.set(1.08, 1.13, 1.08);
  } else if (style === 'sport') {
    group.scale.set(1.05, 0.9, 1.06);
  }

  group.add(new THREE.Mesh(p.headGeo, p.headMat));
  group.add(new THREE.Mesh(p.tailGeo, brakeMat));

  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];
  for (const [wx, wz, front] of [[-1.0, -1.38, true], [1.0, -1.38, true], [-1.0, 1.38, false], [1.0, 1.38, false]] as const) {
    const pivot = new THREE.Object3D();
    pivot.position.set(wx, 0.4, wz);
    const wm = new THREE.Mesh(p.wheelGeo, p.tireMat);
    wm.castShadow = true;
    pivot.add(wm);
    group.add(pivot);
    wheels.push(wm);
    if (front) frontPivots.push(pivot);
  }

  return {
    id, group, paintMat, brakeMat, wheels, frontPivots,
    x: 0, y: 0, z: 0, heading: 0, speed: 0, steer: 0, wheelSpin: 0,
    color, style, label, baseMaxSpeed: style === 'sport' ? 56 : style === 'suv' ? 50 : 46,
  };
}

export function placeCar(car: CarEntity, x: number, y: number, z: number, heading: number): void {
  car.x = x; car.y = y; car.z = z; car.heading = heading; car.speed = 0; car.steer = 0;
  car.group.position.set(x, y, z);
  car.group.rotation.set(0, -heading, 0);
}

export function syncCarVisual(car: CarEntity, dt: number, braking: boolean): void {
  car.group.position.set(car.x, car.y, car.z);
  car.group.rotation.y = -car.heading;
  car.wheelSpin -= (car.speed * dt) / 0.39;
  for (const w of car.wheels) w.rotation.x = car.wheelSpin;
  for (const p of car.frontPivots) p.rotation.y = -car.steer * 0.42;
  car.brakeMat.emissiveIntensity = braking || car.speed < -1 ? 2.4 : 0.55;
}

// Lightweight traffic car (single draw call each)
export interface TrafficCar {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  heading: number;
  speed: number;
  cruise: number;
  route: { x: number; z: number }[];
  seg: number;
  t: number;
  dir: 1 | -1;
  laneOffset: number;
  color: number;
}

const trafficGeoCache = new Map<number, THREE.BufferGeometry>();
const trafficMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 });

export function createTrafficCar(color: number): TrafficCar {
  let geo = trafficGeoCache.get(color);
  if (!geo) {
    const b = new THREE.BoxGeometry(1, 1, 1);
    const parts = [
      coloredNonIndexed(b, color, 0, 0.75, 0, 1.95, 0.6, 4.2),
      coloredNonIndexed(b, color, 0, 1.22, 0.1, 1.65, 0.12, 2.0),
      coloredNonIndexed(b, 0x213342, 0, 1.28, 0.1, 1.58, 0.5, 2.05),
      coloredNonIndexed(b, 0x252a30, 0, 0.4, -2.1, 1.9, 0.2, 0.18),
      coloredNonIndexed(b, 0x252a30, 0, 0.4, 2.1, 1.9, 0.2, 0.18),
      coloredNonIndexed(b, 0x1b1e22, -0.96, 0.36, -1.3, 0.25, 0.68, 0.68),
      coloredNonIndexed(b, 0x1b1e22, 0.96, 0.36, -1.3, 0.25, 0.68, 0.68),
      coloredNonIndexed(b, 0x1b1e22, -0.96, 0.36, 1.3, 0.25, 0.68, 0.68),
      coloredNonIndexed(b, 0x1b1e22, 0.96, 0.36, 1.3, 0.25, 0.68, 0.68),
      coloredNonIndexed(b, 0xfff1c2, -0.65, 0.82, -2.11, 0.32, 0.16, 0.05),
      coloredNonIndexed(b, 0xfff1c2, 0.65, 0.82, -2.11, 0.32, 0.16, 0.05),
    ];
    geo = mergeGeometries(parts, false)!;
    parts.forEach((p) => p.dispose());
    trafficGeoCache.set(color, geo);
  }
  const mesh = new THREE.Mesh(geo, trafficMat);
  mesh.castShadow = true;
  return {
    mesh, x: 0, z: 0, heading: 0, speed: 18, cruise: 20 + (color % 7), route: [], seg: 0, t: 0, dir: 1, laneOffset: 4.2, color,
  };
}

export function createPlayerCharacter(): { group: THREE.Group; leftLeg: THREE.Object3D; rightLeg: THREE.Object3D; leftArm: THREE.Object3D; rightArm: THREE.Object3D } {
  const group = new THREE.Group();
  const djellabaMat = new THREE.MeshStandardMaterial({ color: 0xe8d7b4, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x8c5b34, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb97d55, roughness: 0.75 });
  const fezMat = new THREE.MeshStandardMaterial({ color: 0xb3242c, roughness: 0.7 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.8 });

  const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.43, 1.18, 10), djellabaMat);
  robe.position.y = 1.05;
  robe.castShadow = true;
  group.add(robe);
  // Qob pointed hood resting behind shoulders
  const hood = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 6), trimMat);
  hood.rotation.x = -Math.PI / 2.6;
  hood.position.set(0, 1.52, 0.24);
  group.add(hood);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), skinMat);
  head.position.y = 1.82;
  head.castShadow = true;
  group.add(head);
  const fez = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.16, 10), fezMat);
  fez.position.y = 2.01;
  group.add(fez);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.31, 0.07, 10), trimMat);
  belt.position.y = 1.12;
  group.add(belt);

  const mkLimb = (x: number, y: number, mat: THREE.Material, len: number, r: number) => {
    const pivot = new THREE.Object3D();
    pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, len, 8), mat);
    m.position.y = -len / 2;
    m.castShadow = true;
    pivot.add(m);
    group.add(pivot);
    return pivot;
  };
  const leftArm = mkLimb(-0.36, 1.52, djellabaMat, 0.62, 0.11);
  const rightArm = mkLimb(0.36, 1.52, djellabaMat, 0.62, 0.11);
  const leftLeg = mkLimb(-0.15, 0.58, darkMat, 0.58, 0.1);
  const rightLeg = mkLimb(0.15, 0.58, darkMat, 0.58, 0.1);
  return { group, leftLeg, rightLeg, leftArm, rightArm };
}

export interface Pedestrian {
  x: number;
  z: number;
  y: number;
  heading: number;
  speed: number;
  phase: number;
  baseX: number;
  baseZ: number;
  axis: 'x' | 'z';
  span: number;
  robeColor: number;
}
