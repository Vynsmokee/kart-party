/*
 * Kart Party — servidor autoritativo.
 * Express sirve el cliente estático + Socket.IO maneja salas y la simulación.
 */
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const shared = require('./public/shared.js');

const { TRACK, DT, K, stepKart, resolveWalls, lapOf, makeSpawn, charName, CHARS, normAngle, SAMP, projectIndex } = shared;

// Radio de colisión de cada kart (hitbox circular en coordenadas de mundo).
// Definido en shared.js para que servidor y cliente usen el mismo valor.
const KART_R = shared.KART_R;
const KART_REST = K.REST; // rebote en choque kart-kart (de shared.js)

// Evita que los karts se atraviesen. En vez de frenar a los dos, hace un empujón:
// solo cuando se están acercando, el que embiste pierde algo de velocidad y al de
// delante lo empuja hacia adelante. Sin sangrado continuo de velocidad.
function resolveKartCollisions(room) {
  const ps = [...room.players.values()].filter((p) => !p.finished);
  const n = ps.length;
  if (n < 2) return;
  const min = KART_R * 2;

  // 1) Respuesta de velocidad por IMPULSO (una sola pasada). Usa la velocidad real
  //    (vx,vy) de cada kart. Al chocar, solo se transfiere la componente a lo largo
  //    de la normal del choque: si embistes a uno por detrás, tú pierdes algo de
  //    velocidad y a él lo empujas hacia adelante — "un empujoncito", justo lo pedido.
  //    Un roce de lado apenas intercambia nada. Masas iguales -> reparto mitad y mitad.
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = ps[i], b = ps[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, ny = dy / d; // normal de a -> b
      if (a.vx === undefined || b.vx === undefined) continue;
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; // <0 si se acercan
      if (rel < 0) {
        const j2 = -(1 + KART_REST) * rel * 0.5; // impulso por kart (masas iguales)
        a.vx -= j2 * nx; a.vy -= j2 * ny;
        b.vx += j2 * nx; b.vy += j2 * ny;
        a.speed = a.vx * Math.cos(a.angle) + a.vy * Math.sin(a.angle);
        b.speed = b.vx * Math.cos(b.angle) + b.vy * Math.sin(b.angle);
      }
    }
  }

  // 2) Separación POSICIONAL por relajación: varias iteraciones. Con un solo pase,
  //    un kart atrapado entre dos (o entre uno y un muro) nunca se destraba porque
  //    las correcciones se pisan unas a otras y vibras en el sitio. Iterando, el
  //    empujón se propaga por toda la fila: el de delante cede, y el montón se abre.
  const ITERS = 6;
  for (let it = 0; it < ITERS; it++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = ps[i], b = ps[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        let d = Math.sqrt(d2), nx, ny;
        if (d > 0.001) { nx = dx / d; ny = dy / d; }
        else { nx = Math.cos(a.angle + 0.1); ny = Math.sin(a.angle + 0.1); d = 0.001; } // justo encima: sepáralos por el morro
        const push = (min - d) / 2 + 0.01; // +épsilon para no quedarse pegado
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        moved = true;
      }
    }
    if (!moved) break;
  }

  // 3) Muros al final (una vez por kart). Hacerlo dentro de cada pareja volvía a
  //    meter karts unos dentro de otros.
  for (let i = 0; i < n; i++) resolveWalls(ps[i]);
}

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const PORT = process.env.PORT || 3000;
const TICK_MS = 1000 / 30;
const COUNTDOWN_MS = 5300; // arranque estilo Mario Kart: parrilla visible + cuenta lenta
const ROCKET_WINDOW_MS = 1600; // ventana para la salida turbo (acelerar justo antes del GO)
const RACE_HARD_LIMIT_MS = 4 * 60 * 1000; // corta la carrera pase lo que pase
const FINISH_GRACE_MS = 45 * 1000; // tras el 1º en meta, el resto tiene este tiempo
const DISCONNECT_GRACE_MS = 30 * 1000; // margen para reconectar sin perder la plaza

// Busca un jugador por su token persistente (para reclamar la plaza al reconectar).
function findByToken(room, token) {
  if (!token) return null;
  for (const p of room.players.values()) if (p.token === token) return p;
  return null;
}

