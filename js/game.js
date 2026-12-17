import * as THREE from "three";

/* ================= Configuración ================= */
const MIN = -8, MAX = 8, COLS = MAX - MIN + 1, T = 42, MAX_TEAM = 8;
const PREFIX = "crossroad-eq-";
const BLOCKED = "Tu navegador bloqueó PeerJS. Desactiva el bloqueador de anuncios para esta página y recarga.";
const TEAM = { 1: { name: "Azul", color: 0x2f8fff }, 2: { name: "Naranja", color: 0xff8a1f } };
const FFA_COLORS = [0x2f8fff, 0xff8a1f, 0xe5484d, 0x30b566, 0xa66cff, 0xf5c518, 0x26c6da, 0xff6fb5, 0x8d6e63, 0x546e7a, 0x9ccc22, 0x3949ab, 0xb71c1c, 0x00897b, 0xce93d8, 0x222222];
const css = (n) => "#" + n.toString(16).padStart(6, "0");
const colorOf = (p) => (state.ffa ? FFA_COLORS[p.color % FFA_COLORS.length] : TEAM[p.team].color);
const CAUSE = { car: "atropellado", truck: "arrollado por un camión", train: "arrollado por el tren", water: "cayó al agua", time: "sin tiempo", left: "se desconectó" };
const LEVELS = [
  { name: "Pradera", goal: 20, time: 60, speed: 1.0, mix: { forest: 4, car: 4, truck: 2 },
    sky: ["#8fd3ff", "#e6f7ff"], grass: 0xbaf455, edge: 0x99c846, road: 0x454a59, leaf: 0x7aa21d, sun: 2.2, amb: 1.6 },
  { name: "Río al atardecer", goal: 25, time: 70, speed: 1.15, mix: { forest: 3, car: 3, truck: 2, river: 3 },
    sky: ["#ff9a76", "#ffe0b2"], grass: 0xc9d65a, edge: 0x9fae42, road: 0x514855, leaf: 0xd9822b, sun: 2.0, amb: 1.4 },
  { name: "Vía del tren nocturna", goal: 30, time: 80, speed: 1.3, mix: { forest: 2, car: 3, truck: 2, river: 2, train: 2 },
    sky: ["#0b1030", "#2b3a6b"], grass: 0x3f7a5a, edge: 0x2f5c45, road: 0x2b2f42, leaf: 0x24573f, sun: 1.1, amb: 1.1, night: true },
  { name: "Ventisca", goal: 35, time: 90, speed: 1.45, mix: { forest: 2, car: 3, truck: 3, river: 2, train: 2 },
    sky: ["#b8c7e0", "#f4f8ff"], grass: 0xf1f6ff, edge: 0xd5deee, road: 0x6b7285, leaf: 0x4f8f86, sun: 1.6, amb: 1.7, snow: true },
  { name: "Volcán", goal: 40, time: 100, speed: 1.65, mix: { forest: 2, car: 3, truck: 3, river: 3, train: 2 },
    sky: ["#2a0a12", "#b3341f"], grass: 0x6b5149, edge: 0x4d3a36, road: 0x241d22, leaf: 0x3a2b2b, sun: 2.0, amb: 1.3, water: 0xff5a14, night: true },
];

