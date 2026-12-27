import * as THREE from 'three';
import { GeoCollector, InstanceBucket, UNIT_BOX, UNIT_CYL, UNIT_CONE4, UNIT_CONE8, UNIT_SPHERE, archTrim, boxC, cylC } from './geo';
import { getCity, landmarkPos, LANDMARKS } from './worldData';
import type { LandmarkDef } from './types';
import { mulberry32 } from './rng';

export interface LandmarkBuildContext {
  collectors: Record<string, GeoCollector>;
  archBuckets: Record<string, InstanceBucket>;
  zelligeBuckets: Record<string, InstanceBucket>;
  addBoxCollider: (x: number, z: number, hx: number, hz: number) => void;
  addCircleCollider: (x: number, z: number, r: number) => void;
  groundAt: (x: number, z: number) => number;
  addFlag: (x: number, y: number, z: number, scale?: number) => void;
  addPalm: (x: number, z: number, scale: number) => void;
}

export const LANDMARK_MATERIALS = (greenTileMap: THREE.Texture, zelligeMap: THREE.Texture): Record<string, THREE.Material> => ({
  matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02 }),
  tile: new THREE.MeshStandardMaterial({ vertexColors: true, map: greenTileMap, roughness: 0.32, metalness: 0.08 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.72 }),
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0.55 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  zellige: new THREE.MeshStandardMaterial({ vertexColors: true, map: zelligeMap, roughness: 0.4, metalness: 0.05 }),
});

function archPanel(ctx: LandmarkBuildContext, cityId: string, x: number, y: number, z: number, w: number, h: number, face: 'n' | 's' | 'e' | 'w', ryExtra = 0): void {
  const ry = face === 's' ? 0 : face === 'n' ? Math.PI : face === 'e' ? Math.PI / 2 : -Math.PI / 2;
  ctx.archBuckets[cityId].add(x, y + h / 2, z, w, h, 1, 0xffffff, ry + ryExtra);
}

function archesAround(ctx: LandmarkBuildContext, cityId: string, cx: number, baseY: number, cz: number, w: number, d: number, floors: number, cols: number, winW: number, winH: number, floorH: number): void {
  for (let f = 0; f < floors; f++) {
    const y = baseY + 2.5 + f * floorH;
    for (let i = 0; i < cols; i++) {
      const tx = cx - w / 2 + ((i + 0.5) * w) / cols;
      const tz = cz - d / 2 + ((i + 0.5) * d) / cols;
      archPanel(ctx, cityId, tx, y, cz + d / 2 + 0.09, winW, winH, 's');
      archPanel(ctx, cityId, tx, y, cz - d / 2 - 0.09, winW, winH, 'n');
      archPanel(ctx, cityId, cx + w / 2 + 0.09, y, tz, winW, winH, 'e');
      archPanel(ctx, cityId, cx - w / 2 - 0.09, y, tz, winW, winH, 'w');
    }
  }
}

function crenellations(col: GeoCollector, x: number, y: number, z: number, w: number, d: number, color: number): void {
  const nx = Math.max(2, Math.floor(w / 2.6));
  const nz = Math.max(2, Math.floor(d / 2.6));
  for (let i = 0; i <= nx; i++) {
    const px = x - w / 2 + (i / nx) * w;
    boxC(col, 'matte', color, px, y, z - d / 2, 1.2, 1.4, 1);
    boxC(col, 'matte', color, px, y, z + d / 2, 1.2, 1.4, 1);
  }
  for (let i = 1; i < nz; i++) {
    const pz = z - d / 2 + (i / nz) * d;
    boxC(col, 'matte', color, x - w / 2, y, pz, 1, 1.4, 1.2);
    boxC(col, 'matte', color, x + w / 2, y, pz, 1, 1.4, 1.2);
  }
}

function hipRoof(col: GeoCollector, x: number, y: number, z: number, w: number, d: number, h: number, color = 0xffffff): void {
  boxC(col, 'tile', color, x, y, z, w + 2.4, 0.7, d + 2.4);
  col.add('tile', UNIT_CONE4, color, x, y + 0.7 + h / 2, z, w * 0.96, h, d * 0.96, Math.PI / 4);
  col.add('metal', UNIT_SPHERE, 0xd9ad42, x, y + h + 0.6, z, 1.2, 1.2, 1.2);
}

function minaretFinial(col: GeoCollector, x: number, y: number, z: number, scale = 1): void {
  boxC(col, 'metal', 0xd9ad42, x, y, z, 0.42 * scale, 6.2 * scale, 0.42 * scale);
  const radii = [1.05, 0.82, 0.62, 0.44];
  radii.forEach((r, i) => col.add('metal', UNIT_SPHERE, 0xe8bd4e, x, y + (1 + i * 1.55) * scale, z, r * 2 * scale, r * 2 * scale, r * 2 * scale));
}

function zBand(col: GeoCollector, x: number, y: number, z: number, w: number, h: number, d: number): void {
  if (w >= d) {
    const n = Math.max(1, Math.ceil(w / 2.8));
    for (let i = 0; i < n; i++) boxC(col, 'zellige', 0xffffff, x - w / 2 + ((i + 0.5) * w) / n, y, z, w / n + 0.02, h, d);
  } else {
    const n = Math.max(1, Math.ceil(d / 2.8));
    for (let i = 0; i < n; i++) boxC(col, 'zellige', 0xffffff, x, y, z - d / 2 + ((i + 0.5) * d) / n, w, h, d / n + 0.02);
  }
}

