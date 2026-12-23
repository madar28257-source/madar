// ==========================================
// 🔬 معمل مدار ثلاثي الأبعاد — نهار وشمس وسحاب + حفظ تلقائي + شخصية ثابتة
// ==========================================

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { createTycoonSystem } from './tycoon.js?v=20261223a';
import { loadAccount } from './tycoon-account.js?v=20261223a';
import { createSaveStore } from './tycoon-save.js?v=20261223a';
import { formatMoney } from './leaderboard.js?v=20261223a';

const DB_URL = 'https://madar-a2fd7-default-rtdb.firebaseio.com';

const $ = (id) => document.getElementById(id);

// شريط المنصة (MADAR ☰) بيتحمّل مع firebase.js ومش محتاجينه جوه اللعبة: بنخبّيه من الأول
(function hidePlatformBar() {
  const st = document.createElement('style');
  st.textContent = '#madar-bar, #madar-overlay, #madar-drawer { display: none !important; }';
  document.head.appendChild(st);
})();

const WORLD_BOUNDS = {
  minX: -175,
  maxX: 175,
  minZ: -110,
  maxZ: 150,
};

function cleanupLegacyLabUI() {
  const hiddenIds = ['reagents', 'btn-reset', 'heat', 'light', 'v-heat', 'v-light', 'hud-temp'];
  for (const id of hiddenIds) {
    const el = $(id);
    if (el) el.style.display = 'none';
  }

  document.querySelectorAll('.panel, .sidebar, .drawer, .controls-panel, .lab-panel').forEach((el) => {
    if (
      !el.closest('#tycoon-hud') &&
      !el.closest('#madar-leaderboard') &&
      !el.closest('#joystick-zone') &&
      !el.closest('#minimap-box') &&
      !el.closest('#shop-modal') &&
      !el.closest('#codex-modal') &&
      !el.closest('#rebirth-modal')
    ) {
      el.style.display = 'none';
    }
  });
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    t.hidden = true;
  }, 2600);
}

function hideLoader() {
  const loader = $('loading-screen');
  if (loader) {
    loader.classList.add('hidden');
    loader.style.display = 'none';
  }
}