/* ================= Utilidades ================= */
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
function rng(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const mod = (a, n) => ((a % n) + n) % n;
let audio;
function beep(freq, dur = 0.08, type = "square", vol = 0.04) {
  try {
    audio ||= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch {}
}

/* ================= Generación del mapa (igual en todos los equipos gracias a la semilla) ================= */
function generateMap(level, seed) {
  const L = LEVELS[level], r = rng(seed + level * 7919);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pool = Object.entries(L.mix).flatMap(([k, n]) => Array(n).fill(k));
  const rows = {};
  let path = 0; // columna que siempre queda transitable
  for (let i = 1; i < L.goal; i++) {
    let type = i < 3 ? "forest" : pool[int(0, pool.length - 1)];
    if (type === "river" && rows[i - 1]?.type === "river") type = "forest";
    const row = { type, dir: r() < 0.5 ? 1 : -1 };
    if (type === "forest") {
      const next = Math.max(MIN, Math.min(MAX, path + int(-3, 3)));
      const free = new Set();
      for (let c = Math.min(path, next); c <= Math.max(path, next); c++) free.add(c);
      path = next;
      row.trees = [];
      for (let n = 0; n < 6; n++) {
        const c = int(MIN, MAX);
        if (!free.has(c)) { free.add(c); row.trees.push({ c, h: [20, 45, 60][int(0, 2)] }); }
      }
    } else if (type === "river") {
      row.pads = new Set([path]);
      while (row.pads.size < 6) row.pads.add(int(MIN, MAX));
    } else if (type === "train") {
      row.period = 5 + r() * 3; row.offset = r() * row.period;
    } else {
      const count = type === "car" ? 3 : 2;
      const len = (COLS + 6) * T, slot = len / count, base = r() * len;
      row.speed = [105, 130, 160][int(0, 2)] * L.speed;
      row.vehicles = Array.from({ length: count }, (_, k) => ({
        x0: base + k * slot + r() * slot * 0.35,
        color: [0xe5484d, 0xf5c518, 0x3ecf8e, 0xa66cff, 0x26c6da][int(0, 4)],
      }));
    }
    rows[i] = row;
  }
  return rows;
}
const vehicleX = (row, v, t) => { const len = (COLS + 6) * T; return mod(v.x0 + row.dir * row.speed * t, len) - len / 2; };
const TRAIN_LEN = 620, TRAIN_SPEED = 1100, TRAIN_WARN = 1.3;
function trainState(row, t) {
  const p = mod(t + row.offset, row.period), span = (COLS + 6) * T + TRAIN_LEN;
  const travel = (p - TRAIN_WARN) * TRAIN_SPEED;
  const on = travel >= 0 && travel <= span;
  return { warn: p < TRAIN_WARN || on, on, x: row.dir * (travel - span / 2) };
}

/* ================= Escena 3D ================= */
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
$("#stage").append(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2000);
camera.up.set(0, 0, 1);
const ambient = new THREE.AmbientLight(0xffffff, 1.6);
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.up.set(0, 0, 1);
Object.assign(sun.shadow.camera, { left: -500, right: 500, top: 500, bottom: -500, near: 10, far: 1200 });
scene.add(ambient, sun, sun.target);
const world = new THREE.Group(), actorsGroup = new THREE.Group();
scene.add(world, actorsGroup);

function resize() {
  const { clientWidth: w, clientHeight: h } = $("#stage");
  if (!w || !h) return;
  renderer.setSize(w, h);
  const size = document.body.classList.contains("admin") ? 460 : 320, a = w / h;
  const W = a < 1 ? size : size * a, H = a < 1 ? size / a : size;
  Object.assign(camera, { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2 });
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe($("#stage"));

const geoCache = {}, matCache = {};
function box(w, d, h, color, x = 0, y = 0, z = 0, shadow = true, glow = false) {
  const g = (geoCache[`${w},${d},${h}`] ||= new THREE.BoxGeometry(w, d, h));
  const m = (matCache[color + (glow ? "g" : "")] ||= glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color, flatShading: true }));
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow; mesh.receiveShadow = !glow;
  return mesh;
}
const group = (...kids) => { const g = new THREE.Group(); if (kids.length) g.add(...kids); return g; };

function vehicleModel(type, color, dir, night) {
  const g = group();
  const lights = (front) => [-9, 9].forEach((y) => g.add(box(2, 6, 4, night ? 0xfff3a0 : 0xffffff, front, y, 13, false, true)));
  if (type === "car") {
    g.add(box(60, 30, 15, color, 0, 0, 13), box(32, 26, 13, 0xf4f4f8, -6, 0, 27), box(34, 22, 8, 0x3b4a6b, -6, 0, 27), box(22, 27, 8, 0x3b4a6b, -6, 0, 27));
    [-18, 18].forEach((x) => g.add(box(12, 33, 12, 0x222228, x, 0, 6)));
    lights(30);
  } else {
    g.add(box(68, 34, 34, 0xdfe6ff, -16, 0, 27), box(70, 35, 6, color, -16, 0, 27), box(28, 30, 28, color, 36, 0, 22), box(4, 26, 10, 0x3b4a6b, 50, 0, 28));
    [-38, -6, 36].forEach((x) => g.add(box(12, 35, 12, 0x222228, x, 0, 6)));
    lights(50);
  }
  if (dir < 0) g.rotation.z = Math.PI;
  return g;
}

let rows = {}, animated = [], snow = null, level = 0;
function buildWorld(lv, seed) {
  const L = LEVELS[lv];
  level = lv;
  rows = generateMap(lv, seed);
  world.clear(); animated = [];
  $("#stage").style.background = `linear-gradient(${L.sky[0]},${L.sky[1]})`;
  ambient.intensity = L.amb; sun.intensity = L.sun;
  const rand = rng(seed + 99);
  const width = COLS * T;
  for (let i = -8; i <= L.goal + 12; i++) {
    const row = rows[i] || { type: "grass" };
    const g = group(); g.position.y = i * T; world.add(g);
    const ground = (color, side, z = -1.5, h = 3) => [-1, 0, 1].forEach((k) => g.add(box(width, T, h, k ? side : color, k * width, 0, z, false)));
    if (row.type === "grass" || row.type === "forest") {
      const alt = i % 2 ? 0 : 0x0a0a00;
      ground(L.grass - alt, L.edge - alt, 0);
      for (let n = 0; n < 4; n++) g.add(box(4, 4, 4, [0xffffff, 0xffd23f, 0xff7ab6, L.edge][Math.floor(rand() * 4)], (rand() - 0.5) * width, (rand() - 0.5) * 30, 2, false));
      // árboles decorativos fuera de la zona jugable
      for (let n = 0; n < 6; n++) {
        const c = (n % 2 ? 1 : -1) * (MAX + 1 + Math.floor(rand() * 7)), h = 20 + rand() * 40;
        g.add(box(14, 14, 20, 0x5d3a2e, c * T, 0, 11), box(30, 30, h, L.leaf, c * T, 0, 20 + h / 2));
      }
      row.trees?.forEach(({ c, h }) => {
        g.add(box(14, 14, 20, 0x5d3a2e, c * T, 0, 11), box(30, 30, h, L.leaf, c * T, 0, 20 + h / 2));
        if (L.snow) g.add(box(31, 31, 6, 0xffffff, c * T, 0, 23 + h));
      });
    } else if (row.type === "river") {
      ground(L.water || 0x46b8ef, L.water ? 0xc9400a : 0x2f94c9, -4);
      row.pads.forEach((c) => g.add(box(32, 32, 5, L.water ? 0x8d8d99 : 0x3fa650, c * T, 0, -0.5), box(8, 8, 2, L.water ? 0x6e6e7a : 0xff9ecb, c * T + 8, 8, 3)));
    } else if (row.type === "train") {
      ground(0x8b7d70, 0x6f6459);
      for (let x = -width; x <= width; x += 21) g.add(box(7, 34, 2, 0x5d4033, x, 0, 1, false));
      [-9, 9].forEach((y) => g.add(box(width * 3, 3, 3, 0xc8ced8, 0, y, 3, false)));
      const train = group();
      for (let k = 0; k < 4; k++) {
        const x = -row.dir * (k * 155 - TRAIN_LEN / 2 + 80);
        train.add(box(148, 34, 34, k ? 0xd9dde8 : 0xe5484d, x, 0, 24), box(130, 36, 10, 0x2b3350, x, 0, 30), box(120, 24, 8, 0x222228, x, 0, 6));
      }
      const off = box(8, 8, 10, 0x55202a, -3 * T + 21, -17, 32, false, true), on = box(9, 9, 11, 0xff2030, -3 * T + 21, -17, 32, false, true);
      g.add(box(4, 4, 28, 0x333333, -3 * T + 21, -17, 14), off, on, train);
      animated.push({ kind: "train", row, train, on, off });
    } else {
      ground(L.road, L.road - 0x0a0a0a);
      if (["car", "truck"].includes(rows[i - 1]?.type)) for (let x = -width; x < width; x += 60) g.add(box(24, 3, 1, 0xcfd3e0, x, -T / 2, 0.5, false));
      row.vehicles.forEach((v) => {
        const model = vehicleModel(row.type, v.color, row.dir, L.night);
        g.add(model);
        animated.push({ kind: "vehicle", row, v, model });
      });
    }
    if (i === L.goal) {
      for (let c = MIN; c <= MAX; c++) for (let k = 0; k < 2; k++) g.add(box(T, T / 2, 1, (c + k) % 2 ? 0x111111 : 0xffffff, c * T, (k - 0.5) * T / 2, 2, false));
      [MIN, MAX].forEach((c) => g.add(box(8, 8, 70, 0xeeeeee, c * T, 0, 35), box(30, 4, 20, 0xffd23f, c * T + (c < 0 ? 18 : -18), 0, 60)));
    }
  }
  snow = null;
  if (L.snow) {
    const pts = new Float32Array(1800).map((_, k) => (k % 3 === 2 ? Math.random() * 250 : (Math.random() - 0.5) * 900));
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 3 }));
    world.add(snow);
  }
}

