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
    ACCEL: 330, BRAKE: 460, REVERSE_ACCEL: 210, FRICTION: 300,
    MAX_SPEED: 270, MAX_REVERSE: 115, TURN: 3.1, WALL_BOUNCE: 0.35,
    // Agarre lateral: cuánto se disipa el derrape por segundo. Alto = el kart va
    // justo a donde apunta (poco patina). GRIP_SLIP le resta agarre a alta
    // velocidad, así en recta agarra y en curva rápida DERRAPA un poco (estilo MK).
    GRIP: 26, GRIP_SLIP: 14,
    // Rebote en choque kart-kart (0 = se quedan pegados, 1 = rebote elástico).
    REST: 0.12,
  };

  // Empuja el kart dentro de la pista si se aleja más de HALF del centro.
  // Importante: solo frena la componente de velocidad HACIA el muro y conserva el
  // deslizamiento paralelo, para que no te clave en la pared (antes speed*=0.35 cada
  // frame te dejaba atascado al rozar una curva).
  function resolveWalls(kart) {
    const p = SAMP[projectIndex(kart.x, kart.y)];
    const dx = kart.x - p.x, dy = kart.y - p.y;
    const lat = dx * p.nx + dy * p.ny;   // distancia lateral (con signo)
    const along = dx * p.tx + dy * p.ty; // avance a lo largo del tramo
    if (Math.abs(lat) > HALF) {
      const sign = lat < 0 ? -1 : 1;
      kart.x = p.x + p.tx * along + p.nx * HALF * sign;
      kart.y = p.y + p.ty * along + p.ny * HALF * sign;
      const outx = p.nx * sign, outy = p.ny * sign; // dirección hacia el muro
      if (kart.vx !== undefined) {
        // Quita la parte de la velocidad que entra en el muro (resbalas a lo largo)
        // y deja un pelín de rebote. Así no te clavas: conservas el avance paralelo.
        const vn = kart.vx * outx + kart.vy * outy;
        if (vn > 0) {
          kart.vx -= outx * vn * (1 + K.WALL_BOUNCE);
          kart.vy -= outy * vn * (1 + K.WALL_BOUNCE);
          kart.speed = kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
        }
      } else {
        const into = Math.cos(kart.angle) * outx + Math.sin(kart.angle) * outy;
        if (into > 0) kart.speed *= (1 - 0.6 * into);
      }
    }
  }

  // Un paso de simulación (dt fijo). Muta el kart. input = {up,down,left,right}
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

    // Descompone la velocidad en ADELANTE (fwd) y LATERAL (lat) según el rumbo.
    const hx = Math.cos(kart.angle), hy = Math.sin(kart.angle);
    let fwd = kart.vx * hx + kart.vy * hy;
    let lat = -kart.vx * hy + kart.vy * hx;

    let steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    if (kart.stunned) {
      steer = 0;
      fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), K.FRICTION * 2.4 * dt);
    } else if (input.up) {
      fwd += K.ACCEL * mul * dt;
    } else if (input.down) {
      if (fwd > 0) fwd -= K.BRAKE * dt;
      else fwd -= K.REVERSE_ACCEL * dt;
    } else {
      const fr = K.FRICTION * dt;
      if (fwd > 0) fwd = Math.max(0, fwd - fr);
      else fwd = Math.min(0, fwd + fr);
    }
    fwd = clamp(fwd, -K.MAX_REVERSE, K.MAX_SPEED * mul);

    // Dirección (escala con la velocidad; giro mínimo aunque estés casi parado).
    let turnScale = clamp(fwd / 120, -1, 1);
    if (steer !== 0 && Math.abs(turnScale) < 0.5) {
      turnScale = 0.5 * (fwd < -1 ? -1 : 1);
    }
    kart.angle += steer * K.TURN * turnScale * dt;
    kart.angle = normAngle(kart.angle);

    // AGARRE: el derrape (lat) se disipa. A más velocidad, menos agarre -> en curva
    // rápida el morro apunta antes que la trayectoria y patinas un poco (como MK64).
    const slip = clamp(Math.abs(fwd) / K.MAX_SPEED, 0, 1);
    const grip = clamp((K.GRIP - K.GRIP_SLIP * slip) * dt, 0, 1);
    lat *= (1 - grip);

    // Reconstruye la velocidad con el NUEVO rumbo.
    const hx2 = Math.cos(kart.angle), hy2 = Math.sin(kart.angle);
    kart.vx = hx2 * fwd - hy2 * lat;
    kart.vy = hy2 * fwd + hx2 * lat;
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
    KART_R: 18,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KartShared = api;
})(typeof window !== 'undefined' ? window : this);
