import React, { useState, useEffect } from 'react';
import { socket } from '../services/socket';
import { ANSWER_SHAPES, generateRandomNickname } from '../constants/theme';
import { CheckCircle2, XCircle, Flame, Trophy, Dices } from 'lucide-react';

export default function PlayerView({ initialPin = '' }) {
  // Nama grup dari PAT (mis. "Grup 3") dibawa lewat ?name=... saat kuis dibuka
  // di dalam PAT. Tetap bisa diedit peserta.
  const patName = (() => {
    try {
      return (new URLSearchParams(window.location.search).get('name') || '').trim().slice(0, 24);
    } catch (e) {
      return '';
    }
  })();
  const [step, setStep] = useState(initialPin ? 'ENTER_NAME' : 'ENTER_PIN');
  const [pin, setPin] = useState(initialPin);
  const [nickname, setNickname] = useState(patName);
  const [errorMsg, setErrorMsg] = useState('');
  const [countdown, setCountdown] = useState(5);
  const [optionsCount, setOptionsCount] = useState(4);
  const [selectedOption, setSelectedOption] = useState(null);
  const [roundResult, setRoundResult] = useState(null);
  const [leaderboardData, setLeaderboardData] = useState(null);
  const [finalPodium, setFinalPodium] = useState(null);

  useEffect(() => {
    // Socket event listeners for player
    socket.on('player:join_error', ({ message }) => {
      setErrorMsg(message);
    });

    socket.on('player:join_success', ({ pin, nickname }) => {
      setPin(pin);
      setNickname(nickname);
      setStep('LOBBY');
      setErrorMsg('');
    });

    socket.on('player:kicked', ({ message }) => {
      alert(message);
      setStep('ENTER_PIN');
      setSelectedOption(null);
    });

    socket.on('player:room_closed', ({ message }) => {
      alert(message || 'Room telah ditutup oleh host.');
      setStep('ENTER_PIN');
      setPin('');
      setNickname(patName);
      setErrorMsg('');
      setSelectedOption(null);
      setRoundResult(null);
      setFinalPodium(null);
    });

    socket.on('player:get_ready', ({ countdown }) => {
      setStep('GET_READY');
      setCountdown(countdown);
      setSelectedOption(null);
      setRoundResult(null);
      setLeaderboardData(null);
    });

    socket.on('player:get_ready_tick', ({ countdown }) => {
      setCountdown(countdown);
    });

    socket.on('player:question_start', ({ optionsCount }) => {
      setStep('QUESTION');
      setOptionsCount(optionsCount || 4);
      setSelectedOption(null);
    });

    socket.on('player:answer_recorded', ({ selectedOptionIndex }) => {
      setSelectedOption(selectedOptionIndex);
      setStep('SUBMITTED');
    });

    socket.on('player:round_result', (data) => {
      setRoundResult(data);
      setStep('ROUND_RESULT');
    });

    socket.on('player:leaderboard', (data) => {
      if (data) {
        setLeaderboardData(data);
        setStep('LEADERBOARD');
      }
    });

    socket.on('player:podium', (data) => {
      setFinalPodium(data);
      setStep('PODIUM');
    });

    return () => {
      socket.off('player:join_error');
      socket.off('player:join_success');
      socket.off('player:kicked');
      socket.off('player:room_closed');
      socket.off('player:get_ready');
      socket.off('player:get_ready_tick');
      socket.off('player:question_start');
      socket.off('player:answer_recorded');
      socket.off('player:round_result');
      socket.off('player:leaderboard');
      socket.off('player:podium');
    };
  }, []);

  // Nama grup dari PAT wajib ikut terkirim. Peserta boleh menambah teks;
  // teks tambahan tidak menggantikan nama grup.
  const composeNickname = (raw) => {
    const value = String(raw || '').trim();
    if (!patName) return value.slice(0, 28);
    if (!value) return patName;
    let rest = value;
    if (rest.toLowerCase().startsWith(patName.toLowerCase())) {
      rest = rest.slice(patName.length).replace(/^[\s\-–—:|.]+/, '');
    }
    return (patName + (rest ? ' ' + rest : '')).slice(0, 28);
  };

  const handleJoin = (e) => {
    e.preventDefault();
    if (!pin.trim() || !nickname.trim()) {
      setErrorMsg('PIN dan Nickname wajib diisi!');
      return;
    }
    setErrorMsg('');
    const finalName = composeNickname(nickname);
    setNickname(finalName);
    socket.emit('player:join', { pin: pin.trim(), nickname: finalName });
  };

  const handleSelectOption = (idx) => {
    if (selectedOption !== null) return;
    if (navigator.vibrate) navigator.vibrate(50);
    setSelectedOption(idx);
    setStep('SUBMITTED');
    socket.emit('player:submit_answer', { pin, optionIndex: idx });
  };

  const handleRandomizeName = () => {
    const randomName = generateRandomNickname();
    setNickname(composeNickname(randomName));
  };

  return (
    <div className="min-h-[calc(100vh-58px)] flex flex-col justify-center items-center p-4 bg-[#0b0b0b]">
      {/* 1. ENTER PIN / NICKNAME */}
      {(step === 'ENTER_PIN' || step === 'ENTER_NAME') && (
        <div className="w-full max-w-sm bg-[#141416] text-[#f4f4f5] rounded-3xl p-6 shadow-2xl animate-pop">
          <div className="text-center mb-6">
            <h1 className="text-3xl font-extrabold text-white tracking-wide">Kuis</h1>
            <p className="text-sm text-[#9a9aa2] font-medium mt-1">Gabung & Mainkan Kuis Bersama</p>
          </div>

          {errorMsg && (
            <div className="bg-[#2a1113] border border-red-500/50 text-red-300 px-3 py-2 rounded-xl text-center text-sm font-semibold mb-4">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#9a9aa2] mb-1">Game PIN</label>
              <input
                type="text"
                pattern="[0-9]*"
                inputMode="numeric"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Contoh: 1234"
                className="w-full text-center text-2xl font-black tracking-widest py-3 px-4 rounded-xl border-2 border-[#2a2a2e] focus:border-white/50 outline-none transition-all"
                autoFocus={!pin}
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#9a9aa2]">Nama / Nickname</label>
                <button
                  type="button"
                  onClick={handleRandomizeName}
                  className="inline-flex items-center space-x-1 text-xs font-bold text-white hover:text-[#c6c6c6] cursor-pointer"
                  title="Pilih nama acak lucu"
                >
                  <Dices className="w-3.5 h-3.5" />
                  <span>Nama Acak</span>
                </button>
              </div>

              <input
                type="text"
                maxLength={28}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                onBlur={() => setNickname(composeNickname(nickname))}
                placeholder="Ketik nama atau klik Nama Acak..."
                className="w-full text-center text-lg font-bold py-3 px-4 rounded-xl border-2 border-[#2a2a2e] focus:border-white/50 outline-none transition-all"
                autoFocus={!!pin}
              />
              {patName && (
                <p className="text-[10px] font-bold text-[#9a9aa2] mt-1 text-center">
                  Nama grup <span className="text-white">{patName}</span> selalu ikut terkirim; tambahan nama boleh diedit.
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full bg-white hover:bg-[#e5e5e5] active:scale-95 text-[#0b0b0c] font-extrabold text-lg py-3 rounded-xl shadow-lg transition-all cursor-pointer"
            >
              Masuk Permainan
            </button>
          </form>
        </div>
      )}

      {/* 2. LOBBY WAITING SCREEN */}
      {step === 'LOBBY' && (
        <div className="text-center max-w-sm bg-white/10 backdrop-blur-md p-8 rounded-3xl border border-white/20 animate-pop">
          <div className="w-20 h-20 bg-[#141416] text-white rounded-full flex items-center justify-center font-black text-3xl mx-auto shadow-xl mb-4">
            {nickname.charAt(0).toUpperCase()}
          </div>
          <h2 className="text-2xl font-black text-white">Kamu Sudah Masuk!</h2>
          <p className="text-lg font-bold text-white mt-1">{nickname}</p>
          <div className="mt-6 flex items-center justify-center space-x-2 text-white/80 text-sm">
            <span className="w-2.5 h-2.5 bg-emerald-400 rounded-full animate-ping"></span>
            <span>Lihat namamu di layar proyektor host...</span>
          </div>
        </div>
      )}

      {/* 3. GET READY */}
      {step === 'GET_READY' && (
        <div className="text-center animate-pop">
          <p className="text-lg font-extrabold text-white/80 uppercase tracking-widest mb-2">Bersiaplah!</p>
          <div className="w-32 h-32 rounded-full border-8 border-white/40 bg-white/10 flex items-center justify-center mx-auto shadow-2xl">
            <span className="text-6xl font-black text-white">{countdown}</span>
          </div>
        </div>
      )}

      {/* 4. QUESTION CONTROLLER (2 OR 4 BIG BUTTONS) */}
      {step === 'QUESTION' && (
        <div className={`w-full max-w-lg h-[75vh] p-2 gap-3 ${
          optionsCount === 2 ? 'flex flex-col' : 'grid grid-cols-2'
        }`}>
          {ANSWER_SHAPES.slice(0, optionsCount).map((shape) => (
            <button
              key={shape.index}
              onClick={() => handleSelectOption(shape.index)}
              className={`${shape.bgClass} ${shape.activeClass} text-white rounded-3xl flex items-center justify-center shadow-2xl active:scale-95 transition-transform cursor-pointer border-4 border-black/10 flex-1`}
            >
              <div className={optionsCount === 2 ? 'scale-175' : 'scale-150'}>
                {shape.svg}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* 5. SUBMITTED STATE */}
      {step === 'SUBMITTED' && selectedOption !== null && (
        <div className="text-center max-w-sm p-6 animate-pop">
          <div
            className={`w-28 h-28 rounded-3xl ${ANSWER_SHAPES[selectedOption]?.bgClass} flex items-center justify-center mx-auto shadow-2xl mb-6`}
          >
            <div className="scale-150">{ANSWER_SHAPES[selectedOption]?.svg}</div>
          </div>
          <h2 className="text-2xl font-black text-white">Jawaban Terkirim!</h2>
          <p className="text-white/80 font-medium mt-2">Menunggu pemain lain & waktu habis...</p>
          <div className="mt-6 flex justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-4 border-white border-t-transparent"></div>
          </div>
        </div>
      )}

      {/* 6. ROUND RESULT FEEDBACK */}
      {step === 'ROUND_RESULT' && roundResult && (
        <div
          className={`w-full max-w-md rounded-3xl p-8 text-center text-white shadow-2xl animate-pop ${
            roundResult.isCorrect ? 'bg-[#26890c]' : 'bg-[#e21b3c]'
          }`}
        >
          <div className="flex justify-center mb-4">
            {roundResult.isCorrect ? (
              <CheckCircle2 className="w-24 h-24 text-white drop-shadow-md" />
            ) : (
              <XCircle className="w-24 h-24 text-white drop-shadow-md" />
            )}
          </div>

          <h2 className="text-3xl font-black">
            {roundResult.isCorrect ? 'BENAR!' : 'SALAH!'}
          </h2>

          <div className="my-6 bg-black/20 rounded-2xl p-4 space-y-2">
            <div className="text-4xl font-extrabold text-white">
              +{roundResult.pointsEarned.toLocaleString()}
            </div>
            <p className="text-xs uppercase tracking-wider font-bold text-white/80">Poin Diperoleh</p>

            <div className="pt-2 border-t border-white/20 flex justify-around text-sm font-bold">
              <div>
                <span>Total: </span>
                <span className="text-[#c6c6c6]">{roundResult.totalScore.toLocaleString()}</span>
              </div>
              <div>
                <span>Peringkat: </span>
                <span className="text-white">#{roundResult.rank}</span>
              </div>
            </div>
          </div>

          {roundResult.correctOptionIndex != null && ANSWER_SHAPES[roundResult.correctOptionIndex] && (
            <div className="flex items-center justify-center gap-3 mb-4 bg-black/20 rounded-2xl px-4 py-2.5">
              <span className={`flex items-center justify-center rounded-xl p-1.5 ${ANSWER_SHAPES[roundResult.correctOptionIndex].bgClass}`}>
                {ANSWER_SHAPES[roundResult.correctOptionIndex].svg}
              </span>
              <span className="text-left leading-tight">
                <span className="block text-[10px] uppercase tracking-wider font-bold text-white/80">Kunci Jawaban</span>
                <span className="block text-base font-black text-white">{ANSWER_SHAPES[roundResult.correctOptionIndex].label}</span>
              </span>
            </div>
          )}

          {roundResult.streak > 1 && (
            <div className="inline-flex items-center space-x-1 bg-white text-[#0b0b0c] font-black px-4 py-1.5 rounded-full text-sm shadow-md animate-bounce">
              <Flame className="w-4 h-4 fill-black" />
              <span>{roundResult.streak} Jawaban Benar Beruntun!</span>
            </div>
          )}

          <p className="text-xs text-white/70 mt-4">Lihat papan peringkat di layar utama host</p>
        </div>
      )}

      {/* 6b. LEADERBOARD ANTAR-SOAL */}
      {step === 'LEADERBOARD' && leaderboardData && (
        <div className="w-full max-w-md animate-pop">
          <div className="text-center mb-4">
            <h2 className="text-2xl font-black text-white tracking-wide">PAPAN PERINGKAT</h2>
            <p className="text-sm text-white/70 font-semibold mt-1">
              {leaderboardData.isLastQuestion
                ? 'Soal terakhir selesai — podium sebentar lagi…'
                : `Soal berikutnya mulai dalam ${leaderboardData.durationSeconds || 5} detik…`}
            </p>
          </div>
          <div className="space-y-2">
            {(leaderboardData.top10 || []).map((p) => (
              <div
                key={p.id}
                className={`bg-[#141416] text-[#f4f4f5] rounded-2xl px-4 py-3 flex items-center justify-between shadow-xl border-2 ${
                  p.name === nickname ? 'border-white/70' : 'border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 shrink-0 rounded-full bg-white/10 flex items-center justify-center font-black text-sm">{p.rank}</span>
                  <span className="font-black truncate">{p.name}</span>
                </span>
                <span className="font-black text-emerald-400 shrink-0">{p.score.toLocaleString()} pts</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. PODIUM FINAL */}
      {step === 'PODIUM' && finalPodium && (
        <div className="w-full max-w-sm bg-[#141416] text-[#f4f4f5] rounded-3xl p-8 text-center shadow-2xl animate-pop">
          <div className="w-20 h-20 bg-white text-[#0b0b0c] rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg">
            <Trophy className="w-10 h-10" />
          </div>

          <h2 className="text-2xl font-black text-white">Game Selesai!</h2>
          {finalPodium.isEarlyFinish && (
            <p className="text-xs font-bold text-amber-300 mt-1">
              Diselesaikan lebih awal oleh host · {finalPodium.questionsPlayed ?? 0}/{finalPodium.totalQuestions ?? '?'} soal dimainkan
            </p>
          )}
          <p className="text-[#c6c6c6] font-bold mt-1 text-sm">
            {finalPodium.isWinner ? `🎉 Selamat! Kamu Juara ${finalPodium.rank}!` : 'Kamu finis di peringkat:'}
          </p>

          <div className="text-6xl font-black text-[#e21b3c] my-4">
            #{finalPodium.rank}
          </div>

          <div className="bg-[#1b1b1e] rounded-2xl p-4 font-bold text-[#e5e5e5]">
            Total Skor: <span className="text-emerald-400 text-xl font-extrabold">{finalPodium.totalScore.toLocaleString()}</span>
          </div>

          <p className="text-xs text-[#6b6b73] mt-6">Terima kasih sudah bermain di Kuis PAT 2026! 🎉</p>
        </div>
      )}
    </div>
  );
}