/* ================= Personajes ================= */
function label(text, color) {
  const c = el("canvas", { width: 256, height: 64 }), x = c.getContext("2d");
  x.font = "800 34px Nunito, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
  x.lineWidth = 8; x.strokeStyle = "#000c"; x.strokeText(text, 128, 32); x.fillStyle = color; x.fillText(text, 128, 32);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(72, 18, 1); s.position.z = 46;
  return s;
}
function chicken(color, name, me) {
  const body = group(
    box(18, 18, 18, 0xffffff, 0, 0, 13), box(19, 19, 6, color, 0, 0, 10),
    box(6, 6, 5, color, 0, 2, 25), box(6, 5, 4, 0xffa31a, 0, 11, 16),
    box(2, 2, 3, 0x111111, -9, 5, 19), box(2, 2, 3, 0x111111, 9, 5, 19),
    box(4, 6, 4, 0xffa31a, -5, 1, 2), box(4, 6, 4, 0xffa31a, 5, 1, 2));
  const g = group(body, label(me ? `▼ ${name}` : name, me ? "#ffe45c" : "#ffffff"));
  g.userData = { body };
  return g;
}
const actors = new Map(); // pid -> {model, r, c, x, y, fromX, fromY, t0}
function syncActors(players) {
  for (const [pid, a] of actors) if (!players.some((p) => p.pid === pid && p.status !== "waiting")) { actorsGroup.remove(a.model); actors.delete(pid); }
  for (const p of players) {
    if (p.status === "waiting") continue;
    let a = actors.get(p.pid);
    const color = colorOf(p);
    if (a && a.color !== color) { actorsGroup.remove(a.model); actors.delete(p.pid); a = null; }
    if (!a) {
      a = { color, model: chicken(color, p.name, p.pid === myPid), r: p.r, c: p.c, x: p.c * T, y: p.r * T, t0: 0 };
      actors.set(p.pid, a); actorsGroup.add(a.model);
    }
    a.status = p.status; a.cause = p.cause;
    if (p.pid !== myPid) moveActor(a, p.r, p.c);
  }
}
const STEP = 0.17;
function moveActor(a, r, c) {
  if (a.r === r && a.c === c) return;
  Object.assign(a, { fromX: a.x, fromY: a.y, r, c, t0: performance.now() });
  const dx = c * T - a.x, dy = r * T - a.y;
  if (dx || dy) a.model.userData.body.rotation.z = Math.atan2(-dx, dy);
}
function animateActor(a) {
  const p = a.t0 ? Math.min(1, (performance.now() - a.t0) / (STEP * 1000)) : 1;
  a.x = p < 1 ? a.fromX + (a.c * T - a.fromX) * p : a.c * T;
  a.y = p < 1 ? a.fromY + (a.r * T - a.fromY) * p : a.r * T;
  const dead = a.status === "dead", body = a.model.userData.body;
  a.model.position.set(a.x, a.y, p < 1 ? Math.sin(p * Math.PI) * 10 : 0);
  body.scale.set(dead ? 1.5 : 1, dead ? 1.5 : 1, dead ? (a.cause === "water" ? 0.05 : 0.18) : 1);
  return p >= 1;
}

