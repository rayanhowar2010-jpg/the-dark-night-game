export const INPUT_CONFIG = {
  MOUSE_SENS_X: 0.0028,
  MOUSE_SENS_Y: 0.0022,
  INVERT_X: false,
  INVERT_Y: false,
} as const;

export const WORLD = {
  MIN_X: -1660,
  MAX_X: 1860,
  MIN_Z: -1640,
  MAX_Z: 2060,
  OCEAN_X: -1235,
  NORTH_SEA_Z: -1515,
  CITY_PITCH: 64,
  CITY_ROAD_HALF: 7.5,
  CAR_RIDE_HEIGHT: 0.05,
} as const;

export const PLAYER = {
  WALK_SPEED: 7.5,
  RUN_SPEED: 13.5,
  JUMP_SPEED: 8.5,
  GRAVITY: 24,
  RADIUS: 0.55,
  ENTER_CAR_DIST: 7.5,
} as const;

export const CAR = {
  BASE_ACCEL: 23,
  REVERSE_ACCEL: 13,
  BASE_MAX_SPEED: 48,
  REVERSE_MAX: 15,
  BRAKE_FORCE: 38,
  TURN_RATE: 2.15,
  BOOST_MULT: 1.42,
  WIDTH: 2.05,
  LENGTH: 4.5,
} as const;

export const SAVE_KEY = 'douroub-maghreb-save-v1';
export const SETTINGS_KEY = 'douroub-maghreb-settings-v1';

export const PAINTS = [
  { name: 'أحمر التاكسي الصغير', color: 0xc92a2a },
  { name: 'بيج الجائزة الكبرى', color: 0xe2c286 },
  { name: 'أزرق شفشاون', color: 0x2878c8 },
  { name: 'أزرق ماجوريل', color: 0x1c49b8 },
  { name: 'أخضر الزليج', color: 0x187a5b },
  { name: 'أبيض طنجة', color: 0xf1ede2 },
  { name: 'ذهبي الصحراء', color: 0xd8932e },
] as const;

export const UPGRADE_INFO = {
  engine: { nameAr: 'المحرك والسرعة', desc: 'تسارع أقوى وسرعة قصوى أعلى على الطرق السريعة', baseCost: 320 },
  tires: { nameAr: 'الإطارات والثبات', desc: 'تماسك أفضل في المنعطفات وكبح أسرع', baseCost: 260 },
  tank: { nameAr: 'خزان الوقود', desc: 'سعة أكبر لمسافات أطول بين المدن', baseCost: 220 },
  armor: { nameAr: 'حماية الهيكل', desc: 'يقلل ضرر الاصطدامات ويحافظ على الحمولة', baseCost: 280 },
} as const;

export const START_MONEY = 450;
