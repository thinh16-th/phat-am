// app/js/mouth-rig.js — Khẩu hình CHUYỂN ĐỘNG cho slide lý thuyết + lời giải game (2026-12-05 [claude]).
// Dùng rig SVG tham số vendor/flashcard/ipa-mouth.js (nguồn: toeic-flashcard/lab/ipa-mouth.js, đủ 41 âm GA, nguyên âm đôi lướt).
// Chỉ nhận /âm/ đứng riêng (vd /iː/, /aɪ/, /θ/); /siːt/ là cả từ → bỏ qua. Âm không có trong rig → giữ ảnh PNG cũ (mouthStrip).
// Giảm chuyển động (prefers-reduced-motion): hiện ngay hình cuối, không chạy.
(function () {
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Ký hiệu trong bài (IPA kiểu sách VN) → khoá PHON của rig
  const MAP = { 'iː': 'i', 'uː': 'u', 'ɑː': 'ɑ', 'ɔː': 'ɔ', 'ɜː': 'ɝ', 'ɜːr': 'ɝ', 'ɜr': 'ɝ', 'ər': 'ɚ', 'e': 'ɛ',
    'g': 'ɡ', 'ɹ': 'r', 'ɾ': 'd', 'əʊ': 'oʊ', 'ɒ': 'ɑ', 'y': 'j' };
  function norm(sym) {
    const P = window.IPAMouth && window.IPAMouth.PHON;
    if (!P) return null;
    const s = String(sym || '').trim();
    const k = MAP[s] || s;
    return (P[k] && !['rest', 'a', 'o'].includes(k)) ? k : null; // a, o = điểm đầu nguyên âm đôi, không phải âm riêng
  }
  // Các /âm/ trong đoạn chữ → [{sym (như trong bài), key (rig)}], gộp âm trùng khoá
  function keysFrom(text, max) {
    const out = [], seen = new Set();
    for (const m of String(text || '').matchAll(/\/([^\/\s]{1,4})\//g)) {
      const key = norm(m[1]);
      if (!key) continue;
      const hit = out.find(o => o.key === key);
      if (hit) { if (!hit.syms.includes(m[1])) hit.syms.push(m[1]); continue; }
      if (seen.size >= (max || 3)) break;
      seen.add(key); out.push({ key, syms: [m[1]] });
    }
    return out;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Markup: mỗi âm 1 nút (nhìn thẳng + mặt cắt lưỡi); bấm = phát lại + đọc từ mẫu
  function html(list, opts) {
    const o = opts || {};
    const KW = (window.IPAMouth && window.IPAMouth.KW) || {};
    const sz = o.small ? 'w-16 h-14 sm:w-20 sm:h-[4.5rem]' : 'w-20 h-[4.5rem] sm:w-24 sm:h-[5.5rem]';
    return `<div class="mouth-rigs ${o.cls || ''} flex flex-wrap items-end justify-center sm:justify-start gap-3">${list.map(({ key, syms }) => `
      <button type="button" data-mouth="${esc(key)}" title="Xem lại khẩu hình${KW[key] ? ' · từ mẫu: ' + esc(KW[key]) : ''}"
        class="flex flex-col items-center gap-0.5 rounded-2xl px-1.5 pt-1 pb-0.5 bg-white/70 dark:bg-slate-900/50 border border-emerald-100 dark:border-emerald-900/60 hover:border-emerald-400 transition">
        <span class="flex items-center gap-1">
          <span class="mr-front ${sz} block"></span><span class="mr-side ${sz} block"></span>
        </span>
        <span class="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300">${syms.map(x => '/' + esc(x) + '/').join(' ')}${KW[key] ? `<span class="font-sans font-normal text-slate-500 dark:text-slate-400"> · ${esc(KW[key])}</span>` : ''}</span>
      </button>`).join('')}</div>`;
  }
  // Gắn rig vào mọi [data-mouth] chưa gắn trong root; chạy lần lượt: nghỉ → âm (giữ nguyên). Trả về số rig đã gắn.
  function activate(root, opts) {
    const IM = window.IPAMouth;
    if (!IM || !root) return 0;
    const o = opts || {};
    const btns = [...root.querySelectorAll('[data-mouth]')].filter(b => !b._rig);
    btns.forEach((b, i) => {
      const key = b.dataset.mouth;
      const rig = IM.mount(b.querySelector('.mr-front'), b.querySelector('.mr-side'));
      rig.front.style.cssText = rig.side.style.cssText = 'width:100%;height:100%;display:block';
      b._rig = rig;
      const play = () => {
        if (reduce()) { rig.set(IM.PHON[IM.GLIDE[key] ? IM.GLIDE[key][1] : key]); return; } // hình cuối, đứng yên
        rig.set(IM.PHON.rest);
        rig.say(key, 320); // dừng ở hình của âm (không về nghỉ) để người học so các âm cạnh nhau
      };
      b.addEventListener('click', () => {
        play();
        const w = IM.KW && IM.KW[key];
        if (w && window.FlashcardTTS) window.FlashcardTTS.speak(w);
      });
      if (reduce()) play(); else { rig.set(IM.PHON.rest); setTimeout(() => b.isConnected && play(), (o.delay || 450) + i * 650); }
    });
    return btns.length;
  }
  window.MouthRig = { norm, keysFrom, html, activate };
})();
