/*
 * main.js
 * three.js import、低多邊形 3D 場景、角色、相機、移動、碰撞、raycasting、
 * 打卡觸發、30 秒太陽週期、動態陰影與遊戲主迴圈。
 */
import * as THREE from "three";
import {
  initUI,
  isQuizOpen,
  getKeyDown,
  openQuiz,
  setMultiplayerStatus,
  setLeaderboard,
  resetUIRound
} from "./ui.js";

// three.js 場景模組；sketch.js 只透過下方 API 與回呼函式互動。

/*
 * 島嶼小鎮漫遊
 * three.js：3D 場景、角色與動畫
 * p5.js：HUD、輸入、集章卡與 2D 標籤
 */

const SERVER_URL = 'https://cfchen58.synology.me:3443';

const C = {
  water: 0x82cedb,
  waterDeep: 0x55b6c8,
  sand: 0xf6d79a,
  islandSide: 0xc38d63,
  grass: 0x8fc979,
  grassDark: 0x5fa866,
  road: 0xd9c9b3,
  roadLine: 0xf9efc9,
  cream: 0xfff8df,
  orange: 0xef7655,
  coral: 0xd95362,
  yellow: 0xf3c653,
  teal: 0x4ea9b7,
  blue: 0x5c91d5,
  navy: 0x27354a,
  brown: 0x9b644b,
  roof: 0xd85f50,
  white: 0xffffff,
  leafA: 0x82bd68,
  leafB: 0x63a95f,
  leafC: 0xa7d483,
  shadow: 0x38586a
};

let scene;
let camera;
let renderer;
let world;
let player;
let clock;
let groundPlane;
let raycaster;
let pointer = new THREE.Vector2();
let targetPoint = null;
let ocean;
let clouds = [];
let waterWaves = [];
let flags = [];
let stampMarkers = [];
let boat;
let inputProvider = null;
let quizOpenProvider = () => false;
let stampEnterHandler = null;
let viewSize = 30;
let lastTime = 0;
let initialized = false;
let movementLocked = true;
let npcs = [];
let remotePlayers = new Map();
let multiplayerSocket = null;
let multiplayerJoined = false;
let lastMoveSentAt = 0;
let lastSentMove = null;
let currentRoleId = 0;
let playerName = "";
let isRightDragging = false;
let rightDragLastX = 0;
let rightDragLastY = 0;
let sunLight;
let sunTarget;
let sunGroup;
let sunSphere;
let sunOrbitLine;
let sunExplosionGroup;
let sunExplosionParticles;
let sunExplosionParticlePositions;
let sunExplosionParticleVelocities = [];
let sunExplosionFragments = [];
let sunExplosionShockwave;
let sunExplosionFlash;
let sunExplosionLight;
let sunCycleStart = 0;
let sunCelebration = {
  triggered: false,
  phase: "idle",
  triggeredAt: 0,
  explosionStarted: false,
  explosionStart: 0,
  completed: false
};
const SUN_CYCLE_MS = 30000;
const SUN_EAST_X = 34;
const SUN_WEST_X = -34;
const SUN_LOW_Y = 9;
const SUN_HIGH_Y = 36;
const SUN_Z = 8;
const QUIZ_REOPEN_DELAY_MS = 1400;

// 相機方位與俯仰角採用目標值＋平滑值，避免拖曳時畫面跳動。
const CAMERA_DISTANCE = 41;
const CAMERA_DRAG_SENSITIVITY = 0.008;
const CAMERA_MIN_PITCH = THREE.MathUtils.degToRad(24);
const CAMERA_MAX_PITCH = THREE.MathUtils.degToRad(68);
let cameraAzimuth = Math.PI / 4;
let targetCameraAzimuth = cameraAzimuth;
let cameraPitch = THREE.MathUtils.degToRad(37);
let targetCameraPitch = cameraPitch;

const walkRects = [];
const blockRects = [];
const blockCircles = [];

// 集章點安排在建築外側的開放區域；玩家進入其通行半徑時不受一般障礙碰撞阻擋。
const STAMP_ACCESS_RADIUS = 1.65;
const stampSpots = [
  { id: "harbor", name: "海風碼頭", x: 12.8, z: 5.2, icon: "⚓", color: C.teal },
  { id: "park", name: "橘子公園", x: -9.4, z: -7.2, icon: "🌿", color: C.grassDark },
  { id: "market", name: "彩虹市集", x: 7.6, z: -5.0, icon: "✦", color: C.orange },
  { id: "school", name: "海島學校", x: -9.5, z: 5.0, icon: "★", color: C.yellow }
];

