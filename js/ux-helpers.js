// app/js/ux-helpers.js — 2 tiện ích UX dùng chung (2026-11-15 [claude])
// 1. HoverSpeak: rê chuột vào phần tử có data-speak="từ" là tự phát âm (không cần bấm loa).
//    Chờ ~220 ms để lướt chuột qua không bị đọc loạn; rời thẻ rồi quay lại thì đọc lại.
//    Tắt/bật trong Cài đặt (settings.hoverSpeak, mặc định bật).
// 2. AdvanceGate: sau khi trả lời —
//    đúng → tự sang câu sau (như cũ) nhưng bấm Enter/Space thì sang ngay;
//    sai  → GIỮ bảng kết quả + lời giải, chỉ sang câu khi người dùng bấm Enter / Space / → hoặc nút "Tiếp tục".
(function () {
  'use strict';

  // ---------- HoverSpeak ----------
  const HOVER_DELAY = 220;
  let hoverEl = null;
  let hoverTimer = null;

  function hoverEnabled() {
    const s = (window.AppStorage && window.AppStorage.getState().settings) || {};
    return s.hoverSpeak !== false;
  }

  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest ? e.target.closest('[data-speak]') : null;
    if (el === hoverEl) return;
    // Thẻ vừa render lại (lật flashcard) dưới con trỏ, cùng từ → không đọc lặp
    if (el && hoverEl && !hoverEl.isConnected && hoverEl.getAttribute('data-speak') === el.getAttribute('data-speak')) {
      hoverEl = el;
      return;
    }
    hoverEl = el;
    clearTimeout(hoverTimer);
    if (!el || !hoverEnabled()) return;
    hoverTimer = setTimeout(() => {
      if (hoverEl === el && el.isConnected && window.FlashcardTTS) {
        window.FlashcardTTS.speak(el.getAttribute('data-speak'));
      }
    }, HOVER_DELAY);
  });

  document.addEventListener('mouseout', (e) => {
    if (!hoverEl) return;
    const to = e.relatedTarget;
    if (to && hoverEl.contains(to)) return;
    hoverEl = null;
    clearTimeout(hoverTimer);
  });

  // Thuộc tính HTML an toàn cho data-speak="..."
  window.speakAttr = function (text) {
    const t = String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    return t ? `data-speak="${t}"` : '';
  };

  // ---------- AdvanceGate ----------
  const NEXT_KEYS = new Set(['Enter', ' ', 'Spacebar', 'ArrowRight']);
  let active = null; // { cleanup }

  function cancel() {
    if (active) { active.cleanup(); active = null; }
  }

  /**
   * Chờ người dùng trước khi sang câu tiếp theo.
   * @param {Object} o
   * @param {boolean} o.isCorrect  Trả lời đúng hay sai.
   * @param {HTMLElement} o.host   Khung phản hồi (nút "Tiếp tục" chèn vào đây). Bị gỡ khỏi DOM → tự hủy.
   * @param {Function} o.onNext    Hàm sang câu sau.
   * @param {number} [o.delayOk]   Thời gian tự sang khi đúng (ms).
   */
  function wait(o) {
    cancel();
    const host = o.host;
    const shownAt = Date.now();
    let done = false;
    let timer = null;
    let btn = null;

    function go() {
      if (done) return;
      const alive = !host || host.isConnected;
      cleanup();
      active = null;
      if (alive) o.onNext();
    }

    function onKey(e) {
      if (!NEXT_KEYS.has(e.key) || e.repeat) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (host && !host.isConnected) { cleanup(); active = null; return; }
      if (Date.now() - shownAt < 250) return; // chặn lỡ tay nhấn đúp
      e.preventDefault();
      e.stopImmediatePropagation();
      go();
    }

    function cleanup() {
      done = true;
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey, true);
      if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
    }

    // Đăng ký sau lượt sự kiện hiện tại để phím vừa dùng trả lời không bị tính là "Tiếp tục"
    setTimeout(() => { if (!done) window.addEventListener('keydown', onKey, true); }, 0);

    if (o.isCorrect) {
      timer = setTimeout(go, o.delayOk || 1200);
    } else if (host) {
      btn = document.createElement('div');
      btn.className = 'pt-3 flex items-center justify-between gap-3 flex-wrap';
      btn.innerHTML = `
        <span class="text-[11px] opacity-70">Xem kỹ lời giải, rê chuột vào từ để nghe lại.</span>
        <button type="button" class="adv-gate-btn px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-xs shadow-md hover:opacity-90 transition">
          Tiếp tục → <span class="font-mono opacity-60 ml-1">Enter</span>
        </button>`;
      btn.querySelector('button').addEventListener('click', (e) => { e.stopPropagation(); go(); });
      host.appendChild(btn);
      try { btn.querySelector('button').focus({ preventScroll: true }); } catch (e) { /* noop */ }
    } else {
      timer = setTimeout(go, 2500);
    }

    active = { cleanup };
  }

  window.AdvanceGate = { wait, cancel };
})();
