const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { randomBytes } = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

app.get('/viewer/:roomId', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'viewer.html'));
});

// rooms: Map<roomId, { streamerId, viewers: Set<socketId> }>
const rooms = new Map();

io.on('connection', (socket) => {
  socket.on('create-room', () => {
    const roomId = randomBytes(3).toString('hex');
    rooms.set(roomId, { streamerId: socket.id, viewers: new Set() });
    socket.join(roomId);
    socket.roomId = roomId;
    socket.isStreamer = true;
    socket.emit('room-created', { roomId });
    console.log(`Sala criada: ${roomId}`);
  });

  socket.on('join-room', ({ roomId }) => {
    const room = rooms.get(roomId);
    if (!room) {
      socket.emit('room-error', 'Sala não encontrada ou transmissão encerrada.');
      return;
    }
    room.viewers.add(socket.id);
    socket.join(roomId);
    socket.roomId = roomId;
    socket.isStreamer = false;
    socket.emit('joined-room', { roomId });
    io.to(room.streamerId).emit('viewer-joined', { viewerId: socket.id });
    console.log(`Viewer entrou na sala: ${roomId}`);
  });

  socket.on('offer', ({ viewerId, offer }) => {
    socket.to(viewerId).emit('offer', { offer, streamerId: socket.id });
  });

  socket.on('answer', ({ streamerId, answer }) => {
    socket.to(streamerId).emit('answer', { answer, viewerId: socket.id });
  });

  socket.on('ice-candidate', ({ targetId, candidate }) => {
    socket.to(targetId).emit('ice-candidate', { candidate, fromId: socket.id });
  });

  socket.on('disconnect', () => {
    if (!socket.roomId) return;
    const room = rooms.get(socket.roomId);
    if (!room) return;
    if (socket.isStreamer) {
      io.to(socket.roomId).emit('stream-ended');
      rooms.delete(socket.roomId);
      console.log(`Sala encerrada: ${socket.roomId}`);
    } else {
      room.viewers.delete(socket.id);
      io.to(room.streamerId).emit('viewer-left', { viewerId: socket.id });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Servidor rodando na porta ${PORT}`));