function box(w, h, d, color, x = 0, y = 0, z = 0, parent = world, options = {}) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const material = new THREE.MeshLambertMaterial({ color, flatShading: true, ...options });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, parent = world, radialSegments = 8) {
  const geometry = new THREE.CylinderGeometry(rt, rb, h, radialSegments);
  const material = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function ball(radius, color, x = 0, y = 0, z = 0, parent = world, detail = 0) {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const material = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addWalkRect(x, z, w, d, name = "可行走區") {
  walkRects.push({ x, z, w, d, name });
}

function addBlockRect(x, z, w, d, name = "建築") {
  blockRects.push({ x, z, w, d, name });
}

function addBlockCircle(x, z, r, name = "障礙物") {
  blockCircles.push({ x, z, r, name });
}

function roleToAppearance(roleId) {
  const shirtColors = [C.orange, C.blue, C.grassDark, C.coral, C.yellow];
  const hatStyles = ["none", "cap-red", "beanie-purple", "sun-yellow", "bucket-green", "sailor-blue"];
  const safeRole = Number.isInteger(roleId) && roleId >= 0 && roleId <= 39 ? roleId : 0;
  return { shirt: shirtColors[Math.floor(safeRole / 8)] || C.orange, hair: C.navy, bag: C.blue, hat: hatStyles[safeRole % 6] || "none" };
}

function updateRemotePlayers(list) {
  if (!Array.isArray(list)) return;
  const incoming = new Set();
  list.forEach((data) => {
    if (!data || data.id === multiplayerSocket?.id || typeof data.id !== "string") return;
    if (!isFiniteNumberClient(data.x) || !isFiniteNumberClient(data.z) || !isFiniteNumberClient(data.facing)) return;
    incoming.add(data.id);
    let remote = remotePlayers.get(data.id);
    if (!remote) {
      remote = makeChibi(roleToAppearance(data.roleId));
      remote.group.userData = { isRemotePlayer: true, displayName: String(data.name || "旅人").slice(0, 12) };
      world.add(remote.group);
      remotePlayers.set(data.id, remote);
    }
    remote.group.position.set(data.x, 0.94, data.z);
    remote.group.rotation.y = data.facing;
    remote.userData = { displayName: String(data.name || "旅人").slice(0, 12) };
  });
  for (const [id, remote] of remotePlayers.entries()) {
    if (!incoming.has(id)) { world.remove(remote.group); remotePlayers.delete(id); }
  }
}

function isFiniteNumberClient(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function connectMultiplayer() {
  if (multiplayerSocket) return;
  if (typeof window.io !== "function") {
    multiplayerJoined = false;
    setMultiplayerStatus("多人伺服器連線失敗，已切換單機模式");
    return;
  }
  multiplayerSocket = window.io(SERVER_URL, { transports: ["websocket", "polling"] });
  setMultiplayerStatus("多人伺服器連線中");
  multiplayerSocket.on("connect", () => {
    setMultiplayerStatus("多人伺服器已連線");
    if (playerName) multiplayerSocket.emit("join", { name: playerName, roleId: currentRoleId });
  });
  multiplayerSocket.on("connect_error", () => {
    multiplayerJoined = false;
    setMultiplayerStatus("多人伺服器連線失敗，已切換單機模式");
  });
  multiplayerSocket.on("disconnect", () => {
    multiplayerJoined = false;
    setMultiplayerStatus("多人伺服器已離線，已切換單機模式");
  });
  multiplayerSocket.on("joined", () => { multiplayerJoined = true; });
  multiplayerSocket.on("state", (payload) => updateRemotePlayers(payload?.players));
  multiplayerSocket.on("rank", (payload) => setLeaderboard(payload));
  multiplayerSocket.on("resetDone", (payload) => {
    resetUIRound();
    resetLocalWorldRound();
    setLeaderboard({ roundId: payload?.roundId, entries: [] });
  });
}

function joinMultiplayer(settings) {
  currentRoleId = Number.isInteger(settings.roleId) ? Math.max(0, Math.min(39, settings.roleId)) : 0;
  connectMultiplayer();
  if (multiplayerSocket?.connected) multiplayerSocket.emit("join", { name: playerName, roleId: currentRoleId });
}

function sendMoveIfNeeded(now) {
  if (!multiplayerSocket?.connected || !multiplayerJoined || !player) return;
  if (now - lastMoveSentAt < 100) return;
  const move = { x: Number(player.group.position.x.toFixed(3)), z: Number(player.group.position.z.toFixed(3)), facing: Number((((player.group.rotation.y + Math.PI) % (Math.PI * 2)) - Math.PI).toFixed(4)) };
  if (!lastSentMove || move.x !== lastSentMove.x || move.z !== lastSentMove.z || move.facing !== lastSentMove.facing) {
    multiplayerSocket.emit("move", move);
    lastSentMove = move;
  }
  lastMoveSentAt = now;
}

function sendProgress(progress) {
  if (!multiplayerSocket?.connected || !multiplayerJoined) return;
  const completedPoints = Number.isInteger(progress?.completedPoints) ? Math.max(0, Math.min(4, progress.completedPoints)) : 0;
  const firstCorrectPoints = Number.isInteger(progress?.firstCorrectPoints) ? Math.max(0, Math.min(completedPoints, progress.firstCorrectPoints)) : 0;
  multiplayerSocket.emit("progress", { completedPoints, firstCorrectPoints });
}

function resetLocalWorldRound() {
  sunCelebration = { triggered: false, phase: "idle", triggeredAt: 0, explosionStarted: false, explosionStart: 0, completed: false };
  if (sunExplosionGroup) sunExplosionGroup.visible = false;
  if (sunExplosionLight) sunExplosionLight.intensity = 0;
  if (player) {
    player.group.position.set(0, 0.95, 8.1);
    player.group.rotation.y = 0;
  }
  clearTarget();
  lastSentMove = null;
  sunCycleStart = performance.now();
}

function createScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9bdce3);
  scene.fog = new THREE.Fog(0x9bdce3, 58, 105);
  world = new THREE.Group();
  scene.add(world);

  // 環境光只作補光，太陽方向光是場景的主要光源。
  const hemi = new THREE.HemisphereLight(0xfff7dd, 0x5e8c98, 0.62);
  scene.add(hemi);
  sunLight = new THREE.DirectionalLight(0xfff1d5, 2.75);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -44;
  sunLight.shadow.camera.right = 44;
  sunLight.shadow.camera.top = 44;
  sunLight.shadow.camera.bottom = -44;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 130;
  sunLight.shadow.bias = -0.0007;
  sunLight.shadow.normalBias = 0.035;
  sunTarget = new THREE.Object3D();
  sunTarget.position.set(0, 0, 0);
  scene.add(sunTarget);
  sunLight.target = sunTarget;
  scene.add(sunLight);
  createSunSystem();

  groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  raycaster = new THREE.Raycaster();

  createOcean();
  createIsland();
  createRoads();
  createTownBuildings();
  createNatureAndStreetFurniture();
  createHarborAndBoat();
  createStampMarkers();
  createClouds();
  player = makeChibi({ shirt: C.orange, hair: C.navy, bag: C.blue, hat: "none" });
  // 玩家名稱由 ui.js 以可靠的 2D 投影標籤繪製；NPC 不建立任何名稱資料或標籤。
  player.userData = { displayName: playerName, isPlayer: true };
  player.group.position.set(0, 0.95, 8.1);
  world.add(player.group);
  createNPCs();
}


function createNPCs() {
  const npcData = [
    { shirt: C.blue, hair: C.coral, bag: C.yellow, hat: "cap-red", x: -6.2, z: 0, axis: "x", range: 2.6, speed: 0.95, direction: 1, phase: 0.2 },
    { shirt: C.yellow, hair: C.navy, bag: C.teal, hat: "sun-yellow", x: 5.8, z: 0, axis: "x", range: 2.8, speed: 0.72, direction: -1, phase: 1.8 },
    { shirt: C.teal, hair: C.brown, bag: C.orange, hat: "beanie-purple", x: 0, z: -4.4, axis: "z", range: 2.1, speed: 0.82, direction: 1, phase: 3.1 },
    { shirt: C.grassDark, hair: C.coral, bag: C.blue, hat: "bucket-green", x: 0, z: 4.4, axis: "z", range: 2.3, speed: 0.62, direction: -1, phase: 4.4 },
    { shirt: C.coral, hair: C.yellow, bag: C.navy, hat: "sailor-blue", x: -2.7, z: 5.7, axis: "x", range: 1.8, speed: 0.56, direction: 1, phase: 5.6 },
    { shirt: C.orange, hair: C.blue, bag: C.grassDark, hat: "none", x: 10.1, z: 5.1, axis: "x", range: 2.2, speed: 0.68, direction: -1, phase: 7.0 }
  ];
  npcs = npcData.map((data) => {
    const npc = makeChibi(data);
    npc.startX = data.x;
    npc.startZ = data.z;
    npc.axis = data.axis;
    npc.range = data.range;
    npc.walkSpeed = data.speed;
    npc.direction = data.direction;
    npc.phase = data.phase;
    npc.group.position.set(data.x, 0.95, data.z);
    // NPC 保留外觀、巡邏與走路動畫；NPC 不建立任何名稱資料或名稱標籤。
    npc.group.userData = { isNPC: true, hasNameTag: false };
    world.add(npc.group);
    return npc;
  });
}

function createSunSystem() {
  // 以東側為起點、西側為終點的半圓軌跡，提供可視化的太陽運行概念。
  const orbitPoints = [];
  for (let i = 0; i <= 32; i += 1) {
    const t = i / 32;
    const theta = Math.PI * t;
    orbitPoints.push(new THREE.Vector3(Math.cos(theta) * 34, SUN_LOW_Y + Math.sin(theta) * 27, SUN_Z));
  }
  sunOrbitLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(orbitPoints),
    new THREE.LineBasicMaterial({ color: 0xffd88a, transparent: true, opacity: 0.52 })
  );
  world.add(sunOrbitLine);

  sunGroup = new THREE.Group();
  sunSphere = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.75, 1),
    new THREE.MeshBasicMaterial({ color: 0xffb45c, flatShading: true })
  );
  sunSphere.userData.isSunVisual = true;
  sunGroup.add(sunSphere);
  const rayMaterial = new THREE.MeshBasicMaterial({ color: 0xffd18a, flatShading: true, transparent: true, opacity: 0.86 });
  for (let i = 0; i < 8; i += 1) {
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 4), rayMaterial);
    const angle = (Math.PI * 2 * i) / 8;
    ray.position.set(Math.cos(angle) * 2.05, Math.sin(angle) * 2.05, 0);
    ray.rotation.z = -angle + Math.PI / 2;
    sunGroup.add(ray);
  }
  world.add(sunGroup);
  createSunExplosion();
  updateSun(sunCycleStart || performance.now());
}

