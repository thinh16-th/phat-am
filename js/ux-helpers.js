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
      document.body.classList.remove('has-gate');
    }

    // Đăng ký sau lượt sự kiện hiện tại để phím vừa dùng trả lời không bị tính là "Tiếp tục"
    setTimeout(() => { if (!done) window.addEventListener('keydown', onKey, true); }, 0);

    if (o.isCorrect) {
      timer = setTimeout(go, o.delayOk || 1200);
    } else if (host) {
      // Thanh cố định ở đáy: nút luôn thấy dù lời giải dài (2026-12-30)
      btn = document.createElement('div');
      btn.className = 'adv-bar';
      btn.innerHTML = '<div class="max-w-2xl mx-auto"><button type="button" class="btn-main adv-gate-btn w-full">Tiếp tục</button></div>';
      btn.querySelector('button').addEventListener('click', (e) => { e.stopPropagation(); go(); });
      document.body.appendChild(btn);
      document.body.classList.add('has-gate');
      try { btn.querySelector('button').focus({ preventScroll: true }); } catch (e) { /* noop */ }
      setTimeout(() => { if (!done && host.isConnected) host.scrollIntoView({ block: 'nearest' }); }, 0);
    } else {
      timer = setTimeout(go, 2500);
    }

    active = { cleanup };
  }

  window.AdvanceGate = { wait, cancel };

  // ---------- Nhân vật cầu lông (bộ P04) ----------
  // Chỉ dùng ở Hôm nay, lời chào và màn kết quả; không đặt trong slide lý thuyết hay câu hỏi.
  const P04 = './vendor/flashcard/assets/p04/';
  const POSE = { happy: 'be_cau', sad: 'be_cau_cry', an: 'an', mai: 'mai' };
  window.Mascot = {
    html: (pose, cls) => `<img src="${P04}${POSE[pose] || POSE.happy}.svg" alt="" class="${cls || 'w-20 h-20 mx-auto'} object-contain pointer-events-none select-none" onerror="this.remove()">`
  };
})();