// code -> room
const rooms = new Map();

function roomCode() {
  const alfa = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do {
    c = '';
    for (let i = 0; i < 4; i++) c += alfa[(Math.random() * alfa.length) | 0];
  } while (rooms.has(c));
  return c;
}

function newRoom(code) {
  return {
    code,
    hostId: null,
    state: 'lobby', // lobby | countdown | racing | finished
    players: new Map(), // id -> player
    prizes: ['', '', ''],
    countdownEnd: 0,
    raceStart: 0,
    firstFinishAt: 0,
    placeCounter: 0,
    results: null,
    items: [],
    projectiles: [],
    hazards: [],
    strikes: [],   // ataques satelitales en vuelo (apuntan al 1er lugar)
    fx: [],        // efectos efímeros (explosiones, teletransportes) para el cliente
    projSeq: 0,
    hazSeq: 0,
    strikeSeq: 0,
  };
}

// Cajas de objetos: "puertas" de 5 cajas cruzando la pista en varios puntos del circuito.
const ITEM_BOXES = [];
[0.14, 0.34, 0.56, 0.78].forEach((frac) => {
  const p = SAMP[Math.floor(frac * SAMP.length) % SAMP.length];
  [-120, -60, 0, 60, 120].forEach((off) => {
    ITEM_BOXES.push({ x: p.x + p.nx * off, y: p.y + p.ny * off });
  });
});

function newPlayer(id, charId, isBot = false, token = null) {
  const cid = charId || 'sparquis';
  return {
    id,
    token,
    name: charName(cid),
    charId: cid,
    ready: !!isBot,
    isBot: !!isBot,
    connected: true,
    disconnectAt: 0,
    botSkill: 0.8 + Math.random() * 0.16,
    botLane: (Math.random() * 2 - 1) * 90,
    // estado físico
    x: 0, y: 0, angle: 0, speed: 0,
    progress: 0, prevS: null, finished: false,
    finishTime: 0, place: 0,
    // input
    input: { up: false, down: false, left: false, right: false },
    lastSeq: 0,
    // objetos y efectos
    item: null,
    gunUntil: 0, lastShotAt: 0,
    slowUntil: 0, boostUntil: 0, stunUntil: 0, shieldUntil: 0,
    speedMul: 1, stunned: false,
    useReq: false, botUseAt: 0,
    revStart: 0, // desde cuándo mantiene acelerador en la cuenta atrás (salida turbo)
  };
}

function lobbyView(room) {
  return {
    code: room.code,
    state: room.state,
    hostId: room.hostId,
    prizes: room.prizes,
    totalLaps: TRACK.totalLaps,
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      charId: p.charId,
      ready: p.ready,
      connected: p.connected,
      isBot: p.isBot,
      isHost: p.id === room.hostId,
    })),
  };
}

function emitLobby(room) {
  io.to(room.code).emit('room', lobbyView(room));
}

function resetKart(p, index) {
  const s = makeSpawn(index);
  p.x = s.x;
  p.y = s.y;
  p.angle = s.angle;
  p.speed = 0;
  p.progress = s.progress0 || 0; // empieza algo detrás de la meta
  p.prevS = null;
  p.finished = false;
  p.finishTime = 0;
  p.place = 0;
  p.input = { up: false, down: false, left: false, right: false, drift: false };
  p.item = null;
  p.gunUntil = 0; p.lastShotAt = 0;
  p.slowUntil = 0; p.boostUntil = 0; p.stunUntil = 0; p.shieldUntil = 0;
  p.speedMul = 1; p.stunned = false; p.useReq = false; p.botUseAt = 0;
  p.revStart = 0;
}

function startRace(room) {
  let i = 0;
  for (const p of room.players.values()) resetKart(p, i++);
  room.items = ITEM_BOXES.map((b, idx) => ({ id: 'box' + idx, x: b.x, y: b.y, active: true, respawnAt: 0 }));
  room.projectiles = [];
  room.hazards = [];
  room.strikes = [];
  room.fx = [];
  room.state = 'countdown';
  room.countdownEnd = Date.now() + COUNTDOWN_MS;
  room.raceStart = 0;
  room.firstFinishAt = 0;
  room.placeCounter = 0;
  room.results = null;
  io.to(room.code).emit('raceStarting', { duration: COUNTDOWN_MS });
  emitLobby(room);
}