function createSunExplosion() {
  sunExplosionGroup = new THREE.Group();
  sunExplosionGroup.position.set(0, SUN_HIGH_Y, SUN_Z);
  sunExplosionGroup.visible = false;
  world.add(sunExplosionGroup);

  const particleCount = 120;
  sunExplosionParticlePositions = new Float32Array(particleCount * 3);
  const particleColors = new Float32Array(particleCount * 3);
  sunExplosionParticleVelocities = [];
  for (let i = 0; i < particleCount; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const elevation = (Math.random() - 0.5) * 1.2;
    const speed = 5.5 + Math.random() * 10.5;
    sunExplosionParticleVelocities.push(new THREE.Vector3(
      Math.cos(angle) * Math.cos(elevation) * speed,
      Math.sin(angle) * Math.cos(elevation) * speed,
      Math.sin(elevation) * speed * 0.7
    ));
    const color = new THREE.Color(Math.random() > 0.36 ? 0xff9d28 : 0xffe9a3);
    particleColors[i * 3] = color.r;
    particleColors[i * 3 + 1] = color.g;
    particleColors[i * 3 + 2] = color.b;
  }
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute("position", new THREE.Float32BufferAttribute(sunExplosionParticlePositions, 3));
  particleGeometry.setAttribute("color", new THREE.Float32BufferAttribute(particleColors, 3));
  const particleMaterial = new THREE.PointsMaterial({
    size: 0.42,
    vertexColors: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  sunExplosionParticles = new THREE.Points(particleGeometry, particleMaterial);
  sunExplosionGroup.add(sunExplosionParticles);

  const fragmentGeometry = new THREE.TetrahedronGeometry(0.18, 0);
  for (let i = 0; i < 30; i += 1) {
    const material = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0xffe7a0 : 0xff7a20,
      transparent: true,
      opacity: 0,
      flatShading: true,
      blending: THREE.AdditiveBlending
    });
    const fragment = new THREE.Mesh(fragmentGeometry, material);
    const angle = Math.random() * Math.PI * 2;
    const elevation = (Math.random() - 0.5) * 1.1;
    const speed = 4.5 + Math.random() * 9;
    fragment.userData.velocity = new THREE.Vector3(
      Math.cos(angle) * Math.cos(elevation) * speed,
      Math.sin(angle) * Math.cos(elevation) * speed,
      Math.sin(elevation) * speed * 0.8
    );
    fragment.userData.spin = new THREE.Vector3(
      Math.random() * 8 - 4,
      Math.random() * 8 - 4,
      Math.random() * 8 - 4
    );
    sunExplosionFragments.push(fragment);
    sunExplosionGroup.add(fragment);
  }

  sunExplosionFlash = new THREE.Mesh(
    new THREE.SphereGeometry(2.15, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff4bf, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  sunExplosionGroup.add(sunExplosionFlash);
  sunExplosionShockwave = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 1.78, 20),
    new THREE.MeshBasicMaterial({ color: 0xffad38, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  sunExplosionGroup.add(sunExplosionShockwave);
  sunExplosionLight = new THREE.PointLight(0xffa52f, 0, 28, 2);
  sunExplosionGroup.add(sunExplosionLight);
}

function resetSunExplosion() {
  if (!sunExplosionGroup) return;
  sunExplosionParticlePositions.fill(0);
  sunExplosionParticles.geometry.attributes.position.needsUpdate = true;
  sunExplosionParticles.material.opacity = 1;
  sunExplosionFragments.forEach((fragment) => {
    fragment.position.set(0, 0, 0);
    fragment.rotation.set(0, 0, 0);
    fragment.material.opacity = 1;
  });
  sunExplosionFlash.scale.setScalar(1);
  sunExplosionFlash.material.opacity = 0.95;
  sunExplosionShockwave.scale.setScalar(1);
  sunExplosionShockwave.material.opacity = 0.9;
  sunExplosionLight.intensity = 8;
}

function startSunExplosion(now) {
  if (sunCelebration.explosionStarted || !sunExplosionGroup) return;
  sunCelebration.explosionStarted = true;
  sunCelebration.phase = "exploding";
  sunCelebration.explosionStart = now;
  resetSunExplosion();
  sunExplosionGroup.visible = true;
  sunSphere.visible = false;
  sunGroup.children.forEach((child) => { child.visible = false; });
}

function triggerSunCelebration() {
  if (sunCelebration.triggered) return;
  const now = performance.now();
  const progress = getSunProgress(now);
  const theta = Math.PI * progress;
  sunCelebration = {
    triggered: true,
    phase: "moving",
    triggeredAt: now,
    startX: Math.cos(theta) * (SUN_EAST_X - SUN_WEST_X) / 2,
    startY: SUN_LOW_Y + Math.sin(theta) * (SUN_HIGH_Y - SUN_LOW_Y),
    explosionStarted: false,
    explosionStart: 0,
    completed: false
  };
}

function updateSunExplosion(now) {
  if (!sunCelebration.explosionStarted || !sunExplosionGroup) return;
  const duration = 3200;
  const elapsed = Math.max(0, now - sunCelebration.explosionStart);
  const t = THREE.MathUtils.clamp(elapsed / duration, 0, 1);
  const seconds = elapsed / 1000;
  sunExplosionParticles.material.opacity = Math.max(0, 1 - t * 0.92);
  const positions = sunExplosionParticlePositions;
  sunExplosionParticleVelocities.forEach((velocity, index) => {
    const offset = index * 3;
    positions[offset] = velocity.x * seconds;
    positions[offset + 1] = velocity.y * seconds - 2.2 * seconds * seconds;
    positions[offset + 2] = velocity.z * seconds;
  });
  sunExplosionParticles.geometry.attributes.position.needsUpdate = true;
  sunExplosionFragments.forEach((fragment) => {
    const velocity = fragment.userData.velocity;
    fragment.position.set(
      velocity.x * seconds,
      velocity.y * seconds - 2.6 * seconds * seconds,
      velocity.z * seconds
    );
    fragment.rotation.x = fragment.userData.spin.x * seconds;
    fragment.rotation.y = fragment.userData.spin.y * seconds;
    fragment.rotation.z = fragment.userData.spin.z * seconds;
    fragment.material.opacity = Math.max(0, 1 - t);
  });
  sunExplosionFlash.scale.setScalar(1 + Math.min(1, t * 8));
  sunExplosionFlash.material.opacity = Math.max(0, 0.95 * (1 - t * 2.4));
  sunExplosionShockwave.scale.setScalar(1 + t * 7);
  sunExplosionShockwave.material.opacity = Math.max(0, 0.85 * (1 - t));
  sunExplosionLight.intensity = Math.max(0, 8 * (1 - t * 2));
  if (t >= 1) {
    sunCelebration.phase = "complete";
    sunCelebration.completed = true;
    sunExplosionGroup.visible = false;
    sunSphere.visible = true;
    sunGroup.children.forEach((child) => { child.visible = true; });
  }
}

function updateSun(now) {
  if (!sunLight || !sunGroup) return;
  const progress = ((now - sunCycleStart) % SUN_CYCLE_MS + SUN_CYCLE_MS) % SUN_CYCLE_MS / SUN_CYCLE_MS;
  const theta = Math.PI * progress;
  let x = Math.cos(theta) * (SUN_EAST_X - SUN_WEST_X) / 2;
  let y = SUN_LOW_Y + Math.sin(theta) * (SUN_HIGH_Y - SUN_LOW_Y);
  const z = SUN_Z;

  if (sunCelebration.triggered) {
    const moveT = THREE.MathUtils.clamp((now - sunCelebration.triggeredAt) / 900, 0, 1);
    const eased = moveT * moveT * (3 - 2 * moveT);
    x = THREE.MathUtils.lerp(sunCelebration.startX, 0, eased);
    y = THREE.MathUtils.lerp(sunCelebration.startY, SUN_HIGH_Y, eased);
    if (moveT >= 1 && !sunCelebration.explosionStarted) startSunExplosion(now);
  }

  sunGroup.position.set(x, y, z);
  sunGroup.rotation.y = now * 0.0008;
  sunLight.position.set(x, y, z);
  sunTarget.position.set(0, 0, 0);
  sunLight.shadow.camera.updateProjectionMatrix();

  // smoothstep 讓東昇、西落的橘紅色平順過渡到正中天空的白光。
  const height = sunCelebration.triggered ? 1 : Math.sin(theta);
  const smoothHeight = height * height * (3 - 2 * height);
  const sunColor = new THREE.Color(0xff6a3d).lerp(new THREE.Color(0xfffdf0), smoothHeight);
  sunLight.color.copy(sunColor);
  sunSphere.material.color.copy(sunColor);
  sunOrbitLine.material.color.copy(new THREE.Color(0xff8b55).lerp(new THREE.Color(0xffefb0), smoothHeight));
}

function getSunProgress(now) {
  if (sunCelebration.triggered) return 0.5;
  return ((now - sunCycleStart) % SUN_CYCLE_MS + SUN_CYCLE_MS) % SUN_CYCLE_MS / SUN_CYCLE_MS;
}

function getSunTimeLabel(now) {
  const minutes = Math.round(360 + getSunProgress(now) * 720);
  const hours = Math.floor(minutes / 60) % 24;
  const remainder = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function getSunStatus(now) {
  if (sunCelebration.triggered) {
    if (sunCelebration.phase === "complete") return "慶祝完成・太陽停在正上方";
    if (sunCelebration.phase === "exploding") return "四站完成・正上方爆炸中";
    return "四站完成・太陽前往正上方";
  }
  const progress = getSunProgress(now);
  if (progress < 0.18) return "東昇・晨光";
  if (progress > 0.82) return "西落・晚霞";
  return "白日・正午光";
}

function createOcean() {
  ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(150, 150, 20, 20),
    new THREE.MeshLambertMaterial({ color: C.water, flatShading: true })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.35;
  ocean.receiveShadow = true;
  world.add(ocean);
  for (let i = 0; i < 18; i += 1) {
    const wave = box(1.8 + (i % 3) * 0.8, 0.04, 0.12, 0xb8edf0, -30 + (i * 9) % 58, -0.08, -19 + (i * 13) % 38);
    wave.rotation.y = (i % 2) * 0.4;
    wave.userData.waveIndex = i;
    waterWaves.push(wave);
  }
}

function createIsland() {
  const island = box(34, 1.4, 28, C.islandSide, 0, 0.25, 0);
  island.receiveShadow = true;
  box(33.2, 0.18, 27.2, C.sand, 0, 1.02, 0);
  box(31.8, 0.24, 25.8, C.grass, 0, 1.18, 0);
  addWalkRect(0, 0, 31.2, 25.2, "主島平台");

  // 四個色彩不同的生活區，仍共用一個可行走平台。
  box(13.4, 0.07, 10.4, 0xb9d98a, -9.3, 1.34, -6.8);
  box(12.2, 0.07, 10.4, 0xf0c989, 7.6, 1.34, -6.8);
  box(13.4, 0.07, 9.6, 0xe4d1a8, -9.3, 1.34, 6.7);
  box(12.2, 0.07, 9.6, 0xa7d5d1, 7.6, 1.34, 6.7);

  // 平台邊緣的裝飾柱，讓島嶼有桌上模型的厚度。
  for (const x of [-15.8, 15.8]) {
    for (const z of [-12.8, 12.8]) {
      cyl(0.23, 0.23, 0.7, C.yellow, x, 0.25, z, world, 6);
    }
  }
}

function createRoads() {
  // 十字道路與白色分隔線。
  box(4.2, 0.06, 24.3, C.road, 0, 1.46, 0);
  box(29.8, 0.06, 3.7, C.road, 0, 1.47, 0);
  for (let z = -10; z <= 10; z += 3.3) box(0.13, 0.025, 1.25, C.roadLine, 0, 1.51, z);
  for (let x = -13; x <= 13; x += 3.3) box(1.25, 0.025, 0.13, C.roadLine, x, 1.52, 0);
  box(2.6, 0.08, 2.6, C.yellow, -4.4, 1.52, 3.0);
  box(2.6, 0.08, 2.6, C.orange, 4.4, 1.52, -3.0);
}

function createTownBuildings() {
  createHouse(-10.5, 7.4, 4.8, 3.6, C.blue, "海島學校", "school");
  createHouse(7.7, -7.6, 4.6, 3.7, C.orange, "彩虹市集", "market");
  createHouse(11.1, 1.8, 3.6, 4.4, C.teal, "海風商店", "shop");
  createHouse(-10.5, -1.0, 3.6, 4.0, C.coral, "郵便所", "post");

  // 建築物矩形碰撞區，略縮小以保留門口空間。
  addBlockRect(-10.5, 7.4, 4.1, 2.8, "海島學校");
  addBlockRect(7.7, -7.6, 3.9, 2.9, "彩虹市集");
  addBlockRect(11.1, 1.8, 2.9, 3.6, "海風商店");
  addBlockRect(-10.5, -1.0, 2.9, 3.2, "郵便所");
}

function createHouse(x, z, w, d, roofColor, label, style) {
  const g = new THREE.Group();
  g.position.set(x, 1.5, z);
  world.add(g);
  box(w, 2.5, d, C.cream, 0, 1.3, 0, g);
  box(w + 0.45, 0.28, d + 0.45, roofColor, 0, 2.68, 0, g);
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(w, d) * 0.72, 1.3, 4),
    new THREE.MeshLambertMaterial({ color: roofColor, flatShading: true })
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 3.28;
  roof.castShadow = true;
  g.add(roof);
  box(0.62, 1.15, 0.12, C.brown, 0, 0.73, d / 2 + 0.08, g);
  for (const wx of [-w * 0.28, w * 0.28]) box(0.7, 0.62, 0.08, 0x9edbea, wx, 1.55, d / 2 + 0.08, g);
  if (style === "school") {
    box(0.12, 1.6, 0.12, C.brown, -w * 0.32, 3.85, 0, g);
    const flag = box(0.58, 0.35, 0.04, C.yellow, -w * 0.05, 4.35, 0, g);
    flags.push({ mesh: flag, baseX: -w * 0.05, baseY: 4.35, phase: 0.8 });
  }
  if (style === "market") {
    box(w * 0.8, 0.18, 1.05, C.yellow, 0, 2.35, d / 2 + 0.45, g);
    box(w * 0.18, 0.65, 0.08, C.orange, -w * 0.28, 1.95, d / 2 + 0.46, g);
    box(w * 0.18, 0.65, 0.08, C.teal, 0, 1.95, d / 2 + 0.46, g);
    box(w * 0.18, 0.65, 0.08, C.coral, w * 0.28, 1.95, d / 2 + 0.46, g);
  }
  const sign = box(Math.min(w * 0.8, 3.2), 0.36, 0.1, C.navy, 0, 2.65, d / 2 + 0.18, g);
  sign.userData.label = label;
}

function createNatureAndStreetFurniture() {
  const treeData = [
    [-14, -8, 1.1], [-5.2, -8.7, 0.85], [-13.8, 2.8, 0.9], [-5.1, 9.2, 1.0],
    [2.7, -9.0, 0.9], [14.0, -7.3, 0.9], [14.2, 8.8, 1.1], [3.0, 9.4, 0.82]
  ];
  treeData.forEach(([x, z, r], i) => createTree(x, z, r, i));
  treeData.forEach(([x, z, r]) => addBlockCircle(x, z, r + 0.58, "樹木"));

  [[-2.3, 5.6], [3.2, 5.6], [-2.7, -5.4], [3.0, -5.4], [13.6, 4.4], [13.6, -3.2]].forEach(([x, z], i) => createLamp(x, z, i));
  [[-7.3, -4.3, 0], [-7.3, -10.0, Math.PI], [7.3, 4.8, Math.PI / 2]].forEach(([x, z, r]) => createBench(x, z, r));
}

function createTree(x, z, scale, index) {
  const g = new THREE.Group();
  g.position.set(x, 1.45, z);
  g.scale.setScalar(scale);
  world.add(g);
  cyl(0.22, 0.3, 1.7, C.brown, 0, 0.82, 0, g, 7);
  ball(0.92, [C.leafA, C.leafB, C.leafC][index % 3], -0.35, 1.8, 0, g);
  ball(0.85, [C.leafB, C.leafC, C.leafA][index % 3], 0.4, 1.9, 0.08, g);
  ball(0.7, C.leafC, 0, 2.45, -0.2, g);
}

function createLamp(x, z, index) {
  const g = new THREE.Group();
  g.position.set(x, 1.45, z);
  world.add(g);
  cyl(0.09, 0.12, 1.8, C.navy, 0, 0.9, 0, g, 6);
  const head = box(0.43, 0.3, 0.43, C.yellow, 0, 1.95, 0, g);
  head.userData.lampPhase = index * 0.7;
  addBlockCircle(x, z, 0.43, "燈柱");
}

function createBench(x, z, rotation) {
  const g = new THREE.Group();
  g.position.set(x, 1.5, z);
  g.rotation.y = rotation;
  world.add(g);
  box(1.65, 0.16, 0.5, C.brown, 0, 0.55, 0, g);
  box(1.65, 0.55, 0.1, C.brown, 0, 0.88, -0.22, g);
  [-0.65, 0.65].forEach((sx) => box(0.1, 0.5, 0.42, C.navy, sx, 0.25, 0, g));
}

function createHarborAndBoat() {
  // 連接主島與水岸的木棧橋。
  box(5.6, 0.35, 3.3, C.brown, 17.9, 0.2, 5.1);
  box(5.2, 0.12, 2.8, 0xc89558, 17.9, 0.42, 5.1);
  addWalkRect(18.5, 5.1, 5.2, 2.8, "碼頭");
  for (let x = 15.8; x <= 20.2; x += 1.1) {
    box(0.12, 0.5, 0.12, C.navy, x, 0.7, 3.7);
    box(0.12, 0.5, 0.12, C.navy, x, 0.7, 6.5);
  }
  box(0.08, 0.08, 2.9, C.yellow, 17.9, 1.04, 3.7);
  box(0.08, 0.08, 2.9, C.yellow, 17.9, 1.04, 6.5);
  boat = createBoat(23, 0.2, 5.8);
}

function createBoat(x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  world.add(g);
  box(3.1, 0.35, 1.25, C.coral, 0, 0.35, 0, g);
  box(2.4, 0.24, 0.75, C.cream, 0, 0.65, 0, g);
  cyl(0.07, 0.07, 2.5, C.brown, 0, 1.65, 0, g, 6);
  const sail = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.8, 3), new THREE.MeshLambertMaterial({ color: C.yellow, flatShading: true }));
  sail.rotation.z = -Math.PI / 2;
  sail.position.set(0.45, 1.65, 0);
  sail.castShadow = true;
  g.add(sail);
  return g;
}

function createStampMarkers() {
  stampSpots.forEach((spot, index) => {
    const g = new THREE.Group();
    g.position.set(spot.x, 1.56, spot.z);
    world.add(g);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.1, 6, 16),
      new THREE.MeshLambertMaterial({ color: spot.color, flatShading: true })
    );
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = true;
    g.add(ring);
    const core = cyl(0.38, 0.38, 0.08, spot.color, 0, 0.03, 0, g, 8);
    core.material.transparent = true;
    core.material.opacity = 0.75;
    const pole = cyl(0.04, 0.04, 1.25, C.navy, 0, 0.68, 0, g, 6);
    const sign = box(0.85, 0.48, 0.08, spot.color, 0, 1.3, 0, g);
    sign.rotation.y = Math.PI / 4;
    stampMarkers.push({
      spot, group: g, ring, core, pole, sign, collected: false,
      quizOpen: false, quizCooldownUntil: 0, waitForExit: false, phase: index * 1.4
    });
  });
}

