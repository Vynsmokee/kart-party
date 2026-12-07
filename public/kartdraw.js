/*
 * Dibujo del kart — vista CENITAL (top-down) con sprites reales (Kenney Racing Pack, CC0).
 * El render del juego es una cámara cenital que sigue al jugador; aquí solo dibujamos
 * cada kart en coordenadas de MUNDO (el ctx ya trae aplicada la transformación de cámara),
 * rotado según su rumbo. Como el sprite es una foto desde arriba, rotarlo es correcto
 * desde cualquier ángulo (se acabó el "se ve igual desde todos lados").
 *
 * Sprites: public/assets/karts/<color>.png — morro apuntando hacia ARRIBA (−Y).
 * Dimensiones nativas ~70x121.
 */
(function (root) {
  const COLORS = ['red', 'blue', 'green', 'yellow', 'black'];

  // Asigna un color estable a cada personaje (así se distinguen en pista).
  const CHAR_COLOR = {
    sparquis: 'red', chooowy: 'blue', citrico: 'yellow', vinnmonke: 'green',
    acepedox: 'black', negrito: 'blue', letrel: 'green', sumamaesnuestra: 'yellow',
    haunted: 'black', muesii: 'red',
  };
  function colorFor(charId) {
    if (CHAR_COLOR[charId]) return CHAR_COLOR[charId];
    let h = 0; const s = String(charId || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return COLORS[h % COLORS.length];
  }

  function makeKartDraw(ctx, helpers) {
    helpers = helpers || {};
    const KART_W = 48;                 // ancho del kart en unidades de mundo
    const RATIO = 121 / 70;            // alto/ancho del sprite nativo
    const KART_H = KART_W * RATIO;     // ~83

    // Carga de sprites (asíncrona). Mientras cargan, se dibuja un kart de respaldo.
    const imgs = {};
    COLORS.forEach((c) => {
      const im = new Image();
      im.src = 'assets/karts/' + c + '.png';
      imgs[c] = im;
    });

    const FALLBACK = { red: '#e8463f', blue: '#2a7fc4', green: '#2fb45a', yellow: '#f2c438', black: '#3a3f4b' };
    function ready(c) { const im = imgs[c]; return im && im.complete && im.naturalWidth > 0; }

    // Kart de respaldo (si el PNG aún no cargó): cuerpo redondeado del color.
    function drawFallback(color) {
      const w = KART_W, h = KART_H, r = w * 0.28;
      ctx.fillStyle = color;
      if (helpers.roundRect) { helpers.roundRect(ctx, -w / 2, -h / 2, w, h, r); ctx.fill(); }
      else { ctx.fillRect(-w / 2, -h / 2, w, h); }
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(-w * 0.32, -h * 0.12, w * 0.64, h * 0.24); // "parabrisas"
    }

    // x,y,angle en mundo. flags = {gun,shield,boost,stun}. El ctx ya está en espacio-mundo.
    function drawKart(x, y, angle, charId, name, isMe, flags) {
      flags = flags || {};
      const color = colorFor(charId);
      const t = performance.now() / 1000;

      ctx.save();
      ctx.translate(x, y);

      // Sombra proyectada en el suelo (fija debajo, no rota con el coche)
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(2, 3, KART_W * 0.5, KART_H * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      // Aro de "soy yo" bajo el coche
      if (isMe) {
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, KART_W * 0.62, KART_W * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // --- Todo lo que rota con el rumbo ---
      ctx.save();
      ctx.rotate(angle + Math.PI / 2); // sprite apunta a −Y; lo alineamos al rumbo

      // Llamas de turbo detrás (la cola está en +Y local)
      if (flags.boost) {
        const fl = 1 + 0.3 * Math.sin(t * 40);
        const by = KART_H * 0.5;
        const grad = ctx.createLinearGradient(0, by, 0, by + KART_H * 0.5 * fl);
        grad.addColorStop(0, 'rgba(255,240,150,0.95)');
        grad.addColorStop(0.5, 'rgba(255,140,40,0.8)');
        grad.addColorStop(1, 'rgba(255,60,20,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-KART_W * 0.26, by);
        ctx.lineTo(KART_W * 0.26, by);
        ctx.lineTo(0, by + KART_H * 0.55 * fl);
        ctx.closePath();
        ctx.fill();
      }

      // Metralletas montadas a los lados, apuntando al frente (−Y local)
      if (flags.gun) {
        ctx.fillStyle = '#2b2f3a';
        const gw = KART_W * 0.12, gh = KART_H * 0.34;
        ctx.fillRect(-KART_W * 0.52 - gw / 2, -gh, gw, gh);
        ctx.fillRect(KART_W * 0.52 - gw / 2, -gh, gw, gh);
      }

      // El sprite (o respaldo)
      if (ready(color)) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(imgs[color], -KART_W / 2, -KART_H / 2, KART_W, KART_H);
      } else {
        drawFallback(FALLBACK[color] || '#ccc');
      }
      ctx.restore(); // fin de lo rotado

      // Escudo: burbuja alrededor (no rota)
      if (flags.shield) {
        const r = KART_W * 0.95 + Math.sin(t * 6) * 2;
        ctx.strokeStyle = 'rgba(120,200,255,0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(120,200,255,0.14)';
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      }

      // Aturdido: estrellitas girando encima
      if (flags.stun) {
        const n = 3, rr = KART_W * 0.7;
        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 14px Fredoka, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (let i = 0; i < n; i++) {
          const a = t * 6 + (i * Math.PI * 2) / n;
          const sx = Math.cos(a) * rr, sy = -KART_H * 0.45 + Math.sin(a) * 4;
          ctx.fillText('★', sx, sy);
        }
      }

      ctx.restore();

      // Nombre (en mundo, siempre derecho, sin rotar)
      if (name) {
        ctx.save();
        ctx.translate(x, y - KART_H * 0.72);
        ctx.font = 'bold 15px Fredoka, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.strokeText(name, 0, 0);
        ctx.fillStyle = isMe ? '#fff3bf' : '#fff';
        ctx.fillText(name, 0, 0);
        ctx.restore();
      }
    }

    return { drawKart, colorFor, KART_W, KART_H };
  }

  root.KartDraw = { makeKartDraw, colorFor };
})(typeof window !== 'undefined' ? window : this);
