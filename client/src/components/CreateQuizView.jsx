import React, { useState, useEffect } from 'react';
import { ANSWER_SHAPES } from '../constants/theme';
import { Plus, Trash2, CheckCircle2, Save, ArrowLeft, Play, Copy, HelpCircle, Shuffle, ChevronUp, ChevronDown } from 'lucide-react';

export default function CreateQuizView({ onBack, onHostCreatedQuiz, quizToEdit = null }) {
  const [title, setTitle] = useState(quizToEdit ? quizToEdit.title : '');
  const [description, setDescription] = useState(quizToEdit ? quizToEdit.description || '' : '');
  const [questions, setQuestions] = useState(
    quizToEdit && quizToEdit.questions?.length > 0
      ? quizToEdit.questions.map(q => ({
          ...q,
          type: q.options?.length === 2 ? 'true_false' : 'multiple_choice'
        }))
      : [
          {
            id: 'q-1',
            type: 'multiple_choice',
            question: '',
            timeLimit: 20,
            options: [
              { text: '', isCorrect: true },
              { text: '', isCorrect: false },
              { text: '', isCorrect: false },
              { text: '', isCorrect: false }
            ]
          }
        ]
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedQuiz, setSavedQuiz] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const handleAddQuestion = (type = 'multiple_choice') => {
    const newOptions = type === 'true_false'
      ? [
          { text: 'Salah', isCorrect: false },
          { text: 'Benar', isCorrect: true }
        ]
      : [
          { text: '', isCorrect: true },
          { text: '', isCorrect: false },
          { text: '', isCorrect: false },
          { text: '', isCorrect: false }
        ];

    setQuestions([
      ...questions,
      {
        id: `q-${Date.now()}`,
        type,
        question: '',
        timeLimit: 20,
        options: newOptions
      }
    ]);
  };

  const handleDuplicateQuestion = (idx) => {
    const q = questions[idx];
    const cloned = {
      ...q,
      id: `q-${Date.now()}`,
      options: q.options.map(o => ({ ...o }))
    };
    const nextQuestions = [...questions];
    nextQuestions.splice(idx + 1, 0, cloned);
    setQuestions(nextQuestions);
  };

  const handleShuffleQuestions = () => {
    if (questions.length < 2) return;
    const shuffled = [...questions];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setQuestions(shuffled);
  };

  const handleMoveQuestion = (idx, direction) => {
    const target = idx + direction;
    if (target < 0 || target >= questions.length) return;
    const next = [...questions];
    [next[idx], next[target]] = [next[target], next[idx]];
    setQuestions(next);
  };

  const handleToggleQuestionType = (qIdx, newType) => {
    const updated = [...questions];
    const q = updated[qIdx];
    q.type = newType;
    if (newType === 'true_false') {
      q.options = [
        { text: 'Salah', isCorrect: false },
        { text: 'Benar', isCorrect: true }
      ];
    } else {
      q.options = [
        { text: '', isCorrect: true },
        { text: '', isCorrect: false },
        { text: '', isCorrect: false },
        { text: '', isCorrect: false }
      ];
    }
    setQuestions(updated);
  };

  const handleRemoveQuestion = (idx) => {
    if (questions.length <= 1) {
      alert('Kuis harus memiliki minimal 1 pertanyaan!');
      return;
    }
    setQuestions(questions.filter((_, i) => i !== idx));
  };

  const handleQuestionTextChange = (idx, text) => {
    const updated = [...questions];
    updated[idx].question = text;
    setQuestions(updated);
  };

  const handleTimeLimitChange = (idx, sec) => {
    const updated = [...questions];
    updated[idx].timeLimit = Number(sec);
    setQuestions(updated);
  };

  const handleOptionTextChange = (qIdx, optIdx, text) => {
    const updated = [...questions];
    updated[qIdx].options[optIdx].text = text;
    setQuestions(updated);
  };

  const handleSetCorrectOption = (qIdx, optIdx) => {
    const updated = [...questions];
    updated[qIdx].options = updated[qIdx].options.map((opt, i) => ({
      ...opt,
      isCorrect: i === optIdx
    }));
    setQuestions(updated);
  };

  const handleSaveQuiz = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Judul kuis tidak boleh kosong!');
      return;
    }

    // Validation
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.question.trim()) {
        setErrorMsg(`Pertanyaan nomor ${i + 1} masih kosong!`);
        return;
      }
      const filledOptions = q.options.filter(o => o.text.trim().length > 0);
      if (filledOptions.length < 2) {
        setErrorMsg(`Pertanyaan nomor ${i + 1} harus memiliki minimal 2 pilihan jawaban!`);
        return;
      }
      const hasCorrect = q.options.some(o => o.isCorrect && o.text.trim().length > 0);
      if (!hasCorrect) {
        setErrorMsg(`Pertanyaan nomor ${i + 1} belum memilih kunci jawaban yang benar!`);
        return;
      }
    }

    setErrorMsg('');
    setIsSaving(true);

    const isEditMode = !!quizToEdit;
    const url = isEditMode
      ? `${import.meta.env.VITE_BACKEND_URL || ''}/api/quizzes/${quizToEdit.id}`
      : `${import.meta.env.VITE_BACKEND_URL || ''}/api/quizzes`;
    const method = isEditMode ? 'PUT' : 'POST';

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          questions
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan kuis ke server.');
      }
      setSavedQuiz(data);
    } catch (err) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat menyimpan kuis.');
    } finally {
      setIsSaving(false);
    }
  };

  if (savedQuiz) {
    return (
      <div className="max-w-xl mx-auto my-12 p-8 bg-[#141416] text-[#f4f4f5] rounded-3xl shadow-2xl text-center animate-pop">
        <div className="w-16 h-16 bg-[#0d2b21] text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h2 className="text-3xl font-black text-white">
          {quizToEdit ? 'Perubahan Kuis Disimpan!' : 'Kuis Berhasil Dibuat!'}
        </h2>
        <p className="text-lg font-bold text-[#e5e5e5] mt-2">{savedQuiz.title}</p>
        <p className="text-sm text-[#9a9aa2] mb-8">{savedQuiz.questions.length} Pertanyaan tersimpan di server.</p>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={onBack}
            className="flex-1 py-3 px-4 border-2 border-[#3a3a3e] hover:bg-[#1b1b1e] font-bold rounded-xl transition-all cursor-pointer"
          >
            Kembali ke Daftar Kuis
          </button>
          <button
            onClick={() => onHostCreatedQuiz(savedQuiz)}
            className="flex-1 py-3 px-4 bg-white hover:bg-[#e5e5e5] text-[#0b0b0c] font-extrabold rounded-xl shadow-lg transition-all cursor-pointer flex items-center justify-center space-x-2"
          >
            <Play className="w-5 h-5 fill-[#0b0b0c]" />
            <span>Host Kuis Ini Sekarang</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-4xl mx-auto p-3 sm:p-4 md:p-8">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <button
          onClick={onBack}
          className="inline-flex items-center space-x-2 bg-white/10 hover:bg-white/20 text-white font-bold px-4 py-2 rounded-xl transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali</span>
        </button>
        <h1 className="text-2xl md:text-3xl font-black text-white">
          {quizToEdit ? 'Edit Kuis' : 'Buat Kuis Baru'}
        </h1>
      </div>

      {errorMsg && (
        <div className="bg-red-500/90 text-white font-bold p-4 rounded-2xl mb-6 shadow-lg border border-red-500/40">
          ⚠️ {errorMsg}
        </div>
      )}

      <form onSubmit={handleSaveQuiz} className="space-y-6">
        {/* Title & Description Card */}
        <div className="bg-[#141416] text-[#f4f4f5] rounded-3xl p-6 shadow-xl space-y-4">
          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-[#9a9aa2] mb-1">
              Judul Kuis *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Kuis Cerdas Cermat Kemerdekaan"
              className="w-full text-xl font-bold py-2.5 px-4 rounded-xl border-2 border-[#2a2a2e] focus:border-white/50 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-[#9a9aa2] mb-1">
              Deskripsi Singkat (Opsional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Deskripsi singkat tentang kuis ini..."
              className="w-full text-sm font-medium py-2 px-4 rounded-xl border-2 border-[#2a2a2e] focus:border-white/50 outline-none"
            />
          </div>
        </div>

        {/* Questions List */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-bold uppercase tracking-wider text-[#9a9aa2]">
            {questions.length} soal · urutan saat ini tampil di bawah
          </p>
          <button
            type="button"
            onClick={handleShuffleQuestions}
            disabled={questions.length < 2}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white text-[#0b0b0b] text-xs font-black hover:bg-[#e5e5e5] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            title="Acak urutan semua soal (klik lagi untuk acak ulang)"
          >
            <Shuffle className="w-4 h-4" />
            Acak Urutan Soal
          </button>
        </div>

        <div className="space-y-6">
          {questions.map((q, qIdx) => (
            <div key={q.id} className="w-full min-w-0 bg-[#141416] text-[#f4f4f5] rounded-3xl p-4 sm:p-6 shadow-xl border-2 border-[#2a2a2e]">
              <div className="flex flex-wrap justify-between items-center gap-3 mb-3">
                <span className="font-black text-lg text-white">
                  Soal #{qIdx + 1}
                </span>

                <div className="flex flex-wrap items-center space-x-2">
                  {/* Question Type Toggle */}
                  <div className="bg-[#1b1b1e] p-1 rounded-xl flex items-center text-xs font-bold shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleQuestionType(qIdx, 'multiple_choice')}
                      className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                        q.type === 'multiple_choice'
                          ? 'bg-[#0b0b0c] text-white shadow'
                          : 'text-[#c6c6c6] hover:text-[#f4f4f5]'
                      }`}
                    >
                      4 Opsi
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleQuestionType(qIdx, 'true_false')}
                      className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                        q.type === 'true_false'
                          ? 'bg-[#0b0b0c] text-white shadow'
                          : 'text-[#c6c6c6] hover:text-[#f4f4f5]'
                      }`}
                    >
                      Benar/Salah
                    </button>
                  </div>

                  {/* Time limit dropdown */}
                  <div className="flex items-center space-x-1.5 bg-[#1b1b1e] px-3 py-1.5 rounded-xl text-sm font-bold">
                    <span className="text-[#9a9aa2] text-xs">Waktu:</span>
                    <select
                      value={q.timeLimit}
                      onChange={(e) => handleTimeLimitChange(qIdx, e.target.value)}
                      className="bg-transparent border-0 font-extrabold text-white outline-none cursor-pointer text-xs"
                    >
                      <option value={5}>5s</option>
                      <option value={10}>10s</option>
                      <option value={15}>15s</option>
                      <option value={20}>20s</option>
                      <option value={30}>30s</option>
                      <option value={60}>60s</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleMoveQuestion(qIdx, -1)}
                    disabled={qIdx === 0}
                    className="p-1.5 text-[#6b6b73] hover:text-[#e5e5e5] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    title="Pindah soal ini ke atas"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMoveQuestion(qIdx, 1)}
                    disabled={qIdx === questions.length - 1}
                    className="p-1.5 text-[#6b6b73] hover:text-[#e5e5e5] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    title="Pindah soal ini ke bawah"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDuplicateQuestion(qIdx)}
                    className="p-1.5 text-[#6b6b73] hover:text-[#e5e5e5] transition-colors cursor-pointer"
                    title="Duplikat pertanyaan ini"
                  >
                    <Copy className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemoveQuestion(qIdx)}
                    className="p-1.5 text-[#6b6b73] hover:text-red-500 transition-colors cursor-pointer"
                    title="Hapus soal"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Question Text */}
              <input
                type="text"
                required
                value={q.question}
                onChange={(e) => handleQuestionTextChange(qIdx, e.target.value)}
                placeholder="Ketik pertanyaan kuis di sini..."
                className="w-full text-lg font-bold py-3 px-4 rounded-2xl border-2 border-[#2a2a2e] focus:border-white/50 outline-none mb-4"
              />

              {/* Options Grid */}
              <div className={`grid gap-3 ${q.options.length === 2 ? 'grid-cols-2' : 'grid-cols-1 md:grid-cols-2'}`}>
                {q.options.map((opt, optIdx) => {
                  const shape = ANSWER_SHAPES[optIdx];
                  return (
                    <div
                      key={optIdx}
                      className={`flex min-w-0 items-center p-2.5 rounded-2xl border-2 transition-all ${
                        opt.isCorrect
                          ? 'border-emerald-500/60 bg-[#0d2b21]'
                          : 'border-[#2a2a2e]'
                      }`}
                    >
                      {/* Shape Icon */}
                      <div className={`w-10 h-10 rounded-xl ${shape.bgClass} flex items-center justify-center flex-shrink-0 text-white p-2 shadow-sm`}>
                        {shape.svg}
                      </div>

                      {/* Option Text Input */}
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => handleOptionTextChange(qIdx, optIdx, e.target.value)}
                        placeholder={`Pilihan ${shape.label}...`}
                        className="min-w-0 flex-1 mx-2 text-sm font-bold bg-transparent border-0 outline-none text-[#f4f4f5]"
                      />

                      {/* Correct Answer Checkbox button */}
                      <button
                        type="button"
                        onClick={() => handleSetCorrectOption(qIdx, optIdx)}
                        className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-all cursor-pointer ${
                          opt.isCorrect
                            ? 'bg-emerald-500 border-emerald-500/60 text-white shadow-md'
                            : 'border-[#3a3a3e] text-transparent hover:border-[#4a4a4e]'
                        }`}
                        title="Tandai sebagai jawaban benar"
                      >
                        <CheckCircle2 className="w-5 h-5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Buttons */}
        <div className="flex flex-col sm:flex-row gap-3 pt-4">
          <button
            type="button"
            onClick={() => handleAddQuestion('multiple_choice')}
            className="flex-1 py-3 px-4 border-2 border-dashed border-white/60 hover:border-white text-white font-extrabold rounded-2xl transition-all flex items-center justify-center space-x-2 cursor-pointer hover:bg-white/10"
          >
            <Plus className="w-5 h-5" />
            <span className="hidden sm:inline">Tambah Pilihan Ganda (4 Opsi)</span>
            <span className="sm:hidden">Tambah Pilihan Ganda</span>
          </button>

          <button
            type="button"
            onClick={() => handleAddQuestion('true_false')}
            className="flex-1 py-3 px-4 border-2 border-dashed border-white/30 hover:border-white/30 text-white font-extrabold rounded-2xl transition-all flex items-center justify-center space-x-2 cursor-pointer hover:bg-white/10"
          >
            <Plus className="w-5 h-5" />
            <span className="hidden sm:inline">Tambah Benar/Salah (2 Opsi)</span>
            <span className="sm:hidden">Tambah Benar/Salah</span>
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className="flex-1 py-3 px-6 bg-white hover:bg-[#e5e5e5] text-[#0b0b0c] font-black text-lg rounded-2xl shadow-xl transition-all flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-5 h-5" />
            <span>{isSaving ? 'Menyimpan...' : (quizToEdit ? 'Simpan Perubahan' : 'Simpan Kuis')}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
