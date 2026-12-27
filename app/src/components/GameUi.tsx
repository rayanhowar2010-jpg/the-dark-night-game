import { useEffect, useRef, useState } from 'react';
import {
  Award, Camera, Car, Check, Clock, Compass, Download, Fuel, Gauge, HelpCircle, Map as MapIcon,
  MapPin, Moon, Navigation, Palette, Pause, Play, RotateCcw, Settings, Shield, Sparkles, Stamp,
  Star, Sun, Trophy, Volume2, VolumeX, Wrench, X, Zap, Coins, Flag, Route, Users,
} from 'lucide-react';
import { getGame } from '@/game/boot';
import type { MaghrebGame } from '@/game/MaghrebGame';
import { CITIES, CONTRACTS, HIGHWAYS, LANDMARKS, getCity, getContract } from '@/game/worldData';
import { PAINTS, UPGRADE_INFO } from '@/game/config';
import { upgradeCost } from '@/game/progress';
import type { HudSnapshot, MissionType, OverlayId, QualityTier } from '@/game/types';

type Game = MaghrebGame;

function KhatamStar({ size = 44, color = '#e8b44c', fill = false, className = '' }: { size?: number; color?: string; fill?: boolean; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} aria-hidden="true">
      <g fill={fill ? color : 'none'} stroke={color} strokeWidth="5" strokeLinejoin="round">
        <rect x="23" y="23" width="54" height="54" fillOpacity={fill ? 0.18 : 0} />
        <rect x="23" y="23" width="54" height="54" transform="rotate(45 50 50)" fillOpacity={fill ? 0.18 : 0} />
      </g>
      <circle cx="50" cy="50" r="13" fill={color} fillOpacity={fill ? 1 : 0.35} />
    </svg>
  );
}

