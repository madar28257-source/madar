// ==========================================
// 🏭 js/tycoon.js — النسخة الكاملة والنهائية
// سلم عماير متعرج ببسطة دوران + باب دور أول فقط + زجاج كامل بتصادم + دواير شراء لكل الأدوار + شات + أونلاين
// ==========================================

import * as THREE from 'three';
import {
  PARTS_DATA,
  WORLD_CAPACITY,
  CHEMICAL_CODEX_NOTES,
  REBIRTH_TIERS,
  OUTFIT_SHOP_ITEMS,
} from './tycoon-data.js?v=20261223a';
import { createLeaderboard, formatMoney } from './leaderboard.js?v=20261223a';
import { createVoiceChat } from './voice-room.js?v=20261223a';

// رقم الإصدار: بيظهر في نافذة العالم عشان تتأكدوا إنكم على نفس النسخة
const TYCOON_BUILD = '20261223a';
const WORLD_CHOICE_KEY = 'madar_tycoon_world_v1';
const WORLD_LIST_SIZE = 6;
const isValidWorldId = (id) => typeof id === 'string' && /^(world_\d{1,2}|room_[A-Z0-9]{3,8})$/.test(id);

const FLOOR_HEIGHT = 3.0;
const BELT_BASE_X = 3.2;
const BELT_BASE_Z = -1.2;
const BELT_LENGTH = 5.4;
const BELT_HALF_LEN = BELT_LENGTH / 2;
// layout 3 = الدور فيه: 6 آلات + (إضاءة/رفوف/طاولة تجارب) + السور + [شارع/زرع/عربية في الدور الرابع] + [الدرع في الخامس] + السلم
// layout 2 = 6 آلات + السور + السلم، و layout 1 = النسخة الأولى (فيها بالطو وشاحنة وكأس)
const SAVE_LAYOUT_VERSION = 3;
const OLD_LAYOUT_FLOOR_LENGTHS = [11, 11, 12, 14, 11]; // layout 1
const LAYOUT2_FLOOR_LENGTHS = [8, 8, 8, 8, 7];
const LAYOUT3_FLOOR_LENGTHS = [11, 11, 11, 14, 11];
const SHOP_CIRCLE_POS = new THREE.Vector3(-8.5, 0, 2.5);

// أبعاد السلم الخارجي الجانبي (زي سلم العماير: قلبتين متوازيتين + بسطة دوران في النص)
const STAIR_FLIGHT1_X = 6.5;   // القلبتين جنب بعض بفارق واضح عشان تلف وتطلع
const STAIR_FLIGHT2_X = 8.9;
const STAIR_Z_START = 3.4;     // بداية القلبتين (الجنوب)
const STAIR_Z_LANDING = -1.6;  // مكان بسطة الدوران (الشمال)

const FIREBASE_DB_URL = 'https://madar-a2fd7-default-rtdb.firebaseio.com';
const WORLD_MAX_PLAYERS = Math.min(10, Number(WORLD_CAPACITY) || 10);
const STALE_PLAYER_MS = 20000;
const PURGE_STALE_MS = 120000; // اللاعب اللي مفيش منه نبضة دقيقتين بيتمسح من الداتابيز
const HEARTBEAT_MS = 1800;
const CLOUD_SAVE_MS = 10000;
// Peer ID = هوية "الاتصال" الحالي بس (جديد مع كل فتحة صفحة)، وهوية "الحساب" هي Firebase UID.
// كده حسابين أو تبويبين على نفس المتصفح مابيتلخبطوش في بعض.
function createPeerId() {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return `p_${Array.from(bytes, (b) => (b % 36).toString(36)).join('')}`;
}

function cash(v) { return v > 0 ? formatPriceText(v) : '0$'; }
function formatPriceText(amount) {
  const num = Number(amount) || 0;
  if (num <= 0) return 'مجاني (0$)';
  const raw = formatMoney(num);
  return raw.endsWith('$') ? `${raw.slice(0, -1)}$` : raw;
}

// أي نص جاي من لاعب تاني (اسم/شات) لازم يعدّي من هنا قبل ما يدخل innerHTML
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// مجسم ومادة واحدة لكل شكل/لون بدل ما نعمل واحد جديد لكل قطعة على الحزام (كان بيسرّب ذاكرة الـ GPU)
const dropGeometryCache = new Map();
const dropMaterialCache = new Map();
function getDropGeometry(shape, scale = 1) {
  const key = `${shape}|${scale}`;
  let geo = dropGeometryCache.get(key);
  if (!geo) {
    geo = createMaterialGeometry(shape, scale);
    dropGeometryCache.set(key, geo);
  }
  return geo;
}
function getDropMaterial(color) {
  let mat = dropMaterialCache.get(color);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color });
    dropMaterialCache.set(color, mat);
  }
  return mat;
}

// تحويل تقدّم الأدوار من أي إصدار قديم للترتيب الحالي (layout 3)
function migrateSavedFloorSteps(saved) {
  const steps = Array.isArray(saved.floorSteps) ? saved.floorSteps : [];
  const at = (i) => Math.max(0, Number(steps[i]) || 0);
  // حفظ النسخة اللي قبل رقم الإصدار كان فيه ownedOutfits؛ حفظ النسخة الأولى مكانش فيه
  const isLayout2 = saved.layout === 2 || (saved.layout == null && Array.isArray(saved.ownedOutfits));
  if (isLayout2) {
    return LAYOUT3_FLOOR_LENGTHS.map((newLen, i) => {
      const idx = at(i);
      if (idx >= LAYOUT2_FLOOR_LENGTHS[i]) return newLen; // الدور كان خالص
      return idx <= 6 ? idx : 10; // السور اتبنى: نعتبر الأثاث اتبنى كمان
    });
  }
  return LAYOUT3_FLOOR_LENGTHS.map((newLen, i) => {
    const idx = at(i);
    if (idx >= OLD_LAYOUT_FLOOR_LENGTHS[i]) return newLen;
    return i === 2 ? Math.min(idx, 10) : idx; // الدور التالت: خطوة البالطو اتشالت (الزي بقى من المتجر)
  });
}

// ============ أثاث المعمل وبناء الأدوار (شكل بس، من غير أي تأثير على الدخل) ============
const FLOOR_PALETTES = [
  [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b],
  [0xa855f7, 0x06b6d4, 0xf43f5e, 0x84cc16],
  [0x14b8a6, 0xf97316, 0x6366f1, 0xeab308],
  [0xec4899, 0x0ea5e9, 0x10b981, 0xf59e0b],
  [0x8b5cf6, 0xf43f5e, 0x22d3ee, 0xfacc15],
];

function plainMat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...extra });
}

function addBox(group, w, h, d, x, y, z, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  group.add(m);
  return m;
}

function addCyl(group, rt, rb, h, x, y, z, mat, seg = 12) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  group.add(m);
  return m;
}

// عواميد إنارة + ألواح إضاءة تحت سقف الدور
function createLabLights(accent, hasCeiling) {
  const group = new THREE.Group();
  const poleMat = plainMat(0x334155, { metalness: 0.35, roughness: 0.45 });
  const glowMat = plainMat(0xfff7d6, { emissive: 0xfde68a, emissiveIntensity: 1.1, roughness: 0.3 });
  const shadeMat = plainMat(accent, { roughness: 0.4, side: THREE.DoubleSide });
  const spots = hasCeiling ? [[-0.9, -3.6], [-2.4, 3.6]] : [[-0.9, -3.6], [-2.4, 3.6], [-4.6, 0.7]];
  const boxes = [];
  for (const [x, z] of spots) {
    addCyl(group, 0.04, 0.05, 1.9, x, 0.95, z, poleMat, 8);
    addCyl(group, 0.2, 0.24, 0.05, x, 0.025, z, poleMat, 12);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), glowMat);
    head.position.set(x, 2.05, z);
    group.add(head);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.22, 14, 1, true), shadeMat);
    shade.position.set(x, 2.2, z);
    group.add(shade);
    boxes.push({ minX: x - 0.25, maxX: x + 0.25, minZ: z - 0.25, maxZ: z + 0.25, h: 2.3 });
  }
  if (hasCeiling) {
    for (const [x, z] of [[-3.4, -2.0], [-3.4, 1.4], [0.2, 3.0]]) addBox(group, 1.5, 0.06, 0.5, x, 2.58, z, glowMat);
  }
  return { group, boxes };
}

// رفوف إزايز كيماويات على الحيطة الشمال + صناديق مكدّسة
function createLabShelves(accent, palette) {
  const group = new THREE.Group();
  const frameMat = plainMat(0x475569, { metalness: 0.3 });
  const boardMat = plainMat(0xe2e8f0);
  const trimMat = plainMat(accent, { roughness: 0.4 });
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const total = 2 * 3 * 6;
  const bodies = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.065, 0.065, 1, 10), plainMat(0xffffff, { roughness: 0.25 }), total);
  const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 8), plainMat(0x1e293b), total);
  bodies.frustumCulled = false;
  caps.frustumCulled = false;
  let n = 0;
  for (let u = 0; u < 2; u++) {
    const zc = -3.1 + u * 2.1;
    addBox(group, 0.04, 2.0, 1.9, -5.13, 1.0, zc, frameMat);
    addBox(group, 0.52, 0.05, 1.96, -4.89, 2.0, zc, trimMat);
    for (const y of [0.05, 0.62, 1.2, 1.78]) addBox(group, 0.5, 0.04, 1.9, -4.9, y, zc, boardMat);
    for (const y of [0.07, 0.64, 1.22]) {
      for (let i = 0; i < 6; i++) {
        const h = [0.28, 0.36, 0.22, 0.32, 0.26, 0.36][(i + u) % 6];
        dummy.position.set(-4.92 + (i % 2) * 0.1, y + h / 2 + 0.02, zc - 0.78 + i * 0.31);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        bodies.setMatrixAt(n, dummy.matrix);
        bodies.setColorAt(n, color.setHex(palette[(n + u) % palette.length]));
        dummy.position.y = y + h + 0.05;
        dummy.scale.set(1, 0.06, 1);
        dummy.updateMatrix();
        caps.setMatrixAt(n, dummy.matrix);
        n += 1;
      }
    }
  }
  bodies.instanceMatrix.needsUpdate = true;
  caps.instanceMatrix.needsUpdate = true;
  if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
  group.add(bodies, caps);

  addBox(group, 0.75, 0.75, 0.75, -3.3, 0.375, -3.65, plainMat(0xd97706, { roughness: 0.65 }));
  addBox(group, 0.75, 0.75, 0.75, -2.5, 0.375, -3.65, plainMat(0x2563eb, { roughness: 0.65 }));
  addBox(group, 0.7, 0.7, 0.7, -2.9, 1.1, -3.65, plainMat(0x059669, { roughness: 0.65 }));
  return {
    group,
    boxes: [
      { minX: -5.2, maxX: -4.6, minZ: -4.1, maxZ: -0.1, h: 2.0 },
      { minX: -3.75, maxX: -2.1, minZ: -4.05, maxZ: -3.3, h: 1.5 },
    ],
  };
}

// طاولة تجارب: دوارق وكاسات وموقد بنزن وميكروسكوب
function createLabBench(accent, palette) {
  const group = new THREE.Group();
  const bx = -3.5;
  const glass = (c) => plainMat(c, { transparent: true, opacity: 0.62, roughness: 0.1 });
  addBox(group, 0.85, 0.86, 2.7, bx, 0.43, 1.0, plainMat(0x475569, { roughness: 0.6 }));
  addBox(group, 0.95, 0.06, 2.8, bx, 0.89, 1.0, plainMat(0xf1f5f9, { roughness: 0.35 }));
  addBox(group, 0.02, 0.5, 2.5, bx + 0.43, 0.45, 1.0, plainMat(accent, { roughness: 0.4 }));
  const topY = 0.92;
  for (const [z, c] of [[0.1, palette[0]], [0.5, palette[1]]]) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 14), glass(c));
    cone.position.set(bx, topY + 0.11, z);
    group.add(cone);
    addCyl(group, 0.03, 0.03, 0.1, bx, topY + 0.27, z, glass(c), 8);
  }
  for (const [z, c] of [[0.95, palette[2]], [1.3, palette[3]]]) {
    addCyl(group, 0.075, 0.075, 0.2, bx - 0.12, topY + 0.1, z, plainMat(0xe0f2fe, { transparent: true, opacity: 0.35, roughness: 0.1 }), 12);
    addCyl(group, 0.065, 0.065, 0.1, bx - 0.12, topY + 0.06, z, glass(c), 12);
  }
  addCyl(group, 0.08, 0.1, 0.04, bx, topY + 0.02, 1.75, plainMat(0x1e293b), 10);
  addCyl(group, 0.025, 0.025, 0.22, bx, topY + 0.15, 1.75, plainMat(0x94a3b8, { metalness: 0.6 }), 8);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 8), plainMat(0xfb923c, { emissive: 0xf97316, emissiveIntensity: 1.2 }));
  flame.position.set(bx, topY + 0.33, 1.75);
  group.add(flame);
  addBox(group, 0.2, 0.03, 0.24, bx, topY + 0.015, 2.15, plainMat(0x0f172a));
  addCyl(group, 0.02, 0.02, 0.3, bx, topY + 0.18, 2.2, plainMat(0x0f172a), 8);
  const tube = addCyl(group, 0.032, 0.032, 0.24, bx, topY + 0.34, 2.12, plainMat(0x64748b, { metalness: 0.5 }), 10);
  tube.rotation.x = -0.45;
  let t = 0;
  return {
    group,
    boxes: [{ minX: -3.98, maxX: -3.02, minZ: -0.4, maxZ: 2.4, h: 1.05 }],
    animate(dt) {
      t += dt;
      flame.scale.set(1, 1 + Math.sin(t * 14) * 0.18, 1);
    },
  };
}

