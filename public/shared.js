/*
 * Física y pista COMPARTIDAS entre servidor (autoritativo) y cliente (predicción).
 * Mismo código en ambos lados => la predicción del cliente coincide con el servidor.
 * Funciona en Node (module.exports) y en el navegador (window.KartShared).
 */
(function (root) {
  const TAU = Math.PI * 2;

  // Mundo y pista ovalada (anillo entre elipse exterior e interior)
  // Pista grande: el perímetro es ~2x el original, así que cada vuelta dura el doble.
  const TRACK = {
    W: 2880,
    H: 1800,
    cx: 1440,
    cy: 900,
    rxOut: 1280,
    ryOut: 760,
    rxIn: 820,
    ryIn: 400,
    totalLaps: 3,
    // Línea de meta arriba al centro (decorativa; la lógica usa el ángulo acumulado)
    finishX: 1440,
  };

  // Constantes de kart (arcade)
  const K = {
    ACCEL: 430,
    BRAKE: 520,
    REVERSE_ACCEL: 260,
    FRICTION: 300,
    MAX_SPEED: 365,
    MAX_REVERSE: 150,
    TURN: 3.1, // rad/s a velocidad de giro plena
    WALL_BOUNCE: 0.35, // cuánta velocidad se conserva al chocar con muro
  };

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function normAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
  }

  function ellipseNorm(x, y, rx, ry) {
    const dx = (x - TRACK.cx) / rx;
    const dy = (y - TRACK.cy) / ry;
    return dx * dx + dy * dy;
  }

  // Empuja el kart dentro del anillo si se sale (muros exterior e interior)
  function resolveWalls(kart) {
    // Muro exterior
    let n = ellipseNorm(kart.x, kart.y, TRACK.rxOut, TRACK.ryOut);
    if (n > 1) {
      const f = (1 / Math.sqrt(n)) * 0.998;
      kart.x = TRACK.cx + (kart.x - TRACK.cx) * f;
      kart.y = TRACK.cy + (kart.y - TRACK.cy) * f;
      kart.speed *= K.WALL_BOUNCE;
    }
    // Muro interior (infield)
    n = ellipseNorm(kart.x, kart.y, TRACK.rxIn, TRACK.ryIn);
    if (n < 1) {
      const f = (1 / Math.sqrt(n)) * 1.002;
      kart.x = TRACK.cx + (kart.x - TRACK.cx) * f;
      kart.y = TRACK.cy + (kart.y - TRACK.cy) * f;
      kart.speed *= K.WALL_BOUNCE;
    }
  }

  // Un paso de simulación (dt fijo). Muta el kart. input = {up,down,left,right}
  // Efectos: kart.speedMul (multiplicador de velocidad), kart.stunned (sin control).
  function stepKart(kart, input, dt) {
    if (kart.finished) {
      // Al cruzar meta, frena suave y no cuenta progreso
      kart.speed -= Math.sign(kart.speed) * Math.min(Math.abs(kart.speed), K.FRICTION * 1.5 * dt);
      kart.x += Math.cos(kart.angle) * kart.speed * dt;
      kart.y += Math.sin(kart.angle) * kart.speed * dt;
      resolveWalls(kart);
      return;
    }

    const mul = kart.speedMul || 1;

    // Acelerador / freno-reversa (aturdido = sin control y frena fuerte)
    if (kart.stunned) {
      input = { up: false, down: false, left: false, right: false };
      kart.speed -= Math.sign(kart.speed) * Math.min(Math.abs(kart.speed), K.FRICTION * 2.4 * dt);
    } else if (input.up) {
      kart.speed += K.ACCEL * mul * dt;
    } else if (input.down) {
      if (kart.speed > 0) kart.speed -= K.BRAKE * dt;
      else kart.speed -= K.REVERSE_ACCEL * dt;
    } else {
      const fr = K.FRICTION * dt;
      if (kart.speed > 0) kart.speed = Math.max(0, kart.speed - fr);
      else kart.speed = Math.min(0, kart.speed + fr);
    }
    kart.speed = clamp(kart.speed, -K.MAX_REVERSE, K.MAX_SPEED * mul);

    // Dirección (escala con la velocidad; se invierte en reversa).
    // Damos un giro mínimo aunque estés casi parado: así puedes re-orientarte y
    // salir si un choque te deja atascado (antes, con velocidad ~0 el volante no
    // respondía y el kart quedaba "queriendo voltear pero sin poder").
    const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    let turnScale = clamp(kart.speed / 120, -1, 1);
    if (steer !== 0 && Math.abs(turnScale) < 0.5) {
      turnScale = 0.5 * (kart.speed < -1 ? -1 : 1);
    }
    kart.angle += steer * K.TURN * turnScale * dt;
    kart.angle = normAngle(kart.angle);

    // Integración
    kart.x += Math.cos(kart.angle) * kart.speed * dt;
    kart.y += Math.sin(kart.angle) * kart.speed * dt;

    resolveWalls(kart);

    // Progreso por ángulo acumulado alrededor del centro (robusto para vueltas)
    const ang = Math.atan2(kart.y - TRACK.cy, kart.x - TRACK.cx);
    if (kart.prevAng === undefined || kart.prevAng === null) {
      kart.prevAng = ang;
    }
    const delta = normAngle(ang - kart.prevAng);
    kart.prevAng = ang;
    // Ignora saltos imposibles (teleport por muros)
    if (Math.abs(delta) < 1.2) kart.progress += delta;

    if (kart.progress >= TRACK.totalLaps * TAU) {
      kart.finished = true;
    }
  }

  function lapOf(kart) {
    const l = Math.floor(kart.progress / TAU) + 1;
    return clamp(l, 1, TRACK.totalLaps);
  }

  function makeSpawn(index) {
    // Parrilla escalonada de 2 anchos (estilo Mario Kart), hacia atrás desde la meta.
    // Se ancla al óvalo para adaptarse al tamaño de la pista. Separación amplia
    // (46 en X entre filas, 60 en Y entre carriles) para que no se solapen ni se
    // atasquen al arrancar: cada kart mide ~28 de diámetro de colisión.
    const col = index % 2;                // 0 = carril de dentro, 1 = de fuera
    const row = Math.floor(index / 2);
    const bandMid = TRACK.cy - (TRACK.ryOut + TRACK.ryIn) / 2; // centro del anillo arriba
    const x = TRACK.cx - 50 - row * 46;   // filas sucesivas, más atrás de la meta
    const y = bandMid + (col === 0 ? -30 : 30);
    return { x, y, angle: 0 };
  }

  // Lista mínima de personajes (id + nombre) para el servidor.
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
  function charName(id) {
    const c = CHARS.find((x) => x.id === id);
    return c ? c.name : 'Jugador';
  }

  // Objetos / armas (creativos, no de Mario Kart). Los iconos se dibujan como SVG
  // en el cliente (ver itemSVG en game.js); aquí solo nombre y descripción.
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
    TAU,
    TRACK,
    K,
    CHARS,
    charName,
    ITEMS,
    clamp,
    normAngle,
    ellipseNorm,
    stepKart,
    resolveWalls,
    lapOf,
    makeSpawn,
    DT: 1 / 30,
    // Radio de colisión del kart (hitbox circular). ~ coincide con el ancho/largo
    // visible del sprite para que no se vean solaparse. Lo usan servidor y cliente.
    KART_R: 16,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.KartShared = api;
  }
})(typeof window !== 'undefined' ? window : this);
