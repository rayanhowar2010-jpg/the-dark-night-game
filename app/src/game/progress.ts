import { SAVE_KEY, SETTINGS_KEY, START_MONEY, PAINTS } from './config';
import { CITIES, CONTRACTS, LANDMARKS, getContract } from './worldData';
import type { SaveData, SettingsData } from './types';
import { clamp } from './rng';

export function defaultSave(): SaveData {
  const m = CITIES[5];
  return {
    version: 1,
    money: START_MONEY,
    totalEarned: START_MONEY,
    distanceKm: 0,
    completedContracts: [],
    discoveredLandmarks: [],
    stamps: [],
    upgrades: { engine: 0, tires: 0, tank: 0, armor: 0 },
    paint: m.taxiColor,
    cityId: m.id,
    x: m.x - 62,
    z: m.z + 76,
    inCar: false,
    fuel: 100,
    condition: 100,
    timeOfDay: 16.55,
    victorySeen: false,
  };
}

function sanitizeSave(raw: unknown): SaveData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<SaveData>;
  if (r.version !== 1 || typeof r.money !== 'number' || !Number.isFinite(r.money)) return null;
  const d = defaultSave();
  const cityIds = new Set(CITIES.map((c) => c.id));
  const contractIds = new Set(CONTRACTS.map((c) => c.id));
  const lmIds = new Set(LANDMARKS.map((l) => l.id));
  const u = r.upgrades ?? d.upgrades;
  return {
    version: 1,
    money: clamp(r.money, 0, 9999999),
    totalEarned: clamp(typeof r.totalEarned === 'number' ? r.totalEarned : START_MONEY, 0, 99999999),
    distanceKm: clamp(typeof r.distanceKm === 'number' ? r.distanceKm : 0, 0, 999999),
    completedContracts: Array.isArray(r.completedContracts) ? r.completedContracts.filter((x) => contractIds.has(x)) : [],
    discoveredLandmarks: Array.isArray(r.discoveredLandmarks) ? r.discoveredLandmarks.filter((x) => lmIds.has(x)) : [],
    stamps: [],
    upgrades: {
      engine: clamp(Math.floor(Number(u.engine) || 0), 0, 4),
      tires: clamp(Math.floor(Number(u.tires) || 0), 0, 4),
      tank: clamp(Math.floor(Number(u.tank) || 0), 0, 4),
      armor: clamp(Math.floor(Number(u.armor) || 0), 0, 4),
    },
    paint: typeof r.paint === 'number' && PAINTS.some((p) => p.color === r.paint) ? r.paint : d.paint,
    cityId: typeof r.cityId === 'string' && cityIds.has(r.cityId) ? r.cityId : d.cityId,
    x: clamp(typeof r.x === 'number' && Number.isFinite(r.x) ? r.x : d.x, -1500, 1800),
    z: clamp(typeof r.z === 'number' && Number.isFinite(r.z) ? r.z : d.z, -1450, 2000),
    inCar: Boolean(r.inCar),
    fuel: clamp(typeof r.fuel === 'number' ? r.fuel : 100, 0, 200),
    condition: clamp(typeof r.condition === 'number' ? r.condition : 100, 1, 100),
    timeOfDay: clamp(typeof r.timeOfDay === 'number' ? r.timeOfDay : 17.35, 0, 24),
    victorySeen: Boolean(r.victorySeen),
  };
}

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return sanitizeSave(JSON.parse(raw));
  } catch { return null; }
}

export function writeSave(data: SaveData): void {
  try {
    data.stamps = computeStamps(data);
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch { /* storage blocked */ }
}

export function clearSave(): void {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* */ }
}

export function defaultSettings(): SettingsData {
  return { quality: 'high', muted: false, sensitivity: 1, timeFlow: true };
}

export function loadSettings(): SettingsData {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaultSettings();
    const p = JSON.parse(raw) as Partial<SettingsData>;
    return {
      quality: p.quality === 'low' || p.quality === 'medium' || p.quality === 'high' ? p.quality : 'high',
      muted: Boolean(p.muted),
      sensitivity: clamp(typeof p.sensitivity === 'number' ? p.sensitivity : 1, 0.4, 2.2),
      timeFlow: p.timeFlow !== false,
    };
  } catch { return defaultSettings(); }
}

export function writeSettings(s: SettingsData): void {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* */ }
}

export function computeStamps(save: Pick<SaveData, 'completedContracts' | 'discoveredLandmarks'>): string[] {
  const stamps: string[] = [];
  for (const city of CITIES) {
    const contractDone = save.completedContracts.some((cid) => getContract(cid)?.cityId === city.id);
    const cityLms = LANDMARKS.filter((l) => l.cityId === city.id);
    const allPhotos = cityLms.every((l) => save.discoveredLandmarks.includes(l.id));
    if (contractDone || allPhotos) stamps.push(city.id);
  }
  return stamps;
}

export function upgradeCost(kind: keyof SaveData['upgrades'], level: number): number {
  const base = { engine: 320, tires: 260, tank: 220, armor: 280 }[kind];
  return Math.round(base * (1 + level * 0.85));
}
