// app/js/random-lesson.js — "Bài ngẫu nhiên": bốc 1 bài lẻ (standalone) để học, không theo thứ tự lộ trình.
// 2026-12-13 [claude]
// - Chỉ bốc bài có cờ `standalone: true` trong course data + đã có nội dung (App.hasContent).
//   Chưa có bài nào gắn cờ → không hiện nút nào (mount() tự ẩn).
// - Ưu tiên bài chưa học; học hết rồi → bốc trong bài đã học, ghi "Ôn lại".
// - Tránh lặp 3 lần bốc gần nhất: localStorage 'pa:random' = { recent: [id…], f: 'all'|'pron'|'toeic' }
//   (chỉ lưu mã bài, KHÔNG lưu chữ của bài).
// - File này KHÔNG chứa chữ/tiêu đề bài học: mọi dữ liệu bài lấy lúc chạy từ App.getCourse().
// - Hiệu ứng xúc xắc ≤ 600 ms; prefers-reduced-motion → hiện ngay. Không pháo hoa/khen trước khi học.
(function () {
  'use strict';

  const KEY = 'pa:random';
  const RECENT_MAX = 3;
  const SHUFFLE_MS = 520;           // tổng hiệu ứng xáo (≤ 600 ms theo ENGAGEMENT_SPEC §1)
  const FILTERS = [
    { id: 'all', label: 'Tất cả' },
    { id: 'pron', label: 'Phát âm' },
    { id: 'toeic', label: 'TOEIC' }
  ];
  const reduce = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---------------- logic thuần (test được bằng node) ----------------

  /** Lộ trình phát âm gồm track pron + errors (sổ lỗi U13) + speak (shadowing U12); grammar/read/listen → 'toeic'. */
  const PRON_TRACKS = ['pron', 'errors', 'speak'];
  /** Mảng của bài theo unit.track (thiếu track → pron; không tìm thấy unit → toeic). */
  function trackOf(lesson, units) {
    const u = (units || []).find(x => x.id === lesson.unit);
    return u && PRON_TRACKS.includes(u.track || 'pron') ? 'pron' : 'toeic';
  }

  /**
   * Danh sách bài bốc được.
   * @param {object} course  { lessons, units }
   * @param {{filter?:string, hasContent?:(id:string)=>boolean, isDone?:(id:string)=>boolean}} opt
   * @returns {Array<{id:string,track:string,done:boolean,lesson:object}>}
   */
  function candidates(course, opt) {
    const o = opt || {};
    const f = o.filter || 'all';
    const has = o.hasContent || (() => true);
    const done = o.isDone || (() => false);
    const units = (course && course.units) || [];
    return ((course && course.lessons) || [])
      .filter(l => l && l.standalone === true && has(l.id))
      .map(l => ({ id: l.id, track: trackOf(l, units), done: !!done(l.id), lesson: l }))
      .filter(c => f === 'all' || c.track === f);
  }

  /**
   * Bốc 1 bài. Ưu tiên chưa học; tránh `recent` nếu còn lựa chọn khác.
   * @param {Array} cands  từ candidates()
   * @param {string[]} recent  mã bài bốc gần nhất (mới nhất ở cuối)
   * @param {() => number} [rand]  hàm ngẫu nhiên [0,1)
   * @param {string} [avoid]  mã bài đang hiện (khi "Đổi bài khác"): nếu chỉ còn đúng bài này chưa học
   *   thì mở rộng sang cả bài đã học để lần đổi luôn ra bài khác
   * @returns {{pick: object|null, review: boolean, allDone?: boolean}}
   *   review = bài bốc được là bài đã học (ôn lại); allDone = mọi bài lẻ đã học
   */
  function pick(cands, recent, rand, avoid) {
    const r = rand || Math.random;
    if (!cands || !cands.length) return { pick: null, review: false };
    const todo = cands.filter(c => !c.done);
    const allDone = todo.length === 0;
    let pool = allDone ? cands : todo;
    if (avoid && cands.length > 1 && pool.every(c => c.id === avoid)) pool = cands.filter(c => c.id !== avoid);
    const rec = recent || [];
    let fresh = pool.filter(c => !rec.includes(c.id));
    if (!fresh.length) {
      // Bể nhỏ hơn số bài nhớ: chỉ tránh bài vừa bốc ngay trước (nếu còn bài khác)
      const last = rec[rec.length - 1];
      fresh = pool.length > 1 ? pool.filter(c => c.id !== last) : pool;
    }
    const i = Math.min(fresh.length - 1, Math.floor(r() * fresh.length));
    const p = fresh[i];
    return { pick: p, review: allDone || !!p.done, allDone };
  }

  /** Thêm mã bài vào danh sách gần đây, giữ tối đa `max`, không trùng. */
  function pushRecent(recent, id, max) {
    const m = max || RECENT_MAX;
    const out = (recent || []).filter(x => x !== id);
    out.push(id);
    return out.slice(-m);
  }

  // ---------------- lưu trạng thái nhỏ ----------------

  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || '{}');
      return {
        recent: Array.isArray(s.recent) ? s.recent.filter(x => typeof x === 'string').slice(-RECENT_MAX) : [],
        f: FILTERS.some(x => x.id === s.f) ? s.f : 'all'
      };
    } catch (e) { return { recent: [], f: 'all' }; }
  }
  function saveState(s) {
    try { localStorage.setItem(KEY, JSON.stringify({ recent: s.recent.slice(-RECENT_MAX), f: s.f })); } catch (e) { /* bỏ qua */ }
  }

  // ---------------- giao diện ----------------

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const CSS = `
#rl-dialog{margin:auto;inset:0;max-height:calc(100dvh - 1.5rem);overflow:auto}
#rl-dialog::backdrop{background:rgba(15,23,42,.55)}
.rl-chip[aria-pressed="true"]{background:#059669;color:#fff;border-color:#059669}
.rl-card{min-height:7.5rem}
.rl-title{overflow-wrap:anywhere}
@media (prefers-reduced-motion: no-preference){
  @keyframes rl-roll{0%{transform:rotate(0) scale(1)}40%{transform:rotate(200deg) scale(1.12)}100%{transform:rotate(360deg) scale(1)}}
  @keyframes rl-shuffle{0%{transform:translateX(0);opacity:1}25%{transform:translateX(-10px) rotate(-2deg);opacity:.55}
    50%{transform:translateX(10px) rotate(2deg);opacity:.55}75%{transform:translateX(-6px);opacity:.7}100%{transform:none;opacity:1}}
  @keyframes rl-land{0%{transform:scale(.94);opacity:.6}60%{transform:scale(1.02);opacity:1}100%{transform:none}}
  .rl-rolling .rl-dice{animation:rl-roll ${SHUFFLE_MS}ms cubic-bezier(.3,.7,.3,1)}
  .rl-rolling .rl-card{animation:rl-shuffle ${SHUFFLE_MS - 140}ms ease-in-out}
  .rl-landed .rl-card{animation:rl-land 140ms ease-out}
  .rl-entry:hover .rl-dice{transform:rotate(-12deg);transition:transform .2s}
}`;
  function injectCss() {
    if (document.getElementById('rl-style')) return;
    const st = document.createElement('style');
    st.id = 'rl-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  const diceSvg = (cls) => `<svg class="rl-dice ${cls || 'w-4 h-4'}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.3" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.3" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.3" fill="currentColor"/></svg>`;

  let state = loadState();
  let current = null;     // { pick, review }
  let opener = null;      // nút đã mở dialog → trả tiêu điểm khi đóng
  let rolling = false;
  let rollTimer = 0;      // hẹn giờ xáo đang chạy → huỷ khi đổi lọc / đóng
  let openedAt = 0;       // thời điểm mở dialog → bỏ cú bấm thứ 2 của double-click

  function app() { return window.App; }
  function course() { return app() && app().getCourse ? app().getCourse() : null; }
  function storage() { return window.AppStorage; }

  function getCands(filter) {
    const A = app(), S = storage();
    return candidates(course(), {
      filter,
      hasContent: id => (A && A.hasContent ? A.hasContent(id) : true),
      isDone: id => (S && S.isLessonCompleted ? S.isLessonCompleted(id) : false)
    });
  }

  function dialogEl() {
    let d = document.getElementById('rl-dialog');
    if (d) return d;
    d = document.createElement('dialog');
    d.id = 'rl-dialog';
    d.className = 'w-[min(24rem,calc(100vw-1.5rem))] p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl';
    d.setAttribute('aria-labelledby', 'rl-head');
    d.addEventListener('click', onClick);
    d.addEventListener('close', () => {
      clearTimeout(rollTimer);
      rolling = false;
      const o = opener; opener = null;
      if (o && document.contains(o)) o.focus();
    });
    document.body.appendChild(d);
    return d;
  }

  function shellHtml() {
    const chips = FILTERS.map(f => `<button type="button" class="rl-chip px-3 py-1.5 rounded-full border border-slate-300 dark:border-slate-700 text-xs font-semibold transition" data-act="filter" data-f="${f.id}" aria-pressed="${state.f === f.id}">${f.label}</button>`).join('');
    return `
      <div class="flex items-center justify-between gap-2">
        <h2 id="rl-head" class="text-sm font-extrabold flex items-center gap-2 text-emerald-700 dark:text-emerald-300">${diceSvg('w-5 h-5')}<span>Bài ngẫu nhiên</span></h2>
        <button type="button" data-act="close" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Đóng">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <div class="mt-3 flex flex-wrap gap-2" role="group" aria-label="Lọc theo mảng">${chips}</div>
      <div id="rl-stage" class="mt-3"><div class="rl-card"></div></div>
      <p id="rl-live" class="sr-only" aria-live="polite"></p>
      <div class="mt-4 flex flex-col-reverse sm:flex-row gap-2">
        <button type="button" data-act="reroll" class="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition flex items-center justify-center gap-1.5">${diceSvg()}<span>Đổi bài khác</span></button>
        <button type="button" data-act="go" class="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-md transition">Học bài này</button>
      </div>`;
  }

  function cardHtml(res) {
    if (!res || !res.pick) {
      return `<div class="rl-card p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center text-center">Chưa có bài lẻ cho mục này.</div>`;
    }
    const c = res.pick, l = c.lesson;
    const trackLbl = c.track === 'pron' ? 'Phát âm' : 'TOEIC';
    const status = c.done
      ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">Đã học</span>`
      : `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">Chưa học</span>`;
    const reviewTag = res.review ? `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">Ôn lại</span>` : '';
    return `
      <div class="rl-card p-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-gradient-to-br from-emerald-500/10 to-transparent space-y-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">${trackLbl}</span>${status}${reviewTag}
        </div>
        <div class="rl-title text-base font-extrabold">${l.code ? `Bài ${esc(l.code)} · ` : ''}${esc(l.title)}</div>
        <div class="text-xs text-slate-600 dark:text-slate-400">~${esc(l.minutes || '?')} phút</div>
        ${res.allDone ? `<p class="text-[11px] text-slate-500 dark:text-slate-400">Bạn đã học hết bài lẻ — chọn bài này để ôn lại.</p>` : ''}
      </div>`;
  }

  function syncChips(d) {
    d.querySelectorAll('[data-act="filter"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === state.f)));
  }

  function announce(d, res) {
    const live = d.querySelector('#rl-live');
    if (!live) return;
    live.textContent = '';
    const t = res && res.pick
      ? `${res.review ? 'Ôn lại: ' : ''}${res.pick.lesson.title || res.pick.id}, khoảng ${res.pick.lesson.minutes || '?'} phút, ${res.pick.done ? 'đã học' : 'chưa học'}.`
      : 'Chưa có bài lẻ cho mục này.';
    setTimeout(() => { live.textContent = t; }, 60);
  }

  function roll(reroll) {
    const d = document.getElementById('rl-dialog');
    if (!d || rolling) return;
    clearTimeout(rollTimer);
    const avoid = reroll && current && current.pick ? current.pick.id : undefined;
    const res = pick(getCands(state.f), state.recent, undefined, avoid);
    current = res;
    if (res.pick) { state.recent = pushRecent(state.recent, res.pick.id); }
    saveState(state);
    const stage = d.querySelector('#rl-stage');
    const goBtn = d.querySelector('[data-act="go"]');
    const reBtn = d.querySelector('[data-act="reroll"]');
    goBtn.disabled = !res.pick;
    reBtn.disabled = !res.pick || getCands(state.f).length < 2;
    reBtn.classList.toggle('opacity-50', reBtn.disabled);

    const land = () => {
      stage.innerHTML = cardHtml(res);
      d.classList.remove('rl-rolling');
      if (!reduce()) {
        d.classList.add('rl-landed');
        setTimeout(() => d.classList.remove('rl-landed'), 160);
      }
      rolling = false;
      announce(d, res);
    };
    if (reduce() || !res.pick) { land(); return; }
    // Xáo: thẻ cũ lắc + xúc xắc quay, rồi hiện bài mới (tổng ≈ SHUFFLE_MS)
    rolling = true;
    d.classList.remove('rl-landed');
    void d.offsetWidth;                  // khởi động lại animation CSS
    d.classList.add('rl-rolling');
    rollTimer = setTimeout(() => { if (d.open) land(); else rolling = false; }, SHUFFLE_MS - 140);
  }

  function open(ev) {
    injectCss();
    state = loadState();
    const d = dialogEl();
    opener = (ev && ev.currentTarget instanceof Element) ? ev.currentTarget
      : (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    d.innerHTML = shellHtml();
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
    openedAt = performance.now();
    current = null;
    roll();
    const go = d.querySelector('[data-act="go"]');
    (go && !go.disabled ? go : d.querySelector('[data-act="close"]')).focus();
  }

  function close() {
    const d = document.getElementById('rl-dialog');
    if (d && d.open) d.close();
  }

  function onClick(e) {
    const d = e.currentTarget;
    if (e.target === d) {
      // Chỉ đóng khi bấm thật sự ra ngoài khung (nền); padding/khoảng trống trong khung cũng có target = dialog
      const r = d.getBoundingClientRect();
      const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (outside && performance.now() - openedAt > 300) close();
      return;
    }
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'close') close();
    else if (act === 'filter') {
      if (state.f === b.dataset.f) return;
      state.f = b.dataset.f;
      saveState(state);
      syncChips(d);
      rolling = false;
      roll();
    } else if (act === 'reroll') roll(true);
    else if (act === 'go') {
      if (!current || !current.pick || rolling) return;
      const id = current.pick.id;
      opener = null;                                // màn bài học thay Home → không trả tiêu điểm
      close();
      if (app() && app().startLesson) app().startLesson(id);
    }
  }

  // ---------------- nút vào ở Home ----------------

  const entryBtn = (id, extra) => `<button type="button" id="${id}" class="rl-entry ${extra} rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950 font-semibold text-xs transition inline-flex items-center justify-center gap-1.5" aria-haspopup="dialog">${diceSvg()}<span>Bài ngẫu nhiên</span></button>`;

  /**
   * Gắn 2 nút "Bài ngẫu nhiên" ở Home: (1) ngay dưới thẻ "Gợi ý bài tiếp theo", (2) ở đầu khung Lộ trình.
   * Gọi lại sau mỗi lần renderHome (idempotent). Không có bài lẻ nào → gỡ nút.
   */
  function mount() {
    injectCss();
    const has = getCands('all').length > 0;
    const banner = document.getElementById('smart-next-banner');
    const meta = document.getElementById('home-course-meta');
    let slot = document.getElementById('rl-home-slot');
    let head = document.getElementById('rl-head-btn');
    if (!has) { if (slot) slot.remove(); if (head) head.parentElement.remove(); return; }
    if (banner && !slot) {
      slot = document.createElement('div');
      slot.id = 'rl-home-slot';
      slot.className = 'flex justify-end -mt-3';
      slot.innerHTML = entryBtn('rl-home-btn', 'w-full sm:w-auto px-4 py-2');
      banner.insertAdjacentElement('afterend', slot);
      slot.firstElementChild.addEventListener('click', open);
    }
    if (meta && !head) {
      const wrap = document.createElement('div');
      wrap.className = 'pt-1';
      wrap.innerHTML = entryBtn('rl-head-btn', 'px-3 py-1.5');
      meta.insertAdjacentElement('afterend', wrap);
      wrap.firstElementChild.addEventListener('click', open);
    }
  }

  window.RandomLesson = {
    open, close, mount,
    _: { trackOf, candidates, pick, pushRecent, RECENT_MAX, KEY }
  };
})();
