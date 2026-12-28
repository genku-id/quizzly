import React, { useState, useEffect, useRef } from 'react';
import { socket } from '../services/socket';
import { soundManager } from '../services/audio';
import { notifyPatPodium } from '../services/patBridge';

// Urutkan peserta bergabung dari nomor grup terkecil. Nama tanpa nomor grup
// diletakkan paling belakang.
function groupSortValue(name) {
  const text = String(name || '');
  const explicit = text.match(/grup\s*(\d+)/i);
  if (explicit) return parseInt(explicit[1], 10);
  const numbers = text.match(/\d+/g);
  if (numbers && numbers.length) return parseInt(numbers[numbers.length - 1], 10);
  return Number.MAX_SAFE_INTEGER;
}

function sortPlayersByGroup(list) {
  return [...list].sort((a, b) => {
    const diff = groupSortValue(a.name) - groupSortValue(b.name);
    return diff || String(a.name).localeCompare(String(b.name), 'id');
  });
}
import { ANSWER_SHAPES, LOBBY_TRACKS } from '../constants/theme';
import { QRCodeSVG } from 'qrcode.react';
import confetti from 'canvas-confetti';
import {
  Volume2,
  VolumeX,
  Users,
  Play,
  ArrowRight,
  Trophy,
  Check,
  X,
  Flame,
  Maximize2,
  Edit,
  Trash2,
  Copy,
  Eye,
  EyeOff,
  Music
} from 'lucide-react';

