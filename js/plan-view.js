// app/js/plan-view.js — Tab "Lộ trình": việc hôm nay, lịch 10 tuần, sổ điểm mock, đếm ngược ngày thi (2026-11-22 [claude])
// Dữ liệu kế hoạch: course.json khóa "plan" (bản web lấy từ gói đã giải mã); thiếu thì thử content/plan_draft.json.
// Tiến độ lưu trong pa:thinh → state.plan (storage.js), nên đi kèm file sao lưu JSON.
(function () {
  'use strict';

  let planCache;          // undefined = chưa nạp; null = không có kế hoạch
  let planSource = '';    // 'course' | 'draft'
  let loading = null;

  const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const PART_MAX = { p1: 6, p2: 25, p3: 39, p4: 30, p5: 30, p6: 16, p7: 54 };

  // ---------- tiện ích ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function iso(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function todayStr() {
    // ?plan_today=YYYY-MM-DD để thử giao diện ở một ngày khác
    try {
      const q = new URLSearchParams(location.search).get('plan_today');
      if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
    } catch (e) { /* bỏ qua */ }
    return iso(new Date());
  }
  function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
  function fmtDay(s) { const d = parse(s); return `${WD[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; }
  function fmtFull(s) { const d = parse(s); return `${fmtDay(s)}/${d.getFullYear()}`; }
  function course() { return (window.App && window.App.getCourse && window.App.getCourse()) || null; }

  // ---------- nạp kế hoạch ----------
  async function loadPlan() {
    if (planCache !== undefined) return planCache;
    if (loading) return loading;
    loading = (async () => {
      const c = course();
      if (c && c.plan && Array.isArray(c.plan.weeks)) { planSource = 'course'; return c.plan; }
      try {
        const res = await fetch('./content/plan_draft.json', { cache: 'no-store' });
        if (res.ok) {
          const p = await res.json();
          if (p && Array.isArray(p.weeks)) { planSource = 'draft'; return p; }
        }
      } catch (e) { /* không có bản nháp */ }
      return null;
    })();
    planCache = await loading;
    loading = null;
    return planCache;
  }

  // ---------- truy vấn ----------
  function findWeek(plan, ds) {
    return (plan.weeks || []).find(w => ds >= w.from && ds <= w.to) || null;
  }
  function findDay(plan, ds) {
    for (const w of plan.weeks || []) {
      const d = (w.days || []).find(x => x.date === ds);
      if (d) return { week: w, day: d };
    }
    return null;
  }
  function dailyFor(plan, week, ds) {
    if (!week || ds > plan.exam) return [];
    return (plan.daily || []).filter(it => (!it.from || ds >= it.from) && (!it.to || ds <= it.to)).map(it => {
      const out = { id: 'daily-' + it.id, text: it.text, minutes: it.minutes || 0, slot: 'Hằng ngày', screen: it.screen };
      if (it.week_lessons) {
        const les = it.week_lessons[String(week.n)];
        if (les) { out.lesson = les; out.screen = null; }
        else if (it.after_text) { out.text = it.text + ': ' + it.after_text; out.screen = it.after_screen || it.screen; }
      }
      return out;
    });
  }
  function tasksFor(plan, ds) {
    const f = findDay(plan, ds);
    const week = f ? f.week : findWeek(plan, ds);
    return (f ? f.day.tasks : []).concat(dailyFor(plan, week, ds));
  }
  function isDone(ds, id) { return AppStorage.isPlanTaskDone(ds, id); }

  function lessonInfo(id) {
    const c = course();
    const has = window.App && window.App.hasContent;
    if (/^U\d+R$/.test(id)) {
      const unit = Number(id.slice(1, -1));
      const rv = ((c && c.reviews) || []).find(r => r.id === id);
      const ok = !!(c && has && (c.lessons || []).some(l => l.unit === unit && has(l.id)));
      return { title: rv ? rv.title : 'Ôn chương ' + unit, ok, done: AppStorage.isLessonCompleted(id) };
    }
    const l = ((c && c.lessons) || []).find(x => x.id === id);
    return { title: l ? l.title : '', ok: !!(has && has(id)), done: AppStorage.isLessonCompleted(id) };
  }

  // ---------- giao diện: một việc ----------
  function taskRow(ds, tk, compact) {
    const done = isDone(ds, tk.id);
    const cid = `pt-${ds}-${tk.id}`;
    let action = '';
    if (tk.lesson) {
      const li = lessonInfo(tk.lesson);
      action = li.ok
        ? `<button data-open-lesson="${esc(tk.lesson)}" class="shrink-0 px-2.5 py-1 rounded-lg ${li.done ? 'border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300' : 'bg-emerald-600 hover:bg-emerald-700 text-white'} text-[11px] font-semibold transition" title="${esc(li.title)}">${li.done ? '✓ ' : ''}Mở ${esc(tk.lesson)}</button>`
        : `<span class="shrink-0 px-2 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-400" title="Bài chưa có nội dung">${esc(tk.lesson)} · đang soạn</span>`;
    } else if (tk.screen) {
      const label = { 'scr-mistakes': 'Sổ lỗi', 'scr-study': 'Ôn tập', 'scr-confuse': 'Âm dễ nhầm', 'scr-plan': 'Ghi điểm' }[tk.screen] || 'Mở';
      action = tk.screen === 'scr-plan'
        ? `<button data-goto-mock class="shrink-0 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400 transition">${label}</button>`
        : `<button data-goto="${esc(tk.screen)}" class="shrink-0 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-400 transition">${label}</button>`;
    }
    const lessonTitle = tk.lesson ? lessonInfo(tk.lesson).title : '';
    return `
      <div class="flex items-start gap-3 ${compact ? 'py-2' : 'py-2.5'}">
        <input type="checkbox" id="${esc(cid)}" data-date="${esc(ds)}" data-task="${esc(tk.id)}" ${done ? 'checked' : ''} class="mt-0.5 w-4 h-4 shrink-0 accent-emerald-600 cursor-pointer">
        <label for="${esc(cid)}" class="flex-1 min-w-0 cursor-pointer">
          <span class="block text-xs ${done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}">${esc(tk.text)}${lessonTitle ? ` <span class="text-slate-500 dark:text-slate-400">· ${esc(tk.lesson)} ${esc(lessonTitle)}</span>` : ''}</span>
          <span class="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${tk.slot ? esc(tk.slot) + ' · ' : ''}${tk.minutes ? tk.minutes + ' phút' : ''}</span>
        </label>
        ${action}
      </div>`;
  }

  function dayStats(plan, ds) {
    const list = tasksFor(plan, ds);
    const done = list.filter(t => isDone(ds, t.id)).length;
    return { list, done, total: list.length, minutes: list.reduce((s, t) => s + (t.minutes || 0), 0) };
  }

  // ---------- thẻ đầu trang + hôm nay ----------
  function renderTop(plan, today) {
    const left = daysBetween(today, plan.exam);
    const week = findWeek(plan, today);
    const before = today < plan.start;
    const after = today > plan.exam;
    const nextMock = (plan.mocks || []).find(m => m.date >= today);
    let weekLine = '';
    if (before) weekLine = `Bắt đầu ${fmtFull(plan.start)} (còn ${daysBetween(today, plan.start)} ngày)`;
    else if (week) weekLine = `Tuần ${week.n}/${plan.weeks.length} · ${esc(week.focus)}`;
    else if (after) weekLine = 'Đã qua ngày thi';
    const countdown = left > 0
      ? `<div class="text-3xl font-black font-mono text-emerald-600 dark:text-emerald-400 leading-none">${left}</div><div class="text-[11px] text-slate-500 dark:text-slate-400 mt-1">ngày đến kỳ thi</div>`
      : left === 0
        ? `<div class="text-xl font-black text-emerald-600 dark:text-emerald-400">Hôm nay thi!</div>`
        : `<div class="text-sm font-bold text-slate-500">Đã thi</div>`;
    return `
      <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="space-y-1 min-w-0">
          <h2 class="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">Lộ trình TOEIC L&amp;R ${plan.exam_mode === 'computer' ? '(thi máy)' : ''}</h2>
          <p class="text-xs text-slate-600 dark:text-slate-300">${weekLine}</p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">Ngày thi: <b>${fmtFull(plan.exam)}</b>${nextMock ? ` · Mock tới: <b>#${nextMock.n}${nextMock.cp ? ' = ' + esc(nextMock.cp) : ''}</b> ${fmtDay(nextMock.date)}` : ''}${planSource === 'draft' ? ' · <span class="text-amber-600 dark:text-amber-400">bản nháp (plan_draft.json)</span>' : ''}</p>
        </div>
        <div class="text-left sm:text-right shrink-0">${countdown}</div>
      </div>`;
  }

  function renderToday(plan, today) {
    let ds = today, heading = 'Hôm nay', note = '';
    if (today < plan.start) { ds = plan.start; heading = 'Ngày đầu tiên'; note = 'Lộ trình chưa bắt đầu. Đây là việc của ngày đầu.'; }
    if (today > plan.exam) {
      return `<div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm text-sm text-slate-600 dark:text-slate-300">Đã qua ngày thi ${fmtFull(plan.exam)}. Xem lại sổ điểm mock bên dưới.</div>`;
    }
    const st = dayStats(plan, ds);
    const pct = st.total ? Math.round(st.done / st.total * 100) : 0;
    // việc còn sót trong tuần này (các ngày trước hôm nay)
    const week = findWeek(plan, ds);
    let missed = 0;
    if (week && ds === today) {
      (week.days || []).forEach(d => { if (d.date < today) missed += dayStats(plan, d.date).list.filter(t => !isDone(d.date, t.id)).length; });
    }
    return `
      <div class="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-300 dark:border-emerald-800 shadow-sm overflow-hidden">
        <div class="p-4 sm:p-5 bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-transparent flex items-center justify-between gap-3">
          <div>
            <div class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white uppercase tracking-wider inline-block">${heading}</div>
            <div class="text-base font-extrabold text-slate-900 dark:text-white mt-1">${fmtFull(ds)}</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400">${st.done}/${st.total} việc · khoảng ${st.minutes} phút${note ? ' · ' + note : ''}</div>
          </div>
          <div class="w-16 text-right"><div class="text-lg font-black font-mono ${pct === 100 ? 'text-emerald-600' : 'text-slate-700 dark:text-slate-200'}">${pct}%</div></div>
        </div>
        <div class="h-1.5 bg-slate-100 dark:bg-slate-800"><div class="h-full bg-emerald-500 transition-[width] duration-300" style="width:${pct}%"></div></div>
        <div class="px-4 sm:px-5 divide-y divide-slate-100 dark:divide-slate-800">
          ${st.list.length ? st.list.map(t => taskRow(ds, t)).join('') : '<p class="py-4 text-xs text-slate-500">Hôm nay không có việc theo lịch. Nghỉ ngơi hoặc bù buổi đã lỡ.</p>'}
        </div>
        ${missed ? `<div class="px-4 sm:px-5 py-2.5 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border-t border-amber-200 dark:border-amber-900">Còn ${missed} việc chưa xong ở các ngày trước trong tuần này (xem lịch tuần bên dưới). Lỡ ≥ 2 buổi sáng thì bù chiều CN 14:00–15:30.</div>` : ''}
      </div>`;
  }

  // ---------- lịch tuần ----------
  function renderWeeks(plan, today) {
    const cur = findWeek(plan, today) || (today < plan.start ? plan.weeks[0] : null);
    return `
      <div class="space-y-3">
        <h3 class="text-sm font-black uppercase tracking-wide text-slate-800 dark:text-slate-100 px-1">Lịch 10 tuần</h3>
        ${plan.weeks.map(w => {
          let tot = 0, dn = 0;
          const days = [];
          for (let d = parse(w.from); iso(d) <= w.to; d.setDate(d.getDate() + 1)) {
            const ds = iso(d);
            const st = dayStats(plan, ds);
            if (!st.total) continue;
            tot += st.total; dn += st.done;
            days.push({ ds, st });
          }
          const isCur = cur && cur.n === w.n;
          const past = w.to < today;
          const pct = tot ? Math.round(dn / tot * 100) : 0;
          return `
          <details class="plan-week bg-white dark:bg-slate-900 rounded-2xl border ${isCur ? 'border-emerald-400 dark:border-emerald-700' : 'border-slate-200 dark:border-slate-800'} shadow-sm overflow-hidden" data-week="${w.n}" ${isCur ? 'open' : ''}>
            <summary class="p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 list-none">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-10 h-10 shrink-0 rounded-xl ${pct === 100 ? 'bg-emerald-500 text-white' : isCur ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'} font-black text-sm flex items-center justify-center font-mono">T${w.n}</div>
                <div class="min-w-0">
                  <div class="text-xs font-bold text-slate-900 dark:text-white">${fmtDay(w.from)} – ${fmtDay(w.to)}${isCur ? ' <span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-600 text-white">tuần này</span>' : ''}</div>
                  <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${esc(w.focus)}</div>
                </div>
              </div>
              <div class="text-right shrink-0">
                <div class="text-xs font-bold ${pct === 100 ? 'text-emerald-600' : past && pct < 100 ? 'text-amber-600' : 'text-slate-600 dark:text-slate-300'}">${dn}/${tot}</div>
                <div class="text-[10px] text-slate-400">việc</div>
              </div>
            </summary>
            <div class="border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 divide-y divide-slate-100 dark:divide-slate-800">
              ${days.map(({ ds, st }) => `
                <div class="px-4 py-2 ${ds === today ? 'bg-emerald-50/60 dark:bg-emerald-950/20' : ''}">
                  <div class="flex items-center justify-between pt-1">
                    <span class="text-[11px] font-bold ${ds === today ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-600 dark:text-slate-300'}">${fmtDay(ds)}${ds === today ? ' · hôm nay' : ''}</span>
                    <span class="text-[10px] font-mono text-slate-400">${st.done}/${st.total} · ${st.minutes}'</span>
                  </div>
                  <div class="divide-y divide-slate-100 dark:divide-slate-800/70">${st.list.map(t => taskRow(ds, t, true)).join('')}</div>
                </div>`).join('')}
            </div>
          </details>`;
        }).join('')}
      </div>`;
  }

  // ---------- mock: form, bảng, mốc ----------
  function cpTarget(cp, byCp) {
    if (cp.total_min) return cp.total_min;
    if (cp.total_delta && byCp[cp.total_delta.from]) return byCp[cp.total_delta.from].total + cp.total_delta.plus;
    return null;
  }
  function mockForCp(plan, cp, mocks) {
    return mocks.find(m => cp.mock && Number(m.n) === cp.mock) || mocks.find(m => m.date === cp.date) || null;
  }

  function renderChart(plan, mocks, cps) {
    const W = 640, H = 200, padL = 36, padR = 12, padT = 12, padB = 26;
    const x0 = parse(plan.start).getTime(), x1 = parse(plan.exam).getTime();
    const ymin = 400, ymax = 900;
    const X = ds => padL + (parse(ds).getTime() - x0) / (x1 - x0) * (W - padL - padR);
    const Y = v => padT + (1 - (Math.max(ymin, Math.min(ymax, v)) - ymin) / (ymax - ymin)) * (H - padT - padB);
    const grid = [500, 600, 700, 800].map(v => `<line x1="${padL}" x2="${W - padR}" y1="${Y(v)}" y2="${Y(v)}" class="stroke-slate-200 dark:stroke-slate-800" stroke-width="1"/><text x="${padL - 6}" y="${Y(v) + 3}" text-anchor="end" class="fill-slate-400" font-size="10">${v}</text>`).join('');
    const pts = mocks.filter(m => m.date >= plan.start && m.date <= plan.exam && m.total).map(m => [X(m.date), Y(m.total), m]);
    const line = pts.length > 1 ? `<polyline points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" class="stroke-emerald-500" stroke-width="2"/>` : '';
    const dots = pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4" class="fill-emerald-500"><title>${fmtDay(p[2].date)}: ${p[2].total}</title></circle><text x="${p[0].toFixed(1)}" y="${(p[1] - 8).toFixed(1)}" text-anchor="middle" font-size="10" class="fill-slate-600 dark:fill-slate-300" font-weight="700">${p[2].total}</text>`).join('');
    const targets = cps.filter(c => c.target).map(c => {
      const cx = X(c.cp.date), cy = Y(c.target);
      return `<line x1="${(cx - 10).toFixed(1)}" x2="${(cx + 10).toFixed(1)}" y1="${cy.toFixed(1)}" y2="${cy.toFixed(1)}" class="stroke-amber-500" stroke-width="3" stroke-linecap="round"><title>${c.cp.id} cần ≥ ${c.target}</title></line>`;
    }).join('');
    const labels = cps.map(c => `<text x="${X(c.cp.date).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" class="fill-slate-500">${c.cp.id}</text>`).join('')
      + `<text x="${X(plan.exam).toFixed(1)}" y="${H - 8}" text-anchor="end" font-size="10" class="fill-emerald-600" font-weight="700">Thi</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" class="w-full h-auto" role="img" aria-label="Biểu đồ tổng điểm mock so với mốc">${grid}${targets}${line}${dots}${labels}</svg>
      <div class="flex flex-wrap gap-4 text-[11px] text-slate-500 dark:text-slate-400 mt-1"><span><span class="inline-block w-3 h-0.5 bg-emerald-500 align-middle"></span> Tổng điểm mock</span><span><span class="inline-block w-3 h-1 bg-amber-500 align-middle rounded"></span> Mức tối thiểu của mốc</span></div>`;
  }

  // Thanh khoảng cách tới mốc kế tiếp + nhãn kỷ lục (đợt 1 engage, 12/12). Chỉ đọc mocks/checkpoints.
  function renderGoalGap(mocks, cps) {
    const scored = mocks.filter(m => m.total);
    if (!scored.length) return '';
    const last = scored.reduce((a, b) => ((b.date || '') >= (a.date || '') ? b : a));
    const best = Math.max(...scored.map(m => m.total));
    const isPr = scored.length >= 2 && last.total === best && scored.filter(m => m.total === best).length === 1;
    // Cùng luật với cột KQ của bảng mốc: đạt = tổng ≥ chỉ tiêu VÀ L/R đạt ngưỡng (nếu có)
    const meets = (m, c) => !!m && m.total >= c.target && (!c.cp.l_min || m.l >= c.cp.l_min) && (!c.cp.r_min || m.r >= c.cp.r_min);
    const next = cps.find(c => c.target != null && !meets(c.m, c));
    const pr = isPr ? '<span class="ml-2 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] font-bold">Kỷ lục mới</span>' : '';
    if (!next) return `<div class="text-xs text-emerald-700 dark:text-emerald-300 font-semibold">Mock gần nhất: <b class="font-mono">${last.total}</b>${pr} · đã qua mọi mốc có chỉ tiêu.</div>`;
    const gap = next.target - last.total;
    const lrShort = gap <= 0 && !meets(last, next);   // tổng đủ nhưng L hoặc R chưa đạt ngưỡng
    const pct = Math.max(4, Math.min(100, Math.round(last.total / next.target * 100)));
    return `
        <div class="space-y-1.5">
          <div class="flex flex-wrap items-baseline justify-between gap-2 text-xs">
            <span>Mock gần nhất <b class="font-mono">${last.total}</b>${pr}</span>
            <span class="text-slate-500 dark:text-slate-400">Mốc <b>${esc(next.cp.id)}</b> cần ≥ <b class="font-mono">${next.target}</b> · ${gap > 0 ? `còn <b class="font-mono text-amber-600 dark:text-amber-400">${gap}</b> điểm` : lrShort ? `tổng đủ, <b class="text-amber-600 dark:text-amber-400">L ≥ ${next.cp.l_min || 0} / R ≥ ${next.cp.r_min || 0} chưa đạt</b>` : '<b class="text-emerald-600 dark:text-emerald-400">mock gần nhất đã đạt mức này</b>'}</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div class="h-full rounded-full ${gap > 0 || lrShort ? 'bg-amber-500' : 'bg-emerald-500'} transition-[width] duration-500" style="width:${pct}%"></div></div>
        </div>`;
  }

  function renderMocks(plan, today) {
    const mocks = (AppStorage.getPlanState().mocks || []).map(m => Object.assign({}, m, { total: (Number(m.l) || 0) + (Number(m.r) || 0) }));
    const byCp = {};
    const cps = (plan.checkpoints || []).map(cp => {
      const m = mockForCp(plan, cp, mocks);
      if (m) byCp[cp.id] = m;
      return { cp, m };
    });
    cps.forEach(c => { c.target = cpTarget(c.cp, byCp); });

    const defMock = (plan.mocks || []).find(m => m.date === today) || (plan.mocks || []).slice().reverse().find(m => m.date <= today) || (plan.mocks || [])[0];
    const sources = Array.from(new Set((plan.mocks || []).flatMap(m => [m.source, m.backup]).filter(Boolean)));
    const inCls = 'w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs';
    const partInputs = Object.keys(PART_MAX).map(k => `
      <label class="block"><span class="text-[10px] font-bold text-slate-500">P${k.slice(1)} /${PART_MAX[k]}</span>
        <input name="${k}" type="number" inputmode="numeric" min="0" max="${PART_MAX[k]}" class="${inCls} font-mono"></label>`).join('');

    const ok = (v, min) => min == null || v == null ? '' : v >= min ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
    const cpRows = cps.map(({ cp, m, target }) => {
      const p5 = m && m.parts && m.parts.p5 != null && m.parts.p5 !== '' ? Number(m.parts.p5) : null;
      const pass = m && target != null ? m.total >= target && (!cp.l_min || m.l >= cp.l_min) && (!cp.r_min || m.r >= cp.r_min) : null;
      return `<tr class="border-t border-slate-100 dark:border-slate-800">
        <td class="py-2 pr-2 font-bold">${esc(cp.id)}<div class="text-[10px] font-normal text-slate-400">${fmtDay(cp.date)}</div></td>
        <td class="py-2 pr-2 font-mono">${target != null ? '≥ ' + target : '—'}${cp.l_min ? `<div class="text-[10px] text-slate-400">L ≥ ${cp.l_min} · R ≥ ${cp.r_min}${cp.p5_min ? ' · P5 ≥ ' + cp.p5_min : ''}</div>` : ''}</td>
        <td class="py-2 pr-2 font-mono">${m ? `<b class="${ok(m.total, target)}">${m.total}</b><div class="text-[10px]"><span class="${ok(m.l, cp.l_min)}">L ${m.l}</span> · <span class="${ok(m.r, cp.r_min)}">R ${m.r}</span>${p5 != null ? ` · <span class="${ok(p5, cp.p5_min)}">P5 ${p5}</span>` : ''}</div>` : '<span class="text-slate-400">chưa có</span>'}</td>
        <td class="py-2 text-center">${pass == null ? (m ? '·' : '') : pass ? '<span class="text-emerald-600 font-bold">Đạt</span>' : '<span class="text-red-600 font-bold">Chưa</span>'}</td>
      </tr>
      <tr><td colspan="4" class="pb-2 text-[10px] text-slate-500 dark:text-slate-400">${esc(cp.rule || '')}</td></tr>`;
    }).join('');

    const logRows = mocks.slice().reverse().map(m => {
      const parts = m.parts ? Object.keys(PART_MAX).map(k => m.parts[k] != null && m.parts[k] !== '' ? m.parts[k] : '·').join(' ') : '';
      return `<tr class="border-t border-slate-100 dark:border-slate-800">
        <td class="py-2 pr-2 whitespace-nowrap">${fmtDay(m.date)}${m.n ? `<div class="text-[10px] text-slate-400">#${esc(m.n)}</div>` : ''}</td>
        <td class="py-2 pr-2 max-w-[10rem] truncate" title="${esc(m.source)}">${esc(m.source)}</td>
        <td class="py-2 pr-2 font-mono text-right">${m.l}</td>
        <td class="py-2 pr-2 font-mono text-right">${m.r}</td>
        <td class="py-2 pr-2 font-mono text-right font-bold">${m.total}</td>
        <td class="py-2 pr-2 font-mono text-[10px] whitespace-nowrap hidden sm:table-cell">${parts}</td>
        <td class="py-2 text-right"><button data-del-mock="${esc(m.id)}" class="px-1.5 py-0.5 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40" title="Xóa dòng này" aria-label="Xóa">✕</button></td>
      </tr>`;
    }).join('');

    return `
      <div id="plan-mocks" class="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div>
          <h3 class="text-sm font-black uppercase tracking-wide text-slate-800 dark:text-slate-100">Sổ điểm mock</h3>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Ghi điểm sau mỗi mock (CN chữa bài). Đề không phải ETS: điểm chỉ là ước lượng.</p>
        </div>

        <form id="plan-mock-form" class="space-y-3" autocomplete="off">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label class="block"><span class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Ngày</span>
              <input name="date" type="date" required value="${esc(defMock && defMock.date <= today ? defMock.date : today)}" class="${inCls}"></label>
            <label class="block"><span class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Mock số</span>
              <select name="n" class="${inCls}"><option value="">— ngoài lịch —</option>${(plan.mocks || []).map(m => `<option value="${m.n}" ${defMock && defMock.n === m.n ? 'selected' : ''}>#${m.n}${m.cp ? ' = ' + esc(m.cp) : ''} · ${fmtDay(m.date)}</option>`).join('')}</select></label>
            <label class="block"><span class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Listening (5–495)</span>
              <input name="l" type="number" inputmode="numeric" min="5" max="495" step="5" required class="${inCls} font-mono"></label>
            <label class="block"><span class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Reading (5–495)</span>
              <input name="r" type="number" inputmode="numeric" min="5" max="495" step="5" required class="${inCls} font-mono"></label>
          </div>
          <label class="block"><span class="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Nguồn đề</span>
            <input name="source" list="plan-sources" required maxlength="120" value="${esc(defMock ? defMock.source : '')}" class="${inCls}">
            <datalist id="plan-sources">${sources.map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>
          <details class="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
            <summary class="text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">Số câu đúng từng Part (không bắt buộc)</summary>
            <div class="grid grid-cols-4 sm:grid-cols-7 gap-2 mt-3">${partInputs}</div>
          </details>
          <div class="flex justify-end"><button type="submit" class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition">Lưu điểm</button></div>
        </form>

        ${renderGoalGap(mocks, cps)}

        <div>${renderChart(plan, mocks, cps)}</div>

        <div class="overflow-x-auto">
          <table class="w-full text-xs text-slate-700 dark:text-slate-200">
            <thead><tr class="text-left text-[10px] uppercase tracking-wider text-slate-400"><th class="pb-1 pr-2">Mốc</th><th class="pb-1 pr-2">Cần</th><th class="pb-1 pr-2">Đạt được</th><th class="pb-1 text-center">KQ</th></tr></thead>
            <tbody>${cpRows}</tbody>
          </table>
        </div>

        ${mocks.length ? `
        <div class="overflow-x-auto">
          <table class="w-full text-xs text-slate-700 dark:text-slate-200">
            <thead><tr class="text-left text-[10px] uppercase tracking-wider text-slate-400"><th class="pb-1 pr-2">Ngày</th><th class="pb-1 pr-2">Đề</th><th class="pb-1 pr-2 text-right">L</th><th class="pb-1 pr-2 text-right">R</th><th class="pb-1 pr-2 text-right">Tổng</th><th class="pb-1 pr-2 hidden sm:table-cell">P1…P7</th><th></th></tr></thead>
            <tbody>${logRows}</tbody>
          </table>
        </div>` : '<p class="text-xs text-slate-500 text-center py-2">Chưa có điểm mock nào.</p>'}

        <details class="text-[11px] text-slate-500 dark:text-slate-400">
          <summary class="cursor-pointer font-semibold">7 mock theo lịch</summary>
          <ul class="mt-2 space-y-1.5">${(plan.mocks || []).map(m => `<li><b>#${m.n}${m.cp ? ' = ' + esc(m.cp) : ''}</b> · ${fmtDay(m.date)}: ${esc(m.source)}${m.backup ? ` <span class="text-slate-400">(dự phòng: ${esc(m.backup)})</span>` : ''}${m.note ? ` · ${esc(m.note)}` : ''}</li>`).join('')}</ul>
        </details>
      </div>`;
  }

  // ---------- màn chính ----------
  function emptyState() {
    return `
      <div class="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm text-center space-y-2">
        <div class="text-3xl">🗓️</div>
        <h2 class="text-base font-bold text-slate-900 dark:text-white">Chưa có lộ trình</h2>
        <p class="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">Khóa học chưa có dữ liệu kế hoạch (course.json → "plan"). Khi có, lịch 10 tuần và sổ điểm mock sẽ hiện ở đây.</p>
      </div>`;
  }

  async function render() {
    const root = document.getElementById('plan-root');
    if (!root) return;
    const plan = await loadPlan();
    if (!plan) { root.innerHTML = emptyState(); return; }
    const today = todayStr();
    const openWeeks = Array.from(root.querySelectorAll('details.plan-week[open]')).map(d => d.dataset.week);
    const keepOpen = root.dataset.rendered === '1';
    root.innerHTML = renderTop(plan, today) + renderToday(plan, today) + renderWeeks(plan, today) + renderMocks(plan, today);
    if (keepOpen) {
      root.querySelectorAll('details.plan-week').forEach(d => { d.open = openWeeks.includes(d.dataset.week); });
    }
    root.dataset.rendered = '1';
  }

  function onChange(e) {
    const cb = e.target.closest('input[type=checkbox][data-task]');
    if (cb) {
      AppStorage.setPlanTaskDone(cb.dataset.date, cb.dataset.task, cb.checked);
      render();
      return;
    }
    const sel = e.target.closest('#plan-mock-form select[name=n]');
    if (sel && planCache) {
      const m = (planCache.mocks || []).find(x => String(x.n) === sel.value);
      const f = sel.form;
      if (m) { f.elements.source.value = m.source; f.elements.date.value = m.date; }
    }
  }

  function onClick(e) {
    const open = e.target.closest('[data-open-lesson]');
    if (open) { window.App.startLesson(open.dataset.openLesson); return; }
    const go = e.target.closest('[data-goto]');
    if (go) { window.App.showScreen(go.dataset.goto); return; }
    if (e.target.closest('[data-goto-mock]')) {
      const box = document.getElementById('plan-mocks');
      if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const del = e.target.closest('[data-del-mock]');
    if (del) {
      if (confirm('Xóa dòng điểm này?')) { AppStorage.deleteMockResult(del.dataset.delMock); render(); }
    }
  }

  function onSubmit(e) {
    const f = e.target.closest('#plan-mock-form');
    if (!f) return;
    e.preventDefault();
    const num = v => (v === '' || v == null ? null : Number(v));
    const l = num(f.elements.l.value), r = num(f.elements.r.value);
    if (!(l >= 5 && l <= 495) || !(r >= 5 && r <= 495)) { window.App.showToast('Điểm L và R phải trong khoảng 5–495.', 'error'); return; }
    const parts = {};
    for (const k of Object.keys(PART_MAX)) {
      const v = num(f.elements[k].value);
      if (v == null) continue;
      if (!(v >= 0 && v <= PART_MAX[k] && Number.isInteger(v))) { window.App.showToast(`Part ${k.slice(1)}: số câu đúng phải từ 0 đến ${PART_MAX[k]}.`, 'error'); return; }
      parts[k] = v;
    }
    const entry = { date: f.elements.date.value, source: f.elements.source.value.trim(), l, r, parts };
    if (f.elements.n.value) entry.n = Number(f.elements.n.value);
    // Cùng số mock đã có → ghi đè (sửa điểm)
    if (entry.n) {
      const old = (AppStorage.getPlanState().mocks || []).find(m => Number(m.n) === entry.n);
      if (old) entry.id = old.id;
    }
    AppStorage.addMockResult(entry);
    window.App.showToast(`Đã lưu: L ${l} + R ${r} = ${l + r}`, 'success');
    render().then(() => { const box = document.getElementById('plan-mocks'); if (box) box.scrollIntoView({ block: 'start' }); });
  }

  function init() {
    const root = document.getElementById('plan-root');
    if (!root || root.dataset.bound) return;
    root.dataset.bound = '1';
    root.addEventListener('change', onChange);
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
  }

  // Cho integrator / test: nạp lại sau khi course.json đổi
  function reset() { planCache = undefined; planSource = ''; }

  window.PlanView = { init, render, reset, loadPlan, _tasksFor: (p, d) => tasksFor(p, d) };
})();
