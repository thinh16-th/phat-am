// app/js/lesson-fx.js — Hiệu ứng sinh động cho bài học (2026-12-13 [claude]).
// Bổ sung cho js/motion-fx.js (lò xo vào slide) — file này lo phần còn thiếu:
//   1. progress(): chấm bước dưới thanh tiến độ + vệt sáng khi sang bước.
//   2. stepEnter(): bước mới (game/thẻ) trượt nhẹ vào.
//   3. theoryLeave(): slide cũ trượt ra theo hướng (Tiếp → sang trái, Trước → sang phải) rồi mới vẽ slide mới.
//   4. theoryEnter(): Tóm tắt = đường nối tự vẽ + chấm từng ý; slide ý = vòng tròn số tự vẽ.
//   5. Vệt sáng quét qua từ/IPA khi bấm nghe (chỉ trong slide lý thuyết và thẻ lật).
//   6. flipCard(): lật thẻ 3D có chiều sâu; rê chuột nghiêng nhẹ (chỉ chuột, không cảm ứng).
//   7. cardRated(): dấu ✓/↺ bay từ thẻ vào nút "Hũ nhớ", thẻ sau trượt vào.
//   8. Phản hồi đáp án (bọc AdvanceGate.wait, KHÔNG đổi tham số/thời gian): đúng = nảy + vẽ dấu tick;
//      sai = rung nhẹ + viền sáng đáp án đúng. Chỉ chạy SAU khi người học đã trả lời.
//   9. result(): số câu đúng / xu chạy lên, các dòng lỗi hiện so le.
// Quy tắc (report/ENGAGEMENT_SPEC.md §1): mỗi hiệu ứng ≤ 600 ms, chỉ transform/opacity; giảm chuyển động → bỏ hoặc mờ 150 ms.
// Không chứa nội dung bài học; không có mascot; không đụng điểm số, MemCore, AdvanceGate timing.
(function () {
  'use strict';

  const reduce = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const play = (el, frames, opts) => (el && el.animate) ? el.animate(frames, opts) : null;
  const fade = (el, delay) => play(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay: delay || 0, fill: 'backwards' });
  const scopeOf = el => (el && el.closest) ? el.closest('#player-step-content') : null;

  // CSS đi kèm: index.html nên có <link> (hooks_anim.md); thiếu thì tự chèn.
  function ensureCss() {
    if (document.querySelector('link[href*="lesson-fx.css"]')) return;
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = './assets/daily/lesson-fx.css';
    document.head.appendChild(l);
  }

  // ---------- 1. Chấm bước + vệt sáng thanh tiến độ ----------
  function progress(stepIndex, total) {
    const bar = document.getElementById('player-step-bar');
    const track = bar && bar.parentElement;
    const host = track && track.parentElement;
    if (!host) return;
    track.classList.add('lfx-track');
    let dots = host.querySelector('.lfx-dots');
    if (!dots) {
      dots = document.createElement('div');
      dots.className = 'lfx-dots';
      dots.setAttribute('aria-hidden', 'true');
      track.insertAdjacentElement('afterend', dots);
    }
    const cur = Math.min(stepIndex, total);
    if (total < 2 || total > 12) { dots.hidden = true; } else {
      dots.hidden = false;
      let h = '';
      for (let k = 0; k < total; k++) h += `<span class="lfx-dot ${k < cur ? 'is-done' : k === cur ? 'is-cur' : ''}"></span>`;
      dots.innerHTML = h;
    }
    const prev = host._lfxCur;
    host._lfxCur = cur;
    if (prev == null || cur <= prev || reduce()) return;
    track.classList.remove('lfx-shine');
    void track.offsetWidth; // chạy lại animation
    track.classList.add('lfx-shine');
    setTimeout(() => track.classList.remove('lfx-shine'), 650);
    const now = dots.querySelector('.is-cur') || dots.lastElementChild;
    play(now, [{ transform: 'scale(.4)' }, { transform: 'scale(1.6)', offset: 0.55 }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'cubic-bezier(.3,1.5,.5,1)' });
  }

  // ---------- 2. Bước mới trượt vào ----------
  function stepEnter(container) {
    const el = container && container.firstElementChild;
    if (!el) return;
    if (container.querySelector('.theory-deck, #lesson-result-view')) return; // 2 màn này đã có hiệu ứng riêng
    if (reduce()) { fade(el); return; }
    play(el, [{ opacity: 0, transform: 'translateY(14px) scale(.985)' }, { opacity: 1, transform: 'none' }],
      { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  }

  // ---------- 3. Slide lý thuyết trượt ra theo hướng ----------
  function theoryLeave(container, dir, done) {
    const stage = container && container.querySelector('.theory-stage');
    if (!stage || reduce() || !stage.animate) { done(); return; }
    if (stage._lfxLeave) { stage._lfxLeave.cancel(); stage._lfxLeave = null; done(); return; } // bấm dồn: vẽ ngay
    const a = stage.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-32 * (dir || 1)}px)` }],
      { duration: 130, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    stage._lfxLeave = a;
    a.onfinish = () => { stage._lfxLeave = null; if (stage.isConnected) done(); };
  }

  // ---------- 4. Tóm tắt: đường nối tự vẽ; slide ý: vòng tròn số ----------
  function theoryEnter(root, o) {
    if (!root) return;
    const opt = o || {};
    if (opt.summary) {
      const first = root.querySelector('.fx-line');
      const box = first && first.parentElement;
      const lines = box ? box.querySelectorAll(':scope > .fx-line') : [];
      if (!box || lines.length < 2) return;
      box.classList.add('lfx-rail');
      if (reduce()) return;
      box.classList.add('lfx-rail-play');
      lines.forEach((p, i) => p.style.setProperty('--lfx-i', String(Math.min(i, 7))));
      setTimeout(() => box.classList.remove('lfx-rail-play'), 650);
      return;
    }
    const num = root.querySelector('.fx-num');
    if (num && !num.querySelector('.lfx-ring')) {
      num.classList.add('lfx-ringed');
      num.insertAdjacentHTML('beforeend',
        '<svg class="lfx-ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" pathLength="100"/></svg>');
    }
  }

  // ---------- 5. Vệt sáng khi bấm nghe ----------
  function sweep(el) {
    if (!el || reduce()) return;
    el.classList.remove('lfx-sweep');
    void el.offsetWidth;
    el.classList.add('lfx-sweep');
    setTimeout(() => el.classList.remove('lfx-sweep'), 560);
  }
  function onSpeakClick(e) {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    const zone = t.closest('#player-step-content .theory-stage, #player-step-content .cards-step-wrapper');
    if (!zone) return; // không quét trong game (tránh hiệu ứng trước khi trả lời)
    const el = t.closest('.fx-ex, code[data-speak], .fx-ic');
    if (el && zone.contains(el)) sweep(el);
  }

  // ---------- 6. Lật thẻ 3D + nghiêng theo chuột ----------
  const P = 'perspective(900px)';
  function quietWrapper(container) {
    // .cards-step-wrapper có sẵn animate-in fade-in → bỏ để không nháy chồng lên hiệu ứng lật/trượt
    const w = container.querySelector('.cards-step-wrapper');
    if (w) w.classList.remove('animate-in', 'fade-in');
  }
  function flipCard(container, render, toBack) {
    const old = container && container.querySelector('#flashcard-container');
    if (!old || !old.animate || reduce()) {
      render();
      if (container && reduce()) fade(container.querySelector('#flashcard-container'));
      return;
    }
    if (container._lfxFlip) { container._lfxFlip.cancel(); container._lfxFlip = null; render(); return; }
    const s = toBack ? 1 : -1;
    const a = old.animate([{ transform: `${P} rotateY(0deg)` }, { transform: `${P} rotateY(${90 * s}deg) scale(.97)` }],
      { duration: 140, easing: 'cubic-bezier(.5,0,1,1)', fill: 'forwards' });
    container._lfxFlip = a;
    a.onfinish = () => {
      container._lfxFlip = null;
      if (!old.isConnected) return;
      render();
      quietWrapper(container);
      const nw = container.querySelector('#flashcard-container');
      play(nw, [
        { transform: `${P} rotateY(${-90 * s}deg) scale(.97)` },
        { transform: `${P} rotateY(${8 * s}deg) scale(1.015)`, offset: 0.7 },
        { transform: `${P} rotateY(0deg) scale(1)` }
      ], { duration: 280, easing: 'cubic-bezier(0,0,.3,1)' });
    };
  }
  function onTiltMove(e) {
    if (e.pointerType !== 'mouse' || reduce()) return;
    const card = e.target && e.target.closest ? e.target.closest('#player-step-content #flashcard-container') : null;
    const face = card && card.querySelector('.card-face');
    if (!face) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    face.style.transform = `${P} rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 8).toFixed(2)}deg)`;
    card._lfxTilted = face;
  }
  function onTiltLeave(e) {
    const card = e.target && e.target.id === 'flashcard-container' ? e.target : null;
    if (card && card._lfxTilted) { card._lfxTilted.style.transform = ''; card._lfxTilted = null; }
  }

  // ---------- 7. Chấm thẻ: dấu bay vào "Hũ nhớ", thẻ sau trượt vào ----------
  function cardRect() {
    const c = document.querySelector('#player-step-content #flashcard-container');
    return c ? c.getBoundingClientRect() : null;
  }
  function cardRated(container, isKnown, from) {
    if (!container) return;
    quietWrapper(container);
    const nw = container.querySelector('#flashcard-container') || container.firstElementChild;
    if (reduce()) { fade(nw); return; }
    play(nw, [{ opacity: 0, transform: 'translateX(40px) rotate(2.5deg)' }, { opacity: 1, transform: 'none' }],
      { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    if (!from) return;
    const jar = container.querySelector('button[onclick*="openPicker"]');
    const t = jar ? jar.getBoundingClientRect() : null;
    const tok = document.createElement('span');
    tok.className = `lfx-token ${isKnown ? 'is-ok' : 'is-again'}`;
    tok.textContent = isKnown ? '✓' : '↺';
    const cx = from.left + from.width / 2 - 18, cy = from.top + from.height / 2 - 18;
    tok.style.left = `${cx}px`;
    tok.style.top = `${cy}px`;
    document.body.appendChild(tok);
    const dx = t ? t.left + t.width / 2 - 18 - cx : 0;
    const dy = t ? t.top + t.height / 2 - 18 - cy : -90;
    const a = tok.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 30}px) scale(.9)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(.4)`, opacity: t ? 0.9 : 0 }
    ], { duration: 420, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
    a.onfinish = () => {
      tok.remove();
      if (jar && jar.isConnected) play(jar, [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
    };
  }

  // ---------- 8. Phản hồi đáp án (sau khi trả lời) ----------
  const TICK = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M5.5 10.5l3 3 6-6.5" pathLength="100"/></svg>';
  function anchorable(el) { if (getComputedStyle(el).position === 'static') el.style.position = 'relative'; }
  function pop(el) {
    play(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.05)', offset: 0.4 }, { transform: 'scale(1)' }],
      { duration: 260, easing: 'cubic-bezier(.3,1.5,.5,1)' });
  }
  function tick(el) {
    if (el.querySelector(':scope > .lfx-tick')) return;
    anchorable(el);
    el.insertAdjacentHTML('beforeend', `<span class="lfx-tick">${TICK}</span>`);
  }
  function shake(el) {
    play(el, [0, -6, 6, -4, 4, -2, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 360, easing: 'ease-in-out' });
  }
  function glow(el, delay) {
    anchorable(el);
    el.classList.add('lfx-glow');
    el.style.setProperty('--lfx-delay', `${delay || 0}ms`);
    setTimeout(() => el.classList.remove('lfx-glow'), 420 + (delay || 0));
  }
  function answerFx(o) {
    const host = o && o.host;
    const scope = scopeOf(host);
    if (!scope) return; // chỉ trong màn bài học
    // Lấy các ô vừa được tô ngay trước lệnh wait (game giữ ô cũ thì đã gỡ data-ans khi sang câu)
    const rights = [...scope.querySelectorAll('[data-ans="correct"]')];
    const wrongs = [...scope.querySelectorAll('[data-ans="wrong"]')];
    // neutral = xem lại (vd Part 7 đã nộp, chuyển câu): chỉ dấu tick tĩnh, không lắc/sáng lại
    if (o.neutral || reduce()) { rights.forEach(tick); return; }
    // host: chỉ mờ dần vào; transform (bật/lắc) của host do engage.js đảm nhận
    play(host, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out', fill: 'backwards' });
    if (o.isCorrect) {
      rights.forEach(el => { pop(el); tick(el); });
      return;
    }
    wrongs.forEach(shake);
    rights.forEach(el => glow(el, wrongs.length ? 180 : 0));
  }
  function wrapGate() {
    const G = window.AdvanceGate;
    if (!G || G._lfxWrapped || typeof G.wait !== 'function') return;
    const orig = G.wait;
    G.wait = function (o) {
      const r = orig.apply(this, arguments); // giữ nguyên hành vi + thời gian của AdvanceGate
      try { answerFx(o); } catch (e) { /* hiệu ứng lỗi không được chặn bài học */ }
      return r;
    };
    G._lfxWrapped = true;
  }

  // ---------- 9. Màn kết quả ----------
  function countTo(el, to, fmt, ms) {
    if (!el || !isFinite(to)) return;
    if (reduce()) return; // giữ nguyên số đã vẽ
    const t0 = performance.now();
    const step = now => {
      if (!el.isConnected) return;
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(to * e));
      if (k < 1) requestAnimationFrame(step);
    };
    el.textContent = fmt(0);
    requestAnimationFrame(step);
  }
  function result(container) {
    const view = container && container.querySelector('#lesson-result-view');
    if (!view) return;
    view.querySelectorAll('.font-mono > .text-center > div:first-child').forEach(el => {
      if (el.querySelector('#result-pct')) return; // % đã chạy bởi MotionFx.countUp
      const txt = el.textContent.trim();
      let m;
      if ((m = txt.match(/^(\d+)\/(\d+)$/))) countTo(el, +m[1], v => `${v}/${m[2]}`, 500);
      else if ((m = txt.match(/^\+(\d+)$/))) countTo(el, +m[1], v => `+${v}`, 500);
    });
    const rows = view.querySelectorAll('.space-y-2\\.5 > div');
    const foot = view.lastElementChild;
    if (reduce()) { rows.forEach(r => fade(r)); return; }
    rows.forEach((r, i) => play(r, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, delay: 120 + Math.min(i, 5) * 40, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
    if (foot) play(foot, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 340, fill: 'backwards' });
  }

  // ---------- Cài đặt ----------
  function init() {
    ensureCss();
    wrapGate();
    if (init.done) return;
    init.done = true;
    document.addEventListener('click', onSpeakClick, true);
    document.addEventListener('pointermove', onTiltMove, { passive: true });
    document.addEventListener('pointerleave', onTiltLeave, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  wrapGate(); // AdvanceGate (ux-helpers.js) đã nạp trước file này

  window.LessonFx = { progress, stepEnter, theoryLeave, theoryEnter, sweep, flipCard, cardRect, cardRated, answerFx, result, reduce };
})();
