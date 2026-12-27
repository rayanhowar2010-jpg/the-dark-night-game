import { CITIES, LANDMARKS, landmarkPos } from './worldData';
import { terrainHeight } from './world';
import type { World } from './world';

export const MAP_BOUNDS = { minX: -1620, minZ: -1620, size: 3960 };

export class MapBaker {
  canvas: HTMLCanvasElement;
  constructor(world: World) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1024;
    this.canvas.height = 1024;
    const ctx = this.canvas.getContext('2d')!;
    // Coast / terrain raster base
    const img = ctx.createImageData(1024, 1024);
    const step = MAP_BOUNDS.size / 1024;
    for (let py = 0; py < 1024; py++) {
      const z = MAP_BOUNDS.minZ + (py + 0.5) * step;
      for (let px = 0; px < 1024; px++) {
        const x = MAP_BOUNDS.minX + (px + 0.5) * step;
        const h = terrainHeight(x, z);
        let r = 217, g = 184, b = 132;
        if (h < -2.6) { r = 24; g = 105; b = 146; }
        else if (h < 0.5) { r = 236; g = 214; b = 164; }
        else if (h > 175) { r = 240; g = 238; b = 232; }
        else if (h > 75) { r = 150; g = 125; b = 102; }
        else if (h > 35) { r = 186; g = 160; b = 112; }
        const i = (py * 1024 + px) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const toX = (x: number) => ((x - MAP_BOUNDS.minX) / MAP_BOUNDS.size) * 1024;
    const toY = (z: number) => ((z - MAP_BOUNDS.minZ) / MAP_BOUNDS.size) * 1024;

    // City footprints
    for (const c of CITIES) {
      const sz = (530 / MAP_BOUNDS.size) * 1024;
      ctx.fillStyle = '#676e79';
      ctx.fillRect(toX(c.x - 265), toY(c.z - 265), sz, sz);
      ctx.fillStyle = '#dfd0b5';
      const bsz = (48.5 / MAP_BOUNDS.size) * 1024;
      for (let bx = -4; bx < 4; bx++) for (let bz = -4; bz < 4; bz++) {
        const lx = (bx + 0.5) * 64, lz = (bz + 0.5) * 64;
        ctx.fillRect(toX(c.x + lx) - bsz / 2, toY(c.z + lz) - bsz / 2, bsz, bsz);
      }
    }

    // Highways
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pts of world.highwaysPts) {
      ctx.beginPath();
      pts.forEach((p, i) => { if (i === 0) ctx.moveTo(toX(p.x), toY(p.z)); else ctx.lineTo(toX(p.x), toY(p.z)); });
      ctx.strokeStyle = '#3a404a';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = '#f1c45b';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  drawMinimap(
    ctx: CanvasRenderingContext2D, w: number, h: number,
    px: number, pz: number, heading: number,
    route: { x: number; z: number }[], target: { x: number; z: number } | null,
    discovered: string[], services: { x: number; z: number; kind: 'fuel' | 'garage' }[], elapsed: number,
  ): void {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    // Rounded clipping handled by CSS; clip circle/rect interior
    const scale = w / 880; // 880m span
    const toScreenX = (x: number) => w / 2 + (x - px) * scale;
    const toScreenY = (z: number) => h / 2 + (z - pz) * scale;

    ctx.fillStyle = '#d9b886';
    ctx.fillRect(0, 0, w, h);
    const srcX = ((px - 440 - MAP_BOUNDS.minX) / MAP_BOUNDS.size) * 1024;
    const srcY = ((pz - (440 * h) / w - MAP_BOUNDS.minZ) / MAP_BOUNDS.size) * 1024;
    const srcW = (880 / MAP_BOUNDS.size) * 1024;
    const srcH = ((440 * h) / w * 2 / MAP_BOUNDS.size) * 1024;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.canvas, srcX, srcY, srcW, srcH, 0, 0, w, h);

    // Subtle city street grid context within close range
    for (const c of CITIES) {
      if (Math.abs(c.x - px) > 620 || Math.abs(c.z - pz) > 620) continue;
      ctx.strokeStyle = 'rgba(85, 90, 100, 0.42)';
      ctx.lineWidth = 1.1;
      for (let k = -4; k <= 4; k++) {
        const lx = toScreenX(c.x + k * 64);
        const lz = toScreenY(c.z + k * 64);
        ctx.beginPath(); ctx.moveTo(lx, toScreenY(c.z - 256)); ctx.lineTo(lx, toScreenY(c.z + 256)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(toScreenX(c.x - 256), lz); ctx.lineTo(toScreenX(c.x + 256), lz); ctx.stroke();
      }
    }

    // GPS route
    if (route.length > 0) {
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2);
      for (const p of route) {
        const sx = toScreenX(p.x), sy = toScreenY(p.z);
        if (sx < -80 || sx > w + 80 || sy < -80 || sy > h + 80) continue;
        ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = 'rgba(30, 25, 10, 0.65)';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = '#ffca36';
      ctx.lineWidth = 3.4;
      ctx.stroke();
    }

    // Services
    for (const s of services) {
      const x = toScreenX(s.x), y = toScreenY(s.z);
      if (x < 8 || x > w - 8 || y < 8 || y > h - 8) continue;
      ctx.fillStyle = s.kind === 'fuel' ? '#ef4444' : '#22c55e';
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    // Landmarks
    for (const lm of LANDMARKS) {
      const p = landmarkPos(lm);
      const x = toScreenX(p.x), y = toScreenY(p.z);
      if (x < 8 || x > w - 8 || y < 8 || y > h - 8) continue;
      ctx.fillStyle = discovered.includes(lm.id) ? '#2dd4bf' : '#fff3cf';
      ctx.beginPath();
      ctx.moveTo(x, y - 6); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 5, y); ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4a3418'; ctx.lineWidth = 1.2; ctx.stroke();
    }

    // Target indicator (on-edge arrow if far)
    if (target) {
      let tx = toScreenX(target.x), ty = toScreenY(target.z);
      const dx = tx - w / 2, dy = ty - h / 2, dist = Math.hypot(dx, dy);
      const maxR = Math.min(w, h) * 0.44;
      if (dist > maxR) { tx = w / 2 + (dx / dist) * maxR; ty = h / 2 + (dy / dist) * maxR; }
      const pulse = 7 + Math.sin(elapsed * 6) * 2.2;
      ctx.fillStyle = '#ffb703';
      ctx.strokeStyle = '#1f2937';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(tx, ty, pulse, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Nearby city labels
    ctx.font = 'bold 11px "Noto Sans Arabic", system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const c of CITIES) {
      const x = toScreenX(c.x), y = toScreenY(c.z - 275);
      if (x < 20 || x > w - 20 || y < 18 || y > h - 10) continue;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,250,238,0.92)';
      ctx.strokeText(c.nameAr, x, y);
      ctx.fillStyle = '#4a2b18';
      ctx.fillText(c.nameAr, x, y);
    }

    // Player arrow (north-up)
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(heading);
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 5;
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4.5); ctx.lineTo(-8, 9); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();

    // North badge
    ctx.fillStyle = 'rgba(13, 35, 43, 0.85)';
    ctx.beginPath(); ctx.arc(16, 16, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f5c451';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('ش', 16, 20);
    ctx.restore();
  }
}
