// ==========================================
// 🏭 نظام التايكون الكيميائي — أراضي متعددة + رؤية اللاعبين ومصانعهم + شات زي روبلكس + سلم جانبي + زجاج شفاف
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

// مكان السلم الجانبي الخارجي على اليمين (بره الحيطه)
const STAIR_BASE_X = 6.9;
const STAIR_Z_SOUTH = 3.6;
const STAIR_Z_NORTH = -2.4;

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
function createRemotePlayerAvatar(nameText = 'لاعب', outfitHex = 0x38bdf8) {
  const group = new THREE.Group();
  const bodyMesh = new THREE.Mesh(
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

  const tag = makeTextSprite(nameText, 'rgba(15, 23, 42, 0.88)', '#bae6fd');
  tag.position.set(0, 2.08, 0);
  tag.scale.set(1.75, 0.4, 1);

  group.add(bodyMesh, headMesh, tag);
  return { group, bodyMesh };
}

// مجسم مبسط لمصنع اللاعب التاني يظهر في أرضه
function createRemoteFactoryPreview(nameText, slotIndex) {
  const group = new THREE.Group();
  const offsetX = (slotIndex % 2 === 0 ? 1 : -1) * 20;
  const offsetZ = Math.floor(slotIndex / 2) * 16 - 8;
  group.position.set(offsetX, 0, offsetZ);

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(11, 0.36, 9),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7 })
  );
  base.position.y = -0.18;

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 3, 8.5),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      roughness: 0.2,
    })
  );
  body.position.y = 1.5;

  const sign = makeTextSprite(`مصنع ${nameText}`, 'rgba(15, 23, 42, 0.92)', '#fde047');
  sign.position.set(0, 3.8, 0);
  sign.scale.set(2.8, 0.65, 1);

  group.add(base, body, sign);
  return group;
}

