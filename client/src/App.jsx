import React, { useState, useEffect } from 'react';
import PlayerView from './components/PlayerView';
import HostView from './components/HostView';
import CreateQuizView from './components/CreateQuizView';
import HistoryView from './components/HistoryView';
import { Monitor, PlusCircle, Lock, Unlock, LogOut, X, KeyRound, History, Pencil } from 'lucide-react';

export default function App() {
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(() => {
    return sessionStorage.getItem('quizzly_admin_auth') === 'true';
  });
  const [mode, setMode] = useState(() => {
    const isAdmin = sessionStorage.getItem('quizzly_admin_auth') === 'true';
    return isAdmin ? 'host' : 'play';
  });
  const [initialPin, setInitialPin] = useState(() => {
    try {
      return (new URLSearchParams(window.location.search).get('pin') || '').trim();
    } catch (e) {
      return '';
    }
  });
  const [editingQuiz, setEditingQuiz] = useState(null);
  const [quizRefreshToken, setQuizRefreshToken] = useState(0);

  // Judul aplikasi di topbar (dapat diedit admin lewat pensil kecil).
  const [appTitle, setAppTitle] = useState('Kuis');
  const [appSubtitle, setAppSubtitle] = useState('PAT 2026');
  const [showTitleEditor, setShowTitleEditor] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [subtitleDraft, setSubtitleDraft] = useState('');
  const [titleSaving, setTitleSaving] = useState(false);
  const [titleError, setTitleError] = useState('');
  const [titleWarning, setTitleWarning] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${import.meta.env.VITE_BACKEND_URL || ''}/api/settings`);
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data) return;
        if (data.title) setAppTitle(String(data.title));
        if (data.subtitle) setAppSubtitle(String(data.subtitle));
      } catch (e) {
        /* pakai judul bawaan */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const openTitleEditor = (e) => {
    e.stopPropagation();
    setTitleDraft(appTitle);
    setSubtitleDraft(appSubtitle);
    setTitleError('');
    setTitleWarning('');
    setShowTitleEditor(true);
  };

  const handleSaveTitle = async (e) => {
    e.preventDefault();
    const nextTitle = titleDraft.trim();
    const nextSubtitle = subtitleDraft.trim();
    if (!nextTitle || !nextSubtitle) {
      setTitleError('Judul dan subjudul tidak boleh kosong.');
      return;
    }
    setTitleSaving(true);
    setTitleError('');
    setTitleWarning('');
    try {
      const res = await fetch(`${import.meta.env.VITE_BACKEND_URL || ''}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: nextTitle, subtitle: nextSubtitle }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan judul.');
      // Judul selalu tersimpan di server; warning hanya soal permanensi di cloud.
      setAppTitle(data.title || nextTitle);
      setAppSubtitle(data.subtitle || nextSubtitle);
      if (data.warning) {
        setTitleWarning(data.warning);
      } else {
        setShowTitleEditor(false);
      }
    } catch (err) {
      setTitleError(err.message || 'Gagal menyimpan judul.');
    } finally {
      setTitleSaving(false);
    }
  };

  const refreshQuizList = () => setQuizRefreshToken((token) => token + 1);

  // Terdeteksi saat dibuka sebagai iframe di pat2026 (seperti app Instan).
  const [isEmbedded] = useState(() => {
    try {
      return window.self !== window.top;
    } catch (e) {
      return true;
    }
  });

  const handleEmbeddedClose = () => {
    try {
      window.parent.postMessage({ type: 'pat-quiz:close' }, '*');
    } catch (e) {
      /* iframe sudah tidak ada */
    }
  };

  // Geser dari tepi kiri layar = kembali (tutup Kuis dan balik ke PAT).
  useEffect(() => {
    if (!isEmbedded) return;
    let tracking = false;
    let startX = 0;
    let startY = 0;
    const onDown = (event) => {
      tracking = event.clientX <= 32;
      startX = event.clientX;
      startY = event.clientY;
    };
    const onUp = (event) => {
      if (!tracking) return;
      tracking = false;
      const dx = event.clientX - startX;
      const dy = Math.abs(event.clientY - startY);
      if (dx >= 64 && dy <= 80) handleEmbeddedClose();
    };
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isEmbedded]);

  // Admin login modal state
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pinParam = params.get('pin');
    const modeParam = params.get('mode');

    if (pinParam) {
      setInitialPin(pinParam);
      setMode('play');
    } else if (modeParam === 'host' || modeParam === 'create') {
      if (isAdminLoggedIn) {
        setMode(modeParam);
      } else {
        setMode('play');
        setShowLoginModal(true);
      }
    }
  }, [isAdminLoggedIn]);

  const handleAdminLoginSubmit = (e) => {
    e.preventDefault();
    if (adminPasswordInput === 'admin123') {
      setIsAdminLoggedIn(true);
      sessionStorage.setItem('quizzly_admin_auth', 'true');
      sessionStorage.removeItem('quizzly_admin_source');
      setShowLoginModal(false);
      setAdminPasswordInput('');
      setLoginError('');
      setMode('host');
    } else {
      setLoginError('Password admin salah! Silakan coba lagi.');
    }
  };

  const handleAdminLogout = () => {
    setIsAdminLoggedIn(false);
    sessionStorage.removeItem('quizzly_admin_auth');
    sessionStorage.removeItem('quizzly_admin_source');
    setEditingQuiz(null);
    setMode('play');
  };

  // Admin otomatis dari PAT 2026.
  // Saat sudah login admin di PAT, halaman induk mengirim pesan
  // `pat-quiz:admin`; Kuis langsung membuka mode admin tanpa perlu sandi.
  // Hanya pesan dari PAT (origin tepercaya + induk iframe) yang diterima.
  useEffect(() => {
    if (!isEmbedded) return;

    let parentOrigin = '';
    try {
      const fromParam = new URLSearchParams(window.location.search).get('patOrigin');
      if (fromParam) parentOrigin = new URL(fromParam).origin;
    } catch (e) {
      parentOrigin = '';
    }

    const isPatOrigin = (origin) => {
      if (!origin) return false;
      if (parentOrigin && origin === parentOrigin) return true;
      try {
        const host = new URL(origin).hostname;
        return (
          host === 'pat2026.vercel.app' ||
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host.endsWith('.vercel.app')
        );
      } catch (e) {
        return false;
      }
    };

    const applyAdminState = (isAdmin) => {
      if (isAdmin) {
        const alreadyAdmin = sessionStorage.getItem('quizzly_admin_auth') === 'true';
        sessionStorage.setItem('quizzly_admin_auth', 'true');
        if (!alreadyAdmin) sessionStorage.setItem('quizzly_admin_source', 'pat');
        setIsAdminLoggedIn(true);
        setShowLoginModal(false);
        setLoginError('');
        setMode('host');
        return;
      }
      // Jangan hapus login manual yang dilakukan langsung di Kuis.
      if (sessionStorage.getItem('quizzly_admin_source') !== 'pat') return;
      sessionStorage.removeItem('quizzly_admin_auth');
      sessionStorage.removeItem('quizzly_admin_source');
      setIsAdminLoggedIn(false);
      setMode('play');
    };

    const onMessage = (event) => {
      // Hanya dari halaman induk (PAT), bukan dari frame/iframe lain.
      if (!event.source || event.source !== window.parent) return;
      if (!isPatOrigin(event.origin)) return;
      const data = event.data;
      if (!data || typeof data !== 'object' || data.type !== 'pat-quiz:admin') return;
      applyAdminState(!!data.admin);
    };

    window.addEventListener('message', onMessage);
    // Minta status terbaru: pesan `load` iframe bisa datang sebelum listener siap.
    try {
      window.parent.postMessage({ type: 'pat-quiz:need-admin' }, parentOrigin || '*');
    } catch (e) {
      /* halaman induk sudah tidak ada */
    }
    return () => window.removeEventListener('message', onMessage);
  }, [isEmbedded]);

  const handleStartCreate = () => {
    if (!isAdminLoggedIn) {
      setShowLoginModal(true);
      return;
    }
    setEditingQuiz(null);
    setMode('create');
  };

  const handleEditQuiz = (quiz) => {
    if (!isAdminLoggedIn) {
      setShowLoginModal(true);
      return;
    }
    setEditingQuiz(quiz);
    setMode('create');
  };

  const handleSelectHost = () => {
    if (!isAdminLoggedIn) {
      setShowLoginModal(true);
      return;
    }
    refreshQuizList();
    setMode('host');
  };

  return (
    <div className="min-h-screen bg-[#0b0b0b] text-[#f4f4f5] flex flex-col font-sans">
      {/* TOPBAR ala PAT 2026 */}
      <header className="h-[58px] shrink-0 sticky top-0 z-50 bg-[#0b0b0b]/85 backdrop-blur-xl border-b border-[#2a2a2e] flex items-center justify-between gap-2 px-3 sm:px-6">
        <div
          onClick={() => {
            if (isAdminLoggedIn) refreshQuizList();
            setMode(isAdminLoggedIn ? 'host' : 'play');
          }}
          className="flex items-center gap-2.5 cursor-pointer select-none min-w-0"
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
            <span className="absolute inline-flex h-full w-full rounded-full bg-white/40" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.35)]" />
          </span>
          <div className="flex items-start gap-1 min-w-0">
            <div className="leading-none min-w-0">
              <span className="block text-[17px] font-extrabold tracking-tight text-white truncate">{appTitle}</span>
              <span className="block text-[9px] font-bold uppercase tracking-[0.18em] text-[#9a9aa2] mt-0.5 truncate">{appSubtitle}</span>
            </div>
            {isAdminLoggedIn && (
              <button
                type="button"
                onClick={openTitleEditor}
                className="shrink-0 rounded-md p-1 text-[#9a9aa2] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title="Edit judul (admin)"
                aria-label="Edit judul aplikasi"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {isAdminLoggedIn ? (
            <nav className="flex items-center gap-0.5 sm:gap-1 bg-[#141416] p-1 rounded-2xl border border-[#2a2a2e]">
              <button
                onClick={handleSelectHost}
                className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl font-bold text-[11px] sm:text-xs transition-all cursor-pointer ${
                  mode === 'host'
                    ? 'bg-white text-[#0b0b0b] shadow-sm'
                    : 'text-[#9a9aa2] hover:text-white hover:bg-[#1b1b1e]'
                }`}
                aria-label="Layar Host"
              >
                <Monitor className="w-3.5 h-3.5" />
                <span className="inline">Host</span>
              </button>

              <button
                onClick={handleStartCreate}
                className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl font-bold text-[11px] sm:text-xs transition-all cursor-pointer ${
                  mode === 'create'
                    ? 'bg-white text-[#0b0b0b] shadow-sm'
                    : 'text-[#9a9aa2] hover:text-white hover:bg-[#1b1b1e]'
                }`}
                aria-label={editingQuiz ? 'Edit Kuis' : 'Buat Kuis'}
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>{editingQuiz ? 'Edit' : 'Buat'}</span>
              </button>

              <button
                onClick={() => setMode('history')}
                className={`flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl font-bold text-[11px] sm:text-xs transition-all cursor-pointer ${
                  mode === 'history'
                    ? 'bg-white text-[#0b0b0b] shadow-sm'
                    : 'text-[#9a9aa2] hover:text-white hover:bg-[#1b1b1e]'
                }`}
                aria-label="Riwayat"
              >
                <History className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Riwayat</span>
              </button>
            </nav>
          ) : (
            <button
              onClick={() => {
                setLoginError('');
                setShowLoginModal(true);
              }}
              className="w-9 h-9 rounded-full bg-[#1b1b1e] hover:bg-[#2a2a2e] text-[#f4f4f5] transition-colors cursor-pointer border border-[#2a2a2e] flex items-center justify-center"
              title="Akses Admin (Host & Pembuat Kuis)"
              aria-label="Akses Admin"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}

          {isAdminLoggedIn && (
            <button
              onClick={handleAdminLogout}
              className="w-9 h-9 rounded-full bg-[#1b1b1e] hover:bg-[#2a2a2e] text-[#9a9aa2] hover:text-white transition-colors cursor-pointer border border-[#2a2a2e] flex items-center justify-center"
              title="Keluar dari mode Admin"
              aria-label="Keluar dari mode Admin"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}

          {isEmbedded && (
            <button
              onClick={handleEmbeddedClose}
              className="w-9 h-9 rounded-full bg-[#1b1b1e] hover:bg-[#2a2a2e] text-[#f4f4f5] transition-colors cursor-pointer border border-[#2a2a2e] flex items-center justify-center"
              title="Tutup dan kembali ke PAT 2026"
              aria-label="Tutup Kuis"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* EDIT JUDUL (ADMIN) */}
      {showTitleEditor && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-pop">
          <div className="bg-[#141416] text-[#f4f4f5] w-full max-w-sm rounded-3xl p-6 shadow-2xl relative border-2 border-[#2a2a2e]">
            <button
              onClick={() => setShowTitleEditor(false)}
              className="absolute top-4 right-4 text-[#6b6b73] hover:text-[#e5e5e5] transition-colors cursor-pointer"
              aria-label="Tutup editor judul"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="text-xl font-black text-white">Edit Judul Aplikasi</h2>
            <p className="text-xs text-[#9a9aa2] font-medium mt-1 mb-5">
              Judul ini tampil di bar atas untuk semua pengguna dan tersimpan permanen.
            </p>

            {titleError && (
              <div className="bg-[#2a1113] border border-red-500/40 text-red-300 px-3 py-2 rounded-xl text-center text-xs font-bold mb-4">
                {titleError}
              </div>
            )}

            {titleWarning && (
              <div className="bg-[#2a2113] border border-amber-500/40 text-amber-200 px-3 py-2 rounded-xl text-center text-xs font-bold mb-4">
                Judul tersimpan. {titleWarning}
              </div>
            )}

            <form onSubmit={handleSaveTitle} className="space-y-4">
              <div>
                <label htmlFor="app-title-input" className="block text-xs font-bold uppercase tracking-wider text-[#9a9aa2] mb-1">
                  Judul Utama
                </label>
                <input
                  id="app-title-input"
                  type="text"
                  required
                  autoFocus
                  maxLength={40}
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') setShowTitleEditor(false); }}
                  placeholder="Mis. Kuis"
                  className="w-full text-center text-lg font-bold py-2.5 px-4 rounded-xl bg-[#1b1b1e] border-2 border-[#2a2a2e] focus:border-white/50 outline-none transition-all"
                />
              </div>

              <div>
                <label htmlFor="app-subtitle-input" className="block text-xs font-bold uppercase tracking-wider text-[#9a9aa2] mb-1">
                  Subjudul
                </label>
                <input
                  id="app-subtitle-input"
                  type="text"
                  required
                  maxLength={40}
                  value={subtitleDraft}
                  onChange={(e) => setSubtitleDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') setShowTitleEditor(false); }}
                  placeholder="Mis. PAT 2026"
                  className="w-full text-center text-lg font-bold py-2.5 px-4 rounded-xl bg-[#1b1b1e] border-2 border-[#2a2a2e] focus:border-white/50 outline-none transition-all"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowTitleEditor(false)}
                  className="flex-1 bg-[#1b1b1e] hover:bg-[#2a2a2e] text-[#f4f4f5] font-extrabold py-3 rounded-xl transition-all cursor-pointer text-sm border border-[#2a2a2e]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={titleSaving}
                  className="flex-1 bg-white hover:bg-[#e5e5e5] active:scale-95 text-[#0b0b0c] font-extrabold py-3 rounded-xl shadow-lg transition-all cursor-pointer text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {titleSaving ? 'Menyimpan…' : 'Simpan Judul'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADMIN LOGIN MODAL */}
      {showLoginModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-pop">
          <div className="bg-[#141416] text-[#f4f4f5] w-full max-w-sm rounded-3xl p-6 shadow-2xl relative border-2 border-[#2a2a2e]">
            <button
              onClick={() => {
                setShowLoginModal(false);
                setAdminPasswordInput('');
                setLoginError('');
              }}
              className="absolute top-4 right-4 text-[#6b6b73] hover:text-[#e5e5e5] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center mb-5">
              <div className="w-14 h-14 bg-[#1b1b1e] text-white rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-inner">
                <KeyRound className="w-7 h-7" />
              </div>
              <h2 className="text-2xl font-black text-white">Akses Admin</h2>
              <p className="text-xs text-[#9a9aa2] font-medium mt-1">
                Masukkan password untuk membuka Layar Host dan Pembuat Kuis.
              </p>
            </div>

            {loginError && (
              <div className="bg-[#2a1113] border border-red-500/40 text-red-300 px-3 py-2 rounded-xl text-center text-xs font-bold mb-4 animate-shake">
                {loginError}
              </div>
            )}

            <form onSubmit={handleAdminLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#9a9aa2] mb-1">
                  Password Admin
                </label>
                <input
                  type="password"
                  required
                  autoFocus
                  value={adminPasswordInput}
                  onChange={(e) => setAdminPasswordInput(e.target.value)}
                  placeholder="Masukkan password..."
                  className="w-full text-center text-lg font-bold py-2.5 px-4 rounded-xl bg-[#1b1b1e] border-2 border-[#2a2a2e] focus:border-white/50 outline-none transition-all"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-white hover:bg-[#e5e5e5] active:scale-95 text-[#0b0b0c] font-extrabold py-3 rounded-xl shadow-lg transition-all cursor-pointer text-sm"
              >
                Masuk sebagai Admin
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <main className="flex-1 flex flex-col">
        {mode === 'play' && <PlayerView initialPin={initialPin} />}

        {/* Keep HostView persistently mounted when admin is logged in so changing tabs doesn't destroy the active room or PIN */}
        {isAdminLoggedIn && (
          <div className={`flex-1 flex flex-col ${mode === 'host' ? '' : 'hidden'}`}>
            <HostView
              onSwitchToCreate={handleStartCreate}
              onEditQuiz={handleEditQuiz}
              refreshToken={quizRefreshToken}
            />
          </div>
        )}

        {mode === 'create' && isAdminLoggedIn && (
          <CreateQuizView
            quizToEdit={editingQuiz}
            onBack={() => {
              setEditingQuiz(null);
              refreshQuizList();
              setMode('host');
            }}
            onHostCreatedQuiz={() => {
              setEditingQuiz(null);
              refreshQuizList();
              setMode('host');
            }}
          />
        )}

        {mode === 'history' && isAdminLoggedIn && (
          <HistoryView />
        )}
      </main>
    </div>
  );
}
