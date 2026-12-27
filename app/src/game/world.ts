import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GeoCollector, InstanceBucket, UNIT_BOX, UNIT_CYL, UNIT_CONE8, UNIT_SPHERE, boxC } from './geo';
import { CITIES, HIGHWAYS, LANDMARKS, landmarkPos, getCity } from './worldData';
import { WORLD } from './config';
import { clamp, fbm, hash2, lerp, mulberry32, smoothstep } from './rng';
import { buildAllLandmarks, setLandmarkArchTexture } from './landmarks';
import { createArchTexture, createFlagTexture, createGreenTileTexture, createWindowGlowTexture, createWindowTexture, createZelligeTexture } from './textures';
import { createTrafficCar, type Pedestrian, type TrafficCar } from './vehicles';

interface BoxCollider { x: number; z: number; hx: number; hz: number }
interface CircleCollider { x: number; z: number; r: number }

export interface RoadNode { x: number; z: number; adj: number[] }

export interface ServicePoint { x: number; z: number; kind: 'fuel' | 'garage'; cityId: string; label: string }

const RIVER_PTS: [number, number][] = [
  [-1245, -635], [-1030, -575], [-810, -540], [-540, -485], [-260, -450], [60, -410],
];

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz || 1;
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

export function riverDistance(x: number, z: number): number {
  let d = Infinity;
  for (let i = 0; i < RIVER_PTS.length - 1; i++) {
    d = Math.min(d, distToSegment(x, z, RIVER_PTS[i][0], RIVER_PTS[i][1], RIVER_PTS[i + 1][0], RIVER_PTS[i + 1][1]));
  }
  return d;
}

export function terrainHeight(x: number, z: number): number {
  const n = fbm(x * 0.0018 + 13.7, z * 0.0018 + 4.2, 4);
  let h = (n - 0.5) * 44 + (fbm(x * 0.005, z * 0.005, 2) - 0.5) * 10;

  // Atlas Mountains to the south, snowy high ridges
  const atlasMask = smoothstep(1540, 1980, z);
  const ridge = 1 - Math.abs(fbm(x * 0.0024 + 3, z * 0.0028, 5) * 2 - 1);
  h += atlasMask * (65 + ridge * ridge * 290);
  // Middle Atlas ridge east of Marrakech / south of Fez
  const maDist = distToSegment(x, z, 820, -40, 1380, 880);
  const maMask = 1 - smoothstep(60, 420, maDist);
  h += maMask * (55 + fbm(x * 0.004, z * 0.004, 4) * 120);
  // Rif mountains behind Chefchaouen and Tangier's eastern hills
  const rifDist = Math.hypot(x - 1020, z + 1290);
  const rifMask = 1 - smoothstep(180, 760, rifDist);
  h += rifMask * (70 + fbm(x * 0.0035, z * 0.0035, 4) * 175);
  // Sahara dune belt south-east
  const duneMask = smoothstep(1080, 1480, x) * smoothstep(980, 1300, z);
  h = lerp(h, 8 + Math.sin(x * 0.022 + z * 0.012) * 6 + fbm(x * 0.006, z * 0.006, 2) * 14, duneMask);

  // Flatten urban plateaus
  for (const c of CITIES) {
    const d = Math.hypot(x - c.x, z - c.z);
    const b = smoothstep(325, 540, d);
    h = lerp(c.baseY, h, b);
  }
  // Cape Spartel cliff pad
  const spD = Math.hypot(x + 1210, z + 1375);
  h = lerp(12, h, smoothstep(55, 150, spD));

  // Bou Regreg river channel
  const rd = riverDistance(x, z);
  if (rd < 38) {
    const nearRabat = smoothstep(120, 320, Math.hypot(x + 880, z + 360));
    const depth = (1 - smoothstep(10, 34, rd)) * 9 * (0.4 + nearRabat * 0.6);
    h -= depth;
  }

  // Atlantic and Mediterranean coastal shelves
  const atl = 1 - smoothstep(-1270, -1150, x);
  h = lerp(h, -15, atl);
  const med = 1 - smoothstep(-1545, -1415, z);
  h = lerp(h, -15, med);
  return h;
}

export function isInWater(x: number, z: number): boolean {
  if (x < WORLD.OCEAN_X + 6 || z < WORLD.NORTH_SEA_Z + 6) return true;
  return riverDistance(x, z) < 18 && terrainHeight(x, z) < 3.2;
}