function createClouds() {
  const cloudData = [[-16, 12, 1.4], [3, -18, 1.2], [20, 14, 1.1]];
  cloudData.forEach(([x, z, scale], index) => {
    const g = new THREE.Group();
    g.position.set(x, 13 + index * 1.2, z);
    g.scale.setScalar(scale);
    world.add(g);
    ball(1.4, 0xf8ffff, 0, 0, 0, g);
    ball(1.0, 0xffffff, 1.1, -0.05, 0.1, g);
    ball(0.85, 0xffffff, -1.0, 0.08, 0.05, g);
    clouds.push({ group: g, baseX: x, phase: index * 2.2 });
  });
}

function makeChibi({ shirt, hair, bag, hat = "none" }) {
  const group = new THREE.Group();
  // 角色只由身體、四肢、頭髮與帽子組成；不建立圓形背景、光暈、選取圈或陰影圓盤。
  // 地面陰影仍由 renderer 的必要 shadow map 處理，不在角色背後新增幾何圓盤。
  group.userData.hasCharacterBackdrop = false;
  const body = new THREE.Group();
  group.add(body);
  const shirtMeshes = [];
  ball(0.72, 0xffd4b5, 0, 2.25, 0, body, 1);
  ball(0.76, hair, 0, 2.55, -0.04, body, 1);
  // 臉部小眼睛讓角色在遠景仍有方向感。
  ball(0.075, C.navy, -0.24, 2.3, 0.64, body, 1);
  ball(0.075, C.navy, 0.24, 2.3, 0.64, body, 1);
  const bodyMesh = box(0.78, 1.05, 0.56, shirt, 0, 1.2, 0, body);
  bodyMesh.userData.isOutfitPart = true;
  shirtMeshes.push(bodyMesh);
  ball(0.32, bag, -0.54, 1.22, -0.16, body, 1);

  const armL = new THREE.Group();
  const armR = new THREE.Group();
  armL.position.set(-0.52, 1.62, 0);
  armR.position.set(0.52, 1.62, 0);
  body.add(armL, armR);
  const armLPart = capsulePart(0.22, 0.72, shirt, 0, -0.38, 0, armL);
  const armRPart = capsulePart(0.22, 0.72, shirt, 0, -0.38, 0, armR);
  [armLPart, armRPart].forEach((part) => part.traverse((child) => {
    if (child.isMesh) {
      child.userData.isOutfitPart = true;
      shirtMeshes.push(child);
    }
  }));

  const legL = new THREE.Group();
  const legR = new THREE.Group();
  legL.position.set(-0.24, 0.72, 0);
  legR.position.set(0.24, 0.72, 0);
  body.add(legL, legR);
  capsulePart(0.22, 0.66, C.navy, 0, -0.34, 0, legL);
  capsulePart(0.22, 0.66, C.navy, 0, -0.34, 0, legR);
  const shoeL = box(0.38, 0.2, 0.6, C.coral, 0, -0.68, 0.1, legL);
  const shoeR = box(0.38, 0.2, 0.6, C.coral, 0, -0.68, 0.1, legR);
  const chibi = { group, body, armL, armR, legL, legR, shoeL, shoeR, shirtMeshes, hatGroup: null, hatStyle: "none", phase: 0, speed: 0 };
  setHatStyle(chibi, hat);
  return chibi;
}

