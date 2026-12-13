// Jembatan ke PAT 2026.
//
// Saat kuis dibuka di dalam iframe PAT (tab Kuis), hasil podium dikirim ke
// halaman induk lewat postMessage. PAT lalu langsung menyimpannya sebagai
// pemenang pembagian menu, tanpa menunggu polling.
//
// Tidak ada permintaan ke server: murni pesan antar-frame di browser.

export function isEmbeddedInPat() {
  try {
    return window.self !== window.top;
  } catch (e) {
    return true;
  }
}

export function notifyPatPodium(pin, podium, quizTitle) {
  if (!podium || typeof window === 'undefined') return;
  if (!isEmbeddedInPat()) return;

  const list = podium.winners || podium.top3 || [];
  const winners = list
    .map((w) => ({ rank: w.rank, name: w.name, score: w.score }))
    .filter((w) => w && w.name);
  if (!winners.length) return;

  try {
    window.parent.postMessage(
      {
        type: 'pat-quiz:podium',
        pin: pin || '',
        quizTitle: quizTitle || '',
        winnerCount: podium.winnerCount || winners.length,
        winners,
        playedAt: new Date().toISOString()
      },
      '*'
    );
  } catch (e) {
    /* iframe sudah tertutup */
  }
}
