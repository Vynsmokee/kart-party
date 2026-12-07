/*
 * Dibujo del kart con VISTAS MULTI-ÁNGULO (estilo Mario Kart / Super Mario Kart):
 * un único kart genérico igual para todos, pre-renderizado desde 5 vistas
 * (espaldas, 3/4 trasera, lado, 3/4 delantera, frente). Con el espejo cubren
 * 8 orientaciones. Según el ángulo del kart respecto a la cámara se elige la
 * vista; así el kart gira de verdad conforme cambia su rumbo respecto a la
 * cámara (incluido el propio al girar, con un pequeño sesgo según el volante).
 */
(function (root) {
  const TAU = Math.PI * 2;

  // Paleta del kart genérico (mismo para todos los jugadores)
  const BODY = '#e8463f', BODY_L = '#ff7f72', BODY_D = '#b0302a', EDGE = '#7d1f1b';
  const TIRE = '#161219', TIRE_D = '#2a2531', RIM = '#d9dde6', RIM2 = '#9298a8';
  const HELM = '#2f90d8', HELM_L = '#8fd4ff', HELM_D = '#15659f';
  const VISOR = '#101722', SKIN = '#eab98f', METAL = '#cfd3db';
  const SEAT = '#241c2a', SUIT = '#2c3550', TAIL = '#ff5a4d', HEADL = '#fff3bf';

  // Lienzo interno de cada vista. La "huella" (contacto con el suelo) está en
  // (CX, GND); al pintar se ancla ahí la posición del kart en pantalla.
  const CW = 132, CH = 108, CX = 66, GND = 98;

  function makeKartDraw(ctx, helpers) {
    const { roundRect } = helpers;
    let views = null; // vistas ya pre-renderizadas

    // Rueda de pie (vista trasera/delantera): neumático + llanta.
    function wheel(c, x, yb, w, h) {
      c.fillStyle = TIRE; roundRect(c, x - w / 2, yb - h, w, h, w * 0.46); c.fill();
      c.fillStyle = TIRE_D; roundRect(c, x - w / 2, yb - h, w * 0.5, h, w * 0.32); c.fill();
      c.fillStyle = RIM; c.beginPath(); c.ellipse(x, yb - h * 0.5, w * 0.27, h * 0.22, 0, 0, TAU); c.fill();
      c.fillStyle = RIM2; c.beginPath(); c.ellipse(x, yb - h * 0.5, w * 0.13, h * 0.11, 0, 0, TAU); c.fill();
    }
    function shadow(c) {
      c.fillStyle = 'rgba(0,0,0,0.33)';
      c.beginPath(); c.ellipse(CX, GND + 2, 42, 11, 0, 0, TAU); c.fill();
    }
    // facing: 0 = nuca, 1 = cara, 2 = perfil (mira a la derecha)
    function helmet(c, x, y, r, facing) {
      c.fillStyle = HELM; c.beginPath(); c.ellipse(x, y, r, r * 1.02, 0, 0, TAU); c.fill();
      c.fillStyle = HELM_L; c.beginPath(); c.ellipse(x - r * 0.32, y - r * 0.42, r * 0.34, r * 0.26, 0, 0, TAU); c.fill();
      if (facing === 1) {
        c.fillStyle = VISOR; roundRect(c, x - r * 0.82, y - r * 0.12, r * 1.64, r * 0.6, r * 0.3); c.fill();
        c.fillStyle = SKIN; roundRect(c, x - r * 0.5, y + r * 0.52, r, r * 0.44, r * 0.22); c.fill();
      } else if (facing === 2) {
        c.fillStyle = VISOR; roundRect(c, x + r * 0.12, y - r * 0.18, r * 0.9, r * 0.52, r * 0.26); c.fill();
      } else {
        c.fillStyle = HELM_D; roundRect(c, x - r, y + r * 0.12, r * 2, r * 0.56, r * 0.3); c.fill();
      }
    }
    function bodyGrad(c) {
      const g = c.createLinearGradient(0, 44, 0, 86);
      g.addColorStop(0, BODY_L); g.addColorStop(0.55, BODY); g.addColorStop(1, BODY_D);
      return g;
    }

    // --- ESPALDAS (se aleja) ---
    function drawBack(c) {
      shadow(c);
      wheel(c, 27, 97, 26, 42); wheel(c, 105, 97, 26, 42);
      c.fillStyle = '#17131d'; roundRect(c, 24, 76, 84, 14, 6); c.fill();
      c.fillStyle = bodyGrad(c);
      c.beginPath();
      c.moveTo(38, 48); c.lineTo(94, 48);
      c.quadraticCurveTo(106, 60, 101, 80);
      c.quadraticCurveTo(66, 88, 31, 80);
      c.quadraticCurveTo(26, 60, 38, 48); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = EDGE; c.stroke();
      c.fillStyle = TAIL; roundRect(c, 33, 64, 11, 8, 2); c.fill(); roundRect(c, 88, 64, 11, 8, 2); c.fill();
      c.fillStyle = SEAT; roundRect(c, 48, 42, 36, 30, 10); c.fill();
      c.fillStyle = SUIT; roundRect(c, 50, 44, 32, 16, 7); c.fill();
      helmet(c, 66, 37, 15, 0);
      c.fillStyle = METAL; roundRect(c, 36, 28, 5, 16, 2); c.fill(); roundRect(c, 91, 28, 5, 16, 2); c.fill();
    }

    // --- 3/4 TRASERA (se aleja, girado): espalda + un costado ---
    function drawBack3q(c) {
      shadow(c);
      wheel(c, 40, 95, 20, 32);
      wheel(c, 102, 97, 26, 42);
      wheel(c, 90, 62, 16, 26);
      c.fillStyle = '#17131d'; roundRect(c, 36, 76, 70, 13, 6); c.fill();
      c.fillStyle = bodyGrad(c);
      c.beginPath();
      c.moveTo(40, 48); c.lineTo(82, 46);
      c.quadraticCurveTo(98, 60, 94, 80);
      c.quadraticCurveTo(64, 88, 34, 80);
      c.quadraticCurveTo(30, 60, 40, 48); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = EDGE; c.stroke();
      c.fillStyle = BODY_D;
      c.beginPath(); c.moveTo(82, 46); c.lineTo(96, 56); c.lineTo(98, 78); c.quadraticCurveTo(96, 82, 94, 80); c.closePath(); c.fill();
      c.fillStyle = TAIL; roundRect(c, 36, 64, 10, 7, 2); c.fill();
      c.fillStyle = SEAT; roundRect(c, 46, 42, 32, 28, 9); c.fill();
      c.fillStyle = SUIT; roundRect(c, 48, 44, 28, 15, 7); c.fill();
      helmet(c, 62, 37, 14, 0);
      c.fillStyle = METAL; roundRect(c, 40, 28, 5, 14, 2); c.fill();
    }

    // --- LADO (te cruza), mirando a la derecha ---
    function drawSide(c) {
      shadow(c);
      wheel(c, 36, 97, 30, 38); wheel(c, 100, 97, 30, 38);
      const g = c.createLinearGradient(20, 0, 112, 0);
      g.addColorStop(0, BODY_D); g.addColorStop(0.5, BODY); g.addColorStop(1, BODY_L);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(22, 80);
      c.lineTo(28, 66);
      c.quadraticCurveTo(40, 58, 54, 58);
      c.lineTo(62, 50); c.lineTo(74, 50);
      c.quadraticCurveTo(98, 54, 112, 72);
      c.lineTo(112, 80); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = EDGE; c.stroke();
      c.fillStyle = BODY_D; roundRect(c, 44, 68, 44, 12, 5); c.fill();
      c.fillStyle = '#17131d'; roundRect(c, 24, 54, 4, 16, 1); c.fill();
      c.fillStyle = '#2a2630'; roundRect(c, 20, 52, 13, 5, 2); c.fill();
      c.fillStyle = HEADL; c.beginPath(); c.ellipse(108, 71, 4, 5, 0, 0, TAU); c.fill();
      c.fillStyle = SUIT; roundRect(c, 56, 48, 16, 16, 6); c.fill();
      c.strokeStyle = SUIT; c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(66, 54); c.lineTo(80, 62); c.stroke();
      helmet(c, 64, 44, 13, 2);
    }

    // --- 3/4 DELANTERA (viene hacia ti, girado): frente + un costado ---
    function drawFront3q(c) {
      shadow(c);
      wheel(c, 42, 95, 20, 32);
      wheel(c, 102, 97, 24, 40);
      c.fillStyle = '#17131d'; roundRect(c, 38, 80, 68, 12, 6); c.fill();
      c.fillStyle = bodyGrad(c);
      c.beginPath();
      c.moveTo(40, 50); c.lineTo(82, 48);
      c.quadraticCurveTo(96, 62, 92, 84);
      c.quadraticCurveTo(62, 90, 34, 84);
      c.quadraticCurveTo(30, 62, 40, 50); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = EDGE; c.stroke();
      c.fillStyle = BODY_D;
      c.beginPath(); c.moveTo(82, 48); c.lineTo(96, 58); c.lineTo(98, 82); c.quadraticCurveTo(96, 86, 92, 84); c.closePath(); c.fill();
      c.fillStyle = HEADL; c.beginPath(); c.ellipse(42, 64, 6, 5, 0, 0, TAU); c.fill();
      c.fillStyle = '#f3f0f7'; c.beginPath(); c.ellipse(60, 75, 9, 8, 0, 0, TAU); c.fill();
      helmet(c, 60, 40, 14, 1);
      c.fillStyle = SUIT; roundRect(c, 48, 51, 26, 10, 5); c.fill();
    }

    // --- FRENTE (viene hacia ti) ---
    function drawFront(c) {
      shadow(c);
      wheel(c, 29, 97, 24, 40); wheel(c, 103, 97, 24, 40);
      c.fillStyle = '#17131d'; roundRect(c, 26, 80, 80, 13, 6); c.fill();
      c.fillStyle = bodyGrad(c);
      c.beginPath();
      c.moveTo(40, 50); c.lineTo(92, 50);
      c.quadraticCurveTo(102, 62, 98, 84);
      c.quadraticCurveTo(66, 90, 34, 84);
      c.quadraticCurveTo(30, 62, 40, 50); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = EDGE; c.stroke();
      c.fillStyle = HEADL;
      c.beginPath(); c.ellipse(42, 64, 6, 5, 0, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(90, 64, 6, 5, 0, 0, TAU); c.fill();
      c.fillStyle = '#f3f0f7'; c.beginPath(); c.ellipse(66, 76, 10, 9, 0, 0, TAU); c.fill();
      c.fillStyle = BODY_D; c.font = 'bold 11px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('1', 66, 77); c.textBaseline = 'alphabetic';
      helmet(c, 66, 40, 15, 1);
      c.fillStyle = SUIT; roundRect(c, 52, 51, 28, 10, 5); c.fill();
    }

    function buildViews() {
      const mk = (drawer) => {
        const cv = document.createElement('canvas');
        cv.width = CW; cv.height = CH;
        drawer(cv.getContext('2d'));
        return cv;
      };
      views = [mk(drawBack), mk(drawBack3q), mk(drawSide), mk(drawFront3q), mk(drawFront)];
    }

    // rel = ángulo del kart menos la dirección de la cámara (−π..π):
    // 0 = se aleja (espaldas), ±π = viene de frente, ±π/2 = de lado.
    // 5 vistas en tramos de 45°; el signo de rel refleja en espejo el costado.
    function pickView(rel) {
      const a = Math.abs(rel);
      if (a < 0.39) return { cv: views[0], flip: false };           // espaldas
      if (a < 1.18) return { cv: views[1], flip: rel < 0 };         // 3/4 trasera
      if (a < 1.96) return { cv: views[2], flip: rel < 0 };         // lado
      if (a < 2.75) return { cv: views[3], flip: rel < 0 };         // 3/4 delantera
      return { cv: views[4], flip: false };                          // frente
    }

    function drawKart(pr, charId, name, isMe, frame, flags, lean, rel) {
      if (!views) buildViews();
      flags = flags || {};
      rel = rel || 0;
      const s = pr.scale, bx = pr.sx, by = pr.sy;
      const w = s * 46, f = w / CW, h = CH * f;
      const { cv, flip } = pickView(rel);

      // Llamas de nitro (detrás del kart)
      if (flags.boost) {
        const fr = frame ? 1 : 0.72;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath(); ctx.ellipse(bx, by + s * 3, s * 7 * fr, s * 11 * fr, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ff7b00';
        ctx.beginPath(); ctx.ellipse(bx, by + s * 1, s * 4 * fr, s * 7 * fr, 0, 0, TAU); ctx.fill();
      }

      // Metralletas (indicador simple a los lados)
      if (flags.gun) {
        ctx.fillStyle = '#8d99ae';
        roundRect(ctx, bx - w * 0.52, by - h * 0.55, s * 4, s * 7, s); ctx.fill();
        roundRect(ctx, bx + w * 0.52 - s * 4, by - h * 0.55, s * 4, s * 7, s); ctx.fill();
      }

      // Kart (vista elegida, con ligera inclinación al girar)
      ctx.save();
      ctx.translate(bx, by);
      if (lean) ctx.rotate(lean * 0.12);
      if (flip) ctx.scale(-1, 1);
      ctx.drawImage(cv, -w / 2, -GND * f, w, h);
      ctx.restore();

      const topY = by - GND * f;

      // Escudo
      if (flags.shield) {
        ctx.strokeStyle = 'rgba(120,200,255,0.9)'; ctx.lineWidth = s * 1.5;
        ctx.fillStyle = 'rgba(120,200,255,0.16)';
        ctx.beginPath(); ctx.ellipse(bx, by - h * 0.35, w * 0.62, h * 0.6, 0, 0, TAU); ctx.fill(); ctx.stroke();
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

  root.KartDraw = { makeKartDraw };
})(typeof window !== 'undefined' ? window : this);