// ===== بيئة حوالين المصنع: شجر ومسارات وأعمدة إنارة وبحيرة وصخور وتلال (ثابتة وخفيفة على الموبايل) =====
function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildEnvironment(scene) {
  const rand = mulberry32(20260); // نفس الشكل عند كل اللاعبين
  const range = (a, b) => a + rand() * (b - a);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const env = new THREE.Group();
  scene.add(env);

  const mat = (c, r = 0.85, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra });
  const inst = (geo, material, count) => {
    const m = new THREE.InstancedMesh(geo, material, count);
    m.frustumCulled = false;
    env.add(m);
    return m;
  };
  const put = (mesh, i, x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };
  const finish = (mesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };

  // أماكن ممنوع فيها شجر: المصنع واليارد، معاينات مصانع اللاعبين، الشارع الخلفي، البحيرة، ممر الدخول
  const POND = { x: -13, z: 14, r: 3.2 };
  // بيوت اللاعبين التانيين بتبقى على شبكة 36 × 64 بالنسبة لبيتي، فمفيش شجر جنبها ولا على شارع التصدير بتاعها
  const nearPlot = (x, z, pad) => {
    const cx = Math.round(x / 36) * 36;
    const cz = Math.round(z / 64) * 64;
    return Math.abs(x - cx) < 14 + pad && Math.abs(z - cz) < 13 + pad;
  };
  const nearPlotRoad = (x, z, pad) => {
    const cx = Math.round(x / 36) * 36;
    return Math.abs(x - cx) < 10 + pad && [-64, 0, 64].some((cz) => z - cz <= -5 + pad && z - cz > -50);
  };
  const blocked = (x, z, pad = 0) =>
    nearPlot(x, z, pad) ||
    nearPlotRoad(x, z, pad) ||
    Math.hypot(x - POND.x, z - POND.z) < POND.r + 3 + pad ||
    (Math.abs(x) < 4 + pad && z >= 7 && z < 40);

  // تلال بعيدة على الأفق
  const hills = inst(new THREE.ConeGeometry(1, 1, 6), mat(0xffffff, 0.95), 14);
  for (let i = 0; i < 14; i++) {
    const ang = (i / 14) * Math.PI * 2 + range(-0.15, 0.15);
    const rad = range(205, 225);
    const h = range(14, 30);
    put(hills, i, Math.cos(ang) * rad, h / 2 - 0.05, Math.sin(ang) * rad, range(16, 26), h, range(16, 26), rand() * 6);
    hills.setColorAt(i, color.setHSL(range(0.34, 0.4), range(0.38, 0.5), range(0.3, 0.4)));
  }
  finish(hills);

  // بقع عشب بدرجات مختلفة
  const patches = inst(new THREE.CircleGeometry(1, 20), mat(0xffffff, 1), 40);
  for (let i = 0; i < 40; i++) {
    const r = range(5, 11);
    put(patches, i, range(-200, 200), -0.012, range(-170, 200), r, r, r, 0, -Math.PI / 2);
    patches.setColorAt(i, color.setHSL(range(0.3, 0.4), range(0.5, 0.62), range(0.42, 0.55)));
  }
  finish(patches);

  // شجر (صنوبر وشجر مدوّر)
  const trees = [];
  for (let attempt = 0; attempt < 3000 && trees.length < 130; attempt++) {
    const x = range(-150, 150);
    const z = range(-110, 170);
    if (blocked(x, z, 1.5)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) continue;
    trees.push({ x, z, s: range(0.85, 1.5), pine: rand() < 0.55 });
  }
  const pineCount = trees.filter((t) => t.pine).length;
  const trunks = inst(new THREE.CylinderGeometry(0.18, 0.26, 1.3, 7), mat(0x7c4a1e), trees.length);
  const pines = inst(new THREE.ConeGeometry(1.1, 2.6, 8), mat(0xffffff, 0.8), pineCount);
  const rounds = inst(new THREE.IcosahedronGeometry(1.25, 1), mat(0xffffff, 0.8), trees.length - pineCount);
  let ip = 0;
  let ir = 0;
  trees.forEach((t, i) => {
    put(trunks, i, t.x, 0.65 * t.s, t.z, t.s, t.s, t.s, rand() * 6);
    if (t.pine) {
      put(pines, ip, t.x, 2.6 * t.s, t.z, t.s, t.s, t.s, rand() * 6);
      pines.setColorAt(ip++, color.setHSL(range(0.31, 0.37), range(0.5, 0.65), range(0.22, 0.32)));
    } else {
      put(rounds, ir, t.x, 2.2 * t.s, t.z, t.s, t.s, t.s, rand() * 6);
      rounds.setColorAt(ir++, color.setHSL(range(0.25, 0.34), range(0.5, 0.65), range(0.32, 0.45)));
    }
  });
  [trunks, pines, rounds].forEach(finish);

  // شجيرات وزهور على حدود الساحة (من غير مدخل الباب والشارع الخلفي)
  const bushSpots = [];
  for (let x = -7.4; x <= 7.5; x += 1.45) {
    if (Math.abs(x) > 2.2) bushSpots.push([x, 7.9]);
    if (Math.abs(x) > 3.6) bushSpots.push([x, -7.9]);
  }
  const bushes = inst(new THREE.SphereGeometry(0.55, 9, 7), mat(0xffffff, 0.8), bushSpots.length);
  bushSpots.forEach(([x, z], i) => {
    put(bushes, i, x, 0.38, z, range(1.0, 1.35), range(0.7, 0.95), range(1.0, 1.35), rand() * 3);
    bushes.setColorAt(i, color.setHSL(range(0.3, 0.37), 0.6, range(0.28, 0.38)));
  });
  finish(bushes);
  const flowerColors = [0xf472b6, 0xfacc15, 0xf8fafc, 0xa78bfa, 0xfb923c];
  const flowers = inst(new THREE.SphereGeometry(0.1, 6, 5), mat(0xffffff, 0.6), bushSpots.length * 3);
  let fi = 0;
  bushSpots.forEach(([x, z]) => {
    const dir = z > 0 ? 1 : -1;
    for (let k = 0; k < 3; k++) {
      put(flowers, fi, x + range(-0.5, 0.5), 0.1, z + dir * range(0.7, 1.1));
      flowers.setColorAt(fi++, color.setHex(flowerColors[(rand() * flowerColors.length) | 0]));
    }
  });
  finish(flowers);

  // مسار حجر من الباب للجنوب + فرع للمتجر
  const stones = [];
  for (let z = 5.0; z < 34; z += 1.05) stones.push([range(-0.22, 0.22), z, range(-0.12, 0.12)]);
  for (let i = 0; i < 6; i++) stones.push([-1.6 - i * 1.0, 5.4 - i * 0.3, Math.PI / 2 + range(-0.1, 0.1)]);
  const path = inst(new THREE.BoxGeometry(1.5, 0.06, 0.82), mat(0xffffff, 0.9), stones.length);
  stones.forEach(([x, z, ry], i) => {
    put(path, i, x, 0.035, z, 1, 1, 1, ry);
    path.setColorAt(i, color.setHSL(0.09, 0.05, range(0.72, 0.82)));
  });
  finish(path);

  // أعمدة إنارة على جنبين المسار
  const lampZ = [11, 19, 27];
  const poles = inst(new THREE.CylinderGeometry(0.05, 0.07, 2.6, 8), mat(0x334155, 0.5, { metalness: 0.3 }), lampZ.length * 2);
  const heads = inst(new THREE.SphereGeometry(0.2, 10, 8), mat(0xfff7d6, 0.3, { emissive: 0xfde68a, emissiveIntensity: 1.0 }), lampZ.length * 2);
  lampZ.forEach((z, i) => {
    [-1, 1].forEach((s, j) => {
      put(poles, i * 2 + j, s * 2.4, 1.3, z);
      put(heads, i * 2 + j, s * 2.4, 2.72, z);
    });
  });
  finish(poles);
  finish(heads);

  // بحيرة صغيرة بحجارة حواليها وورق نيلوفر
  const water = new THREE.Mesh(new THREE.CircleGeometry(POND.r, 32), mat(0x38bdf8, 0.15, { metalness: 0.1, emissive: 0x0369a1, emissiveIntensity: 0.25 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(POND.x, 0.02, POND.z);
  const rim = new THREE.Mesh(new THREE.RingGeometry(POND.r, POND.r + 0.7, 32), mat(0xa8a29e, 0.95));
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(POND.x, 0.025, POND.z);
  env.add(water, rim);
  for (let i = 0; i < 4; i++) {
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.35, 12), mat(0x22c55e, 0.8));
    const a = range(0, Math.PI * 2);
    const d = range(0.4, POND.r - 0.7);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(POND.x + Math.cos(a) * d, 0.035, POND.z + Math.sin(a) * d);
    env.add(pad);
  }

  // صخور: حوالين البحيرة وموزعة في الأرض
  const rocks = inst(new THREE.DodecahedronGeometry(0.5, 0), mat(0xffffff, 0.95), 24);
  let ri = 0;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    put(rocks, ri, POND.x + Math.cos(a) * (POND.r + 0.5), 0.2, POND.z + Math.sin(a) * (POND.r + 0.5), range(0.6, 1.1), range(0.4, 0.7), range(0.6, 1.1), rand() * 6);
    rocks.setColorAt(ri++, color.setHSL(0.1, 0.04, range(0.5, 0.64)));
  }
  while (ri < 24) {
    const x = range(-150, 150);
    const z = range(-110, 170);
    if (blocked(x, z, 0.5)) continue;
    const s = range(0.5, 1.4);
    put(rocks, ri, x, 0.25 * s, z, s, s * 0.7, s, rand() * 6);
    rocks.setColorAt(ri++, color.setHSL(0.1, 0.04, range(0.5, 0.64)));
  }
  finish(rocks);
}