function setHatStyle(chibi, style = "none") {
  if (chibi.hatGroup) chibi.body.remove(chibi.hatGroup);
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 2.7, 0);
  chibi.body.add(hatGroup);
  const hatColors = {
    "cap-red": C.coral,
    "beanie-purple": 0x9366c2,
    "sun-yellow": C.yellow,
    "bucket-green": C.grassDark,
    "sailor-blue": C.blue
  };
  const color = hatColors[style] || C.navy;
  if (style === "cap-red") {
    cyl(0.44, 0.48, 0.22, color, 0, 0.17, 0, hatGroup, 8);
    box(0.82, 0.08, 0.42, color, 0, 0.03, 0.28, hatGroup);
  } else if (style === "beanie-purple") {
    cyl(0.43, 0.48, 0.34, color, 0, 0.19, 0, hatGroup, 8);
    ball(0.27, color, 0, 0.43, 0, hatGroup, 1);
  } else if (style === "sun-yellow") {
    cyl(0.7, 0.7, 0.08, color, 0, 0.04, 0, hatGroup, 10);
    cyl(0.34, 0.43, 0.3, color, 0, 0.22, 0, hatGroup, 8);
  } else if (style === "bucket-green") {
    cyl(0.57, 0.63, 0.12, color, 0, 0.07, 0, hatGroup, 8);
    cyl(0.42, 0.48, 0.32, color, 0, 0.25, 0, hatGroup, 8);
  } else if (style === "sailor-blue") {
    cyl(0.58, 0.58, 0.08, C.white, 0, 0.05, 0, hatGroup, 10);
    cyl(0.39, 0.43, 0.3, color, 0, 0.23, 0, hatGroup, 8);
    box(0.42, 0.06, 0.06, C.white, 0, 0.25, 0.4, hatGroup);
  }
  chibi.hatGroup = hatGroup;
  chibi.hatStyle = style;
}