// واجهة شات عامة زي روبلكس مربوطة بـ Firebase
function initWorldChatUI({ getWorldId, getPlayerName }) {
  if (document.getElementById('roblox-chat-box')) return { sync: async () => {} };

  const style = document.createElement('style');
  style.textContent = `
    #roblox-chat-toggle {
      position: fixed; top: 68px; left: 14px; z-index: 9999;
      background: rgba(15, 23, 42, 0.85); color: #fff; border: 1px solid rgba(255,255,255,0.2);
      border-radius: 10px; padding: 6px 12px; font-weight: bold; cursor: pointer; font-family: Tahoma, sans-serif;
    }
    #roblox-chat-box {
      position: fixed; top: 108px; left: 14px; width: 250px; max-height: 220px; z-index: 9999;
      display: flex; flex-direction: column; gap: 6px; padding: 8px; border-radius: 12px;
      background: rgba(15, 23, 42, 0.72); backdrop-filter: blur(6px);
      border: 1px solid rgba(255,255,255,0.18); font-family: Tahoma, sans-serif; direction: rtl;
    }
    #roblox-chat-box.collapsed { display: none; }
    #roblox-chat-messages {
      flex: 1; overflow-y: auto; max-height: 150px; display: flex; flex-direction: column; gap: 4px;
      font-size: 12px; color: #f8fafc;
    }
    .rblx-msg { padding: 3px 6px; border-radius: 6px; background: rgba(30,41,59,0.55); word-break: break-word; }
    .rblx-msg b { color: #7dd3fc; margin-left: 4px; }
    #roblox-chat-form { display: flex; gap: 4px; }
    #roblox-chat-input {
      flex: 1; padding: 5px 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2);
      background: rgba(15,23,42,0.85); color: #fff; font-size: 12px; outline: none;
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
  let lastCount = 0;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    const worldId = getWorldId();
    try {
      await fetch(`${FIREBASE_DB_URL}/worlds/${worldId}/chat.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: getPlayerName(),
          text,
          ts: Date.now(),
        }),
      });
      await sync();
    } catch (_) {}
  });

  async function sync() {
    const worldId = getWorldId();
    try {
      const res = await fetch(`${FIREBASE_DB_URL}/worlds/${worldId}/chat.json`);
      const data = await res.json();
      if (!data) return;
      const items = Object.values(data)
        .filter((m) => m && m.text)
        .sort((a, b) => (a.ts || 0) - (b.ts || 0))
        .slice(-25);

      if (items.length === lastCount && msgList.children.length > 1) return;
      lastCount = items.length;
      msgList.innerHTML = items
        .map((m) => `<div class="rblx-msg"><b>${m.sender}:</b> ${m.text}</div>`)
        .join('');
      msgList.scrollTop = msgList.scrollHeight;
    } catch (_) {}
  }

  return { sync };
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
  const remoteFactoryMeshes = new Map();

  const chatUI = initWorldChatUI({
    getWorldId: () => activeWorldId,
    getPlayerName: () => 'محمد',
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

  const leaderboard = createLeaderboard({ playerName: 'محمد' });

  const factorySign = makeTextSprite('مصنع محمد', 'rgba(15, 23, 42, 0.9)', '#7dd3fc');
  factorySign.position.set(0, 2.2, 4.7);
  factorySign.scale.set(2.6, 0.65, 1);
  scene.add(factorySign);

  function getOutfitById(id) {
    return OUTFIT_SHOP_ITEMS.find((item) => item.id === id) || OUTFIT_SHOP_ITEMS[0];
  }

  // إزالة المكعب الضخم تماماً: نبلغ lab.js فقط بتغيير خامة/لون لبس الشخصية نفسها
  function applyEquippedOutfitVisual() {
    const outfit = getOutfitById(equippedOutfitId);
    const active = Boolean(coatEquipped || equippedOutfitId !== OUTFIT_SHOP_ITEMS[0].id);
    onCoatChange?.(active, outfit.colorHex);
  }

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

  function syncRemoteAvatarsAndFactories() {
    const activeIds = new Set(remotePeers.keys());

    for (const [id, item] of remoteAvatarMeshes.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(item.group);
        remoteAvatarMeshes.delete(id);
      }
    }
    for (const [id, factory] of remoteFactoryMeshes.entries()) {
      if (!activeIds.has(id)) {
        scene.remove(factory);
        remoteFactoryMeshes.delete(id);
      }
    }

    let slotIdx = 1;
    for (const [id, peer] of remotePeers.entries()) {
      let avatar = remoteAvatarMeshes.get(id);
      if (!avatar) {
        avatar = createRemotePlayerAvatar(peer.name || 'لاعب', peer.outfitColor || 0x38bdf8);
        scene.add(avatar.group);
        remoteAvatarMeshes.set(id, avatar);
      }
      if (peer.pos) {
        avatar.group.position.set(
          Number(peer.pos.x) || 0,
          Number(peer.pos.y) || 0,
          Number(peer.pos.z) || 2.2
        );
      }
      if (peer.outfitColor) {
        avatar.bodyMesh.material.color.setHex(peer.outfitColor);
      }

      if (!remoteFactoryMeshes.has(id)) {
        const fMesh = createRemoteFactoryPreview(peer.name || 'لاعب', slotIdx);
        scene.add(fMesh);
        remoteFactoryMeshes.set(id, fMesh);
      }
      slotIdx += 1;
    }
  }

  async function sendWorldHeartbeat(pPos) {
    if (!FIREBASE_DB_URL.startsWith('https://')) return;
    const outfit = getOutfitById(equippedOutfitId);
    const endpoint = `${FIREBASE_DB_URL}/worlds/${activeWorldId}/players/${peerId}.json`;
    try {
      await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'محمد',
          money,
          part: getCurrentPart().partNumber,
          outfitColor: outfit.colorHex,
          pos: pPos ? { x: pPos.x, y: pPos.y, z: pPos.z } : { x: 0, y: 0, z: 2.2 },
          updatedAt: Date.now(),
        }),
      });
    } catch (_) {}
  }

  async function syncWorldPlayers() {
    if (!FIREBASE_DB_URL.startsWith('https://')) {
      updateWorldHeaderUI(1);
      return;
    }
    try {
      const res = await fetch(`${FIREBASE_DB_URL}/worlds/${activeWorldId}/players.json`);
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
            outfitColor: Number(info.outfitColor) || 0x38bdf8,
            pos: info.pos || null,
          });
          activeCount += 1;
        }
      }

      syncRemoteAvatarsAndFactories();
      updateWorldHeaderUI(activeCount);
      updateWorldLeaderboardUI();
    } catch (_) {}
  }

  async function allocateWorldSlot() {
    updateWorldHeaderUI(1);
    if (!FIREBASE_DB_URL.startsWith('https://')) return;
    try {
      const res = await fetch(`${FIREBASE_DB_URL}/worlds.json`);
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
      await sendWorldHeartbeat(getPlayerPos?.());
      await syncWorldPlayers();
      await chatUI.sync();
    } catch (_) {}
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
    if (!btn) return;
    rebirthUnlocked = areAllFiveFloorsCompleted() || rebirthPortalActive;
    btn.style.opacity = rebirthUnlocked ? '1' : '0.55';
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

    const livePeers = Array.from(remotePeers.values()).map((p, idx) => ({
      id: p.id || `peer_${idx}`,
      name: p.name || 'لاعب',
      part: p.part || 1,
      money: Number(p.money) || 0,
      isMe: false,
    }));
const entries = [
      { id: 'me', name: 'محمد', part: getCurrentPart().partNumber, money, isMe: true },
      ...livePeers,
    ].slice(0, WORLD_MAX_PLAYERS).sort((a, b) => (b.money || 0) - (a.money || 0));

    if (entries[0] && firstNameEl) firstNameEl.textContent = entries[0].name;
    if (entries[0] && firstMoneyEl) firstMoneyEl.textContent = formatPriceText(entries[0].money);

    const myIdx = entries.findIndex((e) => e.isMe);
    if (myPosEl) myPosEl.textContent = `#${myIdx >= 0 ? myIdx + 1 : 1}`;
    if (myMoneyEl) myMoneyEl.textContent = formatPriceText(money);

    if (listEl) {
      listEl.innerHTML = entries
        .map((row, idx) => `<div class="lb-row ${row.isMe ? 'is-me' : ''}"><span>#${idx + 1} ${row.name}</span><span>${formatPriceText(row.money)}</span></div>`)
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
      localStorage.setItem(
        SAVE_STORAGE_KEY,
        JSON.stringify({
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
        })
      );
    } catch (_) {}
  }

  function loadSavedProgress() {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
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
    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(0.54, 32),
      new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.25, side: THREE.DoubleSide })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.045;
    group.add(ring, fill);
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

  let worldGroup = new THREE.Group();
  scene.add(worldGroup);

  let floorRuntime = [];
  let activePad = null;
  let drops = [];
  let spawnTimer = 0;
  let shopModalAutoOpened = false;

  function clearWorld() {
    for (const d of drops) scene.remove(d.mesh);
    drops = [];
    if (activePad?.group) {
      scene.remove(activePad.group);
      activePad = null;
    }
    promptEl.style.display = 'none';
    rebirthPortalActive = false;
    rebirthTriggered = false;
    rebirthGroup.visible = false;
    scene.remove(worldGroup);
    worldGroup = new THREE.Group();
    scene.add(worldGroup);
    floorRuntime = [];
  }

  function buildFloorStructure(floorData, floorIdx) {
    const yBase = floorIdx * FLOOR_HEIGHT;
    const fGroup = new THREE.Group();
    fGroup.position.set(0, yBase, 0);
    worldGroup.add(fGroup);

    const floorSlab = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.36, 9),
      new THREE.MeshStandardMaterial({ color: floorIdx % 2 === 0 ? 0xe2e8f0 : 0xcbd5e1, roughness: 0.72 })
    );
    floorSlab.position.set(0, -0.18, 0);
    floorSlab.receiveShadow = true;
    fGroup.add(floorSlab);

    const beltX = BELT_BASE_X - (floorIdx % 2 === 0 ? 0 : 1.1);
    const beltGroup = new THREE.Group();
    beltGroup.position.set(beltX, 0.14, BELT_BASE_Z);
    const beltBed = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.22, BELT_LENGTH),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    beltGroup.add(beltBed);
    fGroup.add(beltGroup);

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

    // الحيطان + واجهة الزجاج الشفاف من الأمام
    const wallGroup = new THREE.Group();
    wallGroup.visible = false;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.25,
      roughness: 0.1,
      metalness: 0.2,
    });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(11, 2.8, 0.24), wallMat);
    backWall.position.set(0, 1.4, -4.35);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8, 8.8), wallMat);
    leftWall.position.set(-5.35, 1.4, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.8, 8.8), wallMat);
    rightWall.position.set(5.35, 1.4, 0);

    // زجاج شفاف يغلق الواجهة الأمامية للمصنع مع بقاء مدخل جانبي على اليمين للسلالم
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.8, 0.14), glassMat);
    frontGlass.position.set(-1.2, 1.4, 4.35);

    wallGroup.add(backWall, leftWall, rightWall, frontGlass);
    fGroup.add(wallGroup);

    colliders.push(
      { minX: -5.52, maxX: 5.52, minZ: -4.52, maxZ: -4.18, yMin: yBase, yMax: yBase + 2.8, activeWhen: () => wallGroup.visible },
      { minX: -5.52, maxX: -5.18, minZ: -4.45, maxZ: 4.45, yMin: yBase, yMax: yBase + 2.8, activeWhen: () => wallGroup.visible },
      { minX: -5.35, maxX: 2.9, minZ: 4.2, maxZ: 4.5, yMin: yBase, yMax: yBase + 2.8, activeWhen: () => wallGroup.visible }
    );

    // سلم جانبي خارجي متعرج على اليمين (بره الحيطه) لكل دور
    let stairsGroup = null;
    const isEvenFloor = floorIdx % 2 === 0; // زوجي: من الجنوب للشمال | فردي: من الشمال للجنوب
    if (floorIdx < 4) {
      stairsGroup = new THREE.Group();
      stairsGroup.visible = false;
      const stepCount = 12;
      const startZ = isEvenFloor ? STAIR_Z_SOUTH : STAIR_Z_NORTH;
      const endZ = isEvenFloor ? STAIR_Z_NORTH : STAIR_Z_SOUTH;
      for (let s = 0; s < stepCount; s++) {
        const t = (s + 0.5) / stepCount;
        const stepH = ((s + 1) / stepCount) * FLOOR_HEIGHT;
        const sz = startZ + (endZ - startZ) * t;
        const step = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 0.25, 0.52),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 })
        );