function finishRace(room) {
  room.state = 'finished';
  const arr = [...room.players.values()];
  // Primero los que terminaron (por tiempo), luego por progreso (DNF)
  arr.sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  arr.forEach((p, idx) => {
    p.place = idx + 1;
  });
  room.results = {
    prizes: room.prizes,
    totalLaps: TRACK.totalLaps,
    standings: arr.map((p) => ({
      id: p.id,
      name: p.name,
      charId: p.charId,
      place: p.place,
      finished: p.finished,
      timeMs: p.finished ? p.finishTime : null,
      laps: lapOf(p),
    })),
  };
  io.to(room.code).emit('finished', room.results);
  emitLobby(room);
}

// ---------- Objetos / combate ----------
function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

function randomItem() {
  const bag = [
    'gun', 'gun', 'missile', 'missile', 'oil', 'oil', 'shield', 'shield', 'nitro', 'nitro',
    'satellite', 'teleport', // más raros: una entrada cada uno
  ];
  return bag[(Math.random() * bag.length) | 0];
}

// Orden de carrera en vivo: terminados primero (por puesto), resto por progreso.
function raceOrder(room) {
  const ps = [...room.players.values()];
  ps.sort((a, b) => {
    if (a.finished && b.finished) return a.place - b.place;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  return ps;
}

// Efecto efímero (explosión / teletransporte) que el cliente dibuja y se autodestruye.
function pushFx(room, type, x, y) {
  const dur = type === 'boom' ? 750 : 600;
  room.fx.push({ type, x, y, dur, until: Date.now() + dur });
}

// Satélite: marca al líder actual; impacta tras un aviso y le hace un trompo brutal.
function launchSatellite(room, p) {
  const leader = raceOrder(room).find((q) => !q.finished);
  if (!leader) return;
  room.strikeSeq += 1;
  room.strikes.push({ id: 'st' + room.strikeSeq, targetId: leader.id, owner: p.id, impactAt: Date.now() + 2600 });
}

// Teletransportador: intercambia el estado de carrera con uno de los 3 primeros.
function doTeleport(room, p) {
  const top3 = raceOrder(room).filter((q) => !q.finished).slice(0, 3);
  const cands = top3.filter((q) => q.id !== p.id);
  if (!cands.length) return;
  const target = cands[(Math.random() * cands.length) | 0];
  for (const f of ['x', 'y', 'angle', 'speed', 'progress', 'prevS']) {
    const t = p[f]; p[f] = target[f]; target[f] = t;
  }
  pushFx(room, 'tp', p.x, p.y);
  pushFx(room, 'tp', target.x, target.y);
}

function spawnProjectile(room, p, type) {
  room.projSeq += 1;
  const spd = type === 'missile' ? 560 : 680;
  const life = type === 'missile' ? 2.6 : 0.62;
  const nx = p.x + Math.cos(p.angle) * 42;
  const ny = p.y + Math.sin(p.angle) * 42;
  room.projectiles.push({ id: 'pr' + room.projSeq, type, owner: p.id, x: nx, y: ny, angle: p.angle, speed: spd, life });
}

function fireGuns(room, p, now) {
  if (now - p.lastShotAt < 110) return;
  p.lastShotAt = now;
  room.projSeq += 1;
  const sideA = p.angle + Math.PI / 2;
  for (const s of [-1, 1]) {
    room.projSeq += 1;
    const ox = Math.cos(sideA) * 16 * s, oy = Math.sin(sideA) * 16 * s;
    room.projectiles.push({
      id: 'pr' + room.projSeq, type: 'bullet', owner: p.id,
      x: p.x + Math.cos(p.angle) * 30 + ox, y: p.y + Math.sin(p.angle) * 30 + oy,
      angle: p.angle, speed: 680, life: 0.6,
    });
  }
}

function dropOil(room, p) {
  room.hazSeq += 1;
  room.hazards.push({
    id: 'hz' + room.hazSeq, owner: p.id, born: Date.now(), until: Date.now() + 9000,
    x: p.x - Math.cos(p.angle) * 36, y: p.y - Math.sin(p.angle) * 36,
  });
}

function applyHit(q, type, now) {
  if (q.shieldUntil > now) return false;
  if (type === 'missile') q.stunUntil = now + 1300;
  else q.slowUntil = Math.max(q.slowUntil, now + 1300);
  return true;
}

function useItem(room, p) {
  if (!p.item || p.finished) return;
  const now = Date.now();
  const it = p.item;
  if (it === 'gun') { p.gunUntil = now + 3200; p.lastShotAt = 0; }
  else if (it === 'missile') spawnProjectile(room, p, 'missile');
  else if (it === 'shield') p.shieldUntil = now + 4500;
  else if (it === 'nitro') { p.boostUntil = now + 2200; p.speed = Math.max(p.speed, K.MAX_SPEED * 1.5); }
  else if (it === 'oil') dropOil(room, p);
  else if (it === 'satellite') launchSatellite(room, p);
  else if (it === 'teleport') doTeleport(room, p);
  p.item = null;
}

function updateCombat(room, now) {
  // Efectos activos por jugador
  for (const p of room.players.values()) {
    p.speedMul = 1;
    p.boosting = p.boostUntil > now; // nitro/salida turbo: ignora la grama (champiñón)
    if (p.boosting) p.speedMul *= 1.6;
    if (p.slowUntil > now) p.speedMul *= 0.45;
    p.stunned = p.stunUntil > now;
  }
  // Recoger cajas
  for (const box of room.items) {
    if (box.active) {
      for (const p of room.players.values()) {
        if (!p.finished && !p.item && p.gunUntil < now && dist2(p.x, p.y, box.x, box.y) < 42 * 42) {
          p.item = randomItem();
          box.active = false; box.respawnAt = now + 5000;
          break;
        }
      }
    } else if (now >= box.respawnAt) box.active = true;
  }
  // Uso de objeto (jugadores y bots)
  for (const p of room.players.values()) {
    if (p.finished) continue;
    if (p.isBot) {
      if (p.item && now > p.botUseAt) { useItem(room, p); }
      else if (p.item && p.botUseAt === 0) p.botUseAt = now + 500 + Math.random() * 1500;
    } else if (p.useReq) { useItem(room, p); }
    p.useReq = false;
    // Metralletas activas: disparo automático
    if (p.gunUntil > now) fireGuns(room, p, now);
  }
  // Proyectiles
  const alive = [];
  for (const pr of room.projectiles) {
    pr.life -= DT;
    if (pr.type === 'missile') {
      // leve autoguiado hacia el rival más cercano adelante
      let best = null, bestD = 420 * 420;
      for (const q of room.players.values()) {
        if (q.id === pr.owner || q.finished) continue;
        const d = dist2(pr.x, pr.y, q.x, q.y);
        const ahead = Math.cos(pr.angle) * (q.x - pr.x) + Math.sin(pr.angle) * (q.y - pr.y);
        if (ahead > 0 && d < bestD) { bestD = d; best = q; }
      }
      if (best) {
        const want = Math.atan2(best.y - pr.y, best.x - pr.x);
        let diff = normAngle(want - pr.angle);
        pr.angle += Math.max(-0.08, Math.min(0.08, diff));
      }
    }
    pr.x += Math.cos(pr.angle) * pr.speed * DT;
    pr.y += Math.sin(pr.angle) * pr.speed * DT;
    let hit = false;
    const hitR = pr.type === 'missile' ? 30 : 24;
    for (const q of room.players.values()) {
      if (q.id === pr.owner || q.finished) continue;
      if (dist2(pr.x, pr.y, q.x, q.y) < hitR * hitR) { applyHit(q, pr.type, now); hit = true; break; }
    }
    const inWorld = pr.x > -50 && pr.x < TRACK.W + 50 && pr.y > -50 && pr.y < TRACK.H + 50;
    if (!hit && pr.life > 0 && inWorld) alive.push(pr);
  }
  room.projectiles = alive;
  // Manchas de aceite
  const haz = [];
  for (const hz of room.hazards) {
    if (now > hz.until) continue;
    for (const q of room.players.values()) {
      if (q.finished || q.shieldUntil > now) continue;
      if (q.id === hz.owner && now - hz.born < 1200) continue;
      if (dist2(q.x, q.y, hz.x, hz.y) < 30 * 30) q.stunUntil = now + 1100;
    }
    haz.push(hz);
  }
  room.hazards = haz;

  // Ataque satelital: cuando llega la hora, cae sobre el líder (ignora escudo).
  const strikesAlive = [];
  for (const st of room.strikes) {
    const target = room.players.get(st.targetId);
    if (!target || target.finished) continue; // el objetivo se fue o ya terminó
    if (now >= st.impactAt) {
      target.stunUntil = now + 1900;
      target.speed *= 0.2;
      pushFx(room, 'boom', target.x, target.y);
    } else {
      strikesAlive.push(st);
    }
  }
  room.strikes = strikesAlive;
  room.fx = room.fx.filter((f) => f.until > now);
}

// IA de bot: sigue la línea central del circuito mirando un poco adelante.
function botThink(p) {
  const i = projectIndex(p.x, p.y);
  const ahead = SAMP[(i + 14) % SAMP.length]; // ~mira adelante en el camino
  const lane = (p.botLane || 0) * 0.6;         // carril propio (dentro del ancho)
  const tx = ahead.x + ahead.nx * lane;
  const ty = ahead.y + ahead.ny * lane;
  const diff = normAngle(Math.atan2(ty - p.y, tx - p.x) - p.angle);
  const input = { up: true, down: false, left: diff < -0.05, right: diff > 0.05 };
  // En curvas cerradas, levanta un poco el pie para no estrellarse.
  const cap = p.botSkill * K.MAX_SPEED * (Math.abs(diff) > 0.7 ? 0.6 : 1);
  if (p.speed > cap) input.up = false;
  return input;
}

// Construye el snapshot autoritativo. phase: 'countdown' | 'racing'.
// En la cuenta atrás los karts van en la parrilla (quietos) pero YA se envían,
// para que todos se vean en la línea de salida antes de arrancar.
function buildSnapshot(room, now, phase, cdMs) {
  const players = [...room.players.values()];
  const snap = {
    t: now,
    phase,
    raceStart: room.raceStart,
    players: players.map((p) => ({
      id: p.id,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      angle: Math.round(p.angle * 1000) / 1000,
      speed: Math.round(p.speed),
      progress: Math.round(p.progress * 1000) / 1000,
      lap: lapOf(p),
      place: p.place,
      finished: p.finished,
      lastSeq: p.lastSeq,
      item: p.item,
      gun: p.gunUntil > now,
      shield: p.shieldUntil > now,
      boost: p.boostUntil > now,
      stun: p.stunUntil > now,
      smul: Math.round(p.speedMul * 100) / 100,
    })),
    items: room.items.filter((b) => b.active).map((b) => ({ x: b.x, y: b.y })),
    proj: room.projectiles.map((pr) => ({ x: Math.round(pr.x), y: Math.round(pr.y), angle: Math.round(pr.angle * 100) / 100, type: pr.type })),
    hz: room.hazards.map((h) => ({ x: Math.round(h.x), y: Math.round(h.y) })),
    sat: room.strikes.map((st) => {
      const t = room.players.get(st.targetId);
      return t ? { x: Math.round(t.x), y: Math.round(t.y), ms: st.impactAt - now } : null;
    }).filter(Boolean),
    fx: room.fx.map((f) => ({ type: f.type, x: f.x, y: f.y, a: Math.max(0, (f.until - now) / f.dur) })),
  };
  if (cdMs != null) snap.cd = cdMs; // ms que faltan para el GO
  return snap;
}

// Bucle global de simulación
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.state === 'countdown') {
      // Registra quién mantiene el acelerador (para la salida turbo tipo Mario Kart).
      for (const p of room.players.values()) {
        if (p.input && p.input.up) { if (!p.revStart) p.revStart = now; }
        else p.revStart = 0;
      }
      if (now >= room.countdownEnd) {
        room.state = 'racing';
        room.raceStart = now;
        // Salida turbo: impulso si aceleras justo antes del GO (no demasiado pronto).
        for (const p of room.players.values()) {
          let rocket;
          if (p.isBot) rocket = Math.random() < 0.6;
          else rocket = !!(p.input && p.input.up) && p.revStart > 0 && (now - p.revStart) <= ROCKET_WINDOW_MS;
          // Empujón más suave al salir (antes 0.9*max embestía al de delante):
          // el impulso real lo da boostUntil (x1.6 de aceleración) durante 1.4s.
          if (rocket) { p.boostUntil = now + 1400; p.speed = Math.max(p.speed, K.MAX_SPEED * 0.5); }
        }
      } else {
        // Sigue en cuenta atrás: envía la parrilla para que todos se vean en la meta.
        io.to(room.code).emit('snapshot', buildSnapshot(room, now, 'countdown', room.countdownEnd - now));
        continue;
      }
    }
    if (room.state !== 'racing') continue;

    // Objetos, efectos, proyectiles
    updateCombat(room, now);

    // Paso físico autoritativo
    for (const p of room.players.values()) {
      const wasFinished = p.finished;
      if (p.isBot && !p.finished) p.input = botThink(p);
      stepKart(p, p.input, DT);
      if (p.finished && !wasFinished) {
        p.finishTime = now - room.raceStart;
        room.placeCounter += 1;
        p.place = room.placeCounter;
        if (!room.firstFinishAt) room.firstFinishAt = now;
      }
    }

    // Colisión entre karts (no se atraviesan)
    resolveKartCollisions(room);

    // ¿Terminó la carrera?
    const players = [...room.players.values()];
    const allDone = players.length > 0 && players.every((p) => p.finished);
    const graceOver = room.firstFinishAt && now - room.firstFinishAt > FINISH_GRACE_MS;
    const hardOver = now - room.raceStart > RACE_HARD_LIMIT_MS;
    if (allDone || graceOver || hardOver) {
      finishRace(room);
      continue;
    }

    // Snapshot autoritativo
    io.to(room.code).emit('snapshot', buildSnapshot(room, now, 'racing'));
  }
}, TICK_MS);

