// ============================================================================
//  NetClient.ts — multijugador online, FASE 1 (relay / "verse conducir")
// ============================================================================
//  Cada cliente simula SU propio kart (física local, sin lag de input) y
//  transmite su transform al relay (server3d.js). Los demás jugadores se pintan
//  reutilizando karts del campo: a cada peer se le asigna uno de los karts que
//  normalmente lleva la IA, y en vez de simularlo, se le aplica el transform
//  recibido (interpolado). La Race llama a isRemote()/applyRemote() por frame.
//
//  Todavía NO hay autoridad de colisiones entre jugadores: eso es una fase
//  posterior. Esto es el "nos vemos conducir en la misma pista".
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

type NetState = { p: [number, number, number]; q: [number, number, number, number] };

interface Peer {
  id: string;
  name: string;
  kart: Kart | null;
  target: { p: THREE.Vector3; q: THREE.Quaternion };
  started: boolean; // ya recibimos al menos un estado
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
  readonly room: string;
  myId = '';

  constructor(ctx: Ctx, room: string, name: string) {
    this.race = ctx.race as Race;
    this.bus = ctx.bus;
    this.prevState = this.race.state;
    this.room = room;
    this.socket = io(RELAY_URL, { transports: ['websocket'] });

    this.socket.on('connect', () => this.socket.emit('join', { room, name }));
    this.socket.on('joined', (msg: { id: string; peers: { id: string; name: string }[] }) => {
      this.myId = msg.id;
      for (const p of msg.peers) this.addPeer(p.id, p.name);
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
      id, name, kart: null, started: false,
      target: { p: new THREE.Vector3(), q: new THREE.Quaternion() },
    });
  }

  private removePeer(id: string) {
    const peer = this.peers.get(id);
    if (peer?.kart) { this.assigned.delete(peer.kart); this.byKart.delete(peer.kart); }
    this.peers.delete(id);
  }

  /** Le da a un peer uno de los karts del campo que no sea el del jugador local. */
  private assignKart(peer: Peer): Kart | null {
    for (const k of this.race.karts) {
      if (k === this.race.player || this.assigned.has(k)) continue;
      peer.kart = k;
      this.assigned.add(k);
      this.byKart.set(k, peer);
      return k;
    }
    return null;
  }

  private onState(id: string, s: NetState) {
    let peer = this.peers.get(id);
    if (!peer) { this.addPeer(id, 'Player'); peer = this.peers.get(id)!; }
    if (!peer.kart && this.race.karts.length) {
      const k = this.assignKart(peer);
      // coloca de golpe la primera vez para no interpolar desde el origen
      if (k) { k.position.set(s.p[0], s.p[1], s.p[2]); k.quaternion.set(s.q[0], s.q[1], s.q[2], s.q[3]); }
    }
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

    const me = this.race.player;
    if (!me || !this.socket.connected) return;
    const p = me.position, q = me.quaternion;
    this.socket.emit('state', { p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w] });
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

  applyRemote(k: Kart, dt: number): void {
    const peer = this.byKart.get(k);
    if (!peer || !peer.started) return;
    const a = 1 - Math.exp(-dt / LERP_TAU);
    k.position.lerp(peer.target.p, a);
    k.quaternion.slerp(peer.target.q, a);
    k.object.position.copy(k.position);
    k.object.quaternion.copy(k.quaternion);
  }

  dispose() {
    if (this.sendTimer !== null) clearInterval(this.sendTimer);
    this.socket.disconnect();
    this.race.net = null;
  }
}
