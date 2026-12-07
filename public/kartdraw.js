/*
 * Dibujo del kart con VISTAS MULTI-ÁNGULO (estilo Mario Kart / Super Mario Kart):
 * un único kart genérico igual para todos, pre-renderizado desde 5 vistas
 * (espaldas, 3/4 trasera, lado, 3/4 delantera, frente). Con el espejo cubren
 * 8 orientaciones. Según el ángulo del kart respecto a la cámara se elige la
 * vista; así el kart ya NO se ve igual desde todos los ángulos: gira de verdad
 * conforme cambia su rumbo respecto a la cámara.
 */
(function (root) {
  const TAU = Math.PI * 2;

  // Paleta del kart genérico (mismo para todos los jugadores)
  const BODY = '#e24b4a', BODY_D = '#a32d2d', BODY_L = '#f3908f';
  const TIRE = '#17141d', TIRE_D = '#2b2833', HUB = '#c9cdd6';
  const HELM = '#3a9bd6', HELM_L = '#8ad7ff', HELM_D = '#1b6f99';
  const VISOR = '#141b2a', SKIN = '#e3ad86', METAL = '#cfd3db';

  // Lienzo interno de cada vista. La "huella" (contacto con el suelo) está en
  // (CX, GND); al pintar se ancla ahí la posición del kart en pantalla.
  const CW = 132, CH = 108, CX = 66, GND = 98;

  function makeKartDraw(ctx, helpers) {
    const { roundRect } = helpers;
    let views = null; // [espaldas, lado, frente] ya pre-renderizadas

    function tire(c, x, yTop, w, h) {
      c.fillStyle = TIRE; roundRect(c, x - w / 2, yTop, w, h, w * 0.42); c.fill();
      c.fillStyle = TIRE_D; roundRect(c, x - w / 2, yTop, w * 0.5, h, w * 0.3); c.fill();
      c.fillStyle = HUB; c.beginPath(); c.ellipse(x, yTop + h * 0.5, w * 0.24, h * 0.2, 0, 0, TAU); c.fill();
    }
    function shadow(c) {
      c.fillStyle = 'rgba(0,0,0,0.33)';
      c.beginPath(); c.ellipse(CX, GND + 2, 40, 11, 0, 0, TAU); c.fill();
    }
    function helmet(c, x, y, r, facing) {
      // facing: 0 = de espaldas (nuca), 1 = de frente (cara), 2 = perfil derecho
      c.fillStyle = HELM; c.beginPath(); c.ellipse(x, y, r, r, 0, 0, TAU); c.fill();
      c.fillStyle = HELM_D; roundRect(c, x - r, y, r * 2, r * 0.7, r * 0.4); c.fill();
      c.fillStyle = HELM_L; c.beginPath(); c.ellipse(x - r * 0.3, y - r * 0.4, r * 0.35, r * 0.28, 0, 0, TAU); c.fill();
      if (facing === 1) {
        c.fillStyle = VISOR; roundRect(c, x - r * 0.8, y - r * 0.1, r * 1.6, r * 0.6, r * 0.3); c.fill();
        c.fillStyle = SKIN; roundRect(c, x - r * 0.55, y + r * 0.5, r * 1.1, r * 0.5, r * 0.25); c.fill();
      } else if (facing === 2) {
        c.fillStyle = VISOR; roundRect(c, x + r * 0.1, y - r * 0.15, r * 0.9, r * 0.55, r * 0.25); c.fill();
      }
    }

    // --- Vista de ESPALDAS (el kart se aleja) ---
    function drawBack(c) {
      shadow(c);
      tire(c, 30, 60, 24, 36); tire(c, 102, 60, 24, 36);
      const g = c.createLinearGradient(0, 48, 0, 90);
      g.addColorStop(0, BODY_L); g.addColorStop(0.5, BODY); g.addColorStop(1, BODY_D);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(46, 52); c.lineTo(86, 52);
      c.quadraticCurveTo(100, 66, 94, 88); c.lineTo(38, 88);
      c.quadraticCurveTo(32, 66, 46, 52); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = BODY_D; c.stroke();
      c.fillStyle = '#1a1722'; roundRect(c, 34, 80, 64, 12, 6); c.fill();
      c.fillStyle = METAL; roundRect(c, 42, 30, 5, 12, 2); c.fill(); roundRect(c, 85, 30, 5, 12, 2); c.fill();
      c.fillStyle = BODY_D; roundRect(c, 53, 38, 26, 18, 6); c.fill();
      helmet(c, 66, 40, 15, 0);
    }

    // --- Vista 3/4 TRASERA (se aleja, girado): se ve la espalda y un costado ---
    function drawBack3q(c) {
      shadow(c);
      tire(c, 42, 66, 18, 28);   // rueda trasera lejana (pequeña)
      tire(c, 96, 60, 24, 36);   // rueda trasera cercana (grande)
      tire(c, 88, 48, 15, 22);   // rueda delantera asomando
      const g = c.createLinearGradient(0, 48, 0, 90);
      g.addColorStop(0, BODY_L); g.addColorStop(0.5, BODY); g.addColorStop(1, BODY_D);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(46, 54); c.lineTo(78, 50);
      c.quadraticCurveTo(94, 64, 90, 84); c.lineTo(42, 86);
      c.quadraticCurveTo(36, 66, 46, 54); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = BODY_D; c.stroke();
      c.fillStyle = BODY_D; // panel del costado que se aleja
      c.beginPath();
      c.moveTo(78, 50); c.lineTo(92, 58); c.lineTo(94, 80);
      c.quadraticCurveTo(92, 86, 90, 84); c.closePath(); c.fill();
      c.fillStyle = '#1a1722'; roundRect(c, 40, 80, 56, 11, 5); c.fill();
      c.fillStyle = METAL; roundRect(c, 50, 32, 5, 12, 2); c.fill();
      helmet(c, 60, 42, 14, 0);
    }

    // --- Vista de FRENTE (el kart viene hacia ti) ---
    function drawFront(c) {
      shadow(c);
      tire(c, 32, 62, 22, 34); tire(c, 100, 62, 22, 34);
      const g = c.createLinearGradient(0, 50, 0, 92);
      g.addColorStop(0, BODY_L); g.addColorStop(0.5, BODY); g.addColorStop(1, BODY_D);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(44, 54); c.lineTo(88, 54);
      c.quadraticCurveTo(98, 70, 92, 90); c.lineTo(40, 90);
      c.quadraticCurveTo(34, 70, 44, 54); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = BODY_D; c.stroke();
      c.fillStyle = '#1a1722'; roundRect(c, 34, 82, 64, 12, 6); c.fill();
      c.fillStyle = '#f3f0f7'; c.beginPath(); c.ellipse(66, 74, 9, 8, 0, 0, TAU); c.fill();
      helmet(c, 66, 40, 15, 1);
    }

    // --- Vista 3/4 DELANTERA (viene hacia ti, girado): frente y un costado ---
    function drawFront3q(c) {
      shadow(c);
      tire(c, 44, 66, 18, 28);   // rueda delantera lejana (pequeña)
      tire(c, 96, 62, 22, 34);   // rueda delantera cercana (grande)
      const g = c.createLinearGradient(0, 50, 0, 92);
      g.addColorStop(0, BODY_L); g.addColorStop(0.5, BODY); g.addColorStop(1, BODY_D);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(44, 56); c.lineTo(80, 54);
      c.quadraticCurveTo(92, 70, 88, 90); c.lineTo(42, 90);
      c.quadraticCurveTo(36, 70, 44, 56); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = BODY_D; c.stroke();
      c.fillStyle = BODY_D; // panel del costado que se aleja
      c.beginPath();
      c.moveTo(80, 54); c.lineTo(94, 62); c.lineTo(96, 84);
      c.quadraticCurveTo(92, 90, 88, 90); c.closePath(); c.fill();
      c.fillStyle = '#1a1722'; roundRect(c, 40, 82, 56, 11, 5); c.fill();
      c.fillStyle = '#f3f0f7'; c.beginPath(); c.ellipse(62, 76, 8, 7, 0, 0, TAU); c.fill();
      helmet(c, 60, 42, 14, 1);
    }

    // --- Vista de LADO (te cruza), mirando a la derecha ---
    function drawSide(c) {
      shadow(c);
      tire(c, 38, 62, 26, 34); tire(c, 98, 62, 26, 34);
      const g = c.createLinearGradient(20, 0, 112, 0);
      g.addColorStop(0, BODY_D); g.addColorStop(0.5, BODY); g.addColorStop(1, BODY_L);
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(26, 84); c.lineTo(110, 84); c.lineTo(110, 74);
      c.lineTo(82, 68); c.lineTo(72, 54); c.lineTo(54, 54); c.lineTo(44, 70);
      c.lineTo(26, 74); c.closePath(); c.fill();
      c.lineWidth = 2; c.strokeStyle = BODY_D; c.stroke();
      c.fillStyle = BODY_D; roundRect(c, 24, 56, 7, 20, 3); c.fill(); // alerón trasero
      helmet(c, 63, 50, 13, 2);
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
