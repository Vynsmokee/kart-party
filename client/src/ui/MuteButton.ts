// ============================================================================
//  MuteButton.ts — botón de silenciar arriba a la derecha (visible en el menú)
// ============================================================================
import { RaceState } from '../types';

interface Mutable {
  isMuted(): boolean;
  toggleMuted(): boolean;
}

/** Instala un botón fijo arriba a la derecha para silenciar el audio. */
export function installMuteButton(audio: Mutable, getState: () => RaceState) {
  const btn = document.createElement('button');
  btn.id = 'kp-mute';
  btn.title = 'Silenciar / activar sonido';
  btn.style.cssText = [
    'position:fixed', 'top:14px', 'right:14px', 'z-index:45',
    'width:42px', 'height:42px', 'border-radius:12px',
    'display:flex', 'align-items:center', 'justify-content:center',
    'font-size:20px', 'cursor:pointer', 'color:#eef',
    'background:rgba(10,14,28,0.78)', 'backdrop-filter:blur(6px)',
    'border:1px solid rgba(255,255,255,0.12)',
    'box-shadow:0 6px 24px rgba(0,0,0,0.35)', 'transition:background .15s',
  ].join(';');

  const paint = () => { btn.textContent = audio.isMuted() ? '🔇' : '🔊'; };
  paint();
  btn.addEventListener('click', () => { audio.toggleMuted(); paint(); });
  btn.addEventListener('mouseenter', () => { btn.style.background = 'rgba(28,36,60,0.9)'; });
  btn.addEventListener('mouseleave', () => { btn.style.background = 'rgba(10,14,28,0.78)'; });
  document.body.appendChild(btn);

  // Solo visible fuera de carrera (en carrera el HUD ocupa la esquina).
  const tick = () => {
    const st = getState();
    btn.style.display = (st === RaceState.Menu || st === RaceState.Results) ? 'flex' : 'none';
    requestAnimationFrame(tick);
  };
  tick();
}