function fountain(col: GeoCollector, x: number, y: number, z: number, r = 5): void {
  col.add('zellige', UNIT_CYL, 0xffffff, x, y + 0.45, z, r * 2, 0.9, r * 2);
  col.add('glass', UNIT_CYL, 0x36b6c9, x, y + 0.92, z, (r - 0.5) * 2, 0.12, (r - 0.5) * 2);
  cylC(col, 'zellige', 0xffffff, x, y + 0.9, z, 0.7, 1.1, 2.8);
  col.add('zellige', UNIT_CYL, 0xffffff, x, y + 3.6, z, 4.2, 0.4, 4.2);
}

function lampPost(col: GeoCollector, x: number, y: number, z: number): void {
  cylC(col, 'metal', 0x28333b, x, y, z, 0.12, 0.18, 5.5);
  boxC(col, 'glow', 0xffd98a, x, y + 5.3, z, 0.75, 0.95, 0.75);
  boxC(col, 'metal', 0x28333b, x, y + 6.25, z, 1.05, 0.2, 1.05);
}

function buildKoutoubia(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  const sand = 0xcf7851, sandLight = 0xe0956b, trim = 0xf2dfc2;
  boxC(col, 'matte', trim, x, y, z, 76, 1.2, 62);
  boxC(col, 'matte', sand, x, y + 1.2, z + 5, 58, 13, 36);
  hipRoof(col, x, y + 14.2, z + 5, 58, 36, 7.5);
  boxC(col, 'matte', sandLight, x, y + 1.2, z - 10, 24, 15, 12);
  archesAround(ctx, lm.cityId, x, y + 1.2, z + 5, 58, 36, 1, 9, 4.6, 8.5, 10);

  const mx = x, mz = z - 13;
  boxC(col, 'matte', sand, mx, y + 1.2, mz, 14.5, 66, 14.5);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    boxC(col, 'matte', sandLight, mx + sx * 7.1, y + 1.2, mz + sz * 7.1, 1.3, 66.5, 1.3);
  }
  zBand(col, mx, y + 25, mz, 14.8, 2.4, 14.8);
  zBand(col, mx, y + 47, mz, 14.8, 2.2, 14.8);
  for (const [yy, hh, ww] of [[6, 15, 4.2], [26, 16, 4.8], [49, 12, 3.6], [59, 6, 2.8]] as const) {
    archPanel(ctx, lm.cityId, mx, y + yy, mz + 7.32, ww, hh, 's');
    archPanel(ctx, lm.cityId, mx, y + yy, mz - 7.32, ww, hh, 'n');
    archPanel(ctx, lm.cityId, mx + 7.32, y + yy, mz, ww, hh, 'e');
    archPanel(ctx, lm.cityId, mx - 7.32, y + yy, mz, ww, hh, 'w');
  }
  boxC(col, 'matte', trim, mx, y + 67.2, mz, 16.6, 1.6, 16.6);
  boxC(col, 'matte', sandLight, mx, y + 68.8, mz, 9.5, 9.5, 9.5);
  archesAround(ctx, lm.cityId, mx, y + 68.8, mz, 9.5, 9.5, 1, 1, 4, 7, 8);
  col.add('tile', UNIT_CONE4, 0xffffff, mx, y + 81.2, mz, 11.2, 5.8, 11.2, Math.PI / 4);
  minaretFinial(col, mx, y + 84, mz, 1.1);
  crenellations(col, mx, y + 67.2, mz, 16.5, 16.5, sandLight);

  fountain(col, x + 23, y + 1.2, z + 22, 5.5);
  for (let i = -3; i <= 3; i++) {
    ctx.addPalm(x - 32, z + i * 8.5, 1.05);
    ctx.addPalm(x + 32, z + i * 8.5, 1.05);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) lampPost(col, x + sx * 28, y + 1.2, z + 18 + sz * 10);
  ctx.addFlag(x + 25, y + 14, z - 4, 1.4);
  ctx.addBoxCollider(x, z + 5, 29, 18);
  ctx.addBoxCollider(mx, mz, 7.8, 7.8);
}

