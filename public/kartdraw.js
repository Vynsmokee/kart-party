/*
 * Dibujo del kart para el render Modo-7 (billboard): usa sprites REALES del pack
 * "Tiny Cars" de Raymond Lobban (OpenGameArt, CC0). Cada color es una hoja de 8
 * frames (64x64) que muestran el coche girado en pasos de 45°, sobre fondo
 * magenta que recortamos a transparente al cargar.
 *
 * Como el coche se billboardea de cara a la cámara, elegimos el frame según el
 * rumbo del kart RELATIVO a la cámara (rel): así gira de verdad según hacia dónde
 * va respecto a cómo lo miras. No cambia la cámara ni el netcode.
 *
 * Sprites: public/assets/karts/<color>64.png (512x64 = 8 frames).
 */
(function (root) {
  const TAU = Math.PI * 2;
  const COLORS = ['black', 'blue', 'green', 'orange', 'purple', 'red', 'white', 'yellow'];

  // Color estable por personaje (para distinguirlos en pista).
  const CHAR_COLOR = {
    sparquis: 'red', chooowy: 'blue', citrico: 'yellow', vinnmonke: 'green',
    acepedox: 'black', negrito: 'orange', letrel: 'purple', sumamaesnuestra: 'white',
    haunted: 'green', muesii: 'orange',
  };
  function colorFor(charId) {
    if (CHAR_COLOR[charId]) return CHAR_COLOR[charId];
    let h = 0; const s = String(charId || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return COLORS[h % COLORS.length];
  }

  // Orden de los frames de la hoja según el "rumbo en pantalla" (bin de 45°):
  // bin 0=Este(der)→F5, 45=SE→F6, 90=Sur(hacia ti)→F7, 135=SO→F0, 180=Oeste(izq)→F1,
  // 225=NO→F2, 270=Norte(se aleja)→F3, 315=NE→F4.
  const FRAME_BY_BIN = [5, 6, 7, 0, 1, 2, 3, 4];
  // Si al probar ves izquierda/derecha cambiadas, pon REL_SIGN = -1.
  const REL_SIGN = 1;

  const FALLBACK = {
    black: '#2b2f3a', blue: '#2a6fc4', green: '#2fa84f', orange: '#e8822f',
    purple: '#8a4fd0', red: '#c43b35', white: '#dfe3ea', yellow: '#e8c838',
  };

  function makeKartDraw(ctx, helpers) {
    const roundRect = (helpers && helpers.roundRect) || null;
    const sheets = {}; // color -> { frames: [8 canvas] | null }

    // Recorta el magenta y parte la hoja en 8 frames (una vez por color).
    function sliceSheet(img) {
      const tmp = document.createElement('canvas');
      tmp.width = img.width; tmp.height = img.height;
      const tc = tmp.getContext('2d');
      tc.drawImage(img, 0, 0);
      let data;
      try { data = tc.getImageData(0, 0, tmp.width, tmp.height); }
      catch (e) { return null; } // por si el navegador marca el canvas como "tainted"
      const p = data.data;
      for (let i = 0; i < p.length; i += 4) {
        if (p[i] > 180 && p[i + 1] < 90 && p[i + 2] > 180) p[i + 3] = 0; // magenta → transparente
      }
      tc.putImageData(data, 0, 0);
      const fw = Math.round(img.width / 8), fh = img.height;
      const frames = [];
      for (let k = 0; k < 8; k++) {
        const cv = document.createElement('canvas');
        cv.width = fw; cv.height = fh;
        cv.getContext('2d').drawImage(tmp, k * fw, 0, fw, fh, 0, 0, fw, fh);
        frames.push(cv);
      }
      return frames;
    }

    function ensure(color) {
      let o = sheets[color];
      if (o) return o;
      o = { frames: null };
      sheets[color] = o;
      const img = new Image();
      img.onload = () => { o.frames = sliceSheet(img); };
      img.src = 'assets/karts/' + color + '64.png';
      return o;
    }

    // rel = rumbo del kart menos la dirección de la cámara (−π..π).
    // rel 0 = se aleja; ±π = viene de frente; +π/2 = de tu lado derecho.
    function pickFrame(rel) {
      const alpha = REL_SIGN * rel - Math.PI / 2;      // rumbo en pantalla
      let bin = Math.round(alpha / (Math.PI / 4));
      bin = ((bin % 8) + 8) % 8;
      return FRAME_BY_BIN[bin];
    }

    function drawKart(pr, charId, name, isMe, frame, flags, lean, rel) {
      flags = flags || {};
      rel = rel || 0;
      const s = pr.scale, bx = pr.sx, by = pr.sy;
      const w = s * 36, h = w;        // frame cuadrado
      const ANCHOR = 0.80;            // fracción del sprite por encima del punto de contacto
      const color = colorFor(charId);
      const sh = ensure(color);
      const fr = sh.frames ? sh.frames[pickFrame(rel)] : null;

      // Llamas de nitro (detrás del kart, hacia abajo en pantalla)
      if (flags.boost) {
        const fl = frame ? 1 : 0.72;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath(); ctx.ellipse(bx, by + s * 3, s * 7 * fl, s * 11 * fl, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ff7b00';
        ctx.beginPath(); ctx.ellipse(bx, by + s * 1, s * 4 * fl, s * 7 * fl, 0, 0, TAU); ctx.fill();
      }

      // Metralletas (indicador a los lados)
      if (flags.gun && roundRect) {
        ctx.fillStyle = '#8d99ae';
        roundRect(ctx, bx - w * 0.5, by - h * 0.5, s * 4, s * 7, s); ctx.fill();
        roundRect(ctx, bx + w * 0.5 - s * 4, by - h * 0.5, s * 4, s * 7, s); ctx.fill();
      }

      // El coche (frame elegido, con leve inclinación al girar)
      ctx.save();
      ctx.translate(bx, by);
      if (lean) ctx.rotate(lean * 0.1);
      if (fr) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(fr, -w / 2, -h * ANCHOR, w, h);
      } else {
        // Respaldo mientras cargan los PNG
        ctx.fillStyle = FALLBACK[color] || '#ccc';
        if (roundRect) { roundRect(ctx, -w * 0.3, -h * 0.58, w * 0.6, h * 0.5, 7); ctx.fill(); }
        else ctx.fillRect(-w * 0.3, -h * 0.58, w * 0.6, h * 0.5);
      }
      ctx.restore();

      const topY = by - h * ANCHOR;

      // Escudo
      if (flags.shield) {
        ctx.strokeStyle = 'rgba(120,200,255,0.9)'; ctx.lineWidth = s * 1.5;
        ctx.fillStyle = 'rgba(120,200,255,0.16)';
        ctx.beginPath(); ctx.ellipse(bx, by - h * 0.35, w * 0.6, h * 0.58, 0, 0, TAU); ctx.fill(); ctx.stroke();
      }

      // Estrellas de aturdido
      if (flags.stun) {
        ctx.fillStyle = '#ffe066'; ctx.font = `${Math.round(Math.max(8, s * 8))}px serif`; ctx.textAlign = 'center';
        const a = performance.now() / 120;
        for (let i = 0; i < 3; i++) { const aa = a + i * 2.1; ctx.fillText('✦', bx + Math.cos(aa) * w * 0.4, topY + s * 2 + Math.sin(aa) * s * 2); }
      }

      // Nombre
      if (s > 1.0) {
        const fs = Math.round(Math.min(16, 7 + s * 2));
        ctx.font = `${fs}px Fredoka, sans-serif`;
        ctx.textAlign = 'center';
        const ny = topY - (flags.shield ? s * 7 : s * 2);
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.strokeText(name, bx, ny);
        ctx.fillStyle = isMe ? '#9be7ff' : '#fff';
        ctx.fillText(name, bx, ny);
      }
    }

    return { drawKart };
  }

  root.KartDraw = { makeKartDraw, colorFor };
})(typeof window !== 'undefined' ? window : this);