// نموذج ذرة بيلف على قاعدة
function createAtomModel(accent) {
  const group = new THREE.Group();
  const px = -4.45;
  const pz = 2.95;
  addCyl(group, 0.3, 0.36, 0.1, px, 0.05, pz, plainMat(0x334155), 18);
  addCyl(group, 0.18, 0.22, 0.75, px, 0.47, pz, plainMat(0x64748b, { metalness: 0.3 }), 14);
  addCyl(group, 0.28, 0.28, 0.05, px, 0.87, pz, plainMat(accent, { roughness: 0.35 }), 18);
  const atom = new THREE.Group();
  atom.position.set(px, 1.5, pz);
  group.add(atom);
  atom.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 14), plainMat(accent, { emissive: accent, emissiveIntensity: 0.6, roughness: 0.3 })));
  const spinners = [];
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i * Math.PI) / 3;
    pivot.rotation.x = Math.PI / 2.6;
    atom.add(pivot);
    pivot.add(new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.012, 6, 36), plainMat(0xe2e8f0, { emissive: 0x93c5fd, emissiveIntensity: 0.4 })));
    const spin = new THREE.Group();
    spin.rotation.z = i * 2.1;
    pivot.add(spin);
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), plainMat(0xfde047, { emissive: 0xfacc15, emissiveIntensity: 0.9 }));
    e.position.set(0.4, 0, 0);
    spin.add(e);
    spinners.push(spin);
  }
  return {
    group,
    boxes: [{ minX: px - 0.38, maxX: px + 0.38, minZ: pz - 0.38, maxZ: pz + 0.38, h: 1.0 }],
    animate(dt) {
      atom.rotation.y += dt * 0.7;
      spinners.forEach((s, i) => {
        s.rotation.z += dt * (2.2 + i * 0.5);
      });
    },
  };
}

// درع القمة (كأس دهبي بيلف) في الدور الأخير
function createTrophyModel() {
  const group = new THREE.Group();
  const gold = { metalness: 0.85, roughness: 0.22, emissive: 0x7a5b00, emissiveIntensity: 0.3 };
  const px = -0.2;
  const pz = -1.3;
  addBox(group, 0.95, 0.55, 0.95, px, 0.275, pz, plainMat(0x1e293b, { roughness: 0.4 }));
  const cup = new THREE.Group();
  cup.position.set(px, 0.55, pz);
  group.add(cup);
  addCyl(cup, 0.24, 0.3, 0.08, 0, 0.04, 0, plainMat(0xfacc15, gold), 18);
  addCyl(cup, 0.05, 0.08, 0.4, 0, 0.28, 0, plainMat(0xfacc15, gold), 12);
  const bowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 22, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    plainMat(0xfacc15, { ...gold, side: THREE.DoubleSide })
  );
  bowl.position.set(0, 0.84, 0);
  cup.add(bowl);
  for (const s of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 8, 16, Math.PI), plainMat(0xfacc15, gold));
    handle.position.set(s * 0.34, 0.68, 0);
    handle.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    cup.add(handle);
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), plainMat(0xfde68a, { emissive: 0xfacc15, emissiveIntensity: 0.8 }));
  star.position.set(0, 1.4, 0);
  cup.add(star);
  return {
    group,
    boxes: [{ minX: px - 0.55, maxX: px + 0.55, minZ: pz - 0.55, maxZ: pz + 0.55, h: 1.3 }],
    animate(dt) {
      cup.rotation.y += dt * 0.9;
      star.rotation.y -= dt * 2;
    },
  };
}

// شارع التصدير ورا المصنع
function createRoadGroup() {
  const group = new THREE.Group();
  const road = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.1, 42), plainMat(0x334155, { roughness: 0.85 }));
  road.position.set(0, 0.03, -27);
  road.receiveShadow = true;
  group.add(road);
  const lineMat = plainMat(0xfde047, { roughness: 0.6 });
  for (let z = -8; z > -47; z -= 3.2) addBox(group, 0.16, 0.02, 1.6, 0, 0.09, z, lineMat);
  const edgeMat = plainMat(0xf8fafc, { roughness: 0.6 });
  addBox(group, 0.12, 0.02, 42, -2.55, 0.09, -27, edgeMat);
  addBox(group, 0.12, 0.02, 42, 2.55, 0.09, -27, edgeMat);
  return group;
}

// شجر وشجيرات وأعمدة إنارة على جنبين الشارع
function createGreeneryGroup() {
  const group = new THREE.Group();
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.28, 1.4, 8);
  const pineGeo = new THREE.ConeGeometry(1.15, 2.4, 9);
  const roundGeo = new THREE.IcosahedronGeometry(1.1, 1);
  const trunkMat = plainMat(0x78350f, { roughness: 0.85 });
  const pineMat = plainMat(0x15803d, { roughness: 0.75 });
  const roundMat = plainMat(0x22c55e, { roughness: 0.75 });
  let i = 0;
  for (let z = -10; z > -46; z -= 6.5) {
    for (const sx of [-1, 1]) {
      const x = sx * (5.8 + (i % 2) * 1.0);
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.set(x, 0.7, z);
      const crown = new THREE.Mesh(i % 2 ? roundGeo : pineGeo, i % 2 ? roundMat : pineMat);
      crown.position.set(x, i % 2 ? 2.3 : 2.5, z);
      group.add(trunk, crown);
      i += 1;
    }
  }
  const bushGeo = new THREE.SphereGeometry(0.5, 10, 8);
  const bushMat = plainMat(0x16a34a, { roughness: 0.8 });
  for (let z = -13; z > -46; z -= 6.5) {
    for (const sx of [-1, 1]) {
      const bush = new THREE.Mesh(bushGeo, bushMat);
      bush.position.set(sx * 4.4, 0.4, z);
      bush.scale.set(1.2, 0.8, 1.2);
      group.add(bush);
    }
  }
  const poleMat = plainMat(0x334155, { metalness: 0.3 });
  const lampMat = plainMat(0xfff7d6, { emissive: 0xfde68a, emissiveIntensity: 1.0 });
  for (let z = -14; z > -46; z -= 12) {
    for (const sx of [-1, 1]) {
      addCyl(group, 0.05, 0.07, 3.0, sx * 3.4, 1.5, z, poleMat, 8);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), lampMat);
      lamp.position.set(sx * 3.4, 3.1, z);
      group.add(lamp);
    }
  }
  return group;
}

// عربية التصدير (شكل بس، بتروح وتيجي على الشارع)
function createTruckGroup() {
  const group = new THREE.Group();
  addBox(group, 2.1, 1.5, 3.8, 0, 1.15, 0.5, plainMat(0xf8fafc, { roughness: 0.4 }));
  addBox(group, 1.9, 1.15, 1.25, 0, 0.98, -2.15, plainMat(0x0284c7, { roughness: 0.35 }));
  addBox(group, 1.5, 0.5, 0.06, 0, 1.2, -2.78, plainMat(0xbae6fd, { transparent: true, opacity: 0.7 }));
  addBox(group, 2.2, 0.18, 4.6, 0, 0.32, 0, plainMat(0x1e293b));
  addBox(group, 0.04, 0.6, 1.6, 1.07, 1.2, 0.5, plainMat(0x0ea5e9));
  addBox(group, 0.04, 0.6, 1.6, -1.07, 1.2, 0.5, plainMat(0x0ea5e9));
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 14);
  const wheelMat = plainMat(0x0f172a);
  for (const [x, z] of [[-1.05, -2.0], [1.05, -2.0], [-1.05, 1.3], [1.05, 1.3], [-1.05, 2.1], [1.05, 2.1]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.38, z);
    group.add(w);
  }
  return group;
}

function createMaterialGeometry(shape, scale = 1) {
  let geo;
  if (shape === 'cylinder') geo = new THREE.CylinderGeometry(0.23, 0.23, 0.42, 20);
  else if (shape === 'octa') geo = new THREE.OctahedronGeometry(0.29, 0);
  else geo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
  geo.scale(scale, scale, scale);
  return geo;
}

function makeTextSprite(text, bgColor = 'rgba(15, 23, 42, 0.92)', textColor = '#fef08a') {
  const canvas = document.createElement('canvas');
  canvas.width = 560;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.direction = 'ltr';

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(12, 18, 536, 92, 22);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = 'bold 28px Tahoma, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 280, 65);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.35, 0.54, 1);
  sprite.renderOrder = 20;
  return sprite;
}

// مجسم لاعب تاني (بدون مكعبات ضخمة)
function createRemotePlayerAvatar(nameText = 'لاعب', outfitHex = 0x38bdf8, customBody = null) {
  const group = new THREE.Group();
  let bodyMesh = null;

  if (customBody && customBody.object) {
    // نسخة من موديل الشخصية الحقيقي بدل الكبسولة
    group.add(customBody.object);
  } else {
    bodyMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.26, 0.72, 6, 12),
      new THREE.MeshStandardMaterial({ color: outfitHex, roughness: 0.45 })
    );
    bodyMesh.position.y = 0.85;
    bodyMesh.castShadow = true;

    const headMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.23, 14, 14),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.5 })
    );
    headMesh.position.y = 1.54;
    headMesh.castShadow = true;
    group.add(bodyMesh, headMesh);
  }

  const tag = makeTextSprite(nameText, 'rgba(15, 23, 42, 0.88)', '#bae6fd');
  tag.position.set(0, 2.08, 0);
  tag.scale.set(1.75, 0.4, 1);
  group.add(tag);
  return { group, bodyMesh, customBody: customBody && customBody.object ? customBody : null };
}

// مجسم مبسط لمصنع اللاعب التاني في أرضه
// ===== قطع الأراضي: كل لاعب ليه رقم (slot)، وكل واحد بيشوف بيوت التانيين بالنسبة لقطعته =====
const PLOT_SPACING_X = 36;
const PLOT_SPACING_Z = 64;
const PLOT_COLUMNS = [0, 1, -1, 2, -2];

function plotPosition(slot) {
  const s = Math.max(0, Math.min(WORLD_MAX_PLAYERS - 1, Number(slot) | 0));
  return { x: PLOT_COLUMNS[s % PLOT_COLUMNS.length] * PLOT_SPACING_X, z: Math.floor(s / PLOT_COLUMNS.length) * PLOT_SPACING_Z };
}

function lowestFreeSlot(used) {
  for (let i = 0; i < WORLD_MAX_PLAYERS; i++) {
    if (!used.has(i)) return i;
  }
  return 0;
}

// توزيع ثابت لقطع الأراضي: كل الأجهزة بتوصل لنفس النتيجة من نفس البيانات، ومستحيل بيتين فوق بعض
function assignSlots(list) {
  const used = new Set();
  const out = new Map();
  const order = [...list].sort((a, b) => (a.joinedAt || Infinity) - (b.joinedAt || Infinity) || (a.id < b.id ? -1 : 1));
  for (const p of order) {
    const wanted = Number.isInteger(p.slot) && p.slot >= 0 && p.slot < WORLD_MAX_PLAYERS && !used.has(p.slot);
    const slot = wanted ? p.slot : lowestFreeSlot(used);
    used.add(slot);
    out.set(p.id, slot);
  }
  return out;
}

// Firebase ممكن يرجّع المصفوفة كـ object مفاتيحه أرقام، فبنقبل الشكلين
function normalizeSteps(v) {
  if (!v || typeof v !== 'object') return null;
  const out = [];
  for (let i = 0; i < 5; i++) out.push(Math.max(0, Math.min(30, Number(v[i]) || 0)));
  return out;
}

const HOUSE_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);
const HOUSE_SPHERE_GEO = new THREE.SphereGeometry(1, 10, 8);
const HOUSE_CONE_GEO = new THREE.ConeGeometry(1, 1, 8);
const HOUSE_SOLID_MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
const HOUSE_GLASS_MAT = new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.26, roughness: 0.1, metalness: 0.15 });
const HOUSE_GLOW_MAT = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, emissive: 0xfff1b8, emissiveIntensity: 0.7 });

