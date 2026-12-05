// app/js/speech-fx.js — Hiệu ứng "nhìn thấy nhịp nói" sau khi trả lời (2026-12-05 [claude], lộ trình animation mục 2).
//  - beads: hạt âm tiết (to = nhấn, nhỏ = lướt) cho stress_tap; nhịp chia ĐỀU, không giả vờ khớp từng âm tiết với giọng.
//  - linkStrip: cung nối ‿ tự vẽ giữa 2 từ được nối (mark_link); giọng máy không đọc nối âm thật → luôn kèm IPA ở lời giải.
//  - chunkPulse: cụm "/" của câu shadow sáng lần lượt khi nghe mẫu; có sự kiện từ (onboundary) thì bám theo, không thì chia đều.
// Hình theo bộ G03-hoc-tu (beads/syl_strong|syl_weak, fx/fx_link) vẽ inline. Giảm chuyển động → hiện trạng thái cuối, không chạy.
(function () {
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const speak = (t, o) => { if (window.FlashcardTTS && t) window.FlashcardTTS.speak(t, o); };
  const pulse = (el, big) => {
    if (!el || reduce() || !el.animate) return;
    el.animate([{ transform: 'scale(1)' }, { transform: `scale(${big ? 1.45 : 1.2})` }, { transform: 'scale(1)' }],
      { duration: big ? 320 : 220, easing: 'cubic-bezier(.3,1.6,.5,1)' });
  };

  // ---------- 1. Hạt trọng âm ----------
  function beads(syl, stress, opts) {
    const st = stress instanceof Set ? stress : new Set([].concat(stress));
    const o = opts || {};
    return `<div class="sfx-beads flex flex-wrap items-end justify-center gap-x-3 gap-y-2 pt-2" data-text="${esc(o.text || syl.join(''))}">
      ${syl.map((s, i) => {
        const big = st.has(i);
        return `<span class="sfx-bead flex flex-col items-center gap-1" data-big="${big ? 1 : 0}">
          <span class="sfx-dot block rounded-full ${big ? 'w-6 h-6 bg-amber-400 ring-2 ring-amber-200 dark:ring-amber-700' : 'w-3 h-3 bg-slate-300 dark:bg-slate-600'}"></span>
          <span class="font-mono text-xs ${big ? 'font-extrabold text-amber-700 dark:text-amber-300' : 'text-slate-500'}">${esc(big ? s.toUpperCase() : s)}</span>
        </span>`;
      }).join('')}
      <button type="button" class="sfx-replay ml-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white/70 dark:bg-slate-900/60 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300">▶ Nghe nhịp</button>
    </div>`;
  }
  function playBeads(root, withVoice) {
    const box = root && root.querySelector('.sfx-beads');
    if (!box) return;
    const items = [...box.querySelectorAll('.sfx-bead')];
    const run = (voice) => {
      if (voice) speak(box.dataset.text);
      if (reduce()) return;
      const step = Math.max(200, Math.min(380, 1100 / Math.max(1, items.length)));
      items.forEach((b, i) => setTimeout(() => b.isConnected && pulse(b.querySelector('.sfx-dot'), b.dataset.big === '1'), 150 + i * step));
    };
    if (!box._wired) { box._wired = 1; box.querySelector('.sfx-replay').onclick = () => run(true); }
    if (window.MotionFx && !reduce()) window.MotionFx.stagger(items, { y: 10, s: 0.4 }, { preset: 'playful', delay: 0.05, dt: 0.06 });
    setTimeout(() => run(withVoice), 350);
  }

  // ---------- 2. Cung nối âm ----------
  function linkStrip(tokens, links) {
    const L = new Set(links || []);
    let h = '';
    tokens.forEach((t, i) => {
      h += `<span class="font-mono font-bold text-lg text-slate-800 dark:text-slate-100">${esc(t)}</span>`;
      if (i < tokens.length - 1) {
        h += L.has(i)
          ? `<svg class="sfx-arc inline-block align-bottom mx-0.5" width="32" height="18" viewBox="0 0 32 18" aria-label="nối"><path d="M3,4 Q16,20 29,4" fill="none" stroke="#06b6d4" stroke-width="2.6" stroke-linecap="round"/></svg>`
          : '<span class="inline-block w-3"></span>';
      }
    });
    return `<button type="button" class="sfx-link flex flex-wrap items-end justify-center gap-y-1 w-full pt-2 pb-1 rounded-xl hover:bg-white/50 dark:hover:bg-slate-900/40" data-text="${esc(tokens.join(' '))}" title="Bấm để nghe lại">${h}</button>`;
  }
  function playLinks(root) {
    const box = root && root.querySelector('.sfx-link');
    if (!box) return;
    const draw = () => box.querySelectorAll('.sfx-arc path').forEach((p, i) => {
      if (reduce() || !p.animate) return;
      const len = p.getTotalLength ? p.getTotalLength() : 30;
      p.style.strokeDasharray = len;
      p.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 420, delay: 200 + i * 260, easing: 'ease-out', fill: 'backwards' });
    });
    if (!box._wired) { box._wired = 1; box.onclick = () => { speak(box.dataset.text, { machine: true }); draw(); }; }
    draw();
  }

  // ---------- 3. Nhịp cụm (shadow) ----------
  // chunkEls: các phần tử cụm theo thứ tự; words[i] = số từ trong cụm i. Trả về opts để truyền vào speak (onboundary/onend).
  function chunkPulse(chunkEls, words, rate) {
    const els = [...chunkEls];
    if (!els.length) return {};
    const ON = ['bg-amber-100', 'dark:bg-amber-600/40', 'rounded-lg'];
    const clear = () => els.forEach(e => e.classList.remove(...ON));
    const light = (k) => { clear(); const e = els[k]; if (e) { e.classList.add(...ON); pulse(e); } };
    if (reduce()) return {};
    const starts = []; let acc = 0; words.forEach(n => { starts.push(acc); acc += n; });
    let got = false, wordNo = -1, timers = [];
    // Không có onboundary sau 450 ms → chia đều theo số từ (~2.6 từ/giây × tốc độ)
    const per = 1000 / (2.6 * (rate || 0.9));
    light(0);
    timers.push(setTimeout(() => {
      if (got) return;
      let t = 0;
      words.forEach((n, k) => { if (k) timers.push(setTimeout(() => light(k), t)); t += n * per; });
      timers.push(setTimeout(clear, t + 200));
    }, 450));
    return {
      onboundary: (ev) => {
        if (ev && ev.name && ev.name !== 'word') return;
        if (!got) { timers.forEach(clearTimeout); timers = []; } // sự kiện tới muộn → bỏ nhịp chia đều
        got = true; wordNo++;
        let k = 0; while (k + 1 < starts.length && starts[k + 1] <= wordNo) k++;
        if (!els[k].classList.contains('bg-amber-100')) light(k);
      },
      onend: () => { timers.forEach(clearTimeout); setTimeout(clear, 250); },
    };
  }

  window.SpeechFx = { beads, playBeads, linkStrip, playLinks, chunkPulse };
})();
