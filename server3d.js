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
    socket.emit('joined', { id: socket.id, room, peers: existing });
    socket.to(room).emit('peer-join', { id: socket.id, name });
    console.log(`[kart3d] ${socket.id} -> sala ${room} (${peers.size} en sala)`);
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
    socket.to(room).emit('start');
    console.log(`[kart3d] ${socket.id} inició carrera en ${room}`);
  });

  socket.on('disconnect', () => {
    if (room && rooms.has(room)) {
      const peers = rooms.get(room);
      peers.delete(socket.id);
      if (peers.size === 0) rooms.delete(room);
      socket.to(room).emit('peer-leave', { id: socket.id });
      console.log(`[kart3d] ${socket.id} salió de ${room}`);
    }
  });
});

// Los hosts (Render, Railway, Heroku…) inyectan PORT; respétalo primero.
const PORT = process.env.PORT || process.env.PORT3D || 3100;
server.listen(PORT, () => console.log(`[kart3d] relay escuchando en :${PORT}`));
