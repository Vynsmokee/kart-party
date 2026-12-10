// ============================================================================
//  NetClient.ts — multijugador online, FASE 1 (relay / "verse conducir")
// ============================================================================
//  Cada cliente simula SU propio kart (física local, sin lag de input) y
//  transmite su transform al relay (server3d.js). Los demás jugadores se pintan
//  reutilizando karts del campo: a cada peer se le asigna uno de los karts que
//  normalmente lleva la IA, y en vez de simularlo, se le aplica el transform
//  recibido (interpolado). La Race llama a isRemote()/applyRemote() por frame.
//
//  Colisiones: sin autoridad central. Cada cliente resuelve SU kart contra las
//  posiciones de red de los demás (ya están en ACTIVE), y como collideKarts
//  aplica solo su mitad del impulso, el rebote sale simétrico en ambos lados.
// ============================================================================
import * as THREE from 'three';
import { io, type Socket } from 'socket.io-client';
import type { Race } from '../game/Race';
import type { Kart } from '../kart/Kart';
import { RaceState, type Ctx } from '../types';

// En desarrollo (Vite en :5191) el relay vive en el puerto 3100 del mismo host;
// en producción (lo sirve server3d.js) es el mismo origen.
const RELAY_URL = location.port === '5191'
  ? `${location.protocol}//${location.hostname}:3100`
  : '';
const SEND_HZ = 20;
const LERP_TAU = 0.08; // s — suavizado de la interpolación de peers

type NetState = { p: [number, number, number]; q: [number, number, number, number]; c?: number };

interface Peer {
  id: string;
  name: string;
  kart: Kart | null;
  tag: THREE.Sprite | null; // etiqueta flotante con el nombre
  target: { p: THREE.Vector3; q: THREE.Quaternion };
  vel: THREE.Vector3; // velocidad estimada desde la red (para el rebote)
  lastT: number;      // instante del último estado recibido (s)
  char: number;       // índice de personaje/kart elegido (-1 = desconocido)
  started: boolean;   // ya recibimos al menos un estado
}

const MAX_PEER_SPEED = 60; // m/s — tope sano para la velocidad estimada

/** Construye una etiqueta de nombre (sprite de texto que mira a la cámara). */
function makeNameTag(name: string): THREE.Sprite {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 64;
  const g = cv.getContext('2d')!;
  g.font = 'bold 32px system-ui, Segoe UI, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = name.slice(0, 16);
  const w = Math.min(244, g.measureText(text).width + 30);
  g.fillStyle = 'rgba(10,14,28,0.72)';
  g.beginPath(); g.roundRect((256 - w) / 2, 10, w, 44, 11); g.fill();
  g.fillStyle = '#ffffff';
  g.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(cv);
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(2.4, 0.6, 1); // metros
  return sp;
}

/** Escapa texto que viene de la red antes de meterlo en innerHTML. */
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

export class NetClient {
  private socket: Socket;
  private race: Race;
  private bus: Ctx['bus'];
  private peers = new Map<string, Peer>();
  private byKart = new Map<Kart, Peer>();
  private assigned = new Set<Kart>();
  private sendTimer: number | null = null;
  private prevState: RaceState;
  private suppressStartEmit = false;
  private myName: string;
  private lobbyEl: HTMLDivElement | null = null;
  readonly room: string;
  myId = '';
  isHost = false; // true si somos el anfitrión de la sala (el primero que entró)
  private hostId: string | null = null;

  constructor(ctx: Ctx, room: string, name: string) {
    this.race = ctx.race as Race;
    this.bus = ctx.bus;
    this.prevState = this.race.state;
    this.myName = name;
    this.room = room;
    this.ensureLobby();
    this.renderLobby();
    // websocket primero; polling de respaldo por si el host no hace upgrade a WS.
    this.socket = io(RELAY_URL, { transports: ['websocket', 'polling'] });

    this.socket.on('connect', () => this.socket.emit('join', { room, name }));
    this.socket.on('joined', (msg: { id: string; host?: string; seat?: number; peers: { id: string; name: string }[] }) => {
      this.myId = msg.id;
      for (const p of msg.peers) this.addPeer(p.id, p.name);
      this.hostId = msg.host ?? null;
      this.isHost = msg.host === msg.id;
      // asiento de salida único: coloca al jugador local en su slot de parrilla
      if (typeof msg.seat === 'number') this.race.gridSeat = msg.seat;
      this.renderLobby();
    });
    this.socket.on('host', (m: { host: string | null }) => {
      this.hostId = m.host;
      this.isHost = !!this.myId && m.host === this.myId;
      this.renderLobby();
    });
    this.socket.on('peer-join', (msg: { id: string; name: string }) => this.addPeer(msg.id, msg.name));
    this.socket.on('peer-leave', (msg: { id: string }) => this.removePeer(msg.id));
    this.socket.on('peer-state', (msg: { id: string; s: NetState }) => this.onState(msg.id, msg.s));
    this.socket.on('start', () => this.onRemoteStart());

    this.sendTimer = window.setInterval(() => this.sendLocal(), 1000 / SEND_HZ);
    this.race.net = this; // instala el hook para que Race salte la física de peers
    (window as unknown as { __net?: NetClient }).__net = this; // debug
  }