function start3D({ account, store, initialSave }) {
  cleanupLegacyLabUI();
  const stage = $('stage') || document.body;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x7dd3fc);
  scene.fog = new THREE.FogExp2(0xbae6fd, 0.003);

  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 450);

  const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x4ade80, 1.1);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.5);
  sunLight.position.set(16, 26, 14);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  scene.add(sunLight);

  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 20, 20),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  sunDisc.position.set(28, 32, -45);
  scene.add(sunDisc);

  const clouds = [];
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const cloudCoords = [
    [-22, 18, -32],
    [10, 20, -38],
    [28, 17, -22],
    [-32, 19, -12],
    [18, 21, -10],
    [-8, 18, 14],
  ];
  for (const [cx, cy, cz] of cloudCoords) {
    const cGroup = new THREE.Group();
    cGroup.position.set(cx, cy, cz);
    const puff1 = new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 12), cloudMat);
    const puff2 = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 12), cloudMat);
    puff2.position.set(1.4, -0.2, 0.2);
    const puff3 = new THREE.Mesh(new THREE.SphereGeometry(1.25, 12, 12), cloudMat);
    puff3.position.set(-1.3, -0.25, 0.1);
    cGroup.add(puff1, puff2, puff3);
    scene.add(cGroup);
    clouds.push(cGroup);
  }

  const renderScene = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth || 800, window.innerHeight || 600),
    0.08,
    0.35,
    0.92
  );
  const composer = new EffectComposer(renderer);
  composer.addPass(renderScene);
  composer.addPass(bloomPass);

  const grassGround = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 520),
    new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.92 })
  );
  grassGround.rotation.x = -Math.PI / 2;
  grassGround.position.y = -0.02;
  grassGround.receiveShadow = true;
  scene.add(grassGround);

  // قاعدة المصنع تبدأ كأرضية فقط؛ الجدران تُبنى بالفلوس من الداخل
  const labYard = new THREE.Mesh(
    new THREE.BoxGeometry(16, 0.06, 14),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8 })
  );
  labYard.position.set(0, -0.01, 0);
  labYard.receiveShadow = true;
  scene.add(labYard);
  buildEnvironment(scene);

  const playerState = { x: 0, y: 0, z: 2.2, angle: Math.PI, speed: 5.0 };
  let characterModel = null;
  let coatEquipped = false;
  let outfitColorHex = 0xffffff;

  // ===== الزي: بالطو معمل متفصّل على جسم الشخصية (الأرقام مأخوذة من عظام الموديل نفسه) =====
  // main = لون الزي اللي اشتراه اللاعب، trim = نفس اللون أغمق شوية (جيوب وأساور)
  const COAT_PARTS = [
    { t: 'cyl', rt: 0.218, rb: 0.285, h: 0.38, seg: 26, ts: 0.2967, tl: 5.6898, open: true, p: [0.012, 0.69, -0.085], s: [1.0, 1.0, 0.74], c: 'main' },
    { t: 'cyl', rt: 0.198, rb: 0.218, h: 0.26, seg: 26, ts: 0.2967, tl: 5.6898, open: true, p: [0.012, 1.01, -0.085], s: [1.0, 1.0, 0.74], c: 'main' },
    { t: 'cyl', rt: 0.205, rb: 0.198, h: 0.31, seg: 26, ts: 0.2967, tl: 5.6898, open: true, p: [0.012, 1.295, -0.085], s: [1.0, 1.0, 0.74], c: 'main' },
    { t: 'cyl', rt: 0.092, rb: 0.108, h: 0.05, seg: 20, ts: 0.6283, tl: 5.0265, open: true, p: [0.012, 1.468, -0.08], s: [1.0, 1.0, 0.95], c: 'main' },
    { t: 'sph', r: 0.088, p: [0.191, 1.376, -0.145], s: [1.0, 1.05, 1.0], c: 'main' },
    { t: 'limb', a: [0.191, 1.376, -0.145], b: [0.293, 1.134, -0.142], r0: 0.082, r1: 0.074, c: 'main' },
    { t: 'limb', a: [0.293, 1.134, -0.142], b: [0.349, 0.93, -0.062], r0: 0.074, r1: 0.066, c: 'main' },
    { t: 'limb', a: [0.3423, 0.9545, -0.0716], b: [0.349, 0.93, -0.062], r0: 0.07, r1: 0.07, c: 'trim' },
    { t: 'sph', r: 0.088, p: [-0.151, 1.388, -0.167], s: [1.0, 1.05, 1.0], c: 'main' },
    { t: 'limb', a: [-0.151, 1.388, -0.167], b: [-0.257, 1.157, -0.146], r0: 0.082, r1: 0.074, c: 'main' },
    { t: 'limb', a: [-0.257, 1.157, -0.146], b: [-0.337, 0.962, -0.063], r0: 0.074, r1: 0.066, c: 'main' },
    { t: 'limb', a: [-0.3274, 0.9854, -0.073], b: [-0.337, 0.962, -0.063], r0: 0.07, r1: 0.07, c: 'trim' },
    { t: 'box', w: 0.105, h: 0.115, d: 0.014, p: [-0.113, 0.9, 0.052], r: [0.0, 0.5, 0.0], c: 'trim' },
    { t: 'box', w: 0.105, h: 0.115, d: 0.014, p: [0.137, 0.9, 0.052], r: [0.0, -0.5, 0.0], c: 'trim' },
  ];
  // بيبني بالطو جديد: للاعب نفسه ولكل لاعب تاني في العالم
  function createCoat(hex) {
    const mats = {
      main: new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6, metalness: 0.02, side: THREE.DoubleSide }),
      trim: new THREE.MeshStandardMaterial({ color: hex, roughness: 0.7, side: THREE.DoubleSide }),
    };
    const group = new THREE.Group();
    group.userData.isCoat = true;
    const up = new THREE.Vector3(0, 1, 0);
    for (const p of COAT_PARTS) {
      let mesh;
      if (p.t === 'cyl') {
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(p.rt, p.rb, p.h, p.seg, 1, p.open, p.ts, p.tl), mats[p.c]);
        mesh.position.set(p.p[0], p.p[1], p.p[2]);
        mesh.scale.set(p.s[0], p.s[1], p.s[2]);
      } else if (p.t === 'limb') {
        const a = new THREE.Vector3(p.a[0], p.a[1], p.a[2]);
        const b = new THREE.Vector3(p.b[0], p.b[1], p.b[2]);
        const dir = b.clone().sub(a);
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(p.r1, p.r0, dir.length(), 14), mats[p.c]);
        mesh.position.copy(a).add(b).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      } else if (p.t === 'sph') {
        mesh = new THREE.Mesh(new THREE.SphereGeometry(p.r, 14, 10), mats[p.c]);
        mesh.position.set(p.p[0], p.p[1], p.p[2]);
        mesh.scale.set(p.s[0], p.s[1], p.s[2]);
      } else {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), mats[p.c]);
        mesh.position.set(p.p[0], p.p[1], p.p[2]);
        mesh.rotation.set(p.r[0], p.r[1], p.r[2]);
      }
      mesh.castShadow = true;
      group.add(mesh);
    }
    const setColor = (h) => {
      mats.main.color.setHex(h);
      mats.trim.color.setHex(h).multiplyScalar(0.8);
    };
    setColor(hex);
    return { group, setColor };
  }

  const myCoat = createCoat(outfitColorHex);
  const coatGroup = myCoat.group;
  coatGroup.visible = false;

  function syncCoatVisual() {
    myCoat.setColor(outfitColorHex);
    if (characterModel && coatGroup.parent !== characterModel) characterModel.add(coatGroup);
    coatGroup.visible = Boolean(coatEquipped && characterModel);
  }

  // نسخة من الشخصية الحقيقية للاعبين التانيين في العالم (بنفس الزي اللي لابسينه)
  function createRemoteAvatarBody({ coat, outfitColor }) {
    if (!characterModel) return null;
    const object = cloneSkinned(characterModel);
    object.position.set(0, 0, 0);
    object.rotation.set(0, 0, 0);
    object.scale.copy(characterModel.scale);
    for (const child of [...object.children]) {
      if (child.userData && child.userData.isCoat) object.remove(child); // مانعدّيش بالطو اللاعب المحلي
    }
    const remoteCoat = createCoat(typeof outfitColor === 'number' ? outfitColor : 0xffffff);
    remoteCoat.group.visible = Boolean(coat);
    object.add(remoteCoat.group);
    return {
      object,
      setOutfit(equipped, hex) {
        remoteCoat.group.visible = Boolean(equipped);
        if (typeof hex === 'number') remoteCoat.setColor(hex);
      },
    };
  }

  const tycoon = createTycoonSystem({
    scene,
    getPlayerPos: () =>
      characterModel ? characterModel.position : new THREE.Vector3(playerState.x, playerState.y, playerState.z),
    setPlayerPos: (nx, ny, nz) => {
      playerState.x = THREE.MathUtils.clamp(nx, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
      playerState.y = ny;
      playerState.z = THREE.MathUtils.clamp(nz, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
      if (characterModel) {
        characterModel.position.set(playerState.x, playerState.y, playerState.z);
      }
    },
    onToast: (msg) => toast(msg),
    onCoatChange: (equipped, colorHex) => {
      coatEquipped = Boolean(equipped);
      if (typeof colorHex === 'number') {
        outfitColorHex = colorHex;
      }
      syncCoatVisual();
    },
    onPartChange: (partData) => {
      toast(`المرحلة الحالية: ${partData.name}`);
    },
    createAvatarBody: createRemoteAvatarBody,
    account,
    store,
    initialSave,
  });

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  // تحميل الشخصية بوضعية ثابتة ومتزنة بدون تشغيل أنيميشن تنفس أو تحريك عشوائي
  gltfLoader.load(
    'models/character.glb?v=2',
    (gltf) => {
      characterModel = gltf.scene;
      characterModel.scale.set(1, 1, 1);
      characterModel.position.set(playerState.x, playerState.y, playerState.z);
      characterModel.rotation.y = playerState.angle;
      characterModel.traverse((child) => {
        if (child.isMesh) child.castShadow = true;
      });
      scene.add(characterModel);
      syncCoatVisual();
      hideLoader();
    },
    undefined,
    (err) => {
      console.warn('تعذر تحميل character.glb:', err);
      hideLoader();
    }
  );

  let moveDir = { x: 0, y: 0 };
  let joystickPointerId = null;
  const joyZone = $('joystick-zone');
  const joyKnob = $('joystick-knob');
  const maxR = 40;

  function resetJoystick() {
    joystickPointerId = null;
    moveDir = { x: 0, y: 0 };
    if (joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
  }

  function updateJoystickFromClient(clientX, clientY) {
    if (!joyZone || !joyKnob) return;
    const rect = joyZone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    moveDir = { x: dx / maxR, y: dy / maxR };
  }

  if (joyZone) {
    joyZone.style.touchAction = 'none';
    joyZone.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (joystickPointerId !== null) return;
      joystickPointerId = e.pointerId;
      joyZone.setPointerCapture?.(e.pointerId);
      updateJoystickFromClient(e.clientX, e.clientY);
    });
  }

  // ===== كاميرا زي روبلكس: سحب بإصبع للدوران، قرص بإصبعين للتقريب والتبعيد، وعجلة الماوس =====
  const CAM_MIN = 1.8;
  const CAM_MAX = 30;
  let camDistTarget = 6;
  try {
    const saved = Number(localStorage.getItem('madar_cam_dist_v1'));
    if (saved >= CAM_MIN && saved <= CAM_MAX) camDistTarget = saved;
  } catch (_) {}
  let camDist = camDistTarget;
  let camYaw = 0;
  let camPitch = 0.32;
  const camPointers = new Map();
  let pinchStartDist = 1;
  let pinchStartCam = camDistTarget;
  let camSaveTimer = 0;

  function saveCamDistSoon() {
    clearTimeout(camSaveTimer);
    camSaveTimer = setTimeout(() => {
      try {
        localStorage.setItem('madar_cam_dist_v1', camDistTarget.toFixed(2));
      } catch (_) {}
    }, 500);
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.pointerId === joystickPointerId || camPointers.size >= 2) return;
    camPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (camPointers.size === 2) {
      const [a, b] = [...camPointers.values()];
      pinchStartDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pinchStartCam = camDistTarget;
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerId === joystickPointerId) {
      updateJoystickFromClient(e.clientX, e.clientY);
      return;
    }
    const p = camPointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (camPointers.size === 1) {
      camYaw -= dx * 0.0065;
      camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.004, -0.12, 1.35);
    } else if (camPointers.size === 2) {
      const [a, b] = [...camPointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      camDistTarget = THREE.MathUtils.clamp(pinchStartCam * (pinchStartDist / d), CAM_MIN, CAM_MAX);
    }
  });

  function releasePointer(e) {
    if (e.pointerId === joystickPointerId) resetJoystick();
    if (camPointers.delete(e.pointerId)) saveCamDistSoon();
  }

  renderer.domElement.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      camDistTarget = THREE.MathUtils.clamp(camDistTarget * Math.exp(e.deltaY * 0.0012), CAM_MIN, CAM_MAX);
      saveCamDistSoon();
    },
    { passive: false }
  );

  window.addEventListener('pointerup', releasePointer);
  window.addEventListener('pointercancel', releasePointer);

  // تلميح مرة واحدة بس
  try {
    if (!localStorage.getItem('madar_cam_hint_v1')) {
      localStorage.setItem('madar_cam_hint_v1', '1');
      setTimeout(() => toast('اسحب بصباعك لتدوير الكاميرا، وقرّب وبعّد بصباعين'), 3500);
    }
  } catch (_) {}
  window.addEventListener('beforeunload', () => tycoon.saveProgress?.());
  // على الموبايل beforeunload مش مضمون، فبنحفظ كمان لما الصفحة تتخفي
  window.addEventListener('pagehide', () => tycoon.saveProgress?.());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) tycoon.saveProgress?.();
  });

  function resize() {
    const w = stage.clientWidth || window.innerWidth || 800;
    const h = stage.clientHeight || window.innerHeight || 600;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(resize).observe(stage);
  }
  window.addEventListener('resize', resize);
  resize();

  const clock = new THREE.Clock();

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    const stickMag = Math.min(1, Math.hypot(moveDir.x, moveDir.y));
    const isMoving = stickMag > 0.05;

    for (const c of clouds) {
      c.position.x += 0.45 * dt;
      if (c.position.x > 55) c.position.x = -55;
    }

    if (isMoving) {
      const forwardInput = -moveDir.y;
      const rightInput = moveDir.x;

      const worldDx = -Math.sin(camYaw) * forwardInput + Math.cos(camYaw) * rightInput;
      const worldDz = -Math.cos(camYaw) * forwardInput - Math.sin(camYaw) * rightInput;

      playerState.x = THREE.MathUtils.clamp(
        playerState.x + worldDx * playerState.speed * dt,
        WORLD_BOUNDS.minX,
        WORLD_BOUNDS.maxX
      );
      playerState.z = THREE.MathUtils.clamp(
        playerState.z + worldDz * playerState.speed * dt,
        WORLD_BOUNDS.minZ,
        WORLD_BOUNDS.maxZ
      );

      tycoon.resolveHorizontalCollisions?.(playerState, 0.42);
      playerState.x = THREE.MathUtils.clamp(playerState.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
      playerState.z = THREE.MathUtils.clamp(playerState.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);

      const targetAngle = Math.atan2(worldDx, worldDz);
      let diff = targetAngle - playerState.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerState.angle += diff * Math.min(1, dt * 14);
    }

    // صعود وهبوط سلس بين الأدوار عبر السلم والبلاطات
    const floorHeightY = tycoon.getGroundHeightAt?.(playerState.x, playerState.z, playerState.y) ?? 0;
    if (playerState.y < floorHeightY) {
      playerState.y = Math.min(floorHeightY, playerState.y + 18 * dt);
    } else if (playerState.y > floorHeightY) {
      playerState.y = Math.max(floorHeightY, playerState.y - 18 * dt);
    }

    if (characterModel) {
      characterModel.position.set(playerState.x, playerState.y, playerState.z);
      characterModel.rotation.y = playerState.angle;
    }

    tycoon.update?.(dt, playerState);

    camDist += (camDistTarget - camDist) * Math.min(1, dt * 10);
    const cp = Math.cos(camPitch);
    const sp = Math.sin(camPitch);
    const lookY = playerState.y + 1.3;
    const targetCamX = playerState.x + Math.sin(camYaw) * cp * camDist;
    const targetCamZ = playerState.z + Math.cos(camYaw) * cp * camDist;
    const groundAtCam = tycoon.getGroundHeightAt ? tycoon.getGroundHeightAt(targetCamX, targetCamZ, playerState.y) : 0;
    const targetCamY = Math.max(lookY + sp * camDist, groundAtCam + 0.45, 0.45);

    const follow = Math.min(1, dt * 14);
    camera.position.x += (targetCamX - camera.position.x) * follow;
    camera.position.z += (targetCamZ - camera.position.z) * follow;
    camera.position.y += (targetCamY - camera.position.y) * follow;
    camera.lookAt(playerState.x, lookY, playerState.z);

    composer.render();
  }

  requestAnimationFrame(frame);
  hideLoader();
  return { tycoon };
}