function applyPlayerAppearance(settings = {}) {
  if (!player) return;
  const safeName = Array.from(String(settings.name ?? "").trim()).slice(0, 16).join("");
  if (!safeName) return;
  const shirtColors = {
    "sunset-orange": C.orange,
    "ocean-blue": C.blue,
    "leaf-green": C.grassDark,
    "berry-pink": C.coral,
    "lemon-yellow": C.yellow
  };
  const shirtColor = shirtColors[settings.shirt] || C.orange;
  playerName = safeName;
  player.userData.displayName = safeName;
  player.shirtMeshes.forEach((mesh) => mesh.material.color.setHex(shirtColor));
  setHatStyle(player, settings.hat || "none");
}

function capsulePart(radius, length, color, x, y, z, parent) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  cyl(radius, radius, length, color, 0, 0, 0, g, 8);
  ball(radius, color, 0, length / 2, 0, g);
  ball(radius, color, 0, -length / 2, 0, g);
  return g;
}

function resizeThree() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  const aspect = width / Math.max(height, 1);
  camera.left = (-viewSize * aspect) / 2;
  camera.right = (viewSize * aspect) / 2;
  camera.top = viewSize / 2;
  camera.bottom = -viewSize / 2;
  camera.updateProjectionMatrix();
}

function updateCamera() {
  if (!player || !camera) return;
  // 使用短弧度差處理方位角，避免跨越 ±PI 時相機繞遠路旋轉。
  const azimuthDelta = Math.atan2(
    Math.sin(targetCameraAzimuth - cameraAzimuth),
    Math.cos(targetCameraAzimuth - cameraAzimuth)
  );
  cameraAzimuth += azimuthDelta * 0.16;
  cameraPitch += (targetCameraPitch - cameraPitch) * 0.16;

  const focus = new THREE.Vector3(player.group.position.x, 0.5, player.group.position.z);
  const horizontalDistance = Math.cos(cameraPitch) * CAMERA_DISTANCE;
  camera.position.set(
    focus.x + Math.cos(cameraAzimuth) * horizontalDistance,
    focus.y + Math.sin(cameraPitch) * CAMERA_DISTANCE,
    focus.z + Math.sin(cameraAzimuth) * horizontalDistance
  );
  camera.lookAt(focus);
}