function buildSquare(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  const rng = mulberry32(881);
  boxC(col, 'matte', 0xe6c49c, x, y, z, 64, 0.5, 64);
  boxC(col, 'matte', 0xd4ab7e, x, y + 0.5, z, 50, 0.08, 50);
  fountain(col, x, y + 0.58, z, 4.5);
  const stripePairs = [[0xc92a2a, 0xfff1d6], [0x1f6fb2, 0xffffff], [0x1d7a52, 0xffe8a3], [0xd98224, 0xffffff]] as const;
  for (let i = 0; i < 24; i++) {
    const side = Math.floor(i / 6);
    const t = ((i % 6) - 2.5) * 8.8;
    const sx = side === 0 ? x + t : side === 1 ? x + t : side === 2 ? x - 24 : x + 24;
    const sz = side === 0 ? z - 24 : side === 1 ? z + 24 : z + t;
    const pair = stripePairs[i % stripePairs.length];
    const sw = side < 2 ? 6.6 : 4.4, sd = side < 2 ? 4.4 : 6.6;
    boxC(col, 'matte', 0x5d402b, sx, y + 0.55, sz, sw * 0.85, 1.1, sd * 0.85);
    // alternating canopy strips for real striped souk look
    const strips = 6;
    for (let s = 0; s < strips; s++) {
      const frac = (s + 0.5) / strips - 0.5;
      const cw = side < 2 ? sw / strips : sw;
      const cd = side < 2 ? sd : sd / strips;
      boxC(col, 'matte', pair[s % 2], sx + (side < 2 ? frac * sw : 0), y + 3.2, sz + (side < 2 ? 0 : frac * sd), cw + 0.04, 0.3, cd + 0.04);
    }
    for (const ox of [-sw / 2 + 0.2, sw / 2 - 0.2]) for (const oz of [-sd / 2 + 0.2, sd / 2 - 0.2]) {
      boxC(col, 'metal', 0x49392c, sx + ox, y + 0.55, sz + oz, 0.16, 2.8, 0.16);
    }
    if (i % 2 === 0) {
      for (let k = 0; k < 6; k++) col.add('matte', UNIT_SPHERE, 0xf28c1b, sx - 1.4 + k * 0.55, y + 1.8, sz, 0.48, 0.48, 0.48);
    } else {
      boxC(col, 'matte', [0xa32d40, 0x235c99, 0xc89228][i % 3], sx, y + 1.66, sz, sw * 0.7, 0.12, sd * 0.65);
    }
    ctx.addCircleCollider(sx, sz, 2.8);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    lampPost(col, x + Math.cos(a) * 19, y + 0.58, z + Math.sin(a) * 19);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) ctx.addPalm(x + sx * 29, z + sz * 29, 1.15);
  void rng;
}

function buildPalace(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  const sand = 0xd89b72;
  boxC(col, 'matte', 0xe9d2b3, x, y, z, 62, 1.4, 62);
  // Riad perimeter wings around open courtyard
  boxC(col, 'matte', sand, x, y + 1.4, z - 25, 58, 11, 10);
  boxC(col, 'matte', sand, x, y + 1.4, z + 25, 58, 11, 10);
  boxC(col, 'matte', sand, x - 25, y + 1.4, z, 10, 11, 40);
  boxC(col, 'matte', sand, x + 25, y + 1.4, z, 10, 11, 40);
  hipRoof(col, x, y + 12.4, z - 25, 58, 11, 4.5);
  hipRoof(col, x, y + 12.4, z + 25, 58, 11, 4.5);
  hipRoof(col, x - 25, y + 12.4, z, 11, 38, 4.5);
  hipRoof(col, x + 25, y + 12.4, z, 11, 38, 4.5);
  zBand(col, x, y + 8.5, z - 19.9, 40, 1.8, 0.4);
  // Courtyard reflecting pool and orange trees
  boxC(col, 'zellige', 0xffffff, x, y + 1.4, z, 18, 0.5, 8);
  boxC(col, 'glass', 0x4ad0d6, x, y + 1.9, z, 16, 0.08, 6);
  for (const ox of [-13, 13]) for (const oz of [-11, 11]) {
    cylC(col, 'matte', 0x6e482b, x + ox, y + 1.4, z + oz, 0.28, 0.4, 3.5);
    col.add('matte', UNIT_SPHERE, 0x2f7d42, x + ox, y + 5.4, z + oz, 5.2, 4.6, 5.2);
  }
  archPanel(ctx, lm.cityId, x, y + 1.4, z - 19.8, 8, 10, 's');
  ctx.addBoxCollider(x, z - 25, 29, 5);
  ctx.addBoxCollider(x - 25, z, 5, 20);
  ctx.addBoxCollider(x + 25, z, 5, 20);
}