// موسيقى الخلفية: ملف منفصل، ولو مش موجود اللعبة بتكمّل عادي
import('./game-music.js?v=20261223a')
  .then(({ createGameMusic }) => {
    const music = createGameMusic();
    music.mountTopBarButton();
    window.__madarMusic = music; // للتشخيص
  })
  .catch(() => {});

// ===== شاشة رسايل بتغطي اللعبة (تسجيل الدخول / نقل الحفظ القديم / الحساب اتفتح في مكان تاني) =====
function gate(message, buttons = []) {
  return new Promise((resolve) => {
    hideLoader();
    document.getElementById('account-gate')?.remove();
    const box = document.createElement('div');
    box.id = 'account-gate';
    box.setAttribute('dir', 'rtl');
    box.style.cssText = 'position:fixed;inset:0;z-index:30000;display:flex;align-items:center;justify-content:center;background:rgba(6,7,11,.95);color:#f8fafc;font-family:Tahoma,Arial,sans-serif;padding:16px;';
    const card = document.createElement('div');
    card.style.cssText = 'width:min(440px,94vw);max-height:92vh;overflow:auto;text-align:center;line-height:1.8;';
    const text = document.createElement('p');
    text.style.cssText = 'white-space:pre-line;margin:0 0 14px;';
    text.textContent = message;
    card.appendChild(text);
    for (const [label, value, color] of buttons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.dataset.value = value;
      b.style.cssText = `margin:4px;padding:10px 18px;border:0;border-radius:12px;cursor:pointer;font-family:inherit;font-weight:bold;color:#fff;background:${color || '#334155'};`;
      b.addEventListener('click', () => {
        box.remove();
        resolve(value);
      });
      card.appendChild(b);
    }
    box.appendChild(card);
    document.body.appendChild(box);
  });
}