function getCameraGroundAxes() {
  // 由目前相機方位換算畫面右方與畫面上方的地面方向，
  // 因此相機旋轉後 WASD／方向鍵仍會依玩家看到的方向移動。
  const screenRight = new THREE.Vector3(Math.sin(cameraAzimuth), 0, -Math.cos(cameraAzimuth));
  const screenUp = new THREE.Vector3(-Math.cos(cameraAzimuth), 0, -Math.sin(cameraAzimuth));
  return { screenRight, screenUp };
}

function isInsideRect(x, z, rect, margin = 0) {
  return x >= rect.x - rect.w / 2 + margin && x <= rect.x + rect.w / 2 - margin && z >= rect.z - rect.d / 2 + margin && z <= rect.z + rect.d / 2 - margin;
}

function isWalkable(x, z) {
  return walkRects.some((rect) => isInsideRect(x, z, rect, 0.45));
}

function isInsideStampAccess(x, z) {
  return stampSpots.some((spot) => Math.hypot(x - spot.x, z - spot.z) <= STAMP_ACCESS_RADIUS);
}

function hitsBlock(x, z) {
  // 集章點需要可被走入；其合理進入半徑優先於建築、樹木與燈柱碰撞。
  if (isInsideStampAccess(x, z)) return false;
  if (blockRects.some((rect) => isInsideRect(x, z, rect, -0.48))) return true;
  return blockCircles.some((circle) => Math.hypot(x - circle.x, z - circle.z) < circle.r + 0.35);
}

function tryMove(dx, dz) {
  const px = player.group.position.x;
  const pz = player.group.position.z;
  const nextX = px + dx;
  const nextZ = pz + dz;
  let moved = false;
  if (isWalkable(nextX, nextZ) && !hitsBlock(nextX, nextZ)) {
    player.group.position.x = nextX;
    player.group.position.z = nextZ;
    moved = true;
  } else if (isWalkable(nextX, pz) && !hitsBlock(nextX, pz)) {
    player.group.position.x = nextX;
    moved = true;
  } else if (isWalkable(px, nextZ) && !hitsBlock(px, nextZ)) {
    player.group.position.z = nextZ;
    moved = true;
  }
  return moved;
}

function clampTarget(point) {
  let best = null;
  let bestDistance = Infinity;
  walkRects.forEach((rect) => {
    const x = THREE.MathUtils.clamp(point.x, rect.x - rect.w / 2 + 0.8, rect.x + rect.w / 2 - 0.8);
    const z = THREE.MathUtils.clamp(point.z, rect.z - rect.d / 2 + 0.8, rect.z + rect.d / 2 - 0.8);
    const candidate = new THREE.Vector3(x, 0, z);
    const distance = candidate.distanceToSquared(point);
    if (distance < bestDistance && !hitsBlock(x, z)) {
      best = candidate;
      bestDistance = distance;
    }
  });
  return best;
}

function setTargetFromScreen(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const point = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(groundPlane, point)) targetPoint = clampTarget(point);
}

function updatePlayer(dt, now) {
  if (movementLocked || quizOpenProvider()) {
    player.speed = 0;
    player.phase += dt * 2;
    player.legL.rotation.x = 0;
    player.legR.rotation.x = 0;
    player.armL.rotation.x = 0;
    player.armR.rotation.x = 0;
    updateCamera();
    return;
  }
  let sx = 0;
  let sy = 0;
  if (inputProvider) {
    if (inputProvider(65) || inputProvider(37)) sx -= 1;
    if (inputProvider(68) || inputProvider(39)) sx += 1;
    if (inputProvider(87) || inputProvider(38)) sy += 1;
    if (inputProvider(83) || inputProvider(40)) sy -= 1;
  }
  let dx = 0;
  let dz = 0;
  if (sx !== 0 || sy !== 0) {
    targetPoint = null;
    const { screenRight, screenUp } = getCameraGroundAxes();
    const direction = new THREE.Vector3().addScaledVector(screenRight, sx).addScaledVector(screenUp, sy).normalize();
    dx = direction.x * dt * 7.0;
    dz = direction.z * dt * 7.0;
  } else if (targetPoint) {
    const toTarget = new THREE.Vector3(targetPoint.x - player.group.position.x, 0, targetPoint.z - player.group.position.z);
    if (toTarget.length() > 0.18) {
      toTarget.normalize();
      dx = toTarget.x * dt * 5.2;
      dz = toTarget.z * dt * 5.2;
    } else {
      targetPoint = null;
    }
  }
  const moving = Math.abs(dx) + Math.abs(dz) > 0;
  if (moving) {
    const moved = tryMove(dx, dz);
    player.speed = moved ? 1 : 0;
    if (moved) player.group.rotation.y = Math.atan2(dx, dz);
  } else {
    player.speed = 0;
  }
  player.phase += dt * (player.speed ? 11 : 2);
  const swing = Math.sin(player.phase) * 0.65 * player.speed;
  player.legL.rotation.x = swing;
  player.legR.rotation.x = -swing;
  player.armL.rotation.x = -swing;
  player.armR.rotation.x = swing;
  player.group.position.y = 0.94 + (player.speed ? Math.abs(Math.sin(player.phase * 0.5)) * 0.05 : 0);

  updateStampInteraction(now);
  updateCamera();
}