function makeAsphaltTexture(lines: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#666d78';
  ctx.fillRect(0, 0, 256, 256);
  const rng = mulberry32(lines ? 42 : 91);
  for (let i = 0; i < 5000; i++) {
    const v = 88 + Math.floor(rng() * 30);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(rng() * 256, rng() * 256, 2, 2);
  }
  if (lines) {
    ctx.fillStyle = '#f2ead6';
    ctx.fillRect(10, 0, 5, 256);
    ctx.fillRect(241, 0, 5, 256);
    ctx.fillStyle = '#f5c85b';
    for (let y = 0; y < 256; y += 64) ctx.fillRect(125, y + 6, 6, 34);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const BRIDGE_X = -795, BRIDGE_Z = -535, BRIDGE_TAN_X = -0.394, BRIDGE_TAN_Z = 0.919;

export function bridgeDeckHeight(x: number, z: number): number {
  const bx = x - BRIDGE_X, bz = z - BRIDGE_Z;
  const along = bx * BRIDGE_TAN_X + bz * BRIDGE_TAN_Z;
  const perp = bx * BRIDGE_TAN_Z - bz * BRIDGE_TAN_X;
  if (Math.abs(perp) > 15 || Math.abs(along) > 72) return -Infinity;
  const baseT = terrainHeight(x, z);
  const ramp = 1 - smoothstep(32, 72, Math.abs(along));
  return lerp(baseT, 7.4, ramp);
}

export function groundSurfaceHeight(x: number, z: number): number {
  return Math.max(terrainHeight(x, z), bridgeDeckHeight(x, z));
}

function buildRibbon(points: { x: number; z: number }[], width: number, yOffset: number, uvScale = 14): THREE.BufferGeometry {
  const pos: number[] = [], norm: number[] = [], uv: number[] = [], idx: number[] = [];
  let distAcc = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)], next = points[Math.min(points.length - 1, i + 1)];
    let dx = next.x - prev.x, dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const px = -dz, pz = dx;
    if (i > 0) distAcc += Math.hypot(p.x - prev.x, p.z - prev.z);
    for (const side of [-1, 1]) {
      const x = p.x + px * (width / 2) * side;
      const z = p.z + pz * (width / 2) * side;
      pos.push(x, groundSurfaceHeight(x, z) + yOffset, z);
      norm.push(0, 1, 0);
      uv.push(side === -1 ? 0 : 1, distAcc / uvScale);
    }
    if (i < points.length - 1) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function createSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x2f7cc4) },
      uHorizon: { value: new THREE.Color(0xf6c98b) },
      uBottom: { value: new THREE.Color(0xd9a86c) },
      uSunDir: { value: new THREE.Vector3(0.3, 0.5, -0.4).normalize() },
      uSunColor: { value: new THREE.Color(0xffe2a8) },
      uNight: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom;
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uNight;
      varying vec3 vDir;
      float hash(vec3 p){ p = fract(p*0.3183099 + .1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = y > 0.0 ? mix(uHorizon, uTop, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(uHorizon, uBottom, clamp(-y*3.0,0.0,1.0));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * pow(sd, 28.0) * 0.32 * (1.0 - uNight);
        col += uSunColor * smoothstep(0.9988, 0.9995, sd) * 2.2 * (1.0 - uNight);
        if (uNight > 0.05 && y > 0.02) {
          vec3 cell = floor(d * 380.0);
          float h = hash(cell);
          if (h > 0.9965) col += vec3(0.85, 0.9, 1.0) * uNight * (0.5 + 0.5*h);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export class World {
  group = new THREE.Group();
  boxColliders: BoxCollider[] = [];
  circleColliders: CircleCollider[] = [];
  private grid = new Map<string, number[]>();
  nodes: RoadNode[] = [];
  highwaysPts: { x: number; z: number }[][] = [];
  services: ServicePoint[] = [];
  traffic: TrafficCar[] = [];
  pedestrians: Pedestrian[] = [];
  flags: { mesh: THREE.Mesh; base: Float32Array; phase: number }[] = [];
  sky: THREE.Mesh;
  skyMat: THREE.ShaderMaterial;
  waterMat!: THREE.ShaderMaterial;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  headlight: THREE.SpotLight;
  lampMat: THREE.MeshStandardMaterial;
  groundGlowMat: THREE.MeshBasicMaterial;
  groundGlowMesh: THREE.InstancedMesh | null = null;
  private pedBody!: THREE.InstancedMesh;
  private pedHead!: THREE.InstancedMesh;
  private pedHat!: THREE.InstancedMesh;
  private guideMesh!: THREE.InstancedMesh;
  private guideRoute: { x: number; z: number }[] = [];
  private guideIndex = 0;
  private birds!: THREE.InstancedMesh;
  private beaconGroup = new THREE.Group();
  private beacons: { g: THREE.Group; ring: THREE.Mesh; beam: THREE.Mesh; kind: string }[] = [];
  private beaconMatGold: THREE.MeshBasicMaterial;
  private beaconMatCyan: THREE.MeshBasicMaterial;
  private beaconMatGreen: THREE.MeshBasicMaterial;
  private beamMatGold: THREE.MeshBasicMaterial;
  private beamMatCyan: THREE.MeshBasicMaterial;
  private beamMatGreen: THREE.MeshBasicMaterial;
  private archTex = createArchTexture();
  private zelligeTex = createZelligeTexture();
  private tileTex = createGreenTileTexture();
  private windowTex = createWindowTexture();
  private glowTex = createWindowGlowTexture();
  nightWindowMeshes: THREE.InstancedMesh[] = [];
  private flagTex = createFlagTexture();
  private matStandard = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  private palmTrunks: { x: number; y: number; z: number; s: number; tilt: number }[] = [];
  private desertCenter = { x: 1450, z: 1430 };
  private tmpObj = new THREE.Object3D();
  private tmpVec = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.group.add(this.beaconGroup);

    // Sky & lighting
    this.skyMat = createSkyMaterial();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4600, 32, 18), this.skyMat);
    this.sky.frustumCulled = false;
    scene.add(this.sky);
    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x9c6d45, 1.15);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe3b3, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 5;
    this.sun.shadow.camera.far = 420;
    const sc = this.sun.shadow.camera;
    sc.left = -115; sc.right = 115; sc.top = 115; sc.bottom = -115;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.headlight = new THREE.SpotLight(0xfff0c4, 0, 115, Math.PI / 5.2, 0.45, 1.2);
    scene.add(this.headlight);
    scene.add(this.headlight.target);

    this.lampMat = new THREE.MeshStandardMaterial({ color: 0xffe3a1, emissive: 0xffb94e, emissiveIntensity: 0.6 });
    this.groundGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc56b, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });

    this.buildTerrain();
    this.buildWater();
    this.buildRoadsAndGraph();
    this.buildCities();
    this.buildCountrysideProps();

    setLandmarkArchTexture(this.archTex);
    buildAllLandmarks(this.group, this.tileTex, this.zelligeTex, {
      addBoxCollider: (x, z, hx, hz) => this.addBoxCollider(x, z, hx, hz),
      addCircleCollider: (x, z, r) => this.addCircleCollider(x, z, r),
      groundAt: terrainHeight,
      addFlag: (x, y, z, scale = 1) => this.addFlag(x, y, z, scale),
      addPalm: (x, z, scale) => this.addPalm(x, terrainHeight(x, z) + 0.3, z, scale),
    }, CITIES.map((c) => c.id));

    this.buildPalms();
    this.buildStreetProps();
    this.buildServices();
    this.buildPedestrians();
    this.buildTraffic();
    this.buildBirds();
    this.buildGuideMarkers();

    this.beaconMatGold = new THREE.MeshBasicMaterial({ color: 0xffc73b, transparent: true, opacity: 0.9 });
    this.beaconMatCyan = new THREE.MeshBasicMaterial({ color: 0x38d9ff, transparent: true, opacity: 0.85 });
    this.beaconMatGreen = new THREE.MeshBasicMaterial({ color: 0x4af0a0, transparent: true, opacity: 0.88 });
    this.beamMatGold = new THREE.MeshBasicMaterial({ color: 0xffc73b, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.beamMatCyan = new THREE.MeshBasicMaterial({ color: 0x38d9ff, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.beamMatGreen = new THREE.MeshBasicMaterial({ color: 0x4af0a0, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 14; i++) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(10, 0.45, 8, 36), this.beaconMatGold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 1.2;
      g.add(ring);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(7, 0.28, 6, 32), this.beaconMatGold);
      ring2.rotation.x = Math.PI / 2;
      ring2.position.y = 2.4;
      g.add(ring2);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 8.5, 65, 16, 1, true), this.beamMatGold);
      beam.position.y = 32.5;
      g.add(beam);
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(2.4, 0), this.beaconMatGold);
      marker.position.y = 12;
      marker.name = 'marker';
      g.add(marker);
      g.visible = false;
      this.beaconGroup.add(g);
      this.beacons.push({ g, ring, beam, kind: 'gold' });
    }

    this.buildSpatialGrid();
  }

  private addBoxCollider(x: number, z: number, hx: number, hz: number): void {
    this.boxColliders.push({ x, z, hx, hz });
  }
  private addCircleCollider(x: number, z: number, r: number): void {
    this.circleColliders.push({ x, z, r });
  }

  private cellKey(cx: number, cz: number): string { return `${cx},${cz}`; }

  private buildSpatialGrid(): void {
    this.grid.clear();
    const put = (minX: number, minZ: number, maxX: number, maxZ: number, ref: number) => {
      const x0 = Math.floor(minX / 32), x1 = Math.floor(maxX / 32);
      const z0 = Math.floor(minZ / 32), z1 = Math.floor(maxZ / 32);
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        const k = this.cellKey(cx, cz);
        let arr = this.grid.get(k);
        if (!arr) { arr = []; this.grid.set(k, arr); }
        arr.push(ref);
      }
    };
    this.boxColliders.forEach((b, i) => put(b.x - b.hx, b.z - b.hz, b.x + b.hx, b.z + b.hz, i));
    this.circleColliders.forEach((c, i) => put(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r, 1000000 + i));
  }

  /** Resolve a circle against static buildings & landmark colliders in place. Returns impact overlap depth. */
  resolveCollision(pos: { x: number; z: number }, radius: number): number {
    const cx = Math.floor(pos.x / 32), cz = Math.floor(pos.z / 32);
    const list = this.grid.get(this.cellKey(cx, cz));
    if (!list) return 0;
    let maxOverlap = 0;
    for (let i = 0; i < list.length; i++) {
      const ref = list[i];
      if (ref >= 1000000) {
        const c = this.circleColliders[ref - 1000000];
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const d = Math.hypot(dx, dz), minD = radius + c.r;
        if (d < minD && d > 0.0001) {
          const push = minD - d;
          pos.x += (dx / d) * push; pos.z += (dz / d) * push;
          maxOverlap = Math.max(maxOverlap, push);
        }
      } else {
        const b = this.boxColliders[ref];
        const dx = pos.x - b.x, dz = pos.z - b.z;
        const ox = b.hx + radius - Math.abs(dx), oz = b.hz + radius - Math.abs(dz);
        if (ox > 0 && oz > 0) {
          if (ox < oz) pos.x += (dx >= 0 ? 1 : -1) * ox;
          else pos.z += (dz >= 0 ? 1 : -1) * oz;
          maxOverlap = Math.max(maxOverlap, Math.min(ox, oz));
        }
      }
    }
    return maxOverlap;
  }

  nearestRoadPoint(x: number, z: number): { x: number; z: number } {
    let best = { x: 0, z: 0 }, bd = Infinity;
    for (const n of this.nodes) {
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) { bd = d; best = { x: n.x, z: n.z }; }
    }
    return best;
  }

  findRoute(sx: number, sz: number, tx: number, tz: number): { x: number; z: number }[] {
    const N = this.nodes.length;
    if (N < 2) return [{ x: tx, z: tz }];
    const start = this.nearestNodeIndex(sx, sz), goal = this.nearestNodeIndex(tx, tz);
    if (Math.hypot(tx - sx, tz - sz) < 260) return [{ x: tx, z: tz }];
    const dist = new Float64Array(N).fill(Infinity);
    const prev = new Int32Array(N).fill(-1);
    const done = new Uint8Array(N);
    dist[start] = 0;
    for (let iter = 0; iter < N; iter++) {
      let u = -1, best = Infinity;
      for (let i = 0; i < N; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
      if (u === -1 || u === goal) break;
      done[u] = 1;
      const adj = this.nodes[u].adj;
      for (let j = 0; j < adj.length; j++) {
        const v = adj[j];
        const w = Math.hypot(this.nodes[u].x - this.nodes[v].x, this.nodes[u].z - this.nodes[v].z);
        if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
      }
    }
    const path: { x: number; z: number }[] = [];
    let cur = goal, guard = 0;
    while (cur !== -1 && guard++ < N) {
      path.push({ x: this.nodes[cur].x, z: this.nodes[cur].z });
      if (cur === start) break;
      cur = prev[cur];
    }
    path.reverse();
    if (path.length < 2 || prev[goal] === -1 && start !== goal) return [{ x: tx, z: tz }];
    path.push({ x: tx, z: tz });
    // Prune near-collinear nodes for cleaner GPS arrows
    const pruned: { x: number; z: number }[] = [];
    for (const p of path) {
      const last = pruned[pruned.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.z - last.z) > 24) pruned.push(p);
    }
    return pruned;
  }

  private nearestNodeIndex(x: number, z: number): number {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < this.nodes.length; i++) {
      const d = (this.nodes[i].x - x) ** 2 + (this.nodes[i].z - z) ** 2;
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  }

  setGuideRoute(points: { x: number; z: number }[]): void {
    this.guideRoute = points;
    this.guideIndex = 0;
  }

  private updateGuideMarkers(px: number, pz: number, elapsed: number, visible: boolean): void {
    if (!this.guideMesh) return;
    if (!visible || this.guideRoute.length === 0) {
      this.guideMesh.count = 0;
      return;
    }
    while (this.guideIndex < this.guideRoute.length - 1) {
      const p = this.guideRoute[this.guideIndex];
      if (Math.hypot(p.x - px, p.z - pz) < 38) this.guideIndex++;
      else break;
    }
    // Advance further if previous route point is behind
    let count = 0;
    let carryX = px, carryZ = pz;
    const m = this.tmpObj.matrix;
    for (let i = this.guideIndex; i < this.guideRoute.length && count < 22; i++) {
      const target = this.guideRoute[i];
      const segLen = Math.hypot(target.x - carryX, target.z - carryZ);
      const steps = Math.floor(segLen / 32);
      for (let s = 1; s <= steps && count < 22; s++) {
        const t = (s * 32) / segLen;
        const gx = lerp(carryX, target.x, t), gz = lerp(carryZ, target.z, t);
        if (Math.hypot(gx - px, gz - pz) > 28) {
          this.tmpObj.position.set(gx, terrainHeight(gx, gz) + 1.6 + Math.sin(elapsed * 4 + count * 0.6) * 0.25, gz);
          this.tmpObj.rotation.set(0, -Math.atan2(target.x - carryX, -(target.z - carryZ)), 0);
          this.tmpObj.scale.set(1, 1, 1);
          this.tmpObj.updateMatrix();
          this.guideMesh.setMatrixAt(count++, this.tmpObj.matrix);
        }
      }
      carryX = target.x; carryZ = target.z;
    }
    this.guideMesh.count = count;
    this.guideMesh.instanceMatrix.needsUpdate = true;
    void m;
  }

  setMarkersVisible(v: boolean): void {
    this.beaconGroup.visible = v;
    if (this.guideMesh) this.guideMesh.visible = v;
  }

  setBeacons(list: { x: number; z: number; color: 'gold' | 'cyan' | 'green'; scale?: number }[]): void {
    for (let i = 0; i < this.beacons.length; i++) {
      const b = this.beacons[i];
      const item = list[i];
      if (!item) { b.g.visible = false; continue; }
      b.g.visible = true;
      b.g.position.set(item.x, terrainHeight(item.x, item.z), item.z);
      b.g.scale.setScalar(item.scale ?? 1);
      const ringMat = item.color === 'cyan' ? this.beaconMatCyan : item.color === 'green' ? this.beaconMatGreen : this.beaconMatGold;
      const beamMat = item.color === 'cyan' ? this.beamMatCyan : item.color === 'green' ? this.beamMatGreen : this.beamMatGold;
      b.ring.material = ringMat;
      b.beam.material = beamMat;
      (b.g.children[1] as THREE.Mesh).material = ringMat;
      (b.g.children[3] as THREE.Mesh).material = ringMat;
    }
  }

  private buildTerrain(): void {
    const w = 4200, d = 4300, segX = 210, segZ = 215;
    const geo = new THREE.PlaneGeometry(w, d, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate(120, 0, 180);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cSand = new THREE.Color(0xd9b37c), cOchre = new THREE.Color(0xc99a62), cScrub = new THREE.Color(0xa9a86f);
    const cRock = new THREE.Color(0x8d7563), cSnow = new THREE.Color(0xf3f0e8), cUrban = new THREE.Color(0xd9c3a3);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = terrainHeight(x, z);
      pos.setY(i, y);
      const n = hash2(Math.floor(x * 0.13), Math.floor(z * 0.13));
      tmp.copy(cSand).lerp(cOchre, n * 0.55);
      if (n > 0.68 && y < 55) tmp.lerp(cScrub, (n - 0.68) * 2);
      for (const c of CITIES) {
        if (Math.hypot(x - c.x, z - c.z) < 310) { tmp.lerp(cUrban, 0.75); break; }
      }
      if (y > 58) tmp.lerp(cRock, smoothstep(58, 130, y) * 0.9);
      if (y > 160) tmp.lerp(cSnow, smoothstep(160, 205, y));
      if (y < 1.5) tmp.setHex(0xe6cf9e);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }));
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildWater(): void {
    this.waterMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uShallow: { value: new THREE.Color(0x1e9bb0) },
        uDeep: { value: new THREE.Color(0x0c4f7c) },
        uSunDir: { value: new THREE.Vector3(0.3, 0.6, -0.4).normalize() },
        uNight: { value: 0 },
      },
      vertexShader: `
        uniform float uTime; varying vec3 vWorld;
        void main(){
          vec3 p = position;
          p.z += sin(p.x*0.035 + uTime*1.4)*0.32 + cos(p.y*0.05 - uTime*1.1)*0.22;
          vec4 wp = modelMatrix * vec4(p,1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime; uniform vec3 uShallow; uniform vec3 uDeep; uniform float uNight;
        varying vec3 vWorld;
        void main(){
          float wave = sin(vWorld.x*0.07 + uTime*1.8) * cos(vWorld.z*0.09 - uTime*1.3);
          vec3 col = mix(uDeep, uShallow, 0.5 + 0.5*wave*0.45);
          float sparkle = pow(max(0.0, sin(vWorld.x*0.22 + uTime*2.0)*sin(vWorld.z*0.19 - uTime*1.6)), 18.0);
          col += vec3(1.0,0.88,0.62) * sparkle * (0.32 - uNight*0.2);
          col = mix(col, vec3(0.06,0.13,0.26), uNight*0.65);
          gl_FragColor = vec4(col, 0.93);
        }
      `,
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000, 140, 140), this.waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(-400, -2.6, 100);
    this.group.add(water);

    // River surface ribbon at consistent level above terrain bed
    const riverCurve = new THREE.CatmullRomCurve3(RIVER_PTS.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const pts = riverCurve.getPoints(60).map((p) => ({ x: p.x, z: p.z }));
    const rg = buildRibbon(pts, 24, 0, 20);
    rg.translate(0, 3.2 - terrainHeight(pts[20].x, pts[20].z), 0);
    // River uses simple flat translucent material positioned relative to channel water level
    rg.dispose();
    const riverGeo = buildRibbon(pts.map((p) => ({ x: p.x, z: p.z })), 24, 0, 20);
    // Recompute vertices at fixed y = 3.1 in valley floor
    const rp = riverGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) rp.setY(i, 3.2);
    const riverMat = new THREE.MeshStandardMaterial({ color: 0x238fa8, roughness: 0.2, metalness: 0.25 });
    const riverMesh = new THREE.Mesh(riverGeo, riverMat);
    this.group.add(riverMesh);
  }

  private addNode(x: number, z: number): number {
    const n = this.nodes.length;
    this.nodes.push({ x, z, adj: [] });
    return n;
  }

  private linkNodes(a: number, b: number): void {
    if (a === b) return;
    if (!this.nodes[a].adj.includes(b)) this.nodes[a].adj.push(b);
    if (!this.nodes[b].adj.includes(a)) this.nodes[b].adj.push(a);
  }

  private buildRoadsAndGraph(): void {
    const highwayTex = makeAsphaltTexture(true);
    const geoms: THREE.BufferGeometry[] = [];
    const nodeGrid = new Map<string, number[]>();

    for (let hi = 0; hi < HIGHWAYS.length; hi++) {
      const hw = HIGHWAYS[hi];
      const curve = new THREE.CatmullRomCurve3(hw.points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
      const length = curve.getLength();
      const divisions = Math.max(24, Math.ceil(length / 14));
      const samples = curve.getPoints(divisions).map((v) => ({ x: v.x, z: v.z }));
      // Keep roads outside city asphalt squares (within 258 of center) to avoid coplanar overlap
      const filtered = samples.filter((p) => !CITIES.some((c) => Math.abs(p.x - c.x) < 258 && Math.abs(p.z - c.z) < 258));
      this.highwaysPts.push(filtered.length > 4 ? filtered : samples);
      geoms.push(buildRibbon(samples, hw.kind === 'motorway' ? 23 : 18, 0.22 + hi * 0.001));

      let prevIdx = -1;
      for (let i = 0; i < samples.length; i += 4) {
        const p = samples[i];
        const idx = this.addNode(p.x, p.z);
        if (prevIdx !== -1) this.linkNodes(prevIdx, idx);
        prevIdx = idx;
        const k = `${Math.floor(p.x / 30)},${Math.floor(p.z / 30)}`;
        const arr = nodeGrid.get(k) ?? [];
        arr.push(idx);
        nodeGrid.set(k, arr);
      }
    }
    // River bridge deck sits slightly higher than road ribbon so cars don't dip into water
    const bridgePlate = new THREE.Mesh(new THREE.BoxGeometry(22, 4.8, 68), new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.85 }));
    bridgePlate.position.set(BRIDGE_X, 4.9, BRIDGE_Z);
    bridgePlate.rotation.y = Math.atan2(BRIDGE_TAN_X, BRIDGE_TAN_Z);
    bridgePlate.receiveShadow = true;
    this.group.add(bridgePlate);

    const merged = mergeGeometries(geoms, false)!;
    geoms.forEach((g) => g.dispose());
    const roadMesh = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ map: highwayTex, roughness: 0.88, metalness: 0.02 }));
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    // City avenue graph nodes (grid pitch 64)
    for (const c of CITIES) {
      const mapLocal = new Map<number, number>();
      for (let ix = -4; ix <= 4; ix++) {
        for (let iz = -4; iz <= 4; iz++) {
          const id = this.addNode(c.x + ix * 64, c.z + iz * 64);
          mapLocal.set(ix * 10 + iz, id);
        }
      }
      for (let ix = -4; ix <= 4; ix++) for (let iz = -4; iz <= 4; iz++) {
        const id = mapLocal.get(ix * 10 + iz)!;
        if (ix < 4) this.linkNodes(id, mapLocal.get((ix + 1) * 10 + iz)!);
        if (iz < 4) this.linkNodes(id, mapLocal.get(ix * 10 + iz + 1)!);
      }
    }

    // Spatially link nearby nodes (highway-city transitions and nearby junctions)
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const cx = Math.floor(n.x / 30), cz = Math.floor(n.z / 30);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const arr = nodeGrid.get(`${cx + dx},${cz + dz}`);
        if (!arr) continue;
        for (const j of arr) {
          if (j <= i) continue;
          const m = this.nodes[j];
          if (Math.hypot(n.x - m.x, n.z - m.z) < 38) this.linkNodes(i, j);
        }
      }
    }
  }

  private addPalm(x: number, y: number, z: number, scale: number): void {
    this.palmTrunks.push({ x, y, z, s: scale, tilt: (hash2(Math.floor(x), Math.floor(z)) - 0.5) * 0.12 });
  }

  private buildCities(): void {
    const asphaltPlain = makeAsphaltTexture(false);
    const cityGroundMat = new THREE.MeshStandardMaterial({ map: asphaltPlain, roughness: 0.92 });
    cityGroundMat.map!.repeat.set(1, 1);
    const slabMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.87 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
    const awningMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
    const archMat = new THREE.MeshStandardMaterial({ map: this.archTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
    const winMat = new THREE.MeshStandardMaterial({ map: this.windowTex, roughness: 0.4, metalness: 0.2 });
    const glowMat = new THREE.MeshBasicMaterial({ map: this.glowTex, alphaTest: 0.5, side: THREE.DoubleSide });

    const markingBucket = new InstanceBucket();
    const lampPoleBucket = new InstanceBucket();
    const lampHeadBucket = new InstanceBucket();
    const lampGlowPositions: { x: number; y: number; z: number }[] = [];

    for (const c of CITIES) {
      const rng = mulberry32(c.nameFr.charCodeAt(0) * 997 + Math.abs(c.x) * 13);
      const cityGroup = new THREE.Group();
      this.group.add(cityGroup);

      // Continuous asphalt square with raised sidewalk blocks forming grid streets
      const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(530, 530), cityGroundMat);
      groundPlane.rotation.x = -Math.PI / 2;
      groundPlane.position.set(c.x, c.baseY + 0.08, c.z);
      groundPlane.receiveShadow = true;
      cityGroup.add(groundPlane);

      const slabBucket = new InstanceBucket();
      const wallBucket = new InstanceBucket();
      const roofBucket = new InstanceBucket();
      const hutBucket = new InstanceBucket();
      const doorBucket = new InstanceBucket();
      const awningBucket = new InstanceBucket();
      const bandBucket = new InstanceBucket();
      const tradArchBucket = new InstanceBucket();
      const modernWinBucket = new InstanceBucket();
      const glowWinBucket = new InstanceBucket();
      const potBucket = new InstanceBucket();
      const poleBucket = new InstanceBucket();
      const dishBucket = new InstanceBucket();

      const localLms = LANDMARKS.filter((l) => l.cityId === c.id && !l.absolute).map((l) => ({ ...l, wx: c.x + l.dx, wz: c.z + l.dz }));

      for (let bxI = -4; bxI < 4; bxI++) {
        for (let bzI = -4; bzI < 4; bzI++) {
          const blx = (bxI + 0.5) * 64, blz = (bzI + 0.5) * 64;
          slabBucket.add(c.x + blx, c.baseY + 0.24, c.z + blz, 48.5, 0.34, 48.5, 0xdecdb4);

          for (const ox of [-12.5, 12.5]) for (const oz of [-12.5, 12.5]) {
            const lx = blx + ox, lz = blz + oz;
            const wx = c.x + lx, wz = c.z + lz;
            let skip = false;
            for (const lm of localLms) {
              if (Math.hypot(wx - lm.wx, wz - lm.wz) < lm.radius + 13) { skip = true; break; }
            }
            if (skip) continue;

            const w = 14.5 + rng() * 3.6, d = 14.5 + rng() * 3.6;
            let floors = 2 + Math.floor(rng() * 3);
            if (c.id === 'casablanca') floors = 4 + Math.floor(rng() * 5);
            else if (c.id === 'rabat' || c.id === 'tangier') floors = 3 + Math.floor(rng() * 4);
            else if (c.id === 'chefchaouen') floors = 1 + Math.floor(rng() * 3);
            if (rng() < 0.12 && c.id !== 'chefchaouen') floors = 1 + Math.floor(rng() * 2); // low riad / garden house
            const fh = c.id === 'casablanca' ? 3.4 : 3.55;
            const h = floors * fh + 1.4;
            const color = c.palette[Math.floor(rng() * c.palette.length)];
            const base = c.baseY + 0.41;
            wallBucket.add(wx, base + h / 2, wz, w, h, d, color);
            const roofCol = c.roofPalette[Math.floor(rng() * c.roofPalette.length)];
            const flatGreen = c.id !== 'casablanca' && rng() < (c.id === 'marrakech' ? 0.09 : 0.16);
            roofBucket.add(wx, base + h + 0.22, wz, w + 0.5, 0.45, d + 0.5, flatGreen ? 0x2c7d55 : roofCol);
            // Roof parapet edge trim and stairwell hut
            hutBucket.add(wx + (rng() - 0.5) * 4, base + h + 1.4, wz + (rng() - 0.5) * 4, 3.6, 2.4, 3.4, color);
            if (rng() < 0.45) dishBucket.add(wx - 3, base + h + 0.9, wz + 3, 1.6, 0.35, 1.6, 0xe8e4dc, rng() * 6.2, 0.7);
            if (rng() < 0.3) poleBucket.add(wx + 4, base + h + 2, wz - 4, 0.12, 4, 0.12, 0x555c63);

            const isModern = c.id === 'casablanca' || (c.id === 'rabat' && rng() < 0.35) || (c.id === 'tangier' && rng() < 0.25);
            const winBucket = isModern ? modernWinBucket : tradArchBucket;
            const cols = 3;
            for (let f = 0; f < floors; f++) {
              const wy = base + 1.2 + f * fh;
              for (let col = 0; col < cols; col++) {
                const oxw = -w / 2 + ((col + 0.5) * w) / cols;
                const ozw = -d / 2 + ((col + 0.5) * d) / cols;
                const ww = isModern ? 2.5 : 2.5, wh = isModern ? 2.2 : 2.9;
                winBucket.add(wx + oxw, wy + wh / 2, wz + d / 2 + 0.08, ww, wh, 1, 0xffffff);
                winBucket.add(wx + oxw, wy + wh / 2, wz - d / 2 - 0.08, ww, wh, 1, 0xffffff, Math.PI);
                winBucket.add(wx + w / 2 + 0.08, wy + wh / 2, wz + ozw, ww, wh, 1, 0xffffff, Math.PI / 2);
                winBucket.add(wx - w / 2 - 0.08, wy + wh / 2, wz + ozw, ww, wh, 1, 0xffffff, -Math.PI / 2);
                if (!isModern && hash2(Math.floor(wx * 7 + col), Math.floor(wz * 3 + f * 11)) < 0.28) {
                  glowWinBucket.add(wx + oxw, wy + wh / 2, wz + d / 2 + 0.13, ww * 0.92, wh * 0.92, 1, 0xffffff);
                  glowWinBucket.add(wx + oxw, wy + wh / 2, wz - d / 2 - 0.13, ww * 0.92, wh * 0.92, 1, 0xffffff, Math.PI);
                  glowWinBucket.add(wx + w / 2 + 0.13, wy + wh / 2, wz + ozw, ww * 0.92, wh * 0.92, 1, 0xffffff, Math.PI / 2);
                  glowWinBucket.add(wx - w / 2 - 0.13, wy + wh / 2, wz + ozw, ww * 0.92, wh * 0.92, 1, 0xffffff, -Math.PI / 2);
                }
              }
              // Chefchaouen flower pots & blue base band
              if (c.id === 'chefchaouen' && f % 2 === 0) {
                potBucket.add(wx - 2, wy + 0.2, wz + d / 2 + 0.35, 0.7, 0.6, 0.7, 0xd9653b);
                potBucket.add(wx + 2, wy + 0.2, wz - d / 2 - 0.35, 0.7, 0.6, 0.7, 0xd9653b);
              }
            }
            if (c.id === 'chefchaouen') {
              bandBucket.add(wx, base + 1.1, wz, w + 0.08, 2.2, d + 0.08, 0x1f66a8);
            }
            // Cedar or painted blue street doors + shop awnings
            const doorCol = c.id === 'chefchaouen' ? 0x15539c : 0x5d381f;
            doorBucket.add(wx, base + 1.45, wz + d / 2 + 0.12, 1.9, 2.9, 0.2, doorCol);
            doorBucket.add(wx, base + 1.45, wz - d / 2 - 0.12, 1.9, 2.9, 0.2, doorCol);
            if (rng() < 0.72) {
              const awnColors = [0xc83b32, 0x237a53, 0x2b6cb0, 0xd98b26];
              awningBucket.add(wx, base + 3.4, wz + d / 2 + 0.95, 6.2, 0.22, 2.0, awnColors[Math.floor(rng() * 4)], 0, 0.22);
              awningBucket.add(wx + w / 2 + 0.95, base + 3.4, wz, 2.0, 0.22, 6.2, awnColors[Math.floor(rng() * 4)], 0, 0, -0.22);
            }
            this.addBoxCollider(wx, wz, w / 2, d / 2);
          }

          // Street palms along sidewalks of selected blocks
          if ((bxI + bzI) % 2 === 0) {
            this.addPalm(c.x + blx - 23, c.baseY + 0.4, c.z + blz, 0.95 + rng() * 0.25);
            this.addPalm(c.x + blx + 23, c.baseY + 0.4, c.z + blz, 0.95 + rng() * 0.25);
          }
        }
      }

      // Medina walls & crenellations around historic core with road openings
      const wallColor = c.id === 'chefchaouen' ? 0x6cb5e8 : c.palette[1];
      const medinaWall = new InstanceBucket();
      for (let i = -252; i <= 252; i += 12) {
        if (Math.abs(i) < 14 || (Math.abs(i) % 64 < 14)) continue;
        for (const [wx, wz, ww, wd] of [
          [c.x + i, c.z - 266, 11, 3], [c.x + i, c.z + 266, 11, 3],
          [c.x - 266, c.z + i, 3, 11], [c.x + 266, c.z + i, 3, 11],
        ] as const) {
          medinaWall.add(wx, c.baseY + 4.2, wz, ww, 8.2, wd, wallColor);
          medinaWall.add(wx, c.baseY + 8.8, wz, ww * 0.45, 1.2, wd * 0.45, wallColor);
        }
      }

      // Center dashed lane lines & crosswalk stripes on avenues
      for (let a = -4; a <= 4; a++) {
        const lane = a * 64;
        for (let seg = -4; seg < 4; seg++) {
          const mid = seg * 64 + 32;
          for (const delta of [-16, 0, 16]) {
            markingBucket.add(c.x + lane, c.baseY + 0.13, c.z + mid + delta, 0.28, 0.03, 5.5, 0xf5ca58);
            markingBucket.add(c.x + mid + delta, c.baseY + 0.13, c.z + lane, 5.5, 0.03, 0.28, 0xf5ca58);
          }
        }
      }
      for (let ix = -3; ix <= 3; ix++) for (let iz = -3; iz <= 3; iz++) {
        if ((ix + iz) % 2 !== 0) continue;
        const nx = c.x + ix * 64, nz = c.z + iz * 64;
        for (let s = -2; s <= 2; s++) {
          markingBucket.add(nx + s * 1.8, c.baseY + 0.135, nz - 9.5, 1.0, 0.03, 3.4, 0xf3efe4);
          markingBucket.add(nx + s * 1.8, c.baseY + 0.135, nz + 9.5, 1.0, 0.03, 3.4, 0xf3efe4);
          markingBucket.add(nx - 9.5, c.baseY + 0.135, nz + s * 1.8, 3.4, 0.03, 1.0, 0xf3efe4);
          markingBucket.add(nx + 9.5, c.baseY + 0.135, nz + s * 1.8, 3.4, 0.03, 1.0, 0xf3efe4);
        }
      }

      // Streetlights along main avenues
      for (let i = -240; i <= 240; i += 32) {
        for (const s of [-1, 1]) {
          const lx = c.x + s * 10.2, lz = c.z + i;
          lampPoleBucket.add(lx, c.baseY + 3.2, lz, 0.18, 6.4, 0.18, 0x39424a);
          lampHeadBucket.add(lx, c.baseY + 6.45, lz, 0.7, 0.35, 1.1, 0xffffff);
          lampGlowPositions.push({ x: lx, y: c.baseY + 0.2, z: lz });
          const l2z = c.z + s * 10.2, l2x = c.x + i;
          lampPoleBucket.add(l2x, c.baseY + 3.2, l2z, 0.18, 6.4, 0.18, 0x39424a);
          lampHeadBucket.add(l2x, c.baseY + 6.45, l2z, 1.1, 0.35, 0.7, 0xffffff);
          lampGlowPositions.push({ x: l2x, y: c.baseY + 0.2, z: l2z });
        }
      }

      // City entrance monumental gate towers on north & south main avenue
      for (const s of [-1, 1]) {
        const gz = c.z + s * 266;
        for (const sx of [-1, 1]) {
          boxCGeo(cityGroup, c.x + sx * 12.5, c.baseY, gz, 5, 16, 6, c.palette[0], c.baseY);
          this.addBoxCollider(c.x + sx * 12.5, gz, 2.5, 3);
        }
        boxCGeo(cityGroup, c.x, c.baseY + 12.5, gz, 20, 3.5, 5.5, c.palette[1], c.baseY);
      }

      const buildAdd = (b: InstanceBucket, geom: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
        const m = b.build(geom, mat, shadow, true);
        if (m) cityGroup.add(m);
      };
      buildAdd(slabBucket, UNIT_BOX, slabMat, false);
      buildAdd(wallBucket, UNIT_BOX, wallMat, true);
      buildAdd(roofBucket, UNIT_BOX, roofMat, false);
      buildAdd(hutBucket, UNIT_BOX, wallMat, true);
      buildAdd(doorBucket, UNIT_BOX, doorMat, false);
      buildAdd(awningBucket, UNIT_BOX, awningMat, false);
      buildAdd(bandBucket, UNIT_BOX, wallMat, false);
      buildAdd(potBucket, UNIT_CYL, doorMat, false);
      buildAdd(poleBucket, UNIT_CYL, roofMat, false);
      buildAdd(dishBucket, UNIT_CYL, wallMat, false);
      buildAdd(tradArchBucket, new THREE.PlaneGeometry(1, 1), archMat, false);
      buildAdd(modernWinBucket, new THREE.PlaneGeometry(1, 1), winMat, false);
      const gw = glowWinBucket.build(new THREE.PlaneGeometry(1, 1), glowMat, false, false);
      if (gw) { cityGroup.add(gw); this.nightWindowMeshes.push(gw); }
      buildAdd(medinaWall, UNIT_BOX, wallMat, true);
    }

    const markMesh = markingBucket.build(UNIT_BOX, new THREE.MeshStandardMaterial({ roughness: 0.8 }), false, false);
    if (markMesh) { markMesh.frustumCulled = false; this.group.add(markMesh); }
    const poleMesh = lampPoleBucket.build(UNIT_BOX, new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.4 }), false, false);
    if (poleMesh) { poleMesh.frustumCulled = false; this.group.add(poleMesh); }
    const headMesh = lampHeadBucket.build(UNIT_BOX, this.lampMat, false, false);
    if (headMesh) { headMesh.frustumCulled = false; this.group.add(headMesh); }

    const glowGeo = new THREE.CircleGeometry(9, 16);
    glowGeo.rotateX(-Math.PI / 2);
    const glowBucket = new InstanceBucket();
    for (const p of lampGlowPositions) glowBucket.add(p.x, p.y, p.z, 1, 1, 1, 0xffffff);
    this.groundGlowMesh = glowBucket.build(glowGeo, this.groundGlowMat, false, false);
    if (this.groundGlowMesh) { this.groundGlowMesh.frustumCulled = false; this.group.add(this.groundGlowMesh); }
  }

  private buildCountrysideProps(): void {
    // Atlas & desert rocks, argan trees, oasis palms, desert camp at (1450,1430)
    const rockBucket = new InstanceBucket();
    const trunkBucket = new InstanceBucket();
    const canopyBucket = new InstanceBucket();
    const rng = mulberry32(2026);
    for (let i = 0; i < 480; i++) {
      const x = -1100 + rng() * 2850, z = -1350 + rng() * 3250;
      const ry0 = terrainHeight(x, z);
      if (ry0 < 1 || ry0 > 68) continue;
      if (CITIES.some((c) => Math.hypot(x - c.x, z - c.z) < 330)) continue;
      let nearRoad = false;
      for (const pts of this.highwaysPts) {
        for (let j = 0; j < pts.length; j += 3) {
          if (Math.hypot(pts[j].x - x, pts[j].z - z) < 26) { nearRoad = true; break; }
        }
        if (nearRoad) break;
      }
      if (nearRoad) continue;
      const y = terrainHeight(x, z);
      if (rng() < 0.35) {
        const s = 2 + rng() * 6;
        rockBucket.add(x, y + s * 0.3, z, s * 1.4, s * 0.8, s, 0xc4a37a, rng() * 6, rng() * 0.3);
      } else {
        trunkBucket.add(x, y + 1.5, z, 0.5, 3, 0.5, 0x6b4c32);
        const c = rng() < 0.5 ? 0x5c7d3d : 0x738b46;
        canopyBucket.add(x, y + 3.8, z, 5.5 + rng() * 2, 3.6 + rng(), 5.5 + rng() * 2, c, rng() * 6);
      }
    }
    for (const b of [
      [rockBucket, UNIT_SPHERE, this.matStandard],
      [trunkBucket, UNIT_CYL, this.matStandard],
      [canopyBucket, UNIT_SPHERE, this.matStandard],
    ] as const) {
      const m = b[0].build(b[1], b[2], true, true);
      if (m) this.group.add(m);
    }

    // Sahara desert camp: mudbrick kasbah, tents, camp fire ring, camel caravan
    const col = new GeoCollector();
    const dx = this.desertCenter.x, dz = this.desertCenter.z;
    const dy = terrainHeight(dx, dz);
    for (const [ox, oz] of [[-24, -20], [24, -20], [-24, 20], [24, 20]] as const) {
      boxC(col, 'm', 0xb86d42, dx + ox, dy - 1, dz + oz, 9, 15, 9);
    }
    boxC(col, 'm', 0xc17b4d, dx, dy, dz - 20, 48, 7, 3);
    boxC(col, 'm', 0xc17b4d, dx, dy, dz + 20, 48, 7, 3);
    for (const [ox, oz, colHex] of [[-8, 2, 0xf1e3c6], [10, 4, 0xc84136], [0, -9, 0xf4ead4]] as const) {
      col.add('m', UNIT_CONE8, colHex, dx + ox, dy + 3.2, dz + oz, 10, 5.5, 10);
    }
    for (let i = 0; i < 6; i++) {
      const cx = dx + 40 + i * 7.5, cz = dz - 16 + Math.sin(i) * 4;
      const cy = terrainHeight(cx, cz);
      // Stylized dromedary camel: body, hump, neck, head, legs, saddle blanket
      col.add('m', UNIT_SPHERE, 0xb9824b, cx, cy + 2.2, cz, 3.4, 2.1, 1.5);
      col.add('m', UNIT_SPHERE, 0xa8723e, cx - 0.2, cy + 3.25, cz, 1.5, 1.4, 1.2);
      col.add('m', UNIT_BOX, 0xb9824b, cx - 1.55, cy + 2.4, cz, 0.65, 2.2, 0.65, 0, 0, -0.4);
      col.add('m', UNIT_BOX, 0xb9824b, cx - 2.2, cy + 4.0, cz, 1.0, 0.6, 0.6);
      for (const lx of [-1.1, 1.1]) for (const lz of [-0.45, 0.45]) boxC(col, 'm', 0x8d5f36, cx + lx, cy, cz + lz, 0.3, 1.9, 0.3);
      boxC(col, 'm', 0xc1272d, cx + 0.1, cy + 2.6, cz, 1.4, 0.3, 1.65);
    }
    // Desert highway guide palms near camp
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      this.addPalm(dx + Math.cos(a) * 42, dy, dz + Math.sin(a) * 38, 1.2);
    }
    col.buildInto(this.group, { m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }) });
  }

  private buildPalms(): void {
    // Extra highway & oasis palms
    const rng = mulberry32(777);
    for (const pts of this.highwaysPts) {
      for (let i = 6; i < pts.length - 6; i += 9) {
        if (rng() < 0.45) {
          const p = pts[i];
          this.addPalm(p.x + 16 + rng() * 8, terrainHeight(p.x + 20, p.z), p.z + 4, 1.1 + rng() * 0.3);
        }
      }
    }
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 7.5, 7);
    trunkGeo.translate(0, 3.75, 0);
    const trunkBucket = new InstanceBucket();
    // Crown: 9 faceted drooping fronds merged with vertex colors
    const fronds: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const fg = new THREE.IcosahedronGeometry(1, 0);
      fg.scale(0.85, 0.28, 4.4);
      fg.rotateX(0.32);
      fg.translate(0, 7.6, -2.2);
      fg.rotateY(a);
      fronds.push(fg.index ? fg.toNonIndexed() : fg);
    }
    for (const f of fronds) if (f.attributes.uv) f.deleteAttribute('uv');
    const crownGeo = mergeGeometries(fronds, false)!;
    const crownColors = new Float32Array(crownGeo.attributes.position.count * 3);
    for (let i = 0; i < crownGeo.attributes.position.count; i++) {
      crownColors[i * 3] = 0.24; crownColors[i * 3 + 1] = 0.52; crownColors[i * 3 + 2] = 0.26;
    }
    crownGeo.setAttribute('color', new THREE.BufferAttribute(crownColors, 3));
    const crownBucket = new InstanceBucket();
    for (const t of this.palmTrunks) {
      trunkBucket.add(t.x, t.y, t.z, t.s, t.s, t.s, 0x7d5a3a, 0, t.tilt);
      crownBucket.add(t.x + Math.sin(t.tilt) * 7 * t.s, t.y, t.z, t.s, t.s, t.s, 0xffffff, hash2(Math.floor(t.x), Math.floor(t.z)) * 6.28);
    }
    const tm = trunkBucket.build(trunkGeo, new THREE.MeshStandardMaterial({ roughness: 0.95 }), true, true);
    const cm = crownBucket.build(crownGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), true, false);
    if (tm) { tm.frustumCulled = false; this.group.add(tm); }
    if (cm) { cm.frustumCulled = false; this.group.add(cm); }
  }

  private buildStreetProps(): void {
    // Street benches, bus shelters & Moroccan flagpoles at city approaches
    const benchBucket = new InstanceBucket();
    for (const c of CITIES) {
      for (let i = -3; i <= 3; i++) {
        benchBucket.add(c.x + 11.8, c.baseY + 0.9, c.z + i * 48, 0.7, 0.55, 2.8, 0x7a4f2b);
        benchBucket.add(c.x - 11.8, c.baseY + 0.9, c.z + i * 48, 0.7, 0.55, 2.8, 0x7a4f2b);
      }
      this.addFlag(c.x + 14, c.baseY, c.z + 14, 1.25);
      this.addFlag(c.x - 14, c.baseY, c.z - 14, 1.25);
      this.addFlag(c.x, c.baseY, c.z - 270, 1.6);
    }
    const bm = benchBucket.build(UNIT_BOX, this.matStandard, true, true);
    if (bm) this.group.add(bm);
  }

  private addFlag(x: number, y: number, z: number, scale = 1): void {
    const col = new GeoCollector();
    boxC(col, 'm', 0xc5ccd3, x, y, z, 0.16 * scale, 13 * scale, 0.16 * scale);
    col.add('m', UNIT_SPHERE, 0xd9ad42, x, y + 13.2 * scale, z, 0.45 * scale, 0.45 * scale, 0.45 * scale);
    col.buildInto(this.group, { m: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.4 }) }, false, false);
    const geo = new THREE.PlaneGeometry(5.4 * scale, 3.6 * scale, 10, 6);
    geo.translate(2.7 * scale, 0, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: this.flagTex, side: THREE.DoubleSide, roughness: 0.7 }));
    mesh.position.set(x + 0.08, y + 11 * scale, z);
    mesh.castShadow = true;
    this.group.add(mesh);
    this.flags.push({ mesh, base: new Float32Array(geo.attributes.position.array as Float32Array), phase: x * 0.01 + z * 0.01 });
  }

  private buildServices(): void {
    for (const c of CITIES) {
      this.services.push({ x: c.x + 256, z: c.z + 64, kind: 'fuel', cityId: c.id, label: `محطة وقود ${c.nameAr}` });
      this.services.push({ x: c.x - 256, z: c.z - 64, kind: 'garage', cityId: c.id, label: `ورشة ${c.nameAr}` });
    }
    const col = new GeoCollector();
    for (const s of this.services) {
      const y = terrainHeight(s.x, s.z);
      if (s.kind === 'fuel') {
        boxC(col, 'm', 0xe8e4dc, s.x + 5, y, s.z, 4, 9, 28);
        boxC(col, 'm', 0xc92a2a, s.x, y + 8.5, s.z, 16, 1.2, 30);
        boxC(col, 'm', 0xffffff, s.x, y + 9.7, s.z, 16.5, 0.4, 30.5);
        for (const oz of [-8, 0, 8]) boxC(col, 'm', 0xc92a2a, s.x - 3, y, s.z + oz, 1.2, 2.6, 1.2);
      } else {
        boxC(col, 'm', 0x5b6670, s.x + 6, y, s.z, 10, 9, 26);
        boxC(col, 'm', 0x2f9e68, s.x, y + 9, s.z, 18, 1, 28);
        boxC(col, 'm', 0x242b32, s.x + 0.9, y + 0.2, s.z - 5, 0.3, 6.5, 7);
        boxC(col, 'm', 0x242b32, s.x + 0.9, y + 0.2, s.z + 5, 0.3, 6.5, 7);
      }
      this.addFlag(s.x + 7, y, s.z - 11, 0.85);
    }
    col.buildInto(this.group, { m: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }) });
  }

  private buildPedestrians(): void {
    const rng = mulberry32(5150);
    const robes = [0xf1e6cf, 0x2d4f7c, 0x8c4d32, 0x5b6e45, 0xd8c39b, 0x6b3552, 0x2c6b62];
    for (const c of CITIES) {
      for (let i = 0; i < 26; i++) {
        const avenue = (Math.floor(rng() * 7) - 3) * 64 + (rng() < 0.5 ? 10.8 : -10.8);
        const along = (rng() - 0.5) * 380;
        const axis = rng() < 0.5 ? 'x' : 'z';
        const bx = axis === 'x' ? c.x + along : c.x + avenue;
        const bz = axis === 'x' ? c.z + avenue : c.z + along;
        this.pedestrians.push({
          x: bx, y: terrainHeight(bx, bz) + 0.42, z: bz, heading: 0,
          speed: 0.16 + rng() * 0.14, phase: rng() * 6.28, baseX: bx, baseZ: bz, axis,
          span: 10 + rng() * 22, robeColor: robes[Math.floor(rng() * robes.length)],
        });
      }
    }
    const n = this.pedestrians.length;
    const robeGeo = new THREE.CylinderGeometry(0.23, 0.41, 1.46, 7);
    robeGeo.translate(0, 0.78, 0);
    const headGeo = new THREE.IcosahedronGeometry(0.19, 1);
    headGeo.translate(0, 1.68, 0);
    const hatGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.16, 7);
    hatGeo.translate(0, 1.89, 0);
    this.pedBody = new THREE.InstancedMesh(robeGeo, new THREE.MeshStandardMaterial({ roughness: 0.88 }), n);
    this.pedHead = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ color: 0xb8825e, roughness: 0.8 }), n);
    this.pedHat = new THREE.InstancedMesh(hatGeo, new THREE.MeshStandardMaterial({ color: 0xb3242c, roughness: 0.7 }), n);
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      this.pedBody.setColorAt(i, col.setHex(this.pedestrians[i].robeColor));
    }
    this.pedBody.instanceColor!.needsUpdate = true;
    this.pedBody.castShadow = true;
    this.pedBody.frustumCulled = false;
    this.pedHead.frustumCulled = false;
    this.pedHat.frustumCulled = false;
    this.group.add(this.pedBody, this.pedHead, this.pedHat);
  }

  private buildTraffic(): void {
    const colors = [0xe2c286, 0xc92a2a, 0xf1ede2, 0x2a6cb8, 0x444a52, 0xd8972f, 0x2c7d59];
    const routes: { x: number; z: number }[][] = [];
    for (const pts of this.highwaysPts) if (pts.length > 12) routes.push([...pts, ...pts.slice(1, -1).reverse()]);
    // City ring loops for urban traffic
    for (const c of CITIES) {
      const r = 256, pts: { x: number; z: number }[] = [];
      for (let t = -r; t <= r; t += 16) pts.push({ x: c.x + t, z: c.z - r });
      for (let t = -r; t <= r; t += 16) pts.push({ x: c.x + r, z: c.z + t });
      for (let t = r; t >= -r; t -= 16) pts.push({ x: c.x + t, z: c.z + r });
      for (let t = r; t >= -r; t -= 16) pts.push({ x: c.x - r, z: c.z + t });
      routes.push(pts);
    }
    for (let i = 0; i < 22; i++) {
      const route = routes[i % routes.length];
      const t = createTrafficCar(colors[i % colors.length]);
      t.route = route;
      t.seg = (i * 17) % (route.length - 2);
      t.t = (i * 0.37) % 1;
      t.dir = i % 3 === 0 ? -1 : 1;
      t.cruise = 17 + (i % 5) * 3;
      this.traffic.push(t);
      this.group.add(t.mesh);
    }
    this.updateTraffic(0, 0, 0, null, null);
  }

  private buildBirds(): void {
    // V-shaped gull silhouette geometry
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, -0.4, -1.3, 0.25, 0.3, 0, 0, 0.35,
      0, 0, -0.4, 0, 0, 0.35, 1.3, 0.25, 0.3,
    ], 3));
    g.computeVertexNormals();
    this.birds = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0x2c343d, side: THREE.DoubleSide }), 36);
    this.birds.frustumCulled = false;
    this.group.add(this.birds);
  }

  private buildGuideMarkers(): void {
    // Downward pointing glowing chevron diamond
    const g = new THREE.ConeGeometry(1.1, 2.4, 4);
    g.rotateX(Math.PI);
    const m = new THREE.MeshBasicMaterial({ color: 0xffcf40, transparent: true, opacity: 0.92 });
    this.guideMesh = new THREE.InstancedMesh(g, m, 24);
    this.guideMesh.frustumCulled = false;
    this.guideMesh.count = 0;
    this.group.add(this.guideMesh);
  }

  updateTraffic(dt: number, playerX: number, playerZ: number, playerCarPos: { x: number; z: number; speed: number } | null, onBump: ((x: number, z: number, force: number) => void) | null): void {
    for (const t of this.traffic) {
      if (!t.route.length) continue;
      const a = t.route[t.seg], b = t.route[(t.seg + 1) % t.route.length];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      let cruise = t.cruise;
      const nx0 = t.x, nz0 = t.z;
      void nx0; void nz0;
      // Slow down if player is directly ahead
      if (playerCarPos) {
        const dx = playerCarPos.x - t.x, dz = playerCarPos.z - t.z;
        const fwdX = Math.sin(t.heading), fwdZ = -Math.cos(t.heading);
        const ahead = dx * fwdX + dz * fwdZ;
        const side = Math.abs(dx * fwdZ - dz * fwdX);
        if (ahead > 0 && ahead < 22 && side < 4.2) cruise = Math.max(0, (ahead - 8) * 1.5);
      }
      t.speed = lerp(t.speed, cruise, clamp(dt * 2.5, 0, 1));
      t.t += (t.speed * dt * t.dir) / segLen;
      while (t.t >= 1) { t.t -= 1; t.seg = (t.seg + 1) % t.route.length; }
      while (t.t < 0) { t.t += 1; t.seg = (t.seg - 1 + t.route.length) % t.route.length; }
      const p0 = t.route[t.seg], p1 = t.route[(t.seg + 1) % t.route.length];
      const dx = p1.x - p0.x, dz = p1.z - p0.z, dl = Math.hypot(dx, dz) || 1;
      const lane = 4.5 * t.dir;
      const ox = (-dz / dl) * lane, oz = (dx / dl) * lane;
      t.x = p0.x + dx * t.t + ox;
      t.z = p0.z + dz * t.t + oz;
      t.heading = Math.atan2(dx * t.dir, -dz * t.dir);
      t.mesh.position.set(t.x, groundSurfaceHeight(t.x, t.z) + 0.12, t.z);
      t.mesh.rotation.y = -t.heading;
      // Hide traffic far away to keep simulation crisp & frustum clean
      t.mesh.visible = Math.hypot(t.x - playerX, t.z - playerZ) < 650;

      if (playerCarPos && onBump) {
        const d = Math.hypot(playerCarPos.x - t.x, playerCarPos.z - t.z);
        if (d < 3.4 && Math.abs(playerCarPos.speed) > 4) onBump(t.x, t.z, Math.abs(playerCarPos.speed));
      }
    }
  }

  update(
    dt: number, elapsed: number, cameraPos: THREE.Vector3, px: number, pz: number,
    timeOfDay: number, headlightsOn: boolean, inCar: boolean, carYaw: number,
  ): void {
    this.sky.position.copy(cameraPos);
    this.waterMat.uniforms.uTime.value = elapsed;

    // Day / night lighting & palette
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);
    const dayFactor = smoothstep(-0.14, 0.22, sunElev);
    const duskFactor = (1 - Math.abs(sunElev)) * (1 - Math.abs(sunElev)) * smoothstep(-0.35, 0.25, sunElev);
    const night = 1 - smoothstep(-0.2, 0.12, sunElev);

    const topDay = new THREE.Color(0x2a78c4), topNight = new THREE.Color(0x08152e);
    const horDay = new THREE.Color(0xb9d9e8), horGold = new THREE.Color(0xf5a65b), horNight = new THREE.Color(0x1b2d52);
    const top = topNight.clone().lerp(topDay, dayFactor);
    const hor = horNight.clone().lerp(horDay, dayFactor).lerp(horGold, clamp(duskFactor * 0.9, 0, 0.88));
    this.skyMat.uniforms.uTop.value.copy(top);
    this.skyMat.uniforms.uHorizon.value.copy(hor);
    this.skyMat.uniforms.uBottom.value.copy(hor).multiplyScalar(0.78);
    this.skyMat.uniforms.uNight.value = night;
    const sunDir = this.tmpVec.set(Math.cos(sunAngle) * 0.75, sunElev, -0.45).normalize();
    this.skyMat.uniforms.uSunDir.value.copy(sunDir);
    this.waterMat.uniforms.uNight.value = night;

    this.sun.position.set(px + sunDir.x * 180, Math.max(25, sunDir.y * 200), pz + sunDir.z * 180);
    this.sun.target.position.set(px, terrainHeight(px, pz), pz);
    this.sun.intensity = lerp(0.22, 2.7, dayFactor) + duskFactor * 0.3;
    this.sun.color.setHex(duskFactor > 0.35 ? 0xffb46e : 0xfff0d8);
    if (night > 0.6) { this.sun.color.setHex(0x7ea6e8); this.sun.position.set(px + 60, pz + 120, pz - 40); }
    this.hemi.intensity = lerp(0.55, 1.65, dayFactor);
    this.hemi.color.copy(top).lerp(new THREE.Color(0xffffff), 0.45);

    if (this.sceneFog) this.sceneFog.color.copy(hor);

    this.lampMat.emissiveIntensity = lerp(3.2, 0.25, dayFactor);
    const glowWindowsOn = night > 0.3;
    for (const m of this.nightWindowMeshes) m.visible = glowWindowsOn;
    this.groundGlowMat.opacity = night * 0.17;
    const hlActive = inCar && headlightsOn && night > 0.22;
    this.headlight.visible = true;
    this.headlight.intensity = hlActive ? 110 : 0;
    if (inCar || headlightsOn) {
      const fx = Math.sin(carYaw), fz = -Math.cos(carYaw);
      this.headlight.position.set(px + fx * 2.2, terrainHeight(px, pz) + 1.1, pz + fz * 2.2);
      this.headlight.target.position.set(px + fx * 42, terrainHeight(px + fx * 42, pz + fz * 42) + 0.5, pz + fz * 42);
    } else {
      this.headlight.position.set(px, -100, pz);
      this.headlight.target.position.set(px, -110, pz);
    }

    // Flags waving (only near camera for cheap vertex work)
    for (const f of this.flags) {
      if (Math.hypot(f.mesh.position.x - cameraPos.x, f.mesh.position.z - cameraPos.z) > 380) continue;
      const pos = f.mesh.geometry.attributes.position;
      const arr = pos.array as Float32Array;
      const base = f.base;
      for (let i = 0; i < pos.count; i++) {
        const bx = base[i * 3];
        const wave = Math.sin(bx * 1.4 - elapsed * 5.2 + f.phase) * (bx * 0.055) + Math.sin(elapsed * 2.7 + bx) * 0.08;
        arr[i * 3 + 2] = wave;
      }
      pos.needsUpdate = true;
      f.mesh.geometry.computeVertexNormals();
    }

    // Pedestrians strolling along sidewalks
    for (let i = 0; i < this.pedestrians.length; i++) {
      const p = this.pedestrians[i];
      const s = Math.sin(elapsed * p.speed + p.phase);
      const c = Math.cos(elapsed * p.speed + p.phase);
      const along = s * p.span;
      p.x = p.axis === 'x' ? p.baseX + along : p.baseX;
      p.z = p.axis === 'z' ? p.baseZ + along : p.baseZ;
      p.y = terrainHeight(p.x, p.z) + 0.43;
      p.heading = p.axis === 'x' ? (c > 0 ? Math.PI / 2 : -Math.PI / 2) : (c > 0 ? Math.PI : 0);
      this.tmpObj.position.set(p.x, p.y + Math.abs(Math.sin(elapsed * 5 + p.phase)) * 0.035, p.z);
      this.tmpObj.rotation.set(0, -p.heading, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      this.pedBody.setMatrixAt(i, this.tmpObj.matrix);
      this.pedHead.setMatrixAt(i, this.tmpObj.matrix);
      this.pedHat.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.pedBody.instanceMatrix.needsUpdate = true;
    this.pedHead.instanceMatrix.needsUpdate = true;
    this.pedHat.instanceMatrix.needsUpdate = true;

    // Birds circling above the player's general region
    for (let i = 0; i < 36; i++) {
      const flock = Math.floor(i / 12);
      const centers = [CITIES[5], CITIES[3], CITIES[2]];
      const cc = centers[flock];
      const a = elapsed * (0.14 + (i % 5) * 0.01) + i * 0.52;
      const r = 70 + (i % 12) * 6;
      this.tmpObj.position.set(cc.x + Math.cos(a) * r, cc.baseY + 58 + Math.sin(a * 2 + i) * 6, cc.z + Math.sin(a) * r);
      this.tmpObj.rotation.set(0, -a, Math.sin(elapsed * 7 + i) * 0.22);
      this.tmpObj.scale.setScalar(1.1);
      this.tmpObj.updateMatrix();
      this.birds.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.birds.instanceMatrix.needsUpdate = true;

    // Beacons animation
    for (let i = 0; i < this.beacons.length; i++) {
      const b = this.beacons[i];
      if (!b.g.visible) continue;
      b.ring.rotation.z = elapsed * 0.8;
      const pulse = 1 + Math.sin(elapsed * 3 + i) * 0.12;
      b.ring.scale.setScalar(pulse);
      const marker = b.g.getObjectByName('marker');
      if (marker) { marker.rotation.y = elapsed * 2; marker.position.y = 12 + Math.sin(elapsed * 2.5) * 1.2; }
    }
  }

  sceneFog: THREE.Fog | null = null;

  setHeadlightsVisible(visible: boolean): void {
    this.headlight.visible = visible;
  }

  updateGuide(px: number, pz: number, elapsed: number, active: boolean): void {
    this.updateGuideMarkers(px, pz, elapsed, active);
  }
}

function boxCGeo(parent: THREE.Object3D, x: number, bottomY: number, z: number, w: number, h: number, d: number, color: number, _baseY: number): void {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.86 }));
  m.position.set(x, bottomY + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
}