io.on('connection', (socket) => {
  let joinedCode = null;

  function currentRoom() {
    return joinedCode ? rooms.get(joinedCode) : null;
  }

  socket.on('createRoom', (data, cb) => {
    const code = roomCode();
    const room = newRoom(code);
    rooms.set(code, room);
    const p = newPlayer(socket.id, data && data.charId, false, data && data.token);
    room.players.set(socket.id, p);
    room.hostId = socket.id;
    joinedCode = code;
    socket.join(code);
    if (cb) cb({ ok: true, code, youId: socket.id, room: lobbyView(room) });
    emitLobby(room);
  });

  socket.on('joinRoom', (data, cb) => {
    const code = (data && data.code ? String(data.code) : '').toUpperCase().trim();
    const token = data && data.token;
    const room = rooms.get(code);
    if (!room) return cb && cb({ ok: false, error: 'La sala no existe' });

    // Reconexión: si ya hay un jugador con este token, reclama su plaza con el id nuevo.
    const existing = findByToken(room, token);
    if (existing) {
      const oldId = existing.id;
      if (oldId !== socket.id) {
        room.players.delete(oldId);
        existing.id = socket.id;
        room.players.set(socket.id, existing);
        if (room.hostId === oldId) room.hostId = socket.id;
      }
      existing.connected = true;
      existing.disconnectAt = 0;
      if (data && data.charId && room.state === 'lobby') {
        existing.charId = data.charId;
        existing.name = charName(data.charId);
      }
      joinedCode = code;
      socket.join(code);
      if (cb) cb({ ok: true, code, youId: socket.id, room: lobbyView(room) });
      emitLobby(room);
      return;
    }

    // Jugador nuevo: solo en lobby y con hueco.
    if (room.state !== 'lobby') return cb && cb({ ok: false, error: 'La carrera ya empezó' });
    if (room.players.size >= 10) return cb && cb({ ok: false, error: 'Sala llena (máx. 10)' });
    const p = newPlayer(socket.id, data && data.charId, false, token);
    room.players.set(socket.id, p);
    if (!room.hostId) room.hostId = socket.id;
    joinedCode = code;
    socket.join(code);
    if (cb) cb({ ok: true, code, youId: socket.id, room: lobbyView(room) });
    emitLobby(room);
  });

  socket.on('setChar', (charId) => {
    const room = currentRoom();
    if (!room || room.state !== 'lobby') return;
    const p = room.players.get(socket.id);
    if (p) {
      p.charId = charId;
      p.name = charName(charId);
      emitLobby(room);
    }
  });

  socket.on('toggleReady', () => {
    const room = currentRoom();
    if (!room || room.state !== 'lobby') return;
    const p = room.players.get(socket.id);
    if (p) {
      p.ready = !p.ready;
      emitLobby(room);
    }
  });

  socket.on('setPrizes', (prizes) => {
    const room = currentRoom();
    if (!room || socket.id !== room.hostId) return;
    if (Array.isArray(prizes)) {
      room.prizes = [0, 1, 2].map((i) => String(prizes[i] || '').slice(0, 40));
      emitLobby(room);
    }
  });

  socket.on('addBot', () => {
    const room = currentRoom();
    if (!room || socket.id !== room.hostId || room.state !== 'lobby') return;
    if (room.players.size >= 10) return;
    room.botSeq = (room.botSeq || 0) + 1;
    const used = new Set([...room.players.values()].map((p) => p.charId));
    const free = CHARS.filter((c) => !used.has(c.id));
    const pick = (free.length ? free : CHARS)[(Math.random() * (free.length || CHARS.length)) | 0];
    const bot = newPlayer('bot_' + room.botSeq, pick.id, true);
    bot.name = pick.name + ' 🤖';
    room.players.set(bot.id, bot);
    emitLobby(room);
  });

  socket.on('removeBot', () => {
    const room = currentRoom();
    if (!room || socket.id !== room.hostId || room.state !== 'lobby') return;
    const bots = [...room.players.values()].filter((p) => p.isBot);
    if (bots.length) {
      room.players.delete(bots[bots.length - 1].id);
      emitLobby(room);
    }
  });

  socket.on('startRace', () => {
    const room = currentRoom();
    if (!room || socket.id !== room.hostId || room.state !== 'lobby') return;
    if (room.players.size < 1) return;
    startRace(room);
  });

  socket.on('returnToLobby', () => {
    const room = currentRoom();
    if (!room || socket.id !== room.hostId) return;
    room.state = 'lobby';
    room.results = null;
    for (const p of room.players.values()) p.ready = false;
    emitLobby(room);
  });

  socket.on('input', (data) => {
    const room = currentRoom();
    if (!room || (room.state !== 'racing' && room.state !== 'countdown')) return;
    const p = room.players.get(socket.id);
    if (!p || !data) return;
    if (typeof data.seq === 'number' && data.seq > p.lastSeq) {
      p.input = {
        up: !!data.up,
        down: !!data.down,
        left: !!data.left,
        right: !!data.right,
        drift: !!data.drift,
      };
      p.lastSeq = data.seq;
    }
  });

  socket.on('useItem', () => {
    const room = currentRoom();
    if (!room || room.state !== 'racing') return;
    const p = room.players.get(socket.id);
    if (p) p.useReq = true;
  });

  function removePlayer(room, id) {
    room.players.delete(id);
    if (room.players.size === 0) { rooms.delete(room.code); return; }
    if (room.hostId === id) room.hostId = room.players.keys().next().value;
    if (room.state === 'racing') {
      const players = [...room.players.values()];
      if (players.length > 0 && players.every((p) => p.finished)) { finishRace(room); return; }
    }
    emitLobby(room);
  }

  socket.on('disconnect', () => {
    const room = currentRoom();
    if (!room) return;
    const p = room.players.get(socket.id);
    if (!p) return;
    // En carrera/cuenta atrás: deja un margen para reconectar antes de sacarlo.
    if (room.state === 'countdown' || room.state === 'racing') {
      p.connected = false;
      p.disconnectAt = Date.now();
      emitLobby(room);
      const deadId = socket.id, tok = p.token;
      setTimeout(() => {
        const r = rooms.get(room.code);
        if (!r) return;
        const cur = r.players.get(deadId);
        if (!cur || cur.connected || (tok && cur.token !== tok)) return; // reconectó: no borrar
        removePlayer(r, deadId);
      }, DISCONNECT_GRACE_MS);
      return;
    }
    removePlayer(room, socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`Kart Party en http://localhost:${PORT}`);
});