// بيت اللاعب التاني: نفس الدور والآلات والأثاث والسلالم اللي بناها، بس مجسم خفيف (5 رسمات بس للبيت كله)
function createRemoteHouse(partIndex, floorSteps, nameText) {
  const part = PARTS_DATA[Math.max(0, Math.min(PARTS_DATA.length - 1, Number(partIndex) | 0))];
  const group = new THREE.Group();
  const solid = [];
  const glass = [];
  const glowBox = [];
  const glowSph = [];
  const cones = [];
  const put = (list, x, y, z, sx, sy, sz, color) => list.push({ x, y, z, sx, sy, sz, color });

  put(solid, 0, -0.03, 0, 16, 0.06, 14, 0x9ca3af); // الساحة

  for (let i = 0; i < 5; i++) {
    const fd = part.floors[i];
    if (!fd) continue;
    const yb = i * FLOOR_HEIGHT;
    const idx = Math.max(0, Number(floorSteps?.[i]) || 0);
    const bought = (k) => idx > k;
    const beltX = BELT_BASE_X - (i % 2 === 0 ? 0 : 1.1);
    const palette = FLOOR_PALETTES[i % FLOOR_PALETTES.length];
    const accent = fd.machines[0]?.color ?? 0x38bdf8;

    put(solid, 0, yb - 0.18, 0, 11, 0.36, 9, i % 2 === 0 ? 0xe2e8f0 : 0xcbd5e1);
    put(solid, beltX, yb + 0.14, BELT_BASE_Z, 1.16, 0.22, BELT_LENGTH, 0x1e293b);
    fd.machines.forEach((m, k) => {
      if (bought(k)) put(solid, beltX, yb + 0.76, BELT_BASE_Z + m.zOffset, 1.34, 1.25, 0.5, m.color);
    });

    if (bought(6)) {
      for (const [x, z] of i < 4 ? [[-0.9, -3.6], [-2.4, 3.6]] : [[-0.9, -3.6], [-2.4, 3.6], [-4.6, 0.7]]) {
        put(solid, x, yb + 0.95, z, 0.08, 1.9, 0.08, 0x334155);
        put(glowSph, x, yb + 2.05, z, 0.19, 0.19, 0.19, 0xfde68a);
      }
      if (i < 4) for (const [x, z] of [[-3.4, -2.0], [-3.4, 1.4], [0.2, 3.0]]) put(glowBox, x, yb + 2.58, z, 1.5, 0.06, 0.5, 0xfff7d6);
    }
    if (bought(7)) {
      for (let u = 0; u < 2; u++) {
        const zc = -3.1 + u * 2.1;
        put(solid, -5.13, yb + 1.0, zc, 0.04, 2.0, 1.9, 0x475569);
        for (const y of [0.05, 0.62, 1.2, 1.78]) put(solid, -4.9, yb + y, zc, 0.5, 0.04, 1.9, 0xe2e8f0);
        for (let r = 0; r < 3; r++) put(solid, -4.92, yb + 0.3 + r * 0.58, zc, 0.22, 0.3, 1.7, palette[(r + u) % palette.length]);
      }
      put(solid, -3.3, yb + 0.375, -3.65, 0.75, 0.75, 0.75, 0xd97706);
      put(solid, -2.5, yb + 0.375, -3.65, 0.75, 0.75, 0.75, 0x2563eb);
      put(solid, -2.9, yb + 1.1, -3.65, 0.7, 0.7, 0.7, 0x059669);
    }
    if (bought(8)) {
      put(solid, -3.5, yb + 0.43, 1.0, 0.85, 0.86, 2.7, 0x475569);
      put(solid, -3.5, yb + 0.89, 1.0, 0.95, 0.06, 2.8, 0xf1f5f9);
      palette.forEach((c, k) => put(solid, -3.5, yb + 1.04, 0.2 + k * 0.55, 0.16, 0.24, 0.16, c));
      put(solid, -4.45, yb + 0.45, 2.95, 0.5, 0.9, 0.5, 0x64748b);
      put(glowSph, -4.45, yb + 1.5, 2.95, 0.14, 0.14, 0.14, accent);
      for (const [dx, dy, dz] of [[0.4, 0, 0], [-0.25, 0.3, 0.25], [-0.15, -0.3, -0.3]]) put(glowSph, -4.45 + dx, yb + 1.5 + dy, 2.95 + dz, 0.05, 0.05, 0.05, 0xfde047);
    }
    if (i === 4 && bought(10)) {
      put(solid, -0.2, yb + 0.275, -1.3, 0.95, 0.55, 0.95, 0x1e293b);
      put(solid, -0.2, yb + 0.9, -1.3, 0.12, 0.7, 0.12, 0xfacc15);
      put(glowSph, -0.2, yb + 1.35, -1.3, 0.34, 0.34, 0.34, 0xfacc15);
    }
    if (bought(9)) {
      put(solid, 0, yb + 1.4, -4.35, 11, 2.8, 0.24, 0x64748b);
      put(solid, -5.35, yb + 1.4, 0, 0.24, 2.8, 8.8, 0x64748b);
      put(solid, 5.35, yb + 1.4, -1.075, 0.24, 2.8, 6.65, 0x64748b);
      put(solid, 5.35, yb + 2.6, 3.225, 0.28, 0.4, 2.15, 0x0f172a);
      put(solid, 5.35, yb + 1.25, 2.25, 0.26, 2.5, 0.2, 0x0f172a);
      put(solid, 5.35, yb + 1.25, 4.2, 0.26, 2.5, 0.2, 0x0f172a);
      if (i === 0) {
        put(glass, -3.2, yb + 1.4, 4.35, 4.3, 2.8, 0.14, 0xffffff);
        put(glass, 3.2, yb + 1.4, 4.35, 4.3, 2.8, 0.14, 0xffffff);
        put(solid, 0, yb + 2.6, 4.35, 2.2, 0.4, 0.16, 0x0f172a);
      } else {
        put(glass, 0, yb + 1.4, 4.35, 10.9, 2.8, 0.14, 0xffffff);
      }
    }
    if (i < 4 && idx >= LAYOUT3_FLOOR_LENGTHS[i]) {
      for (let s = 0; s < 7; s++) {
        const t = (s + 0.5) / 7;
        const h1 = (1.5 * (s + 1)) / 7;
        put(solid, STAIR_FLIGHT1_X, yb + h1 - 0.12, STAIR_Z_START + (STAIR_Z_LANDING - STAIR_Z_START) * t, 1.7, 0.24, 0.72, 0x334155);
        put(solid, STAIR_FLIGHT2_X, yb + 1.5 + h1 - 0.12, STAIR_Z_LANDING + (STAIR_Z_START - STAIR_Z_LANDING) * t, 1.7, 0.24, 0.72, 0x334155);
      }
      put(solid, (STAIR_FLIGHT1_X + STAIR_FLIGHT2_X) / 2, yb + 1.36, STAIR_Z_LANDING - 0.8, 4.4, 0.28, 2.0, 0x475569);
      put(solid, (STAIR_FLIGHT2_X + 5.2) / 2, yb + FLOOR_HEIGHT - 0.14, 3.2, 4.6, 0.28, 1.9, 0x475569);
    }
    if (i === 3) {
      if (bought(10)) put(solid, 0, 0.03, -27, 5.5, 0.1, 42, 0x334155);
      if (bought(11)) {
        let k = 0;
        for (let z = -10; z > -46; z -= 6.5) {
          for (const sx of [-1, 1]) {
            const x = sx * (5.8 + (k % 2) * 1.0);
            put(solid, x, 0.7, z, 0.4, 1.4, 0.4, 0x78350f);
            put(cones, x, 2.4, z, 1.15, 2.4, 1.15, k % 2 ? 0x22c55e : 0x15803d);
            k += 1;
          }
        }
      }
      if (bought(12)) {
        put(solid, 0, 1.25, -12, 2.1, 1.5, 3.8, 0xf8fafc);
        put(solid, 0, 1.08, -14.65, 1.9, 1.15, 1.25, 0x0284c7);
      }
    }
  }

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const meshes = [];
  const make = (geo, mat, list) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.setHex(p.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    meshes.push(mesh);
  };
  make(HOUSE_BOX_GEO, HOUSE_SOLID_MAT, solid);
  make(HOUSE_BOX_GEO, HOUSE_GLASS_MAT, glass);
  make(HOUSE_BOX_GEO, HOUSE_GLOW_MAT, glowBox);
  make(HOUSE_SPHERE_GEO, HOUSE_GLOW_MAT, glowSph);
  make(HOUSE_CONE_GEO, HOUSE_SOLID_MAT, cones);

  const sign = makeTextSprite(`مصنع ${nameText}`, 'rgba(15, 23, 42, 0.92)', '#fde047');
  sign.position.set(0, 2.2, 4.75);
  sign.scale.set(2.6, 0.65, 1);
  group.add(sign);
  group.userData.dispose = () => {
    for (const m of meshes) m.dispose?.();
    sign.material.map?.dispose?.();
    sign.material.dispose?.();
  };
  return group;
}