function updateStampInteraction(now) {
  stampMarkers.forEach((marker) => {
    const distance = Math.hypot(player.group.position.x - marker.spot.x, player.group.position.z - marker.spot.z);
    if (distance > STAMP_ACCESS_RADIUS + 0.45) marker.waitForExit = false;
    if (!marker.collected && !quizOpenProvider() && distance <= STAMP_ACCESS_RADIUS && !marker.waitForExit && now >= marker.quizCooldownUntil) {
      stampEnterHandler?.(marker);
    }
  });
}


function updateNPCs(now) {
  npcs.forEach((npc) => {
    const walkClock = now * 0.001 * npc.walkSpeed * 2.2 + npc.phase;
    const wave = Math.sin(walkClock) * npc.direction;
    const velocity = Math.cos(walkClock) * npc.direction;
    if (npc.axis === "x") {
      npc.group.position.x = npc.startX + wave * npc.range;
      npc.group.position.z = npc.startZ;
      npc.group.rotation.y = Math.atan2(velocity, 0);
    } else {
      npc.group.position.x = npc.startX;
      npc.group.position.z = npc.startZ + wave * npc.range;
      npc.group.rotation.y = Math.atan2(0, velocity);
    }
    const walkAmount = Math.min(1, Math.abs(velocity) + 0.12);
    const swing = Math.sin(walkClock * 2.0) * 0.62 * walkAmount;
    npc.legL.rotation.x = swing;
    npc.legR.rotation.x = -swing;
    npc.armL.rotation.x = -swing;
    npc.armR.rotation.x = swing;
    npc.group.position.y = 0.94 + Math.abs(Math.sin(walkClock)) * 0.045;
  });
}

function updateAnimations(now) {
  updateSun(now);
  updateSunExplosion(now);
  updateNPCs(now);
  waterWaves.forEach((wave, index) => {
    wave.position.y = -0.08 + Math.sin(now * 0.0018 + index * 0.72) * 0.035;
    wave.scale.x = 0.86 + Math.sin(now * 0.0012 + index) * 0.12;
  });
  clouds.forEach((cloud) => {
    cloud.group.position.x = cloud.baseX + Math.sin(now * 0.00008 + cloud.phase) * 2.6;
    cloud.group.position.y += Math.sin(now * 0.00045 + cloud.phase) * 0.0012;
  });
  flags.forEach((flag) => {
    flag.mesh.rotation.y = Math.sin(now * 0.003 + flag.phase) * 0.18;
    flag.mesh.position.x = flag.baseX + Math.sin(now * 0.003 + flag.phase) * 0.08;
  });
  if (boat) {
    boat.position.y = 0.2 + Math.sin(now * 0.0015) * 0.08;
    boat.rotation.y = Math.sin(now * 0.0007) * 0.035;
  }
  stampMarkers.forEach((marker) => {
    const pulse = 1 + Math.sin(now * 0.003 + marker.phase) * 0.08;
    marker.ring.scale.set(pulse, pulse, pulse);
    marker.core.material.opacity = marker.collected ? 0.38 : 0.62 + (pulse - 0.92) * 0.7;
  });
}

function setupThree() {
  sunCycleStart = performance.now() - SUN_CYCLE_MS * 0.06;
  let root = document.getElementById("island3d-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "island3d-root";
    root.className = "island3d-root";
    document.body.appendChild(root);
  }
  root.replaceChildren();
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  root.appendChild(renderer.domElement);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 180);
  clock = new THREE.Clock();
  createScene();
  resizeThree();
  updateCamera();
}
function clearTarget() {
  targetPoint = null;
}

function setInputProvider(provider) {
  inputProvider = provider;
}

function setQuizCallbacks({ isOpen, onStampEnter }) {
  quizOpenProvider = isOpen || (() => false);
  stampEnterHandler = onStampEnter || null;
}

function applyCameraDrag(deltaX, deltaY) {
  targetCameraAzimuth -= deltaX * CAMERA_DRAG_SENSITIVITY;
  targetCameraPitch = THREE.MathUtils.clamp(
    targetCameraPitch + deltaY * CAMERA_DRAG_SENSITIVITY,
    CAMERA_MIN_PITCH,
    CAMERA_MAX_PITCH
  );
}

function zoomCamera(delta) {
  viewSize = THREE.MathUtils.clamp(viewSize + delta * 0.012, 20, 42);
  resizeThree();
}

function projectWorldToScreen(x, y, z, width, height) {
  const point = new THREE.Vector3(x, y, z).project(camera);
  return {
    x: (point.x + 1) * 0.5 * width,
    y: (1 - point.y) * 0.5 * height,
    depth: point.z
  };
}

function getSceneState() {
  return {
    camera,
    player,
    playerName,
    npcs,
    remotePlayers,
    targetPoint,
    stampMarkers,
    projectWorldToScreen,
    getSunTimeLabel,
    getSunStatus,
    sunCelebration,
    clearTarget,
    setTargetFromScreen,
    applyCameraDrag,
    zoomCamera
  };
}

function createRuntimeStyles() {
  const style = document.createElement("style");
  style.textContent = `
    :root { color-scheme: light; font-family: "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif; }
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: #8ed4e0; }
    body { position: relative; }
    #island3d-root, .island-hud { position: fixed; inset: 0; width: 100%; height: 100%; }
    #island3d-root { z-index: 0; }
    #island3d-root canvas { display: block; width: 100%; height: 100%; }
    .island-hud { z-index: 2; display: block; outline: none; }
  `;
  document.head.appendChild(style);
}

function startGame() {
  movementLocked = true;
  createRuntimeStyles();
  setupThree();
  setInputProvider(getKeyDown);
  setQuizCallbacks({ isOpen: isQuizOpen, onStampEnter: openQuiz });
  initUI({
    getState: getSceneState,
    setMovementLocked: (locked) => {
      movementLocked = Boolean(locked);
      if (movementLocked) clearTarget();
    },
    onStampCompleted: (marker) => {
      marker.quizOpen = true;
    },
    onAllStampsCompleted: () => {
      triggerSunCelebration();
    },
    onProgress: (progress) => {
      sendProgress(progress);
    },
    onGameStart: (settings) => {
      applyPlayerAppearance(settings);
      currentRoleId = settings.roleId;
      joinMultiplayer(settings);
      movementLocked = false;
    }
  });

  let previous = performance.now();
  const frame = (now) => {
    const dt = Math.min((now - previous) / 1000, 0.04);
    previous = now;
    updatePlayer(dt, now);
    sendMoveIfNeeded(now);
    updateAnimations(now);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

startGame();

export {
  setupThree,
  resizeThree,
  updatePlayer,
  updateAnimations,
  setTargetFromScreen,
  clearTarget,
  applyCameraDrag,
  zoomCamera,
  getSunTimeLabel,
  getSunStatus,
  getSceneState,
  triggerSunCelebration,
  createSunExplosion
};
