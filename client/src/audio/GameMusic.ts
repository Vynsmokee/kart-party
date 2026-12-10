// ============================================================================
//  GameMusic.ts — director de música según el estado de la carrera
// ============================================================================
//  menú/resultados -> tema del menú (bucle)
//  countdown        -> "starting grid" (desde el principio, justo antes de salir)
//  carrera/meta     -> tema de carrera (bucle)
//  pausa            -> se pausa la pista actual
//  Respeta el botón de silencio (vol 0) y la política de autoplay (arranca en el
//  primer gesto del usuario).
// ============================================================================
import { RaceState } from '../types';

export interface MusicTracks {
  menu?: string;
  grid?: string;   // salida / countdown
  race?: string;
}

type Key = 'menu' | 'grid' | 'race';

export function installGameMusic(tracks: MusicTracks, isMuted: () => boolean, getState: () => RaceState) {
  // Volumen por pista: la de carrera va más alta para que se oiga sobre el motor.
  const VOL: Record<Key, number> = { menu: 0.5, grid: 0.6, race: 0.85 };
  const els: Partial<Record<Key, HTMLAudioElement>> = {};
  (Object.keys(tracks) as Key[]).forEach((k) => {
    const url = tracks[k];
    if (!url) return;
    const a = new Audio(url);
    a.loop = true;
    a.preload = 'auto';
    a.volume = VOL[k];
    els[k] = a;
  });

  let current: Key | null = null;

  const desired = (st: RaceState): Key | null => {
    switch (st) {
      case RaceState.Menu:
      case RaceState.Results: return 'menu';
      case RaceState.Countdown: return 'grid';
      case RaceState.Racing:
      case RaceState.Finished: return 'race';
      default: return current; // Paused: mantener la misma pista (se pausa abajo)
    }
  };

  const sync = () => {
    const st = getState();
    let key = desired(st);
    if (key && !els[key]) key = null; // sin pista para ese estado

    if (key !== current) {
      if (current && els[current]) els[current]!.pause();
      current = key;
      // la salida y la carrera empiezan desde el principio en cada carrera
      if (current && (current === 'grid' || current === 'race')) {
        try { els[current]!.currentTime = 0; } catch { /* ignore */ }
      }
    }

    const el = current ? els[current] : null;
    if (!el || !current) return;
    el.volume = isMuted() ? 0 : VOL[current];
    if (st === RaceState.Paused) { if (!el.paused) el.pause(); }
    else if (el.paused) el.play().catch(() => { /* autoplay: espera un gesto */ });
  };

  addEventListener('pointerdown', sync, { passive: true });
  addEventListener('keydown', sync);
  const tick = () => { sync(); requestAnimationFrame(tick); };
  tick();
}