export default function HostView({ onSwitchToCreate, onEditQuiz, refreshToken = 0 }) {
  const [quizzes, setQuizzes] = useState([]);
  const [selectedQuiz, setSelectedQuiz] = useState(null);
  const [previewQuizId, setPreviewQuizId] = useState(null);
  const [pin, setPin] = useState(null);
  const [step, setStep] = useState('SELECT_QUIZ'); // SELECT_QUIZ, LOBBY, GET_READY, QUESTION, RESULT, LEADERBOARD, PODIUM

  const [players, setPlayers] = useState([]);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [countdown, setCountdown] = useState(5);
  const [timeLeft, setTimeLeft] = useState(20);
  const [answersCount, setAnswersCount] = useState(0);
  const [resultData, setResultData] = useState(null);
  const [leaderboardData, setLeaderboardData] = useState(null);
  const [podiumData, setPodiumData] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [selectedLobbyTrack, setSelectedLobbyTrack] = useState(LOBBY_TRACKS[0]);
  const [winnerCount, setWinnerCount] = useState(10);
  const [showJoinPopup, setShowJoinPopup] = useState(false);
  const [openRooms, setOpenRooms] = useState([]);

  const questionTimerRef = useRef(null);
  const pinRef = useRef(null);

  useEffect(() => {
    pinRef.current = pin;
  }, [pin]);

  useEffect(() => {
    if (!showJoinPopup) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowJoinPopup(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showJoinPopup]);

  const fetchQuizzes = () => {
    fetch(`${import.meta.env.VITE_BACKEND_URL || ''}/api/quizzes`)
      .then(res => res.json())
      .then(data => {
        setQuizzes(data);
        if (data.length > 0 && !selectedQuiz) {
          setSelectedQuiz(data[0]);
        }
      })
      .catch(err => console.error("Error fetching quizzes:", err));
  };

  useEffect(() => {
    fetchQuizzes();
  }, [refreshToken]);

  const resetToSelect = () => {
    soundManager.stopMusic();
    setStep('SELECT_QUIZ');
    setPin(null);
    setPlayers([]);
    setCurrentQuestion(null);
    setResultData(null);
    setLeaderboardData(null);
    setPodiumData(null);
    setAnswersCount(0);
    setShowJoinPopup(false);
    if (questionTimerRef.current) clearInterval(questionTimerRef.current);
    socket.emit('host:list_rooms');
  };

  // Socket listeners for host
  useEffect(() => {
    socket.on('host:room_created', (data) => {
      setPin(data.pin);
      setStep('LOBBY');
      setPlayers([]);
      setCurrentQuestion(null);
      setResultData(null);
      setLeaderboardData(null);
      setPodiumData(null);
      setAnswersCount(0);
      setShowJoinPopup(false);
      soundManager.playMusic('lobby', selectedLobbyTrack.file, true);
    });

    socket.on('host:rooms_updated', (rooms) => {
      setOpenRooms(Array.isArray(rooms) ? rooms : []);
    });

    socket.on('host:room_joined', (data) => {
      if (!data) return;

      setPin(data.pin);
      setWinnerCount(data.winnerCount || 10);
      setPlayers(data.players || []);
      setStep(data.state || 'LOBBY');
      setCountdown(data.countdown || 0);
      setResultData(data.result || null);
      setLeaderboardData(data.leaderboard || null);
      setPodiumData(data.podium || null);
      setShowJoinPopup(false);
      // Lanjut/refresh saat sudah di podium: laporkan juga ke PAT.
      if (data.state === 'PODIUM' && data.podium) {
        notifyPatPodium(data.pin, data.podium, data.quizTitle);
      }

      if (data.question) {
        setCurrentQuestion({
          ...data.question,
          totalQuestions: data.totalQuestions,
          questionText: data.question.question,
          totalPlayers: data.question.totalPlayers ?? (data.players?.length || 0)
        });
        setAnswersCount(data.question.answersCount || 0);
      } else {
        setCurrentQuestion(null);
        setAnswersCount(0);
      }

      if (data.state === 'QUESTION' && data.question) {
        const remaining = data.question.remainingTime ?? data.question.timeLimit;
        setTimeLeft(remaining);
        const musicFile = data.question.timeLimit <= 10
          ? '/audio/answer_10sec.mp3'
          : data.question.timeLimit <= 20
          ? '/audio/answer_20sec.mp3'
          : '/audio/answer_30sec.mp3';
        soundManager.playMusic('timer', musicFile, false);

        if (questionTimerRef.current) clearInterval(questionTimerRef.current);
        let t = remaining;
        questionTimerRef.current = setInterval(() => {
          t -= 1;
          setTimeLeft(t);
          if (t <= 0) {
            clearInterval(questionTimerRef.current);
            questionTimerRef.current = null;
          }
        }, 1000);
      } else if (data.state === 'LOBBY') {
        soundManager.playMusic('lobby', selectedLobbyTrack.file, true);
      } else {
        soundManager.stopMusic();
      }
    });

    socket.on('host:room_closed', () => {
      resetToSelect();
    });

    socket.on('host:control_transferred', (data) => {
      alert(data?.message || 'Kontrol room diambil alih perangkat lain.');
      resetToSelect();
    });

    const requestRooms = () => {
      socket.emit('host:list_rooms');
      if (pinRef.current) {
        socket.emit('host:join_room', { pin: pinRef.current });
      }
    };
    socket.on('connect', requestRooms);
    if (socket.connected) requestRooms();

    socket.on('host:error', (data) => {
      alert(data.message || 'Terjadi kesalahan pada room host.');
    });

    socket.on('game:player_joined', (data) => {
      setPlayers(data.playerList || []);
    });

    socket.on('game:player_left', (data) => {
      setPlayers(data.playerList || []);
    });

    socket.on('game:get_ready', (data) => {
      soundManager.stopMusic();
      setStep('GET_READY');
      setCountdown(data.countdown);
      setCurrentQuestion(data);
    });

    socket.on('game:get_ready_tick', (data) => {
      setCountdown(data.countdown);
    });

    socket.on('game:question_start', (data) => {
      setStep('QUESTION');
      setCurrentQuestion(data);
      setTimeLeft(data.timeLimit);
      setAnswersCount(0);

      // Play corresponding suspense timer music
      const musicFile = data.timeLimit <= 10
        ? '/audio/answer_10sec.mp3'
        : data.timeLimit <= 20
        ? '/audio/answer_20sec.mp3'
        : '/audio/answer_30sec.mp3';

      soundManager.playMusic('timer', musicFile, false);

      if (questionTimerRef.current) clearInterval(questionTimerRef.current);
      let t = data.timeLimit;
      questionTimerRef.current = setInterval(() => {
        t -= 1;
        setTimeLeft(t);
        if (t <= 0) {
          clearInterval(questionTimerRef.current);
        }
      }, 1000);
    });

    socket.on('game:answer_count_update', (data) => {
      setAnswersCount(data.answeredCount);
    });

    socket.on('game:question_result', (data) => {
      if (questionTimerRef.current) clearInterval(questionTimerRef.current);
      soundManager.stopMusic();
      soundManager.playSfx('correct', '/audio/correct.mp3');
      setResultData(data);
      setStep('RESULT');
    });

    socket.on('game:leaderboard', (data) => {
      soundManager.playSfx('points', '/audio/points.mp3');
      setLeaderboardData(data);
      setStep('LEADERBOARD');
    });

    socket.on('game:podium', (data) => {
      soundManager.stopMusic();
      soundManager.playMusic('podium', '/audio/podium.mp3', false);
      setPodiumData(data);
      setStep('PODIUM');
      // Kirim hasil ke PAT bila kuis dibuka di dalam iframe-nya.
      notifyPatPodium(data.pin, data, data.quizTitle);

      try {
        confetti({
          particleCount: 150,
          spread: 80,
          origin: { y: 0.6 }
        });
        setTimeout(() => {
          confetti({ particleCount: 100, angle: 60, spread: 55, origin: { x: 0 } });
          confetti({ particleCount: 100, angle: 120, spread: 55, origin: { x: 1 } });
        }, 500);
      } catch (e) {}
    });

    return () => {
      socket.off('host:room_created');
      socket.off('host:rooms_updated');
      socket.off('host:room_joined');
      socket.off('host:room_closed');
      socket.off('host:control_transferred');
      socket.off('connect', requestRooms);
      socket.off('host:error');
      socket.off('game:player_joined');
      socket.off('game:player_left');
      socket.off('game:get_ready');
      socket.off('game:get_ready_tick');
      socket.off('game:question_start');
      socket.off('game:answer_count_update');
      socket.off('game:question_result');
      socket.off('game:leaderboard');
      socket.off('game:podium');
      if (questionTimerRef.current) clearInterval(questionTimerRef.current);
    };
  }, [selectedLobbyTrack]);

  const handleStartRoom = () => {
    if (!selectedQuiz) return;
    if (!socket.connected) {
      socket.connect();
    }
    socket.emit('host:create_room', { quizId: selectedQuiz.id });
  };

  const handleJoinRoom = (roomPin) => {
    if (!socket.connected) {
      socket.connect();
    }
    socket.emit('host:join_room', { pin: roomPin });
  };

  const handleCloseRoom = (roomPin) => {
    if (!confirm(`Tutup room PIN ${roomPin}? Pemain akan dikeluarkan dan room tidak bisa dilanjutkan lagi.`)) {
      return;
    }
    socket.emit('host:close_room', { pin: roomPin });
  };

  const handleStartGame = () => {
    if (players.length === 0) {
      alert('Tunggu minimal 1 pemain untuk bergabung!');
      return;
    }
    socket.emit('host:start_game', { pin, winnerCount });
  };

  const handleAdvance = () => {
    socket.emit('host:advance', { pin });
  };

  const handleFinishGame = () => {
    if (!confirm('Selesaikan permainan sekarang?\nHasil (report) & podium langsung ditampilkan untuk semua pemain.')) {
      return;
    }
    socket.emit('host:finish_game', { pin });
  };

  const handleKick = (targetId) => {
    if (confirm('Keluarkan pemain ini dari room?')) {
      socket.emit('host:kick', { pin, targetPlayerId: targetId });
    }
  };

  const toggleSound = () => {
    const muted = soundManager.toggleMute();
    setIsMuted(muted);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleChangeLobbyTrack = (trackId) => {
    const track = LOBBY_TRACKS.find(t => t.id === trackId) || LOBBY_TRACKS[0];
    setSelectedLobbyTrack(track);
    if (step === 'LOBBY') {
      soundManager.playMusic('lobby', track.file, true);
    }
  };

  const handleDeleteQuiz = async (e, id) => {
    e.stopPropagation();
    if (!confirm('Yakin ingin menghapus kuis ini? Tindakan tidak bisa dibatalkan.')) return;
    try {
      const res = await fetch(`${import.meta.env.VITE_BACKEND_URL || ''}/api/quizzes/${id}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Gagal menghapus kuis.');
      fetchQuizzes();
      if (selectedQuiz?.id === id) setSelectedQuiz(null);
    } catch (err) {
      alert(err.message || 'Gagal menghapus kuis.');
    }
  };

  const handleDuplicateQuiz = async (e, id) => {
    e.stopPropagation();
    try {
      const res = await fetch(`${import.meta.env.VITE_BACKEND_URL || ''}/api/quizzes/${id}/duplicate`, {
        method: 'POST'
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Gagal menduplikat kuis.');
      fetchQuizzes();
    } catch (err) {
      alert(err.message || 'Gagal menduplikat kuis.');
    }
  };

  // Kalau host berjalan di dalam PAT, QR diarahkan ke PAT (?kuis_pin=...)
  // supaya nama grup peserta langsung terpasang otomatis dari gelang.
  const patOrigin = (() => {
    try {
      const value = (new URLSearchParams(window.location.search).get('patOrigin') || '').trim();
      return /^https?:\/\//i.test(value) ? value.replace(/\/+$/, '') : '';
    } catch (e) {
      return '';
    }
  })();
  const joinUrl = patOrigin
    ? `${patOrigin}/?kuis_pin=${encodeURIComponent(pin)}`
    : `${window.location.origin}?pin=${pin}`;

  return (
    <div className="w-full min-h-[calc(100vh-58px)] flex flex-col justify-between">
      {/* TOP CONTROLS BAR (HOST ONLY) */}
      <div className="flex justify-between items-center px-4 sm:px-6 py-3 bg-[#0b0b0b]/85 backdrop-blur-xl border-b border-[#2a2a2e] text-white">
        <div className="flex items-center space-x-3">
          <span className="font-black text-xl text-white tracking-wide">Kuis <span className="text-[#9a9aa2]">HOST</span></span>
          {pin && (
            <span className="bg-white/20 text-white font-mono px-3 py-1 rounded-full text-sm font-bold">
              PIN: {pin}
            </span>
          )}
        </div>

        <div className="flex items-center space-x-3">
          {step === 'LOBBY' && (
            <div className="flex items-center space-x-2 bg-white/15 px-3 py-1.5 rounded-xl border border-white/20 text-xs font-bold">
              <Music className="w-4 h-4 text-white" />
              <select
                value={selectedLobbyTrack.id}
                onChange={(e) => handleChangeLobbyTrack(e.target.value)}
                className="bg-transparent text-white font-bold outline-none cursor-pointer"
              >
                {LOBBY_TRACKS.map(t => (
                  <option key={t.id} value={t.id} className="text-[#f4f4f5] font-bold">
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {['GET_READY', 'QUESTION', 'RESULT', 'LEADERBOARD'].includes(step) && (
            <button
              onClick={handleFinishGame}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-xs font-black cursor-pointer transition-colors"
              title="Selesaikan permainan sekarang dan langsung tampilkan hasil akhir"
            >
              Selesaikan Permainan
            </button>
          )}

          <button
            onClick={toggleSound}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>
          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
            title="Layar Penuh"
          >
            <Maximize2 className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 1. SELECT QUIZ */}
      {step === 'SELECT_QUIZ' && (
        <div className="max-w-3xl mx-auto my-auto p-6 bg-[#141416] text-[#f4f4f5] rounded-3xl shadow-2xl w-full">
          <div className="mb-1">
            <h2 className="text-2xl font-black text-white">Daftar Kuis Anda</h2>
          </div>
          <p className="text-sm text-[#9a9aa2] mb-6">Pilih kuis yang ingin dipandu, atau tinjau, edit, dan duplikat bank soal.</p>

          {openRooms.length > 0 && (
            <div className="mb-6">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-black text-white flex items-center space-x-2">
                  <Users className="w-4 h-4" />
                  <span>Room Aktif ({openRooms.length})</span>
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#9a9aa2] bg-[#1b1b1e] border border-white/30 px-2 py-0.5 rounded-full">
                  Bisa dilanjutkan
                </span>
              </div>

              <div className="space-y-2 max-h-[28vh] overflow-y-auto pr-1">
                {openRooms.map((room) => (
                  <div
                    key={room.pin}
                    className="border-2 border-white/30 bg-[#141416] rounded-2xl p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center space-x-2 flex-wrap">
                        <span className="font-black text-white">PIN {room.pin}</span>
                        <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                          room.status === 'LOBBY'
                            ? 'bg-[#0d2b21] text-emerald-300 border border-emerald-500/40'
                            : 'bg-[#2a1a0f] text-orange-300 border border-orange-500/40'
                        }`}>
                          {room.status === 'LOBBY' ? 'Menunggu' : 'Sedang Bermain'}
                        </span>
                      </div>
                      <div className="text-xs text-[#c6c6c6] truncate mt-0.5">
                        {room.quizTitle} · {room.playerCount} pemain
                      </div>
                    </div>

                    <div className="flex items-center space-x-1.5 flex-shrink-0">
                      <button
                        onClick={() => handleJoinRoom(room.pin)}
                        className="bg-white hover:bg-[#e5e5e5] text-[#0b0b0c] text-xs font-black px-3 py-2 rounded-xl transition-all cursor-pointer flex items-center space-x-1"
                        title="Lanjutkan room ini"
                      >
                        <Play className="w-3.5 h-3.5 fill-[#0b0b0c]" />
                        <span>Lanjutkan</span>
                      </button>
                      <button
                        onClick={() => handleCloseRoom(room.pin)}
                        className="bg-[#141416] hover:bg-[#2a1113] text-[#6b6b73] hover:text-red-500 border border-[#2a2a2e] p-2 rounded-xl transition-all cursor-pointer"
                        title="Tutup room"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3 max-h-[48vh] overflow-y-auto mb-6 pr-1">
            {quizzes.map((q) => {
              const isSelected = selectedQuiz?.id === q.id;
              const isPreviewOpen = previewQuizId === q.id;

              return (
                <div
                  key={q.id}
                  onClick={() => setSelectedQuiz(q)}
                  className={`p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-white/40 bg-[#141416]/60 shadow-md'
                      : 'border-[#2a2a2e] hover:border-[#3a3a3e]'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <div className="flex-1 pr-3">
                      <div className="flex items-center space-x-2">
                        <h3 className="font-extrabold text-lg text-[#f4f4f5]">{q.title}</h3>
                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-[#0b0b0c] text-white flex items-center justify-center text-xs">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#9a9aa2] mt-0.5">{q.description || 'Kuis interaktif'}</p>
                      <div className="flex items-center space-x-2 mt-2">
                        <span className="text-xs font-bold text-white bg-[#1b1b1e] px-2.5 py-0.5 rounded-full">
                          {q.questions.length} Pertanyaan
                        </span>
                      </div>
                    </div>

                    {/* Action buttons (Preview, Edit, Duplicate, Delete) */}
                    <div className="flex items-center space-x-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => setPreviewQuizId(isPreviewOpen ? null : q.id)}
                        className={`p-2 rounded-xl transition-colors cursor-pointer ${
                          isPreviewOpen ? 'bg-[#0b0b0c] text-white' : 'text-[#9a9aa2] hover:bg-[#1b1b1e]'
                        }`}
                        title="Tinjau Pertanyaan"
                      >
                        {isPreviewOpen ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>

                      <button
                        onClick={() => onEditQuiz(q)}
                        className="p-2 text-[#9a9aa2] hover:text-white hover:bg-[#1b1b1e] rounded-xl transition-colors cursor-pointer"
                        title="Edit Kuis"
                      >
                        <Edit className="w-4 h-4" />
                      </button>

                      <button
                        onClick={(e) => handleDuplicateQuiz(e, q.id)}
                        className="p-2 text-[#9a9aa2] hover:text-white hover:bg-[#1b1b1e] rounded-xl transition-colors cursor-pointer"
                        title="Duplikat Kuis"
                      >
                        <Copy className="w-4 h-4" />
                      </button>

                      <button
                        onClick={(e) => handleDeleteQuiz(e, q.id)}
                        className="p-2 text-[#6b6b73] hover:text-red-500 hover:bg-[#2a1113] rounded-xl transition-colors cursor-pointer"
                        title="Hapus Kuis"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* PREVIEW ACCORDION */}
                  {isPreviewOpen && (
                    <div className="mt-4 pt-3 border-t border-[#2a2a2e] space-y-2 text-xs">
                      <p className="font-extrabold uppercase text-white tracking-wider">Daftar Pertanyaan:</p>
                      {q.questions.map((item, idx) => (
                        <div key={idx} className="bg-[#141416] p-2.5 rounded-xl border border-[#2a2a2e]">
                          <div className="font-bold text-[#f4f4f5]">
                            {idx + 1}. {item.question} <span className="text-[#6b6b73] font-normal">({item.timeLimit}s)</span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 mt-2">
                            {item.options.map((opt, oIdx) => (
                              <div
                                key={oIdx}
                                className={`px-2 py-1 rounded-lg text-xs font-semibold flex items-center justify-between ${
                                  opt.isCorrect
                                    ? 'bg-[#0d2b21] text-emerald-300 border border-emerald-500/40 font-bold'
                                    : 'bg-[#1b1b1e] text-[#c6c6c6]'
                                }`}
                              >
                                <span className="truncate">{opt.text}</span>
                                {opt.isCorrect && <Check className="w-3.5 h-3.5 ml-1 flex-shrink-0" />}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div>
            <button
              onClick={handleStartRoom}
              disabled={!selectedQuiz}
              className="w-full py-3.5 px-6 bg-white hover:bg-[#e5e5e5] text-[#0b0b0c] font-extrabold rounded-xl shadow-lg transition-all cursor-pointer flex items-center justify-center space-x-2 disabled:opacity-50 text-base"
            >
              <Play className="w-5 h-5 fill-[#0b0b0c]" />
              <span>Buka Room Host</span>
            </button>
          </div>
        </div>
      )}

      {/* 2. LOBBY */}
      {step === 'LOBBY' && (
        <div className="flex-1 flex flex-col justify-between p-8 max-w-6xl mx-auto w-full">
          {/* Top Banner with PIN & QR Code (klik untuk memperbesar) */}
          <button
            type="button"
            onClick={() => setShowJoinPopup(true)}
            title="Klik untuk memperbesar QR Code & PIN"
            className="group relative bg-[#141416] text-[#f4f4f5] rounded-3xl p-6 shadow-2xl flex flex-col md:flex-row items-center justify-between gap-6 w-full text-left cursor-pointer hover:shadow-black/40 hover:ring-4 hover:ring-white/30 transition-all"
          >
            <div className="space-y-1 text-center md:text-left">
              <span className="text-xs font-black uppercase tracking-widest text-[#6b6b73]">Bergabung di HP:</span>
              <div className="text-2xl font-black text-white">{window.location.host}</div>
              <p className="text-xs text-[#9a9aa2]">Buka di browser HP atau scan QR Code di samping</p>
            </div>

            <div className="text-center bg-[#101012] border-2 border-[#2a2a2e] px-8 py-3 rounded-2xl shadow-inner">
              <span className="text-xs font-black uppercase tracking-widest text-[#6b6b73] block mb-1">Game PIN</span>
              <div className="text-6xl font-black tracking-widest font-mono text-white">{pin}</div>
            </div>

            <div className="bg-white p-2 rounded-2xl border-2 border-[#2a2a2e] shadow-sm flex items-center justify-center">
              <QRCodeSVG value={joinUrl} size={110} />
            </div>

            <span className="absolute -top-3 right-4 inline-flex items-center space-x-1 bg-white text-[#0b0b0c] text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full shadow-md opacity-0 group-hover:opacity-100 transition-opacity">
              <Maximize2 className="w-3 h-3" />
              <span>Klik untuk perbesar</span>
            </span>
          </button>

          {/* Players joined grid */}
          <div className="my-8 flex-1">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center space-x-2 text-white font-bold text-xl">
                <Users className="w-6 h-6 text-white" />
                <span>Peserta ({players.length}):</span>
              </div>
              {players.length === 0 && (
                <span className="text-white/60 text-sm animate-pulse">Menunggu pemain memasukkan PIN...</span>
              )}
            </div>

            <div className="flex flex-wrap gap-3 max-h-[40vh] overflow-y-auto p-2">
              {sortPlayersByGroup(players).map((p) => (
                <div
                  key={p.id}
                  className="group bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/30 px-5 py-2.5 rounded-2xl text-white font-extrabold text-lg flex items-center space-x-3 shadow-lg animate-pop"
                >
                  <span>{p.name}</span>
                  <button
                    onClick={() => handleKick(p.id)}
                    className="opacity-0 group-hover:opacity-100 hover:text-red-400 transition-opacity cursor-pointer"
                    title="Keluarkan pemain"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Settings: Jumlah Pencari Juara (Podium) */}
          <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 mb-6 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center space-x-3 text-center sm:text-left">
              <div className="w-10 h-10 rounded-xl bg-white text-[#0b0b0c] flex items-center justify-center flex-shrink-0 shadow-md">
                <Trophy className="w-5 h-5" />
              </div>
              <div>
                <span className="font-extrabold text-sm sm:text-base text-white block">
                  Pencari Juara (Podium Akhir)
                </span>
                <span className="text-xs text-white/70">
                  Tentukan berapa banyak juara yang akan diumumkan dan dicatat di riwayat
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-2 bg-black/30 p-1.5 rounded-xl border border-white/15">
              <span className="text-xs font-bold text-white/80 pl-2">Top</span>
              <input
                type="number"
                min={1}
                max={99}
                value={winnerCount}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setWinnerCount(Number.isNaN(val) ? 1 : Math.min(99, Math.max(1, val)));
                }}
                className="w-20 px-3 py-1.5 rounded-lg text-sm font-black bg-[#141416]/95 text-[#f4f4f5] outline-none focus:ring-2 focus:ring-white/40"
              />
            </div>
          </div>

          {/* Action buttons (Tutup Room & Mulai Kuis) */}
          <div className="flex justify-between items-center">
            <button
              onClick={() => handleCloseRoom(pin)}
              className="bg-white/15 hover:bg-white/25 text-white font-bold py-3 px-6 rounded-2xl transition-all cursor-pointer text-sm border border-white/20"
            >
              Tutup Room
            </button>
            <button
              onClick={handleStartGame}
              disabled={players.length === 0}
              className="bg-white hover:bg-[#e5e5e5] disabled:opacity-40 text-[#0b0b0c] font-black text-2xl py-4 px-12 rounded-2xl shadow-2xl transition-all cursor-pointer flex items-center space-x-3"
            >
              <Play className="w-7 h-7 fill-[#0b0b0c]" />
              <span>Mulai Kuis</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. GET READY */}
      {step === 'GET_READY' && (
        <div className="flex-1 flex flex-col justify-center items-center text-center p-8">
          <span className="text-2xl font-black text-white uppercase tracking-widest mb-4">
            Pertanyaan {currentQuestion?.questionIndex + 1} dari {currentQuestion?.totalQuestions}
          </span>
          <h2 className="text-4xl md:text-5xl font-black text-white max-w-4xl leading-tight mb-10 drop-shadow-lg">
            {currentQuestion?.questionText}
          </h2>
          <div className="w-36 h-36 rounded-full border-8 border-white/40 bg-white/10 flex items-center justify-center shadow-2xl animate-pop">
            <span className="text-7xl font-black text-white">{countdown}</span>
          </div>
        </div>
      )}

      {/* 4. ACTIVE QUESTION */}
      {step === 'QUESTION' && currentQuestion && (
        <div className="flex-1 flex flex-col justify-between p-6 max-w-6xl mx-auto w-full">
          {/* Question Text */}
          <div className="bg-[#141416] text-[#f4f4f5] rounded-3xl p-6 text-center shadow-2xl mb-6">
            <h2 className="text-2xl md:text-4xl font-extrabold">{currentQuestion.question}</h2>
          </div>

          {/* Timer & Live Answer Counter */}
          <div className="flex justify-between items-center px-4 mb-6">
            <div className="w-20 h-20 rounded-full border-6 border-white/40 bg-[#141416] text-[#f4f4f5] flex items-center justify-center font-black text-3xl shadow-xl">
              {timeLeft}
            </div>

            <div className="bg-white/20 backdrop-blur-md px-6 py-3 rounded-2xl text-white font-black text-xl shadow-lg border border-white/20">
              {answersCount} / {currentQuestion.totalPlayers} Terjawab
            </div>
          </div>

          {/* Options Grid (2 or 4 Options) */}
          <div className={`grid gap-4 flex-1 max-h-[45vh] ${
            currentQuestion.options.length === 2 ? 'grid-cols-2' : 'grid-cols-1 md:grid-cols-2'
          }`}>
            {currentQuestion.options.map((optText, idx) => {
              const shape = ANSWER_SHAPES[idx] || ANSWER_SHAPES[0];
              return (
                <div
                  key={idx}
                  className={`${shape.bgClass} text-white rounded-3xl p-6 flex items-center space-x-4 shadow-xl border-4 border-black/10`}
                >
                  <div className="scale-125 flex-shrink-0">{shape.svg}</div>
                  <span className="text-2xl md:text-3xl font-extrabold flex-1 leading-snug">{optText}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 5. QUESTION RESULT (STATISTICS BAR CHART) */}
      {step === 'RESULT' && resultData && currentQuestion && (
        <div className="flex-1 flex flex-col justify-between p-6 max-w-6xl mx-auto w-full">
          <div className="bg-[#141416] text-[#f4f4f5] rounded-3xl p-6 text-center shadow-2xl mb-6">
            <h2 className="text-2xl md:text-3xl font-extrabold">{currentQuestion.question}</h2>
          </div>

          {/* Bar Chart Distribution */}
          <div className={`grid gap-4 h-[40vh] items-end px-4 mb-6 ${
            resultData.stats.length === 2 ? 'grid-cols-2 max-w-2xl mx-auto w-full' : 'grid-cols-4'
          }`}>
            {resultData.stats.map((count, idx) => {
              const shape = ANSWER_SHAPES[idx] || ANSWER_SHAPES[0];
              const isCorrect = idx === resultData.correctOptionIndex;
              const maxVal = Math.max(...resultData.stats, 1);
              const heightPct = Math.max((count / maxVal) * 85, 12);

              return (
                <div key={idx} className="flex flex-col items-center h-full justify-end">
                  <div className="font-black text-2xl text-white mb-2">{count}</div>
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full ${shape.bgClass} rounded-2xl flex flex-col items-center justify-between p-3 shadow-xl border-4 ${
                      isCorrect ? 'border-white/30 ring-4 ring-white/30' : 'border-transparent opacity-85'
                    }`}
                  >
                    <div>{isCorrect && <Check className="w-8 h-8 text-white drop-shadow-md stroke-[3]" />}</div>
                    <div>{shape.svg}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Action button */}
          <div className="flex flex-col items-end gap-2">
            <p className="text-xs font-bold text-white/60">
              Kunci jawaban tampil {resultData.durationSeconds || 5} detik, lalu otomatis ke leaderboard.
            </p>
            <button
              onClick={handleAdvance}
              className="bg-[#141416] hover:bg-[#1b1b1e] text-white font-black text-xl py-3 px-8 rounded-2xl shadow-2xl transition-all cursor-pointer flex items-center space-x-2"
            >
              <span>Lihat Leaderboard</span>
              <ArrowRight className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}

      {/* 6. LEADERBOARD TOP 10 */}
      {step === 'LEADERBOARD' && leaderboardData && (
        <div className="flex-1 flex flex-col justify-between p-8 max-w-4xl mx-auto w-full">
          <div className="text-center mb-6">
            <h2 className="text-4xl font-black text-white drop-shadow-md tracking-wider">PAPAN PERINGKAT</h2>
            <p className="text-white/80 font-semibold mt-1">
              Top 10 Pemain Terbaik Sementara · otomatis lanjut dalam {leaderboardData.durationSeconds || 5} detik
            </p>
          </div>

          <div className="space-y-3 flex-1 overflow-y-auto pr-2">
            {leaderboardData.top10.map((p) => (
              <div
                key={p.id}
                className="bg-[#141416] text-[#f4f4f5] rounded-2xl p-4 flex items-center justify-between shadow-xl animate-pop border-l-8 border-white/40"
              >
                <div className="flex items-center space-x-4">
                  <span className="w-9 h-9 rounded-full bg-[#1b1b1e] text-white font-black flex items-center justify-center text-lg">
                    {p.rank}
                  </span>
                  <span className="text-2xl font-black text-[#f4f4f5]">{p.name}</span>
                  {p.streak > 1 && (
                    <span className="inline-flex items-center space-x-1 bg-[#1b1b1e] text-[#c6c6c6] text-xs font-black px-2 py-0.5 rounded-full">
                      <Flame className="w-3.5 h-3.5 fill-white text-[#c6c6c6]" />
                      <span>{p.streak}</span>
                    </span>
                  )}
                </div>

                <div className="text-2xl font-black text-emerald-400">
                  {p.score.toLocaleString()} <span className="text-xs text-[#6b6b73] font-bold uppercase">pts</span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col items-end gap-2 mt-6">
            <p className="text-xs font-bold text-white/60">
              {leaderboardData.isLastQuestion
                ? `Otomatis ke podium dalam ${leaderboardData.durationSeconds || 5} detik.`
                : `Otomatis lanjut ke soal berikutnya dalam ${leaderboardData.durationSeconds || 5} detik.`}
            </p>
            <button
              onClick={handleAdvance}
              className="bg-white hover:bg-[#e5e5e5] text-[#0b0b0c] font-black text-xl py-3 px-8 rounded-2xl shadow-2xl transition-all cursor-pointer flex items-center space-x-2"
            >
              <span>{leaderboardData.isLastQuestion ? 'Lihat Podium Juara!' : 'Soal Berikutnya'}</span>
              <ArrowRight className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}

      {/* 7. PODIUM */}
      {step === 'PODIUM' && podiumData && (
        <div className="flex-1 flex flex-col justify-between items-center p-8 max-w-5xl mx-auto w-full">
          <div className="text-center mb-4">
            <h2 className="text-5xl font-black text-white drop-shadow-md tracking-wider">
              {(podiumData.winnerCount || 10) <= 3 ? 'PODIUM JUARA!' : 'DAFTAR JUARA!'}
            </h2>
            <p className="text-white/80 font-semibold mt-1">
              {podiumData.isEarlyFinish
                ? `Permainan diselesaikan lebih awal · ${podiumData.questionsPlayed ?? 0}/${podiumData.totalQuestions ?? '?'} soal dimainkan`
                : 'Selamat kepada para pemenang!'}
            </p>
          </div>

          {(podiumData.winnerCount || 10) <= 3 ? (
            /* Podium Bars (hanya untuk 1-3 juara) */
            <div className="flex items-end justify-center w-full max-w-3xl h-[45vh] gap-4 mb-6">
              {/* 2nd Place (Only if winnerCount >= 2 and player exists) */}
              {(podiumData.winnerCount || 10) >= 2 && (podiumData.winners?.[1] || podiumData.top3?.[1]) && (
                <div className="flex-1 flex flex-col items-center animate-pop" style={{ animationDelay: '0.2s' }}>
                  <span className="text-xl font-black text-white mb-2 truncate max-w-[150px]">
                    {(podiumData.winners?.[1] || podiumData.top3[1]).name}
                  </span>
                  <span className="text-sm font-extrabold text-[#c6c6c6] mb-2">
                    {(podiumData.winners?.[1] || podiumData.top3[1]).score.toLocaleString()} pts
                  </span>
                  <div className="w-full h-44 bg-[#d4d4d4] text-[#0b0b0c] rounded-t-3xl flex flex-col items-center justify-center shadow-2xl border-t-4 border-white">
                    <span className="text-5xl font-black">2</span>
                  </div>
                </div>
              )}

              {/* 1st Place */}
              {(podiumData.winners?.[0] || podiumData.top3?.[0]) && (
                <div className="flex-1 flex flex-col items-center animate-pop" style={{ animationDelay: '0.6s' }}>
                  <Trophy className="w-12 h-12 text-white mb-1 drop-shadow-lg" />
                  <span className="text-2xl font-black text-white mb-1 truncate max-w-[180px]">
                    {(podiumData.winners?.[0] || podiumData.top3[0]).name}
                  </span>
                  <span className="text-base font-extrabold text-white mb-2">
                    {(podiumData.winners?.[0] || podiumData.top3[0]).score.toLocaleString()} pts
                  </span>
                  <div className="w-full h-64 bg-white text-[#0b0b0c] rounded-t-3xl flex flex-col items-center justify-center shadow-2xl border-t-4 border-white/20">
                    <span className="text-7xl font-black">1</span>
                  </div>
                </div>
              )}

              {/* 3rd Place (Only if winnerCount >= 3 and player exists) */}
              {(podiumData.winnerCount || 10) >= 3 && (podiumData.winners?.[2] || podiumData.top3?.[2]) && (
                <div className="flex-1 flex flex-col items-center animate-pop" style={{ animationDelay: '0.4s' }}>
                  <span className="text-xl font-black text-white mb-2 truncate max-w-[150px]">
                    {(podiumData.winners?.[2] || podiumData.top3[2]).name}
                  </span>
                  <span className="text-sm font-extrabold text-[#c6c6c6] mb-2">
                    {(podiumData.winners?.[2] || podiumData.top3[2]).score.toLocaleString()} pts
                  </span>
                  <div className="w-full h-32 bg-[#3a3a3e] text-white rounded-t-3xl flex flex-col items-center justify-center shadow-2xl border-t-4 border-[#4a4a4e]">
                    <span className="text-4xl font-black">3</span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Daftar Juara (tanpa podium karena lebih dari 3 juara) */
            <div className="w-full max-w-3xl mb-6 animate-pop">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[45vh] overflow-y-auto pr-1">
                {podiumData.winners.map((w) => (
                  <div
                    key={w.rank}
                    className="bg-white/20 backdrop-blur-md border border-white/30 rounded-2xl px-4 py-3 flex items-center space-x-3 text-white shadow-lg"
                  >
                    <span className="w-10 h-10 rounded-xl bg-white text-[#0b0b0c] flex items-center justify-center font-black text-lg flex-shrink-0">
                      {w.rank}
                    </span>
                    <div className="text-left flex-1 min-w-0">
                      <span className="text-[10px] uppercase font-black text-white block">
                        Juara {w.rank}
                      </span>
                      <span className="font-extrabold text-base truncate block">{w.name}</span>
                    </div>
                    <span className="font-black text-[#c6c6c6] text-sm ml-2 flex-shrink-0">
                      {w.score.toLocaleString()} pts
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex space-x-4">
            <button
              onClick={() => {
                soundManager.stopMusic();
                setStep('SELECT_QUIZ');
              }}
              className="bg-[#141416] hover:bg-[#1b1b1e] text-white font-black text-lg py-3 px-8 rounded-2xl shadow-xl transition-all cursor-pointer"
            >
              Mainkan Kuis Lain
            </button>
          </div>
        </div>
      )}

      {/* POPUP JOIN: QR & PIN DIPERBESAR */}
      {showJoinPopup && pin && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowJoinPopup(false)}
        >
          <div
            className="relative bg-[#141416] text-[#f4f4f5] rounded-3xl shadow-2xl w-full max-w-xl p-8 text-center animate-pop max-h-[95vh] overflow-y-auto no-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowJoinPopup(false)}
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-[#1b1b1e] hover:bg-[#2a2a2e] text-[#c6c6c6] flex items-center justify-center transition-colors cursor-pointer"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>

            <span className="text-xs font-black uppercase tracking-widest text-[#6b6b73]">Bergabung di HP</span>
            <div className="text-2xl font-black text-white mt-1">{window.location.host}</div>

            <div className="mt-6 mb-6 flex justify-center">
              <div className="bg-white p-4 rounded-3xl border-2 border-[#2a2a2e] shadow-inner">
                <QRCodeSVG value={joinUrl} size={280} />
              </div>
            </div>

            <span className="text-xs font-black uppercase tracking-widest text-[#6b6b73] block mb-1">Game PIN</span>
            <div className="text-7xl font-black tracking-[0.2em] font-mono text-white leading-none">{pin}</div>
            <p className="text-xs text-[#9a9aa2] mt-4 break-all">{joinUrl}</p>
          </div>
        </div>
      )}
    </div>
  );
}
