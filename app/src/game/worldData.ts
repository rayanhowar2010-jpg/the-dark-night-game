import type { CityDef, ContractDef, LandmarkDef, MissionStage } from './types';

export const CITIES: CityDef[] = [
  {
    id: 'tangier', nameAr: 'طنجة', nameFr: 'Tanger', regionAr: 'الشمال • ملتقى البحرين',
    tagline: 'بيوت بيضاء، مضيق جبل طارق، وقلاع تطل على المتوسط',
    x: -320, z: -1160, baseY: 10, accent: '#45b8d8',
    palette: [0xf3efe4, 0xeae4d6, 0xffffff, 0xdde8ea, 0xe9d8bd],
    roofPalette: [0xb45a3c, 0xc76b48, 0x3f8b8f], taxiColor: 0xe2c286,
  },
  {
    id: 'chefchaouen', nameAr: 'شفشاون', nameFr: 'Chefchaouen', regionAr: 'جبال الريف • المدينة الزرقاء',
    tagline: 'أزقة زرقاء ونوافذ نيلية فوق سفوح جبال الريف',
    x: 560, z: -920, baseY: 26, accent: '#4da3ff',
    palette: [0x2b7bc0, 0x4396d6, 0x72b8e8, 0x9ad2f0, 0xd8eef8, 0x3c8ed0],
    roofPalette: [0xc46b45, 0xb55838, 0xd8845a], taxiColor: 0x2878c8,
  },
  {
    id: 'rabat', nameAr: 'الرباط', nameFr: 'Rabat', regionAr: 'العاصمة • المحيط الأطلسي',
    tagline: 'برج حسان، أسوار الأوداية، وهندسة إمبراطورية هادئة',
    x: -880, z: -360, baseY: 8, accent: '#d6a84f',
    palette: [0xf2ead9, 0xe8dcc5, 0xfaf6ec, 0xe2d0b1, 0xd9c5a3],
    roofPalette: [0x2b7c58, 0x368c63, 0xc26342], taxiColor: 0x2c6ec9,
  },
  {
    id: 'casablanca', nameAr: 'الدار البيضاء', nameFr: 'Casablanca', regionAr: 'الدار البيضاء • ساحل الأطلسي',
    tagline: 'مسجد الحسن الثاني، الأبراج الحديثة، وتاكسيات حمراء',
    x: -930, z: 420, baseY: 6, accent: '#ef5350',
    palette: [0xf4efe4, 0xe6dfd2, 0xfaf8f2, 0xdcd5c8, 0xead9c2],
    roofPalette: [0xb9b2a6, 0xc7b9a4, 0x2e8460], taxiColor: 0xc92a2a,
  },
  {
    id: 'fes', nameAr: 'فاس', nameFr: 'Fès', regionAr: 'المدينة العتيقة • عاصمة الحرف',
    tagline: 'باب بوجلود، العمائر الخضراء، ودباغة الأصباغ التاريخية',
    x: 520, z: -140, baseY: 18, accent: '#d98b3a',
    palette: [0xd8b27c, 0xc89d67, 0xe3c392, 0xb98b59, 0xd2a36b],
    roofPalette: [0x2d7e52, 0x3a9261, 0x8c633e], taxiColor: 0xc92a2a,
  },
  {
    id: 'marrakech', nameAr: 'مراكش', nameFr: 'Marrakech', regionAr: 'الحمراء • سفوح الأطلس',
    tagline: 'الكتبية، جامع الفنا، أسواق الأصباغ وظلال الأطلس',
    x: -180, z: 1180, baseY: 12, accent: '#e36d44',
    palette: [0xc95f3e, 0xd8744e, 0xb94f33, 0xe08b63, 0xcc6846],
    roofPalette: [0xb44f32, 0x2f7d55, 0xa6482f], taxiColor: 0xe2c286,
  },
];

export function getCity(id: string): CityDef {
  return CITIES.find((c) => c.id === id) ?? CITIES[5];
}