function buildHassan2(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  const marble = 0xf6f1e6, marbleShade = 0xe4dcc9;
  // Seaside esplanade deck extending toward the Atlantic
  boxC(col, 'matte', marbleShade, x - 14, y - 2, z, 132, 4.2, 118);
  boxC(col, 'zellige', 0xffffff, x - 20, y + 2.2, z, 106, 0.12, 92);
  boxC(col, 'matte', marble, x - 8, y + 2.3, z, 74, 27, 52);
  hipRoof(col, x - 8, y + 29.3, z, 74, 52, 13);
  // Massive recessed prayer hall portal and arcades
  boxC(col, 'matte', marbleShade, x + 29.5, y + 2.3, z, 3, 22, 26);
  archPanel(ctx, lm.cityId, x + 31.1, y + 3, z, 16, 22, 'e');
  archesAround(ctx, lm.cityId, x - 8, y + 2.3, z, 74, 52, 1, 11, 5.2, 18, 20);
  zBand(col, x - 8, y + 26.5, z, 75, 2.6, 53);

  const mx = x + 18, mz = z - 28;
  boxC(col, 'matte', marble, mx, y + 2.2, mz, 20, 122, 20);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    boxC(col, 'tile', 0xffffff, mx + sx * 9.5, y + 2.2, mz + sz * 9.5, 1.4, 122, 1.4);
  }
  zBand(col, mx, y + 34, mz, 20.4, 7, 20.4);
  zBand(col, mx, y + 76, mz, 20.4, 6, 20.4);
  zBand(col, mx, y + 106, mz, 20.4, 5, 20.4);
  for (const yy of [12, 44, 84, 114]) {
    const hh = yy === 114 ? 6 : 18;
    const ww = yy === 114 ? 5 : 6.5;
    archPanel(ctx, lm.cityId, mx, y + yy, mz + 10.1, ww, hh, 's');
    archPanel(ctx, lm.cityId, mx, y + yy, mz - 10.1, ww, hh, 'n');
    archPanel(ctx, lm.cityId, mx + 10.1, y + yy, mz, ww, hh, 'e');
    archPanel(ctx, lm.cityId, mx - 10.1, y + yy, mz, ww, hh, 'w');
  }
  boxC(col, 'matte', marbleShade, mx, y + 124.2, mz, 23, 2, 23);
  boxC(col, 'matte', marble, mx, y + 126.2, mz, 14, 11, 14);
  col.add('tile', UNIT_CONE4, 0xffffff, mx, y + 141.5, mz, 17, 8, 17, Math.PI / 4);
  minaretFinial(col, mx, y + 145, mz, 1.35);

  // Colonnades framing the sea courtyard
  for (let i = -5; i <= 5; i++) {
    cylC(col, 'matte', marble, x - 62, y + 2.2, z + i * 8.5, 0.85, 1, 9);
    cylC(col, 'matte', marble, x - 32, y + 2.2, z + i * 8.5, 0.85, 1, 9);
  }
  boxC(col, 'matte', marble, x - 47, y + 11.2, z, 34, 1.6, 96);
  fountain(col, x - 46, y + 2.3, z + 32, 6);
  fountain(col, x - 46, y + 2.3, z - 32, 6);
  for (let i = -3; i <= 3; i++) ctx.addPalm(x - 72, z + i * 14, 1.25);
  ctx.addFlag(x + 24, y + 14, z + 24, 1.8);
  ctx.addBoxCollider(x - 8, z, 37, 26);
  ctx.addBoxCollider(mx, mz, 10.5, 10.5);
}

function buildTwin(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  boxC(col, 'matte', 0xded6c8, x, y, z, 56, 5, 42);
  for (const [ox, h] of [[-14, 86], [14, 96]] as const) {
    boxC(col, 'matte', 0xf2efe8, x + ox, y + 5, z, 22, h, 22);
    for (let f = 0; f < Math.floor(h / 4); f++) {
      const yy = y + 7 + f * 4;
      boxC(col, 'glass', 0x3c647c, x + ox, yy, z, 22.3, 2.1, 22.3);
    }
    boxC(col, 'matte', 0xf7f4ed, x + ox, y + 5 + h, z, 24, 1.8, 24);
    boxC(col, 'metal', 0xb9c4cc, x + ox, y + 6.8 + h, z, 0.6, 12, 0.6);
  }
  boxC(col, 'glass', 0x3c647c, x, y + 5, z + 21.2, 28, 5, 0.4);
  ctx.addBoxCollider(x - 14, z, 12, 12);
  ctx.addBoxCollider(x + 14, z, 12, 12);
}

function buildCorniche(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  boxC(col, 'matte', 0xe9dcc5, x, y, z, 46, 0.9, 64);
  boxC(col, 'matte', 0xd7cbb8, x - 22, y, z, 2, 3.2, 66);
  // El Hank inspired lighthouse with bands
  const lx = x - 14, lz = z - 18;
  cylC(col, 'matte', 0xf4f0e6, lx, y + 0.9, lz, 2.8, 4.4, 28);
  cylC(col, 'matte', 0x2c333b, lx, y + 9, lz, 3.7, 3.9, 4);
  cylC(col, 'matte', 0x2c333b, lx, y + 19, lz, 3.1, 3.3, 3);
  cylC(col, 'matte', 0x222b33, lx, y + 28.9, lz, 4.2, 4.2, 0.8);
  boxC(col, 'glow', 0xffe49a, lx, y + 29.7, lz, 3.4, 3.4, 3.4);
  col.add('tile', UNIT_CONE8, 0xc1272d, lx, y + 35.2, lz, 5, 4, 5);
  // Beach umbrellas & parasols
  const umb = [0xd93838, 0x2878c8, 0xf2b633, 0x22a06b];
  for (let i = 0; i < 10; i++) {
    const ux = x + 4 + (i % 2) * 10, uz = z - 24 + Math.floor(i / 2) * 12;
    cylC(col, 'matte', 0xf6ecd7, ux, y + 0.9, uz, 0.1, 0.1, 3.6);
    col.add('matte', UNIT_CONE8, umb[i % 4], ux, y + 4.7, uz, 6.5, 1.8, 6.5);
  }
  for (let i = -2; i <= 2; i++) ctx.addPalm(x - 10, z + i * 12, 1.15);
  ctx.addCircleCollider(lx, lz, 4.5);
}