  /** nº de peers con kart asignado y transform recibido (debug). */
  get liveCount(): number {
    let n = 0;
    for (const p of this.peers.values()) if (p.kart && p.started) n++;
    return n;
  }

  private addPeer(id: string, name: string) {
    if (this.peers.has(id)) return;
    this.peers.set(id, {
      id, name, kart: null, tag: null, started: false,
      target: { p: new THREE.Vector3(), q: new THREE.Quaternion() },
      vel: new THREE.Vector3(), lastT: 0, char: -1,
    });
    this.renderLobby();
  }

  private removePeer(id: string) {
    const peer = this.peers.get(id);
    if (peer?.tag && peer.kart) {
      peer.kart.object.remove(peer.tag);
      peer.tag.material.map?.dispose();
      peer.tag.material.dispose();
    }
    if (peer?.kart) { this.assigned.delete(peer.kart); this.byKart.delete(peer.kart); }
    this.peers.delete(id);
    this.renderLobby();
  }

  /** Le da a un peer uno de los karts del campo que no sea el del jugador local. */
  private assignKart(peer: Peer): Kart | null {
    const karts = this.race.karts;
    const free = (k: Kart | undefined): k is Kart =>
      !!k && k !== this.race.player && !this.assigned.has(k);

    // El personaje = el índice de kart (su modelo/color se hornea en init).
    // Preferimos darle al peer el kart de SU personaje; si está ocupado (lo
    // lleva el jugador local u otro peer), caemos a cualquiera libre.
    let k: Kart | null = null;
    if (peer.char >= 0 && free(karts[peer.char])) k = karts[peer.char];
    else for (const cand of karts) { if (free(cand)) { k = cand; break; } }
    if (!k) return null;

    peer.kart = k;
    this.assigned.add(k);
    this.byKart.set(k, peer);
    peer.tag = makeNameTag(peer.name);
    peer.tag.position.set(0, 1.5, 0); // ~1.5 m sobre el kart
    k.object.add(peer.tag);
    return k;
  }

  private onState(id: string, s: NetState) {
    let peer = this.peers.get(id);
    if (!peer) { this.addPeer(id, 'Player'); peer = this.peers.get(id)!; }
    if (typeof s.c === 'number' && s.c !== peer.char) { peer.char = s.c; this.renderLobby(); } // personaje elegido
    if (!peer.kart && this.race.karts.length) {
      const k = this.assignKart(peer);
      // coloca de golpe la primera vez para no interpolar desde el origen
      if (k) { k.position.set(s.p[0], s.p[1], s.p[2]); k.quaternion.set(s.q[0], s.q[1], s.q[2], s.q[3]); }
    }
    // estima la velocidad del peer a partir del desplazamiento entre estados,
    // ANTES de pisar target.p (que aún guarda la posición anterior). Así el
    // rebote de collideKarts lee una velocidad relativa real.
    const now = performance.now() / 1000;
    if (peer.started && peer.lastT > 0) {
      const dt = now - peer.lastT;
      if (dt > 1e-3) {
        peer.vel.set(
          (s.p[0] - peer.target.p.x) / dt,
          (s.p[1] - peer.target.p.y) / dt,
          (s.p[2] - peer.target.p.z) / dt,
        );
        if (peer.vel.lengthSq() > MAX_PEER_SPEED * MAX_PEER_SPEED) peer.vel.setLength(MAX_PEER_SPEED);
      }
    }
    peer.lastT = now;

    peer.target.p.set(s.p[0], s.p[1], s.p[2]);
    peer.target.q.set(s.q[0], s.q[1], s.q[2], s.q[3]);
    peer.started = true;
  }