export const LANDMARKS: LandmarkDef[] = [
  // Marrakech
  {
    id: 'koutoubia', cityId: 'marrakech', nameAr: 'جامع الكتبية', nameFr: 'Koutoubia', kind: 'koutoubia',
    dx: -96, dz: -96, radius: 64, photoOffset: [42, 4, 58], lookAtOffset: [0, 34, 0],
    fact: 'بُني منبر الكتبية في القرن الثاني عشر، وتعلو قمته أربع كرات ذهبية حسب الموروث المشهور.', reward: 140,
  },
  {
    id: 'jamaa', cityId: 'marrakech', nameAr: 'ساحة جامع الفنا', nameFr: 'Jemaa el-Fnaa', kind: 'square',
    dx: 32, dz: 32, radius: 56, photoOffset: [-28, 5, 42], lookAtOffset: [0, 3, 0],
    fact: 'قلب مراكش النابض؛ تتنوع فيه الأكشاك والحرفيون وعروض الحلقات منذ قرون.', reward: 130,
  },
  {
    id: 'bahia', cityId: 'marrakech', nameAr: 'قصر الباهية', nameFr: 'Palais Bahia', kind: 'palace',
    dx: 160, dz: 160, radius: 48, photoOffset: [0, 4, 34], lookAtOffset: [0, 6, 0],
    fact: 'تحفة من الزليج والخشب المزخرف والرخام، بناها أحمد بن موسى سنة 1866.', reward: 140,
  },
  // Casablanca
  {
    id: 'hassan2', cityId: 'casablanca', nameAr: 'مسجد الحسن الثاني', nameFr: 'Mosquée Hassan II', kind: 'hassan2',
    dx: -256, dz: -32, radius: 78, photoOffset: [62, 5, 62], lookAtOffset: [-10, 42, 0],
    fact: 'يشرف مئذنة المسجد البالغ ارتفاعها 210 أمتار على المحيط الأطلسي مباشرة.', reward: 180,
  },
  {
    id: 'twin', cityId: 'casablanca', nameAr: 'التوأم سنتر', nameFr: 'Twin Center', kind: 'twin',
    dx: 96, dz: -96, radius: 46, photoOffset: [-34, 6, 40], lookAtOffset: [0, 42, 0],
    fact: 'برجان توأمان يمثلان نموذجاً للعمارة الحديثة في قلب المعاريف بالدار البيضاء.', reward: 130,
  },
  {
    id: 'corniche', cityId: 'casablanca', nameAr: 'كورنيش عين الذياب', nameFr: 'Corniche Aïn Diab', kind: 'corniche',
    dx: -224, dz: 160, radius: 44, photoOffset: [14, 5, 26], lookAtOffset: [-20, 4, 0],
    fact: 'واجهة بحرية للمقاهي والأمواج ومنارة الهنك التاريخية غرب المدينة.', reward: 120,
  },
  // Rabat
  {
    id: 'hassantower', cityId: 'rabat', nameAr: 'صومعة حسان', nameFr: 'Tour Hassan', kind: 'hassantower',
    dx: 96, dz: -96, radius: 66, photoOffset: [-38, 5, 48], lookAtOffset: [0, 24, 0],
    fact: 'مئذنة جامع يعقوب المنصور الذي لم يكتمل، وتحيط بها مئات الأعمدة الرخامية.', reward: 150,
  },
  {
    id: 'oudayas', cityId: 'rabat', nameAr: 'قصبة الأوداية', nameFr: 'Kasbah des Oudayas', kind: 'oudayas',
    dx: -160, dz: -96, radius: 52, photoOffset: [24, 5, 38], lookAtOffset: [0, 10, 0],
    fact: 'قصبة بيضاء وزرقاء ببابها الأندلسي العظيم تطل على مصب أبي رقراق.', reward: 140,
  },
  {
    id: 'mausoleum', cityId: 'rabat', nameAr: 'ضريح محمد الخامس', nameFr: 'Mausolée Mohammed V', kind: 'mausoleum',
    dx: 32, dz: 96, radius: 48, photoOffset: [28, 5, 34], lookAtOffset: [0, 14, 0],
    fact: 'جناح رخامي بسقف أخضر مقبب وقبة ذهبية تحرسه أبواب نحاسية ثقيلة.', reward: 140,
  },
  // Fez
  {
    id: 'bab', cityId: 'fes', nameAr: 'باب بوجلود', nameFr: 'Bab Bou Jeloud', kind: 'bab',
    dx: -96, dz: -96, radius: 44, photoOffset: [0, 4, 34], lookAtOffset: [0, 10, 0],
    fact: 'البوابة الأيقونية المزخرفة بالزليج الأزرق والأخضر، ومدخل المدينة العتيقة بفاس.', reward: 140,
  },
  {
    id: 'quaraouiyine', cityId: 'fes', nameAr: 'الجامع القرويين', nameFr: 'Al-Qarawiyyin', kind: 'qaraouiyine',
    dx: 32, dz: 32, radius: 54, photoOffset: [-30, 5, 40], lookAtOffset: [0, 18, 0],
    fact: 'من أقدم جامعات العالم العاملة، تشتهر ساحاته بالزليج والأسقف الخضراء.', reward: 150,
  },
  {
    id: 'tannery', cityId: 'fes', nameAr: 'دباغة شوارة', nameFr: 'Tannerie Chouara', kind: 'tannery',
    dx: 160, dz: 160, radius: 46, photoOffset: [-28, 18, -30], lookAtOffset: [0, 2, 0],
    fact: 'حوض البرك الدائرية الملونة يدوياً بالأصباغ الطبيعية منذ قرون طويلة.', reward: 140,
  },
  // Chefchaouen
  {
    id: 'utahammam', cityId: 'chefchaouen', nameAr: 'ساحة أوطا الحمام', nameFr: 'Plaza Uta el-Hammam', kind: 'blueplaza',
    dx: 32, dz: -32, radius: 46, photoOffset: [-26, 5, 34], lookAtOffset: [0, 6, 0],
    fact: 'ساحة عتيقة تحيط بها المقاهي والأقواس الزرقاء وقلب المدينة النابض.', reward: 120,
  },
  {
    id: 'chefchaouen_kasbah', cityId: 'chefchaouen', nameAr: 'قصبة شفشاون', nameFr: 'Kasbah Chefchaouen', kind: 'bluekasbah',
    dx: -96, dz: -96, radius: 46, photoOffset: [32, 5, 32], lookAtOffset: [0, 14, 0],
    fact: 'بُنيت القصبة في القرن الخامس عشر بأبراجها الحمراء وسط البيوت الزرقاء.', reward: 130,
  },
  {
    id: 'bluealley', cityId: 'chefchaouen', nameAr: 'الأزقة الزرقاء المتدرجة', nameFr: 'Ruelle Bleue', kind: 'bluealley',
    dx: 160, dz: 96, radius: 40, photoOffset: [0, 5, 26], lookAtOffset: [0, 6, 0],
    fact: 'أدراج وأقواس مصبوغة بدرجات النيلي والفيروزي تزينها أصص الورود.', reward: 130,
  },
  // Tangier
  {
    id: 'tangierkasbah', cityId: 'tangier', nameAr: 'قصبة طنجة', nameFr: 'Kasbah Tanger', kind: 'tangierkasbah',
    dx: -96, dz: -96, radius: 48, photoOffset: [34, 5, 36], lookAtOffset: [0, 12, 0],
    fact: 'أسوار عالية وبوابات عتيقة تحمي المدينة القديمة وتطل على المضيق.', reward: 130,
  },
  {
    id: 'socco', cityId: 'tangier', nameAr: 'السوق الكبير', nameFr: 'Grand Socco', kind: 'socco',
    dx: 32, dz: 32, radius: 46, photoOffset: [-28, 5, 34], lookAtOffset: [0, 5, 0],
    fact: 'ساحة دائرية بالنخيل والنوافير وباب فاس، ملتقى الطريق بين المدينة القديمة والجديدة.', reward: 120,
  },
  {
    id: 'spartel', cityId: 'tangier', nameAr: 'منارة رأس سبارطل', nameFr: 'Phare du Cap Spartel', kind: 'lighthouse',
    dx: -880, dz: -360, absolute: true, radius: 48, photoOffset: [36, 5, 38], lookAtOffset: [0, 20, 0],
    fact: 'عند أقصى شمال غرب المغرب حيث يلتقي البحر الأبيض المتوسط بالمحيط الأطلسي.', reward: 180,
  },
];