function buildHassanTower(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  const pink = 0xd48b63, pinkDark = 0xb9704c, marble = 0xf3ece0;
  boxC(col, 'matte', marble, x, y, z, 104, 1.2, 104);
  // Grid of 100+ unfinished mosque columns
  for (let ix = -7; ix <= 7; ix++) {
    for (let iz = -6; iz <= 6; iz++) {
      if (Math.abs(ix) < 3 && Math.abs(iz) < 3) continue;
      const cx = x + ix * 6.6, cz = z + iz * 6.8;
      if (Math.abs(cx - x) < 13 && Math.abs(cz - z) < 13) continue;
      cylC(col, 'matte', 0xf7f1e7, cx, y + 1.2, cz, 0.72, 0.85, 4.5 + ((ix + iz + 30) % 3) * 0.8);
      boxC(col, 'matte', marble, cx, y + 5.8 + ((ix + iz + 30) % 3) * 0.8, cz, 1.8, 0.4, 1.8);
    }
  }
  const mx = x, mz = z;
  boxC(col, 'matte', pinkDark, mx, y + 1.2, mz, 23, 3, 23);
  boxC(col, 'matte', pink, mx, y + 4.2, mz, 19, 44, 19);
  for (const [yy, hh, ww] of [[9, 15, 6], [28, 14, 5.5]] as const) {
    archPanel(ctx, lm.cityId, mx, y + yy, mz + 9.55, ww, hh, 's');
    archPanel(ctx, lm.cityId, mx, y + yy, mz - 9.55, ww, hh, 'n');
    archPanel(ctx, lm.cityId, mx + 9.55, y + yy, mz, ww, hh, 'e');
    archPanel(ctx, lm.cityId, mx - 9.55, y + yy, mz, ww, hh, 'w');
  }
  zBand(col, mx, y + 44.5, mz, 19.5, 2, 19.5);
  crenellations(col, mx, y + 48.2, mz, 19, 19, pinkDark);
  for (let i = -4; i <= 4; i++) lampPost(col, x + i * 11, y + 1.2, z + 43);
  ctx.addFlag(x - 36, y + 1.2, z - 36, 1.5);
  ctx.addBoxCollider(mx, mz, 11.5, 11.5);
}

function buildOudayas(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  const cream = 0xf6efe1, blue = 0x4b9cd3, sand = 0xd7b98c;
  boxC(col, 'matte', sand, x, y, z, 62, 1, 62);
  // Ramparts with central gateway opening facing south (+z)
  boxC(col, 'matte', sand, x - 18, y + 1, z + 29, 26, 12, 4);
  boxC(col, 'matte', sand, x + 18, y + 1, z + 29, 26, 12, 4);
  boxC(col, 'matte', sand, x, y + 10, z + 29, 10, 3.5, 4);
  boxC(col, 'matte', sand, x, y + 1, z - 29, 62, 12, 4);
  boxC(col, 'matte', sand, x - 29, y + 1, z, 4, 12, 58);
  boxC(col, 'matte', sand, x + 29, y + 1, z, 4, 12, 58);
  crenellations(col, x, y + 13, z, 62, 58, 0xc9a676);
  // Iconic blue lower walls on inner street
  for (const ox of [-18, 18]) {
    for (const oz of [-12, 8]) {
      boxC(col, 'matte', cream, x + ox, y + 1, z + oz, 13, 9, 12);
      boxC(col, 'matte', blue, x + ox, y + 1, z + oz + 6.05, 13.1, 2.4, 0.2);
      boxC(col, 'tile', 0xffffff, x + ox, y + 10, z + oz, 13, 1.2, 12);
      archPanel(ctx, lm.cityId, x + ox, y + 1.1, z + oz + 6.2, 2.6, 4.8, 's');
    }
  }
  // Bab Oudaya monumental horseshoe surround (open passage)
  archTrim(col, x, y + 1, z + 31.15, 10, 12.5, 0xc9996b);
  ctx.addFlag(x, y + 13.5, z - 29, 1.3);
  for (const ox of [-22, 22]) ctx.addPalm(x + ox, z + 21, 1);
  ctx.addBoxCollider(x - 18, z + 29, 13, 2.5);
  ctx.addBoxCollider(x + 18, z + 29, 13, 2.5);
}

function buildMausoleum(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  boxC(col, 'matte', 0xece4d4, x, y, z, 58, 1.6, 58);
  boxC(col, 'matte', 0xfbf8f1, x, y + 1.6, z, 34, 20, 34);
  archesAround(ctx, lm.cityId, x, y + 1.6, z, 34, 34, 1, 4, 5.5, 14, 16);
  zBand(col, x, y + 19.5, z, 34.5, 2.2, 34.5);
  hipRoof(col, x, y + 21.6, z, 35, 35, 9);
  col.add('metal', UNIT_SPHERE, 0xe4b849, x, y + 33.5, z, 9, 6, 9);
  minaretFinial(col, x, y + 36.5, z, 0.9);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    boxC(col, 'matte', 0xfbf8f1, x + sx * 21, y + 1.6, z + sz * 21, 7, 26, 7);
    col.add('tile', UNIT_CONE4, 0xffffff, x + sx * 21, y + 30, z + sz * 21, 9, 5, 9, Math.PI / 4);
  }
  ctx.addBoxCollider(x, z, 18, 18);
}