// واجهة شات عامة زي روبلكس — موضوعة أسفل اليسار عشان ما تغطيش أسماء الآلات
function initWorldChatUI({ getWorldId, getPlayerName, onNet, dbFetch, uid }) {
  if (document.getElementById('roblox-chat-box')) return { sync: async () => {} };

  const style = document.createElement('style');
  style.textContent = `
    #roblox-chat-toggle {
      position: fixed; bottom: 130px; left: 14px; z-index: 9999;
      background: rgba(15, 23, 42, 0.88); color: #fff; border: 1px solid rgba(255,255,255,0.22);
      border-radius: 10px; padding: 6px 12px; font-weight: bold; cursor: pointer; font-family: Tahoma, sans-serif;
    }
    #roblox-chat-box {
      position: fixed; bottom: 170px; left: 14px; width: 245px; box-sizing: border-box; max-height: min(226px, calc(100vh - 240px)); z-index: 9999;
      display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 12px;
      background: rgba(15, 23, 42, 0.78); backdrop-filter: blur(6px);
      border: 1px solid rgba(255,255,255,0.18); font-family: Tahoma, sans-serif; direction: rtl;
    }
    #roblox-chat-box.collapsed { display: none; }
    #roblox-chat-messages {
      flex: 1; overflow-y: auto; min-height: 0; max-height: min(140px, calc(100vh - 300px)); display: flex; flex-direction: column; gap: 4px;
      font-size: 12px; color: #f8fafc;
    }
    .rblx-msg { padding: 3px 6px; border-radius: 6px; background: rgba(30,41,59,0.58); word-break: break-word; }
    .rblx-msg b { color: #7dd3fc; margin-left: 4px; }
    #roblox-chat-form { display: flex; gap: 4px; }
    #roblox-chat-input {
      flex: 1; min-width: 0; padding: 5px 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2);
      background: rgba(15,23,42,0.88); color: #fff; font-size: 12px; outline: none;
    }
    #roblox-chat-send {
      padding: 5px 10px; border-radius: 8px; border: none; background: #0ea5e9;
      color: #fff; font-weight: bold; font-size: 12px; cursor: pointer;
    }
  `;
  document.head.appendChild(style);

  const toggleBtn = document.createElement('button');
  toggleBtn.id = 'roblox-chat-toggle';
  toggleBtn.textContent = '💬 الشات';
  document.body.appendChild(toggleBtn);

  const box = document.createElement('div');
  box.id = 'roblox-chat-box';
  box.classList.add('collapsed'); // يبدأ مطوي عشان ما يزحمش الشاشة على الموبايل
  box.innerHTML = `
    <div id="roblox-chat-messages"><div class="rblx-msg">مرحباً بكم في شات العالم!</div></div>
    <form id="roblox-chat-form">
      <input id="roblox-chat-input" type="text" maxlength="120" placeholder="اكتب رسالة للجميع..." autocomplete="off" />
      <button id="roblox-chat-send" type="submit">إرسال</button>
    </form>
  `;
  document.body.appendChild(box);

  toggleBtn.addEventListener('click', () => {
    box.classList.toggle('collapsed');
  });

  const msgList = box.querySelector('#roblox-chat-messages');
  const form = box.querySelector('#roblox-chat-form');
  const input = box.querySelector('#roblox-chat-input');
  let lastSig = '';

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    const worldId = getWorldId();
    try {
      const res = await dbFetch(`/worlds/${worldId}/chat.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid,
          sender: getPlayerName(),
          text,
          ts: { '.sv': 'timestamp' }, // وقت السيرفر
        }),
      });
      onNet?.('chat-write', res.ok, res.status);
      await sync();
    } catch (_) {
      onNet?.('chat-write', false, 0);
    }
  });

  async function sync() {
    const worldId = getWorldId();
    try {
      const res = await dbFetch(`/worlds/${worldId}/chat.json?orderBy=%22%24key%22&limitToLast=25`);
      if (!res.ok) {
        onNet?.('chat-read', false, res.status);
        return;
      }
      onNet?.('chat-read', true, res.status);
      const data = await res.json();
      if (!data || worldId !== getWorldId()) return;
      // مفاتيح Firebase مترتبة زمنيًا، فبنرتّب بيها (ومنعتمدش على ساعة الجهاز)
      const entries = Object.entries(data)
        .filter(([, m]) => m && m.text)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .slice(-25);

      const sig = entries.length ? `${entries.length}|${entries[entries.length - 1][0]}` : '0';
      if (sig === lastSig && msgList.children.length > 1) return;
      lastSig = sig;
      msgList.innerHTML = entries
        .map(([, m]) => `<div class="rblx-msg"><b>${escapeHtml(String(m.sender || 'لاعب').slice(0, 24))}:</b> ${escapeHtml(String(m.text).slice(0, 160))}</div>`)
        .join('');
      msgList.scrollTop = msgList.scrollHeight;
    } catch (_) {}
  }

  function reset() {
    lastSig = '';
    msgList.innerHTML = '';
  }

  return { sync, reset };
}

export function createTycoonSystem({
  scene,
  getPlayerPos,
  setPlayerPos,
  onToast,
  onCoatChange,
  onPartChange,
  createAvatarBody,
  account, // { uid, getName, getToken, cachedToken }
  store, // مخزن حفظ الحساب (tycoon-save.js) بعد load()
  initialSave = null,
}) {
  if (!account?.uid || !store) throw new Error('الحساب مطلوب لتشغيل اللعبة');
  const uid = account.uid;
  const peerId = createPeerId();
  let frozen = false; // الجلسة اتقفلت (خروج/حساب تاني/جهاز تاني): مفيش أي كتابة
  let worldReady = false; // مانبعتش نبضات قبل ما نحدد العالم
  let myJoinedAt = 0;
  let serverOffset = null; // فرق ساعة السيرفر عن الجهاز

  function withAuth(path, token) {
    return `${FIREBASE_DB_URL}${path}${token ? `${path.includes('?') ? '&' : '?'}auth=${encodeURIComponent(token)}` : ''}`;
  }
  async function dbFetch(path, options) {
    return fetch(withAuth(path, await account.getToken()), options);
  }
  let partIndex = 0;
  let money = 0;
  let incomePerSec = 0;
  let buyCooldown = 0;
  let saveTimer = 0;
  let cloudTimer = 0;
  let lbUiTimer = 0;

  let coatOwned = false;
  let coatEquipped = false;
  let equippedOutfitId = OUTFIT_SHOP_ITEMS[0].id;
  let ownedOutfits = [OUTFIT_SHOP_ITEMS[0].id];
  let discoveredMaterials = [];
  let rebirthCount = 0;
  let rebirthPortalActive = false;
  let rebirthTriggered = false;
  let isRestoringSave = false;

  let activeWorldNumber = 1;
  let activeWorldId = 'world_1';
  let activeWorldLabel = 'عالم #1';
  let mySlot = 0;
  const remotePeers = new Map();
  const remoteAvatarMeshes = new Map();
  const remoteFactoryMeshes = new Map();

  function safePlayerName() {
    let n = '';
    try {
      n = String(account.getName?.() ?? '');
    } catch (_) {}
    n = n.replace(/\s+/g, ' ').trim().slice(0, 24);
    return n || 'لاعب';
  }

  // ===== حالة الاتصال: أي رفض أو فشل بيظهر للاعب بدل ما يفضل ساكت =====
  const netBad = new Set();
  const netToastAt = {};
  let heartbeatsOk = 0;
  let knownPeerIds = null; // أول مزامنة بتتسجّل بس، بعدها بنبلّغ بالدخول والخروج
  const knownPeerNames = new Map();

  function markNet(kind, ok, status = 0) {
    if (ok) {
      netBad.delete(kind);
      return;
    }
    netBad.add(kind);
    const now = Date.now();
    if (now - (netToastAt[kind] || 0) < 60000) return;
    netToastAt[kind] = now;
    const labels = {
      'players-write': 'الداتابيز رفضت تسجّل مكانك في العالم',
      'players-read': 'مش قادر أقرأ اللاعبين اللي في العالم',
      'self-missing': 'مكانك مش بيتسجّل في العالم',
      'chat-write': 'رسالة الشات ماتبعتتش',
      'chat-read': 'مش قادر أقرأ رسايل الشات',
    };
    console.warn('[madar-online]', kind, status);
    onToast?.(`⚠️ ${labels[kind] || 'مشكلة في الاتصال'}${status ? ` (${status})` : ''}`);
  }

  const chatUI = initWorldChatUI({
    getWorldId: () => activeWorldId,
    getPlayerName: safePlayerName,
    onNet: markNet,
    dbFetch,
    uid,
  });

  const voice = createVoiceChat({
    dbUrl: FIREBASE_DB_URL,
    peerId,
    uid,
    getToken: account.getToken,
    cachedToken: account.cachedToken,
    getWorldId: () => activeWorldId,
    getPlayerName: safePlayerName,
    onToast,
  });

  const stageEl = document.getElementById('stage') || document.body;
  const promptEl = document.getElementById('tycoon-pad-prompt') || (() => {
    const el = document.createElement('div');
    el.id = 'tycoon-pad-prompt';
    stageEl.appendChild(el);
    return el;
  })();

  const moneyText = document.getElementById('tycoon-money');
  const rateText = document.getElementById('tycoon-rate');
  const partBadge = document.getElementById('tycoon-part-badge');

  const leaderboard = createLeaderboard({ playerName: safePlayerName() });

  let factorySignName = safePlayerName();
  let factorySign = makeTextSprite(`مصنع ${factorySignName}`, 'rgba(15, 23, 42, 0.9)', '#7dd3fc');
  factorySign.position.set(0, 2.2, 4.75);
  factorySign.scale.set(2.6, 0.65, 1);
  scene.add(factorySign);

  function refreshFactorySign() {
    const name = safePlayerName();
    if (name === factorySignName) return;
    factorySignName = name;
    scene.remove(factorySign);
    factorySign.material.map?.dispose?.();
    factorySign.material.dispose?.();
    factorySign = makeTextSprite(`مصنع ${name}`, 'rgba(15, 23, 42, 0.9)', '#7dd3fc');
    factorySign.position.set(0, 2.2, 4.75);
    factorySign.scale.set(2.6, 0.65, 1);
    scene.add(factorySign);
  }

  function getOutfitById(id) {
    return OUTFIT_SHOP_ITEMS.find((item) => item.id === id) || OUTFIT_SHOP_ITEMS[0];
  }

  // إزالة المكعب/الأسطوانة تماماً: إبلاغ lab.js بتغيير خامة/لون بدلة الشخصية فقط
  function applyEquippedOutfitVisual() {
    const outfit = getOutfitById(equippedOutfitId);
    const active = Boolean(coatEquipped || equippedOutfitId !== OUTFIT_SHOP_ITEMS[0].id);
    onCoatChange?.(active, outfit.colorHex);
  }

  function updateWorldHeaderUI(playerCountInWorld) {
    const nameEl = document.getElementById('world-name-label');
    const countEl = document.getElementById('world-players-count');
    const capEl = document.getElementById('lb-cap');
    if (nameEl) nameEl.textContent = `${activeWorldLabel} ▾`;
    if (countEl) {
      countEl.textContent = `${netBad.size ? '⚠️ ' : ''}${Math.min(WORLD_MAX_PLAYERS, Math.max(1, playerCountInWorld))}/${WORLD_MAX_PLAYERS}`;
    }
    if (capEl) capEl.textContent = `حد أقصى ${WORLD_MAX_PLAYERS}`;
  }

  function safeCreateAvatarBody(peer) {
    try {
      return createAvatarBody ? createAvatarBody({ coat: peer.coat, outfitColor: peer.outfitColor }) : null;
    } catch (_) {
      return null;
    }
  }

  // موقع بيت لاعب تاني بالنسبة لبيتي (كل واحد بيشوف التاني على نفس المسافة والاتجاه المعاكس)
  function plotOffsetFor(slot) {
    const me = plotPosition(mySlot);
    const other = plotPosition(Number.isInteger(slot) ? slot : mySlot === 0 ? 1 : 0);
    return { x: other.x - me.x, z: other.z - me.z };
  }

  function disposeHouse(house) {
    scene.remove(house);
    house.userData.dispose?.();
  }

  function syncRemoteAvatarsAndFactories() {
    const activeIds = new Set(remotePeers.keys());
    for (const [id, item] of remoteAvatarMeshes.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(item.group);
        remoteAvatarMeshes.delete(id);
      }
    }
    for (const [id, house] of remoteFactoryMeshes.entries()) {
      if (!activeIds.has(id)) {
        disposeHouse(house);
        remoteFactoryMeshes.delete(id);
      }
    }

    for (const [id, peer] of remotePeers.entries()) {
      const off = plotOffsetFor(peer.slot);
      let avatar = remoteAvatarMeshes.get(id);
      if (avatar && avatar.name !== peer.name) {
        scene.remove(avatar.group);
        avatar = null;
      }
      if (avatar && !avatar.customBody && createAvatarBody) {
        // الموديل كان لسه بيتحمّل لما اللاعب ظهر: نبدّل الكبسولة بالشخصية الحقيقية
        const body = safeCreateAvatarBody(peer);
        if (body) {
          scene.remove(avatar.group);
          const upgraded = createRemotePlayerAvatar(peer.name || 'لاعب', peer.outfitColor || 0x38bdf8, body);
          upgraded.group.position.copy(avatar.group.position);
          upgraded.target = avatar.target;
          upgraded.name = avatar.name;
          avatar = upgraded;
          scene.add(avatar.group);
          remoteAvatarMeshes.set(id, avatar);
        }
      }
      if (!avatar) {
        avatar = createRemotePlayerAvatar(peer.name || 'لاعب', peer.outfitColor || 0x38bdf8, safeCreateAvatarBody(peer));
        avatar.name = peer.name;
        scene.add(avatar.group);
        remoteAvatarMeshes.set(id, avatar);
      }
      if (peer.pos) {
        // اللاعب بيتحرك في مصنعه هو، فبنحطه في مكانه بالنسبة لبيته عندي
        const target = new THREE.Vector3(off.x + (Number(peer.pos.x) || 0), Number(peer.pos.y) || 0, off.z + (Number.isFinite(Number(peer.pos.z)) ? Number(peer.pos.z) : 2.2));
        if (!avatar.target) avatar.group.position.copy(target);
        avatar.target = target;
      }
      if (avatar.customBody) avatar.customBody.setOutfit?.(peer.coat, peer.outfitColor);
      else if (peer.outfitColor && avatar.bodyMesh) avatar.bodyMesh.material.color.setHex(peer.outfitColor);
      avatar.targetAngle = peer.angle;

      // بيته: بيتبني من الأرقام اللي بيبعتها (الدور والخطوات)، ويتعاد بناؤه لما يتغيّر
      const key = `${peer.part}|${(peer.fs || []).join(',')}|${peer.name}`;
      let house = remoteFactoryMeshes.get(id);
      if (!house || house.userData.key !== key) {
        if (house) disposeHouse(house);
        house = createRemoteHouse(peer.part - 1, peer.fs, peer.name || 'لاعب');
        house.userData.key = key;
        scene.add(house);
        remoteFactoryMeshes.set(id, house);
      }
      house.position.set(off.x, 0, off.z);
    }
  }

  async function claimSlotFor(id) {
    const info = await fetchWorldPlayers(id);
    mySlot = lowestFreeSlot(info ? info.usedSlots : new Set());
  }

  function teleportToPeer(id) {
    const peer = remotePeers.get(id);
    if (!peer) {
      onToast?.('اللاعب ده مش ظاهر دلوقتي');
      return;
    }
    const off = plotOffsetFor(peer.slot);
    setPlayerPos?.(off.x, 0, off.z + 9);
    onToast?.(`وصلت لبيت ${peer.name}`);
  }

  function teleportHome() {
    setPlayerPos?.(0, 0, 2.2);
    onToast?.('رجعت لبيتك');
  }

  async function sendWorldHeartbeat(pPos) {
    if (!FIREBASE_DB_URL.startsWith('https://') || frozen) return;
    const world = activeWorldId;
    const outfit = getOutfitById(equippedOutfitId);
    try {
      const res = await dbFetch(`/worlds/${world}/players/${peerId}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid,
          name: safePlayerName(),
          money,
          part: getCurrentPart().partNumber,
          outfitColor: outfit.colorHex,
          coat: Boolean(coatEquipped),
          slot: mySlot,
          fs: floorRuntime.map((f) => f.stepIndex),
          angle: Math.round((Number(pPos?.angle) || 0) * 100) / 100,
          pos: pPos ? { x: pPos.x, y: pPos.y, z: pPos.z } : { x: 0, y: 0, z: 2.2 },
          joinedAt: myJoinedAt || { '.sv': 'timestamp' },
          updatedAt: { '.sv': 'timestamp' }, // وقت السيرفر مش وقت الجهاز، عشان فرق الساعة بين الأجهزة مايخفيش اللاعبين
        }),
      });
      if (res.ok) {
        heartbeatsOk += 1;
        const saved = await res.json().catch(() => null);
        if (world === activeWorldId && saved) {
          if (Number(saved.updatedAt)) serverOffset = Number(saved.updatedAt) - Date.now();
          if (Number(saved.joinedAt)) myJoinedAt = Number(saved.joinedAt);
        }
      }
      markNet('players-write', res.ok, res.status);
    } catch (_) {
      markNet('players-write', false, 0);
    }
  }

  function deletePlayerNode(world, id, keepalive = false, token = null) {
    const path = `/worlds/${world}/players/${id}.json`;
    const req = token !== null ? fetch(withAuth(path, token), { method: 'DELETE', keepalive }) : dbFetch(path, { method: 'DELETE', keepalive });
    return Promise.resolve(req).catch(() => {});
  }

  let syncing = false;
  async function syncWorldPlayers() {
    if (!FIREBASE_DB_URL.startsWith('https://')) {
      updateWorldHeaderUI(1);
      return;
    }
    if (syncing || frozen) return;
    syncing = true;
    try {
      const worldAtStart = activeWorldId;
      const res = await dbFetch(`/worlds/${worldAtStart}/players.json`);
      if (!res.ok) {
        markNet('players-read', false, res.status);
        updateWorldHeaderUI(1);
        return;
      }
      markNet('players-read', true, res.status);
      const playersObj = (await res.json()) || {};
      if (worldAtStart !== activeWorldId || frozen) return;

      // كل الأوقات في الداتابيز وقت السيرفر
      const myTs = Number(playersObj[peerId]?.updatedAt) || 0;
      const nowRef = serverOffset !== null ? Date.now() + serverOffset : myTs || Date.now();
      markNet('self-missing', Boolean(myTs) || heartbeatsOk < 2, 0);

      let purged = 0;
      const byUid = new Map(); // لاعب واحد لكل حساب: أحدث اتصال بس
      for (const [id, info] of Object.entries(playersObj)) {
        if (id === peerId || !info || typeof info !== 'object') continue;
        if (info.uid === uid) {
          deletePlayerNode(worldAtStart, id); // اتصال قديم لنفس حسابي (انقطاع/جهاز تاني)
          continue;
        }
        const age = nowRef - (Number(info.updatedAt) || 0);
        if (age >= PURGE_STALE_MS && purged < 3) {
          purged += 1; // تنضيف اللاعبين القدام من الداتابيز
          deletePlayerNode(worldAtStart, id);
          continue;
        }
        if (age >= STALE_PLAYER_MS) continue;
        const key = info.uid || id;
        const prev = byUid.get(key);
        if (!prev || (Number(info.joinedAt) || 0) > (Number(prev.info.joinedAt) || 0)) byUid.set(key, { id, info });
      }

      const live = [...byUid.values()].map(({ id, info }) => ({
        id,
        uid: info.uid || null,
        name: String(info.name || 'لاعب').slice(0, 24),
        money: Number(info.money) || 0,
        part: Number(info.part) || 1,
        outfitColor: Number(info.outfitColor) || 0x38bdf8,
        coat: Boolean(info.coat),
        slot: Number.isInteger(info.slot) ? info.slot : null,
        joinedAt: Number(info.joinedAt) || 0,
        fs: normalizeSteps(info.fs),
        angle: Number(info.angle) || 0,
        pos: info.pos || null,
      }))
        .sort((a, b) => (a.joinedAt || Infinity) - (b.joinedAt || Infinity) || (a.id < b.id ? -1 : 1))
        .slice(0, WORLD_MAX_PLAYERS - 1);

      const slots = assignSlots([...live, { id: peerId, slot: mySlot, joinedAt: myJoinedAt }]);
      mySlot = slots.get(peerId);
      remotePeers.clear();
      for (const p of live) remotePeers.set(p.id, { ...p, slot: slots.get(p.id) });
      const activeCount = 1 + live.length;

      // إشعار لما حد يدخل أو يخرج من العالم (بعد أول مزامنة). بنقارن بالحساب عشان إعادة الاتصال ماتتحسبش دخول جديد
      const keyOf = (p) => p.uid || p.id;
      const ids = new Map(live.map((p) => [keyOf(p), p.name]));
      if (knownPeerIds) {
        for (const [k, name] of ids) if (!knownPeerIds.has(k)) onToast?.(`انضم ${name} للعالم 👋`);
        for (const k of knownPeerIds) if (!ids.has(k)) onToast?.(`${knownPeerNames.get(k) || 'لاعب'} غادر العالم`);
      }
      knownPeerIds = new Set(ids.keys());
      knownPeerNames.clear();
      for (const [k, name] of ids) knownPeerNames.set(k, name);

      syncRemoteAvatarsAndFactories();
      updateWorldHeaderUI(activeCount);
      updateWorldLeaderboardUI();
    } catch (_) {
      markNet('players-read', false, 0);
    } finally {
      syncing = false;
    }
  }

  // ===== اختيار العالم / غرفة الأصحاب =====
  function readWorldChoice() {
    try {
      return localStorage.getItem(`${WORLD_CHOICE_KEY}:${uid}`) || 'auto';
    } catch (_) {
      return 'auto';
    }
  }

  function saveWorldChoice(value) {
    try {
      localStorage.setItem(`${WORLD_CHOICE_KEY}:${uid}`, value);
    } catch (_) {}
  }

  function worldLabelOf(id) {
    if (id.startsWith('room_')) return `غرفة ${id.slice(5)}`;
    return `عالم #${Number(id.slice(6)) || 1}`;
  }

  function setActiveWorld(id) {
    activeWorldId = id;
    activeWorldNumber = id.startsWith('world_') ? Number(id.slice(6)) || 1 : 0;
    activeWorldLabel = worldLabelOf(id);
  }

  // لاعبين عالم معين. الأوقات وقت السيرفر، فبنقارن بأحدث نبضة في العالم ده
  async function fetchWorldPlayers(id) {
    try {
      const res = await dbFetch(`/worlds/${id}/players.json`);
      if (!res.ok) return null;
      const obj = (await res.json()) || {};
      const stamps = Object.values(obj).map((p) => Number(p?.updatedAt) || 0);
      const ref = serverOffset !== null ? Date.now() + serverOffset : stamps.length ? Math.max(...stamps) : 0;
      const list = Object.entries(obj)
        .filter(([pid, p]) => p && (pid === peerId || p.uid !== uid))
        .map(([pid, p]) => ({
          id: pid,
          name: String(p.name || 'لاعب').slice(0, 24),
          age: Math.max(0, ref - (Number(p.updatedAt) || 0)),
          isMe: pid === peerId,
          slot: Number.isInteger(p.slot) ? p.slot : null,
        }));
      const live = list.filter((p) => !p.isMe && p.age < STALE_PLAYER_MS);
      return { list, active: live.length, usedSlots: new Set(live.map((p) => p.slot).filter((s) => Number.isInteger(s))) };
    } catch (_) {
      return null;
    }
  }

  async function pickAutoWorld() {
    for (let wNum = 1; wNum <= 50; wNum++) {
      const id = `world_${wNum}`;
      const info = await fetchWorldPlayers(id);
      if (!info) {
        markNet('players-read', false, 0);
        return 'world_1';
      }
      if (info.active < WORLD_MAX_PLAYERS) return id;
    }
    return 'world_1';
  }

  function clearRemoteWorldState() {
    for (const item of remoteAvatarMeshes.values()) scene.remove(item.group);
    remoteAvatarMeshes.clear();
    for (const f of remoteFactoryMeshes.values()) disposeHouse(f);
    remoteFactoryMeshes.clear();
    remotePeers.clear();
    knownPeerIds = null;
    knownPeerNames.clear();
  }

  let switching = false;
  async function joinWorld(id, choice = id) {
    if (!isValidWorldId(id) || frozen || switching) return false;
    if (id === activeWorldId && worldReady) {
      saveWorldChoice(choice);
      return true;
    }
    switching = true;
    try {
      const info = await fetchWorldPlayers(id);
      if (info && info.active >= WORLD_MAX_PLAYERS) {
        onToast?.(`${worldLabelOf(id)} ممتلئ (${WORLD_MAX_PLAYERS}/${WORLD_MAX_PLAYERS})`);
        return false;
      }
      worldReady = false;
      const oldWorld = activeWorldId;
      await voice.leave({ silent: true }); // الأول: الصوت بيعتمد على وجودي في الغرفة
      await deletePlayerNode(oldWorld, peerId);
      clearRemoteWorldState();
      setActiveWorld(id);
      voice.onWorldChanged(id);
      myJoinedAt = 0;
      await claimSlotFor(id);
      saveWorldChoice(choice);
      chatUI.reset();
      updateWorldHeaderUI(1);
      await sendWorldHeartbeat(getPlayerPos?.());
      worldReady = true;
      await syncWorldPlayers();
      await chatUI.sync();
      onToast?.(`دخلت ${activeWorldLabel}`);
      return true;
    } finally {
      switching = false;
    }
  }

  function initWorldPickerUI() {
    const pill = document.getElementById('hud-world');
    if (!pill || document.getElementById('rw-world-modal')) return;
    pill.style.cursor = 'pointer';
    pill.setAttribute('role', 'button');
    pill.title = 'اختيار العالم أو غرفة الأصحاب';

    const style = document.createElement('style');
    style.textContent = `
      #rw-world-modal { position: fixed; inset: 0; z-index: 10050; display: none; align-items: center; justify-content: center; background: rgba(2, 6, 23, 0.64); }
      #rw-world-modal.open { display: flex; }
      #rw-world-modal .rw-card { width: min(440px, 94vw); max-height: 92vh; overflow-y: auto; box-sizing: border-box; background: #0f172a; color: #e2e8f0; border: 1px solid rgba(148, 163, 184, 0.28); border-radius: 18px; padding: 12px 14px; font-family: Tahoma, Arial, sans-serif; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5); }
      #rw-world-modal .rw-head { display: flex; align-items: center; justify-content: space-between; font-size: 1.05rem; }
      #rw-world-modal .rw-x { background: transparent; border: 0; color: #94a3b8; font-size: 1.2rem; cursor: pointer; }
      #rw-world-modal .rw-now { margin: 8px 0 4px; padding: 8px 10px; border-radius: 10px; background: rgba(56, 189, 248, 0.12); font-size: 0.92rem; }
      #rw-world-modal .rw-sec { margin: 10px 0 5px; color: #94a3b8; font-size: 0.8rem; }
      #rw-world-modal .rw-list { display: flex; flex-direction: column; gap: 5px; }
      #rw-world-modal .rw-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 9px; border-radius: 10px; background: #1e293b; font-size: 0.88rem; }
      #rw-world-modal .rw-row.here { outline: 1px solid #38bdf8; }
      #rw-world-modal .rw-n { color: #94a3b8; font-size: 0.8rem; margin-inline-start: auto; }
      #rw-world-modal button { background: #334155; color: #e2e8f0; border: 0; border-radius: 9px; padding: 6px 12px; font-family: inherit; cursor: pointer; }
      #rw-world-modal button:disabled { opacity: 0.45; cursor: default; }
      #rw-world-modal .rw-go { background: #0284c7; font-weight: bold; }
      #rw-world-modal .rw-room { display: flex; gap: 6px; }
      #rw-world-modal .rw-room input { flex: 1; min-width: 0; background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 9px; padding: 7px 10px; font-family: inherit; text-transform: uppercase; letter-spacing: 2px; text-align: center; }
      #rw-world-modal .rw-note, #rw-world-modal .rw-empty { color: #94a3b8; font-size: 0.76rem; margin-top: 5px; }
      #rw-world-modal .rw-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; color: #64748b; font-size: 0.72rem; }
    `;
    document.head.appendChild(style);

    const overlay = document.createElement('div');
    overlay.id = 'rw-world-modal';
    overlay.innerHTML = `
      <div class="rw-card" dir="rtl">
        <div class="rw-head"><b>🌐 اختار العالم</b><button type="button" class="rw-x" id="rw-close">✕</button></div>
        <div class="rw-now" id="rw-now"></div>
        <div class="rw-sec">عوالم مفتوحة</div>
        <div class="rw-list" id="rw-worlds"></div>
        <div class="rw-sec">غرفة الأصحاب (كود)</div>
        <div class="rw-room">
          <input id="rw-code" maxlength="8" placeholder="كود الغرفة" autocomplete="off" />
          <button type="button" id="rw-dice" title="كود عشوائي">🎲</button>
          <button type="button" id="rw-join" class="rw-go">ادخل</button>
        </div>
        <div class="rw-note">اتفقوا على نفس الكود وادخلوا الاتنين — الغرفة بتتعمل لوحدها وبتشيل ${WORLD_MAX_PLAYERS} لاعبين. جوه الغرفة هيظهرلك زرار 🎤 للصوت.</div>
        <div class="rw-sec">اللاعبين في عالمك</div>
        <div class="rw-list" id="rw-players"></div>
        <div class="rw-foot"><button type="button" id="rw-auto">رجوع للتلقائي</button><span>الإصدار ${TYCOON_BUILD}</span></div>
      </div>`;
    document.body.appendChild(overlay);

    const q = (sel) => overlay.querySelector(sel);
    const nowEl = q('#rw-now');
    const worldsEl = q('#rw-worlds');
    const playersEl = q('#rw-players');
    const codeEl = q('#rw-code');
    let timer = null;

    async function refresh() {
      const ids = Array.from({ length: WORLD_LIST_SIZE }, (_, i) => `world_${i + 1}`);
      const [cur, ...others] = await Promise.all([fetchWorldPlayers(activeWorldId), ...ids.map((id) => fetchWorldPlayers(id))]);
      const count = 1 + (cur ? cur.active : 0);
      nowEl.innerHTML = `أنت في: <b>${escapeHtml(activeWorldLabel)}</b> — ${count}/${WORLD_MAX_PLAYERS}${netBad.size ? ' ⚠️ فيه مشكلة في الاتصال' : ''}`;
      worldsEl.innerHTML = others
        .map((info, i) => {
          const id = ids[i];
          const here = id === activeWorldId;
          const n = info ? info.active + (here ? 1 : 0) : 0;
          const full = n >= WORLD_MAX_PLAYERS;
          const label = here ? 'أنت هنا' : full ? 'ممتلئ' : 'ادخل';
          return `<div class="rw-row${here ? ' here' : ''}"><span>${escapeHtml(worldLabelOf(id))}</span><span class="rw-n">${info ? `${n}/${WORLD_MAX_PLAYERS}` : '؟'}</span><button type="button" data-join="${id}"${here || full ? ' disabled' : ''}>${label}</button></div>`;
        })
        .join('');
      const shown = cur ? cur.list.filter((p) => p.isMe || p.age < 120000) : [];
      playersEl.innerHTML = shown.length
        ? shown
            .map((p) => {
              const live = p.isMe || p.age < STALE_PLAYER_MS;
              const status = live ? '🟢 نشط' : `⚪ متأخر ${Math.round(p.age / 1000)}ث`;
              const action = p.isMe
                ? '<button type="button" data-home="1">🏠 بيتي</button>'
                : live && remotePeers.has(p.id)
                  ? `<button type="button" data-visit="${escapeHtml(p.id)}">🏃 روح لبيته</button>`
                  : '';
              return `<div class="rw-row"><span>${escapeHtml(p.name)}${p.isMe ? ' (أنت)' : ''}</span><span class="rw-n">${status}</span>${action}</div>`;
            })
            .join('')
        : '<div class="rw-empty">مفيش لاعبين تانيين دلوقتي</div>';
    }

    function open() {
      overlay.classList.add('open');
      refresh();
      clearInterval(timer);
      timer = setInterval(refresh, 4000);
    }

    function close() {
      overlay.classList.remove('open');
      clearInterval(timer);
    }

    worldsEl.addEventListener('click', async (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-join]') : null;
      if (!btn || btn.disabled) return;
      await joinWorld(btn.getAttribute('data-join'));
      refresh();
    });
    playersEl.addEventListener('click', (e) => {
      const visit = e.target && e.target.closest ? e.target.closest('[data-visit]') : null;
      const home = e.target && e.target.closest ? e.target.closest('[data-home]') : null;
      if (visit) {
        teleportToPeer(visit.getAttribute('data-visit'));
        close();
      } else if (home) {
        teleportHome();
        close();
      }
    });
    q('#rw-join').addEventListener('click', async () => {
      const code = String(codeEl.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (code.length < 3) {
        onToast?.('اكتب كود من 3 حروف أو أرقام على الأقل');
        return;
      }
      codeEl.value = code;
      await joinWorld(`room_${code}`);
      refresh();
    });
    q('#rw-dice').addEventListener('click', () => {
      const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
      let code = '';
      for (let i = 0; i < 5; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
      codeEl.value = code;
    });
    q('#rw-auto').addEventListener('click', async () => {
      const id = await pickAutoWorld();
      await joinWorld(id, 'auto');
      saveWorldChoice('auto');
      refresh();
    });
    q('#rw-close').addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    pill.addEventListener('click', open);
  }

  async function allocateWorldSlot() {
    updateWorldHeaderUI(1);
    if (!FIREBASE_DB_URL.startsWith('https://')) return;
    switching = true; // اختيار العالم من الواجهة يستنى لحد ما الدخول الأول يخلص
    try {
      let chosen = null;
      const saved = readWorldChoice();
      if (saved !== 'auto' && isValidWorldId(saved)) {
        const info = await fetchWorldPlayers(saved);
        if (!info || info.active < WORLD_MAX_PLAYERS) chosen = saved; // لو القراءة فشلت مانغيّرش غرفته
        else onToast?.('العالم اللي اخترته قبل كده ممتلئ، دخلتك عالم تاني');
      }
      if (!chosen) chosen = await pickAutoWorld();
      if (frozen) return;
      setActiveWorld(chosen);
      voice.onWorldChanged(chosen);
      await claimSlotFor(chosen);
      await sendWorldHeartbeat(getPlayerPos?.());
      worldReady = true;
      await syncWorldPlayers();
      await chatUI.sync();
    } catch (_) {
      markNet('players-read', false, 0);
      worldReady = true;
    } finally {
      switching = false;
    }
  }

  function getCurrentPart() {
    return PARTS_DATA[partIndex] || PARTS_DATA[0];
  }

  function getCompletedFloorsCount() {
    return floorRuntime.filter((f) => f.completed).length;
  }

  function areAllFiveFloorsCompleted() {
    return floorRuntime.length > 0 && floorRuntime.every((f) => f.completed);
  }

  function getRebirthBonuses() {
    const tierIdx = Math.min(rebirthCount, REBIRTH_TIERS.length) - 1;
    if (tierIdx < 0) return { moneyMult: 1, speedMult: 1 };
    const t = REBIRTH_TIERS[tierIdx];
    return {
      moneyMult: t.permanentMoneyMult || 1,
      speedMult: t.permanentSpeedMult || 1,
    };
  }

  function updateRebirthButtonState() {
    const btn = document.getElementById('open-rebirth-btn');
    if (btn) btn.style.opacity = areAllFiveFloorsCompleted() || rebirthPortalActive ? '1' : '0.55';
  }

  function renderCodexModal() {
    const container = document.getElementById('codex-items-container');
    const progEl = document.getElementById('codex-progress');
    if (!container) return;
    const allMaterials = [];
    for (const part of PARTS_DATA) {
      for (const fl of part.floors) {
        for (const m of fl.materials) {
          if (!allMaterials.some((x) => x.id === m.id)) allMaterials.push(m);
        }
      }
    }
    if (progEl) progEl.textContent = `${discoveredMaterials.length} / ${allMaterials.length}`;
    container.innerHTML = allMaterials
      .map((m) => {
        const unlocked = discoveredMaterials.includes(m.id);
        const note = CHEMICAL_CODEX_NOTES[m.id] || 'مركب كيميائي ضمن سلاسل الإنتاج والتجارب.';
        return `
          <div style="padding:10px;margin-bottom:8px;border-radius:12px;border:1px solid ${
            unlocked ? 'rgba(74,222,128,0.4)' : 'rgba(148,163,184,0.2)'
          };background:${unlocked ? 'rgba(22,163,74,0.12)' : 'rgba(30,41,59,0.5)'};">
            <div style="display:flex;justify-content:space-between;font-weight:bold;">
              <span>${unlocked ? `${m.name} (${m.formula})` : '??? مادة غير مكتشفة'}</span>
              <span style="color:#fde047;">${unlocked ? formatPriceText(m.baseValue) : 'مغلق'}</span>
            </div>
            <p style="margin:6px 0 0;font-size:0.8rem;color:#cbd5e1;">${unlocked ? note : 'شغّل الآلات لاكتشاف المادة.'}</p>
          </div>`;
      })
      .join('');
  }

  function recordMaterialDiscovery(mat) {
    if (!mat || !mat.id || discoveredMaterials.includes(mat.id)) return;
    discoveredMaterials.push(mat.id);
    if (!isRestoringSave) onToast?.(`✨ اكتشاف مادة جديدة: ${mat.name} (${mat.formula})`);
    renderCodexModal();
  }

  function renderShopModal() {
    const container = document.getElementById('shop-items-container');
    if (!container) return;
    container.innerHTML = OUTFIT_SHOP_ITEMS.map((item) => {
      const owned = ownedOutfits.includes(item.id);
      const equipped = equippedOutfitId === item.id;
      const swatchColor = `#${item.colorHex.toString(16).padStart(6, '0')}`;
      let btnLabel = `شراء (${formatPriceText(item.price)})`;
      if (equipped) btnLabel = 'مرتدى حالياً ✓';
      else if (owned) btnLabel = 'ارتداء';
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:10px;margin-bottom:8px;border-radius:12px;background:rgba(30,41,59,0.65);border:1px solid rgba(255,255,255,0.12);">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="width:22px;height:22px;border-radius:50%;background:${swatchColor};border:2px solid #fff;display:inline-block;"></span>
            <div>
              <div style="font-weight:bold;">${item.name}</div>
              <div style="font-size:0.75rem;color:#94a3b8;">${item.badge}</div>
            </div>
          </div>
          <button type="button" data-outfit-id="${item.id}" style="padding:7px 12px;border-radius:10px;border:none;cursor:pointer;font-weight:bold;background:${
            equipped ? '#16a34a' : owned ? '#0284c7' : '#7c4dff'
          };color:#fff;">${btnLabel}</button>
        </div>`;
    }).join('');

    container.querySelectorAll('button[data-outfit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-outfit-id');
        const item = getOutfitById(id);
        if (ownedOutfits.includes(id)) {
          equippedOutfitId = id;
          coatEquipped = true;
          applyEquippedOutfitVisual();
          saveNow();
          renderShopModal();
          onToast?.(`تم ارتداء: ${item.name}`);
        } else if (money >= item.price) {
          money -= item.price;
          ownedOutfits.push(id);
          equippedOutfitId = id; 
          coatOwned = true;
          coatEquipped = true;
          applyEquippedOutfitVisual();
          refreshHud();
          saveNow();
  onToast?.(`تم شراء وارتداء: ${item.name}`);
        } else {
          showNeedMoney(item.price, item.name);
        }
      });
    });
  }

  function renderRebirthModal() {
    const container = document.getElementById('rebirth-summary-container');
    if (!container) return;
    const doneFloors = getCompletedFloorsCount();
    const totalFloors = floorRuntime.length || 5;
    if (!areAllFiveFloorsCompleted() && !rebirthPortalActive) {
      container.innerHTML = `<div style="padding:14px;border-radius:12px;background:rgba(245,158,11,0.12);border:1px solid rgba(251,191,36,0.4);">🔒 الـ Rebirth مقفول — المكتمل: <b>${doneFloors}/${totalFloors}</b> أدوار</div>`;
      return;
    }
    container.innerHTML = `<button id="confirm-rebirth-btn" type="button" style="width:100%;padding:10px;border-radius:12px;border:none;background:#7c4dff;color:#fff;font-weight:bold;cursor:pointer;">تأكيد تنفيذ Rebirth الآن ♻️</button>`;
    document.getElementById('confirm-rebirth-btn')?.addEventListener('click', () => {
      document.getElementById('rebirth-modal')?.classList.remove('open');
      triggerRebirth();
    });
  }

  document.getElementById('open-codex-btn')?.addEventListener('click', () => {
    renderCodexModal();
    document.getElementById('codex-modal')?.classList.add('open');
  });

  document.getElementById('open-rebirth-btn')?.addEventListener('click', () => {
    if (!areAllFiveFloorsCompleted() && !rebirthPortalActive) {
      onToast?.(`الـ Rebirth يتفتح بعد إنهاء الـ 5 أدوار (${getCompletedFloorsCount()}/${floorRuntime.length || 5})`);
      return;
    }
    renderRebirthModal();
    document.getElementById('rebirth-modal')?.classList.add('open');
  });

  function refreshHud() {
    const part = getCurrentPart();
    if (partBadge) partBadge.textContent = `P${part.partNumber}${rebirthCount > 0 ? `·R${rebirthCount}` : ''}`;
    if (moneyText) moneyText.textContent = cash(money);
    if (rateText) rateText.textContent = `(+${cash(incomePerSec)}/ث)`;
    updateRebirthButtonState();
  }

  function updateWorldLeaderboardUI(playerStateRef = null) {
    const firstNameEl = document.getElementById('lb-first-name');
    const firstMoneyEl = document.getElementById('lb-first-money');
    const listEl = document.getElementById('lb-players-list');
    const myPosEl = document.getElementById('lb-my-pos');
    const myMoneyEl = document.getElementById('lb-my-money');

    const livePeers = Array.from(remotePeers.values()).map((p, idx) => ({
      id: p.id || `peer_${idx}`,
      name: p.name || 'لاعب',
      part: p.part || 1,
      money: Number(p.money) || 0,
      isMe: false,
    }));

    const entries = [
      { id: 'me', name: safePlayerName(), part: getCurrentPart().partNumber, money, isMe: true },
      ...livePeers,
    ]
      .slice(0, WORLD_MAX_PLAYERS)
      .sort((a, b) => (b.money || 0) - (a.money || 0));

    if (entries[0] && firstNameEl) firstNameEl.textContent = entries[0].name;
    if (entries[0] && firstMoneyEl) firstMoneyEl.textContent = cash(entries[0].money);

    const myIdx = entries.findIndex((e) => e.isMe);
    if (myPosEl) myPosEl.textContent = `#${myIdx >= 0 ? myIdx + 1 : 1}`;
    if (myMoneyEl) myMoneyEl.textContent = cash(money);

    if (listEl) {
      listEl.innerHTML = entries
        .map(
          (row, idx) =>
            `<div class="lb-row ${row.isMe ? 'is-me' : ''}"><span>#${idx + 1} ${escapeHtml(row.name)}</span><span>${cash(row.money)}</span></div>`
        )
        .join('');
    }

    const mmCanvas = document.getElementById('minimap-canvas');
    const pPos = playerStateRef || getPlayerPos?.();
    if (mmCanvas && pPos) {
      const ctx = mmCanvas.getContext('2d');
      const w = mmCanvas.width;
      const h = mmCanvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
      ctx.fillRect(0, 0, w, h);
      const scale = 0.6;
      const toMapX = (wx) => Math.max(8, Math.min(w - 8, w / 2 + wx * scale));
      const toMapY = (wz) => Math.max(8, Math.min(h - 8, h / 2 + wz * scale));

      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(toMapX(0) - 5, toMapY(0) - 5, 10, 10);

      for (const peer of remotePeers.values()) {
        const off = plotOffsetFor(peer.slot);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.55)';
        ctx.fillRect(toMapX(off.x) - 5, toMapY(off.z) - 5, 10, 10);
        if (!peer.pos) continue;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(toMapX(off.x + peer.pos.x), toMapY(off.z + peer.pos.z), 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(toMapX(pPos.x), toMapY(pPos.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function saveProgress() {
    if (frozen) return;
    const pPos = getPlayerPos?.();
    store.write({
      layout: SAVE_LAYOUT_VERSION,
      partIndex,
      money,
      rebirthCount,
      coatOwned,
      coatEquipped,
      equippedOutfitId,
      ownedOutfits,
      discoveredMaterials,
      floorSteps: floorRuntime.map((f) => f.stepIndex),
      playerPos: pPos ? { x: pPos.x, y: pPos.y, z: pPos.z } : null,
    });
  }

  // بعد عملية مهمة (شراء / Rebirth): على الجهاز فورًا وعلى السحابة على طول
  function saveNow() {
    saveProgress();
    store.flush();
  }

  function prepareSave(data) {
    if (!data) return null;
    if (data.layout === SAVE_LAYOUT_VERSION) return data;
    return { ...data, floorSteps: migrateSavedFloorSteps(data), layout: SAVE_LAYOUT_VERSION };
  }

  function showNeedMoney(cost, label) {
    if (buyCooldown > 0) return;
    buyCooldown = 1.4;
    onToast?.(`محتاج ${formatPriceText(cost)} لـ ${label} (معاك ${cash(money)})`);
  }

  let worldGroup = new THREE.Group();
  scene.add(worldGroup);

  function createBuyPad(pos, colorHex = 0x4ade80, labelText = '') {
    const group = new THREE.Group();
    group.position.copy(pos);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.94, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(0.58, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.055;
    group.add(ring, fill);
    if (labelText) {
      const sprite = makeTextSprite(labelText);
      sprite.position.set(0, 1.38, 0);
      group.add(sprite);
    }
    worldGroup.add(group); // نضيفها داخل worldGroup عشان تتنضف وتظهر بانتظام في كل دور
    return { group, ring };
  }

  const shopBoothGroup = new THREE.Group();
  shopBoothGroup.position.copy(SHOP_CIRCLE_POS);
  const shopRing = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.45, 36),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
  );
  shopRing.rotation.x = -Math.PI / 2;
  shopRing.position.y = 0.04;
  const shopLabel = makeTextSprite('👕 محل الملابس (قف على الدايرة)', 'rgba(8, 47, 73, 0.9)', '#bae6fd');
  shopLabel.position.set(0, 1.65, 0);
  shopBoothGroup.add(shopRing, shopLabel);
  scene.add(shopBoothGroup);

  const rebirthGroup = new THREE.Group();
  rebirthGroup.position.set(0, 0, 0);
  rebirthGroup.visible = false;
  const outerVortex = new THREE.Mesh(
    new THREE.TorusGeometry(2.1, 0.16, 16, 48),
    new THREE.MeshStandardMaterial({ color: 0xc084fc, emissive: 0x7e22ce, emissiveIntensity: 0.65 })
  );
  outerVortex.position.y = 2.1;
  rebirthGroup.add(outerVortex);
  scene.add(rebirthGroup);

  let floorRuntime = [];
  let activePad = null;
  let drops = [];
  let spawnTimer = 0;
  let shopModalAutoOpened = false;
  let buildAnimators = [];
  let roadGroup = null;
  let greeneryGroup = null;
  let truckRuntime = null;

  function clearWorld() {
    for (const d of drops) scene.remove(d.mesh);
    drops = [];
    activePad = null;
    promptEl.style.display = 'none';
    rebirthPortalActive = false;
    rebirthTriggered = false;
    rebirthGroup.visible = false;
    scene.remove(worldGroup);
    worldGroup = new THREE.Group();
    scene.add(worldGroup);
    floorRuntime = [];
    buildAnimators = [];
    roadGroup = null;
    greeneryGroup = null;
    truckRuntime = null;
  }

  function ensureRoad() {
    if (roadGroup) return;
    roadGroup = createRoadGroup();
    worldGroup.add(roadGroup);
  }

  function ensureGreenery() {
    if (greeneryGroup) return;
    greeneryGroup = createGreeneryGroup();
    worldGroup.add(greeneryGroup);
  }

  function ensureTruck() {
    if (truckRuntime) return;
    ensureRoad();
    const g = createTruckGroup();
    g.position.set(0, 0.1, -9);
    worldGroup.add(g);
    truckRuntime = { group: g, phase: 'wait', t: 0 };
  }

  function updateTruck(dt) {
    const tr = truckRuntime;
    if (!tr) return;
    const g = tr.group;
    if (tr.phase === 'out') {
      g.position.z -= 6.5 * dt;
      if (g.position.z <= -40) {
        g.position.z = -40;
        tr.phase = 'turn1';
        tr.t = 0;
      }
    } else if (tr.phase === 'turn1') {
      tr.t += dt;
      g.rotation.y = Math.PI * Math.min(1, tr.t / 1.2);
      if (tr.t >= 1.2) tr.phase = 'back';
    } else if (tr.phase === 'back') {
      g.position.z += 7 * dt;
      if (g.position.z >= -9) {
        g.position.z = -9;
        tr.phase = 'turn2';
        tr.t = 0;
      }
    } else if (tr.phase === 'turn2') {
      tr.t += dt;
      g.rotation.y = Math.PI * (1 - Math.min(1, tr.t / 1.2));
      if (tr.t >= 1.2) {
        tr.phase = 'wait';
        tr.t = 0;
      }
    } else {
      tr.t += dt;
      if (tr.t >= 3) tr.phase = 'out';
    }
  }

  function buildFloorStructure(floorData, floorIdx) {
    const yBase = floorIdx * FLOOR_HEIGHT;
    const fGroup = new THREE.Group();
    fGroup.position.set(0, yBase, 0);
    worldGroup.add(fGroup);

    // أرضية الدور
    const floorSlab = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.36, 9),
      new THREE.MeshStandardMaterial({ color: floorIdx % 2 === 0 ? 0xe2e8f0 : 0xcbd5e1, roughness: 0.72 })
    );
    floorSlab.position.set(0, -0.18, 0);
    floorSlab.receiveShadow = true;
    fGroup.add(floorSlab);

    // السير
    const beltX = BELT_BASE_X - (floorIdx % 2 === 0 ? 0 : 1.1);
    const beltBed = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.22, BELT_LENGTH),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    beltBed.position.set(beltX, 0.14, BELT_BASE_Z);
    fGroup.add(beltBed);

    const machineMeshes = [];
    const colliders = [];

    floorData.machines.forEach((m, mIdx) => {
      const mGroup = new THREE.Group();
      const mz = BELT_BASE_Z + m.zOffset;
      mGroup.position.set(beltX, 0.14, mz);
      mGroup.visible = false;

      const hood = new THREE.Mesh(
        new THREE.BoxGeometry(1.34, 1.25, 0.5),
        new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.32 })
      );
      hood.position.y = 0.62;
      const mLabel = makeTextSprite(`${m.name} (×${m.mult})`, 'rgba(15, 23, 42, 0.88)', '#e0f2fe');
      mLabel.position.set((mIdx % 2 === 0 ? -1 : 1) * 0.45, 1.6 + (mIdx % 3) * 0.42, 0);
      mLabel.scale.set(1.75, 0.42, 1);
      mGroup.add(hood, mLabel);
      fGroup.add(mGroup);

      const entry = {
        data: m,
        mesh: mGroup,
        unlocked: false,
        box: {
          minX: beltX - 0.68,
          maxX: beltX + 0.68,
          minZ: mz - 0.27,
          maxZ: mz + 0.27,
          yMin: yBase,
          yMax: yBase + 1.4,
          activeWhen: () => entry.unlocked,
        },
      };
      machineMeshes.push(entry);
      colliders.push(entry.box);
    });

    // حيطان + واجهة زجاج شفاف كاملة بتصادم حقيقي + باب دخول في الدور الأول فقط
    const wallGroup = new THREE.Group();
    wallGroup.visible = false;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.18,
    });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(11, 2.8, 0.24), wallMat);
    backWall.position.set(0, 1.4, -4.35);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8, 8.8), wallMat);
    leftWall.position.set(-5.35, 1.4, 0);
    // السور الأيمن بيقف عند z=2.25، والمدخل اللي جاي من السلم (2.25 → 4.18) مفتوح بإطار باب
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8, 6.65), wallMat);
    rightWall.position.set(5.35, 1.4, -1.075);
    wallGroup.add(backWall, leftWall, rightWall);

    const sidePostN = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.5, 0.2), frameMat);
    sidePostN.position.set(5.35, 1.25, 2.25);
    const sidePostS = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.5, 0.2), frameMat);
    sidePostS.position.set(5.35, 1.25, 4.2);
    const sideLintel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.4, 2.15), frameMat);
    sideLintel.position.set(5.35, 2.6, 3.225);
    const sideMat = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.03, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.5, roughness: 0.6 })
    );
    sideMat.position.set(4.9, 0.016, 3.2);
    wallGroup.add(sidePostN, sidePostS, sideLintel, sideMat);

    // تصادم الحيطان الخلفية والجانبية
    colliders.push(
      { minX: -5.52, maxX: 5.52, minZ: -4.52, maxZ: -4.18, yMin: yBase, yMax: yBase + 2.8, activeWhen: () => wallGroup.visible },
      { minX: -5.52, maxX: -5.18, minZ: -4.45, maxZ: 4.45, yMin: yBase, yMax: yBase + 2.8, activeWhen: () => wallGroup.visible },
      { minX: 5.18, maxX: 5.52, minZ: -4.45, maxZ: 2.25, yMin: yBase, yMax: yBase + 2.8, activeWhen: () => wallGroup.visible }
    );

    if (floorIdx === 0) {
      // الدور الأول: زجاج شفاف يمين ويسار + باب دخول في المنتصف
      const frontGlassLeft = new THREE.Mesh(new THREE.BoxGeometry(4.3, 2.8, 0.14), glassMat);
      frontGlassLeft.position.set(-3.2, 1.4, 4.35);
      const frontGlassRight = new THREE.Mesh(new THREE.BoxGeometry(4.3, 2.8, 0.14), glassMat);
      frontGlassRight.position.set(3.2, 1.4, 4.35);

      const doorTop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.5, 0.2), frameMat);
      doorTop.position.set(0, 2.55, 4.35);
      const doorLeftPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 0.22), frameMat);
      doorLeftPost.position.set(-1.05, 1.2, 4.35);
      const doorRightPost = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.4, 0.22), frameMat);
      doorRightPost.position.set(1.05, 1.2, 4.35);

      wallGroup.add(frontGlassLeft, frontGlassRight, doorTop, doorLeftPost, doorRightPost);
