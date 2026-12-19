// ==========================================
// 🔬 معمل مدار ثلاثي الأبعاد — نهار وشمس وسحاب + حفظ تلقائي + شخصية ثابتة
// ==========================================

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

import { createTycoonSystem } from './tycoon.js';

const $ = (id) => document.getElementById(id);

// اسم الطالب الحقيقي من حساب المنصة (Firebase Auth). لو التحميل فشل بيفضل الاسم الافتراضي
let playerDisplayName = 'طالب';
import('../firebase.js')
  .then(({ auth }) => {
    const apply = (user) => {
      playerDisplayName = String(user?.displayName || 'طالب').trim().slice(0, 24) || 'طالب';
    };
    apply(auth.currentUser);
    auth.onAuthStateChanged(apply);
  })
  .catch(() => {});

const WORLD_BOUNDS = {
  minX: -75,
  maxX: 75,
  minZ: -85,
  maxZ: 65,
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

function start3D() {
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

  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 280);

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
    new THREE.PlaneGeometry(260, 260),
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

  const playerState = { x: 0, y: 0, z: 2.2, angle: Math.PI, speed: 5.0 };
  let characterModel = null;
  let coatEquipped = false;
  let outfitColorHex = 0xffffff;

  const labCoatMat = new THREE.MeshStandardMaterial({ color: outfitColorHex, roughness: 0.42 });
  const labCoatMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.48, 0.96, 18),
    labCoatMat
  );
  labCoatMesh.position.set(0, 0.85, 0);
  labCoatMesh.visible = false;
  scene.add(labCoatMesh);

  function syncCoatVisual() {
    labCoatMat.color.setHex(outfitColorHex);
    labCoatMesh.visible = Boolean(coatEquipped);
    if (characterModel && labCoatMesh.parent !== characterModel) {
      characterModel.add(labCoatMesh);
      labCoatMesh.position.set(0, 0.85, 0);
    } else if (!characterModel && labCoatMesh.parent !== scene) {
      scene.add(labCoatMesh);
      labCoatMesh.position.set(playerState.x, playerState.y + 0.85, playerState.z);
    }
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
      if (coatEquipped && !characterModel) {
        labCoatMesh.position.set(playerState.x, playerState.y + 0.85, playerState.z);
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
    getPlayerName: () => playerDisplayName,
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

  let cameraPointerId = null;
  let lastCamX = 0;
  let lastCamY = 0;
  let camYaw = 0;
  let camPitch = 0.28;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.pointerId === joystickPointerId) return;
    if (cameraPointerId !== null) return;
    cameraPointerId = e.pointerId;
    lastCamX = e.clientX;
    lastCamY = e.clientY;
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerId === joystickPointerId) {
      updateJoystickFromClient(e.clientX, e.clientY);
    }
    if (e.pointerId === cameraPointerId) {
      const dx = e.clientX - lastCamX;
      const dy = e.clientY - lastCamY;
      lastCamX = e.clientX;
      lastCamY = e.clientY;
      camYaw -= dx * 0.0065;
      camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.004, -0.05, 0.85);
    }
  });

  function releasePointer(e) {
    if (e.pointerId === joystickPointerId) {
      resetJoystick();
    }
    if (e.pointerId === cameraPointerId) {
      cameraPointerId = null;
    }
  }

  window.addEventListener('pointerup', releasePointer);
  window.addEventListener('pointercancel', releasePointer);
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
    } else if (coatEquipped) {
      labCoatMesh.position.set(playerState.x, playerState.y + 0.85, playerState.z);
    }

    tycoon.update?.(dt, playerState);

    const dist = 4.2;
    const targetCamX = playerState.x + Math.sin(camYaw) * dist;
    const targetCamZ = playerState.z + Math.cos(camYaw) * dist;
    const targetCamY = Math.max(1.0, playerState.y + 1.5 + Math.sin(camPitch) * dist);

    camera.position.x += (targetCamX - camera.position.x) * Math.min(1, dt * 12);
    camera.position.z += (targetCamZ - camera.position.z) * Math.min(1, dt * 12);
    camera.position.y += (targetCamY - camera.position.y) * Math.min(1, dt * 12);
    camera.lookAt(playerState.x, playerState.y + 1.25, playerState.z);

    composer.render();
  }

  requestAnimationFrame(frame);
  hideLoader();
  return {};
}

try {
  start3D();
} catch (e) {
  console.error(e);
  const nogl = $('nogl');
  if (nogl) nogl.hidden = false;
  hideLoader();
}
setTimeout(hideLoader, 4000);
