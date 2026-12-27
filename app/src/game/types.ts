export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type GameMode = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';
export type OverlayId = 'none' | 'map' | 'missions' | 'passport' | 'garage' | 'photo' | 'settings' | 'help' | 'missionResult';
export type QualityTier = 'low' | 'medium' | 'high';
export type MissionType = 'taxi' | 'delivery' | 'race' | 'photo';

export interface LandmarkDef {
  id: string;
  cityId: string;
  nameAr: string;
  nameFr: string;
  kind: string;
  /** Offset relative to city center (or absolute if absolute=true). */
  dx: number;
  dz: number;
  absolute?: boolean;
  radius: number;
  photoOffset: [number, number, number];
  lookAtOffset: [number, number, number];
  fact: string;
  reward: number;
}

export interface CityDef {
  id: string;
  nameAr: string;
  nameFr: string;
  regionAr: string;
  tagline: string;
  x: number;
  z: number;
  baseY: number;
  accent: string;
  palette: number[];
  roofPalette: number[];
  taxiColor: number;
  rotation?: number;
}

export interface MissionStage {
  name: string;
  x: number;
  z: number;
  radius: number;
  kind: 'pickup' | 'dropoff' | 'checkpoint' | 'photo';
  hint: string;
  landmarkId?: string;
}

export interface ContractDef {
  id: string;
  cityId: string;
  title: string;
  type: MissionType;
  summary: string;
  reward: number;
  timeLimit: number;
  difficulty: 1 | 2 | 3;
  stages: MissionStage[];
}

export interface ActiveMission {
  contractId: string;
  stageIndex: number;
  timeLeft: number;
  cargo: number;
  startedAt: number;
  photosTaken: number;
}

export interface MissionResult {
  success: boolean;
  title: string;
  message: string;
  reward: number;
  stampCityId?: string;
  contractId: string;
}

export interface PhotoCard {
  image: string;
  title: string;
  subtitle: string;
  fact: string;
  cityId: string;
  landmarkId: string;
  isNew: boolean;
  reward: number;
}

export interface Upgrades {
  engine: number;
  tires: number;
  tank: number;
  armor: number;
}

export interface SaveData {
  version: number;
  money: number;
  totalEarned: number;
  distanceKm: number;
  completedContracts: string[];
  discoveredLandmarks: string[];
  stamps: string[];
  upgrades: Upgrades;
  paint: number;
  cityId: string;
  x: number;
  z: number;
  inCar: boolean;
  fuel: number;
  condition: number;
  timeOfDay: number;
  victorySeen: boolean;
}

export interface SettingsData {
  quality: QualityTier;
  muted: boolean;
  sensitivity: number;
  timeFlow: boolean;
}

export interface HudSnapshot {
  mode: GameMode;
  overlay: OverlayId;
  cityId: string;
  districtAr: string;
  x: number;
  z: number;
  heading: number;
  inCar: boolean;
  speedKmh: number;
  fuel: number;
  maxFuel: number;
  condition: number;
  money: number;
  totalEarned: number;
  distanceKm: number;
  cargo: number;
  timeOfDay: number;
  stamps: string[];
  discoveredLandmarks: string[];
  completedContracts: string[];
  activeMission: ActiveMission | null;
  activeStage: MissionStage | null;
  stageProgress: string;
  prompt: string | null;
  promptKey: string;
  toast: string | null;
  toastTone: 'gold' | 'green' | 'red' | 'blue';
  compassBearing: number;
  compassTargetName: string | null;
  compassTargetDist: number;
  upgrades: Upgrades;
  paint: number;
  quality: QualityTier;
  muted: boolean;
  sensitivity: number;
  timeFlow: boolean;
  missionResult: MissionResult | null;
  photoCard: PhotoCard | null;
  gameOverReason: string;
  fps: number;
  drawCalls: number;
  triangles: number;
  hasSave: boolean;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}