const goLogin = () => window.location.replace('index.html');

async function boot() {
  let account;
  try {
    account = await loadAccount();
  } catch (e) {
    console.error(e);
    await gate('مش قادر أوصل لخدمة تسجيل الدخول. اتأكد من النت وحاول تاني.', [['إعادة المحاولة', 'retry', '#0284c7']]);
    window.location.reload();
    return;
  }
  if (!account) {
    setTimeout(goLogin, 4000);
    await gate('لازم تسجّل دخول الأول عشان تقدّمك يتحفظ على حسابك.', [['تسجيل الدخول', 'login', '#7c4dff']]);
    goLogin();
    return;
  }

  let game = null;
  account.onAccountSwitch((kind) => {
    game?.tycoon.freeze();
    if (kind === 'signed-out') goLogin();
    else window.location.reload();
  });

  const store = createSaveStore({
    uid: account.uid,
    dbUrl: DB_URL,
    getToken: account.getToken,
    cachedToken: account.cachedToken,
  });
  let { save, cloud } = await store.load();

  const legacy = save ? null : store.legacyCandidate();
  if (legacy) {
    const floors = (legacy.floorSteps || []).filter((n) => Number(n) > 0).length;
    const answer = await gate(
      `لقينا تقدّم قديم محفوظ على المتصفح ده:\n💰 ${formatMoney(legacy.money)} — أدوار فيها بناء: ${floors} — Rebirth: ${Number(legacy.rebirthCount) || 0}\n\nلو ده بتاعك انقله لحساب "${account.getName()}". هيتنقل لحساب واحد بس.`,
      [
        ['أيوه، ده بتاعي — انقله', 'yes', '#16a34a'],
        ['لأ، ابدأ حساب جديد', 'no'],
      ]
    );
    if (!account.isStillSignedIn()) return;
    if (answer === 'yes') save = store.adoptLegacy();
    else store.declineLegacy();
  }

  store.onLost(async (reason) => {
    game?.tycoon.freeze();
    await gate(
      reason === 'newer-cloud'
        ? 'فيه نسخة أحدث من تقدّمك على السحابة. حدّث الصفحة عشان تكمّل منها.'
        : 'حسابك اتفتح على جهاز أو تبويب تاني.\nوقّفنا اللعب هنا عشان التقدّم مايتلخبطش.',
      [['العب هنا', 'here', '#7c4dff']]
    );
    window.location.reload();
  });
  if (!account.isStillSignedIn()) return;

  try {
    game = start3D({ account, store, initialSave: save });
    window.__madar = game; // للتشخيص
    store.flush();
    if (cloud !== 'ok') {
      setTimeout(() => toast('⚠️ الحفظ السحابي مش متاح دلوقتي — تقدّمك محفوظ على الجهاز ده بس'), 2000);
    }
  } catch (e) {
    console.error(e);
    const nogl = $('nogl');
    if (nogl) nogl.hidden = false;
    hideLoader();
  }
}

boot();