// تصادم الزجاج الأمامي مع ترك فتحة الباب في المنتصف (-1.05 إلى +1.05) مفتوحة للدخول
      colliders.push(
        { minX: -5.45, maxX: -1.05, minZ: 4.18, maxZ: 4.52, yMin: yBase, yMax: yBase + 2.8, activeWhen: () => wallGroup.visible },
        { minX: 1.05, maxX: 5.45, minZ: 4.18, maxZ: 4.52, yMin: yBase, yMax: yBase + 2.8, activeWhen: () => wallGroup.visible }
      );
    } else {
      // الأدوار العليا: واجهة زجاج شفاف كاملة بتصادم كامل (ممنوع الاختراق)
      const fullFrontGlass = new THREE.Mesh(new THREE.BoxGeometry(10.8, 2.8, 0.14), glassMat);
      fullFrontGlass.position.set(0, 1.4, 4.35);
      wallGroup.add(fullFrontGlass);

      colliders.push({
        minX: -5.45,
        maxX: 5.45,
        minZ: 4.18,
        maxZ: 4.52,
        yMin: yBase,
        yMax: yBase + 2.8,
        activeWhen: () => wallGroup.visible,
      });
    }

    fGroup.add(wallGroup);

    // سلم خارجي حقيقي زي سلم العماير (قلبتين متوازيتين + بسطة دوران في النص)
    let stairsGroup = null;
    if (floorIdx < 4) {
      stairsGroup = new THREE.Group();
      stairsGroup.visible = false;
      const stepMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 });
      const landingMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 });
      const halfH = FLOOR_HEIGHT / 2;
      const stepsPerFlight = 7;

      // القلبه الأولى (flight1): تطلع من الجنوب للشمال لنصف ارتفاع الدور
      for (let s = 0; s < stepsPerFlight; s++) {
        const t = (s + 0.5) / stepsPerFlight;
        const h = ((s + 1) / stepsPerFlight) * halfH;
        const sz = STAIR_Z_START + (STAIR_Z_LANDING - STAIR_Z_START) * t;
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 0.7), stepMat);
        step.position.set(STAIR_FLIGHT1_X, h - 0.12, sz);
        step.castShadow = true;
        step.receiveShadow = true;
        stairsGroup.add(step);
      }

      // بسطة الدوران (landing) في الشمال: توصل القلبتين ببعض عشان تلف وتطلع
      const midLanding = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.28, 2.0), landingMat);
      midLanding.position.set((STAIR_FLIGHT1_X + STAIR_FLIGHT2_X) / 2, halfH - 0.14, STAIR_Z_LANDING - 0.8);
      midLanding.castShadow = true;
      midLanding.receiveShadow = true;
      stairsGroup.add(midLanding);

      // القلبه التانية (flight2): ترجع من الشمال للجنوب لنهاية الدور (الدور الأعلى)
      for (let s = 0; s < stepsPerFlight; s++) {
        const t = (s + 0.5) / stepsPerFlight;
        const h = halfH + ((s + 1) / stepsPerFlight) * halfH;
        const sz = STAIR_Z_LANDING + (STAIR_Z_START - STAIR_Z_LANDING) * t;
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 0.7), stepMat);
        step.position.set(STAIR_FLIGHT2_X, h - 0.12, sz);
        step.castShadow = true;
        step.receiveShadow = true;
        stairsGroup.add(step);
      }

      // بسطة علوية (bridge) تدخّلك من نهاية القلبه التانية إلى الدور الأعلى
      const topBridge = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.28, 1.9), landingMat);
      topBridge.position.set((STAIR_FLIGHT2_X + 5.2) / 2, FLOOR_HEIGHT - 0.14, 3.2);
      stairsGroup.add(topBridge);

      fGroup.add(stairsGroup);
    }

    // ===== أثاث المعمل: بيملّي نص الدور اللي كان فاضي، وبيتبني بالفلوس =====
    const accent = floorData.machines[0]?.color ?? 0x38bdf8;
    const palette = FLOOR_PALETTES[floorIdx % FLOOR_PALETTES.length];
    const lights = createLabLights(accent, floorIdx < 4);
    const shelves = createLabShelves(accent, palette);
    const bench = createLabBench(accent, palette);
    const atom = createAtomModel(accent);
    const trophy = floorData.hasTrophy ? createTrophyModel() : null;
    for (const b of [lights, shelves, bench, atom, trophy]) {
      if (!b) continue;
      b.group.visible = false;
      fGroup.add(b.group);
      for (const box of b.boxes) {
        colliders.push({
          minX: box.minX,
          maxX: box.maxX,
          minZ: box.minZ,
          maxZ: box.maxZ,
          yMin: yBase,
          yMax: yBase + box.h,
          activeWhen: () => b.group.visible,
        });
      }
      if (b.animate) buildAnimators.push({ group: b.group, tick: b.animate });
    }

    const steps = [];
    let zCursor = -2.0;
    const nextPadPos = () => {
      const p = new THREE.Vector3(beltX - 1.55, yBase, zCursor);
      zCursor += 0.95;
      if (zCursor > 2.1) zCursor = -2.0;
      return p;
    };

    for (const mEntry of machineMeshes) {
      steps.push({
        label: mEntry.data.name,
        cost: mEntry.data.cost,
        padText: `${mEntry.data.name} — ${formatPriceText(mEntry.data.cost)}`,
        pos: nextPadPos(),
        color: mEntry.data.color,
        onBuy: () => {
          mEntry.unlocked = true;
          mEntry.mesh.visible = true;
        },
      });
    }

    steps.push({
      label: 'إضاءة المعمل',
      cost: floorData.extras.lightCost,
      padText: `إضاءة المعمل — ${formatPriceText(floorData.extras.lightCost)}`,
      pos: new THREE.Vector3(-1.5, yBase, -2.6),
      color: 0xfde047,
      onBuy: () => {
        lights.group.visible = true;
        if (!isRestoringSave) onToast?.('تم تركيب إضاءة المعمل!');
      },
    });
    steps.push({
      label: 'رفوف ومخزن المواد',
      cost: floorData.extras.cratesCost,
      padText: `رفوف ومخزن المواد — ${formatPriceText(floorData.extras.cratesCost)}`,
      pos: new THREE.Vector3(-1.5, yBase, -1.4),
      color: 0xd97706,
      onBuy: () => {
        shelves.group.visible = true;
        if (!isRestoringSave) onToast?.('تم تركيب رفوف الكيماويات ومخزن المواد!');
      },
    });
    steps.push({
      label: 'طاولة التجارب ونموذج الذرة',
      cost: floorData.extras.shapesCost,
      padText: `طاولة التجارب — ${formatPriceText(floorData.extras.shapesCost)}`,
      pos: new THREE.Vector3(-1.5, yBase, -0.2),
      color: 0x0284c7,
      onBuy: () => {
        bench.group.visible = true;
        atom.group.visible = true;
        if (!isRestoringSave) onToast?.('تم بناء طاولة التجارب ونموذج الذرة!');
      },
    });

    steps.push({
      label: floorIdx === 0 ? 'سور الدور الأول + الباب + الزجاج' : 'سور الدور + واجهة الزجاج الشفاف',
      cost: floorData.extras.wallCost,
      padText: floorIdx === 0
        ? `سور + باب + زجاج — ${formatPriceText(floorData.extras.wallCost)}`
        : `سور وزجاج شفاف — ${formatPriceText(floorData.extras.wallCost)}`,
      pos: new THREE.Vector3(-1.5, yBase, 1.6),
      color: 0x38bdf8,
      onBuy: () => {
        wallGroup.visible = true;
        if (!isRestoringSave) onToast?.(floorIdx === 0 ? 'تم بناء السور والباب والواجهة الزجاجية!' : 'تم بناء السور والواجهة الزجاجية الكاملة!');
      },
    });

    if (floorData.unlockExport) {
      steps.push({
        label: 'تمديد الشارع الخارجي',
        cost: floorData.roadCost,
        padText: `الشارع الخارجي — ${formatPriceText(floorData.roadCost)}`,
        pos: new THREE.Vector3(-1.5, yBase, -2.6),
        color: 0x475569,
        onBuy: () => {
          ensureRoad();
          if (!isRestoringSave) onToast?.('تم بناء الشارع ورا المصنع!');
        },
      });
      steps.push({
        label: 'الزرع والأشجار بالخارج',
        cost: floorData.greeneryCost,
        padText: `الزرع والأشجار — ${formatPriceText(floorData.greeneryCost)}`,
        pos: new THREE.Vector3(-1.5, yBase, -1.4),
        color: 0x16a34a,
        onBuy: () => {
          ensureGreenery();
          if (!isRestoringSave) onToast?.('تمت زراعة الأشجار على جنبين الشارع!');
        },
      });
      steps.push({
        label: 'عربية التصدير الكبيرة',
        cost: floorData.truckCost,
        padText: `عربية التصدير — ${formatPriceText(floorData.truckCost)}`,
        pos: new THREE.Vector3(-1.5, yBase, -0.2),
        color: 0x0284c7,
        onBuy: () => {
          ensureTruck();
          if (!isRestoringSave) onToast?.('عربية التصدير نزلت الشارع!');
        },
      });
    }

    if (trophy) {
      steps.push({
        label: 'درع قمة المصنع',
        cost: floorData.trophyCost,
        padText: `درع القمة — ${formatPriceText(floorData.trophyCost)}`,
        pos: new THREE.Vector3(-1.5, yBase, -1.0),
        color: 0xeab308,
        onBuy: () => {
          trophy.group.visible = true;
          if (!isRestoringSave) onToast?.('مبروك! قفلت الدور الخامس بنجاح!');
        },
      });
    }

    if (stairsGroup && floorData.extras.nextFloorCost > 0) {
      steps.push({
        label: `سلم الدور ${floorIdx + 2} (خارجي متعرج)`,
        cost: floorData.extras.nextFloorCost,
        padText: `سلم الدور ${floorIdx + 2} — ${formatPriceText(floorData.extras.nextFloorCost)}`,
        pos: new THREE.Vector3(4.2, yBase, 2.5),
        color: 0x16a34a,
        onBuy: () => {
          stairsGroup.visible = true;
          activateFloor(floorIdx + 1);
          if (!isRestoringSave) onToast?.(`تم بناء السلم الخارجي للدور ${floorIdx + 2}!`);
        },
      });
    }

    return {
      floorIdx,
      yBase,
      beltX,
      machineMeshes,
      colliders,
      steps,
      stepIndex: 0,
      completed: false,
      stairsReady: () => Boolean(stairsGroup?.visible),
    };
  }

  function setNextPadForFloor(fRuntime) {
    if (activePad?.group) {
      worldGroup.remove(activePad.group);
      activePad = null;
    }
    if (fRuntime.stepIndex >= fRuntime.steps.length) {
      fRuntime.completed = true;
      const nextFloor = floorRuntime.find((f) => !f.completed);
      if (nextFloor) {
        setNextPadForFloor(nextFloor);
      } else {
        checkAllFloorsCompleted();
      }
      return;
    }
    const currentStep = fRuntime.steps[fRuntime.stepIndex];
    activePad = createBuyPad(currentStep.pos, currentStep.color, currentStep.padText);
  }

  function activateFloor(idx) {
    const fRuntime = floorRuntime[idx];
    if (fRuntime && !activePad && !fRuntime.completed) {
      setNextPadForFloor(fRuntime);
    }
  }

  function checkAllFloorsCompleted() {
    if (areAllFiveFloorsCompleted() && !rebirthPortalActive) {
      rebirthPortalActive = true;
      rebirthGroup.visible = true;
      updateRebirthButtonState();
    }
  }

  function loadPart(newPartIdx, savedFloorSteps = null) {
    clearWorld();
    partIndex = Math.max(0, Math.min(PARTS_DATA.length - 1, newPartIdx));
    const partData = getCurrentPart();
    for (let i = 0; i < partData.floors.length; i++) {
      floorRuntime.push(buildFloorStructure(partData.floors[i], i));
    }
    if (Array.isArray(savedFloorSteps)) {
      isRestoringSave = true;
      for (let i = 0; i < floorRuntime.length; i++) {
        const fRuntime = floorRuntime[i];
        const target = Math.min(fRuntime.steps.length, Number(savedFloorSteps[i]) || 0);
        for (let s = 0; s < target; s++) {
          fRuntime.steps[s].onBuy();
          fRuntime.stepIndex += 1;
        }
        if (fRuntime.stepIndex >= fRuntime.steps.length) fRuntime.completed = true;
      }
      isRestoringSave = false;
    }
    const nextUnfinished = floorRuntime.findIndex((f) => !f.completed);
    if (nextUnfinished >= 0) {
      setNextPadForFloor(floorRuntime[nextUnfinished]);
    }
    refreshHud();
    onPartChange?.(partData);
  }

  function triggerRebirth() {
    if ((!areAllFiveFloorsCompleted() && !rebirthPortalActive) || rebirthTriggered) return;
    rebirthTriggered = true;
    if (partIndex < PARTS_DATA.length - 1) {
      rebirthCount = Math.min(REBIRTH_TIERS.length, rebirthCount + 1);
      money = 0;
      incomePerSec = 0;
      loadPart(partIndex + 1);
      setPlayerPos?.(0, 0, 2.2);
      saveNow();
    } else {
      rebirthTriggered = false;
      onToast?.('وصلت لآخر مرحلة — خلّصت اللعبة! 🎉');
    }
  }

  function updateDrops(dt) {
    const partData = getCurrentPart();
    const rb = getRebirthBonuses();
    const effSpawn = Math.max(0.25, partData.spawnInterval / rb.speedMult);
    const effSpeed = partData.beltSpeed * rb.speedMult;
    let totalRate = 0;

    for (const fRuntime of floorRuntime) {
      if (!fRuntime.machineMeshes.some((m) => m.unlocked)) continue;
      const floorData = partData.floors[fRuntime.floorIdx];
      let mult = (partData.moneyMultiplier || 1) * rb.moneyMult;
      for (const m of fRuntime.machineMeshes) if (m.unlocked) mult *= m.data.mult;
      const avg = floorData.materials.reduce((a, b) => a + b.baseValue, 0) / Math.max(1, floorData.materials.length);
      totalRate += (avg * mult) / effSpawn;
    }
    incomePerSec = totalRate;

    spawnTimer += dt;
    if (spawnTimer >= effSpawn) {
      spawnTimer = 0;
      for (const fRuntime of floorRuntime) {
        if (!fRuntime.machineMeshes.some((m) => m.unlocked)) continue;
        const floorData = partData.floors[fRuntime.floorIdx];
        const mat = floorData.materials[Math.floor(Math.random() * floorData.materials.length)];
        recordMaterialDiscovery(mat);
        const mesh = new THREE.Mesh(getDropGeometry(mat.shape, mat.scale), getDropMaterial(mat.color));
        const startZ = BELT_BASE_Z - BELT_HALF_LEN + 0.35;
        mesh.position.set(fRuntime.beltX, fRuntime.yBase + 0.42, startZ);
        scene.add(mesh);
        let mult = (partData.moneyMultiplier || 1) * rb.moneyMult;
        for (const m of fRuntime.machineMeshes) if (m.unlocked) mult *= m.data.mult;
        drops.push({ mesh, z: startZ, endZ: BELT_BASE_Z + BELT_HALF_LEN + 0.35, value: mat.baseValue * mult });
      }
    }

    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.z += effSpeed * dt;
      d.mesh.position.z = d.z;
      if (d.z >= d.endZ) {
        money += d.value;
        scene.remove(d.mesh);
        drops.splice(i, 1);
      }
    }
  }

  function updateInteractions(dt) {
    if (buyCooldown > 0) buyCooldown -= dt;
    const pPos = getPlayerPos?.();
    if (!pPos) return;

    const shopModal = document.getElementById('shop-modal');
    const sdx = pPos.x - SHOP_CIRCLE_POS.x;
    const sdz = pPos.z - SHOP_CIRCLE_POS.z;
    if (Math.abs(pPos.y) < 1.8 && sdx * sdx + sdz * sdz < 1.55 * 1.55) {
      if (!shopModalAutoOpened && shopModal) {
        shopModalAutoOpened = true;
        renderShopModal();
        shopModal.classList.add('open');
      }
    } else if (shopModalAutoOpened) {
      shopModalAutoOpened = false;
      shopModal?.classList.remove('open');
    }

    let nearPrompt = '';
    for (const fRuntime of floorRuntime) {
      if (fRuntime.completed || fRuntime.stepIndex >= fRuntime.steps.length) continue;
      const step = fRuntime.steps[fRuntime.stepIndex];
      const dx = pPos.x - step.pos.x;
      const dz = pPos.z - step.pos.z;
      const dy = Math.abs(pPos.y - step.pos.y);
      if (dy < 1.8 && dx * dx + dz * dz < 2.3 * 2.3) nearPrompt = step.padText;
      if (dy < 1.8 && dx * dx + dz * dz < 1.2 * 1.2) {
        if (money >= step.cost) {
          money -= step.cost;
          fRuntime.stepIndex += 1;
          step.onBuy();
          setNextPadForFloor(fRuntime);
          refreshHud();
          saveNow();
        } else {
          showNeedMoney(step.cost, step.label);
        }
        break;
      }
    }
promptEl.textContent = nearPrompt;
    promptEl.style.display = nearPrompt ? 'block' : 'none';
  }

  function resolveHorizontalCollisions(pos, radius = 0.42) {
    for (const fRuntime of floorRuntime) {
      for (const c of fRuntime.colliders) {
        if (!c.activeWhen() || pos.y < c.yMin - 0.25 || pos.y > c.yMax) continue;
        const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
        const dx = pos.x - cx;
        const dz = pos.z - cz;
        if (dx * dx + dz * dz < radius * radius) {
          const dist = Math.hypot(dx, dz) || 0.001;
          pos.x += (dx / dist) * (radius - dist + 0.02);
          pos.z += (dz / dist) * (radius - dist + 0.02);
        }
      }
    }
  }

  // حساب الارتفاع لأرضيات المصنع + قلبتين السلم + بسطة الدوران في النص
  function getGroundHeightAt(x, z, currentY = 0) {
    let bestY = 0;
    for (const fRuntime of floorRuntime) {
      if (Math.abs(x) <= 5.5 && Math.abs(z) <= 4.5 && fRuntime.yBase > 0 && currentY >= fRuntime.yBase - 0.55) {
        bestY = Math.max(bestY, fRuntime.yBase);
      }

      if (!fRuntime.stairsReady()) continue;
      const halfH = FLOOR_HEIGHT / 2;

      // القلبه الأولى (flight1): جنوب → شمال
      if (Math.abs(x - STAIR_FLIGHT1_X) <= 1.1 && z >= STAIR_Z_LANDING - 0.3 && z <= STAIR_Z_START + 0.4) {
        const p = Math.max(0, Math.min(1, (STAIR_Z_START - z) / (STAIR_Z_START - STAIR_Z_LANDING)));
        const rampY = fRuntime.yBase + p * halfH;
        if (currentY + 1.9 >= rampY) bestY = Math.max(bestY, rampY);
      }

      // بسطة الدوران (landing) في الشمال
      if (x >= STAIR_FLIGHT1_X - 1.2 && x <= STAIR_FLIGHT2_X + 1.2 && z >= STAIR_Z_LANDING - 1.9 && z <= STAIR_Z_LANDING + 0.3) {
        const landY = fRuntime.yBase + halfH;
        if (currentY + 1.9 >= landY) bestY = Math.max(bestY, landY);
      }

      // القلبه التانية (flight2): شمال → جنوب
      if (Math.abs(x - STAIR_FLIGHT2_X) <= 1.1 && z >= STAIR_Z_LANDING - 0.3 && z <= STAIR_Z_START + 0.4) {
        const p = Math.max(0, Math.min(1, (z - STAIR_Z_LANDING) / (STAIR_Z_START - STAIR_Z_LANDING)));
        const rampY = fRuntime.yBase + halfH + p * halfH;
        if (currentY + 1.9 >= rampY) bestY = Math.max(bestY, rampY);
      }

      // البسطة العلوية اللي تدخّلك الدور الأعلى
      if (x >= 5.0 && x <= STAIR_FLIGHT2_X + 1.2 && z >= 2.2 && z <= 4.3) {
        const topY = fRuntime.yBase + FLOOR_HEIGHT;
        if (currentY + 1.9 >= topY) bestY = Math.max(bestY, topY);
      }
    }
    return bestY;
  }

  function update(dt, playerStateRef = null) {
    if (playerStateRef) lastPlayerState = playerStateRef;
    if (frozen) return;
    const safeDt = Math.min(0.05, dt || 0);
    updateDrops(safeDt);
    updateInteractions(safeDt);

    const pPos = playerStateRef || getPlayerPos?.();
    if (rebirthGroup.visible) outerVortex.rotation.z += 1.6 * safeDt;

    for (const a of buildAnimators) {
      if (a.group.visible) a.tick(safeDt);
    }
    updateTruck(safeDt);

    const follow = Math.min(1, safeDt * 5);
    for (const av of remoteAvatarMeshes.values()) {
      if (av.target) av.group.position.lerp(av.target, follow);
      if (typeof av.targetAngle === 'number') {
        const cur = av.group.rotation.y;
        const diff = Math.atan2(Math.sin(av.targetAngle - cur), Math.cos(av.targetAngle - cur));
        av.group.rotation.y = cur + diff * follow;
      }
    }

    saveTimer += safeDt;
    if (saveTimer >= 2.0) {
      saveTimer = 0;
      saveProgress();
    }

    refreshHud();
    leaderboard.update(safeDt, money, getCurrentPart().partNumber);
    lbUiTimer += safeDt;
    if (lbUiTimer >= 0.35) {
      lbUiTimer = 0;
      updateWorldLeaderboardUI(pPos);
    }
  }

  const saved = prepareSave(initialSave);
  if (saved) {
    money = Number(saved.money) || 0;
    rebirthCount = Number(saved.rebirthCount) || 0;
    if (Array.isArray(saved.ownedOutfits)) ownedOutfits = [...new Set(saved.ownedOutfits)];
    if (saved.equippedOutfitId) equippedOutfitId = saved.equippedOutfitId;
    if (Array.isArray(saved.discoveredMaterials)) discoveredMaterials = [...new Set(saved.discoveredMaterials)];
    loadPart(Number(saved.partIndex) || 0, saved.floorSteps);
    coatOwned = Boolean(saved.coatOwned);
    coatEquipped = Boolean(saved.coatEquipped);
    applyEquippedOutfitVisual();
    if (saved.playerPos) setPlayerPos?.(saved.playerPos.x, saved.playerPos.y, saved.playerPos.z);
  } else {
    loadPart(0);
  }

  // الشبكة على مؤقت مستقل عن الرسم، عشان اللاعب مايختفيش لمجرد إنه بص على إشعار
  let lastPlayerState = null;
  function netTick() {
    if (frozen || !worldReady) return;
    sendWorldHeartbeat(lastPlayerState || getPlayerPos?.());
    syncWorldPlayers();
    chatUI.sync();
    refreshFactorySign();
  }
  const netTimer = setInterval(netTick, HEARTBEAT_MS);
  cloudTimer = setInterval(() => {
    if (frozen) return;
    store.flush();
  }, CLOUD_SAVE_MS);

  function removeSelfFromWorld(keepalive = true) {
    if (!FIREBASE_DB_URL.startsWith('https://') || !worldReady) return;
    deletePlayerNode(activeWorldId, peerId, keepalive, account.cachedToken?.() || '');
  }
  window.addEventListener('pagehide', () => {
    saveProgress();
    store.flushOnExit();
    removeSelfFromWorld();
  });
  document.addEventListener('visibilitychange', () => {
    if (frozen) return;
    if (document.hidden) {
      saveProgress();
      store.flush();
    } else {
      store.flush();
      netTick();
    }
  });
  window.addEventListener('online', () => {
    store.flush();
    netTick();
  });

  // إيقاف نهائي للجلسة دي: مفيش حفظ ولا نبضات ولا صوت
  function freeze() {
    if (frozen) return;
    removeSelfFromWorld(false);
    frozen = true;
    store.freeze();
    clearInterval(netTimer);
    clearInterval(cloudTimer);
    voice.leave({ silent: true });
    clearRemoteWorldState();
  }

  initWorldPickerUI();
  console.info('[madar-tycoon] build', TYCOON_BUILD);
  setTimeout(() => {
    try {
      if (!remotePeers.size && !sessionStorage.getItem('madar_world_hint')) {
        sessionStorage.setItem('madar_world_hint', '1');
        onToast?.('صحابك مش ظاهرين؟ اضغط على اسم العالم فوق وادخلوا نفس الغرفة');
      }
    } catch (_) {}
  }, 15000);

  allocateWorldSlot();

  return {
    update,
    getGroundHeightAt,
    resolveHorizontalCollisions,
    saveProgress,
    freeze,
    getMoney: () => money,
    getPartNumber: () => getCurrentPart().partNumber,
    hasLabCoat: () => coatEquipped,
    addMoney: (amount) => {
      money += Number(amount) || 0;
      refreshHud();
      saveNow();
    },
    _debug: {
      uid,
      peerId,
      voice,
      joinWorld,
      state: () => ({ money, floorSteps: floorRuntime.map((f) => f.stepIndex), world: activeWorldId, slot: mySlot, worldReady, partIndex, rebirthCount, ownedOutfits: [...ownedOutfits], frozen }),
      peers: () => [...remotePeers.values()].map((p) => ({ ...p })),
      houses: () => [...remoteFactoryMeshes.entries()].map(([id, h]) => ({ id, key: h.userData.key, x: h.position.x, z: h.position.z, parts: h.children.reduce((n, c) => n + (c.count || 0), 0) })),
    },
  };
}