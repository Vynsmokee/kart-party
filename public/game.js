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
  // Error entre lo que ya estabas viendo y el nuevo estado autoritativo+predicho.
  // En vez de teletransportar el kart en cada snapshot (lo que se sentía como un
  // "tirón"/devolverse al girar), absorbemos la diferencia aquí y la vamos diluyendo
  // frame a frame en renderedSelf(). Solo para errores pequeños; un salto grande
  // (teleport/golpe) se deja chasquear.
  let corr = { x: 0, y: 0, angle: 0 };
  let pending = [];
  let seq = 0;
  const input = { up: false, down: false, left: false, right: false, drift: false };
  let snapshots = [];
  let lastSnap = null;
  let raceTimeBase = 0;
  let raceTimeAt = 0;
  // Cuenta atrás (dirigida por el servidor) + salida turbo
  let cdLeft = null, cdAt = 0, lastRevEmit = 0, cdKey = '';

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

  socket.on('raceStarting', () => startCountdown());

  socket.on('snapshot', (snap) => {
    lastSnap = snap;
    snapshots.push({ ct: performance.now(), players: indexById(snap.players) });
    if (snapshots.length > 24) snapshots.shift();
    const self = snap.players.find((p) => p.id === me.id);
    if (self) reconcile(self);
    if (snap.phase === 'countdown') {
      // Aún en la parrilla: guarda cuánto falta para el GO (lo pinta frameLoop).
      cdLeft = snap.cd; cdAt = performance.now();
    } else { // 'racing'
      raceTimeBase = snap.t - snap.raceStart;
      raceTimeAt = performance.now();
      if (!racing) {
        racing = true;
        const el = $('countdown');
        el.innerHTML = '<div class="cd-num go">¡YA!</div>';
        setTimeout(() => { el.hidden = true; el.innerHTML = ''; }, 650);
      }
    }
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
    // Dónde estaba el kart EN PANTALLA justo antes de corregir (predicción + corr).
    const before = renderedSelf();

    if (!myKart) myKart = {};
    myKart.x = self.x; myKart.y = self.y;
    myKart.angle = self.angle; myKart.speed = self.speed;
    myKart.progress = self.progress; myKart.finished = self.finished;
    myKart.speedMul = self.smul || 1; myKart.stunned = !!self.stun;
    myKart.boosting = !!self.boost; // para que la predicción ignore la grama con nitro
    // El snapshot manda posición/ángulo/velocidad-adelante; reconstruimos el vector
    // de velocidad a partir del rumbo. El poco derrape lateral se vuelve a formar en
    // los pasos que replayamos abajo, y el suavizado (corr) tapa la mínima diferencia.
    myKart.vx = Math.cos(self.angle) * self.speed;
    myKart.vy = Math.sin(self.angle) * self.speed;
    myKart.prevS = S.trackS(self.x, self.y);
    pending = pending.filter((p) => p.seq > self.lastSeq);
    for (const p of pending) { stepKart(myKart, p.input, DT); resolveSelfCollision(); }
    myKartPrev = { x: myKart.x, y: myKart.y, angle: myKart.angle };
    acc = 0; // el nuevo estado predicho es "ahora": sin lerp pendiente

    // Absorbe la diferencia para no saltar. La parte que exceda los límites SÍ se
    // chasquea (así un teleport o un empujón fuerte se ven instantáneos).
    if (before) {
      const MAXD = 90, MAXA = 0.5;
      corr.x = S.clamp(before.x - myKart.x, -MAXD, MAXD);
      corr.y = S.clamp(before.y - myKart.y, -MAXD, MAXD);
      corr.angle = S.clamp(S.normAngle(before.angle - myKart.angle), -MAXA, MAXA);
    }
  }

  // ---------- Input ----------
  const keyMap = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ShiftLeft: 'drift', ShiftRight: 'drift', KeyK: 'drift', KeyL: 'drift', // derrape (hop + mini-turbo)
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
  // El arranque lo dirige el servidor: aquí solo preparamos la pantalla de carrera.
  // La parrilla (todos en la línea) y la cuenta atrás se pintan desde los snapshots.
  function startCountdown() {
    myKart = null; myKartPrev = null; pending = []; seq = 0; snapshots = []; lastSnap = null; racing = false;
    corr = { x: 0, y: 0, angle: 0 };
    cdLeft = null; cdAt = 0; cdKey = '';
    show('screen-race');
    resizeCanvas();
    const el = $('countdown');
    el.hidden = false; el.innerHTML = '';
  }

  // Número de la cuenta atrás según los ms que faltan para el GO (fases lentas ~1.1s).
  function cdNum(ms) {
    if (ms > 3300) return '¡Listos!';
    if (ms > 2200) return '3';
    if (ms > 1100) return '2';
    return '1';
  }

  // Solo reescribe (y reanima) cuando cambia el número, para no parpadear cada frame.
  function updateCountdownOverlay() {
    if (racing || !lastSnap || lastSnap.phase !== 'countdown' || cdLeft == null) return;
    const num = cdNum(cdLeft - (performance.now() - cdAt));
    if (num === cdKey) return;
    cdKey = num;
    const lead = num.length > 1;
    const el = $('countdown');
    el.hidden = false;
    el.innerHTML = `<div class="cd-num${lead ? ' lead' : ''}">${num}</div>`
                 + `<div class="cd-sub">Mantén ▲ al salir para turbo 🚀</div>`;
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
  const TAU = Math.PI * 2;

  // Traza el camino del circuito (línea central cerrada) en el ctx del mapa.
  function tracePath(m) {
    const C = S.SAMP;
    m.beginPath();
    m.moveTo(C[0].x, C[0].y);
    for (let i = 1; i < C.length; i++) m.lineTo(C[i].x, C[i].y);
    m.closePath();
  }
  // Meta a cuadros cruzando el ancho de pista, en la muestra de salida.
  function finishLine(m) {
    const p = S.SAMP[0], HALF = S.HALF;
    m.save();
    m.translate(p.x, p.y);
    m.rotate(Math.atan2(p.ty, p.tx));
    const rows = 12, sq = (2 * HALF) / rows;
    for (let i = 0; i < rows; i++) for (let j = 0; j < 2; j++) {
      m.fillStyle = (i + j) % 2 ? '#15121c' : '#f3f0f7';
      m.fillRect(j * sq - sq, -HALF + i * sq, sq + 1, sq + 1);
    }
    m.restore();
  }

  function paintMap() {
    const m = MAP.getContext('2d');
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.scale(0.5, 0.5); // coordenadas de mundo a media resolución
    const HALF = S.HALF;

    // Césped base + franjas "cortadas" + parches oscuros
    m.fillStyle = '#3f8140'; m.fillRect(0, 0, TRACK.W, TRACK.H);
    m.fillStyle = 'rgba(255,255,255,0.05)';
    for (let gy = 0; gy < TRACK.H; gy += 130) m.fillRect(0, gy, TRACK.W, 65);
    m.fillStyle = 'rgba(18,56,18,0.16)';
    [[1900, 1500, 420], [2600, 1700, 260], [1500, 1250, 300]]
      .forEach(([px, py, r]) => { m.beginPath(); m.ellipse(px, py, r, r * 0.75, 0, 0, TAU); m.fill(); });

    m.lineJoin = 'round'; m.lineCap = 'round';

    // Pianos rojo/blanco: trazo ancho discontinuo que asoma por el borde del asfalto
    m.save();
    m.setLineDash([48, 48]);
    m.lineWidth = 2 * HALF + 18; m.strokeStyle = '#d94f6a';
    tracePath(m); m.stroke();
    m.strokeStyle = '#f3f0f7'; m.lineDashOffset = 48;
    tracePath(m); m.stroke();
    m.restore();

    // Asfalto
    m.lineWidth = 2 * HALF; m.strokeStyle = '#4a4458';
    tracePath(m); m.stroke();

    // Línea central discontinua
    m.save();
    m.setLineDash([42, 52]); m.lineWidth = 5; m.strokeStyle = 'rgba(255,240,180,0.65)';
    tracePath(m); m.stroke();
    m.restore();

    // Meta
    finishLine(m);
  }
  paintMap();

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
  let acc = 0, lastT = performance.now(), lastFrameT = performance.now();
  let camX = TRACK.cx, camY = TRACK.cy, ef = { x: 1, y: 0 }, es = { x: 0, y: 1 }, hY = 0, FOCAL = 600;

  // Colisión en la PREDICCIÓN local: empuja tu kart fuera de los demás (posiciones
  // autoritativas del último snapshot). Solo movemos tu kart; el servidor es dueño del
  // resto. Así dejas de "atravesar" y corregir de golpe cada snapshot.
  function resolveSelfCollision() {
    if (!myKart || !lastSnap) return;
    const min = S.KART_R * 2;
    const renderTime = performance.now() - INTERP_MS;
    // Posiciones (interpoladas) de los rivales una sola vez.
    const obst = [];
    for (const q of lastSnap.players) {
      if (q.id === me.id || q.finished) continue;
      obst.push(interpolated(q.id, renderTime) || q);
    }
    // Relajación: igual que en el servidor, varias pasadas para que si quedas
    // encajonado entre dos (o entre uno y un muro) te vayas destrabando en vez de
    // vibrar pegado.
    for (let it = 0; it < 4; it++) {
      let moved = false;
      for (const pos of obst) {
        let dx = myKart.x - pos.x, dy = myKart.y - pos.y;
        let d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        let d = Math.sqrt(d2), nx, ny;
        if (d > 0.001) { nx = dx / d; ny = dy / d; }
        else { nx = Math.cos(myKart.angle + 0.1); ny = Math.sin(myKart.angle + 0.1); d = 0.001; }
        myKart.x += nx * (min - d + 0.01); myKart.y += ny * (min - d + 0.01);
        moved = true;
      }
      S.resolveWalls(myKart);
      if (!moved) break;
    }
  }

  function fixedUpdate(now) {
    let dt = (now - lastT) / 1000; lastT = now;
    if (dt > 0.2) dt = 0.2;
    if (racing && myKart && !myKart.finished) {
      acc += dt;
      let steps = 0;
      while (acc >= DT && steps < 6) {
        myKartPrev = { x: myKart.x, y: myKart.y, angle: myKart.angle };
        seq += 1;
        const inp = { up: input.up, down: input.down, left: input.left, right: input.right, drift: input.drift };
        pending.push({ seq, input: inp }); if (pending.length > 150) pending.shift();
        stepKart(myKart, inp, DT);
        resolveSelfCollision();
        socket.emit('input', { seq, ...inp });
        acc -= DT; steps += 1;
      }
      if (steps >= 6) acc = 0;
    } else {
      acc = 0;
      if (myKart) myKartPrev = { x: myKart.x, y: myKart.y, angle: myKart.angle };
      // Durante la cuenta atrás informa si aceleramos (para la salida turbo).
      if (!racing && lastSnap && lastSnap.phase === 'countdown') {
        const nowMs = performance.now();
        if (nowMs - lastRevEmit > 100) {
          lastRevEmit = nowMs;
          seq += 1;
          socket.emit('input', { seq, up: input.up, down: false, left: false, right: false });
        }
      }
    }
  }

  function renderedSelf() {
    if (!myKart) return null;
    if (!myKartPrev) return { x: myKart.x + corr.x, y: myKart.y + corr.y, angle: myKart.angle + corr.angle };
    const al = S.clamp(acc / DT, 0, 1);
    return {
      x: lerp(myKartPrev.x, myKart.x, al) + corr.x,
      y: lerp(myKartPrev.y, myKart.y, al) + corr.y,
      angle: lerpAngle(myKartPrev.angle, myKart.angle, al) + corr.angle,
    };
  }

  // Diluye el error de reconciliación (~110 ms). Se llama una vez por frame dibujado.
  function decayCorr(dt) {
    const k = Math.exp(-dt / 0.11);
    corr.x *= k; corr.y *= k; corr.angle *= k;
    if (Math.abs(corr.x) < 0.05) corr.x = 0;
    if (Math.abs(corr.y) < 0.05) corr.y = 0;
    if (Math.abs(corr.angle) < 0.001) corr.angle = 0;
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

  // Caja de objeto estilo SMK: panel plano pegado al piso, con "?" y arcoíris animado.
  function drawItemBox(pr) {
    const s = pr.scale;
    const t = performance.now() / 1000;
    const hue = (t * 90 + pr.sx) % 360; // arcoíris que gira
    const w = Math.max(10, s * 17), h = w * 0.5; // rombo aplastado => parece tumbado en el suelo
    ctx.save();
    ctx.translate(pr.sx, pr.sy);
    // brillo en el suelo
    ctx.fillStyle = `hsla(${hue}, 90%, 60%, 0.28)`;
    ctx.beginPath(); ctx.ellipse(0, 0, w * 1.15, h * 1.25, 0, 0, Math.PI * 2); ctx.fill();
    // panel romboidal con degradado arcoíris
    const g = ctx.createLinearGradient(-w, -h, w, h);
    for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(hue + i * 60) % 360}, 92%, 58%)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, -h); ctx.lineTo(w, 0); ctx.lineTo(0, h); ctx.lineTo(-w, 0); ctx.closePath();
    ctx.fill();
    ctx.lineWidth = Math.max(1, s * 1.3); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    // "?" encima
    ctx.font = `bold ${Math.round(Math.max(8, s * 10))}px Fredoka, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(1, s * 2); ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.strokeText('?', 0, -h * 0.1);
    ctx.fillStyle = '#fff'; ctx.fillText('?', 0, -h * 0.1);
    ctx.textBaseline = 'alphabetic';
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

  // --- Iconos SVG de los objetos (reemplazan a los emojis) ---
  const ITEM_SVG = {
    gun: `<svg viewBox="0 0 48 48"><defs><linearGradient id="is-gun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#aab4c4"/><stop offset="1" stop-color="#3a3f4b"/></linearGradient></defs><rect x="6" y="30" width="36" height="9" rx="3" fill="#2b2f3a"/><rect x="9" y="10" width="7" height="24" rx="2.5" fill="url(#is-gun)"/><rect x="32" y="10" width="7" height="24" rx="2.5" fill="url(#is-gun)"/><rect x="10.5" y="5" width="4" height="8" rx="2" fill="#e4e8ef"/><rect x="33.5" y="5" width="4" height="8" rx="2" fill="#e4e8ef"/><circle cx="24" cy="35" r="3" fill="#8d99ae"/></svg>`,
    missile: `<svg viewBox="0 0 48 48"><defs><linearGradient id="is-mis" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9e7d"/><stop offset="1" stop-color="#e63946"/></linearGradient></defs><path d="M24 3c6 5 9 13 9 21 0 5-2 9-4 12H19c-2-3-4-7-4-12 0-8 3-16 9-21z" fill="url(#is-mis)" stroke="#7a1d26" stroke-width="1.5"/><circle cx="24" cy="18" r="4.2" fill="#fff" opacity=".92"/><path d="M15 31l-5 8 7-3zM33 31l5 8-7-3z" fill="#ffd166" stroke="#b9892a" stroke-width="1"/><path d="M20 40h8l-4 6z" fill="#ff7b00"/></svg>`,
    shield: `<svg viewBox="0 0 48 48"><defs><linearGradient id="is-sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fe0ff"/><stop offset="1" stop-color="#3a9bd6"/></linearGradient></defs><path d="M24 4l16 6v11c0 11-7 19-16 23C15 40 8 32 8 21V10z" fill="url(#is-sh)" stroke="#2b6f99" stroke-width="2"/><path d="M16 23l6 6 10-13" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
    nitro: `<svg viewBox="0 0 48 48"><defs><linearGradient id="is-ni" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffd166"/><stop offset="1" stop-color="#ff7b00"/></linearGradient></defs><path d="M24 3c3 8-2 11 1 16 2-2 3-5 3-8 5 5 8 12 8 18 0 9-6 15-16 15S4 38 4 29c0-4 2-8 5-11 1 4 3 6 6 7-2-8 4-15 9-22z" fill="url(#is-ni)"/><path d="M24 25c2 3 4 6 4 9 0 4-2 7-4 7s-4-3-4-7c0-3 2-6 4-9z" fill="#4cc9f0"/></svg>`,
    oil: `<svg viewBox="0 0 48 48"><ellipse cx="24" cy="41" rx="18" ry="5" fill="#15121c"/><path d="M24 5c6 10 12 16 12 23a12 12 0 01-24 0C12 21 18 15 24 5z" fill="#2b2833" stroke="#000" stroke-width="1.5"/><ellipse cx="19" cy="23" rx="3.5" ry="5.5" fill="#7a7a8c" opacity=".7"/></svg>`,
    satellite: `<svg viewBox="0 0 48 48"><path d="M8 42l16-18 16 18z" fill="#ff5d73" opacity=".22"/><line x1="24" y1="23" x2="24" y2="43" stroke="#ff5d73" stroke-width="3" stroke-linecap="round"/><rect x="4" y="10" width="12" height="8" rx="1.5" fill="#4cc9f0" stroke="#2b6f99" stroke-width="1.5"/><rect x="32" y="10" width="12" height="8" rx="1.5" fill="#4cc9f0" stroke="#2b6f99" stroke-width="1.5"/><rect x="18.5" y="7" width="11" height="13" rx="2.5" fill="#dfe3ea" stroke="#5a6472" stroke-width="1.5"/><circle cx="24" cy="13.5" r="2.6" fill="#ff5d73"/></svg>`,
    teleport: `<svg viewBox="0 0 48 48"><defs><radialGradient id="is-tp"><stop offset="0" stop-color="#241c34"/><stop offset=".55" stop-color="#9b5de5"/><stop offset="1" stop-color="#4cc9f0"/></radialGradient></defs><ellipse cx="24" cy="24" rx="17" ry="19" fill="url(#is-tp)" stroke="#c79bff" stroke-width="2"/><ellipse cx="24" cy="24" rx="8.5" ry="10.5" fill="#140f20"/><path d="M31 14a13 14 0 00-15 2" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M17 34a13 14 0 0015-2" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M15 15l0-5 5 2z" fill="#fff"/><path d="M33 33l0 5-5-2z" fill="#fff"/></svg>`,
  };
  function itemSVG(id) { return ITEM_SVG[id] || ''; }

  // Retícula + haz del ataque satelital (apunta al 1er lugar)
  function drawSatellite(pr, s) {
    const sc = pr.scale;
    const t = performance.now() / 120;
    const near = S.clamp(1 - s.ms / 2600, 0, 1); // inminencia 0..1
    ctx.save();
    ctx.translate(pr.sx, pr.sy);
    ctx.strokeStyle = `rgba(255,70,90,${0.55 + 0.45 * Math.abs(Math.sin(t * 4))})`;
    ctx.lineWidth = Math.max(2, sc * 2);
    const r = sc * (16 + Math.sin(t * 4) * 3);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 1.35, 0); ctx.lineTo(r * 1.35, 0);
    ctx.moveTo(0, -r * 1.35); ctx.lineTo(0, r * 1.35);
    ctx.stroke();
    ctx.restore();
    if (near > 0.45) {
      const bw = sc * 9 * near;
      const grad = ctx.createLinearGradient(pr.sx, 0, pr.sx, pr.sy);
      grad.addColorStop(0, 'rgba(255,90,110,0)');
      grad.addColorStop(1, `rgba(255,90,110,${0.55 * near})`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(pr.sx - bw * 0.3, 0); ctx.lineTo(pr.sx + bw * 0.3, 0);
      ctx.lineTo(pr.sx + bw, pr.sy); ctx.lineTo(pr.sx - bw, pr.sy);
      ctx.closePath(); ctx.fill();
    }
  }

  // Efectos efímeros: explosión del satélite y destello del teletransporte
  function drawFx(pr, f) {
    const sc = pr.scale, a = f.a;
    if (f.type === 'boom') {
      const r = sc * (10 + (1 - a) * 42);
      ctx.strokeStyle = `rgba(255,140,60,${a})`; ctx.lineWidth = Math.max(2, sc * 3);
      ctx.beginPath(); ctx.arc(pr.sx, pr.sy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = `rgba(255,220,120,${a * 0.6})`;
      ctx.beginPath(); ctx.arc(pr.sx, pr.sy, r * 0.5, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.save(); ctx.translate(pr.sx, pr.sy);
      ctx.strokeStyle = `rgba(155,93,229,${a})`; ctx.lineWidth = Math.max(2, sc * 2.5);
      for (let i = 0; i < 3; i++) { const rr = sc * (6 + i * 8) * (1.2 - a); ctx.beginPath(); ctx.ellipse(0, 0, rr, rr * 1.2, 0, 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = `rgba(120,230,255,${a})`;
      ctx.beginPath(); ctx.arc(0, 0, sc * 4 * a, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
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
    if (self) $('hud-lap').textContent = self.lap;
    const it = self && self.item ? S.ITEMS[self.item] : null;
    $('item-icon').innerHTML = it ? itemSVG(self.item) : '';
    $('item-name').textContent = it ? it.name : 'Sin objeto';
    $('item-slot').classList.toggle('has', !!it);
    const elapsed = racing ? raceTimeBase + (performance.now() - raceTimeAt) : 0;
    $('hud-time').textContent = (Math.max(0, elapsed) / 1000).toFixed(1) + 's';
    const ord = [...lastSnap.players].sort((a, b) => {
      if (a.finished && b.finished) return a.place - b.place;
      if (a.finished) return -1; if (b.finished) return 1;
      return b.progress - a.progress;
    });
    // Posición en vivo (por progreso): HUD pequeño + indicador grande abajo-izquierda
    const myIdx = ord.findIndex((p) => p.id === me.id);
    const place = myIdx >= 0 ? myIdx + 1 : null;
    $('hud-pos').textContent = place || '-';
    const pb = $('place-big');
    if (place) {
      pb.innerHTML = `<span class="pb-num">${place}</span><span class="pb-ord">º</span><span class="pb-total">/ ${ord.length}</span>`;
      pb.className = 'place-big ' + (place <= 3 ? 'p' + place : 'pn');
    } else { pb.innerHTML = ''; pb.className = 'place-big'; }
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
    let fdt = (now - lastFrameT) / 1000; lastFrameT = now;
    if (fdt > 0.1) fdt = 0.1;
    decayCorr(fdt);
    fixedUpdate(now);
    updateCountdownOverlay();
    const rk = renderedSelf() || { x: S.SAMP[0].x, y: S.SAMP[0].y, angle: Math.atan2(S.SAMP[0].ty, S.SAMP[0].tx) };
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
    if (lastSnap && lastSnap.sat) lastSnap.sat.forEach((s) => { const pr = project(s.x, s.y); if (pr) list.push({ df: pr.df, fn: () => drawSatellite(pr, s) }); });
    if (lastSnap && lastSnap.fx) lastSnap.fx.forEach((f) => { const pr = project(f.x, f.y); if (pr) list.push({ df: pr.df, fn: () => drawFx(pr, f) }); });
    if (lastSnap) {
      lastSnap.players.forEach((p) => {
        if (p.id === me.id) return;
        const pos = interpolated(p.id, renderTime); if (!pos) return;
        const pr = project(pos.x, pos.y); if (!pr) return;
        const da = S.normAngle(pos.angle - (prevAngById[p.id] != null ? prevAngById[p.id] : pos.angle));
        prevAngById[p.id] = pos.angle;
        const lean = smoothLean(p.id, da * 26);
        const rel = S.normAngle(pos.angle - Math.atan2(ef.y, ef.x));
        list.push({ df: pr.df, fn: () => drawKart(pr, charOf(p.id), nameOf(p.id), false, frame, flagOf[p.id], lean, rel) });
      });
    }
    if (myKart) {
      const pr = project(rk.x, rk.y);
      const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const lean = smoothLean(me.id, steer);
      // Tu cámara va pegada detrás (rel≈0): se sesga según el volante para que al
      // girar veas tu kart ladearse (3/4) en vez de siempre de espaldas.
      const rel = S.normAngle(rk.angle - Math.atan2(ef.y, ef.x) + lean * 0.9);
      if (pr) {
        // Saltito del drift (arco hacia arriba) y llamas durante el mini-turbo.
        let pr2 = pr;
        if (myKart.hop > 0) {
          const frac = myKart.hop / S.K.HOP_TIME;
          const up = Math.sin(frac * Math.PI) * S.K.HOP_HEIGHT * pr.scale;
          pr2 = { sx: pr.sx, sy: pr.sy - up, scale: pr.scale, df: pr.df };
        }
        const myFlags = (myKart.mtBoost > 0) ? Object.assign({}, flagOf[me.id], { boost: true }) : flagOf[me.id];
        list.push({ df: pr.df, fn: () => drawKart(pr2, me.charId, me.name, true, frame, myFlags, lean, rel) });
      }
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