function buildBabBouJeloud(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  // Three-arch gate with real open central passage (9m wide)
  boxC(col, 'matte', 0xd4aa73, x - 14, y, z, 18, 17, 8);
  boxC(col, 'matte', 0xd4aa73, x + 14, y, z, 18, 17, 8);
  boxC(col, 'matte', 0xd4aa73, x, y + 15, z, 10, 5, 8);
  boxC(col, 'zellige', 0xffffff, x - 14, y + 2, z + 4.08, 15, 12, 0.2);
  boxC(col, 'zellige', 0xffffff, x + 14, y + 2, z + 4.08, 15, 12, 0.2);
  boxC(col, 'tile', 0xffffff, x - 14, y + 1, z + 4.1, 15, 2, 0.25);
  boxC(col, 'tile', 0xffffff, x + 14, y + 1, z + 4.1, 15, 2, 0.25);
  archTrim(col, x, y, z + 4.25, 10, 15, 0x2a72b8);
  archTrim(col, x, y, z - 4.25, 10, 15, 0x2a72b8);
  archPanel(ctx, lm.cityId, x - 12, y + 3, z + 4.25, 6, 10, 's');
  archPanel(ctx, lm.cityId, x + 12, y + 3, z + 4.25, 6, 10, 's');
  crenellations(col, x, y + 20, z, 46, 8, 0xc39861);
  // Flanking octagonal towers
  for (const sx of [-1, 1]) {
    cylC(col, 'matte', 0xcfa26c, x + sx * 23, y, z, 5, 5.4, 21);
    col.add('tile', UNIT_CONE8, 0xffffff, x + sx * 23, y + 23.5, z, 11, 5, 11);
  }
  ctx.addBoxCollider(x - 14, z, 9, 4.5);
  ctx.addBoxCollider(x + 14, z, 9, 4.5);
}

function buildQaraouiyine(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  boxC(col, 'matte', 0xe9d5b1, x, y, z, 68, 1.2, 62);
  boxC(col, 'matte', 0xdfc192, x - 12, y + 1.2, z + 8, 36, 12, 34);
  hipRoof(col, x - 12, y + 13.2, z + 8, 36, 34, 6);
  boxC(col, 'matte', 0xead2a8, x + 18, y + 1.2, z - 8, 26, 15, 28);
  hipRoof(col, x + 18, y + 16.2, z - 8, 26, 28, 6);
  const mx = x - 22, mz = z - 18;
  boxC(col, 'matte', 0xe6cfa5, mx, y + 1.2, mz, 11, 42, 11);
  zBand(col, mx, y + 33, mz, 11.3, 2.2, 11.3);
  archesAround(ctx, lm.cityId, mx, y + 1.2, mz, 11, 11, 2, 1, 3.5, 9, 15);
  boxC(col, 'matte', 0xf3e7ce, mx, y + 43.2, mz, 7.5, 6, 7.5);
  col.add('tile', UNIT_CONE4, 0xffffff, mx, y + 51, mz, 9, 5, 9, Math.PI / 4);
  minaretFinial(col, mx, y + 53.5, mz, 0.75);
  for (let i = 0; i < 6; i++) archPanel(ctx, lm.cityId, x - 26 + i * 7, y + 1.2, z + 25.15, 4, 9, 's');
  ctx.addBoxCollider(x - 12, z + 8, 18, 17);
  ctx.addBoxCollider(x + 18, z - 8, 13, 14);
}

function buildTannery(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  boxC(col, 'matte', 0xb9966a, x, y, z, 56, 1, 56);
  // Surrounding stone workshops with viewing terrace edge
  boxC(col, 'matte', 0xd8b789, x, y + 1, z - 24, 54, 10, 8);
  boxC(col, 'matte', 0xd8b789, x - 24, y + 1, z, 8, 10, 40);
  boxC(col, 'matte', 0xd8b789, x + 24, y + 1, z, 8, 10, 40);
  boxC(col, 'matte', 0xd8b789, x - 17, y + 1, z + 24, 20, 6, 8);
  boxC(col, 'matte', 0xd8b789, x + 17, y + 1, z + 24, 20, 6, 8);
  // 6x7 stone dyeing vats with natural pigments
  const dyes = [0xc9302c, 0xe9b824, 0x1e64b4, 0x8a3d86, 0xf2e9d8, 0x6d4329, 0x2d7f63];
  let k = 0;
  for (let ix = -3; ix < 3; ix++) {
    for (let iz = -3; iz < 4; iz++) {
      const vx = x + ix * 5.6, vz = z + iz * 5.1;
      cylC(col, 'matte', 0xcab193, vx, y + 1, vz, 2.2, 2.35, 0.9);
      col.add('matte', UNIT_CYL, dyes[k % dyes.length], vx, y + 1.91, vz, 3.6, 0.1, 3.6);
      k++;
    }
  }
  for (let i = -2; i <= 2; i++) archPanel(ctx, lm.cityId, x + i * 8, y + 1.2, z - 19.9, 4.2, 7, 's');
  ctx.addBoxCollider(x, z - 24, 27, 4);
  ctx.addBoxCollider(x - 24, z, 4, 20);
  ctx.addBoxCollider(x + 24, z, 4, 20);
}

