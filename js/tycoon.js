// ==========================================
// 🏭 نظام التايكون الكيميائي — أدوار + ربط رأسي + تصادم صلب + سلم سلس + عوالم 10 لاعبين + مجسمات اللاعبين
// ==========================================

import * as THREE from 'three';
import {
  PARTS_DATA,
  WORLD_CAPACITY,
  CHEMICAL_CODEX_NOTES,
  REBIRTH_TIERS,
  OUTFIT_SHOP_ITEMS,
} from './tycoon-data.js';
import { createLeaderboard, formatMoney } from './leaderboard.js';

const FLOOR_HEIGHT = 3.0;
const BELT_BASE_X = 3.2;
const BELT_BASE_Z = -1.2;
const BELT_LENGTH = 5.4;
const BELT_HALF_LEN = BELT_LENGTH / 2;
const SAVE_STORAGE_KEY = 'madar_tycoon_save_v1';
const SHOP_CIRCLE_POS = new THREE.Vector3(-8.5, 0, 2.5);

const FIREBASE_DB_URL = 'https://madar-a2fd7-default-rtdb.firebaseio.com';
const WORLD_MAX_PLAYERS = Math.min(10, Number(WORLD_CAPACITY) || 10);
const STALE_PLAYER_MS = 20000;
const peerId = `p_${Math.random().toString(36).slice(2, 9)}`;

function formatPriceText(amount) {
  const num = Number(amount) || 0;
  if (num <= 0) return 'مجاني (0$)';
  const raw = formatMoney(num);
  return raw.endsWith('$') ? `${raw.slice(0, -1)}$` : raw;
}

function createMaterialGeometry(shape, scale = 1) {
  let geo;
  if (shape === 'cylinder') {
    geo = new THREE.CylinderGeometry(0.23, 0.23, 0.42, 20);
  } else if (shape === 'octa') {
    geo = new THREE.OctahedronGeometry(0.29, 0);
  } else {
    geo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
  }
  geo.scale(scale, scale, scale);
  return geo;
}

function createFittedCoatGroup(colorHex = 0xffffff) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.45,
    metalness: 0.05,
  });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 0.28), mat);
  torso.position.set(0, 1.08, 0);
  torso.castShadow = true;

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.26, 0.31), mat);
  skirt.position.set(0, 0.68, 0);
  skirt.castShadow = true;

  const leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.075, 0.34, 12), mat);
  leftSleeve.position.set(-0.33, 1.04, 0);
  leftSleeve.rotation.z = 0.14;

  const rightSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.075, 0.34, 12), mat);
  rightSleeve.position.set(0.33, 1.04, 0);
  rightSleeve.rotation.z = -0.14;

  group.add(torso, skirt, leftSleeve, rightSleeve);
  return { group, mat };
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

function createRemotePlayerAvatar(nameText = 'لاعب') {
  const group = new THREE.Group();

  const bodyMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 0.72, 6, 12),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.45 })
  );
  bodyMesh.position.y = 0.85;
  bodyMesh.castShadow = true;

  const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 14, 14),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.5 })
  );
  headMesh.position.y = 1.56;
  headMesh.castShadow = true;

  const tag = makeTextSprite(nameText, 'rgba(15, 23, 42, 0.88)', '#bae6fd');
  tag.position.set(0, 2.05, 0);
  tag.scale.set(1.65, 0.38, 1);

  group.add(bodyMesh, headMesh, tag);
  return group;
}

