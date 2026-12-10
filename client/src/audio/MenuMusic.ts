// ============================================================================
//  MenuMusic.ts — música del menú (una pista en bucle, solo fuera de carrera)
// ============================================================================
//  Suena en el menú/título y se pausa al arrancar la carrera. Respeta el botón
//  de silencio (vol 0 si está muteado) y la política de autoplay (arranca en el
//  primer gesto del usuario).
// ============================================================================
import { RaceState } from '../types';

export function installMenuMusic(url: string, isMuted: () => boolean, getState: () => RaceState) {
  const VOL = 0.45;
  const el = new Audio(url);
  el.loop = true;
  el.preload = 'auto';
  el.volume = VOL;

  const inMenu = () => {
    const st = getState();
    return st === RaceState.Menu || st === RaceState.Results;
  };

  const sync = () => {
    if (inMenu()) {
      el.volume = isMuted() ? 0 : VOL;
      if (el.paused) el.play().catch(() => { /* autoplay bloqueado hasta un gesto */ });
    } else if (!el.paused) {
      el.pause();
    }
  };

  // El navegador bloquea el audio hasta un gesto: reintenta al primero.
  addEventListener('pointerdown', sync, { passive: true });
  addEventListener('keydown', sync);

  const tick = () => { sync(); requestAnimationFrame(tick); };
  tick();
}