function buildBluePlaza(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  boxC(col, 'matte', 0x6cb6e8, x, y, z, 52, 0.8, 52);
  boxC(col, 'matte', 0x98d4f5, x, y + 0.8, z, 44, 0.1, 44);
  fountain(col, x, y + 0.9, z, 4.2);
  // Colorful terracotta pots around fountain
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    cylC(col, 'matte', 0xc65d35, x + Math.cos(a) * 8, y + 0.9, z + Math.sin(a) * 8, 0.65, 0.45, 1);
    col.add('matte', UNIT_SPHERE, 0xd94f70, x + Math.cos(a) * 8, y + 2.2, z + Math.sin(a) * 8, 1.6, 1.3, 1.6);
  }
  // Cafe arcades on west/north edges
  boxC(col, 'matte', 0x3f96d4, x - 21, y + 0.8, z, 7, 10, 42);
  boxC(col, 'matte', 0x5babe6, x, y + 0.8, z - 21, 36, 11, 7);
  for (let i = -2; i <= 2; i++) {
    archPanel(ctx, lm.cityId, x - 17.4, y + 0.8, z + i * 8, 4.5, 7.5, 'e');
    archPanel(ctx, lm.cityId, x + i * 6.5, y + 0.8, z - 17.4, 4.5, 7.5, 's');
    boxC(col, 'glow', 0xffcc66, x - 17, y + 6.8, z + i * 8 + 2, 0.6, 0.9, 0.6);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) ctx.addPalm(x + sx * 17, z + sz * 17, 0.9);
  ctx.addBoxCollider(x - 21, z, 3.5, 21);
  ctx.addBoxCollider(x, z - 21, 18, 3.5);
}

function buildBlueKasbah(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  const earth = 0xa65335;
  boxC(col, 'matte', earth, x - 22, y, z + 21, 16, 10, 4);
  boxC(col, 'matte', earth, x + 22, y, z + 21, 16, 10, 4);
  boxC(col, 'matte', earth, x, y, z - 22, 48, 10, 4);
  boxC(col, 'matte', earth, x - 22, y, z, 4, 10, 44);
  boxC(col, 'matte', earth, x + 22, y, z, 4, 10, 44);
  boxC(col, 'matte', earth, x + 12, y, z - 12, 13, 28, 13);
  crenellations(col, x + 12, y + 28, z - 12, 13, 13, 0x8f432b);
  archPanel(ctx, lm.cityId, x + 12, y + 6, z - 5.4, 4.5, 9, 's');
  // Andalusian garden inside
  for (const ox of [-10, 0]) for (const oz of [-8, 4]) {
    ctx.addPalm(x + ox, z + oz, 1);
    col.add('matte', UNIT_SPHERE, 0x2e7d4f, x + ox + 3, y + 1.8, z + oz + 2, 3, 2.5, 3);
  }
  ctx.addBoxCollider(x, z - 22, 24, 2);
  ctx.addBoxCollider(x + 12, z - 12, 6.5, 6.5);
}

function buildBlueAlley(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  const blues = [0x2f86d1, 0x53a8e8, 0x8fd0f4, 0x3d95dc];
  // Flanking blue houses
  boxC(col, 'matte', 0x3d95dc, x - 8, y, z, 8, 12, 42);
  boxC(col, 'matte', 0x64b5ee, x + 8, y, z, 8, 13, 42);
  // Cascading blue stairs (walkable visually; player stays near base or climbs collision-free steps visually)
  for (let i = 0; i < 24; i++) {
    const sy = y + i * 0.28;
    boxC(col, 'matte', blues[i % blues.length], x, sy, z - 20 + i * 1.5, 8, 0.3, 1.55);
    if (i % 3 === 0) {
      for (const sx of [-3.6, 3.6]) {
        cylC(col, 'matte', 0xc75c35, x + sx, sy + 0.3, z - 20 + i * 1.5, 0.5, 0.35, 0.65);
        col.add('matte', UNIT_SPHERE, i % 2 ? 0xe84d8a : 0x3fa34d, x + sx, sy + 1.2, z - 20 + i * 1.5, 1.3, 1.2, 1.3);
      }
    }
  }
  // Overhead decorative arches & bougainvillea
  for (let i = 0; i < 4; i++) {
    const zz = z - 14 + i * 9;
    boxC(col, 'matte', 0x2c7cc4, x, y + 8.5, zz, 9, 0.8, 0.8);
    col.add('matte', UNIT_SPHERE, 0xe6498a, x - 3, y + 9, zz, 3.5, 2, 2.5);
  }
  ctx.addBoxCollider(x - 8, z, 4, 21);
  ctx.addBoxCollider(x + 8, z, 4, 21);
}

function buildTangierKasbah(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  const stone = 0xd5c3a3, dark = 0xb8a07a;
  boxC(col, 'matte', stone, x - 17, y, z + 22, 20, 12, 4);
  boxC(col, 'matte', stone, x + 17, y, z + 22, 20, 12, 4);
  boxC(col, 'matte', stone, x, y + 9, z + 22, 14, 3, 4);
  boxC(col, 'matte', dark, x, y, z - 22, 56, 12, 4);
  boxC(col, 'matte', dark, x - 26, y, z, 4, 12, 46);
  boxC(col, 'matte', dark, x + 26, y, z, 4, 12, 46);
  crenellations(col, x, y + 12, z, 54, 46, stone);
  archTrim(col, x, y, z + 24.2, 13, 12.5, 0xb99a6c);
  // Dar el Makhzen museum pavilion
  boxC(col, 'matte', 0xf3ece0, x - 6, y, z - 8, 24, 11, 18);
  hipRoof(col, x - 6, y + 11, z - 8, 24, 18, 5);
  archPanel(ctx, lm.cityId, x - 6, y, z + 1.1, 5, 8, 's');
  ctx.addFlag(x + 12, y + 12, z - 12, 1.4);
  ctx.addBoxCollider(x - 6, z - 8, 12, 9);
}

