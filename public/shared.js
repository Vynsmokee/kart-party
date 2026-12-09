/*
 * Física y pista COMPARTIDAS entre servidor (autoritativo) y cliente (predicción).
 * Mismo código en ambos lados => la predicción del cliente coincide con el servidor.
 * Funciona en Node (module.exports) y en el navegador (window.KartShared).
 *
 * La pista ya NO es una elipse: es un CIRCUITO con curvas definido por una línea
 * central (spline Catmull-Rom cerrado) con un ancho fijo. Los muros son "estar a
 * más de HALF del centro". El progreso se mide por longitud de arco a lo largo del
 * camino (robusto para contar vueltas en un trazado curvo).
 */
(function (root) {
  const TAU = Math.PI * 2;

  // Mundo grande para que quepa un circuito con curvas y la vuelta dure.
  const W = 4200, H = 3000;

  // Puntos guía del circuito (cerrado, sentido horario). La meta está en WP[0],
  // colocada a MITAD DE LA RECTA superior (no en una curva) para que la salida sea
  // recta y la parrilla quede sobre asfalto. Forma validada: recta arriba, horquilla
  // a la derecha, chicane abajo; sin auto-cruces y con margen al borde del mundo.
  const WP = [
    { x: 1700, y: 490 }, { x: 2500, y: 500 }, { x: 3050, y: 560 },
    { x: 3680, y: 1150 }, { x: 3250, y: 1650 }, { x: 3560, y: 2150 },
    { x: 2800, y: 2560 }, { x: 2000, y: 2340 }, { x: 1550, y: 2600 },
    { x: 780, y: 2250 }, { x: 560, y: 1500 }, { x: 760, y: 900 },
    { x: 900, y: 520 },
  ];
  const HALF = 175; // medio ancho de pista (ancho total 350)
  const KART_R = 18; // radio de colisión del kart

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function normAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }

  // Spline Catmull-Rom cerrado -> lista densa de puntos del centro.
  function catmullClosed(pts, per) {
    const n = pts.length, out = [];
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      for (let j = 0; j < per; j++) {
        const t = j / per, t2 = t * t, t3 = t2 * t;
        const x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
        const y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
        out.push({ x, y });
      }
    }
    return out;
  }

  // Muestras del centro con longitud de arco acumulada, tangente y normal.
  const RAW = catmullClosed(WP, 30);
  const SAMP = [];
  let LEN = 0;
  for (let i = 0; i < RAW.length; i++) {
    const a = RAW[i], b = RAW[(i + 1) % RAW.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1e-6;
    const tx = dx / len, ty = dy / len;
    SAMP.push({ x: a.x, y: a.y, s: LEN, tx, ty, nx: -ty, ny: tx });
    LEN += len;
  }
  const NS = SAMP.length;

  // Mundo y pista (cx,cy = centro del mundo, para cámara/fallback)
  const TRACK = {
    W, H, cx: W / 2, cy: H / 2,
    totalLaps: 3,
    HALF, L: LEN,
    startX: SAMP[0].x, startY: SAMP[0].y,
  };

  // Hash espacial: cada celda guarda qué muestras caen en ella. projectIndex mira la
  // celda del punto y sus vecinas (5x5) y elige la muestra más cercana — exacto para
  // puntos en/cerca de la pista y O(1) (antes O(390) por llamada causaba tirones).
  const CELL = 100;
  const GCOLS = Math.ceil(W / CELL), GROWS = Math.ceil(H / CELL);
  const BUCKETS = [];
  for (let i = 0; i < GCOLS * GROWS; i++) BUCKETS.push([]);
  function cellX(x) { const g = Math.floor(x / CELL); return g < 0 ? 0 : g >= GCOLS ? GCOLS - 1 : g; }
  function cellY(y) { const g = Math.floor(y / CELL); return g < 0 ? 0 : g >= GROWS ? GROWS - 1 : g; }
  for (let i = 0; i < NS; i++) BUCKETS[cellY(SAMP[i].y) * GCOLS + cellX(SAMP[i].x)].push(i);

  // Índice de la muestra del centro más cercana a (x,y).
  function projectIndex(x, y) {
    const gx = cellX(x), gy = cellY(y);
    let best = -1, bd = Infinity;
    for (let oy = -2; oy <= 2; oy++) {
      const cy = gy + oy; if (cy < 0 || cy >= GROWS) continue;
      for (let ox = -2; ox <= 2; ox++) {
        const cx = gx + ox; if (cx < 0 || cx >= GCOLS) continue;
        const b = BUCKETS[cy * GCOLS + cx];
        for (let n = 0; n < b.length; n++) {
          const i = b[n];
          const dx = x - SAMP[i].x, dy = y - SAMP[i].y;
          const d = dx * dx + dy * dy;
          if (d < bd) { bd = d; best = i; }
        }
      }
    }
    if (best < 0) { // muy raro (punto lejísimos de la pista): barrido completo
      for (let i = 0; i < NS; i++) {
        const dx = x - SAMP[i].x, dy = y - SAMP[i].y;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
    }
    return best;
  }
  function trackS(x, y) { return SAMP[projectIndex(x, y)].s; }

  // Constantes de kart (arcade). Velocidad estilo "100cc": más tranquila que antes.
  const K = {
    ACCEL: 150, BRAKE: 460, REVERSE_ACCEL: 210, FRICTION: 300,
    MAX_SPEED: 270, MAX_REVERSE: 115, TURN: 3.1, WALL_BOUNCE: 0.35,
    // Aceleración NO lineal estilo MK64 (tabla gKartAcceleration del decomp,
    // reimplementada): fuerte al salir, se aplana cerca del tope. Índice = en qué
    // décimo de la velocidad máxima vas. Multiplica a ACCEL.
    ACCEL_CURVE: [2.0, 2.0, 2.0, 1.6, 1.4, 1.2, 1.0, 0.8, 0.6, 0.4],
    // DRIFT + MINI-TURBO (hop + derrape + turbo al soltar), basado en el decomp:
    // mantienes el botón de derrape girando; carga por tiempo; al soltar sale boost.
    DRIFT_MIN_SPEED: 95,   // velocidad mínima para poder derrapar
    DRIFT_TURN: 1.45,      // el giro se cierra más al derrapar (sin sobre-girar)
    DRIFT_GRIP: 9,         // agarre algo más bajo que lo normal -> desliza al derrapar
    MT_CHARGE1: 0.55,      // s de derrape para el mini-turbo chico (chispa azul)
    MT_CHARGE2: 1.30,      // s para el grande (chispa naranja)
    MT_BOOST1: 0.80,       // s de boost chico
    MT_BOOST2: 1.30,       // s de boost grande
    MT_SPEED_MUL: 1.28,    // sube el tope de velocidad durante el boost
    MT_PUSH: 520,          // empuje extra durante el boost (como boostPower del decomp)
    HOP_TIME: 0.30,        // duración del saltito (cosmético)
    HOP_HEIGHT: 9,         // alto del saltito en px (para el render)
    // Agarre lateral: cuánto se disipa el derrape por segundo. Alto = el kart va
    // justo a donde apunta (poco patina). GRIP_SLIP le resta agarre a alta
    // velocidad, así en recta agarra y en curva rápida DERRAPA un poco (estilo MK).
    // Más GRIP_SLIP = a tope de velocidad casi no agarra -> el derrape se SIENTE
    // (el morro apunta a la curva mientras el kart sigue abriéndose).
    GRIP: 30, GRIP_SLIP: 20,
    // Rebote en choque kart-kart (0 = se quedan pegados, 1 = rebote elástico).
    REST: 0.12,
    // GRAMA: fuera del asfalto puedes pasar, pero lento. Tope de velocidad bajo
    // (GRASS_MAX), aceleración débil (GRASS_ACCEL) y, si entras rápido, la velocidad
    // SANGRA hasta el tope (GRASS_DRAG). Con nitro no se aplica nada (champiñón MK).
    GRASS_MAX: 95, GRASS_ACCEL: 0.4, GRASS_DRAG: 300, GRASS_GRIP: 60,
  };

  // La PISTA ya no es un muro: fuera del asfalto hay grama (se penaliza con fricción
  // en stepKart). Aquí solo impedimos salir del MUNDO: un borde exterior duro con un
  // pelín de rebote, para que no te vayas al infinito.
  function resolveWalls(kart) {
    const r = KART_R;
    let ox = 0, oy = 0;
    if (kart.x < r) { kart.x = r; ox = 1; }
    else if (kart.x > W - r) { kart.x = W - r; ox = -1; }
    if (kart.y < r) { kart.y = r; oy = 1; }
    else if (kart.y > H - r) { kart.y = H - r; oy = -1; }
    if ((ox || oy) && kart.vx !== undefined) {
      // anula la velocidad que empuja hacia fuera del mundo (resbalas por el borde)
      if (ox > 0 && kart.vx < 0) kart.vx = -kart.vx * K.WALL_BOUNCE;
      if (ox < 0 && kart.vx > 0) kart.vx = -kart.vx * K.WALL_BOUNCE;
      if (oy > 0 && kart.vy < 0) kart.vy = -kart.vy * K.WALL_BOUNCE;
      if (oy < 0 && kart.vy > 0) kart.vy = -kart.vy * K.WALL_BOUNCE;
      kart.speed = kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
    }
  }

  // Un paso de simulación (dt fijo). Muta el kart. input = {up,down,left,right,drift}
  function stepKart(kart, input, dt) {
    // El kart ahora tiene VELOCIDAD como vector (vx,vy), no solo "va a donde apunta".
    // Eso permite derrape en curva y choques con empuje. kart.speed sigue siendo la
    // velocidad HACIA ADELANTE (para HUD, giro y muros).
    if (kart.vx === undefined) {
      kart.vx = Math.cos(kart.angle) * (kart.speed || 0);
      kart.vy = Math.sin(kart.angle) * (kart.speed || 0);
    }

    if (kart.finished) {
      const sp = Math.hypot(kart.vx, kart.vy);
      if (sp > 1e-4) { const ns = Math.max(0, sp - K.FRICTION * 1.5 * dt); kart.vx *= ns / sp; kart.vy *= ns / sp; }
      kart.speed = kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
      kart.x += kart.vx * dt; kart.y += kart.vy * dt;
      resolveWalls(kart);
      return;
    }

    const mul = kart.speedMul || 1;

    // ¿Estás sobre la GRAMA? (lateral al centro de la pista > medio ancho). Con nitro
    // (boosting) la grama no te penaliza: pasas como con champiñón de Mario Kart.
    const pg = SAMP[projectIndex(kart.x, kart.y)];
    const latDist = (kart.x - pg.x) * pg.nx + (kart.y - pg.y) * pg.ny;
    const onGrass = Math.abs(latDist) > HALF && !kart.boosting;

    // Velocidad hacia adelante ACTUAL (para escalar el giro y detectar derrape).
    const spNow = kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
    if (kart.mtBoost === undefined) kart.mtBoost = 0;

    // --- DRIFT (hop + derrape) / MINI-TURBO, estilo MK64 ---
    const steerRaw = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    const wantDrift = !!input.drift && !kart.stunned && !onGrass;
    if (kart.drifting) {
      if (!wantDrift || spNow < K.DRIFT_MIN_SPEED * 0.5) {
        // Soltaste el derrape: cobra el mini-turbo según cuánto cargaste.
        if ((kart.driftCharge || 0) >= K.MT_CHARGE2) kart.mtBoost = Math.max(kart.mtBoost, K.MT_BOOST2);
        else if ((kart.driftCharge || 0) >= K.MT_CHARGE1) kart.mtBoost = Math.max(kart.mtBoost, K.MT_BOOST1);
        kart.drifting = false; kart.driftCharge = 0;
      } else {
        kart.driftCharge = (kart.driftCharge || 0) + dt; // sigue cargando
      }
    } else if (wantDrift && spNow >= K.DRIFT_MIN_SPEED && steerRaw !== 0) {
      kart.drifting = true;
      kart.driftDir = steerRaw;     // la dirección del derrape queda fijada
      kart.driftCharge = 0;
      kart.hop = K.HOP_TIME;        // saltito cosmético al iniciar
    }
    if (kart.hop > 0) kart.hop = Math.max(0, kart.hop - dt);

    // 1) DIRECCIÓN: gira SOLO el rumbo (el morro). Al derrapar gira más cerrado y
    //    hacia la dirección fijada; puedes modular apretando al mismo lado o al contrario.
    let steer, turnMul;
    if (kart.drifting) {
      steer = kart.driftDir;
      turnMul = K.DRIFT_TURN;
      if (steerRaw === kart.driftDir) turnMul *= 1.12;
      else if (steerRaw === -kart.driftDir) turnMul *= 0.68;
    } else {
      steer = kart.stunned ? 0 : steerRaw;
      turnMul = 1;
    }
    let turnScale = clamp(spNow / 120, -1, 1);
    if (steer !== 0 && Math.abs(turnScale) < 0.5) {
      turnScale = 0.5 * (spNow < -1 ? -1 : 1);
    }
    kart.angle += steer * K.TURN * turnMul * turnScale * dt;
    kart.angle = normAngle(kart.angle);

    // 2) Descompón la velocidad del mundo sobre el NUEVO rumbo (así aparece el derrape).
    const hx = Math.cos(kart.angle), hy = Math.sin(kart.angle);
    let fwd = kart.vx * hx + kart.vy * hy;
    let lat = -kart.vx * hy + kart.vy * hx;

    // 3) Motor con aceleración NO lineal (curva MK64): fuerte abajo, floja arriba.
    if (kart.stunned) {
      fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), K.FRICTION * 2.4 * dt);
    } else if (input.up) {
      const f = clamp(Math.abs(fwd) / K.MAX_SPEED, 0, 0.999);
      const curve = K.ACCEL_CURVE[Math.floor(f * 10)];
      fwd += K.ACCEL * curve * mul * (onGrass ? K.GRASS_ACCEL : 1) * dt;
    } else if (input.down) {
      if (fwd > 0) fwd -= K.BRAKE * dt;
      else fwd -= K.REVERSE_ACCEL * dt;
    } else {
      const fr = K.FRICTION * dt;
      if (fwd > 0) fwd = Math.max(0, fwd - fr);
      else fwd = Math.min(0, fwd + fr);
    }

    // Empuje del MINI-TURBO (además del motor), y cuenta atrás del boost.
    if (kart.mtBoost > 0) {
      if (!onGrass) fwd += K.MT_PUSH * dt;
      kart.mtBoost = Math.max(0, kart.mtBoost - dt);
    }

    // Límites: el tope de velocidad sube durante el mini-turbo.
    const topMul = (kart.mtBoost > 0 ? K.MT_SPEED_MUL : 1) * mul;
    if (onGrass) {
      if (fwd > K.GRASS_MAX) fwd = Math.max(K.GRASS_MAX, fwd - K.GRASS_DRAG * dt);
      else fwd = clamp(fwd, -K.MAX_REVERSE, K.GRASS_MAX);
    } else {
      fwd = clamp(fwd, -K.MAX_REVERSE, K.MAX_SPEED * topMul);
    }

    // 4) AGARRE: el derrape (lat) se disipa. Menos agarre a más velocidad -> patinas
    //    en curva rápida. Al DERRAPAR el agarre es muy bajo (deslizas de verdad).
    //    En grama el agarre es alto (barro): te arrastra.
    const slip = clamp(Math.abs(fwd) / K.MAX_SPEED, 0, 1);
    let gripRate = onGrass ? K.GRASS_GRIP : (K.GRIP - K.GRIP_SLIP * slip);
    if (kart.drifting) gripRate = K.DRIFT_GRIP;
    const grip = clamp(gripRate * dt, 0, 1);
    lat *= (1 - grip);

    // 5) Reconstruye la velocidad del mundo.
    kart.vx = hx * fwd - hy * lat;
    kart.vy = hy * fwd + hx * lat;
    kart.speed = fwd;

    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;

    resolveWalls(kart);

    // Progreso por longitud de arco a lo largo del centro (robusto en curvas).
    const s = SAMP[projectIndex(kart.x, kart.y)].s;
    if (kart.prevS === undefined || kart.prevS === null) kart.prevS = s;
    let d = s - kart.prevS;
    if (d > LEN / 2) d -= LEN; else if (d < -LEN / 2) d += LEN; // envoltura
    kart.prevS = s;
    if (Math.abs(d) < LEN * 0.25) kart.progress += d; // ignora saltos (teleport/muros)

    if (kart.progress >= TRACK.totalLaps * LEN) kart.finished = true;
  }

  function lapOf(kart) {
    const l = Math.floor(kart.progress / LEN) + 1;
    return clamp(l, 1, TRACK.totalLaps);
  }

  // Parrilla escalonada de 2 anchos, detrás de la meta (sobre el camino).
  function makeSpawn(index) {
    const p = SAMP[0];
    const col = index % 2;
    const row = Math.floor(index / 2);
    const back = 90 + row * 64;           // filas sucesivas hacia atrás de la meta
    const lane = col === 0 ? -46 : 46;    // dos carriles
    const x = p.x - p.tx * back + p.nx * lane;
    const y = p.y - p.ty * back + p.ny * lane;
    const angle = Math.atan2(p.ty, p.tx);
    // progress inicial negativo: cruzar la meta 3 veces = 3 vueltas exactas.
    return { x, y, angle, progress0: -back };
  }

  const CHARS = [
    { id: 'sparquis', name: 'Sparquis' },
    { id: 'chooowy', name: 'Chooowy' },
    { id: 'citrico', name: 'Citrico' },
    { id: 'vinnmonke', name: 'Vinnmonke' },
    { id: 'acepedox', name: 'Acepedox' },
    { id: 'negrito', name: 'Negrito' },
    { id: 'letrel', name: 'LETREL' },
    { id: 'sumamaesnuestra', name: 'sumamaesnuestra' },
    { id: 'haunted', name: 'Haunted' },
    { id: 'muesii', name: 'MuesIi' },
  ];
  function charName(id) { const c = CHARS.find((x) => x.id === id); return c ? c.name : 'Jugador'; }

  const ITEMS = {
    gun: { name: 'Metralletas', desc: 'Se montan a los lados y disparan al frente; ralentizan al que peguen' },
    missile: { name: 'Misil', desc: 'Proyectil tipo caparazón que hace trompo al impactar' },
    shield: { name: 'Escudo', desc: 'Burbuja que bloquea todo por unos segundos' },
    nitro: { name: 'Nitro', desc: 'Acelerón turbo' },
    oil: { name: 'Aceite', desc: 'Suelta una mancha detrás; quien la pisa hace trompo' },
    satellite: { name: 'Satélite', desc: 'Ataque orbital que cae sobre el 1er lugar y lo fulmina' },
    teleport: { name: 'Teleport', desc: 'Intercambia tu posición con uno de los 3 primeros' },
  };

  const api = {
    TAU, TRACK, K, CHARS, charName, ITEMS,
    clamp, normAngle,
    stepKart, resolveWalls, lapOf, makeSpawn,
    // pista
    SAMP, HALF, projectIndex, trackS,
    DT: 1 / 30,
    KART_R,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KartShared = api;
})(typeof window !== 'undefined' ? window : this);