/* ================= Estado compartido ================= */
let role = null, peer = null, myPid = null;
let state = { phase: "lobby", players: [], level: 0, total: 5, seed: 1, startAt: 0, endsAt: 0, scores: { 1: 0, 2: 0 }, log: [] };
let clockOffset = 0; // reloj del admin - reloj local
const now = () => Date.now() + clockOffset;
let builtKey = "";

function applyState(s) {
  state = s;
  const key = `${s.level}:${s.seed}`;
  if (key !== builtKey) {
    builtKey = key; buildWorld(s.level, s.seed);
    actorsGroup.clear(); actors.clear(); me.reset(); focusPid = null;
  }
  syncActors(s.players);
  if (role === "player") {
    const p = myInfo();
    const a = actors.get(myPid);
    // tras reconectar, retomar la posición guardada por el admin
    if (p && a && p.status === "alive" && !me.synced) { moveActor(a, p.r, p.c); me.synced = true; }
  }
  renderUI();
}
const myInfo = () => state.players.find((p) => p.pid === myPid);

/* ================= ADMIN (anfitrión) ================= */
const conns = new Map(); // pid -> conexión
let dirty = false;
const send = (c, msg) => { if (c?.open) c.send(msg); };
const broadcast = (msg) => conns.forEach((c) => send(c, msg));
const publish = () => { broadcast({ type: "state", state }); applyState({ ...state }); };

