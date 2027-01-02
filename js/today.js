// app/js/today.js — Màn "Hôm nay": bài kế tiếp + việc phát âm trong ngày, mỗi việc đếm được (2026-12-30 [claude])
// Việc lấy từ shared:plan (flashcard ghi). Chưa có lộ trình → 3 việc gợi ý, chốt một lần mỗi ngày (Progress.tasks).
// Tự tích theo shared:done; bài đã đạt từ trước cũng tính là xong. Phút chỉ là phụ.
(function () {
  'use strict';
  const P = window.Progress;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TICK = '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const UNIT = { confuse: 'câu', mistakes: 'lỗi', cards: 'thẻ', shadow: 'câu', tone: 'câu' };
  const GO = { confuse: '#go=confuse', mistakes: '#go=mistakes', cards: '#go=study', shadow: '#go=shadow', tone: '#tone' };

  const lessonIdOf = (t) => (/^lesson:(.+)$/.exec(t.need.unit) || [])[1] || (P.parseRoute(t.go) || {}).id || '';
  function lessonInfo(id) {
    const c = window.App.getCourse() || {};
    return (c.lessons || []).find(l => l.id === id) || (c.reviews || []).find(r => r.id === id) || null;
  }
  function lessonOk(t) {
    const id = (/^lesson:(.+)$/.exec(t.need.unit) || [])[1];
    const l = id && window.AppStorage.getState().lessons[id];
    return !!(l && l.completed && (l.score || 0) >= (t.need.pct || 0));
  }
  function states() {
    const units = P.dayUnits();
    return P.tasks().map(t => {
      const st = P.taskState(t, units, lessonOk(t));
      if (t.need.unit === 'mistakes' && !st.done && window.MistakeDrill && !window.MistakeDrill.count()) {
        // Sổ lỗi trống: không có gì để ôn → coi như xong, báo flashcard bằng n 0 + pct 100
        st.done = true; st.none = true;
        if (!(units.mistakes && units.mistakes.pct === 100)) P.record('mistakes', { n: 0, pct: 100 });
      }
      return { t, st };
    });
  }

  // Gợi ý khi flashcard chưa ghi lộ trình
  P.setSuggest(() => {
    const l = window.App.nextLesson(), out = [];
    if (l) out.push({ id: 'g-lesson', app: 'pa', vi: `Bài ${l.code}: ${l.title}`, go: '#lesson=' + l.id, need: { unit: 'lesson:' + l.id, n: 1, pct: 80 } });
    out.push({ id: 'g-confuse', app: 'pa', vi: 'Âm dễ nhầm', go: '#go=confuse', need: { unit: 'confuse', n: 20, pct: 80 } });
    const due = window.AppStorage.getDueCardsCount();
    out.push(due >= 5 ? { id: 'g-cards', app: 'pa', vi: 'Ôn thẻ đến hạn', go: '#go=study', need: { unit: 'cards', n: Math.min(20, due), pct: 0 } }
      : { id: 'g-tone', app: 'pa', vi: 'Đọc theo câu mẫu', go: '#tone', need: { unit: 'tone', n: 3, pct: 0 } });
    return out;
  });

  /** Một dòng nói rõ thế nào là xong, còn bao nhiêu. */
  function goalText(t, st) {
    const u = t.need.unit;
    if (!u) return st.done ? 'Đã xong' : 'Tích bên lộ trình khi làm xong';
    if (/^lesson:/.test(u)) {
      if (st.done) { const l = window.AppStorage.getState().lessons[u.slice(7)]; const best = Math.max(st.pct || 0, (l && l.score) || 0); return best ? `Đã đạt ${best}%` : 'Đã đạt'; }
      return st.lowPct ? `Mới đạt ${st.pct}%, cần ${st.needPct}%` : `Xong khi kiểm tra đạt ${st.needPct || 80}%<span data-steps="${esc(u.slice(7))}"></span>`;
    }
    const name = UNIT[u];
    if (st.none) return 'Sổ lỗi đang trống';
    if (st.done) return `Xong ${st.need} ${name}${st.pct && st.needPct ? `, đúng ${st.pct}%` : ''}`;
    if (st.lowPct) return st.pct ? `${t.need.n} ${name} gần nhất đúng ${st.pct}%, cần ${st.needPct}%` : `Đủ số ${name}, làm tiếp để đủ ${st.needPct}% đúng`;
    return `${st.n ? `Còn ${st.left}/${st.need}` : st.need} ${name}${st.needPct ? `, đúng từ ${st.needPct}%` : ''}`;
  }

  function row({ t, st }, i) {
    const l = /^lesson:/.test(t.need.unit) ? lessonInfo(lessonIdOf(t)) : null;
    const go = t.go || GO[t.need.unit] || (l ? '#lesson=' + l.id : '');
    const can = !!P.parseRoute(go);
    const part = !st.done && st.need > 1 && st.n > 0 ? Math.round(st.n / st.need * 100) : 0;
    return `<li class="todo flex items-center gap-3 px-3 sm:px-4 py-2.5 min-h-16" data-task="${esc(t.id)}" data-done="${st.done ? 1 : 0}">
      <span class="todo-tick ${st.done ? 'on' : ''}" role="img" aria-label="${st.done ? 'Đã xong' : 'Chưa xong'}">${TICK}</span>
      <div class="flex-1 min-w-0">
        <div class="text-[15px] font-semibold leading-snug ${st.done ? 'text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-white'} line-clamp-2">${esc(t.vi)}</div>
        <div class="text-[13px] text-slate-500 dark:text-slate-400">${goalText(t, st)}</div>
        ${part ? `<div class="mt-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden max-w-56"><div class="h-full bg-emerald-500" style="width:${part}%"></div></div>` : ''}
      </div>
      ${can ? `<button type="button" class="btn-sub shrink-0" data-go="${esc(go)}" aria-label="${st.done ? 'Làm lại' : 'Làm'}: ${esc(t.vi)}">${st.done ? 'Làm lại' : 'Làm'}</button>` : ''}
    </li>`;
  }

  function hero(list) {
    const App = window.App, R = window.AppStorage.getState().resume;
    const undone = list.find(x => !x.st.done && /^lesson:/.test(x.t.need.unit) && lessonInfo(lessonIdOf(x.t)));
    const resume = R && !window.AppStorage.isLessonCompleted(R.id) ? lessonInfo(R.id) : null;
    const l = undone ? lessonInfo(lessonIdOf(undone.t)) : resume || App.nextLesson();
    const allDone = list.length > 0 && list.every(x => x.st.done);
    if (!l) return `<section class="next-card p-5 flex items-center gap-4">${window.Mascot.html('happy', 'w-20 h-20')}
        <div class="flex-1 space-y-3"><h2 class="text-xl font-extrabold">Đã học hết các bài</h2><button type="button" class="btn-main" data-go="#go=study">Ôn tập</button></div></section>`;
    const mid = R && R.id === l.id && R.step > 0;
    // Sân khấu: sóng + khẩu hình do js/look.js gắn vào (data-lk="stage")
    return `<section class="lk-stage" data-lk="stage" data-lesson="${esc(l.id)}">
        <div class="lk-stage-t">
          <p class="lk-k">${allDone ? 'Xong việc hôm nay' : mid ? `Đang học dở, bước ${R.step + 1}/${R.total}` : 'Bài kế tiếp'}</p>
          <h2>${esc(l.title).replace(/\/[^\s\/]{1,5}\//g, '<span class="whitespace-nowrap">$&</span>')}</h2>
          <p class="lk-k">${l.code ? 'Bài ' + esc(l.code) : ''}<span data-steps="${esc(l.id)}"></span>${l.minutes ? `, khoảng ${esc(l.minutes)} phút` : ''}</p>
        </div>
        <div class="lk-face" ${allDone ? 'data-keep="1"' : ''}>${window.Mascot.html(allDone ? 'mai' : 'happy', 'lk-char')}</div>
        <button type="button" class="lk-track" disabled aria-label="Nghe từ mẫu"><span class="lk-play">${window.Look ? window.Look.MIC : ''}</span><span class="lk-word"></span><span class="lk-wave"><canvas aria-hidden="true"></canvas><span class="lk-sounds" aria-hidden="true"></span></span></button>
      <button type="button" id="btn-next-lesson" class="btn-main lk-go" data-go="#lesson=${esc(l.id)}">${allDone && !mid ? 'Học thêm' : 'Học tiếp'}</button>
    </section>`;
  }

  // Số bước của bài: đọc từ file bài, nhớ trong phiên
  const stepsP = {};
  function fillSteps(root) {
    root.querySelectorAll('[data-steps]').forEach(async el => {
      const id = el.dataset.steps;
      if (!/L\d+$/.test(id)) return;
      stepsP[id] = stepsP[id] || window.LessonPlayer.fetchLesson(id).then(d => (d.steps || []).filter(s => s.type !== 'cards').length).catch(() => 0);
      const n = await stepsP[id];
      if (n && el.isConnected) el.textContent = `, ${n} bước`;
    });
  }

  function render() {
    const root = document.getElementById('today-root');
    if (!root || !window.App.getCourse()) return;
    const list = states(), plan = P.plan(), done = list.filter(x => x.st.done).length;
    const left = window.Shared ? window.Shared._.diffDays(P.today(), P.exam()) : 0;
    root.innerHTML = hero(list) + `
      <section class="card-x lk-tasks" aria-labelledby="today-h">
        <div class="flex items-center justify-between gap-3 px-3 sm:px-4 pt-3 pb-1">
          <h2 id="today-h" class="text-base font-extrabold text-slate-900 dark:text-white">${plan.has ? 'Việc hôm nay' : 'Gợi ý hôm nay'}${list.length ? ` <span class="font-semibold text-slate-500 dark:text-slate-400 tabular-nums">${done}/${list.length}</span>` : ''}</h2>
          <a href="${P.PLAN_URL}" class="inline-flex items-center min-h-11 px-2 -mr-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300 hover:underline">${left > 0 ? `Lộ trình, còn ${left} ngày` : left === 0 ? 'Hôm nay thi' : 'Mở lộ trình'}</a>
        </div>
        ${list.length ? `<ul>${list.map(row).join('')}</ul>` : '<p class="px-4 pb-4 pt-1 text-sm text-slate-600 dark:text-slate-300">Hôm nay lộ trình không có việc phát âm.</p>'}
      </section>${window.Look ? window.Look.homeHtml() : ''}`;
    fillSteps(root);
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-go]');
    if (b) window.App.go(b.dataset.go);
  });
  // Flashcard mở ở tab khác vừa ghi lộ trình, hoặc quay lại sau nửa đêm
  window.addEventListener('storage', e => { if (e.key === 'shared:plan' && window.App.screen() === 'scr-home') render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && window.App && window.App.screen && window.App.screen() === 'scr-home') render(); });

  // App mở qua nửa đêm: sang ngày mới thì vẽ lại
  let day = P.today();
  setInterval(() => { if (P.today() === day) return; day = P.today(); if (window.App && window.App.screen && window.App.screen() === 'scr-home') { render(); if (window.Daily) window.Daily.render(); } }, 30000);

  window.Today = { render, states, goalText };
})();
