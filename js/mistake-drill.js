// app/js/mistake-drill.js — Sổ lỗi: xem theo trang + "Ôn lỗi" 10 câu một vòng (2026-12-30 [claude])
// Mỗi lỗi hỏi lại đúng chỗ đã sai: chọn giữa đáp án đúng và đáp án mình từng chọn. Lỗi nghe (đáp án đúng = chính từ đó) thì giấu chữ, chỉ phát âm.
// Không xoá lỗi. Trả lời đúng thì m.ok + 1 để lần sau ưu tiên lỗi ít đúng hơn. Bằng chứng ghi vào shared:done, unit "mistakes".
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PER = 6;
  const norm = s => String(s || '').trim().toLowerCase();
  const ENG = /^[A-Za-z][A-Za-z'’ -]*$/;
  let page = 0, run = null;
  const box = () => document.getElementById('mistakes-list');
  const all = () => window.AppStorage.getState().mistakes || [];
  /** Lỗi hỏi lại được: có đủ 2 đáp án ngắn, khác nhau, không phải lỗi đọc micro. */
  function askable(m) {
    const u = String(m.userAns || '').trim(), c = String(m.correctAns || '').trim();
    return !!u && !!c && norm(u) !== norm(c) && u.length <= 90 && c.length <= 90 && !/^(\(bỏ qua\)|khớp \d)/.test(u);
  }
  const pool = () => all().filter(askable);
  const speak = w => window.FlashcardTTS && window.FlashcardTTS.speak(w);
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  function renderList() {
    const el = box(); if (!el) return;
    run = null;
    const list = all(), can = pool().length, pages = Math.max(1, Math.ceil(list.length / PER));
    page = Math.min(page, pages - 1);
    const badge = document.getElementById('mistakes-count-badge');
    if (badge) badge.textContent = list.length ? `${list.length} lỗi` : '';
    if (!list.length) {
      el.innerHTML = `<div class="card-x p-8 text-center space-y-2">${window.Mascot.html('happy', 'w-24 h-24 mx-auto')}<p class="font-bold text-slate-900 dark:text-white">Chưa có lỗi nào</p><p class="text-sm text-slate-500 dark:text-slate-400">Câu làm sai trong bài và trò luyện sẽ tự vào đây.</p></div>`;
      return;
    }
    const n = Math.min(can, window.Progress.roundSize('mistakes', 10));
    el.innerHTML = `
      <div class="flex flex-wrap gap-2 mb-3">
        <button type="button" class="btn-main flex-1 sm:flex-none" data-md="start" ${can ? '' : 'disabled'}>Ôn ${n || ''} lỗi</button>
        <button type="button" class="btn-sub !min-h-12" id="btn-export-mistakes-csv">Xuất CSV</button>
      </div>
      <ul class="card-x">${list.slice(page * PER, page * PER + PER).map(m => `
        <li class="todo px-3 sm:px-4 py-2 min-h-16 flex items-center gap-2">
          <div class="flex-1 min-w-0">
            <div class="flex items-baseline gap-2 min-w-0"><span class="font-bold text-slate-900 dark:text-white truncate">${esc(m.word)}</span><span class="text-sm text-slate-500 dark:text-slate-400 truncate">${esc(m.ipa || '')}</span></div>
            <div class="text-[13px] truncate"><span class="text-red-600 dark:text-red-400 line-through">${esc(m.userAns || '')}</span> <span class="font-semibold text-emerald-700 dark:text-emerald-300">${esc(m.correctAns || '')}</span></div>
          </div>
          ${window.Bridge ? window.Bridge.mistakeLinks(m.word) : ''}
        </li>`).join('')}</ul>
      ${pages > 1 ? `<div class="flex items-center justify-between mt-3">
        <button type="button" class="btn-sub" data-md="prev" ${page ? '' : 'disabled'}>Trước</button><span class="text-sm text-slate-500 tabular-nums">Trang ${page + 1}/${pages}</span>
        <button type="button" class="btn-sub" data-md="next" ${page < pages - 1 ? '' : 'disabled'}>Sau</button></div>` : ''}`;
  }

  function start() {
    const size = window.Progress.roundSize('mistakes', 10);
    // Ít đúng nhất trước, cùng mức thì trộn; ít lỗi hơn số cần thì quay vòng cho đủ
    const src = shuffle(pool()).sort((a, b) => (a.ok | 0) - (b.ok | 0));
    if (!src.length) return;
    const need = window.Progress.tasks().some(t => t.need.unit === 'mistakes') ? size : Math.min(size, src.length);
    run = { list: Array.from({ length: need }, (_, i) => src[i % src.length]), i: 0, ok: 0, answered: false };
    ask();
  }

  function ask() {
    const el = box(), r = run; if (!el || !r) return;
    if (r.i >= r.list.length) return finish();
    const m = r.list[r.i], listen = norm(m.word) === norm(m.correctAns) && ENG.test(m.word);
    r.opts = shuffle([m.correctAns, m.userAns]); r.answered = false;
    el.innerHTML = `
      <div class="card-x p-4 sm:p-6 space-y-4 max-w-xl mx-auto">
        <div class="flex items-center justify-between text-sm font-semibold text-slate-500 tabular-nums"><span>Còn ${r.list.length - r.i} lỗi</span><button type="button" class="btn-sub" data-md="stop">Dừng</button></div>
        <div class="text-center space-y-3 py-2">
          ${listen ? '<h3 class="text-lg font-bold text-slate-900 dark:text-white">Bạn nghe được từ nào?</h3>' : `<h3 class="text-xl font-extrabold text-slate-900 dark:text-white text-balance">${esc(m.word)}</h3>`}
          ${ENG.test(m.word) ? '<button type="button" class="btn-sub" data-md="say">Nghe lại</button>' : ''}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">${r.opts.map((o, i) => `<button type="button" data-md="ans" data-i="${i}" class="min-h-14 px-4 py-2 rounded-xl border-2 border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white hover:border-emerald-500 transition">${esc(o)}</button>`).join('')}</div>
        <div id="md-fb" aria-live="polite"></div>
      </div>`;
    if (listen) speak(m.word);
  }

  function answer(i) {
    const r = run; if (!r || r.answered) return;
    r.answered = true;
    const m = r.list[r.i], ok = r.opts[i] === m.correctAns, el = box();
    el.querySelectorAll('[data-md="ans"]').forEach((b, k) => b.setAttribute('data-ans', r.opts[k] === m.correctAns ? 'correct' : k === i ? 'wrong' : 'other'));
    if (ok) { r.ok++; m.ok = (m.ok | 0) + 1; } else m.ok = 0;
    window.AppStorage.saveState();
    window.Progress.answer('mistakes', ok, 10);
    r.i++;
    const fb = document.getElementById('md-fb');
    fb.innerHTML = `<div class="p-3 rounded-xl text-sm ${ok ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-100' : 'bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-100'}"><b>${ok ? 'Đúng' : 'Đáp án: ' + esc(m.correctAns)}</b>${m.ipa ? ' ' + esc(m.ipa) : ''}${m.rule ? `<div class="mt-1">${esc(m.rule)}</div>` : ''}</div>`;
    window.AdvanceGate.wait({ isCorrect: ok, host: fb, delayOk: 1100, onNext: ask });
  }

  function finish() {
    const r = run, n = r.list.length, pct = Math.round(r.ok / n * 100);
    box().innerHTML = `<div class="card-x p-6 text-center space-y-3 max-w-md mx-auto">${window.Mascot.html(pct >= 80 ? 'happy' : 'an', 'w-24 h-24 mx-auto')}
      <h3 class="text-xl font-extrabold text-slate-900 dark:text-white">Đúng ${r.ok}/${n} lỗi</h3>
      <div class="flex gap-2"><button type="button" class="btn-sub flex-1 !min-h-12" data-md="stop">Xem sổ</button><button type="button" class="btn-main flex-1 !px-3" data-md="start">Ôn tiếp</button></div></div>`;
    run = null;
    if (window.Daily) window.Daily.flushCelebrations(700);
  }

  document.addEventListener('click', e => {
    if (e.target.closest('#btn-export-mistakes-csv')) { window.App.exportMistakes(); return; }
    const b = e.target.closest('[data-md]'); if (!b || b.disabled) return;
    const a = b.dataset.md;
    if (a === 'start') start();
    else if (a === 'stop') { window.AdvanceGate.cancel(); renderList(); }
    else if (a === 'say') { if (run) speak(run.list[Math.min(run.i, run.list.length - 1)].word); }
    else if (a === 'ans') answer(+b.dataset.i);
    else if (a === 'prev') { page--; renderList(); }
    else if (a === 'next') { page++; renderList(); }
  });
  window.MistakeDrill = { render: () => { page = 0; renderList(); }, start, count: () => pool().length, _askable: askable };
})();