function createRoom() {
  if (!window.Peer) return ($("#err").textContent = BLOCKED);
  const code = Array.from({ length: 5 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");
  $("#err").textContent = "Creando sala…";
  peer = new Peer(PREFIX + code.toLowerCase(), window.PEER_OPTS);
  peer.on("open", () => {
    role = "host";
    document.body.classList.add("admin");
    $("#home").classList.add("hidden"); $("#panel").classList.remove("hidden"); $("#hud").classList.remove("hidden");
    $("#code").textContent = code;
    const link = `${location.href.split(/[?#]/)[0]}?sala=${code}`;
    try { const q = qrcode(0, "M"); q.addData(link); q.make(); $("#qr").innerHTML = q.createSvgTag(4, 0); }
    catch { $("#qr").classList.add("hidden"); } // si bloquean la librería del QR, el juego sigue
    $("#copy").onclick = () => navigator.clipboard.writeText(link).then(() => ($("#copy").textContent = "¡Enlace copiado!"), () => prompt("Copia el enlace:", link));
    state.seed = Math.floor(Math.random() * 1e9);
    resize(); publish();
    setInterval(hostTick, 100);
    addEventListener("beforeunload", (e) => e.preventDefault());
  });
  peer.on("connection", (conn) => {
    conn.on("data", (m) => onHostData(conn, m));
    conn.on("close", () => { const p = state.players.find((q) => conns.get(q.pid) === conn); if (p) { p.lastSeen = 0; dirty = true; } });
  });
  peer.on("disconnected", () => !peer.destroyed && peer.reconnect());
  peer.on("error", (e) => {
    if (role !== "host") { $("#err").textContent = "No se pudo crear la sala (" + e.type + "). Intenta de nuevo."; peer.destroy(); }
  });
}

function onHostData(conn, m) {
  if (!m || typeof m !== "object") return;
  if (m.type === "hello") {
    const pid = String(m.pid);
    let team = m.team === 2 ? 2 : 1;
    let p = state.players.find((q) => q.pid === pid);
    if (!p) {
      const full = (t) => state.players.filter((q) => q.team === t).length >= MAX_TEAM;
      if (state.ffa && full(team)) team = 3 - team;
      if (full(team)) return send(conn, { type: "reject", reason: `El equipo ${TEAM[team].name} ya tiene ${MAX_TEAM} jugadores.` });
      const name = String(m.name || "").trim().slice(0, 12) || "Jugador";
      let color = 0;
      while (state.players.some((q) => q.color === color)) color++;
      p = { pid, name, team, color, status: state.phase === "lobby" ? "lobby" : "waiting", r: 0, c: 0, best: 0, points: 0 };
      state.players.push(p);
    }
    conns.set(pid, conn);
    Object.assign(p, { connected: true, lastSeen: Date.now() });
    send(conn, { type: "welcome" });
    return publish();
  }
  const p = state.players.find((q) => conns.get(q.pid) === conn);
  if (!p) return;
  p.lastSeen = Date.now();
  if (!p.connected) { p.connected = true; dirty = true; }
  if (m.type === "ping") return send(conn, { type: "pong", t: m.t, h: Date.now() });
  if (state.phase !== "playing" || p.status !== "alive" || m.level !== state.level) return;
  const goal = LEVELS[state.level].goal;
  if (m.type === "pos" && Number.isInteger(m.r) && Number.isInteger(m.c)) {
    p.r = Math.max(0, Math.min(goal, m.r)); p.c = Math.max(MIN, Math.min(MAX, m.c));
    p.best = Math.max(p.best, p.r);
    if (p.r >= goal) {
      const order = state.players.filter((q) => q.status === "done").length;
      p.status = "done";
      p.time = (Date.now() - state.startAt) / 1000;
      p.points += 200 + Math.max(0, 8 - order) * 20;
      return publish();
    }
    dirty = true;
  } else if (m.type === "dead" && CAUSE[m.cause]) {
    eliminate(p, m.cause); publish();
  }
}

function eliminate(p, cause) {
  p.status = "dead"; p.cause = cause;
  state.log.unshift({ name: p.name, team: p.team, color: p.color, cause, level: state.level + 1, row: p.r });
}
function startLevel(lv) {
  state.level = lv;
  state.seed = Math.floor(Math.random() * 1e9);
  const slot = { 1: 0, 2: 0 };
  for (const p of state.players) {
    const k = slot[p.team]++;
    const out = state.mode === "out" && lv > 0 && p.status === "dead";
    Object.assign(p, { r: 0, c: p.team === 1 ? -1 - k : 1 + k, best: 0, time: null });
    if (!out) { p.status = p.connected ? "alive" : "waiting"; p.cause = null; }
  }
  state.phase = "playing";
  state.startAt = Date.now() + 4000;
  state.endsAt = state.startAt + LEVELS[lv].time * 1000;
  publish();
}
function endLevel() {
  state.players.filter((p) => p.status === "alive").forEach((p) => eliminate(p, "time"));
  for (const p of state.players) { p.points += (p.best || 0) * 10; p.best = 0; }
  for (const t of [1, 2]) state.scores[t] = state.players.filter((p) => p.team === t).reduce((s, p) => s + p.points, 0);
  const nobody = state.mode === "out" && !state.players.some((p) => p.status === "done" || p.status === "waiting");
  state.phase = state.level + 1 >= state.total || nobody ? "final" : "results";
  publish();
}
let lastPos = 0;
function hostTick() {
  const t = Date.now();
  for (const p of state.players) {
    if (p.connected && t - p.lastSeen > 7000) {
      p.connected = false; dirty = true;
      if (p.status === "alive" && state.phase === "playing") { eliminate(p, "left"); publish(); }
    }
  }
  if (state.phase === "lobby" && state.players.some((p) => !p.connected)) {
    state.players = state.players.filter((p) => p.connected); publish();
  }
  if (state.phase === "playing" && t > state.startAt && (t > state.endsAt || !state.players.some((p) => p.status === "alive"))) return endLevel();
  if (dirty && t - lastPos > 90) { dirty = false; lastPos = t; publish(); }
}
$("#ffa").onchange = (e) => { state.ffa = !!e.target.value; publish(); };
$("#main").onclick = () => {
  if (state.phase === "lobby") {
    state.total = +$("#nLevels").value; state.mode = $("#mode").value;
    startLevel(0);
  } else if (state.phase === "playing") { if (confirm("¿Terminar el nivel? Quienes no hayan llegado quedan eliminados.")) endLevel(); }
  else if (state.phase === "results") startLevel(state.level + 1);
  else {
    state.players = state.players.filter((p) => p.connected);
    state.players.forEach((p) => Object.assign(p, { status: "lobby", points: 0, r: 0, c: 0, cause: null }));
    Object.assign(state, { phase: "lobby", level: 0, seed: Math.floor(Math.random() * 1e9), scores: { 1: 0, 2: 0 }, log: [] });
    publish();
  }
};
function kick(pid) {
  send(conns.get(pid), { type: "reject", reason: "El admin te sacó de la sala." });
  const c = conns.get(pid); conns.delete(pid); setTimeout(() => c?.close(), 300);
  state.players = state.players.filter((p) => p.pid !== pid);
  publish();
}

/* ================= UN SOLO JUGADOR (sin conexión) ================= */
let solo = false, pointsBefore = 0;
function playSolo() {
  try { audio ||= new AudioContext(); } catch {}
  solo = true; role = "player"; myPid = "solo"; clockOffset = 0;
  const local = { open: true, send() {} };
  hostConn = { open: true, send: (m) => onHostData(local, m) };
  conns.set(myPid, local);
  state.mode = "revive"; state.total = LEVELS.length;
  state.players = [{ pid: myPid, name: $("#name").value.trim() || "Tú", team: 1, color: 0, status: "lobby", r: 0, c: 0, best: 0, points: 0, connected: true, lastSeen: Date.now() }];
  $("#home").classList.add("hidden"); $("#hud").classList.remove("hidden");
  setInterval(() => { state.players[0].lastSeen = Date.now(); hostTick(); }, 100);
  startLevel(0);
}
$("#next").onclick = () => {
  const p = state.players[0];
  if (p.status !== "done") { p.points = pointsBefore; return startLevel(state.level); }
  const again = state.phase === "final";
  if (again) p.points = 0;
  pointsBefore = p.points;
  startLevel(again ? 0 : state.level + 1);
};
$("#exit").onclick = () => location.reload();
$("#solo").onclick = playSolo;

/* ================= JUGADOR ================= */
let hostConn = null, joinInfo = null, rejected = false;
function join(team) {
  const name = $("#name").value.trim(), code = $("#room").value.trim().toLowerCase();
  if (!name || code.length !== 5) return ($("#err").textContent = "Escribe tu nombre y el código de 5 caracteres.");
  try { audio ||= new AudioContext(); } catch {}
  try { myPid = sessionStorage.getItem("cr-pid"); } catch {}
  myPid ||= Math.random().toString(36).slice(2, 10);
  try { sessionStorage.setItem("cr-pid", myPid); } catch {}
  if (!window.Peer) return ($("#err").textContent = BLOCKED);
  joinInfo = { name, code, team }; rejected = false;
  $("#err").textContent = "Conectando…";
  peer?.destroy();
  peer = new Peer(window.PEER_OPTS);
  peer.on("open", connectHost);
  peer.on("disconnected", () => !peer.destroyed && peer.reconnect());
  peer.on("error", (e) => {
    if (role !== "player") $("#err").textContent = e.type === "peer-unavailable" ? "No existe una sala con ese código." : "Error de conexión (" + e.type + ").";
  });
}
let lastPong = 0, bestRtt = Infinity;
function connectHost() {
  const conn = peer.connect(PREFIX + joinInfo.code, { reliable: true });
  hostConn = conn; lastPong = Date.now(); bestRtt = Infinity;
  conn.on("open", () => { send(conn, { type: "hello", pid: myPid, name: joinInfo.name, team: joinInfo.team }); ping(); });
  conn.on("data", (m) => {
    lastPong = Date.now();
    if (m.type === "welcome") {
      role = "player"; me.synced = false;
      $("#home").classList.add("hidden"); $("#hud").classList.remove("hidden");
    } else if (m.type === "pong") {
      const rtt = Date.now() - m.t;
      if (rtt <= bestRtt + 20) { bestRtt = Math.min(rtt, bestRtt); clockOffset = m.h + rtt / 2 - Date.now(); }
    } else if (m.type === "state") applyState(m.state);
    else if (m.type === "reject") {
      rejected = true; role = null; peer.destroy();
      $("#home").classList.remove("hidden"); $("#hud").classList.add("hidden"); $("#controls").classList.add("hidden"); $("#spec").classList.add("hidden");
      $("#banner").replaceChildren(); $("#err").textContent = m.reason;
    }
  });
}
const ping = () => send(hostConn, { type: "ping", t: Date.now() });
setInterval(() => {
  if (role !== "player" || rejected || solo) return;
  ping();
  if (Date.now() - lastPong > 6000 && peer.open) { hostConn?.close(); connectHost(); }
}, 1500);

/* ================= Movimiento propio ================= */
const me = { queue: [], synced: false, reset() { this.queue.length = 0; this.synced = false; } };
const DELTA = { forward: [1, 0], backward: [-1, 0], left: [0, -1], right: [0, 1] };
function canPlay() {
  return role === "player" && state.phase === "playing" && now() >= state.startAt && myInfo()?.status === "alive" && actors.get(myPid)?.status === "alive";
}
function queueMove(d) { if (canPlay() && me.queue.length < 2) me.queue.push(d); }
function nextMove(a) {
  const d = me.queue.shift();
  if (!d) return;
  const r = a.r + DELTA[d][0], c = a.c + DELTA[d][1];
  a.model.userData.body.rotation.z = { forward: 0, backward: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[d];
  if (r < 0 || c < MIN || c > MAX || rows[r]?.trees?.some((t) => t.c === c)) return;
  moveActor(a, r, c);
  beep(420 + Math.random() * 60, 0.05);
  send(hostConn, { type: "pos", level, r, c });
}
function die(a, cause) {
  a.status = "dead"; a.cause = cause; me.queue.length = 0;
  beep(110, 0.4, "sawtooth", 0.12); navigator.vibrate?.(200);
  send(hostConn, { type: "dead", level, cause });
}
function hitTest(a, t, landed) {
  const row = rows[Math.round(a.y / T)];
  if (!row) return;
  if (row.type === "car" || row.type === "truck") {
    const half = (row.type === "car" ? 30 : 50) + 6;
    if (row.vehicles.some((v) => Math.abs(vehicleX(row, v, t) - a.x) < half)) die(a, row.type);
  } else if (row.type === "train") {
    const s = trainState(row, t);
    if (s.on && Math.abs(s.x - a.x) < TRAIN_LEN / 2) die(a, "train");
  } else if (row.type === "river" && landed && !row.pads.has(a.c)) die(a, "water");
}

addEventListener("keydown", (e) => {
  const d = { ArrowUp: "forward", ArrowDown: "backward", ArrowLeft: "left", ArrowRight: "right", w: "forward", s: "backward", a: "left", d: "right" }[e.key];
  if (d && e.target.tagName !== "INPUT") { e.preventDefault(); if (!e.repeat) queueMove(d); }
});
document.querySelectorAll("#controls button").forEach((b) => b.addEventListener("pointerdown", (e) => { e.preventDefault(); queueMove(b.dataset.d); }));
let touch = null;
$("#stage").addEventListener("pointerdown", (e) => (touch = [e.clientX, e.clientY]));
$("#stage").addEventListener("pointerup", (e) => {
  if (!touch) return;
  const dx = e.clientX - touch[0], dy = e.clientY - touch[1]; touch = null;
  if (Math.abs(dx) < 25 && Math.abs(dy) < 25) queueMove("forward");
  else if (Math.abs(dx) > Math.abs(dy)) queueMove(dx > 0 ? "right" : "left");
  else queueMove(dy > 0 ? "backward" : "forward");
});

/* ================= Interfaz ================= */
let focusPid = null, lastStatus = null;
$("#spec").onclick = () => {
  const alive = state.players.filter((p) => p.status === "alive" && p.pid !== myPid);
  if (alive.length) focusPid = alive[(alive.findIndex((p) => p.pid === focusPid) + 1) % alive.length].pid;
};
function statusText(p) {
  if (!p.connected) return "📡 sin conexión";
  if (p.status === "dead") return "💀 " + CAUSE[p.cause];
  if (p.status === "done") return `🏁 ${p.time.toFixed(1)}s`;
  if (p.status === "alive") return `fila ${p.r}/${LEVELS[state.level].goal}`;
  return p.status === "waiting" ? "entra en el próximo" : "listo";
}
function renderUI() {
  if (role !== "host") return;
  $("#team2").classList.toggle("hidden", !!state.ffa);
  for (const t of state.ffa ? [1] : [1, 2]) {
    const list = state.ffa ? [...state.players].sort((a, b) => b.points - a.points || b.r - a.r) : state.players.filter((p) => p.team === t);
    const alive = list.filter((p) => p.status === "alive" || p.status === "done").length;
    const head = el("h3", { style: `color:${state.ffa ? "#ffd23f" : `var(--t${t})`}` },
      el("span", { textContent: state.ffa ? `CLASIFICACIÓN ${list.length}/${MAX_TEAM * 2}` : `${TEAM[t].name.toUpperCase()} ${list.length}/${MAX_TEAM}` }),
      el("span", { textContent: state.phase === "lobby" ? "" : `${alive} en pie${state.ffa ? "" : ` · ${state.scores[t]} pts`}` }));
    $("#team" + t).replaceChildren(head, ...list.map((p) => {
      const x = el("button", { textContent: "✕", title: "Sacar de la sala" });
      x.onclick = (e) => { e.stopPropagation(); if (confirm(`¿Sacar a ${p.name}?`)) kick(p.pid); };
      const row = el("div", { className: `pl${p.status === "dead" ? " out" : ""}${p.pid === focusPid ? " sel" : ""}` },
        el("span", { className: "nm", textContent: `● ${p.name}`, style: `color:${css(colorOf(p))}` }),
        el("span", { className: "st", textContent: statusText(p) + (state.ffa && state.phase !== "lobby" ? ` · ${p.points} pts` : "") }), x);
      row.onclick = () => { focusPid = focusPid === p.pid ? null : p.pid; renderUI(); };
      return row;
    }));
  }
  if (state.log.length) $("#feed").replaceChildren(...state.log.map((e) =>
    el("div", {}, "💀 ", el("b", { textContent: e.name, style: `color:${css(colorOf(e))}` }), ` ${CAUSE[e.cause]} · nivel ${e.level}, fila ${e.row}`)));
  else $("#feed").textContent = "Nadie todavía";
  $("#lobbyBox").style.display = state.phase === "lobby" ? "flex" : "none";
  const b = $("#main");
  b.disabled = state.phase === "lobby" && !state.players.length;
  b.textContent = { lobby: state.players.length ? "▶ Empezar partida" : "Esperando jugadores…", playing: "Terminar nivel ya", results: `▶ Nivel ${state.level + 2}`, final: "↺ Nueva partida" }[state.phase];
}

let lastBanner = "", lastHud = "", lastBeep = 0;
function renderOverlay() {
  if (!role) return;
  const L = LEVELS[state.level], p = myInfo();
  const count = Math.ceil((state.startAt - now()) / 1000);
  const left = Math.max(0, Math.ceil((state.endsAt - Math.max(now(), state.startAt)) / 1000));
  const winner = state.scores[1] === state.scores[2] ? "¡Empate!" : `¡Gana el equipo ${TEAM[state.scores[1] > state.scores[2] ? 1 : 2].name}!`;
  const score = `Azul ${state.scores[1]} · Naranja ${state.scores[2]}`;
  const ranking = [...state.players].sort((a, b) => b.points - a.points);
  const top = ranking.slice(0, 3).map((q, i) => `${i + 1}. ${q.name}: ${q.points} pts`).join("\n");
  let title = "", sub = "";
  if (state.phase === "lobby" && role === "player") { title = "¡Estás dentro!"; sub = `${state.ffa ? "Modo individual" : `Equipo ${TEAM[p?.team || 1].name}`} · ${state.players.length} en la sala\nEspera a que el admin empiece`; }
  else if (solo && (state.phase === "results" || state.phase === "final")) {
    const won = p?.status === "done";
    title = !won ? "💀 Fin del intento" : state.phase === "final" ? "🏆 ¡Juego completado!" : "🏁 ¡Nivel superado!";
    sub = won ? `Tiempo: ${p.time.toFixed(1)} s\nPuntos: ${p.points}` : `${CAUSE[p.cause]}\nPuntos: ${p.points}`;
  }
  else if (state.ffa && state.phase === "results") { title = `Nivel ${state.level + 1} terminado`; sub = top; }
  else if (state.ffa && state.phase === "final") { title = ranking[0] ? `🏆 ¡Gana ${ranking[0].name}!` : "Fin"; sub = top; }
  else if (state.phase === "results") { title = `Nivel ${state.level + 1} terminado`; sub = `${score}\n${state.players.filter((q) => q.status === "done").map((q) => q.name).join(", ") || "Nadie"} · en la meta`; }
  else if (state.phase === "final") {
    const mvp = [...state.players].sort((a, b) => b.points - a.points)[0];
    title = winner; sub = score + (mvp ? `\n⭐ Mejor jugador: ${mvp.name} (${mvp.points} pts)` : "");
  } else if (state.phase === "playing") {
    if (count > 0) { title = String(Math.min(count, 3)); sub = `Nivel ${state.level + 1}: ${L.name}\nLlega a la fila ${L.goal}`; if (count !== lastBeep && count <= 3) beep(660, 0.15); lastBeep = count; }
    else if (lastBeep) { beep(990, 0.3); lastBeep = 0; }
    else if (role === "player" && p?.status === "dead") { title = "💀 Eliminado"; sub = CAUSE[p.cause]; }
    else if (p?.status === "done") { title = "🏁 ¡Meta!"; sub = solo ? "" : "Espera a los demás"; }
    else if (p?.status === "waiting") { title = "Espectador"; sub = "Entras en el próximo nivel"; }
  }
  const bkey = title + sub;
  if (bkey !== lastBanner) {
    lastBanner = bkey;
    $("#banner").replaceChildren(...(title ? [el("div", { className: "px" }, title, el("small", { textContent: sub }))] : []));
  }
  const chips = state.phase === "lobby" ? [] : [`NIVEL ${state.level + 1}/${state.total} · ${L.name}`,
    state.phase === "playing" ? `⏱ ${left}s` : "",
    p ? `${p.name} · fila ${actors.get(myPid)?.r ?? 0}/${L.goal}` : `Vivos: ${state.players.filter((q) => q.status === "alive").length}`].filter(Boolean);
  const hkey = chips.join("|");
  if (hkey !== lastHud) { lastHud = hkey; $("#hud").replaceChildren(...chips.map((c) => el("div", { className: "chip px", textContent: c }))); }
  if (role === "player") {
    const status = p?.status;
    $("#controls").classList.toggle("hidden", !(state.phase === "playing" && status === "alive"));
    $("#spec").classList.toggle("hidden", solo || !(state.phase === "playing" && status !== "alive"));
    const over = solo && (state.phase === "results" || state.phase === "final");
    $("#soloBar").classList.toggle("hidden", !solo);
    $("#next").classList.toggle("hidden", !over);
    $("#exit").classList.toggle("hidden", !over);
    if (over) $("#next").textContent = status !== "done" ? "↻ Reintentar nivel" : state.phase === "final" ? "↺ Jugar otra vez" : "▶ Siguiente nivel";
    if (status !== lastStatus) { if (status === "done") [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, 0.15), i * 120)); lastStatus = status; focusPid = null; }
  }
}

/* ================= Bucle principal ================= */
const camTarget = new THREE.Vector3(0, 80, 0);
let lastFrame = performance.now();
function cameraGoal() {
  let a = focusPid && actors.get(focusPid);
  const mine = actors.get(myPid);
  if (!a && mine?.status === "alive") a = mine;
  if (!a) {
    const all = [...actors.values()];
    a = all.filter((x) => x.status === "alive").sort((x, y) => y.r - x.r)[0] || mine || all.sort((x, y) => y.r - x.r)[0];
  }
  return a ? [a.x * (role === "host" && !focusPid ? 0 : 1), a.y] : [0, 2 * T];
}
function frame() {
  const t = (now() - state.startAt) / 1000;
  const dt = Math.min(0.1, (performance.now() - lastFrame) / 1000); lastFrame = performance.now();
  const trafficT = state.phase === "lobby" ? now() / 1000 % 3600 : t;
  for (const o of animated) {
    if (o.kind === "vehicle") o.model.position.x = vehicleX(o.row, o.v, trafficT);
    else {
      const s = trainState(o.row, trafficT);
      o.train.visible = s.on; o.train.position.x = s.x;
      o.on.visible = s.warn && Math.floor(trafficT * 6) % 2 === 0; o.off.visible = !o.on.visible;
    }
  }
  for (const [pid, a] of actors) {
    const landed = animateActor(a);
    if (pid === myPid && canPlay()) {
      if (landed) nextMove(a);
      hitTest(a, t, landed && a.x === a.c * T && a.y === a.r * T);
    }
  }
  if (snow) {
    const pos = snow.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { let z = pos.getZ(i) - 45 * dt; if (z < 0) z += 250; pos.setZ(i, z); }
    pos.needsUpdate = true; snow.position.set(camTarget.x, camTarget.y, 0);
  }
  const [gx, gy] = cameraGoal(), k = 1 - Math.pow(0.001, dt);
  camTarget.x += (gx - camTarget.x) * k;
  camTarget.y += (gy + T - camTarget.y) * k;
  camera.position.set(camTarget.x + 300, camTarget.y - 300, 300);
  camera.lookAt(camTarget);
  sun.position.set(camTarget.x - 200, camTarget.y - 150, 400); sun.target.position.copy(camTarget);
  renderOverlay();
  renderer.render(scene, camera);
}

document.querySelectorAll("[data-team]").forEach((b) => (b.onclick = () => join(+b.dataset.team)));
$("#create").onclick = createRoom;
$("#room").value = new URLSearchParams(location.search).get("sala") || "";
buildWorld(0, 12345);
renderer.setAnimationLoop(frame);