export function createTycoonSystem({
  scene,
  getPlayerPos,
  setPlayerPos,
  onToast,
  onCoatChange,
  onPartChange,
}) {
  let partIndex = 0;
  let money = 0;
  let recentEarned = 0;
  let earnedTimer = 0;
  let incomePerSec = 0;
  let buyCooldown = 0;
  let coatToggleCooldown = 0;
  let saveTimer = 0;
  let netSyncTimer = 0;
  let lbUiTimer = 0;

  let coatOwned = false;
  let coatEquipped = false;
  let equippedOutfitId = OUTFIT_SHOP_ITEMS[0].id;
  let ownedOutfits = [OUTFIT_SHOP_ITEMS[0].id];
  let discoveredMaterials = [];
  let rebirthCount = 0;
  let rebirthUnlocked = false;
  let rebirthPortalActive = false;
  let rebirthTriggered = false;
  let isRestoringSave = false;

  let activeWorldNumber = 1;
  let activeWorldId = 'world_1';
  const remotePeers = new Map();
  const remoteAvatarMeshes = new Map();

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

  const leaderboard = createLeaderboard({ playerName: 'محمد' });

  const fittedCoat = createFittedCoatGroup(0xffffff);
  fittedCoat.group.visible = false;
  scene.add(fittedCoat.group);

  const factorySign = makeTextSprite('مصنع محمد', 'rgba(15, 23, 42, 0.9)', '#7dd3fc');
  factorySign.position.set(0, 2.2, 4.7);
  factorySign.scale.set(2.6, 0.65, 1);
  scene.add(factorySign);

  function updateWorldHeaderUI(playerCountInWorld) {
    const nameEl = document.getElementById('world-name-label');
    const countEl = document.getElementById('world-players-count');
    const capEl = document.getElementById('lb-cap');
    if (nameEl) nameEl.textContent = `عالم #${activeWorldNumber}`;
    if (countEl) {
      countEl.textContent = `${Math.min(WORLD_MAX_PLAYERS, Math.max(1, playerCountInWorld))}/${WORLD_MAX_PLAYERS}`;
    }
    if (capEl) capEl.textContent = `حد أقصى ${WORLD_MAX_PLAYERS}`;
  }

  function syncRemoteAvatarsInScene() {
    const activeIds = new Set(remotePeers.keys());

    for (const [id, mesh] of remoteAvatarMeshes.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(mesh);
        remoteAvatarMeshes.delete(id);
      }
    }

    for (const [id, peer] of remotePeers.entries()) {
      if (!peer.pos) continue;
      let avatar = remoteAvatarMeshes.get(id);
      if (!avatar) {
        avatar = createRemotePlayerAvatar(peer.name || 'لاعب');
        scene.add(avatar);
        remoteAvatarMeshes.set(id, avatar);
      }
      avatar.position.set(
        Number(peer.pos.x) || 0,
        Number(peer.pos.y) || 0,
        Number(peer.pos.z) || 0
      );
    }
  }

  async function sendWorldHeartbeat(pPos) {
    if (!FIREBASE_DB_URL.startsWith('https://')) return;
    const endpoint = `${FIREBASE_DB_URL}/worlds/${activeWorldId}/players/${peerId}.json`;
    try {
      const res = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'محمد',
          money,
          part: getCurrentPart().partNumber,
          pos: pPos ? { x: pPos.x, y: pPos.y, z: pPos.z } : { x: 0, y: 0, z: 2.2 },
          updatedAt: Date.now(),
        }),
      });
      if (!res.ok) {
        console.warn('Firebase write status:', res.status);
      }
    } catch (err) {
      console.warn('Firebase heartbeat error:', err);
    }
  }

  async function syncWorldPlayers() {
    if (!FIREBASE_DB_URL.startsWith('https://')) {
      updateWorldHeaderUI(1);
      return;
    }
    try {
      const res = await fetch(`${FIREBASE_DB_URL}/worlds/${activeWorldId}/players.json`);
      if (!res.ok) {
        console.warn('Firebase read status:', res.status);
        return;
      }
      const playersObj = (await res.json()) || {};
      const now = Date.now();

      remotePeers.clear();
      let activeCount = 1;

      for (const [id, info] of Object.entries(playersObj)) {
        if (!info || now - (info.updatedAt || 0) >= STALE_PLAYER_MS) continue;
        if (id === peerId) continue;
        if (activeCount < WORLD_MAX_PLAYERS) {
          remotePeers.set(id, {
            id,
            name: info.name || 'لاعب',
            money: Number(info.money) || 0,
            part: Number(info.part) || 1,
            pos: info.pos || null,
          });
          activeCount += 1;
        }
      }

      syncRemoteAvatarsInScene();
      updateWorldHeaderUI(activeCount);
      updateWorldLeaderboardUI();
    } catch (err) {
      console.warn('Firebase sync error:', err);
    }
  }

  async function allocateWorldSlot() {
    updateWorldHeaderUI(1);
    if (!FIREBASE_DB_URL.startsWith('https://')) return;

    try {
      const res = await fetch(`${FIREBASE_DB_URL}/worlds.json`);
      if (!res.ok) {
        console.warn('Firebase worlds fetch status:', res.status);
        return;
      }
      const worldsData = (await res.json()) || {};
      const now = Date.now();

      let chosenNum = 1;
      for (let wNum = 1; wNum <= 50; wNum++) {
        const wKey = `world_${wNum}`;
        const playersObj = worldsData[wKey]?.players || {};
        const activeCount = Object.entries(playersObj)
          .filter(([id, p]) => id !== peerId && p && now - (p.updatedAt || 0) < STALE_PLAYER_MS)
          .length;

        if (activeCount < WORLD_MAX_PLAYERS) {
          chosenNum = wNum;
          break;
        }
      }

      activeWorldNumber = chosenNum;
      activeWorldId = `world_${chosenNum}`;
      updateWorldHeaderUI(1);

      if (chosenNum > 1) {
        onToast?.(`العالم السابق مكتمل (10/10) — تم إدخالك إلى عالم #${chosenNum}`);
      }

      await sendWorldHeartbeat(getPlayerPos?.());
      await syncWorldPlayers();
    } catch (err) {
      console.warn('Firebase allocate error:', err);
      activeWorldNumber = 1;
      activeWorldId = 'world_1';
      updateWorldHeaderUI(1);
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

  function getOutfitById(id) {
    return OUTFIT_SHOP_ITEMS.find((item) => item.id === id) || OUTFIT_SHOP_ITEMS[0];
  }

  function applyEquippedOutfitVisual() {
    const outfit = getOutfitById(equippedOutfitId);
    const showVisual = Boolean(coatEquipped || equippedOutfitId !== OUTFIT_SHOP_ITEMS[0].id);
    fittedCoat.mat.color.setHex(outfit.colorHex);
    fittedCoat.group.visible = showVisual;
    onCoatChange?.(false, outfit.colorHex);
  }

  function updateRebirthButtonState() {
    const btn = document.getElementById('open-rebirth-btn');
    if (!btn) return;
    rebirthUnlocked = areAllFiveFloorsCompleted() || rebirthPortalActive;
    if (rebirthUnlocked) {
      btn.style.opacity = '1';
      btn.title = 'متاح الآن بعد إتمام الأدوار';
    } else {
      btn.style.opacity = '0.55';
      btn.title = 'يُفتح بعد إتمام الـ 5 أدوار في المرحلة';
    }
  }

  function renderCodexModal() {
    const container = document.getElementById('codex-items-container');
    const progEl = document.getElementById('codex-progress');
    if (!container) return;

    const allMaterials = [];
    for (const part of PARTS_DATA) {
      for (const fl of part.floors) {
        for (const m of fl.materials) {
          if (!allMaterials.some((x) => x.id === m.id)) {
            allMaterials.push(m);
          }
        }
      }
    }

    if (progEl) {
      progEl.textContent = `${discoveredMaterials.length} / ${allMaterials.length}`;
    }

    container.innerHTML = allMaterials
      .map((m) => {
        const unlocked = discoveredMaterials.includes(m.id);
        const note = CHEMICAL_CODEX_NOTES[m.id] || 'مركب كيميائي ضمن سلاسل الإنتاج والتجارب في العلوم المتكاملة.';
        return `
          <div style="padding:10px;margin-bottom:8px;border-radius:12px;border:1px solid ${
            unlocked ? 'rgba(74,222,128,0.4)' : 'rgba(148,163,184,0.2)'
          };background:${unlocked ? 'rgba(22,163,74,0.12)' : 'rgba(30,41,59,0.5)'};">
            <div style="display:flex;justify-content:space-between;font-weight:bold;">
              <span>${unlocked ? `${m.name} (${m.formula})` : '??? مادة غير مكتشفة'}</span>
              <span style="color:#fde047;">${unlocked ? formatMoney(m.baseValue) : 'مغلق'}</span>
            </div>
            <p style="margin:6px 0 0;font-size:0.8rem;color:#cbd5e1;">
              ${unlocked ? note : 'شغّل الآلات في الأدوار لاكتشاف المادة وتسجيل معلومتها العلمية.'}
            </p>
          </div>
        `;
      })
      .join('');
  }

  function recordMaterialDiscovery(mat) {
    if (!mat || !mat.id) return;
    if (!discoveredMaterials.includes(mat.id)) {
      discoveredMaterials.push(mat.id);
      if (!isRestoringSave) {
        onToast?.(`✨ اكتشاف مادة جديدة: ${mat.name} (${mat.formula})`);
      }
      renderCodexModal();
    }
  }

  function renderShopModal() {
    const container = document.getElementById('shop-items-container');
    if (!container) return;

    container.innerHTML = OUTFIT_SHOP_ITEMS.map((item) => {
      const owned = ownedOutfits.includes(item.id);
      const equipped = equippedOutfitId === item.id;
      const swatchColor = `#${item.colorHex.toString(16).padStart(6, '0')}`;

      let btnLabel = `شراء (${formatPriceText(item.price)})`;
      if (equipped) btnLabel = 'مرتدى حاليًا ✓';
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
          };color:#fff;">
            ${btnLabel}
          </button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('button[data-outfit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-outfit-id');
        const item = getOutfitById(id);
        if (ownedOutfits.includes(id)) {
          equippedOutfitId = id;
          coatEquipped = true;
          applyEquippedOutfitVisual();
          saveProgress();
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
          saveProgress();
          renderShopModal();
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
    const canDoRebirth = areAllFiveFloorsCompleted() || rebirthPortalActive;
    const nextTierIdx = Math.min(rebirthCount, REBIRTH_TIERS.length - 1);
    const tierInfo = REBIRTH_TIERS[nextTierIdx];

    if (!canDoRebirth) {
      container.innerHTML = `
        <div style="padding:14px;border-radius:12px;background:rgba(245,158,11,0.12);border:1px solid rgba(251,191,36,0.4);margin-bottom:12px;">
          <div style="font-weight:bold;color:#fde047;margin-bottom:6px;">🔒 الـ Rebirth مقفول حالياً</div>
          <p style="margin:0;font-size:0.84rem;color:#e2e8f0;">
            لازم تخلص الأدوار أولاً قبل تنفيذ الـ Rebirth. المكتمل حالياً: <b>${doneFloors} / ${totalFloors}</b> أدوار.
          </p>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <p style="margin-top:0;color:#e2e8f0;font-size:0.88rem;">
        المرحلة الحالية: <b>Rebirth ${rebirthCount} / ${REBIRTH_TIERS.length}</b> — ${tierInfo.title}
      </p>
      <div style="padding:10px;border-radius:12px;background:rgba(34,197,94,0.12);border:1px solid rgba(74,222,128,0.35);margin-bottom:10px;">
        <div style="font-weight:bold;color:#86efac;margin-bottom:4px;">ما سيستمر معك:</div>
        <ul style="margin:0;padding-right:18px;font-size:0.82rem;">
          ${tierInfo.keeps.map((k) => `<li>${k}</li>`).join('')}
          <li>مضاعف أرباح دائم: ×${tierInfo.permanentMoneyMult} وسرعة إنتاج ×${tierInfo.permanentSpeedMult}</li>
        </ul>
      </div>
      <div style="padding:10px;border-radius:12px;background:rgba(239,68,68,0.12);border:1px solid rgba(248,113,113,0.35);margin-bottom:14px;">
        <div style="font-weight:bold;color:#fca5a5;margin-bottom:4px;">ما سيتجدد في الجولة:</div>
        <ul style="margin:0;padding-right:18px;font-size:0.82rem;">
          ${tierInfo.resets.map((r) => `<li>${r}</li>`).join('')}
        </ul>
      </div>
      <button id="confirm-rebirth-btn" type="button" style="width:100%;padding:10px;border-radius:12px;border:none;background:#7c4dff;color:#fff;font-weight:bold;cursor:pointer;">
        تأكيد تنفيذ Rebirth الآن ♻️
      </button>
    `;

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
      const doneFloors = getCompletedFloorsCount();
      const totalFloors = floorRuntime.length || 5;
      onToast?.(`الـ Rebirth يتفتح بعد إنهاء الـ 5 أدوار (${doneFloors}/${totalFloors})`);
      return;
    }
    renderRebirthModal();
    document.getElementById('rebirth-modal')?.classList.add('open');
  });

  function refreshHud() {
    const part = getCurrentPart();
    if (partBadge) partBadge.textContent = `P${part.partNumber}${rebirthCount > 0 ? `·R${rebirthCount}` : ''}`;
    if (moneyText) moneyText.textContent = formatPriceText(money);
    if (rateText) rateText.textContent = `(+${formatPriceText(incomePerSec)}/ث)`;
    updateRebirthButtonState();
  }

  function updateWorldLeaderboardUI(playerStateRef = null) {
    const firstNameEl = document.getElementById('lb-first-name');
    const firstMoneyEl = document.getElementById('lb-first-money');
    const listEl = document.getElementById('lb-players-list');
    const myPosEl = document.getElementById('lb-my-pos');
    const myMoneyEl = document.getElementById('lb-my-money');

    const baseEntries = Array.isArray(leaderboard.getEntries?.())
      ? leaderboard.getEntries()
      : [{ id: 'me', name: 'محمد', money, isMe: true }];

    const livePeers = Array.from(remotePeers.values()).map((p, idx) => ({
      id: p.id || `peer_${idx}`,
      name: p.name || 'لاعب',
      part: p.part || 1,
      money: Number(p.money) || 0,
      isMe: false,
    }));

    const meEntry = {
      id: 'me',
      name: 'محمد',
      part: getCurrentPart().partNumber,
      money,
      isMe: true,
    };

    const merged = [meEntry, ...livePeers];
    for (const b of baseEntries) {
      if (b.isMe) continue;
      if (merged.length >= WORLD_MAX_PLAYERS) break;
      merged.push(b);
    }

    const entries = merged.slice(0, WORLD_MAX_PLAYERS).sort((a, b) => (b.money || 0) - (a.money || 0));

    const first = entries[0];
    if (first && firstNameEl) firstNameEl.textContent = first.name || '---';
    if (first && firstMoneyEl) firstMoneyEl.textContent = formatPriceText(first.money || 0);

    const myIdx = entries.findIndex((e) => e.isMe);
    if (myPosEl) myPosEl.textContent = `#${myIdx >= 0 ? myIdx + 1 : 1}`;
    if (myMoneyEl) myMoneyEl.textContent = formatPriceText(money);

    if (listEl) {
      listEl.innerHTML = entries
        .map(
          (row, idx) => `
          <div class="lb-row ${row.isMe ? 'is-me' : ''}">
            <span>#${idx + 1} ${row.name}</span>
            <span>${formatPriceText(row.money || 0)}</span>
          </div>
        `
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

      const scale = 1.45;
      const cx = w / 2;
      const cy = h / 2;
      const toMapX = (wx) => Math.max(8, Math.min(w - 8, cx + wx * scale));
      const toMapY = (wz) => Math.max(8, Math.min(h - 8, cy + wz * scale));

      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(toMapX(0) - 5, toMapY(0) - 5, 10, 10);

      ctx.fillStyle = '#f472b6';
      ctx.beginPath();
      ctx.arc(toMapX(SHOP_CIRCLE_POS.x), toMapY(SHOP_CIRCLE_POS.z), 4, 0, Math.PI * 2);
      ctx.fill();

      for (const peer of remotePeers.values()) {
        if (!peer.pos) continue;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(toMapX(peer.pos.x), toMapY(peer.pos.z), 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(toMapX(pPos.x), toMapY(pPos.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function saveProgress() {
    try {
      const pPos = getPlayerPos?.();
      const payload = {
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
      };
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
    } catch (_) {}
  }

  function loadSavedProgress() {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }
function showNeedMoney(cost, label) {
    if (buyCooldown > 0) return;
    buyCooldown = 1.4;
    onToast?.(`محتاج ${formatPriceText(cost)} لـ ${label} (معاك ${formatPriceText(money)})`);
  }

  function createBuyPad(pos, colorHex = 0x4ade80, labelText = '') {
    const group = new THREE.Group();
    group.position.copy(pos);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.58, 0.88, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    group.add(ring);

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(0.54, 32),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
      })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.045;
    group.add(fill);

    if (labelText) {
      const sprite = makeTextSprite(labelText);
      sprite.position.set(0, 1.35, 0);
      group.add(sprite);
    }

    scene.add(group);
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
  const shopCircleFill = new THREE.Mesh(
    new THREE.CircleGeometry(1.02, 36),
    new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    })
  );
  shopCircleFill.rotation.x = -Math.PI / 2;
  shopCircleFill.position.y = 0.045;
  const shopLabel = makeTextSprite('👕 محل الملابس (قف على الدايرة)', 'rgba(8, 47, 73, 0.9)', '#bae6fd');
  shopLabel.position.set(0, 1.65, 0);
  shopBoothGroup.add(shopRing, shopCircleFill, shopLabel);
  scene.add(shopBoothGroup);

  const coatRedPadGroup = new THREE.Group();
  coatRedPadGroup.visible = false;
  const redSquare = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 1.35),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    })
  );
  redSquare.rotation.x = -Math.PI / 2;
  redSquare.position.y = 0.04;
  const redBorder = new THREE.Mesh(
    new THREE.RingGeometry(0.76, 0.92, 4),
    new THREE.MeshBasicMaterial({ color: 0xf87171, side: THREE.DoubleSide })
  );
  redBorder.rotation.x = -Math.PI / 2;
  redBorder.rotation.z = Math.PI / 4;
  redBorder.position.y = 0.045;
  const coatPadLabel = makeTextSprite('بالطو المعمل (لبس/خلع)', 'rgba(127, 29, 29, 0.9)', '#fecaca');
  coatPadLabel.position.set(0, 1.3, 0);
  coatRedPadGroup.add(redSquare, redBorder, coatPadLabel);
  scene.add(coatRedPadGroup);

  function setCoatState(equipped) {
    if (!coatOwned) return;
    coatEquipped = Boolean(equipped);
    applyEquippedOutfitVisual();
    saveProgress();
  }

  const rebirthGroup = new THREE.Group();
  rebirthGroup.position.set(0, 0, 0);
  rebirthGroup.visible = false;

  const outerVortex = new THREE.Mesh(
    new THREE.TorusGeometry(2.1, 0.16, 16, 48),
    new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x7e22ce,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    })
  );
  outerVortex.position.y = 2.1;
  rebirthGroup.add(outerVortex);

  const innerCore = new THREE.Mesh(
    new THREE.CylinderGeometry(1.65, 1.65, 0.08, 36),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    })
  );
  innerCore.rotation.x = Math.PI / 2;
  innerCore.position.y = 2.1;
  rebirthGroup.add(innerCore);
  scene.add(rebirthGroup);

  let worldGroup = new THREE.Group();
  scene.add(worldGroup);

  let floorRuntime = [];
  let activePad = null;
  let drops = [];
  let spawnTimer = 0;
  let shopModalAutoOpened = false;

  let roadMesh = null;
  let greeneryGroup = null;
  let exportTruck = null;
  let truckState = 'idle';
  let truckTimer = 0;
  let pendingExportValue = 0;

  function clearWorld() {
    for (const d of drops) {
      scene.remove(d.mesh);
    }
    drops = [];

    if (activePad?.group) {
      scene.remove(activePad.group);
      activePad = null;
    }

    promptEl.style.display = 'none';
    coatRedPadGroup.visible = false;
    rebirthPortalActive = false;
    rebirthTriggered = false;
    rebirthGroup.visible = false;

    scene.remove(worldGroup);
    worldGroup = new THREE.Group();
    scene.add(worldGroup);

    floorRuntime = [];
    roadMesh = null;
    greeneryGroup = null;
    exportTruck = null;
    truckState = 'idle';
    truckTimer = 0;
    pendingExportValue = 0;
  }

  function buildFloorStructure(floorData, floorIdx) {
    const yBase = floorIdx * FLOOR_HEIGHT;
    const fGroup = new THREE.Group();
    fGroup.position.set(0, yBase, 0);
    worldGroup.add(fGroup);

    const slabThickness = 0.36;
    const floorSlab = new THREE.Mesh(
      new THREE.BoxGeometry(11, slabThickness, 9),
      new THREE.MeshStandardMaterial({
        color: floorIdx % 2 === 0 ? 0xe2e8f0 : 0xcbd5e1,
        roughness: 0.72,
      })
    );
    floorSlab.position.set(0, -slabThickness / 2, 0);
    floorSlab.receiveShadow = true;
    fGroup.add(floorSlab);

    if (floorIdx > 0) {
      const pipeMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.45, roughness: 0.35 });
      const riserPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, FLOOR_HEIGHT, 14), pipeMat);
      riserPipe.position.set(4.6, -FLOOR_HEIGHT / 2, -3.5);
      fGroup.add(riserPipe);
    }

    const beltX = BELT_BASE_X - (floorIdx % 2 === 0 ? 0 : 1.1);
    const beltGroup = new THREE.Group();
    beltGroup.position.set(beltX, 0.14, BELT_BASE_Z);
    fGroup.add(beltGroup);

    const beltBed = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.22, BELT_LENGTH),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.35, roughness: 0.45 })
    );
    beltBed.castShadow = true;
    beltGroup.add(beltBed);

    const beltStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.05, BELT_LENGTH - 0.16),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35 })
    );
    beltStripe.position.y = 0.11;
    beltGroup.add(beltStripe);

    const rollerGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.2, 14);
    rollerGeo.rotateZ(Math.PI / 2);
    const rollerMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.35 });
    for (const rz of [-BELT_HALF_LEN + 0.15, 0, BELT_HALF_LEN - 0.15]) {
      const roller = new THREE.Mesh(rollerGeo, rollerMat);
      roller.position.set(0, 0.04, rz);
      beltGroup.add(roller);
    }

    const dropperMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.95, 0.88),
      new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.38 })
    );
    dropperMesh.position.set(beltX, 1.15, BELT_BASE_Z - BELT_HALF_LEN - 0.35);
    dropperMesh.castShadow = true;
    fGroup.add(dropperMesh);

    const collectorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.38, 0.28, 0.98),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.38 })
    );
    collectorMesh.position.set(beltX, 0.14, BELT_BASE_Z + BELT_HALF_LEN + 0.55);
    fGroup.add(collectorMesh);
