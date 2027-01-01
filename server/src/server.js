import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';
import { getAllQuizzes, getQuizById, saveQuiz, deleteQuiz, syncQuizzesFromSupabase } from './storage.js';
import { getAllHistory, deleteHistoryItem, clearAllHistory, syncHistoryFromSupabase } from './historyStorage.js';
import { getAppSettings, saveAppSettings, syncSettingsFromSupabase } from './settingsStorage.js';
import { RoomManager } from './rooms.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json());

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE"]
  }
});

const roomManager = new RoomManager(io);

// === REST API ===

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Judul aplikasi di topbar (dapat diedit admin lewat pensil kecil).
app.get('/api/settings', (req, res) => {
  res.json(getAppSettings());
});

app.put('/api/settings', async (req, res) => {
  const { title, subtitle } = req.body || {};
  if (title != null && String(title).trim() === '') {
    return res.status(400).json({ error: 'Judul tidak boleh kosong.' });
  }
  if (subtitle != null && String(subtitle).trim() === '') {
    return res.status(400).json({ error: 'Subjudul tidak boleh kosong.' });
  }
  try {
    // Judul selalu tersimpan lokal; warning bila belum bisa masuk ke cloud.
    res.json(await saveAppSettings({ title, subtitle }));
  } catch (err) {
    console.error('[API] Gagal menyimpan settings:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message || 'Gagal menyimpan judul.' });
  }
});

app.get('/api/quizzes', (req, res) => {
  res.json(getAllQuizzes());
});

app.get('/api/quizzes/:id', (req, res) => {
  const quiz = getQuizById(req.params.id);
  if (!quiz) return res.status(404).json({ error: 'Quiz not found' });
  res.json(quiz);
});

app.post('/api/quizzes', async (req, res) => {
  const { title, description, questions } = req.body;
  if (!title || !questions || !Array.isArray(questions)) {
    return res.status(400).json({ error: 'Invalid quiz payload' });
  }

  const newQuiz = {
    id: req.body.id || `quiz-${uuidv4()}`,
    title,
    description: description || '',
    questions: questions.map((q, idx) => ({
      id: q.id || `q-${idx + 1}`,
      question: q.question,
      timeLimit: Number(q.timeLimit) || 20,
      options: q.options || []
    }))
  };

  try {
    const saved = await saveQuiz(newQuiz);
    res.status(201).json(saved);
  } catch (err) {
    console.error('[API] Gagal membuat kuis:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message || 'Gagal menyimpan kuis.' });
  }
});

app.put('/api/quizzes/:id', async (req, res) => {
  const { title, description, questions } = req.body;
  if (!title || !questions || !Array.isArray(questions)) {
    return res.status(400).json({ error: 'Invalid quiz payload' });
  }

  const existing = getQuizById(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Quiz not found' });
  }

  const updatedQuiz = {
    id: req.params.id,
    title,
    description: description || '',
    createdAt: existing.createdAt || new Date().toISOString(),
    questions: questions.map((q, idx) => ({
      id: q.id || `q-${idx + 1}`,
      question: q.question,
      timeLimit: Number(q.timeLimit) || 20,
      options: q.options || []
    }))
  };

  try {
    const saved = await saveQuiz(updatedQuiz);
    res.json(saved);
  } catch (err) {
    console.error('[API] Gagal memperbarui kuis:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message || 'Gagal menyimpan kuis.' });
  }
});

app.post('/api/quizzes/:id/duplicate', async (req, res) => {
  const existing = getQuizById(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Quiz not found' });
  }

  const duplicated = {
    ...existing,
    id: `quiz-${uuidv4()}`,
    title: `${existing.title} (Salinan)`,
    createdAt: new Date().toISOString()
  };

  try {
    const saved = await saveQuiz(duplicated);
    res.status(201).json(saved);
  } catch (err) {
    console.error('[API] Gagal menduplikat kuis:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message || 'Gagal menduplikat kuis.' });
  }
});

app.delete('/api/quizzes/:id', async (req, res) => {
  try {
    await deleteQuiz(req.params.id);
    res.json({ success: true });
  } catch (err) {
    console.error('[API] Gagal menghapus kuis:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message || 'Gagal menghapus kuis.' });
  }
});

// === HISTORY API ===
app.get('/api/history', (req, res) => {
  res.json(getAllHistory());
});

app.delete('/api/history/:id', async (req, res) => {
  try {
    await deleteHistoryItem(req.params.id);
    res.json({ success: true });
  } catch (err) {
    console.error('[API] Gagal menghapus history:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message || 'Gagal menghapus history.' });
  }
});

app.delete('/api/history', async (req, res) => {
  try {
    await clearAllHistory();
    res.json({ success: true });
  } catch (err) {
    console.error('[API] Gagal menghapus semua history:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message || 'Gagal menghapus history.' });
  }
});

// Serve frontend build if present (for single-service deployment)
const distPath = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

// === SOCKET.IO REALTIME HANDLERS ===

io.on('connection', (socket) => {
  console.log(`[Socket] Connected: ${socket.id}`);

  const canControl = (pin) => {
    const room = roomManager.getRoom(pin);
    if (!room) return false;
    return !room.hostSocketId || room.hostSocketId === socket.id;
  };

  const leavePreviousHostRoom = () => {
    const previousPin = socket.data.hostPin;
    if (!previousPin) return;
    const previousRoom = roomManager.getRoom(previousPin);
    if (previousRoom && previousRoom.hostSocketId === socket.id) {
      previousRoom.hostSocketId = null;
    }
    socket.leave(`host:${previousPin}`);
    socket.data.hostPin = null;
  };

  // 0. Host asks for the list of open rooms
  socket.on('host:list_rooms', () => {
    socket.emit('host:rooms_updated', roomManager.listRooms());
  });

  // 1. Host creates a room
  socket.on('host:create_room', ({ quizId }) => {
    const quiz = getQuizById(quizId);
    if (!quiz) {
      return socket.emit('host:error', { message: 'Kuis tidak ditemukan!' });
    }

    leavePreviousHostRoom();

    const room = roomManager.createRoom(quiz, socket.id);
    socket.join(`host:${room.pin}`);
    socket.data.hostPin = room.pin;

    console.log(`[Host] Created room PIN: ${room.pin} for quiz "${quiz.title}"`);
    socket.emit('host:room_created', {
      pin: room.pin,
      quizTitle: quiz.title,
      totalQuestions: quiz.questions.length
    });
  });

  // 1b. Host resumes / takes over an existing open room
  socket.on('host:join_room', ({ pin }) => {
    const room = roomManager.getRoom(pin);
    if (!room) {
      return socket.emit('host:error', { message: 'Room tidak ditemukan atau sudah ditutup.' });
    }
    if (room.state === 'PODIUM' || room.state === 'FINISHED') {
      return socket.emit('host:error', { message: 'Room sudah selesai. Hasilnya tersedia di Riwayat.' });
    }

    if (socket.data.hostPin && socket.data.hostPin !== pin) {
      leavePreviousHostRoom();
    }

    if (room.hostSocketId && room.hostSocketId !== socket.id) {
      const previousHost = io.sockets.sockets.get(room.hostSocketId);
      if (previousHost) {
        previousHost.leave(`host:${pin}`);
        previousHost.emit('host:control_transferred', {
          pin,
          message: 'Kontrol room telah diambil alih oleh perangkat lain.'
        });
      }
    }

    room.hostSocketId = socket.id;
    socket.join(`host:${pin}`);
    socket.data.hostPin = pin;

    const snapshot = roomManager.buildHostSnapshot(pin);
    console.log(`[Host] Resumed room PIN: ${pin}`);
    socket.emit('host:room_joined', snapshot);
  });

  // 1c. Host closes a room permanently
  socket.on('host:close_room', ({ pin }) => {
    const room = roomManager.getRoom(pin);
    if (!room) return;
    if (!canControl(pin)) {
      return socket.emit('host:error', { message: 'Kontrol room dipegang perangkat lain.' });
    }

    io.to(`host:${pin}`).emit('host:room_closed', { pin });
    io.to(`players:${pin}`).emit('player:room_closed', {
      message: 'Room telah ditutup oleh host.'
    });

    if (socket.data.hostPin === pin) {
      socket.data.hostPin = null;
    }
    roomManager.deleteRoom(pin);
  });

  // 2. Player joins room via PIN & Nickname
  socket.on('player:join', ({ pin, nickname }) => {
    const cleanPin = pin ? pin.toString().trim() : '';
    const res = roomManager.addPlayer(cleanPin, socket.id, nickname);

    if (res.error) {
      return socket.emit('player:join_error', { message: res.error });
    }

    socket.join(`players:${cleanPin}`);
    console.log(`[Player] ${nickname} joined room ${cleanPin}`);

    socket.emit('player:join_success', {
      pin: cleanPin,
      nickname: res.player.name
    });

    // Notify host about new player
    io.to(`host:${cleanPin}`).emit('game:player_joined', {
      playerId: socket.id,
      name: res.player.name,
      totalPlayers: res.room.players.size,
      playerList: Array.from(res.room.players.values()).map(p => ({ id: p.id, name: p.name }))
    });
  });

  // 3. Host starts game
  socket.on('host:start_game', ({ pin, winnerCount }) => {
    if (!canControl(pin)) {
      return socket.emit('host:error', { message: 'Kontrol room dipegang perangkat lain.' });
    }
    const success = roomManager.startGame(pin, winnerCount);
    if (!success) {
      socket.emit('host:error', { message: 'Gagal memulai kuis (pastikan ada pemain yang bergabung).' });
    }
  });

  // 4. Player submits answer
  socket.on('player:submit_answer', ({ pin, optionIndex }) => {
    roomManager.submitAnswer(pin, socket.id, optionIndex);
  });

  // 5. Host advances (Result -> Leaderboard -> Next Question / Podium)
  socket.on('host:advance', ({ pin }) => {
    if (!canControl(pin)) {
      return socket.emit('host:error', { message: 'Kontrol room dipegang perangkat lain.' });
    }
    roomManager.advanceGame(pin);
  });

  // 5b. Host finishes the game mid-play -> straight to final report/podium
  socket.on('host:finish_game', ({ pin }) => {
    if (!canControl(pin)) {
      return socket.emit('host:error', { message: 'Kontrol room dipegang perangkat lain.' });
    }
    const success = roomManager.finishGame(pin);
    if (!success) {
      const room = roomManager.getRoom(pin);
      if (room && room.state !== 'PODIUM') {
        socket.emit('host:error', { message: 'Permainan belum berjalan atau sudah selesai.' });
      }
    }
  });

  // 6. Host kicks player
  socket.on('host:kick', ({ pin, targetPlayerId }) => {
    if (!canControl(pin)) {
      return socket.emit('host:error', { message: 'Kontrol room dipegang perangkat lain.' });
    }
    const kicked = roomManager.kickPlayer(pin, targetPlayerId);
    if (kicked) {
      io.to(targetPlayerId).emit('player:kicked', { message: 'Kamu telah dikeluarkan oleh host.' });
      const room = roomManager.getRoom(pin);
      if (room) {
        io.to(`host:${pin}`).emit('game:player_left', {
          playerId: targetPlayerId,
          totalPlayers: room.players.size,
          playerList: Array.from(room.players.values()).map(p => ({ id: p.id, name: p.name }))
        });
      }
    }
  });

  // Disconnect
  socket.on('disconnect', () => {
    roomManager.detachHost(socket.id);
    const removed = roomManager.removePlayer(socket.id);
    if (removed) {
      const { room, player } = removed;
      console.log(`[Player] ${player.name} disconnected from ${room.pin}`);
      io.to(`host:${room.pin}`).emit('game:player_left', {
        playerId: socket.id,
        name: player.name,
        totalPlayers: room.players.size,
        playerList: Array.from(room.players.values()).map(p => ({ id: p.id, name: p.name }))
      });
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, async () => {
  console.log(`🚀 Quizzly Realtime Server running on port ${PORT}`);
  await syncQuizzesFromSupabase();
  await syncHistoryFromSupabase();
  await syncSettingsFromSupabase();
});