export function landmarkPos(lm: LandmarkDef): { x: number; z: number } {
  if (lm.absolute) return { x: lm.dx, z: lm.dz };
  const c = getCity(lm.cityId);
  return { x: c.x + lm.dx, z: c.z + lm.dz };
}

export function lmById(id: string): LandmarkDef | undefined {
  return LANDMARKS.find((l) => l.id === id);
}

/** Snap a point onto the nearest city avenue so vehicle waypoints sit on drivable asphalt. */
export function toRoadPoint(x: number, z: number): { x: number; z: number } {
  const c = nearestCity(x, z);
  const lx = x - c.x, lz = z - c.z;
  if (Math.abs(lx) < 300 && Math.abs(lz) < 300) {
    const rx = Math.round(lx / 64) * 64;
    const rz = Math.round(lz / 64) * 64;
    if (Math.abs(lx - rx) <= Math.abs(lz - rz)) return { x: c.x + rx, z };
    return { x, z: c.z + rz };
  }
  return { x, z };
}

export function nearestCity(x: number, z: number): CityDef {
  let best = CITIES[0], bd = Infinity;
  for (const c of CITIES) {
    const d = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

export interface HighwayDef {
  id: string;
  points: [number, number][];
  kind: 'motorway' | 'national';
}

export const HIGHWAYS: HighwayDef[] = [
  { id: 'a1-north', kind: 'motorway', points: [[-320, -1160], [-640, -920], [-880, -360], [-906, 420]] },
  { id: 'tanger-med', kind: 'national', points: [[-320, -1160], [-10, -1060], [560, -920]] },
  { id: 'chef-fes', kind: 'national', points: [[560, -920], [610, -540], [520, -140]] },
  { id: 'rabat-fes', kind: 'motorway', points: [[-880, -360], [-360, -270], [80, -210], [520, -140]] },
  { id: 'casa-marrakech', kind: 'motorway', points: [[-930, 420], [-790, 820], [-420, 1050], [-180, 1180]] },
  { id: 'fes-marrakech', kind: 'national', points: [[520, -140], [330, 420], [140, 820], [-180, 1180]] },
  { id: 'tangier-cap', kind: 'national', points: [[-320, -1160], [-820, -1340], [-1180, -1420], [-1200, -1520]] },
  { id: 'spartel-link', kind: 'national', points: [[-1200, -1520], [-1200, -1500], [-1200, -1520]] },
  { id: 'marrakech-sahara', kind: 'national', points: [[-180, 1180], [420, 1240], [980, 1340], [1450, 1430]] },
];

// Extra spur to Cape Spartel landmark position (-1200, -1520 is offset, lighthouse at -880,-360 absolute!)
// Fix lighthouse coordinates cleanly: place Cape Spartel on Atlantic cliff northwest of Tangier.
LANDMARKS.find((l) => l.id === 'spartel')!.dx = -1210;
LANDMARKS.find((l) => l.id === 'spartel')!.dz = -1375;
HIGHWAYS.find((h) => h.id === 'tangier-cap')!.points = [[-320, -1160], [-760, -1250], [-1130, -1330], [-1210, -1375]];
HIGHWAYS.splice(HIGHWAYS.findIndex((h) => h.id === 'spartel-link'), 1);

export const DESERT_CAMP = { x: 1450, z: 1430, nameAr: 'مخيم الكثبان الذهبية', nameFr: 'Bivouac du Sahara' };

function stageOnRoad(x: number, z: number, name: string, kind: MissionStage['kind'], hint: string, radius = 19, landmarkId?: string): MissionStage {
  const p = toRoadPoint(x, z);
  return { name, x: p.x, z: p.z, kind, hint, radius, landmarkId };
}

function ringCircuit(c: CityDef): { x: number; z: number }[] {
  const pts = [
    [0, -192], [128, -256], [256, -128], [256, 64], [192, 256],
    [-64, 256], [-256, 128], [-256, -64], [-128, -256],
  ];
  return pts.map(([x, z]) => ({ x: c.x + x, z: c.z + z }));
}

function buildContracts(): ContractDef[] {
  const out: ContractDef[] = [];
  const pairs: Record<string, string> = {
    marrakech: 'casablanca', casablanca: 'rabat', rabat: 'tangier',
    tangier: 'chefchaouen', chefchaouen: 'fes', fes: 'marrakech',
  };
  const deliveryGoods: Record<string, string> = {
    marrakech: 'سجاد مراكشي منسوج يدوياً', casablanca: 'قطع غيار لمحل بالرباط',
    rabat: 'مخطوطات وكتب تراثية', tangier: 'حلويات الطبقة الطنجاوية',
    chefchaouen: 'أصباغ نيلية وحقائب جلدية', fes: 'أواني فخارية مزخرفة بالزليج',
  };
  const taxiTitles: Record<string, [string, string]> = {
    marrakech: ['أجرة جامع الفنا', 'خذ السائح من قرب ساحة جامع الفنا إلى جناح الكتبية قبل انتهاء الوقت.'],
    casablanca: ['تاكسي من الكورنيش', 'انقل الزبون من كورنيش عين الذياب إلى وسط المعاريف بسرعة وأمان.'],
    rabat: ['من الأوداية إلى حسان', 'زبون يستعجل موعده قرب الأوداية ويريد الوصول إلى صومعة حسان.'],
    tangier: ['راكب من السوق الكبير', 'اصطحب الراكب في جولة قصيرة إلى أسوار القصبة طنجة.'],
    chefchaouen: ['جولة في المدينة الزرقاء', 'أقلّ الراكب بين أشهر ساحات شفشاون الزرقاء مع قيادة سلسة.'],
    fes: ['أجرة باب بوجلود', 'خذ الحرفي من قرب باب بوجلود إلى ساحة القرويين والدباغة.'],
  };

  for (const c of CITIES) {
    const localLms = LANDMARKS.filter((l) => l.cityId === c.id);
    const l0 = localLms[0], l1 = localLms[1], l2 = localLms[2];
    const [tt, ts] = taxiTitles[c.id];
    const p0 = landmarkPos(l0), p1 = landmarkPos(l1), p2 = landmarkPos(l2);
    out.push({
      id: `${c.id}-taxi`, cityId: c.id, title: tt, type: 'taxi',
      summary: ts, reward: 240, timeLimit: 125, difficulty: 1,
      stages: [
        stageOnRoad(p1.x, p1.z, `نقطة الانطلاق • ${l1.nameAr}`, 'pickup', `توقف داخل الدائرة لاصطحاب الزبون`, 22, l1.id),
        stageOnRoad(p0.x, p0.z, `الوجهة • ${l0.nameAr}`, 'dropoff', `أوصل الزبون بأمان إلى ${l0.nameAr}`, 22, l0.id),
      ],
    });

    const dest = getCity(pairs[c.id]);
    const destLm = LANDMARKS.find((l) => l.cityId === dest.id)!;
    const dp = landmarkPos(destLm);
    out.push({
      id: `${c.id}-delivery`, cityId: c.id, title: `شحنة من ${c.nameAr} إلى ${dest.nameAr}`, type: 'delivery',
      summary: `انقل ${deliveryGoods[c.id]} من ${c.nameAr} إلى ${dest.nameAr}. القيادة الحذرة تحافظ على قيمة الحمولة.`,
      reward: 520, timeLimit: 245, difficulty: 2,
      stages: [
        stageOnRoad(p2.x, p2.z, `استلم الحمولة • ${l2.nameAr}`, 'pickup', `توقف لتحميل الشحنة`, 23, l2.id),
        stageOnRoad(dp.x, dp.z, `التسليم • ${destLm.nameAr} (${dest.nameAr})`, 'dropoff', `توجه عبر الطريق السريع إلى ${dest.nameAr} وحافظ على الحمولة`, 25, destLm.id),
      ],
    });

    const circuit = ringCircuit(c);
    const cpStages = circuit.map((p, i) => stageOnRoad(p.x, p.z, `بوابة السباق ${i + 1}`, 'checkpoint', `اعبر البوابة ${i + 1} من ${circuit.length}`, 24));
    out.push({
      id: `${c.id}-race`, cityId: c.id, title: `سباق حلبة ${c.nameAr}`, type: 'race',
      summary: `سباق شوارع سريع حول شوارع ${c.nameAr} عبر 9 بوابات مضيئة. استخدم النيترو (Shift) في المستقيمات.`,
      reward: 460, timeLimit: 115, difficulty: 3, stages: cpStages,
    });

    // Relaxed photo tour: no timer pressure, teaches discovery and postcard capture.
    const qStages: MissionStage[] = [l0, l2].map((lm) => {
      const p = landmarkPos(lm);
      const pox = lm.photoOffset[0], poz = lm.photoOffset[2];
      return {
        name: `صورة تذكارية • ${lm.nameAr}`, x: p.x + pox, z: p.z + poz, radius: 24, kind: 'photo' as const,
        hint: `اقترب من النقطة المضيئة واضغط E (أو K) لالتقاط بطاقة بريدية`, landmarkId: lm.id,
      };
    });
    out.push({
      id: `${c.id}-photo`, cityId: c.id, title: `ألبوم ${c.nameAr} المصوّر`, type: 'photo',
      summary: `التقط صورتين تذكاريتين لأشهر معالم ${c.nameAr} لتحصل على بطاقات بريدية وختم المدينة.`,
      reward: 380, timeLimit: 0, difficulty: 1, stages: qStages,
    });
  }
  return out;
}

export const CONTRACTS: ContractDef[] = buildContracts();

export function getContract(id: string): ContractDef | undefined {
  return CONTRACTS.find((c) => c.id === id);
}
