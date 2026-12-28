import { saveHistoryItem } from './historyStorage.js';

// Durasi tampil otomatis: kunci jawaban (RESULT) lalu leaderboard (LEADERBOARD).
export const RESULT_DURATION_SECONDS = 5;
export const LEADERBOARD_DURATION_SECONDS = 5;
// Default jumlah pemenang yang diambil/diannounce di podium akhir.
export const DEFAULT_WINNER_COUNT = 10;

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map(); // pin -> roomData
  }

  generatePin() {
    let pin;
    do {
      pin = Math.floor(1000 + Math.random() * 9000).toString();
    } while (this.rooms.has(pin));
    return pin;
  }

  createRoom(quiz, hostSocketId) {
    const pin = this.generatePin();
    const room = {
      pin,
      hostSocketId,
      quiz,
      state: 'LOBBY', // LOBBY, GET_READY, QUESTION, RESULT, LEADERBOARD, PODIUM
      currentQuestionIndex: -1,
      questionStartTime: null,
      questionTimer: null,
      countdownTimer: null,
      players: new Map(), // socketId -> playerData
      answers: new Map(), // socketId -> { optionIndex, timeTaken, isCorrect, points }
      winnerCount: DEFAULT_WINNER_COUNT,
      createdAt: Date.now(),
      getReadyEndsAt: null,
      phaseTimer: null,
      phaseEndsAt: null,
      earlyFinish: false,
    };

    this.rooms.set(pin, room);
    this.broadcastRooms();
    return room;
  }

  clearPhaseTimer(room) {
    if (room.phaseTimer) {
      clearTimeout(room.phaseTimer);
      room.phaseTimer = null;
    }
    room.phaseEndsAt = null;
  }

  // Jadwalkan transisi otomatis; batal bila state sudah berubah (mis. host akhiri permainan).
  schedulePhase(pin, seconds, expectedState, fn) {
    const room = this.rooms.get(pin);
    if (!room) return;
    this.clearPhaseTimer(room);
    room.phaseEndsAt = Date.now() + seconds * 1000;
    room.phaseTimer = setTimeout(() => {
      room.phaseTimer = null;
      room.phaseEndsAt = null;
      const current = this.rooms.get(pin);
      if (!current || current.state !== expectedState) return;
      fn(pin);
    }, seconds * 1000);
  }

  remainingPhaseSeconds(room) {
    if (!room.phaseEndsAt) return null;
    return Math.max(0, Math.ceil((room.phaseEndsAt - Date.now()) / 1000));
  }

  questionsPlayedCount(room) {
    if (room.state === 'PODIUM' && room.finalQuestionsPlayed != null) {
      return room.finalQuestionsPlayed;
    }
    const total = room.quiz.questions.length;
    const idx = room.currentQuestionIndex;
    // Soal berjalan (GET_READY/QUESTION) belum selesai dihitung; RESULT/LEADERBOARD sudah.
    const played = ['GET_READY', 'QUESTION'].includes(room.state) ? idx : idx + 1;
    return Math.min(total, Math.max(0, played));
  }

  listRooms() {
    return Array.from(this.rooms.values())
      .filter(room => room.state !== 'PODIUM' && room.state !== 'FINISHED')
      .map(room => ({
        pin: room.pin,
        quizId: room.quiz.id,
        quizTitle: room.quiz.title,
        state: room.state,
        status: room.state === 'LOBBY' ? 'LOBBY' : 'PLAYING',
        totalQuestions: room.quiz.questions.length,
        currentQuestionIndex: room.currentQuestionIndex,
        playerCount: room.players.size,
        createdAt: room.createdAt
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  broadcastRooms() {
    this.io.emit('host:rooms_updated', this.listRooms());
  }

  detachHost(socketId) {
    for (const room of this.rooms.values()) {
      if (room.hostSocketId === socketId) {
        room.hostSocketId = null;
      }
    }
  }

  buildHostSnapshot(pin) {
    const room = this.rooms.get(pin);
    if (!room) return null;

    const q = room.quiz.questions[room.currentQuestionIndex] || null;
    const totalPlayers = room.players.size;
    const allPlayers = Array.from(room.players.values()).map(p => ({
      id: p.id,
      name: p.name,
      score: p.score,
      streak: p.streak
    }));

    const snapshot = {
      pin: room.pin,
      quizId: room.quiz.id,
      quizTitle: room.quiz.title,
      totalQuestions: room.quiz.questions.length,
      state: room.state,
      winnerCount: room.winnerCount,
      currentQuestionIndex: room.currentQuestionIndex,
      players: allPlayers,
      countdown: 0,
      question: null,
      result: null,
      leaderboard: null,
      podium: null
    };

    if (q && ['GET_READY', 'QUESTION', 'RESULT'].includes(room.state)) {
      const duration = q.timeLimit || 20;
      let remainingTime = duration;
      if (room.state === 'QUESTION' && room.questionStartTime) {
        remainingTime = Math.max(0, Math.ceil(duration - (Date.now() - room.questionStartTime) / 1000));
      }
      snapshot.question = {
        questionIndex: room.currentQuestionIndex,
        totalQuestions: room.quiz.questions.length,
        question: q.question,
        questionText: q.question,
        options: q.options.map(o => o.text),
        timeLimit: duration,
        remainingTime,
        totalPlayers,
        answersCount: room.answers.size
      };
    }

    if (room.state === 'GET_READY' && room.getReadyEndsAt) {
      snapshot.countdown = Math.max(0, Math.ceil((room.getReadyEndsAt - Date.now()) / 1000));
    }

    if (room.state === 'RESULT' && q) {
      const stats = new Array(q.options.length).fill(0);
      for (const ans of room.answers.values()) {
        if (ans.optionIndex >= 0 && ans.optionIndex < stats.length) {
          stats[ans.optionIndex]++;
        }
      }
      snapshot.result = {
        correctOptionIndex: q.options.findIndex(o => o.isCorrect),
        stats,
        totalAnswers: room.answers.size,
        totalPlayers,
        durationSeconds: RESULT_DURATION_SECONDS,
        remainingSeconds: this.remainingPhaseSeconds(room)
      };
    }

    if (room.state === 'LEADERBOARD') {
      const rankedPlayers = Array.from(room.players.values())
        .sort((a, b) => b.score - a.score)
        .slice(0, 10);
      snapshot.leaderboard = {
        top10: rankedPlayers.map((p, idx) => ({
          rank: idx + 1,
          id: p.id,
          name: p.name,
          score: p.score,
          streak: p.streak
        })),
        isLastQuestion: room.currentQuestionIndex >= room.quiz.questions.length - 1,
        durationSeconds: LEADERBOARD_DURATION_SECONDS,
        remainingSeconds: this.remainingPhaseSeconds(room)
      };
    }

    if (room.state === 'PODIUM') {
      const allRanked = Array.from(room.players.values()).sort((a, b) => b.score - a.score);
      const winnerCount = Math.min(allRanked.length, Math.max(1, parseInt(room.winnerCount, 10) || DEFAULT_WINNER_COUNT));
      const winners = allRanked.slice(0, winnerCount).map((p, idx) => ({
        rank: idx + 1,
        id: p.id,
        name: p.name,
        score: p.score
      }));
      snapshot.podium = {
        winnerCount,
        winners,
        top3: winners.slice(0, 3),
        allPlayers: allRanked.map((p, idx) => ({ rank: idx + 1, name: p.name, score: p.score })),
        isEarlyFinish: !!room.earlyFinish,
        currentQuestionIndex: room.currentQuestionIndex,
        totalQuestions: room.quiz.questions.length,
        questionsPlayed: this.questionsPlayedCount(room)
      };
    }

    return snapshot;
  }

  getRoom(pin) {
    return this.rooms.get(pin);
  }

  addPlayer(pin, socketId, nickname) {
    const room = this.rooms.get(pin);
    if (!room) return { error: "Room tidak ditemukan!" };
    if (room.state !== 'LOBBY') return { error: "Permainan sudah dimulai!" };

    // Check duplicate name
    for (const p of room.players.values()) {
      if (p.name.toLowerCase() === nickname.trim().toLowerCase()) {
        return { error: "Nama sudah dipakai di room ini!" };
      }
    }

    const player = {
      id: socketId,
      name: nickname.trim(),
      score: 0,
      streak: 0,
      connected: true
    };

    room.players.set(socketId, player);
    this.broadcastRooms();
    return { player, room };
  }

  removePlayer(socketId) {
    for (const room of this.rooms.values()) {
      if (room.players.has(socketId)) {
        const player = room.players.get(socketId);
        room.players.delete(socketId);
        this.broadcastRooms();
        return { room, player };
      }
    }
    return null;
  }

  kickPlayer(pin, targetPlayerId) {
    const room = this.rooms.get(pin);
    if (!room) return null;
    if (room.players.has(targetPlayerId)) {
      const p = room.players.get(targetPlayerId);
      room.players.delete(targetPlayerId);
      this.broadcastRooms();
      return p;
    }
    return null;
  }

  startGame(pin, winnerCount = DEFAULT_WINNER_COUNT) {
    const room = this.rooms.get(pin);
    if (!room || room.players.size === 0) return false;
    const requested = parseInt(winnerCount, 10);
    if (Number.isNaN(requested)) {
      room.winnerCount = DEFAULT_WINNER_COUNT;
    } else {
      room.winnerCount = Math.min(room.players.size, Math.max(1, requested));
    }
    this.startGetReady(pin, 0);
    return true;
  }

  startGetReady(pin, questionIndex) {
    const room = this.rooms.get(pin);
    if (!room) return;

    this.clearPhaseTimer(room);
    room.state = 'GET_READY';
    room.currentQuestionIndex = questionIndex;
    room.answers.clear();
    room.getReadyEndsAt = Date.now() + 5000;
    this.broadcastRooms();

    const q = room.quiz.questions[questionIndex];
    let count = 5;

    this.io.to(`host:${pin}`).emit('game:get_ready', {
      questionIndex,
      totalQuestions: room.quiz.questions.length,
      questionText: q.question,
      timeLimit: q.timeLimit,
      countdown: count
    });

    this.io.to(`players:${pin}`).emit('player:get_ready', {
      questionIndex,
      totalQuestions: room.quiz.questions.length,
      countdown: count
    });

    if (room.countdownTimer) clearInterval(room.countdownTimer);

    room.countdownTimer = setInterval(() => {
      count -= 1;
      if (count > 0) {
        this.io.to(`host:${pin}`).emit('game:get_ready_tick', { countdown: count });
        this.io.to(`players:${pin}`).emit('player:get_ready_tick', { countdown: count });
      } else {
        clearInterval(room.countdownTimer);
        room.countdownTimer = null;
        this.startQuestion(pin);
      }
    }, 1000);
  }

  startQuestion(pin) {
    const room = this.rooms.get(pin);
    if (!room) return;

    this.clearPhaseTimer(room);
    room.state = 'QUESTION';
    room.questionStartTime = Date.now();
    room.getReadyEndsAt = null;
    this.broadcastRooms();
    const q = room.quiz.questions[room.currentQuestionIndex];
    const duration = q.timeLimit || 20;

    // Send full data with option texts to host
    this.io.to(`host:${pin}`).emit('game:question_start', {
      questionIndex: room.currentQuestionIndex,
      question: q.question,
      options: q.options.map(o => o.text),
      timeLimit: duration,
      totalPlayers: room.players.size,
      answersCount: 0
    });

    // Send minimal shape/button count to players (fast & low bandwidth)
    this.io.to(`players:${pin}`).emit('player:question_start', {
      questionIndex: room.currentQuestionIndex,
      optionsCount: q.options.length,
      timeLimit: duration
    });

    if (room.questionTimer) clearTimeout(room.questionTimer);

    room.questionTimer = setTimeout(() => {
      this.endQuestion(pin);
    }, duration * 1000);
  }

  submitAnswer(pin, socketId, optionIndex) {
    const room = this.rooms.get(pin);
    if (!room || room.state !== 'QUESTION') return false;
    if (room.answers.has(socketId)) return false; // Already answered

    const player = room.players.get(socketId);
    if (!player) return false;

    const q = room.quiz.questions[room.currentQuestionIndex];
    const duration = q.timeLimit || 20;
    const elapsedSeconds = Math.min(duration, (Date.now() - room.questionStartTime) / 1000);

    const isCorrect = q.options[optionIndex]?.isCorrect || false;
    let pointsEarned = 0;

    if (isCorrect) {
      // Dynamic speed-based scoring: 500 to 1000 points
      const decayRatio = (elapsedSeconds / duration) * 0.5;
      pointsEarned = Math.round(1000 * (1 - decayRatio));
      player.streak += 1;
    } else {
      player.streak = 0;
    }

    player.score += pointsEarned;

    room.answers.set(socketId, {
      optionIndex,
      elapsedSeconds,
      isCorrect,
      pointsEarned
    });

    // Notify player that answer was recorded
    this.io.to(socketId).emit('player:answer_recorded', {
      selectedOptionIndex: optionIndex
    });

    // Update host on answer count
    this.io.to(`host:${pin}`).emit('game:answer_count_update', {
      answeredCount: room.answers.size,
      totalPlayers: room.players.size
    });

    // Early finish: if all active players answered, end round immediately
    if (room.answers.size >= room.players.size) {
      if (room.questionTimer) {
        clearTimeout(room.questionTimer);
        room.questionTimer = null;
      }
      setTimeout(() => this.endQuestion(pin), 300);
    }

    return true;
  }

  endQuestion(pin) {
    const room = this.rooms.get(pin);
    if (!room || room.state !== 'QUESTION') return;

    room.state = 'RESULT';
    this.broadcastRooms();
    const q = room.quiz.questions[room.currentQuestionIndex];
    const correctOptionIndex = q.options.findIndex(o => o.isCorrect);

    // Distribution stats
    const stats = new Array(q.options.length).fill(0);
    for (const ans of room.answers.values()) {
      if (ans.optionIndex >= 0 && ans.optionIndex < stats.length) {
        stats[ans.optionIndex]++;
      }
    }

    // Sort players for current ranking
    const rankedPlayers = Array.from(room.players.values())
      .sort((a, b) => b.score - a.score);

    // Notify host
    this.io.to(`host:${pin}`).emit('game:question_result', {
      correctOptionIndex,
      stats,
      totalAnswers: room.answers.size,
      totalPlayers: room.players.size,
      durationSeconds: RESULT_DURATION_SECONDS
    });

    // Notify each player with individual feedback
    for (const [sId, p] of room.players.entries()) {
      const ans = room.answers.get(sId);
      const isCorrect = ans ? ans.isCorrect : false;
      const points = ans ? ans.pointsEarned : 0;
      const rank = rankedPlayers.findIndex(x => x.id === sId) + 1;

      this.io.to(sId).emit('player:round_result', {
        isCorrect,
        pointsEarned: points,
        totalScore: p.score,
        streak: p.streak,
        rank,
        answered: !!ans,
        correctOptionIndex,
        durationSeconds: RESULT_DURATION_SECONDS
      });
    }

    // Kunci jawaban tampil 5 detik, lalu otomatis ke leaderboard.
    this.schedulePhase(pin, RESULT_DURATION_SECONDS, 'RESULT', () => this.showLeaderboard(pin));
  }

  showLeaderboard(pin) {
    const room = this.rooms.get(pin);
    if (!room) return;

    this.clearPhaseTimer(room);
    room.state = 'LEADERBOARD';
    this.broadcastRooms();

    const rankedPlayers = Array.from(room.players.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 10); // Top 10

    const isLastQuestion = room.currentQuestionIndex >= room.quiz.questions.length - 1;
    const top10 = rankedPlayers.map((p, idx) => ({
      rank: idx + 1,
      id: p.id,
      name: p.name,
      score: p.score,
      streak: p.streak
    }));

    this.io.to(`host:${pin}`).emit('game:leaderboard', {
      top10,
      isLastQuestion,
      durationSeconds: LEADERBOARD_DURATION_SECONDS
    });

    this.io.to(`players:${pin}`).emit('player:leaderboard', {
      top10,
      isLastQuestion,
      durationSeconds: LEADERBOARD_DURATION_SECONDS
    });

    // Leaderboard tampil 5 detik, lalu otomatis lanjut soal berikutnya / podium.
    this.schedulePhase(pin, LEADERBOARD_DURATION_SECONDS, 'LEADERBOARD', (p) => {
      const r = this.rooms.get(p);
      if (!r) return;
      const last = r.currentQuestionIndex >= r.quiz.questions.length - 1;
      if (last) {
        this.showPodium(p);
      } else {
        this.startGetReady(p, r.currentQuestionIndex + 1);
      }
    });
  }

  showPodium(pin) {
    const room = this.rooms.get(pin);
    if (!room || room.state === 'PODIUM') return;

    // Hitung soal yang sudah selesai sebelum state berubah ke PODIUM.
    room.finalQuestionsPlayed = this.questionsPlayedCount(room);

    this.clearPhaseTimer(room);
    if (room.countdownTimer) {
      clearInterval(room.countdownTimer);
      room.countdownTimer = null;
    }
    if (room.questionTimer) {
      clearTimeout(room.questionTimer);
      room.questionTimer = null;
    }

    room.state = 'PODIUM';
    room.getReadyEndsAt = null;
    this.broadcastRooms();

    const allRanked = Array.from(room.players.values())
      .sort((a, b) => b.score - a.score);

    const winnerCount = Math.min(allRanked.length, Math.max(1, parseInt(room.winnerCount, 10) || DEFAULT_WINNER_COUNT));
    const winners = allRanked.slice(0, winnerCount).map((p, idx) => ({
      rank: idx + 1,
      id: p.id,
      name: p.name,
      score: p.score
    }));

    this.io.to(`host:${pin}`).emit('game:podium', {
      pin,
      quizTitle: (room.quiz && room.quiz.title) || '',
      winnerCount,
      winners,
      top3: winners.slice(0, 3), // backward compatibility
      allPlayers: allRanked.map((p, idx) => ({
        rank: idx + 1,
        name: p.name,
        score: p.score
      })),
      isEarlyFinish: !!room.earlyFinish,
      currentQuestionIndex: room.currentQuestionIndex,
      totalQuestions: room.quiz.questions.length,
      questionsPlayed: room.finalQuestionsPlayed
    });

    // Auto-save game session to history
    Promise.resolve(saveHistoryItem({
      id: `hist-${Date.now()}`,
      quizId: room.quiz.id,
      quizTitle: room.quiz.title,
      playedAt: new Date().toISOString(),
      totalQuestions: room.quiz.questions.length,
      totalPlayers: allRanked.length,
      winnerCount,
      isEarlyFinish: !!room.earlyFinish,
      questionsPlayed: room.finalQuestionsPlayed,
      totalQuestions: room.quiz.questions.length,
      podium: winners.map(p => ({ rank: p.rank, name: p.name, score: p.score })),
      leaderboard: allRanked.map((p, idx) => ({ rank: idx + 1, name: p.name, score: p.score }))
    })).catch((err) => {
      console.error('[History] Failed to auto-save game history:', err.message);
    });

    for (const [sId, p] of room.players.entries()) {
      const rank = allRanked.findIndex(x => x.id === sId) + 1;
      this.io.to(sId).emit('player:podium', {
        rank,
        totalScore: p.score,
        winnerCount,
        isWinner: rank <= winnerCount,
        isEarlyFinish: !!room.earlyFinish,
        questionsPlayed: room.finalQuestionsPlayed,
        totalQuestions: room.quiz.questions.length
      });
    }
  }

  // Host menyelesaikan permainan di tengah jalan: langsung ke podium/report.
  finishGame(pin) {
    const room = this.rooms.get(pin);
    if (!room || room.state === 'PODIUM' || room.state === 'LOBBY' || room.state === 'FINISHED') {
      return false;
    }
    room.earlyFinish = true;
    this.showPodium(pin);
    return true;
  }

  advanceGame(pin) {
    const room = this.rooms.get(pin);
    if (!room) return;

    if (room.state === 'RESULT') {
      this.showLeaderboard(pin);
    } else if (room.state === 'LEADERBOARD') {
      const isLastQuestion = room.currentQuestionIndex >= room.quiz.questions.length - 1;
      if (isLastQuestion) {
        this.showPodium(pin);
      } else {
        this.startGetReady(pin, room.currentQuestionIndex + 1);
      }
    }
  }

  deleteRoom(pin) {
    const room = this.rooms.get(pin);
    if (room) {
      this.clearPhaseTimer(room);
      if (room.countdownTimer) clearInterval(room.countdownTimer);
      if (room.questionTimer) clearTimeout(room.questionTimer);
      this.rooms.delete(pin);
      this.broadcastRooms();
    }
  }
}
