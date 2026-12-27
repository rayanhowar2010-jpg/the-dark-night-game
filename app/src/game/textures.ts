import * as THREE from 'three';

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function archPath(ctx: CanvasRenderingContext2D, cx: number, base: number, w: number, h: number): void {
  const r = w * 0.52;
  const springY = base - h + r * 1.25;
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.5, base);
  ctx.lineTo(cx - w * 0.5, springY + r * 0.25);
  ctx.bezierCurveTo(cx - w * 0.64, springY - r * 0.8, cx + w * 0.64, springY - r * 0.8, cx + w * 0.5, springY + r * 0.25);
  ctx.lineTo(cx + w * 0.5, base);
  ctx.closePath();
}

export function createArchTexture(): THREE.CanvasTexture {
  return canvasTex(128, 192, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    archPath(ctx, 64, 186, 116, 178);
    ctx.fillStyle = '#efe4cc';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#b89b6d';
    ctx.stroke();
    archPath(ctx, 64, 186, 86, 148);
    ctx.fillStyle = '#1a2833';
    ctx.fill();
    // Cedar lattice mashrabiya bars
    ctx.save();
    archPath(ctx, 64, 186, 82, 144);
    ctx.clip();
    ctx.strokeStyle = 'rgba(128, 84, 45, 0.72)';
    ctx.lineWidth = 3;
    for (let i = -6; i < 10; i++) {
      ctx.beginPath(); ctx.moveTo(i * 16, 30); ctx.lineTo(i * 16 + 90, 190); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i * 16 + 90, 30); ctx.lineTo(i * 16, 190); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = '#fff6e3';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(14, 186); ctx.lineTo(114, 186); ctx.stroke();
  });
}

export function createWindowTexture(): THREE.CanvasTexture {
  return canvasTex(96, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#7ea7bd');
    g.addColorStop(0.5, '#2f4f64');
    g.addColorStop(1, '#182b3a');
    ctx.fillStyle = '#e9e1d0';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = g;
    ctx.fillRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#dcd2bf';
    ctx.fillRect(w / 2 - 3, 8, 6, h - 16);
    ctx.fillRect(8, h * 0.48, w - 16, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.moveTo(12, 12); ctx.lineTo(40, 12); ctx.lineTo(16, 90); ctx.lineTo(12, 90); ctx.closePath(); ctx.fill();
  });
}

export function createZelligeTexture(): THREE.CanvasTexture {
  const t = canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#173f3b';
    ctx.fillRect(0, 0, 256, 256);
    const colors = ['#0e8a76', '#1f5fb8', '#e4b344', '#f5eedc', '#167d8d'];
    const drawStar = (cx: number, cy: number, r: number, col: string, rot: number) => {
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = rot + (i * Math.PI) / 8;
        const rr = i % 2 === 0 ? r : r * 0.56;
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#f3ead5';
      ctx.stroke();
    };
    for (let gy = 0; gy <= 2; gy++) {
      for (let gx = 0; gx <= 2; gx++) {
        drawStar(gx * 128, gy * 128, 58, colors[(gx + gy) % 2], 0);
        drawStar(gx * 128 + 64, gy * 128 + 64, 40, colors[(gx * 2 + gy + 2) % colors.length], Math.PI / 8);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function createGreenTileTexture(): THREE.CanvasTexture {
  const t = canvasTex(128, 128, (ctx) => {
    ctx.fillStyle = '#1d6b49';
    ctx.fillRect(0, 0, 128, 128);
    for (let row = 0; row < 8; row++) {
      const off = (row % 2) * 8;
      for (let col = -1; col < 9; col++) {
        const x = col * 16 + off, y = row * 16;
        const g = ctx.createLinearGradient(x, y, x, y + 16);
        g.addColorStop(0, '#3fa66f');
        g.addColorStop(0.65, '#237e53');
        g.addColorStop(1, '#134c34');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x + 8, y + 6, 8, 0, Math.PI);
        ctx.lineTo(x, y);
        ctx.closePath();
        ctx.fill();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 4);
  return t;
}

export function createFlagTexture(): THREE.CanvasTexture {
  return canvasTex(256, 172, (ctx, w, h) => {
    ctx.fillStyle = '#c1272d';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, r = 52;
    ctx.beginPath();
    for (let i = 0; i <= 5; i++) {
      const a = -Math.PI / 2 + ((i * 2 * Math.PI) / 5);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#006233';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'miter';
    ctx.stroke();
  });
}

const stripeCache = new Map<string, THREE.CanvasTexture>();
export function getStripeTexture(a: string, b: string): THREE.CanvasTexture {
  const key = `${a}-${b}`;
  const found = stripeCache.get(key);
  if (found) return found;
  const t = canvasTex(128, 128, (ctx) => {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? a : b;
      ctx.fillRect(i * 16, 0, 16, 128);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  stripeCache.set(key, t);
  return t;
}

export function createTaxiSignTexture(): THREE.CanvasTexture {
  return canvasTex(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#fff4c2';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c1272d';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#15232d';
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TAXI • طاكسي', w / 2, h / 2 + 2);
  });
}

export function createPlateTexture(): THREE.CanvasTexture {
  return canvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f7f5ec';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1f4e9c';
    ctx.fillRect(w - 30, 0, 30, h);
    ctx.fillStyle = '#18202a';
    ctx.font = 'bold 32px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('28415 | أ | 7', w / 2 - 10, h / 2 + 1);
  });
}

export function createWindowGlowTexture(): THREE.CanvasTexture {
  return canvasTex(96, 144, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    archPath(ctx, 48, 142, 76, 134);
    ctx.clip();
    const g = ctx.createLinearGradient(0, 10, 0, h);
    g.addColorStop(0, '#ffe59a');
    g.addColorStop(0.6, '#ffbe55');
    g.addColorStop(1, '#e98b2c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(120, 62, 20, 0.35)';
    ctx.fillRect(46, 0, 4, h);
    ctx.fillRect(8, 78, w - 16, 4);
    ctx.restore();
  });
}
