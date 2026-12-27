import * as THREE from 'three';
import { GameLoop } from './engine';
import { Input } from './input';
import { World, groundSurfaceHeight, isInWater, terrainHeight } from './world';
import { CITIES, CONTRACTS, DESERT_CAMP, LANDMARKS, landmarkPos, getCity, getContract, lmById, nearestCity } from './worldData';
import { CAR, CAR as CAR_CFG, PAINTS, PLAYER, UPGRADE_INFO } from './config';
import { clamp, lerp, smoothstep } from './rng';
import { createCar, createPlayerCharacter, placeCar, syncCarVisual, type CarEntity } from './vehicles';
import { MoroccanAudio } from './audio';
import { MapBaker } from './minimap';
import {
  clearSave, computeStamps, defaultSave, loadSave, loadSettings, upgradeCost, writeSave, writeSettings,
} from './progress';
import type {
  ActiveMission, GameMode, HudSnapshot, MissionResult, MissionStage, OverlayId, PhotoCard, QualityTier, SaveData, SettingsData,
} from './types';

declare global {
  interface Window {
    __gameProbe?: () => { x: number; y: number; z: number };
    __GAME_READY__?: boolean;
    __gameDebug?: unknown;
  }
}

const MODE_TRANSITIONS: Record<GameMode, GameMode[]> = {
  title: ['playing'],
  playing: ['paused', 'victory', 'gameover', 'title'],
  paused: ['playing', 'title'],
  victory: ['playing', 'title'],
  gameover: ['playing', 'title'],
};

export class MaghrebGame {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private loop: GameLoop;
  private input: Input;
  world: World;
  audio = new MoroccanAudio();
  mapBaker: MapBaker;
  private char = createPlayerCharacter();
  private cars: CarEntity[] = [];
  private activeCar: CarEntity | null = null;
  private lastCar: CarEntity;

  private mode: GameMode = 'title';
  private overlay: OverlayId = 'none';
  private save: SaveData = defaultSave();
  private settings: SettingsData = loadSettings();
  private hasSave = false;
  private titleCityId = 'marrakech';
  private titleAngle = Math.PI;
  private titlePresetLandmarkId = 'koutoubia';

  private px = -180;
  private py = 12;
  private pz = 1254;
  private playerHeading = 0;
  private vy = 0;
  private grounded = true;
  private walkCycle = 0;
  private camYaw = 0;
  private camPitch = 0.28;
  private camDist = 14;
  private camPos = new THREE.Vector3();
  private camTarget = new THREE.Vector3();
  private camShake = 0;
  private cameraMode = 0;
  private mouseQuiet = 0;
  private headlights = true;
  private fuel = 100;
  private condition = 100;
  private timeOfDay = 17.35;
  private elapsed = 0;
  private hudTimer = 0;
  private saveTimer = 0;
  private beaconTimer = 0;
  private routeTimer = 0;
  private toast: string | null = null;
  private toastTone: 'gold' | 'green' | 'red' | 'blue' = 'gold';
  private toastTimer = 0;
  private activeMission: ActiveMission | null = null;
  private missionResult: MissionResult | null = null;
  private photoCard: PhotoCard | null = null;
  private gameOverReason = '';
  private lastStageKey = '';
  private guideRoute: { x: number; z: number }[] = [];
  private waterTimer = 0;
  private crashCooldown = 0;
  private boundaryCooldown = 0;
  private fps = 60;
  private frameCounter = 0;
  private fpsClock = 0;
  private lastRenderNow = performance.now();
  private listeners = new Set<(s: HudSnapshot) => void>();
  private disposed = false;
  private renderEnabled = true;
  private simFrozen = false;
  private minimapDrawer: (() => void) | null = null;
  private lastMinimapDraw = 0;
  private particles: {
    points: THREE.Points;
    pos: Float32Array;
    vel: Float32Array;
    col: Float32Array;
    life: Float32Array;
    maxLife: Float32Array;
    cursor: number;
    count: number;
  };

  constructor(private canvas: HTMLCanvasElement) {
    this.hasSave = loadSave() !== null;
    this.save = loadSave() ?? defaultSave();
    this.fuel = this.save.fuel;
    this.condition = this.save.condition;
    this.timeOfDay = this.save.timeOfDay;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);