function buildSocco(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  col.add('matte', UNIT_CYL, 0xe8dcc8, x, y + 0.35, z, 64, 0.7, 64);
  fountain(col, x, y + 0.7, z, 6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.addPalm(x + Math.cos(a) * 25, z + Math.sin(a) * 25, 1.2);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    lampPost(col, x + Math.cos(a) * 16, y + 0.7, z + Math.sin(a) * 16);
  }
  ctx.addCircleCollider(x, z, 4.8);
}

function buildLighthouse(ctx: LandmarkBuildContext, lm: LandmarkDef, x: number, y: number, z: number): void {
  const col = ctx.collectors[lm.cityId];
  boxC(col, 'matte', 0xcbb99b, x, y - 8, z, 64, 10, 64);
  boxC(col, 'matte', 0xe8dfce, x, y + 2, z, 44, 0.6, 44);
  cylC(col, 'matte', 0xf7f3e9, x, y + 2.6, z, 4.4, 6.2, 36);
  cylC(col, 'matte', 0x2f3842, x, y + 20, z, 5.2, 5.4, 2.4);
  cylC(col, 'matte', 0xe9e4d8, x, y + 38.6, z, 6.2, 6.2, 1);
  boxC(col, 'glow', 0xffe7a8, x, y + 39.6, z, 6.2, 5.2, 6.2);
  col.add('tile', UNIT_CONE8, 0xb8342a, x, y + 47.5, z, 8, 5.5, 8);
  // Keeper house
  boxC(col, 'matte', 0xf5efe4, x + 15, y + 2.6, z - 10, 16, 8, 12);
  hipRoof(col, x + 15, y + 10.6, z - 10, 16, 12, 4, 0xe67c55);
  ctx.addFlag(x - 13, y + 2.6, z + 12, 1.3);
  ctx.addCircleCollider(x, z, 6.5);
  ctx.addBoxCollider(x + 15, z - 10, 8, 6);
}

export function buildAllLandmarks(
  root: THREE.Group,
  greenTileMap: THREE.Texture,
  zelligeMap: THREE.Texture,
  ctxBase: Omit<LandmarkBuildContext, 'collectors' | 'archBuckets' | 'zelligeBuckets'>,
  cityIds: string[],
): Record<string, GeoCollector> {
  const collectors: Record<string, GeoCollector> = {};
  const archBuckets: Record<string, InstanceBucket> = {};
  const zelligeBuckets: Record<string, InstanceBucket> = {};
  for (const id of cityIds) {
    collectors[id] = new GeoCollector();
    archBuckets[id] = new InstanceBucket();
    zelligeBuckets[id] = new InstanceBucket();
  }
  const mats = LANDMARK_MATERIALS(greenTileMap, zelligeMap);
  const ctx: LandmarkBuildContext = { ...ctxBase, collectors, archBuckets, zelligeBuckets };
  void getCity;

  for (const lm of LANDMARKS) {
    const p = landmarkPos(lm);
    // Special lighthouse cliff pad height
    const y = lm.id === 'spartel' ? 12 : ctxBase.groundAt(p.x, p.z) + 0.15;
    switch (lm.kind) {
      case 'koutoubia': buildKoutoubia(ctx, lm, p.x, y, p.z); break;
      case 'square': buildSquare(ctx, lm, p.x, y, p.z); break;
      case 'palace': buildPalace(ctx, lm, p.x, y, p.z); break;
      case 'hassan2': buildHassan2(ctx, lm, p.x, y, p.z); break;
      case 'twin': buildTwin(ctx, lm, p.x, y, p.z); break;
      case 'corniche': buildCorniche(ctx, lm, p.x, y, p.z); break;
      case 'hassantower': buildHassanTower(ctx, lm, p.x, y, p.z); break;
      case 'oudayas': buildOudayas(ctx, lm, p.x, y, p.z); break;
      case 'mausoleum': buildMausoleum(ctx, lm, p.x, y, p.z); break;
      case 'bab': buildBabBouJeloud(ctx, lm, p.x, y, p.z); break;
      case 'qaraouiyine': buildQaraouiyine(ctx, lm, p.x, y, p.z); break;
      case 'tannery': buildTannery(ctx, lm, p.x, y, p.z); break;
      case 'blueplaza': buildBluePlaza(ctx, lm, p.x, y, p.z); break;
      case 'bluekasbah': buildBlueKasbah(ctx, lm, p.x, y, p.z); break;
      case 'bluealley': buildBlueAlley(ctx, lm, p.x, y, p.z); break;
      case 'tangierkasbah': buildTangierKasbah(ctx, lm, p.x, y, p.z); break;
      case 'socco': buildSocco(ctx, lm, p.x, y, p.z); break;
      case 'lighthouse': buildLighthouse(ctx, lm, p.x, y, p.z); break;
    }
  }

  for (const id of cityIds) {
    collectors[id].buildInto(root, mats, true, true);
    const archMat = new THREE.MeshStandardMaterial({
      map: ctxBaseArchTexture,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.8,
    });
    const am = archBuckets[id].build(new THREE.PlaneGeometry(1, 1), archMat, false, false);
    if (am) { am.frustumCulled = true; root.add(am); }
  }
  return collectors;
}

let ctxBaseArchTexture: THREE.Texture;
export function setLandmarkArchTexture(tex: THREE.Texture): void { ctxBaseArchTexture = tex; }
