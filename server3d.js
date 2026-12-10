// ============================================================================
//  server3d.js — relay de multijugador para el cliente 3D (kart-royale base)
// ============================================================================
//  Fase 1 del online: un simple RELAY por salas. Cada cliente simula SU propio
//  kart y transmite su transform (posición + rotación); el servidor lo reenvía
//  a los demás de la misma sala. No hay autoridad central todavía (las
//  colisiones entre jugadores llegan en una fase posterior).
//
//  Protocolo (Socket.IO):
//    cliente -> join   { room, name }
//    server  -> joined { id, room, peers:[{id,name}] }   (solo al que entra)
//    server  -> peer-join  { id, name }                  (a los demás)
//    cliente -> state  { p:[x,y,z], q:[x,y,z,w], f }      (f = flags: drift/boost)
//    server  -> peer-state { id, s }                      (reenviado, volatile)
//    server  -> peer-leave { id }                         (al desconectar)
// ============================================================================
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
// Sirve el cliente ya compilado si existe (producción). En desarrollo el
// cliente lo sirve Vite en otro puerto y se conecta aquí por WebSocket.
app.use(express.static(path.join(__dirname, 'client', 'dist')));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, methods: ['GET', 'POST'] } });

/** room (string) -> Map(socketId -> { name }) */
const rooms = new Map();
/** room (string) -> socketId del anfitrión (el primero que entró) */
const roomHost = new Map();
/** room (string) -> Map(socketId -> asiento) : slot de salida único por jugador */
const roomSeats = new Map();

function assignSeat(room, id) {
  if (!roomSeats.has(room)) roomSeats.set(room, new Map());
  const seats = roomSeats.get(room);
  const used = new Set(seats.values());
  let s = 0;
  while (used.has(s)) s++; // el menor asiento libre
  seats.set(id, s);
  return s;
}
function freeSeat(room, id) {
  const seats = roomSeats.get(room);
  if (!seats) return;
  seats.delete(id);
  if (seats.size === 0) roomSeats.delete(room);
}

io.on('connection', (socket) => {
  let room = null;

  socket.on('join', (msg) => {
    room = String((msg && msg.room) || 'LOBBY').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || 'LOBBY';
    const name = String((msg && msg.name) || 'Player').slice(0, 24);
    socket.join(room);
    if (!rooms.has(room)) rooms.set(room, new Map());
    const peers = rooms.get(room);
    const existing = [...peers.entries()].map(([id, p]) => ({ id, name: p.name }));
    peers.set(socket.id, { name });
    if (!roomHost.has(room)) roomHost.set(room, socket.id); // el primero en entrar es el anfitrión
    const host = roomHost.get(room);
    const seat = assignSeat(room, socket.id); // slot de salida único
    socket.emit('joined', { id: socket.id, room, peers: existing, host, seat });
    socket.to(room).emit('peer-join', { id: socket.id, name });
    io.to(room).emit('host', { host }); // todos conocen al anfitrión actual
    console.log(`[kart3d] ${socket.id} -> sala ${room} (${peers.size} en sala, host ${host})`);
  });

  socket.on('state', (s) => {
    if (!room) return;
    // volatile: si un paquete se pierde no se reencola — lo que importa es el último.
    socket.to(room).volatile.emit('peer-state', { id: socket.id, s });
  });

  // Salida sincronizada: quien arranca una carrera avisa a la sala para que
  // todos empiecen el countdown a la vez.
  socket.on('start', () => {
    if (!room) return;
    if (roomHost.get(room) !== socket.id) return; // solo el anfitrión puede arrancar
    socket.to(room).emit('start');
    console.log(`[kart3d] el anfitrión ${socket.id} inició carrera en ${room}`);
  });

  socket.on('disconnect', () => {
    if (room && rooms.has(room)) {
      const peers = rooms.get(room);
      peers.delete(socket.id);
      freeSeat(room, socket.id);
      socket.to(room).emit('peer-leave', { id: socket.id });
      // si se fue el anfitrión, promociona al siguiente que quede
      if (roomHost.get(room) === socket.id) {
        const next = peers.keys().next().value || null;
        if (next) { roomHost.set(room, next); io.to(room).emit('host', { host: next }); }
        else roomHost.delete(room);
      }
      if (peers.size === 0) { rooms.delete(room); roomHost.delete(room); }
      console.log(`[kart3d] ${socket.id} salió de ${room}`);
    }
  });
});

// Los hosts (Render, Railway, Heroku…) inyectan PORT; respétalo primero.
const PORT = process.env.PORT || process.env.PORT3D || 3100;
server.listen(PORT, () => console.log(`[kart3d] relay escuchando en :${PORT}`));
