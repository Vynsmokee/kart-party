/*
 * Dibujo del kart (vista trasera estilo Mario Kart 64) con inclinación al girar.
 * Factory que cierra sobre un contexto 2D + helpers, para reutilizarlo en el
 * juego y en el banco de pruebas sin duplicar código.
 */
(function (root) {
  function makeKartDraw(ctx, helpers) {
    const { roundRect, shade, charColor } = helpers;

    // Rueda estilo MK64: neumático grueso y redondeado con tapacubos.
    // Coordenadas locales: centrada en cx, apoyada en el suelo groundY.
    function drawWheel(cx, groundY, w, h) {
      ctx.fillStyle = '#17141d';
      roundRect(ctx, cx - w / 2, groundY - h, w, h, w * 0.44); ctx.fill();
      ctx.fillStyle = '#2b2833';
      roundRect(ctx, cx - w / 2, groundY - h, w * 0.42, h, w * 0.3); ctx.fill();
      ctx.fillStyle = '#6a6a78';
      ctx.beginPath(); ctx.ellipse(cx, groundY - h * 0.5, w * 0.27, h * 0.24, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c9cdd6';
      ctx.beginPath(); ctx.ellipse(cx - w * 0.05, groundY - h * 0.56, w * 0.11, h * 0.1, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Brazo del piloto hacia el volante.
    function drawArm(x, y, rot, s, w, len, col) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.fillStyle = col;
      roundRect(ctx, -w / 2, 0, w, len, w * 0.5); ctx.fill();
      ctx.restore();
    }

    // Kart visto por detrás, estilo Mario Kart 64, con inclinación al girar.
    function drawKart(pr, charId, name, isMe, frame, flags, lean) {
      const s = pr.scale;
      const bx = pr.sx, by = pr.sy;
      const col = charColor(charId);
      const light = shade(col, 0.42), mid = col, dark = shade(col, -0.42), edge = shade(col, -0.66);
      const TAU = Math.PI * 2;
      flags = flags || {};
      lean = lean || 0;
      const tilt = lean * 0.17;

      // Sombra (en el suelo, se desplaza un poco con la inclinación)
      ctx.fillStyle = 'rgba(0,0,0,0.33)';
      ctx.beginPath(); ctx.ellipse(bx + lean * s * 2.5, by + s * 2, s * 24, s * 8.5, 0, 0, TAU); ctx.fill();

      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(tilt);

      const bodyW = s * 25, bodyH = s * 17;
      const tw = bodyW * 0.8;               // ancho superior del casco
      const wW = s * 11, wH = s * 19;

      // --- ruedas delanteras (más lejos: más pequeñas, altas y abiertas) ---
      const fwW = wW * 0.7, fwH = wH * 0.66;
      drawWheel(-bodyW * 0.62, -bodyH * 0.35, fwW, fwH);
      drawWheel(bodyW * 0.62, -bodyH * 0.35, fwW, fwH);

      // --- ruedas traseras (más cerca: grandes) ---
      drawWheel(-bodyW / 2 - wW * 0.16, s * 1.5, wW, wH);
      drawWheel(bodyW / 2 + wW * 0.16, s * 1.5, wW, wH);

      // --- metralletas laterales (si están activas) ---
      if (flags.gun) {
        ctx.fillStyle = '#2b2f3a';
        roundRect(ctx, -bodyW / 2 - s * 6.5, -bodyH * 0.8, s * 6, bodyH * 0.55, s * 1.5); ctx.fill();
        roundRect(ctx, bodyW / 2 + s * 0.5, -bodyH * 0.8, s * 6, bodyH * 0.55, s * 1.5); ctx.fill();
        ctx.fillStyle = '#8d99ae';
        roundRect(ctx, -bodyW / 2 - s * 5.4, -bodyH * 1.02, s * 2.3, bodyH * 0.32, s * 1); ctx.fill();
        roundRect(ctx, bodyW / 2 + s * 3.1, -bodyH * 1.02, s * 2.3, bodyH * 0.32, s * 1); ctx.fill();
      }

      // --- parachoques / eje trasero ---
      ctx.fillStyle = '#1a1722';
      roundRect(ctx, -bodyW / 2 - s * 2, -bodyH * 0.44, bodyW + s * 4, bodyH * 0.5, s * 3); ctx.fill();

      // --- casco principal (bañera vista por detrás, con volumen) ---
      const g = ctx.createLinearGradient(0, -bodyH, 0, s * 2);
      g.addColorStop(0, light); g.addColorStop(0.5, mid); g.addColorStop(1, dark);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-tw / 2, -bodyH);
      ctx.lineTo(tw / 2, -bodyH);
      ctx.quadraticCurveTo(bodyW / 2, -bodyH * 0.5, bodyW / 2, -bodyH * 0.08);
      ctx.quadraticCurveTo(bodyW / 2, s * 2.5, 0, s * 2.5);
      ctx.quadraticCurveTo(-bodyW / 2, s * 2.5, -bodyW / 2, -bodyH * 0.08);
      ctx.quadraticCurveTo(-bodyW / 2, -bodyH * 0.5, -tw / 2, -bodyH);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = Math.max(1.1, s * 1.4); ctx.strokeStyle = edge; ctx.stroke();

      // pods laterales oscuros
      ctx.fillStyle = dark;
      roundRect(ctx, -bodyW / 2 - s * 0.5, -bodyH * 0.3, s * 5, bodyH * 0.55, s * 2); ctx.fill();
      roundRect(ctx, bodyW / 2 - s * 4.5, -bodyH * 0.3, s * 5, bodyH * 0.55, s * 2); ctx.fill();

      // escapes cromados
      ctx.fillStyle = '#cfd3db';
      roundRect(ctx, -tw * 0.5 + s * 0.5, -bodyH - s * 3, s * 2.4, s * 4, s * 1); ctx.fill();
      roundRect(ctx, tw * 0.5 - s * 2.9, -bodyH - s * 3, s * 2.4, s * 4, s * 1); ctx.fill();

      // respaldo del asiento
      ctx.fillStyle = shade(col, -0.52);
      roundRect(ctx, -tw * 0.34, -bodyH - s * 2, tw * 0.68, bodyH * 0.8, s * 3); ctx.fill();

      // --- piloto ---
      const drvX = lean * s * 1.6;          // se inclina hacia la curva
      const shake = flags.stun ? Math.sin(performance.now() / 55) * s * 2.5 : 0;
      const shoulderW = tw * 0.66, shoulderTop = -bodyH - s * 4, shoulderH = s * 7.5;
      // brazos hacia el volante
      drawArm(drvX - shoulderW * 0.4, shoulderTop + shoulderH * 0.55, -0.6 + lean * 0.25, s, s * 3.2, bodyH * 0.55, shade(col, -0.3));
      drawArm(drvX + shoulderW * 0.4, shoulderTop + shoulderH * 0.55, 0.6 + lean * 0.25, s, s * 3.2, bodyH * 0.55, shade(col, -0.3));
      // hombros / torso
      const gt = ctx.createLinearGradient(0, shoulderTop, 0, shoulderTop + shoulderH);
      gt.addColorStop(0, shade(col, 0.1)); gt.addColorStop(1, shade(col, -0.2));
      ctx.fillStyle = gt;
      roundRect(ctx, drvX - shoulderW / 2, shoulderTop, shoulderW, shoulderH, s * 3.5); ctx.fill();
      // cabeza (nuca)
      const headScale = Math.max(0.62, s * 0.88);
      window.SpriteBank.drawHeadBack(ctx, charId, drvX + shake, shoulderTop + s * 2.5, headScale);

      ctx.restore();

      // --- efectos en coordenadas de pantalla ---
      const topWorld = by - bodyH - s * 4 - headScale * 20;

      // Llamas de nitro
      if (flags.boost) {
        const f = frame ? 1 : 0.72;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath(); ctx.ellipse(bx, by + s * 3, s * 7 * f, s * 11 * f, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ff7b00';
        ctx.beginPath(); ctx.ellipse(bx, by + s * 1, s * 4 * f, s * 7 * f, 0, 0, TAU); ctx.fill();
      }

      // Escudo
      if (flags.shield) {
        ctx.strokeStyle = 'rgba(120,200,255,0.9)'; ctx.lineWidth = s * 1.5;
        ctx.fillStyle = 'rgba(120,200,255,0.16)';
        ctx.beginPath(); ctx.ellipse(bx, by - bodyH * 0.5, bodyW * 0.95, bodyH * 1.2, 0, 0, TAU); ctx.fill(); ctx.stroke();
      }

      // Estrellas de aturdido
      if (flags.stun) {
        ctx.fillStyle = '#ffe066'; ctx.font = `${Math.round(Math.max(8, s * 8))}px serif`; ctx.textAlign = 'center';
        const a = performance.now() / 120;
        for (let i = 0; i < 3; i++) { const aa = a + i * 2.1; ctx.fillText('✦', bx + Math.cos(aa) * bodyW * 0.55, topWorld + s * 2 + Math.sin(aa) * s * 2); }
      }

      if (s > 1.0) {
        const fs = Math.round(Math.min(16, 7 + s * 2));
        ctx.font = `${fs}px Fredoka, sans-serif`;
        ctx.textAlign = 'center';
        const ny = topWorld - (flags.shield ? s * 7 : s * 2);
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
        ctx.strokeText(name, bx, ny);
        ctx.fillStyle = isMe ? '#9be7ff' : '#fff';
        ctx.fillText(name, bx, ny);
      }
    }

    return { drawKart, drawWheel, drawArm };
  }

  root.KartDraw = { makeKartDraw };
})(typeof window !== 'undefined' ? window : this);