    this.scene.fog = new THREE.Fog(0xf0c58e, 260, 1750);
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 5200);
    this.camPos.set(-220, 60, 990);

    this.input = new Input(canvas);
    this.world = new World(this.scene);
    this.world.sceneFog = this.scene.fog as THREE.Fog;
    this.mapBaker = new MapBaker(this.world);
    this.scene.add(this.char.group);

    // Drivable cars: personal Grand Taxi + red Petit Taxi + regional taxis & sports cars
    const m = CITIES[5];
    const hero = createCar(0, this.save.paint, 'grand', 'طاكسي الجائزة الكبرى');
    placeCar(hero, m.x - 59, terrainHeight(m.x - 59, m.z + 70), m.z + 70, 0);
    this.cars.push(hero);
    this.lastCar = hero;

    const petit = createCar(1, 0xc92a2a, 'petit', 'الطاكسي الأحمر الصغير');
    placeCar(petit, m.x - 64, terrainHeight(m.x - 64, m.z + 46), m.z + 46, 0);
    this.cars.push(petit);

    let cid = 2;
    for (const c of CITIES) {
      if (c.id !== 'marrakech') {
        const c1 = createCar(cid++, c.taxiColor, c.id === 'casablanca' ? 'petit' : 'grand', c.id === 'casablanca' ? 'طاكسي أحمر صغير' : 'تاكسي كبير');
        placeCar(c1, c.x + 4.5, terrainHeight(c.x + 4.5, c.z + 78), c.z + 78, 0);
        this.cars.push(c1);
      }
      const styles: [number, CarEntity['style'], string][] = [
        [0xe8b22f, 'sport', 'سيارة سبورت الزعفران'],
        [0x2c8c6c, 'suv', 'دفع رباعي الأطلس'],
      ];
      const st = styles[cid % 2];
      const extra = createCar(cid++, st[0], st[1], st[2]);
      const px = c.x - 64 + 4.2, pz = c.z - 64;
      placeCar(extra, px, groundSurfaceHeight(px, pz), pz, Math.PI / 2);
      this.cars.push(extra);
    }
    for (const c of this.cars) this.scene.add(c.group);

    this.setupInitialPlayerPose();

    // Pooled particle system (zero per-frame allocation)
    const pCount = 260;
    const pGeo = new THREE.BufferGeometry();
    const pc = document.createElement('canvas');
    pc.width = pc.height = 32;
    const pctx = pc.getContext('2d')!;
    const pg = pctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    pg.addColorStop(0, 'rgba(255,255,255,1)');
    pg.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    pg.addColorStop(1, 'rgba(255,255,255,0)');
    pctx.fillStyle = pg;
    pctx.fillRect(0, 0, 32, 32);
    const particleTex = new THREE.CanvasTexture(pc);
    this.particles = {
      points: new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.65, map: particleTex, alphaTest: 0.04, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false })),
      pos: new Float32Array(pCount * 3),
      vel: new Float32Array(pCount * 3),
      col: new Float32Array(pCount * 3),
      life: new Float32Array(pCount),
      maxLife: new Float32Array(pCount),
      cursor: 0,
      count: pCount,
    };
    for (let i = 0; i < pCount; i++) this.particles.pos[i * 3 + 1] = -999;
    pGeo.setAttribute('position', new THREE.BufferAttribute(this.particles.pos, 3));
    pGeo.setAttribute('color', new THREE.BufferAttribute(this.particles.col, 3));
    this.particles.points.frustumCulled = false;
    this.scene.add(this.particles.points);

    if (this.settings.muted && !this.audio.muted) this.audio.toggleMute();
    if (!this.settings.muted && this.audio.muted) { this.settings.muted = true; writeSettings(this.settings); }
    // Software WebGL rasterizers (llvmpipe/SwiftShader) get a lighter default tier automatically.
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const gpuName = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      const hasSavedQuality = (() => { try { return Boolean(localStorage.getItem('douroub-maghreb-settings-v1')); } catch { return false; } })();
      if (/llvmpipe|swiftshader|software/i.test(gpuName) && !hasSavedQuality) this.settings.quality = 'low';
    } catch { /* ignore */ }
    this.applyQuality(this.settings.quality);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    canvas.addEventListener('pointerdown', this.onCanvasPointer);

    // Precompile material programs once so entering a car, night mode or menus never trigger shader recompile hitches.
    this.world.headlight.visible = true;
    try { this.renderer.compile(this.scene, this.camera); } catch { /* */ }

    this.loop = new GameLoop({
      update: (dt) => this.update(dt),
      render: () => this.render(),
    });
    this.loop.start();

    window.__gameProbe = () => {
      const x = this.activeCar ? this.activeCar.x : this.px;
      const z = this.activeCar ? this.activeCar.z : this.pz;
      return { x, y: this.activeCar ? this.activeCar.y : this.py, z };
    };

    (window as unknown as { __gameDebug?: unknown }).__gameDebug = this.buildDebugApi();
  }

  private setupInitialPlayerPose(): void {
    const s = this.save;
    this.px = s.x; this.pz = s.z; this.py = groundSurfaceHeight(s.x, s.z) + 0.02;
    this.camYaw = 0;
    this.pxObj.x = this.px; this.pxObj.z = this.pz;
    this.world.resolveCollision(this.pxObj, 1.5);
    this.px = this.pxObj.x; this.pz = this.pxObj.z;
    if (s.inCar) {
      const car = this.cars[0];
      this.activeCar = car;
      placeCar(car, this.px, groundSurfaceHeight(this.px, this.pz), this.pz, 0);
      this.lastCar = car;
      this.char.group.visible = false;
    } else {
      this.activeCar = null;
      this.char.group.visible = true;
      this.char.group.position.set(this.px, this.py, this.pz);
    }
  }

  private pxObj = { x: 0, z: 0 };

  start(): void { /* loop starts in constructor */ }

  subscribe(fn: (s: HudSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => this.listeners.delete(fn);
  }

  private emitHud(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  private get modeCityId(): string { return nearestCity(this.px, this.pz).id; }

  private maxFuel(): number { return 100 + this.save.upgrades.tank * 28; }

  getSnapshot(): HudSnapshot {
    const x = this.activeCar ? this.activeCar.x : this.px;
    const z = this.activeCar ? this.activeCar.z : this.pz;
    const city = nearestCity(x, z);
    const stage = this.activeStage();
    const stamps = computeStamps(this.save);
    const target = stage ?? null;
    const targetBearing = target ? Math.atan2(target.x - x, -(target.z - z)) : 0;
    const dist = target ? Math.hypot(target.x - x, target.z - z) : 0;
    const districtAr = this.describeDistrict(x, z);

    return {
      mode: this.mode,
      overlay: this.overlay,
      cityId: city.id,
      districtAr,
      x, z,
      heading: this.activeCar ? this.activeCar.heading : this.playerHeading,
      inCar: Boolean(this.activeCar),
      speedKmh: this.activeCar ? Math.round(Math.abs(this.activeCar.speed) * 3.6) : Math.round(Math.hypot(this.input.moveX, this.input.moveZ) * 30),
      fuel: this.fuel,
      maxFuel: this.maxFuel(),
      condition: this.condition,
      money: this.save.money,
      totalEarned: this.save.totalEarned,
      distanceKm: this.save.distanceKm,
      cargo: this.activeMission ? this.activeMission.cargo : 100,
      timeOfDay: this.timeOfDay,
      stamps,
      discoveredLandmarks: [...this.save.discoveredLandmarks],
      completedContracts: [...this.save.completedContracts],
      activeMission: this.activeMission ? { ...this.activeMission } : null,
      activeStage: stage ? { ...stage } : null,
      stageProgress: this.activeMission && this.currentContract() ? `${this.activeMission.stageIndex + 1} / ${this.currentContract()!.stages.length}` : '',
      prompt: this.computePrompt(),
      promptKey: this.computePromptKey(),
      toast: this.toast,
      toastTone: this.toastTone,
      compassBearing: targetBearing - (this.activeCar ? this.activeCar.heading : this.playerHeading),
      compassTargetName: stage ? stage.name : null,
      compassTargetDist: dist,
      upgrades: { ...this.save.upgrades },
      paint: this.save.paint,
      quality: this.settings.quality,
      muted: this.audio.muted || this.settings.muted,
      sensitivity: this.settings.sensitivity,
      timeFlow: this.settings.timeFlow,
      missionResult: this.missionResult,
      photoCard: this.photoCard,
      gameOverReason: this.gameOverReason,
      fps: this.fps,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      hasSave: this.hasSave,
    };
  }

  private describeDistrict(x: number, z: number): string {
    const c = nearestCity(x, z);
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < 290) return `مدينة ${c.nameAr} العتيقة والأحياء`;
    if (Math.hypot(x - DESERT_CAMP.x, z - DESERT_CAMP.z) < 160) return 'واحة الكثبان الذهبية';
    if (x < -1180 || z < -1470) return 'الواجهة البحرية • الأطلسي والمتوسط';
    if (z > 1560) return 'مرتفعات الأطلس الكبير';
    if (z > 350 && z < 1550) return 'الطرق الوطنية بين الواحات والسهول';
    return `الطريق إلى ${c.nameAr}`;
  }

  private computePrompt(): string | null {
    if (this.mode !== 'playing' || this.overlay !== 'none') return null;
    const stage = this.activeStage();
    if (stage && stage.kind === 'photo') {
      const x = this.activeCar ? this.activeCar.x : this.px, z = this.activeCar ? this.activeCar.z : this.pz;
      if (Math.hypot(stage.x - x, stage.z - z) < stage.radius + 6) return `التقاط بطاقة بريدية: ${stage.name}`;
    }
    const lm = this.nearbyPhotoLandmark();
    if (lm && (!this.activeCar || Math.abs(this.activeCar.speed) < 6)) {
      return `بطاقة بريدية من ${lm.nameAr} (E أو K)`;
    }
    if (this.activeCar) {
      if (Math.abs(this.activeCar.speed) < 12) return 'النزول من السيارة';
      return null;
    }
    const car = this.nearestCar(7.5);
    if (car) return `ركوب ${car.label}`;
    const contractAtBeacon = this.nearbyStartContract();
    if (contractAtBeacon) return `بدء المهمة: ${contractAtBeacon.title}`;
    return null;
  }

  private computePromptKey(): string {
    if (!this.activeCar) return 'E';
    const stage = this.activeStage();
    const x = this.activeCar.x, z = this.activeCar.z;
    if ((stage && stage.kind === 'photo' && Math.hypot(stage.x - x, stage.z - z) < stage.radius + 6) || this.nearbyPhotoLandmark()) return 'K';
    return 'E';
  }

  private nearbyPhotoLandmark() {
    const x = this.activeCar ? this.activeCar.x : this.px, z = this.activeCar ? this.activeCar.z : this.pz;
    for (const lm of LANDMARKS) {
      const p = landmarkPos(lm);
      const spotX = p.x + lm.photoOffset[0], spotZ = p.z + lm.photoOffset[2];
      if (Math.hypot(x - spotX, z - spotZ) < 26 || Math.hypot(x - p.x, z - p.z) < lm.radius * 0.72) return lm;
    }
    return null;
  }

  private nearestCar(maxDist: number): CarEntity | null {
    let best: CarEntity | null = null, bd = maxDist;
    for (const c of this.cars) {
      const d = Math.hypot(c.x - this.px, c.z - this.pz);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  private nearbyStartContract() {
    const x = this.activeCar ? this.activeCar.x : this.px, z = this.activeCar ? this.activeCar.z : this.pz;
    if (this.activeCar && Math.abs(this.activeCar.speed) > 5) return null;
    for (const ct of CONTRACTS) {
      if (this.save.completedContracts.includes(ct.id)) continue;
      const st = ct.stages[0];
      if (Math.hypot(st.x - x, st.z - z) < 13) return ct;
    }
    return null;
  }

  private currentContract() {
    return this.activeMission ? getContract(this.activeMission.contractId) : undefined;
  }

  private activeStage(): MissionStage | null {
    const ct = this.currentContract();
    if (!ct || !this.activeMission) return null;
    return ct.stages[this.activeMission.stageIndex] ?? null;
  }

  // ---------- State machine & UI actions ----------

  private transitionMode(next: GameMode): void {
    if (this.mode === next) return;
    if (!MODE_TRANSITIONS[this.mode].includes(next)) {
      // Recover gracefully from non-critical transitions instead of soft-locking
      if (next === 'title' || next === 'playing') { this.mode = next; return; }
      return;
    }
    this.mode = next;
    if (next !== 'playing') {
      this.input.actions.clear();
    }
    this.emitHud();
  }

  startJourney(continueSave: boolean, cityId?: string): void {
    this.audio.unlockAudio();
    this.audio.startMusic();
    this.audio.sfx('start');

    if (continueSave && loadSave()) {
      this.save = loadSave()!;
      this.fuel = this.save.fuel;
      this.condition = Math.max(20, this.save.condition);
      this.timeOfDay = this.save.timeOfDay;
      this.setupInitialPlayerPose();
      this.activeMission = null;
      this.save.paint = this.save.paint;
    } else {
      clearSave();
      this.save = defaultSave();
      this.save.paint = PAINTS.find((p) => p.color === this.save.paint)?.color ?? this.save.paint;
      const targetCity = cityId ? getCity(cityId) : getCity(this.titleCityId);
      this.save.cityId = targetCity.id;
      this.save.paint = targetCity.taxiColor;
      this.save.x = targetCity.x - 62;
      this.save.z = targetCity.z + 76;
      this.save.inCar = false;
      this.fuel = this.maxFuel();
      this.condition = 100;
      this.timeOfDay = 16.55;
      this.activeMission = null;
      this.cars[0].paintMat.color.setHex(targetCity.taxiColor);
      placeCar(this.cars[0], targetCity.x - 59, groundSurfaceHeight(targetCity.x - 59, targetCity.z + 70), targetCity.z + 70, 0);
      placeCar(this.cars[1], targetCity.x - 64, groundSurfaceHeight(targetCity.x - 64, targetCity.z + 46), targetCity.z + 46, 0);
      // Also stage a regional taxi for other cities
      for (let i = 2; i < this.cars.length; i++) {
        const car = this.cars[i];
        if (car.label.includes('تاكسي') || car.label.includes('طاكسي')) {
          const home = CITIES[(i - 2) % CITIES.length];
          placeCar(car, home.x + 4.5, groundSurfaceHeight(home.x + 4.5, home.z + 78), home.z + 78, 0);
        }
      }
      this.px = this.save.x; this.pz = this.save.z;
      this.py = groundSurfaceHeight(this.px, this.pz);
      this.playerHeading = targetCity.id === 'marrakech' ? -0.2 : 0;
      this.activeCar = null;
      this.char.group.position.set(this.px, this.py, this.pz);
      this.char.group.visible = true;
    }

    this.camYaw = this.playerHeading || (cityId === 'marrakech' || (!cityId && this.titleCityId === 'marrakech') ? -0.2 : 0);
    this.playerHeading = this.camYaw;
    this.camPitch = 0.3;
    this.cameraMode = 0;
    this.missionResult = null;
    this.photoCard = null;
    this.overlay = 'none';
    this.lastStageKey = '';
    this.transitionMode('playing');
    this.camPos.set(this.px - Math.sin(this.camYaw) * 10, this.py + 6, this.pz + Math.cos(this.camYaw) * 10);
    this.persist();
    this.showToast(`مرحباً بك في ${getCity(this.modeCityId).nameAr}! امشِ بـ WASD واصعد للطاكسي بزر E`, 'gold', 5.5);
    this.refreshGuide();
    this.refreshBeacons();
  }

  previewTitleCity(cityId: string): void {
    this.titleCityId = getCity(cityId).id;
    const lm = LANDMARKS.find((l) => l.cityId === cityId)!;
    this.titlePresetLandmarkId = lm.id;
    this.titleAngle = cityId === 'marrakech' ? Math.PI : Math.PI * 0.85;
    this.audio.sfx('ui');
  }

  pause(): void {
    if (this.mode !== 'playing') return;
    this.transitionMode('paused');
    this.overlay = 'none';
    this.persist();
  }

  resume(): void {
    if (this.mode !== 'paused') return;
    this.overlay = 'none';
    this.transitionMode('playing');
    this.input.actions.clear();
  }

  returnToTitle(): void {
    this.persist();
    this.activeMission = null;
    this.overlay = 'none';
    this.missionResult = null;
    this.photoCard = null;
    if (this.activeCar) {
      const car = this.activeCar;
      this.px = car.x; this.pz = car.z;
      this.activeCar = null;
    }
    this.char.group.visible = false;
    this.transitionMode('title');
    this.world.setGuideRoute([]);
  }

  restartAtCurrentCity(): void {
    const city = getCity(this.modeCityId);
    this.activeMission = null;
    this.missionResult = null;
    this.gameOverReason = '';
    this.condition = Math.max(this.condition, 80);
    this.fuel = Math.max(this.fuel, this.maxFuel() * 0.6);
    this.px = city.x + 2; this.pz = city.z + 74; this.py = groundSurfaceHeight(this.px, this.pz);
    this.activeCar = null;
    this.playerHeading = 0;
    this.camYaw = 0;
    placeCar(this.lastCar, city.x + 4.2, groundSurfaceHeight(city.x + 4.2, city.z + 69), city.z + 69, 0);
    this.lastCar.paintMat.color.setHex(this.save.paint);
    this.char.group.visible = true;
    this.char.group.position.set(this.px, this.py, this.pz);
    this.overlay = 'none';
    this.transitionMode('playing');
    this.showToast('عدت إلى مركز المدينة — تقدمك محفوظ', 'blue');
    this.persist();
  }

  newJourney(): void {
    clearSave();
    this.hasSave = false;
    this.save = defaultSave();
    this.startJourney(false, this.titleCityId);
  }

  repairAndContinue(): void {
    this.condition = 85;
    this.fuel = Math.max(this.fuel, this.maxFuel() * 0.7);
    if (this.activeCar) {
      const rp = this.world.nearestRoadPoint(this.activeCar.x, this.activeCar.z);
      placeCar(this.activeCar, rp.x, groundSurfaceHeight(rp.x, rp.z), rp.z, this.activeCar.heading);
    }
    this.gameOverReason = '';
    this.overlay = 'none';
    this.transitionMode('playing');
    this.audio.sfx('repair');
    this.showToast('تم إنقاذ السيارة وإصلاحها — انطلق من جديد!', 'green');
    this.persist();
  }

  openOverlay(id: OverlayId): void {
    if (this.mode !== 'playing' && this.mode !== 'paused') return;
    this.audio.sfx('ui');
    if (this.mode === 'paused') this.transitionMode('playing');
    this.overlay = id;
    this.input.actions.clear();
    this.input.moveX = 0;
    this.input.moveZ = 0;
    this.emitHud();
  }

  closeOverlay(): void {
    if (this.overlay === 'photo' && this.missionResult) {
      // Show mission result after postcard is closed
      this.photoCard = null;
      this.overlay = 'missionResult';
      this.emitHud();
      return;
    }
    this.overlay = 'none';
    this.missionResult = null;
    this.photoCard = null;
    this.input.actions.clear();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this.emitHud();
  }

  closePhoto(): void {
    this.audio.sfx('ui');
    if (this.missionResult) {
      this.photoCard = null;
      this.overlay = this.missionResult.success ? 'none' : 'missionResult';
      if (this.overlay === 'none') this.missionResult = null;
      this.emitHud();
      return;
    }
    this.closeOverlay();
  }

  pressPrompt(): void {
    if (this.computePromptKey() === 'K') this.takePhoto();
    else this.handleInteract();
  }

  continueAfterVictory(): void {
    if (this.mode !== 'victory') return;
    this.overlay = 'none';
    this.transitionMode('playing');
    this.showToast('أنت الآن سفير المغرب! العالم مفتوح أمامك بلا حدود.', 'gold', 4);
  }

  closeMissionResult(): void {
    this.missionResult = null;
    this.overlay = 'none';
    this.input.actions.clear();
    this.emitHud();
  }

  setQuality(q: QualityTier): void {
    this.settings.quality = q;
    this.applyQuality(q);
    writeSettings(this.settings);
    this.emitHud();
  }

  private applyQuality(q: QualityTier): void {
    const dpr = window.devicePixelRatio || 1;
    const targetShadow = q === 'low' ? 512 : q === 'medium' ? 1024 : 2048;
    const targetDpr = q === 'low' ? Math.min(dpr, 0.8) : q === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 1.75);
    if (this.world.sun.shadow.mapSize.x !== targetShadow) {
      this.world.sun.shadow.mapSize.set(targetShadow, targetShadow);
      if (this.world.sun.shadow.map) { this.world.sun.shadow.map.dispose(); this.world.sun.shadow.map = null; }
    }
    if (Math.abs(this.renderer.getPixelRatio() - targetDpr) > 0.01) {
      this.renderer.setPixelRatio(targetDpr);
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    }
    if (this.scene.fog) {
      const fg = this.scene.fog as THREE.Fog;
      fg.near = q === 'low' ? 200 : q === 'medium' ? 240 : 280;
      fg.far = q === 'low' ? 1250 : q === 'medium' ? 1500 : 1850;
    }
  }

  toggleMute(): void {
    const m = this.audio.toggleMute();
    this.settings.muted = m;
    writeSettings(this.settings);
    this.emitHud();
  }

  setSensitivity(v: number): void {
    this.settings.sensitivity = clamp(v, 0.4, 2.2);
    writeSettings(this.settings);
    this.emitHud();
  }

  setTimeFlow(v: boolean): void {
    this.settings.timeFlow = v;
    writeSettings(this.settings);
    this.emitHud();
  }

  setTimeOfDay(h: number): void {
    this.timeOfDay = ((h % 24) + 24) % 24;
    this.save.timeOfDay = this.timeOfDay;
    this.emitHud();
  }

  cycleTimePreset(): void {
    const presets = [16.55, 22.2, 8.2, 13.0];
    let next = presets[0];
    for (const p of presets) if (p > this.timeOfDay + 0.4) { next = p; break; }
    this.timeOfDay = next;
    this.audio.sfx('ui');
    this.showToast(next > 20 ? 'حلّ المساء — أضاءت مصابيح المدن' : next < 10 ? 'صباح مشرق في المغرب' : next > 12 ? 'ظهيرة ساطعة' : 'ساعة ذهبية ساحرة', 'gold', 2.6);
    this.emitHud();
  }

  fastTravel(cityId: string): void {
    const city = getCity(cityId);
    const destX = city.x, destZ = city.z + 74;
    if (this.activeCar) {
      placeCar(this.activeCar, destX, groundSurfaceHeight(destX, destZ), destZ, 0);
      this.px = destX; this.pz = destZ;
    } else {
      this.px = destX; this.pz = destZ; this.py = groundSurfaceHeight(destX, destZ);
      this.playerHeading = 0;
      this.char.group.position.set(this.px, this.py, this.pz);
    }
    // Bring player's main car along via rail freight service
    if (!this.activeCar) {
      placeCar(this.lastCar, city.x + 4.4, groundSurfaceHeight(city.x + 4.4, city.z + 66), city.z + 66, 0);
      this.lastCar.paintMat.color.setHex(this.save.paint);
    }
    this.save.cityId = city.id;
    this.camYaw = 0;
    this.camPos.set(this.px, groundSurfaceHeight(this.px, this.pz) + 7, this.pz + 13);
    this.overlay = 'none';
    this.persist();
    this.audio.sfx('start');
    this.showToast(`وصلت بالقطار إلى ${city.nameAr} — طاكسيك معك!`, 'blue', 3.8);
    this.refreshGuide();
    this.refreshBeacons();
  }

  buyUpgrade(kind: keyof SaveData['upgrades']): boolean {
    const lvl = this.save.upgrades[kind];
    if (lvl >= 4) { this.showToast('وصلت هذه الترقية إلى المستوى الأقصى', 'blue'); return false; }
    const cost = upgradeCost(kind, lvl);
    if (this.save.money < cost) { this.showToast('الدراهم غير كافية لهذه الترقية', 'red'); return false; }
    this.save.money -= cost;
    this.save.upgrades[kind] = lvl + 1;
    if (kind === 'tank') this.fuel = this.maxFuel();
    this.audio.sfx('coin');
    this.showToast(`تم ترقية ${UPGRADE_INFO[kind].nameAr} إلى المستوى ${lvl + 1}`, 'green');
    this.persist();
    this.emitHud();
    return true;
  }

  setPaint(color: number): void {
    this.save.paint = color;
    this.lastCar.paintMat.color.setHex(color);
    if (this.activeCar) this.activeCar.paintMat.color.setHex(color);
    this.audio.sfx('ui');
    this.persist();
    this.emitHud();
  }

  serviceNow(kind: 'repair' | 'fuel'): boolean {
    if (kind === 'fuel') {
      const missing = this.maxFuel() - this.fuel;
      if (missing < 1) { this.showToast('خزان الوقود ممتلئ بالفعل', 'blue'); return false; }
      const cost = Math.min(this.save.money, Math.ceil(missing * 0.9));
      this.save.money = Math.max(0, this.save.money - cost);
      this.fuel = this.maxFuel();
      this.audio.sfx('repair');
      this.showToast('امتلأ خزان الوقود بالكامل', 'green');
    } else {
      if (this.condition > 99) { this.showToast('السيارة بحالة ممتازة ولا تحتاج إصلاحاً', 'blue'); return false; }
      const missing = 100 - this.condition;
      const cost = Math.min(this.save.money, Math.ceil(missing * 1.4));
      this.save.money = Math.max(0, this.save.money - cost);
      this.condition = 100;
      this.audio.sfx('repair');
      this.showToast('تم إصلاح هيكل السيارة بالكامل', 'green');
    }
    this.persist();
    this.emitHud();
    return true;
  }

  // ---------- Missions, passport & photography ----------

  startContract(id: string, travelToCity = false): void {
    const ct = getContract(id);
    if (!ct) return;
    if (this.mode === 'title') return;
    if (this.mode === 'paused' || this.mode === 'gameover' || this.mode === 'victory') this.transitionMode('playing');
    if (travelToCity) this.fastTravel(ct.cityId);
    this.activeMission = {
      contractId: ct.id,
      stageIndex: 0,
      timeLeft: ct.timeLimit,
      cargo: 100,
      startedAt: this.elapsed,
      photosTaken: 0,
    };
    this.missionResult = null;
    this.overlay = 'none';
    this.input.actions.clear();
    this.audio.sfx('checkpoint');
    this.showToast(`بدأت: ${ct.title} — اتبع الأسهم الذهبية`, 'gold', 4);
    this.lastStageKey = '';
    this.refreshGuide();
    this.refreshBeacons();
    this.emitHud();
  }

  cancelMission(): void {
    if (!this.activeMission) return;
    this.activeMission = null;
    this.overlay = 'none';
    this.world.setGuideRoute([]);
    this.guideRoute = [];
    this.showToast('تم إلغاء المهمة الحالية', 'blue');
    this.refreshBeacons();
    this.emitHud();
  }

  retryMission(): void {
    const id = this.missionResult?.contractId ?? this.activeMission?.contractId;
    this.missionResult = null;
    this.overlay = 'none';
    if (id) this.startContract(id);
  }

  private advanceStage(message?: string): void {
    if (!this.activeMission) return;
    const ct = this.currentContract();
    if (!ct) return;
    this.activeMission.stageIndex++;
    if (ct.type === 'race') this.activeMission.timeLeft += 5;
    this.audio.sfx('checkpoint');
    this.spawnParticles(this.activeCar ? this.activeCar.x : this.px, groundSurfaceHeight(this.activeCar ? this.activeCar.x : this.px, this.activeCar ? this.activeCar.z : this.pz) + 2, this.activeCar ? this.activeCar.z : this.pz, 0xffcf40, 32, 12);
    if (message) this.showToast(message, 'green', 3.2);
    if (this.activeMission.stageIndex >= ct.stages.length) {
      this.completeMission(false);
    } else {
      const next = this.activeStage()!;
      const msgs: Record<MissionStage['kind'], string> = {
        pickup: next.kind === 'dropoff' ? 'تم الاستلام! انطلق إلى الوجهة قبل نفاد الوقت' : message ?? 'تقدم إلى المرحلة التالية',
        dropoff: message ?? 'وصلت إلى النقطة التالية',
        checkpoint: `بوابة صحيحة! تبقى ${ct.stages.length - this.activeMission.stageIndex} بوابات (+5 ثوانٍ)`,
        photo: message ?? 'الوجهة التالية موضحة على الخريطة',
      };
      this.showToast(msgs[next.kind], 'green', 3.2);
      this.lastStageKey = '';
      this.refreshGuide();
    }
    this.emitHud();
  }

  private completeMission(fromPhoto: boolean): void {
    if (!this.activeMission) return;
    const ct = this.currentContract();
    if (!ct) { this.activeMission = null; return; }
    const am = this.activeMission;
    const repeat = this.save.completedContracts.includes(ct.id);
    const fragile = ct.type === 'delivery' || ct.type === 'taxi';
    const factor = fragile ? 0.55 + am.cargo * 0.0045 : 1;
    const timeBonus = ct.timeLimit > 0 ? Math.round(am.timeLeft * 1.3) : 0;
    const reward = Math.round((ct.reward * factor + timeBonus) * (repeat ? 0.45 : 1));

    if (!repeat) this.save.completedContracts.push(ct.id);
    this.save.money += reward;
    this.save.totalEarned += reward;
    this.activeMission = null;
    this.guideRoute = [];
    this.world.setGuideRoute([]);

    const newStamps = this.rewardNewStamps();
    this.audio.sfx('win');
    this.spawnParticles(this.activeCar ? this.activeCar.x : this.px, groundSurfaceHeight(this.px, this.pz) + 4, this.activeCar ? this.activeCar.z : this.pz, 0xf6b93b, 70, 18);

    const stampCity = getCity(ct.cityId);
    const msgParts = [`أنجزت «${ct.title}» بنجاح!`];
    if (fragile && am.cargo < 95) msgParts.push(`حالة الحمولة ${Math.round(am.cargo)}%`);
    if (newStamps.length) msgParts.push(`+ ختم مدينة ${newStamps.map((id) => getCity(id).nameAr).join(' و')}`);

    this.missionResult = {
      success: true,
      title: 'مهمة مكتملة بامتياز',
      message: msgParts.join(' • '),
      reward,
      stampCityId: stampCity.id,
      contractId: ct.id,
    };
    if (!fromPhoto) this.overlay = 'missionResult';
    this.persist();
    this.refreshBeacons();
    this.checkVictory();
  }

  private rewardNewStamps(): string[] {
    const current = computeStamps(this.save);
    const prev = this.save.stamps;
    const fresh = current.filter((s) => !prev.includes(s));
    if (fresh.length) {
      this.save.stamps = current;
      const bonus = fresh.length * 150;
      this.save.money += bonus;
      this.save.totalEarned += bonus;
      this.showToast(`ختم جديد في الجواز! +${bonus} درهم مكافأة الختم`, 'gold', 4.5);
    }
    return fresh;
  }

  private checkVictory(): void {
    const stamps = computeStamps(this.save);
    if (stamps.length >= CITIES.length && !this.save.victorySeen) {
      this.save.victorySeen = true;
      this.activeMission = null;
      this.overlay = 'none';
      this.missionResult = null;
      this.photoCard = null;
      this.transitionMode('victory');
      this.audio.sfx('win');
      this.spawnParticles(this.px, groundSurfaceHeight(this.px, this.pz) + 6, this.pz, 0x38bdf8, 90, 20);
      this.persist();
    }
  }

  takePhoto(): boolean {
    if (this.mode !== 'playing') return false;
    const stage = this.activeStage();
    let lm = this.nearbyPhotoLandmark();
    if (stage && stage.kind === 'photo' && lm) {
      // Prefer mission photo target if standing in its ring
      const x = this.activeCar ? this.activeCar.x : this.px, z = this.activeCar ? this.activeCar.z : this.pz;
      if (Math.hypot(stage.x - x, stage.z - z) < stage.radius + 8 && stage.landmarkId) {
        lm = lmById(stage.landmarkId) ?? lm;
      }
    }
    if (!lm) {
      this.showToast('اقترب من معلم سياحي أو من نقطة التصوير المضيئة لالتقاط بطاقة بريدية', 'blue', 3.2);
      return false;
    }
    const city = getCity(lm.cityId);
    const wasNew = !this.save.discoveredLandmarks.includes(lm.id);
    let reward = 0;
    let bonusText = '';
    if (wasNew) {
      this.save.discoveredLandmarks.push(lm.id);
      reward += lm.reward;
      this.save.money += reward;
      this.save.totalEarned += reward;
      bonusText = `اكتشاف أول • +${reward} درهم`;
      const cityLms = LANDMARKS.filter((l) => l.cityId === city.id);
      if (cityLms.every((l) => this.save.discoveredLandmarks.includes(l.id))) {
        this.save.money += 200;
        this.save.totalEarned += 200;
        bonusText += ' • اكتمل ألبوم المدينة +200 درهم!';
      }
      this.rewardNewStamps();
    }

    this.audio.sfx('shutter');
    // Clear transient dust/sparks so the postcard captures a clean architectural shot.
    this.particles.life.fill(0);
    for (let i = 0; i < this.particles.count; i++) this.particles.pos[i * 3 + 1] = -999;
    (this.particles.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Compose a curated postcard view of the landmark, capture it, then restore live camera seamlessly.
    const lp = landmarkPos(lm);
    const groundY = lm.id === 'spartel' ? 12 : groundSurfaceHeight(lp.x, lp.z);
    const heightHints: Record<string, number> = {
      koutoubia: 42, hassan2: 58, lighthouse: 24, hassantower: 27, twin: 44, bab: 12, mausoleum: 18,
      tannery: 8, qaraouiyine: 22, palace: 10, bluekasbah: 14, blueplaza: 7, bluealley: 9, oudayas: 11, tangierkasbah: 13, socco: 7, corniche: 14, square: 8,
    };
    const targetH = heightHints[lm.kind] ?? 12;
    const prevPos = this.camera.position.clone();
    const prevQuat = this.camera.quaternion.clone();
    const prevFov = this.camera.fov;
    const distMul = lm.kind === 'hassan2' ? 1.45 : lm.kind === 'koutoubia' ? 1.35 : 1.2;
    this.camera.position.set(lp.x + lm.photoOffset[0] * distMul, groundY + Math.max(7, lm.photoOffset[1] * 1.35), lp.z + lm.photoOffset[2] * distMul);
    this.camera.lookAt(lp.x, groundY + targetH, lp.z);
    this.camera.fov = 54;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.world.sky.position.copy(this.camera.position);
    this.world.setMarkersVisible(false);
    this.renderer.render(this.scene, this.camera);
    const image = this.canvas.toDataURL('image/jpeg', 0.88);
    this.world.setMarkersVisible(true);
    this.camera.position.copy(prevPos);
    this.camera.quaternion.copy(prevQuat);
    this.camera.fov = prevFov;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);
    this.photoCard = {
      image,
      title: lm.nameAr,
      subtitle: `${city.nameAr} • ${lm.nameFr}`,
      fact: lm.fact,
      cityId: city.id,
      landmarkId: lm.id,
      isNew: wasNew,
      reward,
    };

    // Advance photo contract if applicable
    let completedFinalPhoto = false;
    if (this.activeMission && stage && stage.kind === 'photo') {
      const x = this.activeCar ? this.activeCar.x : this.px, z = this.activeCar ? this.activeCar.z : this.pz;
      if ((stage.landmarkId === lm.id || Math.hypot(stage.x - x, stage.z - z) < stage.radius + 8) && Math.hypot(stage.x - x, stage.z - z) < stage.radius + 8) {
        if (this.activeMission.stageIndex + 1 >= (this.currentContract()?.stages.length ?? 1)) {
          this.completeMission(true);
          completedFinalPhoto = true;
        } else {
          this.advanceStage('أُضيفت الصورة إلى ألبوم المهمة!');
        }
      }
    }

    this.overlay = 'photo';
    this.persist();
    if ((this.mode as GameMode) !== 'victory') this.emitHud();
    void bonusText; void completedFinalPhoto;
    return true;
  }

  private handleInteract(): void {
    if (this.mode !== 'playing' || this.overlay !== 'none') return;
    const x = this.activeCar ? this.activeCar.x : this.px, z = this.activeCar ? this.activeCar.z : this.pz;
    const stage = this.activeStage();
    if (stage && stage.kind === 'photo' && Math.hypot(stage.x - x, stage.z - z) < stage.radius + 6) {
      this.takePhoto();
      return;
    }
    const lm = this.nearbyPhotoLandmark();
    if (lm && (!this.activeCar || Math.abs(this.activeCar.speed) < 6)) {
      this.takePhoto();
      return;
    }
    if (this.activeCar) {
      if (Math.abs(this.activeCar.speed) > 14) {
        this.showToast('خفّف السرعة أولاً قبل النزول من السيارة', 'red', 2);
        return;
      }
      // Exit to the right side of the vehicle
      const h = this.activeCar.heading;
      let ex = this.activeCar.x + Math.cos(h) * 2.9;
      let ez = this.activeCar.z + Math.sin(h) * 2.9;
      this.pxObj.x = ex; this.pxObj.z = ez;
      this.world.resolveCollision(this.pxObj, PLAYER.RADIUS);
      ex = this.pxObj.x; ez = this.pxObj.z;
      this.px = ex; this.pz = ez;
      this.py = groundSurfaceHeight(ex, ez);
      this.vy = 0;
      this.activeCar.speed *= 0.4;
      this.activeCar = null;
      this.char.group.visible = true;
      this.char.group.position.set(this.px, this.py, this.pz);
      this.audio.sfx('ui');
    } else {
      const car = this.nearestCar(PLAYER.ENTER_CAR_DIST);
      if (car) {
        this.activeCar = car;
        this.lastCar = car;
        car.speed = 0;
        this.char.group.visible = false;
        this.camYaw = car.heading;
        this.audio.sfx('start');
        this.showToast(`ركبت ${car.label} — Shift نيترو، Space فرامل يد`, 'gold', 3.4);
        return;
      }
      const ct = this.nearbyStartContract();
      if (ct) this.startContract(ct.id);
    }
  }

  horn(): void {
    this.audio.sfx('horn');
  }

  toggleHeadlights(): void {
    this.headlights = !this.headlights;
    this.showToast(this.headlights ? 'المصابيح الليلية التلقائية مفعّلة' : 'أُطفئت المصابيح الليلية', 'blue', 1.6);
  }

  cycleCamera(): void {
    this.cameraMode = (this.cameraMode + 1) % 3;
    this.audio.sfx('ui');
    const names = ['كاميرا خلفية واسعة', 'كاميرا قريبة', 'كاميرا غطاء المحرك'];
    this.showToast(names[this.cameraMode], 'blue', 1.8);
  }

  recoverVehicle(): void {
    if (this.mode !== 'playing') return;
    const x = this.activeCar ? this.activeCar.x : this.px, z = this.activeCar ? this.activeCar.z : this.pz;
    const rp = this.world.nearestRoadPoint(x, z);
    if (this.activeCar) {
      placeCar(this.activeCar, rp.x, groundSurfaceHeight(rp.x, rp.z) + 0.1, rp.z, 0);
    } else {
      this.px = rp.x; this.pz = rp.z; this.py = groundSurfaceHeight(rp.x, rp.z);
      this.vy = 0;
    }
    this.camYaw = 0;
    this.waterTimer = 0;
    this.audio.sfx('repair');
    this.showToast('تمت إعادة المركبة إلى أقرب طريق', 'green', 2.4);
  }

  persist(): void {
    const x = this.activeCar ? this.activeCar.x : this.px, z = this.activeCar ? this.activeCar.z : this.pz;
    this.save.x = x; this.save.z = z;
    this.save.inCar = Boolean(this.activeCar);
    this.save.cityId = nearestCity(x, z).id;
    this.save.fuel = this.fuel;
    this.save.condition = Math.max(1, this.condition);
    this.save.timeOfDay = this.timeOfDay;
    this.save.stamps = computeStamps(this.save);
    writeSave(this.save);
    this.hasSave = true;
  }

  private showToast(text: string, tone: 'gold' | 'green' | 'red' | 'blue' = 'gold', duration = 3): void {
    this.toast = text;
    this.toastTone = tone;
    this.toastTimer = duration;
  }

  private triggerGameOver(reason: string): void {
    if (this.mode !== 'playing') return;
    this.activeMission = null;
    this.gameOverReason = reason;
    this.overlay = 'none';
    this.transitionMode('gameover');
    this.audio.sfx('lose');
    this.persist();
  }

  private failMission(): void {
    if (!this.activeMission) return;
    const ct = this.currentContract();
    const cid = this.activeMission.contractId;
    this.activeMission = null;
    this.guideRoute = [];
    this.world.setGuideRoute([]);
    this.missionResult = {
      success: false,
      title: 'لم تكتمل المهمة',
      message: ct ? `انتهى الوقت المحدد لـ «${ct.title}». يمكنك المحاولة مجدداً مجاناً.` : 'انتهى الوقت.',
      reward: 0,
      contractId: cid,
    };
    this.overlay = 'missionResult';
    this.audio.sfx('lose');
    this.refreshBeacons();
    this.emitHud();
  }

  private refreshGuide(): void {
    const st = this.activeStage();
    if (!st) {
      this.guideRoute = [];
      this.world.setGuideRoute([]);
      return;
    }
    const x = this.activeCar ? this.activeCar.x : this.px, z = this.activeCar ? this.activeCar.z : this.pz;
    this.guideRoute = this.world.findRoute(x, z, st.x, st.z);
    this.world.setGuideRoute(this.guideRoute);
  }

  getGuideRoute(): { x: number; z: number }[] { return this.guideRoute; }

  setMinimapDrawer(fn: (() => void) | null): void {
    this.minimapDrawer = fn;
    fn?.();
  }

  private refreshBeacons(): void {
    if (this.mode !== 'playing') { this.world.setBeacons([]); return; }
    const list: { x: number; z: number; color: 'gold' | 'cyan' | 'green'; scale?: number }[] = [];
    const st = this.activeStage();
    if (st) {
      list.push({ x: st.x, z: st.z, color: st.kind === 'photo' ? 'cyan' : 'gold', scale: 1.15 });
    } else {
      const px = this.px, pz = this.pz;
      const sorted = CONTRACTS
        .filter((c) => !this.save.completedContracts.includes(c.id))
        .map((c) => ({ c, d: Math.hypot(c.stages[0].x - px, c.stages[0].z - pz) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 4);
      for (const s of sorted) list.push({ x: s.c.stages[0].x, z: s.c.stages[0].z, color: 'gold', scale: 0.78 });
    }
    this.world.setBeacons(list);
  }

  drawMinimap(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const st = this.activeStage();
    this.mapBaker.drawMinimap(
      ctx, w, h, this.px2(), this.pz2(), this.activeCar ? this.activeCar.heading : this.playerHeading,
      st ? this.guideRoute : [], st ? { x: st.x, z: st.z } : null,
      this.save.discoveredLandmarks, this.world.services, this.elapsed,
    );
  }

  private px2(): number { return this.activeCar ? this.activeCar.x : this.px; }
  private pz2(): number { return this.activeCar ? this.activeCar.z : this.pz; }

  getHighwayPaths(): { x: number; z: number }[][] { return this.world.highwaysPts; }

  // ---------- Simulation loop ----------

  private update(dt: number): void {
    if (this.disposed || this.simFrozen) return;
    this.handleHotkeys();

    const look = this.input.consumeLook();
    if (this.mode === 'playing' && this.overlay === 'none') {
      this.camYaw -= look.yaw * this.settings.sensitivity;
      this.camPitch = clamp(this.camPitch + look.pitch * this.settings.sensitivity * 0.7, -0.05, 1.15);
      if (Math.abs(look.yaw) > 0.001) this.mouseQuiet = 0;
    }

    const simRunning = this.mode === 'playing' && this.overlay === 'none';
    if (simRunning) {
      this.elapsed += dt;
      this.mouseQuiet += dt;
      if (this.settings.timeFlow) this.timeOfDay = (this.timeOfDay + dt * 0.055) % 24;

      if (this.activeCar) this.updateCar(dt, this.activeCar);
      else { this.updateFoot(dt); this.audio.updateEngine(false, 0, false, false); }

      this.updateMission(dt);
      this.updateServices(dt);
      this.world.updateTraffic(dt, this.px2(), this.pz2(), this.activeCar ? { x: this.activeCar.x, z: this.activeCar.z, speed: this.activeCar.speed } : null, null);
      this.checkTrafficCollisions();

      this.saveTimer += dt;
      if (this.saveTimer > 8) { this.saveTimer = 0; this.persist(); }
      this.routeTimer += dt;
      if (this.routeTimer > 4 && this.activeStage()) { this.routeTimer = 0; this.refreshGuide(); }
      this.beaconTimer += dt;
      if (this.beaconTimer > 1.2) { this.beaconTimer = 0; this.refreshBeacons(); }
    } else if (this.mode === 'title') {
      this.elapsed += dt;
      this.timeOfDay = 16.55;
      this.world.updateTraffic(dt, 99999, 99999, null, null);
    }
    if (!simRunning) this.audio.updateEngine(false, 0, false, false);

    // Timed UI elements tick in real render time via render() instead
    const px = this.px2(), pz = this.pz2();
    if (this.condition < 35 && this.activeCar && simRunning) {
      this.smokeClock = (this.smokeClock ?? 0) + dt;
      if (this.smokeClock > 0.11) {
        this.smokeClock = 0;
        this.spawnParticles(px, groundSurfaceHeight(px, pz) + 1.4, pz, 0x3a3f45, 2, 3);
      }
    }
    this.updateParticles(dt);

    if (this.crashCooldown > 0) this.crashCooldown -= dt;
    if (this.boundaryCooldown > 0) this.boundaryCooldown -= dt;
  }

  private smokeClock = 0;

  private handleHotkeys(): void {
    const act = (code: string) => this.input.consumeAction(code);

    if (act('Escape')) {
      if (this.mode === 'playing' && this.overlay !== 'none') this.closeOverlay();
      else if (this.mode === 'playing') this.pause();
      else if (this.mode === 'paused') this.resume();
    }

    if (this.mode === 'title') {
      if (act('Space') || act('Enter')) {
        this.startJourney(this.hasSave, this.titleCityId);
        this.input.actions.clear();
      } else {
        this.input.actions.clear();
      }
      return;
    }
    if (this.mode === 'gameover') {
      if (act('Space')) this.repairAndContinue();
      this.input.actions.clear();
      return;
    }
    if (this.mode === 'victory') {
      if (act('Space')) { this.transitionMode('playing'); this.overlay = 'none'; }
      this.input.actions.clear();
      return;
    }
    if (this.mode === 'paused') {
      if (act('Space')) this.resume();
      this.input.actions.clear();
      return;
    }

    // mode === playing
    if (this.overlay !== 'none') {
      if (act('KeyM') && this.overlay === 'map') this.closeOverlay();
      else if (act('KeyJ') && this.overlay === 'missions') this.closeOverlay();
      else if (act('KeyP') && this.overlay === 'passport') this.closeOverlay();
      else if (act('KeyG') && this.overlay === 'garage') this.closeOverlay();
      this.input.actions.clear();
      return;
    }

    if (act('KeyM')) { this.openOverlay('map'); return; }
    if (act('KeyJ')) { this.openOverlay('missions'); return; }
    if (act('KeyP')) { this.openOverlay('passport'); return; }
    if (act('KeyG')) { this.openOverlay('garage'); return; }
    if (act('KeyE')) this.handleInteract();
    if (act('KeyK')) this.takePhoto();
    if (act('KeyH')) this.horn();
    if (act('KeyL')) this.toggleHeadlights();
    if (act('KeyV')) this.cycleCamera();
    if (act('KeyR')) this.recoverVehicle();
  }

  private updateFoot(dt: number): void {
    const mx = this.input.moveX, mz = this.input.moveZ;
    const fx = Math.sin(this.camYaw), fz = -Math.cos(this.camYaw);
    const rx = Math.cos(this.camYaw), rz = Math.sin(this.camYaw);
    let wx = fx * mz + rx * mx, wz = fz * mz + rz * mx;
    const len = Math.hypot(wx, wz);
    const running = this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight');
    const speed = running ? PLAYER.RUN_SPEED : PLAYER.WALK_SPEED;
    let moved = 0;
    if (len > 0.05) {
      wx /= Math.max(1, len); wz /= Math.max(1, len);
      const ox = this.px, oz = this.pz;
      this.px += wx * speed * dt;
      this.pz += wz * speed * dt;
      this.pxObj.x = this.px; this.pxObj.z = this.pz;
      this.world.resolveCollision(this.pxObj, PLAYER.RADIUS);
      this.px = this.pxObj.x; this.pz = this.pxObj.z;
      moved = Math.hypot(this.px - ox, this.pz - oz);
      this.save.distanceKm += moved / 1000;
      this.playerHeading = Math.atan2(wx, -wz);
      this.walkCycle += moved * 2.4;
    } else {
      this.walkCycle = lerp(this.walkCycle, Math.round(this.walkCycle / Math.PI) * Math.PI, 0.1);
    }

    if (this.input.consumeAction('Space') && this.grounded) {
      this.vy = PLAYER.JUMP_SPEED;
      this.grounded = false;
    }
    this.vy -= PLAYER.GRAVITY * dt;
    const groundY = groundSurfaceHeight(this.px, this.pz) + 0.02;
    this.py += this.vy * dt;
    if (this.py <= groundY) { this.py = groundY; this.vy = 0; this.grounded = true; }

    this.px = clamp(this.px, -1500, 1820);
    this.pz = clamp(this.pz, -1490, 2020);
    this.char.group.position.set(this.px, this.py, this.pz);
    this.char.group.rotation.set(0, -this.playerHeading, 0);
    const swing = len > 0.05 ? Math.sin(this.walkCycle) * 0.65 : 0;
    this.char.leftLeg.rotation.x = swing;
    this.char.rightLeg.rotation.x = -swing;
    this.char.leftArm.rotation.x = -swing * 0.8;
    this.char.rightArm.rotation.x = swing * 0.8;
  }

  private updateCar(dt: number, car: CarEntity): void {
    const u = this.save.upgrades;
    const throttle = this.input.moveZ;
    const steerIn = this.input.moveX;
    const handbrake = this.input.isDown('Space');
    const boostHeld = (this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight')) && throttle > 0;
    const boosting = boostHeld && this.fuel > 2 && this.condition > 5;
    const fuelEmpty = this.fuel <= 0.1;

    const accel = CAR.BASE_ACCEL + u.engine * 5;
    const maxSpd = (car.baseMaxSpeed + u.engine * 5.5) * (boosting ? CAR.BOOST_MULT : 1) * (this.condition < 35 ? 0.76 : 1) * (fuelEmpty ? 0.12 : 1);

    if (throttle > 0.05) {
      car.speed += accel * throttle * (boosting ? 1.55 : 1) * dt;
    } else if (throttle < -0.05) {
      if (car.speed > 1.2) car.speed -= CAR.BRAKE_FORCE * dt;
      else car.speed -= CAR.REVERSE_ACCEL * dt;
    } else {
      const drag = handbrake ? 32 : 10.5 + Math.abs(car.speed) * 0.08;
      if (Math.abs(car.speed) < drag * dt) car.speed = 0;
      else car.speed -= Math.sign(car.speed) * drag * dt;
    }
    if (handbrake) car.speed *= 1 - Math.min(1, dt * 2.2);
    car.speed = clamp(car.speed, -CAR.REVERSE_MAX, maxSpd);

    const speedAbs = Math.abs(car.speed);
    const gripFactor = clamp(speedAbs / 5, 0, 1) * (1 - clamp(speedAbs / maxSpd, 0, 1) * 0.4);
    const turnBoost = handbrake ? 1.45 : 1;
    car.steer = lerp(car.steer, steerIn, clamp(dt * 10, 0, 1));
    const dirSign = car.speed >= -0.2 ? 1 : -1;
    car.heading += car.steer * CAR.TURN_RATE * gripFactor * turnBoost * dirSign * dt;

    const fx = Math.sin(car.heading), fz = -Math.cos(car.heading);
    const oldX = car.x, oldZ = car.z;
    car.x += fx * car.speed * dt;
    car.z += fz * car.speed * dt;

    // World boundaries
    const bxMin = -1520, bxMax = 1830, bzMin = -1500, bzMax = 2020;
    let hitBoundary = false;
    if (car.x < bxMin || car.x > bxMax) { car.x = clamp(car.x, bxMin, bxMax); hitBoundary = true; }
    if (car.z < bzMin || car.z > bzMax) { car.z = clamp(car.z, bzMin, bzMax); hitBoundary = true; }
    if (hitBoundary) {
      car.speed *= -0.2;
      if (this.boundaryCooldown <= 0) {
        this.showToast('وصلت إلى حدود العالم المفتوح — استدر نحو المدن والطرق', 'blue', 3);
        this.boundaryCooldown = 5;
      }
    }

    // Static collision using two axle circles for car shape approximation
    this.pxObj.x = car.x + fx * 1.25; this.pxObj.z = car.z + fz * 1.25;
    const o1 = this.world.resolveCollision(this.pxObj, 1.12);
    const ox1 = this.pxObj.x - (car.x + fx * 1.25), oz1 = this.pxObj.z - (car.z + fz * 1.25);
    this.pxObj.x = car.x - fx * 1.25; this.pxObj.z = car.z - fz * 1.25;
    const o2 = this.world.resolveCollision(this.pxObj, 1.12);
    const ox2 = this.pxObj.x - (car.x - fx * 1.25), oz2 = this.pxObj.z - (car.z - fz * 1.25);
    const overlap = Math.max(o1, o2);
    if (overlap > 0) {
      car.x += (ox1 + ox2) * 0.55;
      car.z += (oz1 + oz2) * 0.55;
      this.onCarImpact(Math.abs(car.speed), car.x, car.z);
    }

    // Fuel burn
    this.fuel = Math.max(0, this.fuel - (Math.abs(throttle) > 0.05 ? 0.2 : 0.045) * dt - (boosting ? 0.55 * dt : 0));

    // Water check (off bridge)
    if (isInWater(car.x, car.z) && car.y < 5.5) {
      this.waterTimer += dt;
      car.speed *= 0.92;
      if (this.waterTimer > 1.6) {
        this.condition = Math.max(5, this.condition - 6);
        this.recoverVehicle();
      }
    } else this.waterTimer = 0;

    this.save.distanceKm += Math.hypot(car.x - oldX, car.z - oldZ) / 1000;
    this.px = car.x; this.pz = car.z;
    this.py = groundSurfaceHeight(car.x, car.z) + 0.02;
    car.y = this.py - 0.02;

    // Slope pitch & suspension lean
    const hF = groundSurfaceHeight(car.x + fx * 2, car.z + fz * 2);
    const hB = groundSurfaceHeight(car.x - fx * 2, car.z - fz * 2);
    const slopePitch = Math.atan2(hF - hB, 4);
    car.group.rotation.order = 'YXZ';
    syncCarVisual(car, dt, handbrake || throttle < -0.05 && car.speed > 1);
    car.group.rotation.x = lerp(car.group.rotation.x, slopePitch, 0.35);
    car.group.rotation.z = lerp(car.group.rotation.z, -car.steer * car.speed * 0.0022, 0.2);

    if ((handbrake && speedAbs > 12) || this.waterTimer > 0.2) {
      if (Math.floor(this.elapsed * 30) % 2 === 0) {
        this.spawnParticles(car.x - fx * 2, this.py + 0.2, car.z - fz * 2, 0xc9b394, 1, 2);
      }
    }

    this.audio.updateEngine(true, car.speed, boosting, this.mode === 'playing' && this.overlay === 'none');
    this.audio.setRaceIntensity(this.activeMission?.contractId.includes('race') ? 1 : 0);
  }

  private onCarImpact(impact: number, x: number, z: number): void {
    if (this.activeCar) {
      if (this.activeCar.speed > 0) this.activeCar.speed *= -0.28;
      else this.activeCar.speed *= -0.2;
    }
    if (impact < 6) return;
    const uArmor = this.save.upgrades.armor;
    const dmg = Math.min(26, (impact - 5) * 0.95) * (1 - uArmor * 0.18);
    this.condition = Math.max(0, this.condition - dmg);
    this.camShake = Math.min(0.9, impact * 0.025);
    if (this.activeMission && this.activeStage()?.kind === 'dropoff' && this.currentContract()?.type !== 'race') {
      this.activeMission.cargo = Math.max(0, this.activeMission.cargo - dmg * 1.6);
      if (dmg > 5) this.showToast(`انتبه للحمولة! تلف بنسبة ${Math.round(100 - this.activeMission.cargo)}%`, 'red', 2.5);
    }
    if (this.crashCooldown <= 0) {
      this.audio.sfx('crash');
      this.crashCooldown = 0.35;
    }
    this.spawnParticles(x, groundSurfaceHeight(x, z) + 0.8, z, 0xffb84d, 14, 8);
    if (this.condition <= 0) {
      this.triggerGameOver('تضررت السيارة تماماً بعد الاصطدامات. خدمة الإنقاذ جاهزة لإعادتك إلى الطريق.');
    }
  }

  private checkTrafficCollisions(): void {
    if (!this.activeCar) return;
    const car = this.activeCar;
    for (const t of this.world.traffic) {
      if (!t.mesh.visible) continue;
      const dx = car.x - t.x, dz = car.z - t.z;
      const d = Math.hypot(dx, dz);
      if (d < 3.5 && d > 0.01) {
        const push = (3.5 - d);
        car.x += (dx / d) * push;
        car.z += (dz / d) * push;
        const impact = Math.abs(car.speed - t.speed * 0.5);
        this.onCarImpact(Math.max(8, impact), car.x, car.z);
        t.speed *= 0.4;
      }
    }
  }

  private updateMission(dt: number): void {
    if (!this.activeMission) return;
    const ct = this.currentContract();
    const st = this.activeStage();
    if (!ct || !st) { this.activeMission = null; return; }
    if (ct.timeLimit > 0) {
      this.activeMission.timeLeft -= dt;
      if (this.activeMission.timeLeft <= 0) { this.failMission(); return; }
    }
    const x = this.px2(), z = this.pz2();
    if (st.kind !== 'photo' && Math.hypot(st.x - x, st.z - z) < st.radius) {
      if (st.kind === 'pickup') this.advanceStage('تم الاستلام! اتجه نحو الوجهة التالية');
      else if (st.kind === 'checkpoint') this.advanceStage();
      else this.advanceStage();
    }
  }

  private serviceChimeCooldown = 0;
  private updateServices(dt: number): void {
    if (this.serviceChimeCooldown > 0) this.serviceChimeCooldown -= dt;
    if (!this.activeCar) return;
    const car = this.activeCar;
    for (const s of this.world.services) {
      const d = Math.hypot(s.x - car.x, s.z - car.z);
      if (d < 20 && Math.abs(car.speed) < 10) {
        if (s.kind === 'fuel' && this.fuel < this.maxFuel()) {
          this.fuel = Math.min(this.maxFuel(), this.fuel + 30 * dt);
          this.save.money = Math.max(0, this.save.money - 0.8 * dt * 3);
          if (this.fuel >= this.maxFuel() - 0.2 && this.serviceChimeCooldown <= 0) {
            this.serviceChimeCooldown = 5;
            this.audio.sfx('repair');
            this.showToast('اكتمل التزود بالوقود — طريقاً سعيدة!', 'green', 2.4);
          }
        } else if (s.kind === 'garage' && this.condition < 100) {
          this.condition = Math.min(100, this.condition + 24 * dt);
          this.save.money = Math.max(0, this.save.money - 0.6 * dt * 3);
          if (this.condition >= 99.8 && this.serviceChimeCooldown <= 0) {
            this.serviceChimeCooldown = 5;
            this.audio.sfx('repair');
            this.showToast('اكتمل إصلاح السيارة في الورشة!', 'green', 2.4);
          }
        }
      }
    }
  }

  private spawnParticles(x: number, y: number, z: number, hex: number, count: number, spread: number): void {
    const p = this.particles;
    const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
    for (let n = 0; n < count; n++) {
      const i = p.cursor;
      p.cursor = (p.cursor + 1) % p.count;
      p.pos[i * 3] = x + (hashFloat(i * 7 + n, this.elapsed) - 0.5) * 2;
      p.pos[i * 3 + 1] = y;
      p.pos[i * 3 + 2] = z + (hashFloat(i * 13 - n, this.elapsed) - 0.5) * 2;
      p.vel[i * 3] = (hashFloat(i, n + 1) - 0.5) * spread;
      p.vel[i * 3 + 1] = 3 + hashFloat(n, i + 9) * spread * 0.7;
      p.vel[i * 3 + 2] = (hashFloat(i + 4, n * 3) - 0.5) * spread;
      p.col[i * 3] = r; p.col[i * 3 + 1] = g; p.col[i * 3 + 2] = b;
      p.life[i] = 1.2 + hashFloat(i, n) * 0.9;
      p.maxLife[i] = p.life[i];
    }
    (p.points.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  private updateParticles(dt: number): void {
    const p = this.particles;
    for (let i = 0; i < p.count; i++) {
      if (p.life[i] <= 0) continue;
      p.life[i] -= dt;
      if (p.life[i] <= 0) { p.pos[i * 3 + 1] = -999; continue; }
      p.vel[i * 3 + 1] -= 9 * dt;
      p.pos[i * 3] += p.vel[i * 3] * dt;
      p.pos[i * 3 + 1] += p.vel[i * 3 + 1] * dt;
      p.pos[i * 3 + 2] += p.vel[i * 3 + 2] * dt;
    }
    (p.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  // ---------- Render & camera ----------

  private render(): void {
    if (!this.renderEnabled) return;
    this.renderBody();
  }

  private renderBody(): void {
    const nowMs = performance.now();
    const dtRender = clamp((nowMs - this.lastRenderNow) / 1000, 0.001, 0.1);
    this.lastRenderNow = nowMs;
    if (this.toastTimer > 0) {
      this.toastTimer -= dtRender;
      if (this.toastTimer <= 0) { this.toast = null; this.emitHud(); }
    }

    const px = this.px2(), pz = this.pz2();
    if (this.mode === 'title') {
      const lm = lmById(this.titlePresetLandmarkId) ?? LANDMARKS[0];
      const lp = landmarkPos(lm);
      const radius = lm.kind === 'hassan2' ? 195 : lm.kind === 'lighthouse' ? 110 : 146;
      const angle = this.titleAngle + this.elapsed * 0.025;
      const cx = lp.x + Math.sin(angle) * radius, cz = lp.z + Math.cos(angle) * radius;
      const baseY = lm.id === 'spartel' ? 12 : groundSurfaceHeight(lp.x, lp.z);
      this.camera.position.set(cx, baseY + 64, cz);
      const center = new THREE.Vector3(lp.x, baseY + 42, lp.z);
      const dir = center.clone().sub(this.camera.position).normalize();
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      const lookTarget = center.clone().addScaledVector(right, 34);
      this.camera.lookAt(lookTarget);
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
      this.world.setGuideRoute([]);
      this.world.updateGuide(px, pz, this.elapsed, false);
    } else {
      this.updateCamera(dtRender);
      this.world.updateGuide(px, pz, this.elapsed, this.mode === 'playing' && Boolean(this.activeStage()));
    }

    const nightFactor = 1 - smoothstep(-0.12, 0.15, Math.sin(((this.timeOfDay - 6) / 24) * Math.PI * 2));
    this.world.update(dtRender, this.elapsed, this.camera.position, px, pz, this.timeOfDay, this.headlights && Boolean(this.activeCar), Boolean(this.activeCar), this.activeCar ? this.activeCar.heading : this.camYaw);
    void nightFactor;

    if (!this.activeCar && this.mode !== 'title') {
      this.char.group.position.set(this.px, this.py, this.pz);
      this.char.group.visible = true;
    }

    this.renderer.render(this.scene, this.camera);
    window.__GAME_READY__ = true;
    const nowMini = performance.now();
    if (this.minimapDrawer && nowMini - this.lastMinimapDraw > 33) {
      this.lastMinimapDraw = nowMini;
      this.minimapDrawer();
    }

    this.frameCounter++;
    this.fpsClock += dtRender;
    if (this.fpsClock >= 0.5) {
      this.fps = Math.round(this.frameCounter / this.fpsClock);
      this.frameCounter = 0; this.fpsClock = 0;
    }

    this.hudTimer += dtRender;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this.emitHud();
      if (this.audio.muted !== this.settings.muted) {
        // keep internal sync without looping writeSettings
      }
    }
  }

  private updateCamera(dt: number): void {
    const px = this.px2(), pz = this.pz2();
    let targetX = px, targetY = 0, targetZ = pz;
    let dist = this.camDist;
    if (this.activeCar) {
      const car = this.activeCar;
      if (this.mouseQuiet > 1.3 && Math.abs(car.speed) > 6) {
        const diff = Math.atan2(Math.sin(car.heading - this.camYaw), Math.cos(car.heading - this.camYaw));
        this.camYaw += diff * clamp(dt * 2.6, 0, 1);
      }
      if (this.cameraMode === 2) {
        const fx = Math.sin(car.heading), fz = -Math.cos(car.heading);
        const hx = car.x + fx * 0.6, hz = car.z + fz * 0.6;
        this.camPos.set(hx, groundSurfaceHeight(car.x, car.z) + 1.55, hz);
        this.camera.position.copy(this.camPos);
        this.camera.lookAt(hx + fx * 30, this.camPos.y + this.camPitch * 4, hz + fz * 30);
        this.camera.fov = lerp(this.camera.fov, 68, 0.2);
        this.camera.updateProjectionMatrix();
        return;
      }
      const baseDist = this.cameraMode === 1 ? 9.5 : 14.5;
      dist = baseDist + Math.abs(car.speed) * 0.065;
      targetX = car.x + Math.sin(car.heading) * 4.5;
      targetY = car.y + 1.8;
      targetZ = car.z - Math.cos(car.heading) * 4.5;
    } else {
      dist = 9.6;
      targetX = px + Math.sin(this.camYaw) * 1.8; targetY = this.py + 2.05; targetZ = pz - Math.cos(this.camYaw) * 1.8;
    }

    const horiz = Math.cos(this.camPitch) * dist;
    let desiredX = targetX - Math.sin(this.camYaw) * horiz;
    let desiredZ = targetZ + Math.cos(this.camYaw) * horiz;
    let desiredY = targetY + Math.sin(this.camPitch) * dist + (this.activeCar ? 2.4 : 1.6);

    // Pull camera in if a building blocks the line of sight near ground level
    const scratch = { x: 0, z: 0 };
    for (let s = 0.35; s <= 1.001; s += 0.15) {
      const tx = lerp(targetX, desiredX, s), tz = lerp(targetZ, desiredZ, s);
      const ty = lerp(targetY, desiredY, s);
      scratch.x = tx; scratch.z = tz;
      const overlap = this.world.resolveCollision(scratch, 0.9);
      if (overlap > 0 && ty < 24) {
        desiredX = lerp(targetX, desiredX, Math.max(0.22, s - 0.15));
        desiredZ = lerp(targetZ, desiredZ, Math.max(0.22, s - 0.15));
        desiredY += 2.5;
        break;
      }
    }

    const alpha = 1 - Math.exp(-dt * 9);
    this.camPos.x = lerp(this.camPos.x, desiredX, alpha);
    this.camPos.y = lerp(this.camPos.y, desiredY, alpha);
    this.camPos.z = lerp(this.camPos.z, desiredZ, alpha);

    if (this.camShake > 0.002) {
      this.camPos.x += Math.sin(this.elapsed * 93) * this.camShake;
      this.camPos.y += Math.cos(this.elapsed * 77) * this.camShake * 0.7;
      this.camShake = Math.max(0, this.camShake - dt * 2.5);
    }

    this.camera.position.copy(this.camPos);
    this.camTarget.set(targetX, targetY, targetZ);
    this.camera.lookAt(this.camTarget);
    const targetFov = this.activeCar ? 62 + Math.abs(this.activeCar.speed) * 0.14 : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = lerp(this.camera.fov, targetFov, 0.15);
      this.camera.updateProjectionMatrix();
    }
    dist = this.camDist;
  }

  // ---------- Lifecycle ----------

  private onResize = (): void => {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private onVisibility = (): void => {
    if (document.hidden) {
      if (this.mode === 'playing' && this.overlay === 'none') this.pause();
      this.persist();
    }
  };

  private onCanvasPointer = (): void => {
    this.audio.unlockAudio();
    if (!this.audio.muted) this.audio.startMusic();
  };

  private buildDebugApi(): Record<string, unknown> {
    return {
      setRenderEnabled: (v: boolean) => { this.renderEnabled = v; },
      setQuality: (q: QualityTier) => this.setQuality(q),
      setTime: (h: number) => this.setTimeOfDay(h),
      setTimeLeft: (sec: number) => { if (this.activeMission) { this.activeMission.timeLeft = sec; this.emitHud(); } },
      setSimFrozen: (v: boolean) => { this.simFrozen = v; },
      step: (seconds: number) => {
        const prev = this.simFrozen;
        this.simFrozen = false;
        const n = Math.max(1, Math.round(seconds * 60));
        for (let i = 0; i < n; i++) this.update(1 / 60);
        this.simFrozen = prev;
      },
      pauseLoop: (p: boolean) => { if (p) this.loop.stop(); else this.loop.start(); },
      renderStill: () => {
        const prev = this.renderEnabled;
        this.renderEnabled = true;
        this.renderBody();
        this.renderEnabled = prev;
      },
      getState: () => {
        const gl = this.renderer.getContext();
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
        return {
          mode: this.mode, overlay: this.overlay, inCar: Boolean(this.activeCar),
          x: this.px2(), z: this.pz2(), money: this.save.money, condition: this.condition, fuel: this.fuel,
          stamps: computeStamps(this.save), discovered: [...this.save.discoveredLandmarks],
          activeMission: this.activeMission ? { ...this.activeMission } : null,
          drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles,
          fps: this.fps, renderer: rendererStr,
          camPos: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
          carPos: this.activeCar ? { x: this.activeCar.x, y: this.activeCar.y, z: this.activeCar.z, heading: this.activeCar.heading, visible: this.activeCar.group.visible, children: this.activeCar.group.children.length } : null,
          camYaw: this.camYaw, camPitch: this.camPitch,
        };
      },
      teleport: (x: number, z: number, heading?: number) => {
        if (this.activeCar) placeCar(this.activeCar, x, groundSurfaceHeight(x, z), z, heading ?? 0);
        else { this.px = x; this.pz = z; this.py = groundSurfaceHeight(x, z); }
        if (heading !== undefined) { this.camYaw = heading; this.playerHeading = heading; }
        this.camPos.set(x - Math.sin(this.camYaw) * 10, groundSurfaceHeight(x, z) + 7, z + Math.cos(this.camYaw) * 10);
        this.refreshGuide();
      },
      frameAt: (x: number, z: number, lookX: number, lookZ: number, mode = 'car', pitch = 0.2) => {
        const h = Math.atan2(lookX - x, -(lookZ - z));
        if (mode === 'car' && !this.activeCar) {
          const car = this.cars[0];
          this.activeCar = car; this.lastCar = car;
          this.char.group.visible = false;
        }
        if (mode === 'foot' && this.activeCar) { this.activeCar = null; this.char.group.visible = true; }
        if (this.activeCar) placeCar(this.activeCar, x, groundSurfaceHeight(x, z), z, h);
        else { this.px = x; this.pz = z; this.py = groundSurfaceHeight(x, z); }
        this.camYaw = h; this.playerHeading = h; this.camPitch = pitch;
        this.mouseQuiet = 0;
        const dist = this.activeCar ? 15 : 10;
        this.camPos.set(x - Math.sin(h) * dist, groundSurfaceHeight(x, z) + (this.activeCar ? 7.5 : 6), z + Math.cos(h) * dist);
        this.refreshGuide();
      },
      teleportToStage: () => {
        const st = this.activeStage();
        if (!st) return false;
        const x = st.x + Math.min(4, st.radius * 0.3), z = st.z;
        if (this.activeCar) placeCar(this.activeCar, x, groundSurfaceHeight(x, z), z, 0);
        else { this.px = x; this.pz = z; this.py = groundSurfaceHeight(x, z); }
        return true;
      },
      grantMoney: (n: number) => { this.save.money += n; this.emitHud(); },
      setCondition: (v: number) => {
        this.condition = v;
        if (v <= 0) this.triggerGameOver('توقفت السيارة بسبب الضرر الشديد — اختر خدمة الإنقاذ للمتابعة.');
        this.emitHud();
      },
      teleportCity: (id: string) => this.fastTravel(id),
      startMission: (id: string, travel = false) => this.startContract(id, travel),
      cancelMission: () => this.cancelMission(),
      takePhoto: () => this.takePhoto(),
      completeStampsForTest: () => {
        for (const c of CITIES) {
          if (!computeStamps(this.save).includes(c.id)) {
            const first = CONTRACTS.find((ct) => ct.cityId === c.id)!;
            if (!this.save.completedContracts.includes(first.id)) this.save.completedContracts.push(first.id);
          }
        }
        this.save.stamps = computeStamps(this.save);
        this.persist();
        this.checkVictory();
      },
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.persist();
    this.loop.stop();
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.canvas.removeEventListener('pointerdown', this.onCanvasPointer);
    this.input.dispose();
    this.audio.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          const rec = m as unknown as Record<string, unknown>;
          for (const key of ['map', 'emissiveMap', 'roughnessMap']) {
            const tex = rec[key];
            if (tex instanceof THREE.Texture) tex.dispose();
          }
          m.dispose();
        }
      }
    });
    this.renderer.dispose();
    this.listeners.clear();
    delete window.__gameProbe;
    delete (window as unknown as { __gameDebug?: unknown }).__gameDebug;
    window.__GAME_READY__ = false;
  }
}

function hashFloat(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