function formatClock(h: number): string {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h % 1) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function formatTimer(s: number): string {
  const sec = Math.max(0, Math.ceil(s));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

function formatDist(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} كم` : `${Math.round(m)} م`;
}

const TYPE_META: Record<MissionType, { label: string; color: string; bg: string }> = {
  taxi: { label: 'أجرة طاكسي', color: '#ffd166', bg: 'rgba(232,180,76,.18)' },
  delivery: { label: 'توصيل بضائع', color: '#80ed99', bg: 'rgba(80,220,130,.16)' },
  race: { label: 'سباق شوارع', color: '#ff8b73', bg: 'rgba(230,90,70,.18)' },
  photo: { label: 'جولة تصوير', color: '#7dd3fc', bg: 'rgba(56,189,248,.16)' },
};

function QualityButtons({ game, q }: { game: Game; q: QualityTier }) {
  const items: [QualityTier, string][] = [['low', 'اقتصادية'], ['medium', 'متوسطة'], ['high', 'عالية']];
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {items.map(([val, label]) => (
        <button key={val} className={`btn btn-sm ${q === val ? 'btn-primary' : ''}`} onClick={() => game.setQuality(val)}>{label}</button>
      ))}
    </div>
  );
}

function MinimapCanvas({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => {
      const c = ref.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) game.drawMinimap(ctx, c.width, c.height);
      }
    };
    game.setMinimapDrawer(draw);
    return () => game.setMinimapDrawer(null);
  }, [game]);
  return (
    <div className="minimap-wrap">
      <div className="minimap-box"><canvas ref={ref} width={448} height={448} /></div>
      <div className="minimap-caption"><span>M الخريطة الكاملة</span><span>نطاق 880 م</span></div>
    </div>
  );
}

function FullMapSvg({ game, snap, selectedCityId, onSelectCity }: { game: Game; snap: HudSnapshot; selectedCityId: string; onSelectCity: (id: string) => void }) {
  const W = 880, H = 696;
  const minX = -2050, maxX = 2700, minZ = -1620, maxZ = 2140;
  const sx = (x: number) => ((x - minX) / (maxX - minX)) * W;
  const sy = (z: number) => ((z - minZ) / (maxZ - minZ)) * H;
  const stamps = snap.stamps;

  return (
    <div className="map-canvas-holder">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
        <defs>
          <linearGradient id="mapSea" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0e4d70" /><stop offset="100%" stopColor="#19799a" />
          </linearGradient>
          <linearGradient id="mapLand" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#dfcfa9" /><stop offset="60%" stopColor="#e7cfa3" /><stop offset="100%" stopColor="#ecc68b" />
          </linearGradient>
          <pattern id="seaLines" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M0 14 Q7 9 14 14 T28 14" fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="1.4" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#mapSea)" />
        <rect width={W} height={H} fill="url(#seaLines)" />
        {/* Landmass: Atlantic on left (west), Mediterranean at top (north) */}
        <path d={`M ${sx(-1235)} 0 L ${W} 0 L ${W} ${sy(-1515)} L ${W} ${H} L 0 ${H} L 0 ${sy(-1515)} Z`} fill="none" />
        <path d={`M ${sx(-1235)} ${sy(-1525)} Q ${sx(-300)} ${sy(-1470)} ${W} ${sy(-1495)} L ${W} ${H} L ${sx(-1235)} ${H} Z`} fill="url(#mapLand)" stroke="#f5e3ba" strokeWidth="3" />

        {/* Sahara tint */}
        <ellipse cx={sx(1450)} cy={sy(1500)} rx={135} ry={95} fill="#e5b76b" opacity="0.45" />
        <text x={sx(1460)} y={sy(1590)} textAnchor="middle" fill="#8d5a26" fontSize="14" fontWeight="800">الكثبان الذهبية • الصحراء</text>

        {/* Atlas mountains stylized chain */}
        {Array.from({ length: 13 }).map((_, i) => {
          const mx = -350 + i * 130, mz = 1760 + Math.sin(i * 1.3) * 65;
          return (
            <path key={i} d={`M ${sx(mx - 70)} ${sy(mz + 60)} L ${sx(mx)} ${sy(mz - 50)} L ${sx(mx + 70)} ${sy(mz + 60)} Z`} fill={i % 2 ? '#9b8270' : '#8c7362'} opacity="0.65" />
          );
        })}
        <text x={sx(550)} y={sy(1930)} textAnchor="middle" fill="#5f4b3c" fontSize="14" fontWeight="800">جبال الأطلس الكبير</text>

        {/* Bou Regreg river */}
        <path d={`M ${sx(-1235)} ${sy(-635)} Q ${sx(-800)} ${sy(-545)} ${sx(60)} ${sy(-410)}`} fill="none" stroke="#3296b5" strokeWidth="4" opacity="0.85" />

        {/* Highways */}
        {HIGHWAYS.map((hw) => {
          const curvePts = hw.points.map(([x, z]) => `${sx(x)},${sy(z)}`).join(' ');
          return (
            <g key={hw.id}>
              <polyline points={curvePts} fill="none" stroke="#fff5dc" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
              <polyline points={curvePts} fill="none" stroke={hw.kind === 'motorway' ? '#3d4654' : '#6d5a48'} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          );
        })}

        {/* Active GPS route */}
        {game.getGuideRoute().length > 0 && (
          <polyline
            points={game.getGuideRoute().map((p) => `${sx(p.x)},${sy(p.z)}`).join(' ')}
            fill="none" stroke="#ffb703" strokeWidth="3.5" strokeDasharray="7 5" strokeLinecap="round"
          />
        )}

        {/* Services */}
        {game.world.services.map((s, i) => (
          <circle key={i} cx={sx(s.x)} cy={sy(s.z)} r="3.4" fill={s.kind === 'fuel' ? '#ef4444' : '#22c55e'} stroke="#fff" strokeWidth="1" />
        ))}

        {/* City markers */}
        {CITIES.map((c) => {
          const active = c.id === selectedCityId;
          const earned = stamps.includes(c.id);
          return (
            <g key={c.id} onClick={() => onSelectCity(c.id)} style={{ cursor: 'pointer' }}>
              {active && <circle cx={sx(c.x)} cy={sy(c.z)} r="25" fill="none" stroke="#ffd166" strokeWidth="2.5" opacity="0.85" />}
              <circle cx={sx(c.x)} cy={sy(c.z)} r={active ? 14 : 11} fill={c.accent} stroke={earned ? '#ffd166' : '#1a2d32'} strokeWidth={earned ? 4 : 2.5} />
              {earned && <text x={sx(c.x)} y={sy(c.z) + 4.5} textAnchor="middle" fontSize="13" fill="#1d2628" fontWeight="900">✓</text>}
              <text x={sx(c.x)} y={sy(c.z) - 20} textAnchor="middle" fill="#1d2628" stroke="#fff7e4" strokeWidth="3.5" paintOrder="stroke" fontSize="16" fontWeight="900">{c.nameAr}</text>
              <text x={sx(c.x)} y={sy(c.z) + 30} textAnchor="middle" fill="#42515a" fontSize="10" fontWeight="700">{c.nameFr}</text>
            </g>
          );
        })}

        {/* Desert camp */}
        <g>
          <rect x={sx(1450) - 6} y={sy(1430) - 6} width="12" height="12" transform={`rotate(45 ${sx(1450)} ${sy(1430)})`} fill="#b5532f" stroke="#fff" strokeWidth="1.5" />
          <text x={sx(1450)} y={sy(1430) + 24} textAnchor="middle" fontSize="11" fill="#6b3519" fontWeight="800">مخيم الصحراء</text>
        </g>

        {/* Player position */}
        <g transform={`translate(${sx(snap.x)}, ${sy(snap.z)}) rotate(${(snap.heading * 180) / Math.PI})`}>
          <circle r="15" fill="#38bdf8" opacity="0.22" />
          <path d="M 0 -13 L 9 10 L 0 5 L -9 10 Z" fill="#0ea5e9" stroke="#ffffff" strokeWidth="2.2" />
        </g>

        <text x={sx(-1720)} y={sy(-150)} fill="rgba(255,255,255,0.82)" fontSize="16" fontWeight="700" transform={`rotate(-90 ${sx(-1720)} ${sy(-150)})`}>المحيط الأطلسي</text>
        <text x={sx(-100)} y={sy(-1565)} fill="rgba(255,255,255,0.85)" fontSize="14" fontWeight="700">البحر الأبيض المتوسط</text>
      </svg>
    </div>
  );
}

export default function GameUi({ game, snap }: { game: Game; snap: HudSnapshot }) {
  const [titleCityId, setTitleCityId] = useState('marrakech');
  const [titleModal, setTitleModal] = useState<'help' | 'settings' | null>(null);
  const [mapCityId, setMapCityId] = useState(snap.cityId);
  const [missionFilter, setMissionFilter] = useState<'current' | 'all' | 'done'>('current');
  const [missionCity, setMissionCity] = useState<string>('all');
  const [confirmReset, setConfirmReset] = useState(false);
  const [showTip, setShowTip] = useState(true);
  const [isTouch, setIsTouch] = useState(() => typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && window.innerWidth < 1100);

  useEffect(() => { setMapCityId(snap.cityId); }, [snap.cityId, snap.overlay]);
  useEffect(() => { setConfirmReset(false); }, [snap.mode, snap.overlay]);

  const openMapForCity = (id: string) => { setMapCityId(id); game.openOverlay('map'); };
  const selectedMapCity = getCity(mapCityId);

  const doTouchKey = (code: string, down: boolean) => {
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
  };

  const modalShell = (title: string, subtitle: string, icon: React.ReactNode, body: React.ReactNode, foot?: React.ReactNode, wide = false) => (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) game.closeOverlay(); }}>
      <div className={`modal-card glass-card pattern-bg ${wide ? 'wide' : ''}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h2>{icon}{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="btn close-btn" aria-label="إغلاق" onClick={() => game.closeOverlay()}><X size={18} /></button>
        </div>
        <div className="modal-body">{body}</div>
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>
  );

  const renderHelpContent = () => (
    <>
      <div className="passport-hero" style={{ marginBottom: 16 }}>
        <div>
          <h3>هدف الرحلة: اجمع أختام المدن الستة</h3>
          <p>احصل على ختم كل مدينة بإنجاز عقد واحد فيها، أو بالتقاط صور لمعالمها الثلاثة. اجمع الأختام الستة لتصبح «سفير المغرب»!</p>
        </div>
        <KhatamStar size={52} fill />
      </div>
      <div className="controls-grid">
        {[
          ['W A S D / الأسهم', 'الحركة أو قيادة السيارة'],
          ['E', 'ركوب / نزول / تفاعل وتصوير'],
          ['Space', 'فرامل اليد (في السيارة) / قفز (مشياً)'],
          ['Shift', 'نيترو السرعة / جري سريع'],
          ['الماوس (اسحب)', 'تدوير الكاميرا والنظر حولك'],
          ['M', 'خريطة المغرب والسفر بالقطار'],
          ['J', 'لوحة العقود والمهام'],
          ['P', 'جواز الأختام وبطاقات المعالم'],
          ['G', 'الورشة: ترقيات وطلاء وإصلاح'],
          ['K', 'التقاط بطاقة بريدية للمعلم القريب'],
          ['H / L', 'بوق السيارة / المصابيح الأمامية'],
          ['V / R', 'تغيير زاوية الكاميرا / إنقاذ المركبة'],
          ['Esc', 'إيقاف مؤقت / إغلاق القوائم'],
        ].map(([k, d]) => (
          <div className="control-row" key={k}><span>{d}</span><span className="kbd">{k}</span></div>
        ))}
      </div>
      <p style={{ fontSize: 12, color: '#bcd5d0', lineHeight: 1.8, margin: 0 }}>
        نصائح: المسافات بين المدن حقيقية بالنسبة لهذا العالم المصغّر — استخدم الطريق السريع والنيترو، أو سافر بالقطار مجاناً مع سيارتك من خريطة M. التصادمات القوية تقلل حالة السيارة وسلامة الحمولة، فتوقف عند محطات الوقود الحمراء أو الورش الخضراء المحددة على الخريطة.
      </p>
    </>
  );

  const renderSettingsContent = () => (
    <div className="settings-grid">
      <div className="setting-row">
        <label>جودة الرسومات</label>
        <QualityButtons game={game} q={snap.quality} />
      </div>
      <div className="setting-row">
        <label>الصوت والموسيقى الأمازيغية/الأندلسية</label>
        <button className={`btn btn-sm ${snap.muted ? '' : 'btn-primary'}`} onClick={() => game.toggleMute()}>
          {snap.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}{snap.muted ? 'مكتوم' : 'مفعّل'}
        </button>
      </div>
      <div className="setting-row">
        <label>حساسية الكاميرا ({snap.sensitivity.toFixed(1)}×)</label>
        <input type="range" min={0.4} max={2.2} step={0.1} value={snap.sensitivity} onChange={(e) => game.setSensitivity(Number(e.target.value))} />
      </div>
      <div className="setting-row">
        <label>الساعة والإضاءة: {formatClock(snap.timeOfDay)}</label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="range" min={0} max={23.9} step={0.1} value={snap.timeOfDay} onChange={(e) => game.setTimeOfDay(Number(e.target.value))} />
          <button className={`btn btn-sm ${snap.timeFlow ? 'btn-primary' : ''}`} onClick={() => game.setTimeFlow(!snap.timeFlow)}>تغيّر تلقائي</button>
        </div>
      </div>
      <div className="setting-row">
        <label>أزرار تحكم باللمس على الشاشة</label>
        <button className={`btn btn-sm ${isTouch ? 'btn-primary' : ''}`} onClick={() => setIsTouch(!isTouch)}>{isTouch ? 'ظاهرة' : 'مخفية'}</button>
      </div>
    </div>
  );

  // ---------- TITLE ----------
  if (snap.mode === 'title') {
    const selectedCity = getCity(titleCityId);
    return (
      <div style={{ position: 'absolute', inset: 0 }}>
        <div className="title-vignette" />
        <div className="title-topbar">
          <div className="brand-pill">
            <KhatamStar size={24} fill />
            <span>لعبة عالم مفتوح 3D <span className="hide-sm">• المغرب من الشمال إلى الصحراء</span></span>
          </div>
          <div className="title-actions-top">
            <button className="btn btn-sm btn-ghost" onClick={() => game.toggleMute()}>
              {snap.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}{snap.muted ? 'الصوت مكتوم' : 'الصوت مفعّل'}
            </button>
            <button className="btn btn-sm btn-ghost" onClick={() => setTitleModal('settings')}><Settings size={15} /> الإعدادات</button>
          </div>
        </div>

        <div className="hero-panel glass-card pattern-bg">
          <div className="hero-kicker"><Compass size={15} /> رحلة حرة عبر ست مدن مغربية</div>
          <h1 className="hero-title">دروب المغرب</h1>
          <p className="hero-sub">
            اكتشف طنجة وشفشاون والرباط والدار البيضاء وفاس ومراكش في عالم ثلاثي الأبعاد مترابط. قد طاكسي الجائزة الكبرى، اعبر الأسوار العتيقة، أنجز العقود، وصوّر المعالم الشهيرة لجمع أختام جوازك.
          </p>
          <div className="hero-features">
            <span className="feature-chip">6 مدن كاملة</span>
            <span className="feature-chip">18 معلماً أيقونياً</span>
            <span className="feature-chip">24 عقداً ومهمة</span>
            <span className="feature-chip">قيادة ومشي</span>
            <span className="feature-chip">نهار وليل</span>
          </div>
          <div className="hero-ctas">
            {snap.hasSave ? (
              <>
                <button className="btn btn-primary" onClick={() => game.startJourney(true)}><Play size={18} /> متابعة الرحلة المحفوظة <span className="kbd">Space</span></button>
                <div className="cta-row">
                  <button className="btn" onClick={() => game.startJourney(false, titleCityId)}><Sparkles size={16} /> رحلة جديدة في {selectedCity.nameAr}</button>
                  <button className="btn" onClick={() => setTitleModal('help')}><HelpCircle size={16} /> طريقة اللعب</button>
                </div>
              </>
            ) : (
              <>
                <button className="btn btn-primary" onClick={() => game.startJourney(false, titleCityId)}><Play size={20} /> ابدأ الرحلة من {selectedCity.nameAr}</button>
                <button className="btn" onClick={() => setTitleModal('help')}><HelpCircle size={16} /> طريقة اللعب والتحكم</button>
              </>
            )}
          </div>
          <div className="space-note">اضغط <span className="kbd">Space</span> للانطلاق السريع • تقدمك يُحفظ تلقائياً في هذا المتصفح</div>
        </div>

        <div className="city-dock glass-card pattern-bg">
          <div className="city-dock-label"><strong>اختر مدينة البداية</strong>المعاينة الحية تتبع اختيارك</div>
          <div className="city-chips">
            {CITIES.map((c) => (
              <button
                key={c.id}
                className={`city-chip ${titleCityId === c.id ? 'active' : ''}`}
                style={{ ['--city-accent' as string]: c.accent }}
                onClick={() => { setTitleCityId(c.id); game.previewTitleCity(c.id); }}
              >
                <div className="cc-name"><i className="cc-dot" />{c.nameAr}</div>
                <div className="cc-sub">{c.regionAr}</div>
              </button>
            ))}
          </div>
        </div>

        {titleModal === 'help' && (
          <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setTitleModal(null); }}>
            <div className="modal-card medium glass-card pattern-bg">
              <div className="modal-head">
                <div><h2><HelpCircle size={22} /> دليل الرحلة</h2><p>كل ما تحتاجه للانطلاق في عالم المغرب</p></div>
                <button className="btn close-btn" onClick={() => setTitleModal(null)}><X size={18} /></button>
              </div>
              <div className="modal-body">{renderHelpContent()}</div>
              <div className="modal-foot"><button className="btn btn-primary" onClick={() => { setTitleModal(null); game.startJourney(false, titleCityId); }}><Play size={16} /> ابدأ الرحلة الآن</button></div>
            </div>
          </div>
        )}
        {titleModal === 'settings' && (
          <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setTitleModal(null); }}>
            <div className="modal-card medium glass-card pattern-bg">
              <div className="modal-head">
                <div><h2><Settings size={22} /> الإعدادات</h2><p>الجودة والصوت والكاميرا</p></div>
                <button className="btn close-btn" onClick={() => setTitleModal(null)}><X size={18} /></button>
              </div>
              <div className="modal-body">{renderSettingsContent()}</div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- HUD ----------
  const curCity = getCity(snap.cityId);
  const activeContract = snap.activeMission ? getContract(snap.activeMission.contractId) : undefined;
  const isOverlayOpen = snap.overlay !== 'none';

  const filteredContracts = CONTRACTS.filter((c) => {
    if (missionFilter === 'done') return snap.completedContracts.includes(c.id);
    if (missionCity !== 'all') return c.cityId === missionCity;
    if (missionFilter === 'current') return c.cityId === snap.cityId;
    return true;
  });

  const cityPassportItems = CITIES.map((c) => {
    const lms = LANDMARKS.filter((l) => l.cityId === c.id);
    return { city: c, lms, earned: snap.stamps.includes(c.id) };
  });

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {/* Always-visible HUD (hidden behind full modal screens except compact context) */}
      {!isOverlayOpen && snap.mode === 'playing' && (
        <>
          <div className="hud-top-right">
            <div className="location-pill glass-card">
              <div className="loc-icon"><MapPin size={18} /></div>
              <div>
                <h3>{curCity.nameAr} <span style={{ fontSize: 11, color: curCity.accent, fontWeight: 700 }}>{curCity.nameFr}</span></h3>
                <p>{snap.districtAr}</p>
              </div>
            </div>
          </div>

          <div className="hud-top-left">
            <div className="hud-pills-row">
              <div className="stat-pill money"><Coins size={15} /> {Math.floor(snap.money).toLocaleString('en-US')} <span style={{ fontSize: 10, fontWeight: 600 }}>درهم</span></div>
              <button className="stat-pill" onClick={() => game.openOverlay('passport')} title="جواز الأختام"><Stamp size={14} /> {snap.stamps.length}/6</button>
              <button className="stat-pill" onClick={() => game.cycleTimePreset()} title="تغيير وقت اليوم"><Clock size={14} /> {formatClock(snap.timeOfDay)}</button>
            </div>
            <div className="hud-dock">
              <button className="btn btn-sm" onClick={() => openMapForCity(snap.cityId)}><MapIcon size={15} /><span className="lbl">الخريطة</span><span className="kbd">M</span></button>
              <button className="btn btn-sm" onClick={() => game.openOverlay('missions')}><Flag size={15} /><span className="lbl">المهام</span><span className="kbd">J</span></button>
              <button className="btn btn-sm" onClick={() => game.openOverlay('passport')}><Stamp size={15} /><span className="lbl">الجواز</span><span className="kbd">P</span></button>
              <button className="btn btn-sm" onClick={() => game.openOverlay('garage')}><Wrench size={15} /><span className="lbl">الورشة</span><span className="kbd">G</span></button>
              <button className="btn btn-sm btn-ghost" onClick={() => game.openOverlay('help')} title="طريقة اللعب"><HelpCircle size={15} /></button>
              <button className="btn btn-sm btn-ghost" onClick={() => game.toggleMute()} title="الصوت">{snap.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}</button>
              <button className="btn btn-sm btn-ghost" onClick={() => game.pause()} title="إيقاف مؤقت"><Pause size={15} /></button>
            </div>
          </div>

          {snap.activeMission && snap.activeStage && activeContract ? (
            <div className="mission-card glass-card">
              <div className="mission-card-head">
                <span className="mission-badge" style={{ background: TYPE_META[activeContract.type].bg, color: TYPE_META[activeContract.type].color }}>{TYPE_META[activeContract.type].label}</span>
                <span style={{ fontSize: 11, color: '#d5e5e2' }}>{snap.stageProgress}</span>
              </div>
              <h4>{activeContract.title}</h4>
              <p className="m-hint">{snap.activeStage.hint}</p>
              <div className="m-meta">
                <span className={`m-timer ${snap.activeMission.timeLeft > 0 && snap.activeMission.timeLeft < 25 ? 'urgent' : ''}`}>
                  {activeContract.timeLimit > 0 ? formatTimer(snap.activeMission.timeLeft) : 'بدون مؤقت'}
                </span>
                <span>{formatDist(Math.hypot(snap.activeStage.x - snap.x, snap.activeStage.z - snap.z))}</span>
              </div>
              {(activeContract.type === 'delivery' || activeContract.type === 'taxi') && (
                <div style={{ fontSize: 10, color: '#c7ddd8', marginTop: 4 }}>
                  سلامة الحمولة / الراحة: {Math.round(snap.cargo)}%
                  <div className="m-bar"><div style={{ width: `${snap.cargo}%`, background: snap.cargo > 50 ? '#4ade80' : '#ef4444' }} /></div>
                </div>
              )}
              <div className="m-footer">
                <span style={{ color: '#ffd166' }}>المكافأة: {activeContract.reward} درهم</span>
                <button className="btn btn-sm btn-danger" onClick={() => game.cancelMission()}>إلغاء</button>
              </div>
            </div>
          ) : showTip ? (
            <div className="suggest-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h5>خطوتك الأولى في {curCity.nameAr}</h5>
                <button className="btn close-btn" style={{ width: 22, height: 22, fontSize: 13, borderRadius: 6 }} onClick={() => setShowTip(false)}>×</button>
              </div>
              <p>اصعد إلى السيارة المجاورة بـ E، أو اقبل عقداً محلياً لتحصل على أول ختم في جوازك.</p>
              <button
                className="btn btn-sm btn-primary"
                style={{ width: '100%' }}
                onClick={() => {
                  const t = CONTRACTS.find((c) => c.cityId === snap.cityId && c.type === 'taxi');
                  if (t) game.startContract(t.id);
                }}
              >
                <Flag size={13} /> ابدأ عقد الطاكسي المحلي
              </button>
            </div>
          ) : null}

          <MinimapCanvas game={game} />

          {snap.inCar && (
            <div className="speed-panel glass-card">
              <div className="speed-top">
                <div><span className="speed-val">{snap.speedKmh}</span> <span className="speed-unit">كم/س</span></div>
                <div className="car-label"><Car size={13} style={{ verticalAlign: 'middle' }} /> قيادة</div>
              </div>
              <div className="meter-row">
                <Fuel size={13} color="#ffd166" />
                <div className="meter-track"><div className="meter-fill" style={{ width: `${(snap.fuel / snap.maxFuel) * 100}%`, background: snap.fuel < 20 ? '#ef4444' : '#e8b44c' }} /></div>
                <span className="val">{Math.round(snap.fuel)}%</span>
              </div>
              <div className="meter-row">
                <Shield size={13} color="#5eead4" />
                <div className="meter-track"><div className="meter-fill" style={{ width: `${snap.condition}%`, background: snap.condition > 40 ? '#2dd4bf' : '#ef4444' }} /></div>
                <span className="val">{Math.round(snap.condition)}%</span>
              </div>
              <div className="speed-keys">
                <span><span className="kbd">Shift</span> نيترو</span>
                <span><span className="kbd">V</span> كاميرا</span>
                <span><span className="kbd">E</span> نزول</span>
              </div>
            </div>
          )}

          {!snap.inCar && (
            <div className="speed-panel glass-card" style={{ width: 214 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
                <span style={{ fontWeight: 800, color: '#ffe4ad' }}><Users size={14} style={{ verticalAlign: 'middle' }} /> مشياً على الأقدام</span>
                <span style={{ fontSize: 11, color: '#b9cfca' }}><span className="kbd">Shift</span> جري</span>
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 11, color: '#c6dad6', lineHeight: 1.7 }}>استكشف الأزقة، أو اقترب من الطاكسي واضغط <span className="kbd">E</span> للقيادة.</p>
            </div>
          )}

          {snap.compassTargetName && snap.activeStage && (
            <div className="gps-bar">
              <div className="gps-target">
                <div className="gps-arrow" style={{ transform: `rotate(${(snap.compassBearing * 180) / Math.PI}deg)` }}><Navigation size={16} fill="currentColor" /></div>
                <div className="gps-text">{snap.compassTargetName}</div>
                <div className="gps-dist">{formatDist(snap.compassTargetDist)}</div>
              </div>
            </div>
          )}

          {snap.prompt && (
            <div className="prompt-pill" role="button" onClick={() => game.pressPrompt()}>
              <span className="kbd">{snap.promptKey}</span><span>{snap.prompt}</span>
            </div>
          )}

          {isTouch && (
            <>
              <div className="touch-pad">
                <div />
                <button className="touch-btn" onPointerDown={(e) => { e.preventDefault(); doTouchKey('KeyW', true); }} onPointerUp={() => doTouchKey('KeyW', false)} onPointerLeave={() => doTouchKey('KeyW', false)}>▲</button>
                <div />
                <button className="touch-btn" onPointerDown={(e) => { e.preventDefault(); doTouchKey('KeyA', true); }} onPointerUp={() => doTouchKey('KeyA', false)} onPointerLeave={() => doTouchKey('KeyA', false)}>◀</button>
                <button className="touch-btn" onPointerDown={(e) => { e.preventDefault(); doTouchKey('KeyS', true); }} onPointerUp={() => doTouchKey('KeyS', false)} onPointerLeave={() => doTouchKey('KeyS', false)}>▼</button>
                <button className="touch-btn" onPointerDown={(e) => { e.preventDefault(); doTouchKey('KeyD', true); }} onPointerUp={() => doTouchKey('KeyD', false)} onPointerLeave={() => doTouchKey('KeyD', false)}>▶</button>
              </div>
              <div className="touch-actions">
                <button className="btn btn-sm btn-primary" onClick={() => game.pressPrompt()}>E</button>
                <button className="btn btn-sm" onPointerDown={(e) => { e.preventDefault(); doTouchKey('ShiftLeft', true); }} onPointerUp={() => doTouchKey('ShiftLeft', false)}>نيترو</button>
                <button className="btn btn-sm" onClick={() => game.takePhoto()}><Camera size={14} /></button>
              </div>
            </>
          )}
        </>
      )}

      {snap.toast && !isOverlayOpen && snap.mode === 'playing' && <div className={`toast ${snap.toastTone}`}>{snap.toast}</div>}

      {/* ---------- MAP OVERLAY ---------- */}
      {snap.overlay === 'map' && modalShell(
        'خريطة المغرب التفاعلية',
        'انقر على أي مدينة لعرض معالمها أو السفر إليها بالقطار مجاناً مع سيارتك',
        <MapIcon size={22} />,
        <div className="map-layout">
          <FullMapSvg game={game} snap={snap} selectedCityId={mapCityId} onSelectCity={(id) => setMapCityId(id)} />
          <div className="map-side">
            <div className="region">{selectedMapCity.regionAr}</div>
            <h3>{selectedMapCity.nameAr} <span style={{ fontSize: 14, color: '#c4d8d4', fontWeight: 600 }}>{selectedMapCity.nameFr}</span></h3>
            <p className="desc">{selectedMapCity.tagline}</p>
            {snap.stamps.includes(selectedMapCity.id) && <div className="lm-row done"><Stamp size={15} /> ختم هذه المدينة محصّل في جوازك!</div>}
            <div className="section-label" style={{ margin: '4px 0' }}>معالم المدينة</div>
            <div className="lm-list">
              {LANDMARKS.filter((l) => l.cityId === selectedMapCity.id).map((lm) => (
                <div key={lm.id} className={`lm-row lm-compact ${snap.discoveredLandmarks.includes(lm.id) ? 'done' : ''}`}>
                  <Camera size={14} /> {lm.nameAr} {snap.discoveredLandmarks.includes(lm.id) && <Check size={13} />}
                </div>
              ))}
            </div>
            <button className="btn btn-primary" onClick={() => game.fastTravel(selectedMapCity.id)}><Route size={16} /> السفر إلى {selectedMapCity.nameAr} بالقطار</button>
            <button className="btn" onClick={() => { setMissionCity(selectedMapCity.id); setMissionFilter('all'); game.openOverlay('missions'); }}><Flag size={15} /> مهام {selectedMapCity.nameAr}</button>
            <div style={{ fontSize: 11, color: '#b5ccc8', lineHeight: 1.8, marginTop: 6 }}>
              <div>● نقطة حمراء: محطة وقود &nbsp; ● خضراء: ورشة إصلاح</div>
              <div>♦ ماسات صغيرة: المعالم السياحية &nbsp; ◀ السهم الأزرق: موقعك</div>
            </div>
          </div>
        </div>,
        <><span style={{ marginInlineEnd: 'auto', fontSize: 12, color: '#bfd4d0' }}>السفر بالقطار مجاني وينقل سيارتك معك إلى محطة المدينة.</span><button className="btn" onClick={() => game.closeOverlay()}>إغلاق الخريطة (M)</button></>,
        true,
      )}

      {/* ---------- MISSIONS OVERLAY ---------- */}
      {snap.overlay === 'missions' && modalShell(
        'لوحة العقود والمغامرات',
        'عقود أجرة وتوصيل وسباقات وألبومات تصوير — كل عقد مكتمل يمنحك ختم مدينته',
        <Flag size={22} />,
        <>
          {snap.activeMission && (
            <div className="passport-hero" style={{ marginBottom: 14 }}>
              <div>
                <h3>مهمة جارية: {activeContract?.title}</h3>
                <p>يمكنك إكمالها أو إلغاؤها للبدء في عقد آخر.</p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-sm btn-primary" onClick={() => game.closeOverlay()}>العودة للمهمة</button>
                <button className="btn btn-sm btn-danger" onClick={() => game.cancelMission()}>إلغاء المهمة</button>
              </div>
            </div>
          )}
          <div className="filter-tabs">
            <button className={`btn btn-sm ${missionFilter === 'current' ? 'active' : ''}`} onClick={() => { setMissionFilter('current'); setMissionCity('all'); }}>عقود المدينة الحالية</button>
            <button className={`btn btn-sm ${missionFilter === 'all' ? 'active' : ''}`} onClick={() => { setMissionFilter('all'); setMissionCity('all'); }}>كل المغرب (24)</button>
            <button className={`btn btn-sm ${missionFilter === 'done' ? 'active' : ''}`} onClick={() => { setMissionFilter('done'); setMissionCity('all'); }}>المكتملة ({snap.completedContracts.length})</button>
          </div>
          <div className="filter-tabs" style={{ marginBottom: 16 }}>
            <button className={`btn btn-sm ${missionCity === 'all' ? 'active' : ''}`} onClick={() => { setMissionCity('all'); if (missionFilter === 'current') setMissionFilter('all'); }}>كل المدن</button>
            {CITIES.map((c) => (
              <button key={c.id} className={`btn btn-sm ${missionCity === c.id ? 'active' : ''}`} onClick={() => { setMissionCity(c.id); if (missionFilter === 'current' && c.id !== snap.cityId) setMissionFilter('all'); }}>{c.nameAr}</button>
            ))}
          </div>
          {filteredContracts.length === 0 ? (
            <p style={{ textAlign: 'center', color: '#c6dcd7', padding: 24 }}>لا توجد عقود ضمن هذا التصنيف بعد — أتمم بعض المهام أولاً!</p>
          ) : (
            <div className="contract-grid">
              {filteredContracts.map((ct) => {
                const meta = TYPE_META[ct.type];
                const cCity = getCity(ct.cityId);
                const done = snap.completedContracts.includes(ct.id);
                const isActive = snap.activeMission?.contractId === ct.id;
                const cityHasStamp = snap.stamps.includes(ct.cityId);
                return (
                  <div key={ct.id} className={`contract-card ${isActive ? 'active-m' : ''}`}>
                    <div className="cc-top">
                      <span className="cc-type" style={{ background: meta.bg, color: meta.color }}>{meta.label}</span>
                      <span style={{ fontSize: 11, color: cCity.accent, fontWeight: 800 }}>{cCity.nameAr} • {'★'.repeat(ct.difficulty)}</span>
                    </div>
                    <h4 className="cc-title">{ct.title}</h4>
                    <p className="cc-summary">{ct.summary}</p>
                    <div className="cc-stats">
                      <span>المكافأة: <b>{ct.reward} درهم</b></span>
                      <span>الوقت: <b>{ct.timeLimit > 0 ? `${ct.timeLimit} ث` : 'مفتوح'}</b></span>
                      <span>{ct.stages.length} مراحل</span>
                    </div>
                    <div style={{ display: 'flex', gap: 7, marginTop: 4, flexWrap: 'wrap' }}>
                      {cCity.id === snap.cityId ? (
                        <button className="btn btn-sm btn-primary" onClick={() => game.startContract(ct.id)}>{done ? 'إعادة المهمة' : 'ابدأ المهمة'}</button>
                      ) : (
                        <>
                          <button className="btn btn-sm btn-primary" onClick={() => game.startContract(ct.id, true)}>قطار + بدء في {cCity.nameAr}</button>
                          <button className="btn btn-sm" onClick={() => game.startContract(ct.id, false)}>بدء من هنا</button>
                        </>
                      )}
                      {!cityHasStamp && <span style={{ fontSize: 10, color: '#ffd984', alignSelf: 'center' }}><Stamp size={11} style={{ verticalAlign: 'middle' }} /> يمنح ختم {cCity.nameAr}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>,
      )}

      {/* ---------- PASSPORT OVERLAY ---------- */}
      {snap.overlay === 'passport' && modalShell(
        'جواز المغرب — أختام المدن',
        'وثيقة رحلتك عبر المدن المغربية الست: اجمع الأختام لتفوز بلقب سفير المغرب',
        <Stamp size={22} />,
        <>
          <div className="passport-hero">
            <div style={{ flex: 1 }}>
              <h3>الأختام المحصّلة: {snap.stamps.length} من {CITIES.length}</h3>
              <p>ختم المدينة يُمنح بإنجاز أي عقد فيها، أو بتصوير معالمها الثلاثة. كمّل الجواز لفتح شاشة الانتصار!</p>
              <div className="m-bar" style={{ marginTop: 10, height: 8 }}><div style={{ width: `${(snap.stamps.length / 6) * 100}%`, background: 'linear-gradient(90deg,#e8b44c,#4ade80)' }} /></div>
            </div>
            <KhatamStar size={62} fill={snap.stamps.length === 6} />
          </div>
          <div className="stamp-grid">
            {cityPassportItems.map(({ city, lms, earned }) => (
              <div key={city.id} className={`stamp-card compact ${earned ? 'earned' : ''}`}>
                <div className="stamp-head">
                  <div className="seal"><KhatamStar size={40} color={earned ? '#f2c14e' : '#5f7d80'} fill={earned} /></div>
                  <div>
                    <h4>{city.nameAr}</h4>
                    <span>{earned ? 'ختم رسمي محصّل ✓' : 'لم تُختتم بعد'}</span>
                  </div>
                </div>
                <div className="lm-chips-wrap">
                  {lms.map((lm) => {
                    const got = snap.discoveredLandmarks.includes(lm.id);
                    return <span key={lm.id} className={`lm-chip ${got ? 'done' : ''}`}>{got ? '✓ ' : '○ '}{lm.nameAr}</span>;
                  })}
                </div>
                <button className="btn btn-sm" style={{ width: '100%', marginTop: 4, padding: '5px 9px' }} onClick={() => { game.fastTravel(city.id); }}><Route size={13} /> السفر إلى {city.nameAr}</button>
              </div>
            ))}
          </div>
        </>,
        <>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12, color: '#d6e7e3', marginInlineEnd: 'auto' }}>
            <span><Camera size={13} style={{ verticalAlign: 'middle' }} /> المعالم المصوّرة: <b>{snap.discoveredLandmarks.length}/18</b></span>
            <span><Flag size={13} style={{ verticalAlign: 'middle' }} /> العقود المكتملة: <b>{snap.completedContracts.length}</b></span>
            <span><Car size={13} style={{ verticalAlign: 'middle' }} /> المسافة: <b>{snap.distanceKm.toFixed(1)} كم</b></span>
          </div>
        </>,
        true,
      )}

      {/* ---------- GARAGE OVERLAY ---------- */}
      {snap.overlay === 'garage' && modalShell(
        'الورشة المتنقلة والتعديل',
        `رصيدك الحالي: ${Math.floor(snap.money).toLocaleString('en-US')} درهم — ترقيات دائمة تُحفظ تلقائياً`,
        <Wrench size={22} />,
        <>
          <div className="garage-services">
            <div className="service-card">
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 5 }}><Fuel size={15} color="#ffd166" style={{ verticalAlign: 'middle' }} /> خزان الوقود ({Math.round(snap.fuel)}/{Math.round(snap.maxFuel)})</div>
                <div className="m-bar"><div style={{ width: `${(snap.fuel / snap.maxFuel) * 100}%`, background: '#e8b44c' }} /></div>
              </div>
              <button className="btn btn-sm btn-primary" onClick={() => game.serviceNow('fuel')}>تعبئة كاملة</button>
            </div>
            <div className="service-card">
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 5 }}><Shield size={15} color="#5eead4" style={{ verticalAlign: 'middle' }} /> حالة السيارة ({Math.round(snap.condition)}%)</div>
                <div className="m-bar"><div style={{ width: `${snap.condition}%`, background: '#2dd4bf' }} /></div>
              </div>
              <button className="btn btn-sm btn-primary" onClick={() => game.serviceNow('repair')}>إصلاح كامل</button>
            </div>
          </div>

          <div className="section-label" style={{ marginTop: 0 }}>ترقيات الأداء (4 مستويات لكل نظام)</div>
          <div className="upgrade-grid">
            {(Object.keys(UPGRADE_INFO) as (keyof typeof UPGRADE_INFO)[]).map((k) => {
              const lvl = snap.upgrades[k];
              const maxed = lvl >= 4;
              const cost = upgradeCost(k, lvl);
              return (
                <div className="upgrade-card" key={k}>
                  <h4><span>{UPGRADE_INFO[k].nameAr}</span><span style={{ fontSize: 12, color: '#7dd3fc' }}>مستوى {lvl}/4</span></h4>
                  <p>{UPGRADE_INFO[k].desc}</p>
                  <div className="level-pips">{[0, 1, 2, 3].map((i) => <i key={i} className={i < lvl ? 'on' : ''} />)}</div>
                  <button className="btn btn-sm btn-primary" style={{ width: '100%' }} disabled={maxed || snap.money < cost} onClick={() => game.buyUpgrade(k)}>
                    {maxed ? 'الحد الأقصى ✓' : `ترقية مقابل ${cost} درهم`}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="section-label"><Palette size={15} style={{ verticalAlign: 'middle' }} /> ألوان الطاكسي المغربي (تُطبّق فوراً على سيارتك)</div>
          <div className="paint-row">
            {PAINTS.map((p) => (
              <button
                key={p.color}
                className={`paint-swatch ${snap.paint === p.color ? 'active' : ''}`}
                style={{ background: `#${p.color.toString(16).padStart(6, '0')}` }}
                title={p.name}
                onClick={() => game.setPaint(p.color)}
              />
            ))}
          </div>
          <p style={{ fontSize: 11, color: '#b6ccc8', marginTop: 12, marginBottom: 0 }}>
            اللون المختار: {PAINTS.find((p) => p.color === snap.paint)?.name} • لخدمة مجانية أثناء القيادة توقف داخل محطات الوقود الحمراء أو الورش الخضراء على جانب الطريق الدائري لكل مدينة.
          </p>
        </>,
      )}

      {/* ---------- PHOTO POSTCARD OVERLAY ---------- */}
      {snap.overlay === 'photo' && snap.photoCard && (
        <div className="modal-backdrop">
          <div style={{ width: 'min(940px, 97vw)', maxHeight: '95vh', overflowY: 'auto' }}>
            <div className="postcard-wrap">
              <div className="postcard">
                <div className="postcard-photo">
                  <img src={snap.photoCard.image} alt={snap.photoCard.title} />
                </div>
                <div className="postcard-info">
                  <div className="pc-label">بطاقة بريدية من قلب المغرب • DÉCOUVREZ LE MAROC</div>
                  <h3>{snap.photoCard.title}</h3>
                  <div className="pc-fr">{snap.photoCard.subtitle}</div>
                  <div className="pc-divider" />
                  <p className="pc-fact">{snap.photoCard.fact}</p>
                  {snap.photoCard.isNew && <div className="pc-reward">اكتشاف جديد مسجّل في جوازك • +{snap.photoCard.reward} درهم</div>}
                  {snap.missionResult?.success && <div className="pc-reward">أُنجزت مهمة التصوير بنجاح • +{snap.missionResult.reward} درهم!</div>}
                  <div className="pc-stamp"><span>MAROC</span><strong style={{ fontSize: 14 }}>البريد</strong><span>2026</span></div>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={game.closePhoto.bind(game)}><Camera size={16} /> متابعة الرحلة</button>
              <a className="btn" href={snap.photoCard.image} download={`douroub-${snap.photoCard.landmarkId}.jpg`}><Download size={16} /> حفظ الصورة على جهازك</a>
            </div>
          </div>
        </div>
      )}

      {/* ---------- MISSION RESULT OVERLAY ---------- */}
      {snap.overlay === 'missionResult' && snap.missionResult && (
        <div className="modal-backdrop">
          <div className="modal-card small glass-card center-card pattern-bg">
            <div className="big-icon" style={snap.missionResult.success ? {} : { background: 'rgba(217,74,58,.18)', color: '#ff8f7d' }}>
              {snap.missionResult.success ? <Trophy size={40} /> : <Clock size={38} />}
            </div>
            <h2>{snap.missionResult.title}</h2>
            <p>{snap.missionResult.message}</p>
            {snap.missionResult.success && <div className="reward-banner">+{snap.missionResult.reward.toLocaleString('en-US')} <span style={{ fontSize: 16 }}>درهم</span></div>}
            <div className="center-actions">
              {snap.missionResult.success ? (
                <>
                  <button className="btn btn-primary" onClick={() => { game.closeMissionResult(); game.openOverlay('missions'); }}><Flag size={16} /> اختر المهمة التالية</button>
                  <button className="btn" onClick={() => game.closeMissionResult()}><Compass size={16} /> متابعة الاستكشاف الحر</button>
                </>
              ) : (
                <>
                  <button className="btn btn-primary" onClick={() => game.retryMission()}><RotateCcw size={16} /> إعادة المحاولة فوراً</button>
                  <button className="btn" onClick={() => { game.closeMissionResult(); game.openOverlay('missions'); }}>اختيار مهمة أخرى</button>
                  <button className="btn btn-ghost" onClick={() => game.closeMissionResult()}>إغلاق</button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---------- HELP & SETTINGS OVERLAYS ---------- */}
      {snap.overlay === 'help' && modalShell('دليل الرحلة والتحكم', 'جميع الاختصارات والأنظمة في متناولك', <HelpCircle size={22} />, renderHelpContent(),
        <button className="btn btn-primary" onClick={() => game.closeOverlay()}>فهمت، لننطلق!</button>)}

      {snap.overlay === 'settings' && modalShell('الإعدادات والساعة', 'خصص جودة الرسومات والوقت والصوت حسب جهازك', <Settings size={22} />, renderSettingsContent(),
        <button className="btn btn-primary" onClick={() => game.closeOverlay()}>حفظ وإغلاق</button>)}

      {/* ---------- PAUSE ---------- */}
      {snap.mode === 'paused' && snap.overlay === 'none' && (
        <div className="modal-backdrop">
          <div className="modal-card small glass-card center-card pattern-bg">
            <div className="big-icon"><KhatamStar size={52} fill /></div>
            <h2>استراحة قهوة بالنعناع</h2>
            <p>العالم متوقف مؤقتاً والمهلة محفوظة. رحلتك في <strong>{curCity.nameAr}</strong> تُحفظ تلقائياً.</p>
            <div className="center-actions">
              <button className="btn btn-primary" onClick={() => game.resume()}><Play size={17} /> متابعة الرحلة <span className="kbd">Esc</span></button>
              <div className="cta-row">
                <button className="btn" onClick={() => openMapForCity(snap.cityId)}><MapIcon size={16} /> الخريطة</button>
                <button className="btn" onClick={() => game.openOverlay('garage')}><Wrench size={16} /> الورشة</button>
              </div>
              <div className="cta-row">
                <button className="btn" onClick={() => game.openOverlay('settings')}><Settings size={16} /> الإعدادات</button>
                <button className="btn" onClick={() => game.openOverlay('help')}><HelpCircle size={16} /> التحكم</button>
              </div>
              <button className="btn" onClick={() => game.restartAtCurrentCity()}><RotateCcw size={15} /> العودة لمركز المدينة (مع الحفاظ على التقدم)</button>
              <button className="btn btn-ghost" onClick={() => game.returnToTitle()}>القائمة الرئيسية</button>
              <button
                className={`btn btn-ghost ${confirmReset ? 'btn-danger' : ''}`}
                onClick={() => { if (!confirmReset) setConfirmReset(true); else { setConfirmReset(false); game.newJourney(); } }}
              >
                {confirmReset ? 'اضغط مجدداً لتأكيد مسح التقدم وبدء رحلة جديدة' : 'رحلة جديدة (مسح التقدم المحفوظ)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- GAME OVER (breakdown) ---------- */}
      {snap.mode === 'gameover' && (
        <div className="modal-backdrop">
          <div className="modal-card small glass-card center-card pattern-bg">
            <div className="big-icon" style={{ background: 'rgba(217,74,58,.2)', color: '#ff8575' }}><Wrench size={38} /></div>
            <h2 style={{ color: '#ffb4a6' }}>توقفت الرحلة!</h2>
            <p>{snap.gameOverReason}</p>
            <div className="result-stats">
              <div className="result-stat"><b>{snap.stamps.length}/6</b><span>الأختام</span></div>
              <div className="result-stat"><b>{snap.completedContracts.length}</b><span>المهام</span></div>
              <div className="result-stat"><b>{snap.distanceKm.toFixed(1)}</b><span>كم مقطوع</span></div>
              <div className="result-stat"><b>{Math.floor(snap.money)}</b><span>درهم</span></div>
            </div>
            <div className="center-actions">
              <button className="btn btn-primary" onClick={() => game.repairAndContinue()}><Wrench size={17} /> إصلاح السيارة ومواصلة (مجاناً) <span className="kbd">Space</span></button>
              <button className="btn" onClick={() => game.restartAtCurrentCity()}><RotateCcw size={16} /> إعادة التمركز في مركز المدينة</button>
              <button className="btn btn-ghost" onClick={() => game.returnToTitle()}>العودة للقائمة الرئيسية</button>
            </div>
          </div>
        </div>
      )}

      {/* ---------- VICTORY ---------- */}
      {snap.mode === 'victory' && (
        <div className="modal-backdrop" style={{ background: 'radial-gradient(circle at center, rgba(16,64,62,0.55), rgba(4,15,20,0.8))' }}>
          <div className="modal-card medium glass-card center-card pattern-bg" style={{ borderColor: '#ffd166' }}>
            <KhatamStar size={96} fill color="#f5c451" />
            <div style={{ color: '#ffd166', fontWeight: 900, fontSize: 13, letterSpacing: 1 }}><Award size={15} style={{ verticalAlign: 'middle' }} /> إنجاز تاريخي في رحلتك</div>
            <h2 style={{ fontSize: 34, marginTop: 6 }}>سفير المغرب!</h2>
            <p>جمعت أختام المدن الست — طنجة، شفشاون، الرباط، الدار البيضاء، فاس ومراكش. من ساحل الأطلسي إلى سفوح الأطلس، المغرب صار خريطة خطواتك.</p>
            <div className="result-stats">
              <div className="result-stat"><b>{snap.completedContracts.length}</b><span>عقداً منجزاً</span></div>
              <div className="result-stat"><b>{snap.discoveredLandmarks.length}/18</b><span>معلماً مصوّراً</span></div>
              <div className="result-stat"><b>{snap.distanceKm.toFixed(1)}</b><span>كم مقطوعة</span></div>
              <div className="result-stat"><b>{snap.totalEarned.toLocaleString('en-US')}</b><span>درهم مكتسبة</span></div>
            </div>
            <div className="center-actions">
              <button className="btn btn-primary" onClick={() => game.continueAfterVictory()}><Compass size={18} /> مواصلة الاستكشاف الحر <span className="kbd">Space</span></button>
              <div className="cta-row">
                <button className="btn" onClick={() => { game.continueAfterVictory(); game.openOverlay('passport'); }}><Stamp size={16} /> استعراض الجواز</button>
                <button className="btn btn-ghost" onClick={() => { if (!confirmReset) setConfirmReset(true); else { setConfirmReset(false); game.newJourney(); } }}>{confirmReset ? 'تأكيد البدء من الصفر؟' : 'رحلة جديدة'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