const machineMeshes = [];
    const colliders = [];

    floorData.machines.forEach((m, mIdx) => {
      const mGroup = new THREE.Group();
      const mz = BELT_BASE_Z + m.zOffset;
      mGroup.position.set(beltX, 0.14, mz);
      mGroup.visible = false;

      const leftPillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 1.1, 0.46),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
      );
      leftPillar.position.set(-0.55, 0.55, 0);
      leftPillar.castShadow = true;

      const rightPillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 1.1, 0.46),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
      );
      rightPillar.position.set(0.55, 0.55, 0);
      rightPillar.castShadow = true;

      const topHood = new THREE.Mesh(
        new THREE.BoxGeometry(1.34, 0.28, 0.5),
        new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.32 })
      );
      topHood.position.set(0, 1.15, 0);
      topHood.castShadow = true;

      const statusLed = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0x4ade80 })
      );
      statusLed.position.set(0, 1.35, 0);

      // تدرج واضح في ارتفاع وإزاحة اللافتات لمنع التداخل
      const labelY = 1.56 + (mIdx % 3) * 0.42;
      const labelX = (mIdx % 2 === 0 ? -1 : 1) * 0.45;
      const mLabel = makeTextSprite(`${m.name} (×${m.mult})`, 'rgba(15, 23, 42, 0.88)', '#e0f2fe');
      mLabel.position.set(labelX, labelY, 0);
      mLabel.scale.set(1.75, 0.42, 1);
      mGroup.add(leftPillar, rightPillar, topHood, statusLed, mLabel);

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

    const lightGroup = new THREE.Group();
    lightGroup.visible = false;

    const ceilingMount = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.3 })
    );
    ceilingMount.position.set(0, 2.86, 0);

    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.42, 10),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    cord.position.set(0, 2.65, 0);

    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 0.28, 20, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        metalness: 0.5,
        roughness: 0.35,
        side: THREE.DoubleSide,
      })
    );
    shade.position.set(0, 2.42, 0);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 16),
      new THREE.MeshStandardMaterial({
        color: 0xfffbeb,
        emissive: 0xfef08a,
        emissiveIntensity: 0.55,
        roughness: 0.2,
      })
    );
    bulb.position.set(0, 2.34, 0);

    const pointLight = new THREE.PointLight(0xfffbeb, 1.2, 11);
    pointLight.position.set(0, 2.1, 0);
    lightGroup.add(ceilingMount, cord, shade, bulb, pointLight);
    fGroup.add(lightGroup);

    const cratesGroup = new THREE.Group();
    cratesGroup.visible = false;
    const crateColors = [0xd97706, 0x2563eb, 0x059669];
    for (let i = 0; i < 3; i++) {
      const cx = -4.2 + i * 0.9;
      const cz = -3.5;
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.75, 0.75),
        new THREE.MeshStandardMaterial({ color: crateColors[i % crateColors.length], roughness: 0.65 })
      );
      crate.position.set(cx, 0.375, cz);
      crate.castShadow = true;
      cratesGroup.add(crate);
      colliders.push({
        minX: cx - 0.4,
        maxX: cx + 0.4,
        minZ: cz - 0.4,
        maxZ: cz + 0.4,
        yMin: yBase,
        yMax: yBase + 0.8,
        activeWhen: () => cratesGroup.visible,
      });
    }
    fGroup.add(cratesGroup);

    const shapesGroup = new THREE.Group();
    shapesGroup.visible = false;
    const deco1 = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3 })
    );
    deco1.position.set(-4.2, 0.75, 3.1);
    const deco2 = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.13, 12, 24),
      new THREE.MeshStandardMaterial({ color: 0xdb2777, roughness: 0.3 })
    );
    deco2.position.set(-3.0, 0.7, 3.1);
    shapesGroup.add(deco1, deco2);
    fGroup.add(shapesGroup);

    const wallGroup = new THREE.Group();
    wallGroup.visible = false;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(11, 2.4, 0.24), wallMat);
    backWall.position.set(0, 1.2, -4.35);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.4, 8.8), wallMat);
    leftWall.position.set(-5.35, 1.2, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.4, 8.8), wallMat);
    rightWall.position.set(5.35, 1.2, 0);
    wallGroup.add(backWall, leftWall, rightWall);
    fGroup.add(wallGroup);

    colliders.push(
      { minX: -5.52, maxX: 5.52, minZ: -4.52, maxZ: -4.18, yMin: yBase, yMax: yBase + 2.5, activeWhen: () => wallGroup.visible },
      { minX: -5.52, maxX: -5.18, minZ: -4.45, maxZ: 4.45, yMin: yBase, yMax: yBase + 2.5, activeWhen: () => wallGroup.visible },
      { minX: 5.18, maxX: 5.52, minZ: -4.45, maxZ: 4.45, yMin: yBase, yMax: yBase + 2.5, activeWhen: () => wallGroup.visible }
    );

    let coatStandGroup = null;
    let coatRedPadPos = null;
    if (floorData.hasLabCoat) {
      coatStandGroup = new THREE.Group();
      coatStandGroup.position.set(-2.5, 0, 1.2);
      coatStandGroup.visible = false;

      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 1.8, 12),
        new THREE.MeshStandardMaterial({ color: 0x475569 })
      );
      pole.position.y = 0.9;
      const robe = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.85, 0.3),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 })
      );
      robe.position.y = 1.15;
      coatStandGroup.add(pole, robe);
      fGroup.add(coatStandGroup);

      coatRedPadPos = new THREE.Vector3(-2.5, yBase, 2.55);
    }

    let trophyMesh = null;
    if (floorData.hasTrophy) {
      trophyMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.7, 1),
        new THREE.MeshStandardMaterial({
          color: 0xeab308,
          roughness: 0.25,
        })
      );
      trophyMesh.position.set(0, 1.25, 2.4);
      trophyMesh.visible = false;
      fGroup.add(trophyMesh);
    }

    let stairsGroup = null;
    const stairPos = new THREE.Vector3(0, yBase, 3.3);
    if (floorIdx < 4) {
      stairsGroup = new THREE.Group();
      stairsGroup.position.set(0, 0, 3.3);
      stairsGroup.visible = false;
      const stepCount = 12;
      for (let s = 0; s < stepCount; s++) {
        const stepH = ((s + 1) / stepCount) * FLOOR_HEIGHT;
        const step = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, stepH, 0.34),
          new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55 })
        );
        step.position.set(0, stepH / 2, -s * 0.34);
        step.castShadow = true;
        step.receiveShadow = true;
        stairsGroup.add(step);
      }
      fGroup.add(stairsGroup);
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
          if (!isRestoringSave) {
            onToast?.(`تم بناء ${mEntry.data.name} (×${mEntry.data.mult})`);
          }
        },
      });
    }

    steps.push({
      label: 'لمبة المعمل',
      cost: floorData.extras.lightCost,
      padText: `لمبة المعمل — ${formatPriceText(floorData.extras.lightCost)}`,
      pos: new THREE.Vector3(-1.8, yBase, -2.3),
      color: 0xeab308,
      onBuy: () => {
        lightGroup.visible = true;
        if (!isRestoringSave) onToast?.('تم تركيب لمبة المعمل!');
      },
    });

    steps.push({
      label: 'صناديق المعمل',
      cost: floorData.extras.cratesCost,
      padText: `صناديق المعمل — ${formatPriceText(floorData.extras.cratesCost)}`,
      pos: new THREE.Vector3(-3.2, yBase, -2.3),
      color: 0xf59e0b,
      onBuy: () => {
        cratesGroup.visible = true;
        if (!isRestoringSave) onToast?.('تم إضافة صناديق التخزين!');
      },
    });

    steps.push({
      label: 'أشكال ومجسمات الدور',
      cost: floorData.extras.shapesCost,
      padText: `مجسمات الدور — ${formatPriceText(floorData.extras.shapesCost)}`,
      pos: new THREE.Vector3(-3.5, yBase, 1.6),
      color: 0x0284c7,
      onBuy: () => {
        shapesGroup.visible = true;
        if (!isRestoringSave) onToast?.('تم إضافة المجسمات المعملية!');
      },
    });

    steps.push({
      label: 'سور الدور',
      cost: floorData.extras.wallCost,
      padText: `سور الدور — ${formatPriceText(floorData.extras.wallCost)}`,
      pos: new THREE.Vector3(-1.5, yBase, 1.6),
      color: 0x64748b,
      onBuy: () => {
        wallGroup.visible = true;
        if (!isRestoringSave) onToast?.('تم بناء سور الدور وحمايته!');
      },
    });

    if (floorData.hasLabCoat && coatStandGroup) {
      steps.push({
        label: 'بالطو المعمل الأبيض',
        cost: floorData.coatCost,
        padText: `بالطو المعمل — ${formatPriceText(floorData.coatCost)}`,
        pos: new THREE.Vector3(-2.5, yBase, 0.1),
        color: 0x0ea5e9,
        onBuy: () => {
          coatStandGroup.visible = true;
          coatOwned = true;
          if (!ownedOutfits.includes('coat_lab_white')) ownedOutfits.push('coat_lab_white');
          equippedOutfitId = 'coat_lab_white';
          setCoatState(true);
          if (coatRedPadPos) {
            coatRedPadGroup.position.copy(coatRedPadPos);
            coatRedPadGroup.visible = true;
          }
          if (!isRestoringSave) onToast?.('لبست البالطو الأبيض! اقف على المربع الأحمر لخلعه أو لبسه');
        },
      });
    }

    if (floorData.unlockExport) {
      steps.push({
        label: 'تمديد الشارع الخارجي',
        cost: floorData.roadCost,
        padText: `الشارع الخارجي — ${formatPriceText(floorData.roadCost)}`,
        pos: new THREE.Vector3(0, yBase, -3.3),
        color: 0x475569,
        onBuy: () => {
          ensureRoadBuilt();
          if (!isRestoringSave) onToast?.('تم بناء الشارع الخارجي للتصدير');
        },
      });

      steps.push({
        label: 'الزرع والأشجار بالخارج',
        cost: floorData.greeneryCost,
        padText: `الزرع والأشجار — ${formatPriceText(floorData.greeneryCost)}`,
        pos: new THREE.Vector3(1.6, yBase, -3.3),
        color: 0x16a34a,
        onBuy: () => {
          ensureGreeneryBuilt();
          if (!isRestoringSave) onToast?.('تمت زراعة المساحة الخارجية والأشجار');
        },
      });

      steps.push({
        label: 'عربية التصدير الكبيرة',
        cost: floorData.truckCost,
        padText: `عربية التصدير — ${formatPriceText(floorData.truckCost)}`,
        pos: new THREE.Vector3(-1.6, yBase, -3.3),
        color: 0x0284c7,
        onBuy: () => {
          ensureRoadBuilt();
          ensureExportTruckBuilt();
          if (!isRestoringSave) onToast?.('عربية التصدير جاهزة لتحميل الشحنات وتصديرها للخارج');
        },
      });
    }

    if (floorData.hasTrophy && trophyMesh) {
      steps.push({
        label: 'درع قمة المصنع',
        cost: floorData.trophyCost,
        padText: `درع القمة — ${formatPriceText(floorData.trophyCost)}`,
        pos: new THREE.Vector3(0, yBase, 1.3),
        color: 0xeab308,
        onBuy: () => {
          trophyMesh.visible = true;
          if (!isRestoringSave) onToast?.('مبروك! قفلت الدور الخامس بنجاح');
        },
      });
    }

    if (stairsGroup && floorData.extras.nextFloorCost > 0) {
      steps.push({
        label: `سلم الدور ${floorIdx + 2}`,
        cost: floorData.extras.nextFloorCost,
        padText: `سلم الدور ${floorIdx + 2} — ${formatPriceText(floorData.extras.nextFloorCost)}`,
        pos: new THREE.Vector3(0, yBase, 2.0),
        color: 0x16a34a,
        onBuy: () => {
          stairsGroup.visible = true;
          activateFloor(floorIdx + 1);
          if (!isRestoringSave) onToast?.(`تم فتح سلم الدور ${floorIdx + 2}!`);
        },
      });
    }

    return {
      floorIdx,
      yBase,
      beltX,
      beltGroup,
      machineMeshes,
      colliders,
      steps,
      stepIndex: 0,
      completed: false,
      stairPos,
      stairsReady: () => Boolean(stairsGroup?.visible),
      coatStandGroup,
      coatRedPadPos,
    };
  }

  function ensureRoadBuilt() {
    if (roadMesh) return;
    roadMesh = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 0.1, 34),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 })
    );
    roadMesh.position.set(0, 0.03, -22);
    roadMesh.receiveShadow = true;
    worldGroup.add(roadMesh);
  }

  function ensureGreeneryBuilt() {
    if (greeneryGroup) return;
    greeneryGroup = new THREE.Group();
    const treeOffsets = [
      [-6.5, -10], [6.5, -10], [-7.5, -18], [7.5, -18], [-6.5, -26], [6.5, -26],
    ];
    for (const [tx, tz] of treeOffsets) {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.3, 1.4, 8),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 })
      );
      trunk.position.set(tx, 0.7, tz);
      trunk.castShadow = true;
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(1.2, 2.4, 10),
        new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 })
      );
      crown.position.set(tx, 2.3, tz);
      crown.castShadow = true;
      greeneryGroup.add(trunk, crown);
    }
    worldGroup.add(greeneryGroup);
  }

  function ensureExportTruckBuilt() {
    if (exportTruck) return;
    exportTruck = new THREE.Group();
    exportTruck.position.set(0, 0.12, -8);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 1.4, 3.8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
    );
    body.position.y = 0.7;
    body.castShadow = true;
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 1.1, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 })
    );
    cab.position.set(0, 0.55, -2.35);
    cab.castShadow = true;

    exportTruck.add(body, cab);
    worldGroup.add(exportTruck);
  }

  function setNextPadForFloor(fRuntime) {
    if (activePad?.group) {
      scene.remove(activePad.group);
      activePad = null;
    }

    if (fRuntime.stepIndex >= fRuntime.steps.length) {
      fRuntime.completed = true;
      checkAllFloorsCompleted();
      return;
    }

    const currentStep = fRuntime.steps[fRuntime.stepIndex];
    activePad = createBuyPad(currentStep.pos, currentStep.color, currentStep.padText);
  }

  function activateFloor(idx) {
    const fRuntime = floorRuntime[idx];
    if (!fRuntime) return;
    if (!activePad && !fRuntime.completed) {
      setNextPadForFloor(fRuntime);
    }
  }

  function checkAllFloorsCompleted() {
    const allDone = areAllFiveFloorsCompleted();
    if (allDone && !rebirthPortalActive) {
      rebirthUnlocked = true;
      rebirthPortalActive = true;
      rebirthGroup.visible = true;
      updateRebirthButtonState();
      if (!isRestoringSave) {
        onToast?.('اكتمل بناء الأدوار! تم فتح الـ Rebirth — ادخل البوابة في المنتصف أو اضغط Rebirth');
      }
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
        const targetSteps = Math.max(0, Math.min(fRuntime.steps.length, Number(savedFloorSteps[i]) || 0));
        for (let s = 0; s < targetSteps; s++) {
          fRuntime.steps[s].onBuy();
          fRuntime.stepIndex += 1;
        }
        if (fRuntime.stepIndex >= fRuntime.steps.length) {
          fRuntime.completed = true;
        }
      }
      isRestoringSave = false;
    }

    const nextUnfinished = floorRuntime.findIndex((f) => !f.completed);
    if (nextUnfinished >= 0) {
      activateFloor(nextUnfinished);
      checkAllFloorsCompleted();
    } else {
      activateFloor(0);
    }

    updateRebirthButtonState();
    refreshHud();
    onPartChange?.(partData);
  }

  function triggerRebirth() {
    if (!areAllFiveFloorsCompleted() && !rebirthPortalActive) {
      onToast?.('لازم تخلص الـ 5 أدوار أولاً لفتح الـ Rebirth');
      return;
    }
    if (rebirthTriggered) return;
    rebirthTriggered = true;

    if (partIndex < PARTS_DATA.length - 1) {
      const nextIdx = partIndex + 1;
      rebirthCount = Math.min(REBIRTH_TIERS.length, rebirthCount + 1);
      money = 0;
      recentEarned = 0;
      incomePerSec = 0;
      loadPart(nextIdx);
      setPlayerPos?.(0, 0, 2.2);
      saveProgress();
      onToast?.(`انتقلت إلى ${PARTS_DATA[nextIdx].name} (Rebirth ${rebirthCount})!`);
    } else {
      rebirthCount = REBIRTH_TIERS.length;
      onToast?.('أنت الآن في قمة Part 3 — أنهيت كل المراحل بنجاح');
      rebirthTriggered = false;
    }
  }

  function spawnDropOnFloor(fRuntime) {
    const partData = getCurrentPart();
    const floorData = partData.floors[fRuntime.floorIdx];
    if (!floorData || !floorData.materials.length) return;

    const unlockedMachines = fRuntime.machineMeshes.filter((m) => m.unlocked);
    const matPool = floorData.materials;
    const mat = matPool[Math.floor(Math.random() * matPool.length)];
    recordMaterialDiscovery(mat);

    const rb = getRebirthBonuses();
    let mult = (partData.moneyMultiplier || 1) * rb.moneyMult;
    for (const m of unlockedMachines) {
      mult *= m.data.mult;
    }

    const mesh = new THREE.Mesh(
      createMaterialGeometry(mat.shape, mat.scale),
      new THREE.MeshStandardMaterial({
        color: mat.color,
        roughness: 0.35,
        metalness: 0.15,
      })
    );
    mesh.castShadow = true;

    const startZ = BELT_BASE_Z - BELT_HALF_LEN + 0.35;
    mesh.position.set(fRuntime.beltX, fRuntime.yBase + 0.42, startZ);
    scene.add(mesh);

    drops.push({
      mesh,
      floorIdx: fRuntime.floorIdx,
      z: startZ,
      endZ: BELT_BASE_Z + BELT_HALF_LEN + 0.35,
      value: mat.baseValue * mult,
    });
  }

  function updateDropsAndExport(dt) {
    const partData = getCurrentPart();
    const rb = getRebirthBonuses();
    const effSpawnInterval = Math.max(0.25, partData.spawnInterval / rb.speedMult);
    const effBeltSpeed = partData.beltSpeed * rb.speedMult;

    let totalRate = 0;
for (const fRuntime of floorRuntime) {
      const unlockedCount = fRuntime.machineMeshes.filter((m) => m.unlocked).length;
      if (unlockedCount === 0) continue;

      const floorData = partData.floors[fRuntime.floorIdx];
      let mult = (partData.moneyMultiplier || 1) * rb.moneyMult;
      for (const m of fRuntime.machineMeshes) {
        if (m.unlocked) mult *= m.data.mult;
      }
      const avgMat =
        floorData.materials.reduce((acc, item) => acc + item.baseValue, 0) /
        Math.max(1, floorData.materials.length);
      totalRate += (avgMat * mult) / effSpawnInterval;
    }

    incomePerSec = totalRate;

    spawnTimer += dt;
    if (spawnTimer >= effSpawnInterval) {
      spawnTimer = 0;
      for (const fRuntime of floorRuntime) {
        const hasMachine = fRuntime.machineMeshes.some((m) => m.unlocked);
        if (hasMachine) {
          spawnDropOnFloor(fRuntime);
        }
      }
    }

    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.z += effBeltSpeed * dt;
      d.mesh.position.z = d.z;
      d.mesh.rotation.y += 2.2 * dt;

      if (d.z >= d.endZ) {
        if (exportTruck && truckState === 'idle') {
          pendingExportValue += d.value;
          if (pendingExportValue >= 250 * partData.costMultiplier) {
            truckState = 'outbound';
            truckTimer = 0;
          } else {
            money += d.value;
            recentEarned += d.value;
          }
        } else {
          money += d.value;
          recentEarned += d.value;
        }

        scene.remove(d.mesh);
        drops.splice(i, 1);
      }
    }

    if (exportTruck && truckState !== 'idle') {
      if (truckState === 'outbound') {
        exportTruck.position.z -= 7.5 * dt;
        if (exportTruck.position.z <= -36) {
          exportTruck.visible = false;
          truckState = 'waiting';
          truckTimer = 3.5;
        }
      } else if (truckState === 'waiting') {
        truckTimer -= dt;
        if (truckTimer <= 0) {
          const payout = pendingExportValue * 1.35;
          pendingExportValue = 0;
          money += payout;
          recentEarned += payout;
          exportTruck.position.z = -36;
          exportTruck.visible = true;
          truckState = 'returning';
        }
      } else if (truckState === 'returning') {
        exportTruck.position.z += 8.5 * dt;
        if (exportTruck.position.z >= -8) {
          exportTruck.position.z = -8;
          truckState = 'idle';
        }
      }
    }

    earnedTimer += dt;
    if (earnedTimer >= 1) {
      earnedTimer = 0;
      recentEarned = 0;
    }
  }

  function updateInteractions(dt) {
    if (buyCooldown > 0) buyCooldown -= dt;
    if (coatToggleCooldown > 0) coatToggleCooldown -= dt;

    const pPos = getPlayerPos?.();
    if (!pPos) {
      promptEl.style.display = 'none';
      return;
    }

    let nearPrompt = '';

    const shopModal = document.getElementById('shop-modal');
    const sdx = pPos.x - SHOP_CIRCLE_POS.x;
    const sdz = pPos.z - SHOP_CIRCLE_POS.z;
    const onShopCircle = Math.abs(pPos.y - SHOP_CIRCLE_POS.y) < 1.8 && sdx * sdx + sdz * sdz < 1.55 * 1.55;

    if (onShopCircle) {
      nearPrompt = '👕 متجر الملابس';
      if (!shopModalAutoOpened && shopModal) {
        shopModalAutoOpened = true;
        renderShopModal();
        shopModal.classList.add('open');
      }
    } else if (shopModalAutoOpened) {
      shopModalAutoOpened = false;
      shopModal?.classList.remove('open');
    }

    for (const fRuntime of floorRuntime) {
      if (fRuntime.completed || fRuntime.stepIndex >= fRuntime.steps.length) continue;
      const step = fRuntime.steps[fRuntime.stepIndex];
      const dx = pPos.x - step.pos.x;
      const dz = pPos.z - step.pos.z;
      const dy = Math.abs(pPos.y - step.pos.y);
      const distSq = dx * dx + dz * dz;

      if (dy < 1.8 && distSq < 2.2 * 2.2) {
        nearPrompt = step.padText;
      }

      if (dy < 1.8 && distSq < 1.15 * 1.15) {
        if (money >= step.cost) {
          money -= step.cost;
          fRuntime.stepIndex += 1;
          step.onBuy();
          setNextPadForFloor(fRuntime);
          refreshHud();
          saveProgress();
        } else {
          showNeedMoney(step.cost, step.label);
        }
        break;
      }
    }

    if (coatOwned && coatRedPadGroup.visible && coatToggleCooldown <= 0) {
      const cx = coatRedPadGroup.position.x;
      const cy = coatRedPadGroup.position.y;
      const cz = coatRedPadGroup.position.z;
      const dx = pPos.x - cx;
      const dz = pPos.z - cz;
      const dy = Math.abs(pPos.y - cy);

      if (dy < 1.6 && dx * dx + dz * dz < 1.05 * 1.05) {
        coatToggleCooldown = 1.1;
        setCoatState(!coatEquipped);
        onToast?.(coatEquipped ? 'تم لبس البالطو الأبيض' : 'تم خلع البالطو الأبيض');
      }
    }

    if (rebirthPortalActive && !rebirthTriggered) {
      const dx = pPos.x - rebirthGroup.position.x;
      const dz = pPos.z - rebirthGroup.position.z;
      if (Math.abs(pPos.y) < 2.2 && dx * dx + dz * dz < 2.2 * 2.2) {
        triggerRebirth();
      }
    }

    if (nearPrompt) {
      promptEl.textContent = nearPrompt;
      promptEl.style.display = 'block';
    } else {
      promptEl.style.display = 'none';
    }
  }

  function resolveHorizontalCollisions(pos, radius = 0.42) {
    for (const fRuntime of floorRuntime) {
      for (const c of fRuntime.colliders) {
        if (!c.activeWhen()) continue;
        if (pos.y < c.yMin - 0.25 || pos.y > c.yMax) continue;

        const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
        const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          let nx = dx;
          let nz = dz;
          const dist = Math.hypot(nx, nz);

          if (dist < 0.0001) {
            const centerX = (c.minX + c.maxX) * 0.5;
            const centerZ = (c.minZ + c.maxZ) * 0.5;
            nx = pos.x - centerX || 0;
            nz = pos.z - centerZ || 1;
            const len = Math.hypot(nx, nz) || 1;
            nx /= len;
            nz /= len;
            pos.x = closestX + nx * (radius + 0.04);
            pos.z = closestZ + nz * (radius + 0.04);
          } else {
            nx /= dist;
            nz /= dist;
            const overlap = radius - dist + 0.02;
            pos.x += nx * overlap;
            pos.z += nz * overlap;
          }
        }
      }
    }
  }

  function getGroundHeightAt(x, z, currentY = 0) {
    let bestY = 0;

    for (const fRuntime of floorRuntime) {
      const inSlabX = Math.abs(x) <= 5.5;
      const inSlabZ = Math.abs(z) <= 4.5;
      if (inSlabX && inSlabZ && fRuntime.yBase > 0) {
        if (currentY >= fRuntime.yBase - 0.55) {
          bestY = Math.max(bestY, fRuntime.yBase);
        }
      }
if (fRuntime.stairsReady()) {
        const sx = fRuntime.stairPos.x;
        const sz = fRuntime.stairPos.z;
        const stepCount = 12;
        const runDepth = stepCount * 0.34;
        if (Math.abs(x - sx) <= 1.35 && z <= sz + 0.5 && z >= sz - runDepth - 0.45) {
          const progress = Math.max(0, Math.min(1, (sz - z) / runDepth));
          const rampY = fRuntime.yBase + progress * FLOOR_HEIGHT;
          if (currentY + 1.9 >= rampY) {
            bestY = Math.max(bestY, rampY);
          }
        }
      }
    }

    return bestY;
  }

  function update(dt, playerStateRef = null) {
    const safeDt = Math.min(0.05, dt || 0);
    updateDropsAndExport(safeDt);
    updateInteractions(safeDt);

    const pPos = playerStateRef || getPlayerPos?.();
    if (pPos && fittedCoat.group.visible) {
      fittedCoat.group.position.set(pPos.x, pPos.y, pPos.z);
      if (typeof pPos.angle === 'number') {
        fittedCoat.group.rotation.y = pPos.angle;
      }
    }

    if (rebirthGroup.visible) {
      outerVortex.rotation.z += 1.6 * safeDt;
      outerVortex.rotation.x += 0.6 * safeDt;
      innerCore.rotation.z -= 2.4 * safeDt;
    }

    saveTimer += safeDt;
    if (saveTimer >= 2.0) {
      saveTimer = 0;
      saveProgress();
    }

    netSyncTimer += safeDt;
    if (netSyncTimer >= 1.8) {
      netSyncTimer = 0;
      sendWorldHeartbeat(pPos);
      syncWorldPlayers();
    }

    refreshHud();
    leaderboard.update(safeDt, money, getCurrentPart().partNumber);

    lbUiTimer += safeDt;
    if (lbUiTimer >= 0.35) {
      lbUiTimer = 0;
      updateWorldLeaderboardUI(pPos);
    }
  }

  function addMoney(amount) {
    money += Number(amount) || 0;
    refreshHud();
    saveProgress();
  }

  const saved = loadSavedProgress();
  if (saved) {
    money = Number(saved.money) || 0;
    rebirthCount = Math.max(0, Math.min(REBIRTH_TIERS.length, Number(saved.rebirthCount) || 0));
    if (Array.isArray(saved.ownedOutfits) && saved.ownedOutfits.length) {
      ownedOutfits = [...new Set(saved.ownedOutfits)];
    }
    if (saved.equippedOutfitId) {
      equippedOutfitId = saved.equippedOutfitId;
    }
    if (Array.isArray(saved.discoveredMaterials)) {
      discoveredMaterials = [...new Set(saved.discoveredMaterials)];
    }
    loadPart(Number(saved.partIndex) || 0, saved.floorSteps);
    if (saved.coatOwned || equippedOutfitId !== OUTFIT_SHOP_ITEMS[0].id) {
      coatOwned = true;
      coatEquipped = Boolean(saved.coatEquipped);
      applyEquippedOutfitVisual();
      const thirdFloor = floorRuntime[2];
      if (thirdFloor?.coatStandGroup) thirdFloor.coatStandGroup.visible = true;
      if (thirdFloor?.coatRedPadPos) {
        coatRedPadGroup.position.copy(thirdFloor.coatRedPadPos);
        coatRedPadGroup.visible = true;
      }
    }
    if (saved.playerPos) {
      setPlayerPos?.(
        Number(saved.playerPos.x) || 0,
        Number(saved.playerPos.y) || 0,
        Number(saved.playerPos.z) || 2.2
      );
    }
  } else {
    loadPart(0);
  }

  renderCodexModal();
  renderShopModal();
  renderRebirthModal();
  updateWorldLeaderboardUI();
  allocateWorldSlot();

  return {
    update,
    getGroundHeightAt,
    resolveHorizontalCollisions,
    saveProgress,
    getMoney: () => money,
    getPartNumber: () => getCurrentPart().partNumber,
    hasLabCoat: () => coatEquipped,
    addMoney,
  };
}