  private sendLocal() {
    // salida sincronizada: si acabamos de entrar al countdown (arranque local),
    // avisamos a la sala para que los demás empiecen a la vez.
    const st = this.race.state;
    if (st === RaceState.Countdown && this.prevState !== RaceState.Countdown &&
        (this.prevState === RaceState.Menu || this.prevState === RaceState.Results)) {
      if (!this.suppressStartEmit && this.socket.connected) this.socket.emit('start');
      this.suppressStartEmit = false;
    }
    this.prevState = st;

    // el lobby solo se ve fuera de carrera (menú / resultados)
    if (this.lobbyEl) {
      this.lobbyEl.style.display = (st === RaceState.Menu || st === RaceState.Results) ? 'block' : 'none';
    }

    const me = this.race.player;
    if (!me || !this.socket.connected) return;
    const p = me.position, q = me.quaternion;
    this.socket.emit('state', { p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w], c: this.race.selectedKart });
  }

  // ---- lobby (lista de jugadores de la sala, antes de arrancar) -------------
  private ensureLobby() {
    if (this.lobbyEl) return;
    const el = document.createElement('div');
    el.id = 'net-lobby';
    el.style.cssText = [
      'position:fixed', 'top:14px', 'left:14px', 'z-index:40',
      'font:600 13px/1.4 system-ui,Segoe UI,sans-serif', 'color:#eef',
      'background:rgba(10,14,28,0.78)', 'backdrop-filter:blur(6px)',
      'border:1px solid rgba(255,255,255,0.12)', 'border-radius:12px',
      'padding:10px 12px', 'min-width:150px', 'pointer-events:none',
      'box-shadow:0 6px 24px rgba(0,0,0,0.35)',
    ].join(';');
    document.body.appendChild(el);
    this.lobbyEl = el;
  }

  /** Color del personaje (del kart de ese índice); neutro si se desconoce. */
  private charColor(char: number): string {
    const k = char >= 0 ? this.race.karts[char] : null;
    const col = k?.stats?.color;
    return col ? '#' + col.getHexString() : '#8893a7';
  }

  private playerRow(label: string, char: number, host = false): string {
    const c = this.charColor(char);
    return '<div style="display:flex;align-items:center;gap:7px;margin:3px 0">'
      + `<span style="width:11px;height:11px;border-radius:50%;background:${c};box-shadow:0 0 0 1px rgba(255,255,255,.25)"></span>`
      + `<span>${escapeHtml(label)}${host ? ' 👑' : ''}</span></div>`;
  }

  private renderLobby() {
    if (!this.lobbyEl) return;
    const rows = [this.playerRow(this.myName + ' (tú)', this.race.selectedKart, this.myId !== '' && this.myId === this.hostId)];
    for (const p of this.peers.values()) rows.push(this.playerRow(p.name, p.char, p.id === this.hostId));
    const count = this.peers.size + 1;
    const hint = this.isHost
      ? '👑 Eres el anfitrión · pulsa Empezar cuando queráis'
      : 'Esperando a que el anfitrión empiece…';
    this.lobbyEl.innerHTML =
      `<div style="opacity:.75;font-size:11px;letter-spacing:.06em;margin-bottom:6px">SALA <b style="letter-spacing:.14em;color:#ffd27a">${escapeHtml(this.room)}</b> · ${count}</div>`
      + rows.join('')
      + '<button id="kp-invite" style="pointer-events:auto;margin-top:9px;width:100%;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#dfe6f5;border-radius:9px;padding:7px;font:600 11.5px system-ui;cursor:pointer">⧉ Copiar invitación</button>'
      + `<div id="kp-hint" style="opacity:.6;font-size:10.5px;margin-top:7px">${hint}</div>`;
    const btn = this.lobbyEl.querySelector<HTMLButtonElement>('#kp-invite');
    if (btn) btn.onclick = () => this.copyInvite(btn);
  }

  private copyInvite(btn: HTMLButtonElement) {
    const link = location.origin + location.pathname + '?room=' + encodeURIComponent(this.room);
    const ok = () => { btn.textContent = '✓ ¡Enlace copiado!'; setTimeout(() => { btn.textContent = '⧉ Copiar invitación'; }, 1500); };
    navigator.clipboard?.writeText(link).then(ok).catch(() => {
      const t = document.createElement('input');
      t.value = link; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); ok(); } catch { btn.textContent = link; }
      t.remove();
    });
  }

  /** Un peer arrancó la carrera: empezamos nosotros también (si no lo estamos). */
  private onRemoteStart() {
    const st = this.race.state;
    if (st === RaceState.Menu || st === RaceState.Results) {
      this.suppressStartEmit = true; // no reenviar el eco cuando arranquemos
      this.bus.emit({ type: 'ui', name: 'net-start' });
    }
  }

  // ---- hook llamado desde Race.update --------------------------------------
  isRemote(k: Kart): boolean { return this.assigned.has(k); }
  canStart(): boolean { return this.isHost; }

  /** Aviso cuando un no-anfitrión intenta arrancar. */
  flashWaitHost() {
    const el = this.lobbyEl?.querySelector<HTMLElement>('#kp-hint');
    if (!el) return;
    el.textContent = '⛔ Solo el anfitrión puede empezar la carrera';
    el.style.color = '#ff8a9a';
    el.style.opacity = '1';
    setTimeout(() => this.renderLobby(), 1800);
  }

  applyRemote(k: Kart, dt: number): void {
    const peer = this.byKart.get(k);
    if (!peer || !peer.started) return;
    const a = 1 - Math.exp(-dt / LERP_TAU);
    k.position.lerp(peer.target.p, a);
    k.quaternion.slerp(peer.target.q, a);
    // la física del kart remoto no corre aquí, pero el jugador local choca
    // contra él (está en ACTIVE): le damos la velocidad de red para que el
    // impulso de empujón/rebote de collideKarts se sienta bien.
    k.velocity.copy(peer.vel);
    k.object.position.copy(k.position);
    k.object.quaternion.copy(k.quaternion);
  }

  dispose() {
    if (this.sendTimer !== null) clearInterval(this.sendTimer);
    this.socket.disconnect();
    this.race.net = null;
    this.lobbyEl?.remove();
    this.lobbyEl = null;
  }
}
