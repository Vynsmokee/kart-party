/* Kart Party — cliente: red, predicción, interpolación y render Modo-7 (estilo MK64). */
(() => {
  const S = window.KartShared;
  const { TRACK, DT, stepKart, lapOf } = S;
  const socket = io();

  // ---------- Estado ----------
  // Token persistente: identifica al jugador aunque el socket se reconecte con otro id.
  let token = localStorage.getItem('kp_token');
  if (!token) { token = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('kp_token', token); }
  const me = { id: null, name: '', charId: 'sparquis' };
  let room = null;
  let myRoomCode = null;
  let isHost = false;

  const INTERP_MS = 100;
  let racing = false;
  let myKart = null;
  let myKartPrev = null;
  let pending = [];
  let seq = 0;
  const input = { up: false, down: false, left: false, right: false };
  let snapshots = [];
  let lastSnap = null;
  let raceTimeBase = 0;
  let raceTimeAt = 0;

  // ---------- Utilidades DOM ----------
  const $ = (id) => document.getElementById(id);
  function show(screenId) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    $(screenId).classList.add('active');
  }
  function charColor(id) { return window.SpriteBank.get(id).color; }
  function spriteCanvas(id, w, h) {
    const img = window.SpriteBank.get(id).frames[0];
    const cc = document.createElement('canvas');
    cc.width = w; cc.height = h;
    const ctx = cc.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, w, h);
    return cc;
  }

  // ---------- Selector de personajes ----------
  function buildPicker(container, onPick) {
    container.innerHTML = '';
    window.SpriteBank.CHARACTERS.forEach((ch) => {
      const cell = document.createElement('div');
      cell.className = 'char-cell';
      cell.dataset.id = ch.id;
      cell.appendChild(spriteCanvas(ch.id, 48, 56));
      const label = document.createElement('small');
      label.textContent = ch.name;
      cell.appendChild(label);
      cell.addEventListener('click', () => onPick(ch.id));
      container.appendChild(cell);
    });
  }
  function markPicker(container, id) {
    container.querySelectorAll('.char-cell').forEach((c) => {
      c.classList.toggle('selected', c.dataset.id === id);
    });
  }

  // ---------- Pantalla de entrada ----------
  const codeInput = $('inp-code');
  me.charId = localStorage.getItem('kp_char') || 'sparquis';
  function syncMyName() { me.name = window.SpriteBank.get(me.charId).name; }
  syncMyName();

  buildPicker($('char-picker'), (id) => {
    me.charId = id;
    syncMyName();
    markPicker($('char-picker'), id);
  });
  markPicker($('char-picker'), me.charId);

  const urlRoom = new URLSearchParams(location.search).get('room');
  if (urlRoom) codeInput.value = urlRoom.toUpperCase();

  function readEntry() {
    syncMyName();
    localStorage.setItem('kp_char', me.charId);
  }

  $('btn-create').addEventListener('click', () => {
    readEntry();
    socket.emit('createRoom', { charId: me.charId, token }, (res) => {
      if (res && res.ok) enterRoom(res);
    });
  });
  $('btn-join').addEventListener('click', doJoin);
  codeInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doJoin(); });
  function doJoin() {
    readEntry();
    const code = (codeInput.value || '').trim().toUpperCase();
    if (code.length < 4) { $('join-error').textContent = 'Escribe un código de 4 letras'; return; }
    socket.emit('joinRoom', { code, charId: me.charId, token }, (res) => {
      if (res && res.ok) enterRoom(res);
      else $('join-error').textContent = (res && res.error) || 'No se pudo unir';
    });
  }

  function enterRoom(res) {
    me.id = res.youId;
    room = res.room;
    myRoomCode = res.code;
    history.replaceState(null, '', '?room=' + res.code);
    renderLobby();
    show('screen-lobby');
  }

  // ---------- Lobby ----------
  buildPicker($('lobby-char-picker'), (id) => {
    me.charId = id;
    syncMyName();
    localStorage.setItem('kp_char', id);
    markPicker($('lobby-char-picker'), id);
    socket.emit('setChar', id);
  });

  $('bot-plus').addEventListener('click', () => socket.emit('addBot'));
  $('bot-minus').addEventListener('click', () => socket.emit('removeBot'));

  $('btn-copy').addEventListener('click', () => {
    const url = location.origin + '/?room=' + room.code;
    navigator.clipboard?.writeText(url);
    $('btn-copy').textContent = '¡Copiado!';
    setTimeout(() => ($('btn-copy').textContent = 'Copiar enlace'), 1500);
  });
  $('btn-ready').addEventListener('click', () => socket.emit('toggleReady'));
  $('btn-start').addEventListener('click', () => socket.emit('startRace'));
  ['prize-1', 'prize-2', 'prize-3'].forEach((pid) => {
    $(pid).addEventListener('input', () => {
      socket.emit('setPrizes', [$('prize-1').value, $('prize-2').value, $('prize-3').value]);
    });
  });

  function renderLobby() {
    if (!room) return;
    $('lobby-code').textContent = room.code;
    $('hud-total').textContent = room.totalLaps;
    markPicker($('lobby-char-picker'), me.charId);
    isHost = room.hostId === me.id;

    const list = $('player-list');
    list.innerHTML = '';
    let allReady = true;
    let botCount = 0;
    room.players.forEach((p) => {
      if (p.isBot) botCount += 1;
      else if (!p.ready) allReady = false;
      const row = document.createElement('div');
      row.className = 'player-row';
      row.appendChild(spriteCanvas(p.charId, 34, 40));
      const nm = document.createElement('div');
      nm.className = 'pname';
      nm.textContent = p.name + (p.id === me.id ? ' (tú)' : '');
      row.appendChild(nm);
      if (p.isHost) {
        const h = document.createElement('span');
        h.className = 'tag host'; h.textContent = 'Anfitrión';
        row.appendChild(h);
      }
      const t = document.createElement('span');
      if (p.isBot) { t.className = 'tag bot'; t.textContent = 'Bot'; }
      else { t.className = 'tag ' + (p.ready ? 'ready' : 'wait'); t.textContent = p.ready ? 'Listo' : 'Esperando'; }
      row.appendChild(t);
      list.appendChild(row);
    });
    const bc = $('bot-count');
    if (bc) bc.textContent = botCount;

    const meP = room.players.find((p) => p.id === me.id);
    $('btn-ready').textContent = meP && meP.ready ? 'Cancelar' : 'Estoy listo';
    $('btn-ready').classList.toggle('primary', !(meP && meP.ready));

    $('host-panel').hidden = !isHost;
    $('btn-start').hidden = !isHost;
    if (isHost) {
      if (!(document.activeElement && document.activeElement.id && document.activeElement.id.startsWith('prize'))) {
        $('prize-1').value = room.prizes[0] || '';
        $('prize-2').value = room.prizes[1] || '';
        $('prize-3').value = room.prizes[2] || '';
      }
      $('btn-start').disabled = !allReady || room.players.length < 1;
      $('lobby-hint').textContent = allReady ? 'Todos listos. ¡A correr!' : 'Esperando a que todos marquen "Listo".';
    } else {
      $('lobby-hint').textContent = 'El anfitrión inicia la carrera.';
    }
  }

  // ---------- Red ----------
  socket.on('room', (data) => {
    room = data;
    if (data.state === 'lobby') {
      racing = false;
      renderLobby();
      if (!$('screen-lobby').classList.contains('active') &&
          !$('screen-join').classList.contains('active')) {
        show('screen-lobby');
      } else if ($('screen-podium').classList.contains('active')) {
        show('screen-lobby');
      }
    }
  });

  socket.on('raceStarting', (data) => startCountdown(data.duration || 3500));

  socket.on('snapshot', (snap) => {
    lastSnap = snap;
    snapshots.push({ ct: performance.now(), players: indexById(snap.players) });
    if (snapshots.length > 24) snapshots.shift();
    raceTimeBase = snap.t - snap.raceStart;
    raceTimeAt = performance.now();
    const self = snap.players.find((p) => p.id === me.id);
    if (self) reconcile(self);
    if (!racing) { racing = true; $('countdown').hidden = true; }
  });

  socket.on('finished', (results) => {
    racing = false;
    renderPodium(results);
    show('screen-podium');
  });

  function indexById(arr) {
    const m = {};
    arr.forEach((p) => (m[p.id] = p));
    return m;
  }

  // ---------- Predicción / reconciliación ----------
  function reconcile(self) {
    if (!myKart) myKart = {};
    myKart.x = self.x; myKart.y = self.y;
    myKart.angle = self.angle; myKart.speed = self.speed;
    myKart.progress = self.progress; myKart.finished = self.finished;
    myKart.speedMul = self.smul || 1; myKart.stunned = !!self.stun;
    myKart.prevAng = Math.atan2(self.y - TRACK.cy, self.x - TRACK.cx);
    pending = pending.filter((p) => p.seq > self.lastSeq);
    for (const p of pending) stepKart(myKart, p.input, DT);
    myKartPrev = { x: myKart.x, y: myKart.y, angle: myKart.angle };
  }

  // ---------- Input ----------
  const keyMap = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  };
  let useHeld = false;
  window.addEventListener('keydown', (e) => {
    const k = keyMap[e.code];
    if (k) { input[k] = true; e.preventDefault(); return; }
    if (e.code === 'Space') { e.preventDefault(); if (!useHeld) { useHeld = true; if (racing) socket.emit('useItem'); } }
  });
  window.addEventListener('keyup', (e) => {
    const k = keyMap[e.code];
    if (k) { input[k] = false; e.preventDefault(); return; }
    if (e.code === 'Space') useHeld = false;
  });

  const mcUse = $('mc-use');
  if (mcUse) {
    const useFire = (e) => { e.preventDefault(); if (racing) socket.emit('useItem'); };
    mcUse.addEventListener('touchstart', useFire, { passive: false });
    mcUse.addEventListener('mousedown', useFire);
  }

  const isTouch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (isTouch) {
    $('mobile-controls').hidden = false;
    document.querySelectorAll('.mc-btn').forEach((b) => {
      const key = b.dataset.key;
      const on = (e) => { e.preventDefault(); input[key] = true; };
      const off = (e) => { e.preventDefault(); input[key] = false; };
      b.addEventListener('touchstart', on, { passive: false });
      b.addEventListener('touchend', off, { passive: false });
      b.addEventListener('touchcancel', off, { passive: false });
      b.addEventListener('mousedown', on);
      b.addEventListener('mouseup', off);
      b.addEventListener('mouseleave', off);
    });
  }

  // ---------- Cuenta atrás ----------
  function startCountdown(duration) {
    myKart = null; myKartPrev = null; pending = []; seq = 0; snapshots = []; lastSnap = null; racing = false;
    show('screen-race');
    resizeCanvas();
    const el = $('countdown');
    el.hidden = false;
    const end = performance.now() + duration;
    function tick() {
      const left = end - performance.now();
      if (left <= 0) { el.textContent = '¡YA!'; el.classList.add('go'); setTimeout(() => (el.hidden = true), 500); return; }
      const n = Math.ceil(left / 1000) - 1;
      el.textContent = n <= 0 ? '¡YA!' : String(n);
      el.classList.toggle('go', n <= 0);
      requestAnimationFrame(tick);
    }
    tick();
  }

  // ---------- Render Modo-7 ----------
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, dpr = 1;
  const ground = document.createElement('canvas');
  const gctx = ground.getContext('2d');

  // Mapa top-down pre-renderizado (se muestrea en perspectiva)
  const MAP = document.createElement('canvas');
  MAP.width = TRACK.W >> 1; MAP.height = TRACK.H >> 1; // mitad de resolución (se muestrea escalado)
  function mapEllipse(m, cx, cy, rx, ry, fill) { m.beginPath(); m.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); m.fillStyle = fill; m.fill(); }
  function mapStroke(m, cx, cy, rx, ry, color, wd) { m.beginPath(); m.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); m.strokeStyle = color; m.lineWidth = wd; m.stroke(); }
  (function buildMap() {
    const m = MAP.getContext('2d');
    m.scale(0.5, 0.5); // dibuja en coordenadas de mundo a media resolución
    m.fillStyle = '#3f8140'; m.fillRect(0, 0, TRACK.W, TRACK.H);
    m.fillStyle = 'rgba(255,255,255,0.045)';
    for (let gx = 0; gx < TRACK.W; gx += 90) for (let gy = 0; gy < TRACK.H; gy += 90) m.fillRect(gx, gy, 45, 45);
    mapEllipse(m, TRACK.cx, TRACK.cy, TRACK.rxOut, TRACK.ryOut, '#4a4458');
    mapStroke(m, TRACK.cx, TRACK.cy, TRACK.rxOut, TRACK.ryOut, '#d94f6a', 12);
    mapStroke(m, TRACK.cx, TRACK.cy, TRACK.rxOut, TRACK.ryOut, '#f3f0f7', 3);
    mapEllipse(m, TRACK.cx, TRACK.cy, TRACK.rxIn, TRACK.ryIn, '#3f8140');
    mapStroke(m, TRACK.cx, TRACK.cy, TRACK.rxIn, TRACK.ryIn, '#d94f6a', 12);
    mapStroke(m, TRACK.cx, TRACK.cy, TRACK.rxIn, TRACK.ryIn, '#f3f0f7', 3);
    const topOut = TRACK.cy - TRACK.ryOut, topIn = TRACK.cy - TRACK.ryIn, x = TRACK.finishX;
    const bandW = 30, rows = 12, dh = (topIn - topOut) / rows;
    for (let i = 0; i < rows; i++) for (let j = 0; j < 2; j++) {
      m.fillStyle = (i + j) % 2 ? '#15121c' : '#f3f0f7';
      m.fillRect(x - bandW / 2 + j * (bandW / 2), topOut + i * dh, bandW / 2 + 1, dh + 1);
    }
  })();

  function resizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = window.innerWidth; ch = window.innerHeight;
    canvas.width = cw * dpr; canvas.height = ch * dpr;
    canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
    ground.width = cw; ground.height = ch;
  }
  window.addEventListener('resize', resizeCanvas);

  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpAngle(a, b, t) { return a + S.normAngle(b - a) * t; }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  // Parámetros de cámara (ajustables)
  const CAM = { HORIZON: 0.44, HEIGHT: 82, BACK: 185, FOCAL: 0.95, ROW: 3 };
  let acc = 0, lastT = performance.now();
  let camX = TRACK.cx, camY = TRACK.cy, ef = { x: 1, y: 0 }, es = { x: 0, y: 1 }, hY = 0, FOCAL = 600;

  function fixedUpdate(now) {
    let dt = (now - lastT) / 1000; lastT = now;
    if (dt > 0.2) dt = 0.2;
    if (racing && myKart && !myKart.finished) {
      acc += dt;
      let steps = 0;
      while (acc >= DT && steps < 6) {
        myKartPrev = { x: myKart.x, y: myKart.y, angle: myKart.angle };
        seq += 1;
        const inp = { up: input.up, down: input.down, left: input.left, right: input.right };
        pending.push({ seq, input: inp }); if (pending.length > 150) pending.shift();
        stepKart(myKart, inp, DT);
        socket.emit('input', { seq, ...inp });
        acc -= DT; steps += 1;
      }
      if (steps >= 6) acc = 0;
    } else { acc = 0; if (myKart) myKartPrev = { x: myKart.x, y: myKart.y, angle: myKart.angle }; }
  }

  function renderedSelf() {
    if (!myKart) return null;
    if (!myKartPrev) return { x: myKart.x, y: myKart.y, angle: myKart.angle };
    const al = S.clamp(acc / DT, 0, 1);
    return {
      x: lerp(myKartPrev.x, myKart.x, al),
      y: lerp(myKartPrev.y, myKart.y, al),
      angle: lerpAngle(myKartPrev.angle, myKart.angle, al),
    };
  }

  function setupCamera(rk) {
    ef = { x: Math.cos(rk.angle), y: Math.sin(rk.angle) };
    es = { x: -Math.sin(rk.angle), y: Math.cos(rk.angle) };
    camX = rk.x - ef.x * CAM.BACK;
    camY = rk.y - ef.y * CAM.BACK;
    hY = Math.round(ch * CAM.HORIZON);
    FOCAL = ch * CAM.FOCAL;
  }

  function drawGround() {
    const sky = gctx.createLinearGradient(0, 0, 0, hY);
    sky.addColorStop(0, '#5bb8f5'); sky.addColorStop(1, '#c6ecff');
    gctx.fillStyle = sky; gctx.fillRect(0, 0, cw, hY);
    gctx.fillStyle = '#2f6b2f'; gctx.fillRect(0, hY, cw, ch - hY);
    for (let y = hY + 1; y < ch; y += CAM.ROW) {
      const p = y - hY;
      const dist = CAM.HEIGHT * FOCAL / p;
      const ppw = FOCAL / dist;
      const Pcx = camX + ef.x * dist, Pcy = camY + ef.y * dist;
      const a = ppw * es.x, c = ppw * es.y;
      const e = cw / 2 - ppw * (es.x * Pcx + es.y * Pcy);
      const b = ppw * ef.x, d = ppw * ef.y;
      const f = y - ppw * (ef.x * Pcx + ef.y * Pcy);
      gctx.save();
      gctx.beginPath(); gctx.rect(0, y, cw, CAM.ROW); gctx.clip();
      gctx.setTransform(a, b, c, d, e, f);
      gctx.drawImage(MAP, 0, 0, MAP.width, MAP.height, 0, 0, TRACK.W, TRACK.H);
      gctx.restore();
    }
    gctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  function project(wx, wy) {
    const relx = wx - camX, rely = wy - camY;
    const df = relx * ef.x + rely * ef.y;
    if (df < 12) return null;
    const ds = relx * es.x + rely * es.y;
    const ppw = FOCAL / df;
    return { sx: cw / 2 + ds * ppw, sy: hY + CAM.HEIGHT * ppw, scale: ppw, df };
  }

  function shade(hex, amt) {
    const c = hex.replace('#', '');
    let r = parseInt(c.substr(0, 2), 16), g = parseInt(c.substr(2, 2), 16), b = parseInt(c.substr(4, 2), 16);
    r = Math.max(0, Math.min(255, Math.round(r + r * amt)));
    g = Math.max(0, Math.min(255, Math.round(g + g * amt)));
    b = Math.max(0, Math.min(255, Math.round(b + b * amt)));
    return `rgb(${r},${g},${b})`;
  }
  // Funciones de dibujo del kart (vista trasera MK64) desde kartdraw.js
  const _kd = window.KartDraw.makeKartDraw(ctx, { roundRect, shade, charColor });
  const drawKart = _kd.drawKart;

  function drawHazard(pr) {
    const s = pr.scale;
    ctx.fillStyle = 'rgba(18,16,24,0.85)';
    ctx.beginPath(); ctx.ellipse(pr.sx, pr.sy, s * 18, s * 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(110,100,140,0.5)';
    ctx.beginPath(); ctx.ellipse(pr.sx - s * 4, pr.sy - s, s * 6, s * 2.5, 0, 0, Math.PI * 2); ctx.fill();
  }

  function drawItemBox(pr) {
    const s = pr.scale;
    const y = pr.sy - s * 13 - Math.sin(performance.now() / 300) * s * 3;
    const sz = Math.max(8, s * 16);
    ctx.save(); ctx.translate(pr.sx, y);
    ctx.fillStyle = 'rgba(255,209,102,0.25)';
    ctx.beginPath(); ctx.arc(0, 0, sz * 0.9, 0, Math.PI * 2); ctx.fill();
    roundRect(ctx, -sz / 2, -sz / 2, sz, sz, s * 3);
    ctx.fillStyle = '#ffd166'; ctx.fill();
    ctx.lineWidth = Math.max(1, s * 1.2); ctx.strokeStyle = '#8a6d1a'; ctx.stroke();
    ctx.fillStyle = '#8a6d1a'; ctx.font = `bold ${Math.round(sz * 0.75)}px Fredoka, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, s); ctx.textBaseline = 'alphabetic';
    ctx.restore();
  }

  function drawProjectile(pr, p) {
    const s = pr.scale;
    if (p.type === 'missile') {
      ctx.save(); ctx.translate(pr.sx, pr.sy - s * 6);
      ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.ellipse(0, 0, s * 7, s * 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#7a1d26'; ctx.lineWidth = Math.max(1, s * 1.2); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, s, s * 4, s * 2.5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(255,180,0,0.5)'; ctx.beginPath(); ctx.arc(pr.sx, pr.sy - s * 5, Math.max(3, s * 4), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.arc(pr.sx, pr.sy - s * 5, Math.max(2, s * 2.4), 0, Math.PI * 2); ctx.fill();
    }
  }

  function interpolated(id, renderTime) {
    let s0 = null, s1 = null;
    for (let i = snapshots.length - 1; i >= 0; i--) {
      if (snapshots[i].ct <= renderTime) { s0 = snapshots[i]; s1 = snapshots[i + 1] || null; break; }
    }
    if (!s0) s0 = snapshots[0];
    const p0 = s0 && s0.players[id];
    if (!p0) return null;
    if (!s1 || !s1.players[id]) return { x: p0.x, y: p0.y, angle: p0.angle };
    const p1 = s1.players[id];
    const t = S.clamp((renderTime - s0.ct) / (s1.ct - s0.ct), 0, 1);
    const da = S.normAngle(p1.angle - p0.angle);
    return { x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t, angle: p0.angle + da * t };
  }

  function nameOf(id) { if (room) { const p = room.players.find((q) => q.id === id); if (p) return p.name; } return ''; }
  function charOf(id) { if (room) { const p = room.players.find((q) => q.id === id); if (p) return p.charId; } return 'sparquis'; }

  function updateHud() {
    if (!lastSnap) return;
    const self = lastSnap.players.find((p) => p.id === me.id);
    if (self) { $('hud-lap').textContent = self.lap; $('hud-pos').textContent = self.place || '-'; }
    const it = self && self.item ? S.ITEMS[self.item] : null;
    $('item-icon').textContent = it ? it.icon : '';
    $('item-name').textContent = it ? it.name : 'Sin objeto';
    $('item-slot').classList.toggle('has', !!it);
    const elapsed = raceTimeBase + (performance.now() - raceTimeAt);
    $('hud-time').textContent = (Math.max(0, elapsed) / 1000).toFixed(1) + 's';
    const ord = [...lastSnap.players].sort((a, b) => {
      if (a.finished && b.finished) return a.place - b.place;
      if (a.finished) return -1; if (b.finished) return 1;
      return b.progress - a.progress;
    });
    const lb = $('leaderboard');
    lb.innerHTML = '';
    ord.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'lb-row' + (p.id === me.id ? ' me' : '');
      row.innerHTML = `<span class="lb-pos">${i + 1}</span><span>${nameOf(p.id)}</span>`;
      lb.appendChild(row);
    });
  }

  // --- animación de inclinación (banking) al girar, estilo MK64 ---
  const leanState = {};   // id -> inclinación suavizada (-1..1)
  const prevAngById = {}; // id -> último ángulo visto
  function smoothLean(id, target) {
    const cur = leanState[id] || 0;
    const next = cur + (Math.max(-1, Math.min(1, target)) - cur) * 0.18;
    leanState[id] = next;
    return next;
  }

  function frameLoop(now) {
    requestAnimationFrame(frameLoop);
    if (!$('screen-race').classList.contains('active')) return;
    if (now === undefined) now = performance.now();
    fixedUpdate(now);
    const rk = renderedSelf() || { x: 720, y: 188, angle: 0 };
    setupCamera(rk);
    drawGround();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(ground, 0, 0, cw * dpr, ch * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const frame = Math.floor(performance.now() / 120) % 2;
    const renderTime = performance.now() - INTERP_MS;
    const flagOf = {};
    if (lastSnap) lastSnap.players.forEach((p) => { flagOf[p.id] = { gun: p.gun, shield: p.shield, boost: p.boost, stun: p.stun }; });
    const list = [];
    if (lastSnap && lastSnap.hz) lastSnap.hz.forEach((h) => { const pr = project(h.x, h.y); if (pr) list.push({ df: pr.df, fn: () => drawHazard(pr) }); });
    if (lastSnap && lastSnap.items) lastSnap.items.forEach((b) => { const pr = project(b.x, b.y); if (pr) list.push({ df: pr.df, fn: () => drawItemBox(pr) }); });
    if (lastSnap && lastSnap.proj) lastSnap.proj.forEach((p) => { const pr = project(p.x, p.y); if (pr) list.push({ df: pr.df, fn: () => drawProjectile(pr, p) }); });
    if (lastSnap) {
      lastSnap.players.forEach((p) => {
        if (p.id === me.id) return;
        const pos = interpolated(p.id, renderTime); if (!pos) return;
        const pr = project(pos.x, pos.y); if (!pr) return;
        const da = S.normAngle(pos.angle - (prevAngById[p.id] != null ? prevAngById[p.id] : pos.angle));
        prevAngById[p.id] = pos.angle;
        const lean = smoothLean(p.id, da * 26);
        list.push({ df: pr.df, fn: () => drawKart(pr, charOf(p.id), nameOf(p.id), false, frame, flagOf[p.id], lean) });
      });
    }
    if (myKart) {
      const pr = project(rk.x, rk.y);
      const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const lean = smoothLean(me.id, steer);
      if (pr) list.push({ df: pr.df, fn: () => drawKart(pr, me.charId, me.name, true, frame, flagOf[me.id], lean) });
    }
    list.sort((a, b) => b.df - a.df);
    list.forEach((k) => k.fn());
    updateHud();
  }
  resizeCanvas();
  requestAnimationFrame(frameLoop);

  // ---------- Podio ----------
  function renderPodium(results) {
    const podium = $('podium');
    podium.innerHTML = '';
    const top = results.standings.slice(0, 3);
    const order = [top[1], top[0], top[2]];
    order.forEach((p) => {
      if (!p) return;
      const col = document.createElement('div');
      col.className = 'podium-col p' + p.place;
      col.appendChild(spriteCanvas(p.charId, 62, 72));
      const nm = document.createElement('div');
      nm.className = 'podium-name';
      nm.textContent = p.name;
      col.appendChild(nm);
      const stand = document.createElement('div');
      stand.className = 'podium-stand';
      const medal = p.place === 1 ? '🥇' : p.place === 2 ? '🥈' : '🥉';
      stand.innerHTML = `<div class="podium-place">${medal}</div>`;
      const prize = results.prizes[p.place - 1];
      if (prize) { const pr = document.createElement('div'); pr.className = 'podium-prize'; pr.textContent = prize; stand.appendChild(pr); }
      if (p.timeMs != null) { const tm = document.createElement('div'); tm.className = 'podium-time'; tm.textContent = (p.timeMs / 1000).toFixed(1) + 's'; stand.appendChild(tm); }
      col.appendChild(stand);
      podium.appendChild(col);
    });

    const st = $('standings');
    st.innerHTML = '';
    results.standings.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      const place = document.createElement('span');
      place.className = 'st-place'; place.textContent = p.place + 'º';
      row.appendChild(place);
      row.appendChild(spriteCanvas(p.charId, 30, 35));
      const nm = document.createElement('div');
      nm.className = 'pname';
      nm.textContent = p.name + (p.id === me.id ? ' (tú)' : '');
      row.appendChild(nm);
      const t = document.createElement('span');
      t.className = 'muted';
      t.textContent = p.finished ? (p.timeMs / 1000).toFixed(1) + 's' : 'vuelta ' + p.laps;
      row.appendChild(t);
      st.appendChild(row);
    });

    isHost = room && room.hostId === me.id;
    $('btn-again').hidden = !isHost;
    $('btn-again').onclick = () => socket.emit('returnToLobby');
    $('podium-hint').textContent = isHost ? '' : 'El anfitrión puede volver al lobby.';
  }

  // Reconexión: al recuperar la conexión, vuelve a reclamar la plaza en la sala.
  socket.on('connect', () => {
    if (myRoomCode) {
      socket.emit('joinRoom', { code: myRoomCode, charId: me.charId, token }, (res) => {
        if (res && res.ok) { me.id = res.youId; room = res.room; }
      });
    }
  });
  socket.on('disconnect', () => {});
})();
