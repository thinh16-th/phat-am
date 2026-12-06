// app/js/clip-audio.js — Âm mẫu nối âm / flap / nuốt âm dựng sẵn (2026-12-06 [claude], lộ trình animation mục 5).
// Clip do app/tools/build_clips.py sinh bằng Kokoro (giọng Mỹ) đọc ĐÚNG IPA của bài → nghe được biến âm mà giọng máy trình duyệt bỏ qua.
// Chỉ clip user đã nghe duyệt mới vào audio/cs/clips.json. Tải lười (không precache); tts.js gọi ClipAudio.url(text) trước khi dùng giọng máy.
// Bài học trên web được mã hoá → clips.json KHÔNG chứa câu chữ, chỉ mã băm FNV-1a 32-bit của câu đã chuẩn hoá (khớp build_clips.py).
(function () {
  const BASE = './audio/cs/';
  let set = null;
  // Khoá so khớp: chữ thường, dấu nháy cong → thẳng, bỏ dấu câu, gộp khoảng trắng
  const key = (t) => String(t || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const fnv = (s) => {
    let h = 0x811c9dc5;
    for (const b of new TextEncoder().encode(s)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
  };
  fetch(BASE + 'clips.json').then((r) => (r.ok ? r.json() : {})).then((j) => { set = new Set((j && j.clips) || []); }).catch(() => { set = new Set(); });
  window.ClipAudio = {
    key,
    hash: (t) => fnv(key(t)),
    url(text) {
      if (!set || !set.size) return '';
      const h = fnv(key(text));
      return set.has(h) ? `${BASE}${h}.mp3` : '';
    },
    count: () => (set ? set.size : 0),
  };
})();