step.position.set(STAIR_BASE_X, stepH - 0.125, sz);
        step.castShadow = true;
        step.receiveShadow = true;
        stairsGroup.add(step);
      }
      // بسطة (landing) علوية تصل الدور بالسلم
      const landing = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.28, 2.0),
        new THREE.MeshStandardMaterial({ color: 0x475569 })
      );
      landing.position.set(STAIR_BASE_X - 0.6, FLOOR_HEIGHT - 0.14, endZ);
      stairsGroup.add(landing);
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
        },
      });
    }

    steps.push({
      label: 'سور الدور + واجهة الزجاج الشفاف',
      cost: floorData.extras.wallCost,
      padText: `سور وزجاج شفاف — ${formatPriceText(floorData.extras.wallCost)}`,
      pos: new THREE.Vector3(-1.5, yBase, 1.6),
      color: 0x38bdf8,
      onBuy: () => {
        wallGroup.visible = true;
        if (!isRestoringSave) onToast?.('تم بناء السور والواجهة الزجاجية الشفافة!');
      },
    });

    if (stairsGroup && floorData.extras.nextFloorCost > 0) {
      steps.push({
        label: `سلم الدور ${floorIdx + 2} (الجانبي)`,
        cost: floorData.extras.nextFloorCost,
        padText: `سلم الدور ${floorIdx + 2} — ${formatPriceText(floorData.extras.nextFloorCost)}`,
        pos: new THREE.Vector3(4.6, yBase, isEvenFloor ? STAIR_Z_SOUTH - 0.8 : STAIR_Z_NORTH + 0.8),
        color: 0x16a34a,
        onBuy: () => {
          stairsGroup.visible = true;
          activateFloor(floorIdx + 1);
          if (!isRestoringSave) onToast?.(`تم بناء السلم الجانبي للدور ${floorIdx + 2}!`);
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
      isEvenFloor,
      stairsReady: () => Boolean(stairsGroup?.visible),
    };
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
    if (fRuntime && !activePad && !fRuntime.completed) setNextPadForFloor(fRuntime);
  }

  function checkAllFloorsCompleted() {
    if (areAllFiveFloorsCompleted() && !rebirthPortalActive) {
      rebirthUnlocked = true;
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
    activateFloor(nextUnfinished >= 0 ? nextUnfinished : 0);
    refreshHud();
    onPartChange?.(partData);
  }

  function triggerRebirth() {
    if (!areAllFiveFloorsCompleted() && !rebirthPortalActive) return;
    if (rebirthTriggered) return;
    rebirthTriggered = true;
    if (partIndex < PARTS_DATA.length - 1) {
      rebirthCount = Math.min(REBIRTH_TIERS.length, rebirthCount + 1);
      money = 0;
      incomePerSec = 0;
      loadPart(partIndex + 1);
      setPlayerPos?.(0, 0, 2.2);
      saveProgress();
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
        const mesh = new THREE.Mesh(
          createMaterialGeometry(mat.shape, mat.scale),
          new THREE.MeshStandardMaterial({ color: mat.color })
        );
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
    if (coatToggleCooldown > 0) coatToggleCooldown -= dt;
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
      if (dy < 1.8 && dx * dx + dz * dz < 2.2 * 2.2) nearPrompt = step.padText;
      if (dy < 1.8 && dx * dx + dz * dz < 1.15 * 1.15) {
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

  function getGroundHeightAt(x, z, currentY = 0) {
    let bestY = 0;
    for (const fRuntime of floorRuntime) {
      if (Math.abs(x) <= 5.5 && Math.abs(z) <= 4.5 && fRuntime.yBase > 0 && currentY >= fRuntime.yBase - 0.55) {
        bestY = Math.max(bestY, fRuntime.yBase);
      }
      if (fRuntime.stairsReady() && Math.abs(x - STAIR_BASE_X) <= 1.6 && z >= STAIR_Z_NORTH - 0.8 && z <= STAIR_Z_SOUTH + 0.8) {
        const startZ = fRuntime.isEvenFloor ? STAIR_Z_SOUTH : STAIR_Z_NORTH;
        const endZ = fRuntime.isEvenFloor ? STAIR_Z_NORTH : STAIR_Z_SOUTH;
        const progress = Math.max(0, Math.min(1, (z - startZ) / (endZ - startZ)));
        const rampY = fRuntime.yBase + progress * FLOOR_HEIGHT;
        if (currentY + 1.9 >= rampY) bestY = Math.max(bestY, rampY);
      }
    }
    return bestY;
  }

  function update(dt, playerStateRef = null) {
    const safeDt = Math.min(0.05, dt || 0);
    updateDrops(safeDt);
    updateInteractions(safeDt);

    const pPos = playerStateRef || getPlayerPos?.();
    if (rebirthGroup.visible) outerVortex.rotation.z += 1.6 * safeDt;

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
      chatUI.sync();
    }

    refreshHud();
    leaderboard.update(safeDt, money, getCurrentPart().partNumber);
    lbUiTimer += safeDt;
    if (lbUiTimer >= 0.35) {
      lbUiTimer = 0;
      updateWorldLeaderboardUI(pPos);
    }
  }

  const saved = loadSavedProgress();
  if (saved) {
    money = Number(saved.money) || 0;
    rebirthCount = Number(saved.rebirthCount) || 0;
    if (Array.isArray(saved.ownedOutfits)) ownedOutfits = [...new Set(saved.ownedOutfits)];
    if (saved.equippedOutfitId) equippedOutfitId = saved.equippedOutfitId;
    if (Array.isArray(saved.discoveredMaterials)) discoveredMaterials = [...new Set(saved.discoveredMaterials)];
    loadPart(Number(saved.partIndex) || 0, saved.floorSteps);
    if (saved.coatOwned) {
      coatOwned = true;
      coatEquipped = Boolean(saved.coatEquipped);
      applyEquippedOutfitVisual();
    }
    if (saved.playerPos) setPlayerPos?.(saved.playerPos.x, saved.playerPos.y, saved.playerPos.z);
  } else {
    loadPart(0);
  }

  allocateWorldSlot();

  return {
    update,
    getGroundHeightAt,
    resolveHorizontalCollisions,
    saveProgress,
    getMoney: () => money,
    getPartNumber: () => getCurrentPart().partNumber,
    hasLabCoat: () => coatEquipped,
    addMoney: (amount) => {
      money += Number(amount) || 0;
      refreshHud();
      saveProgress();
    },
  };
}
