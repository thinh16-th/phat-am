// app/js/progress.js — Bằng chứng học thật + việc hôm nay + route (2026-12-30 [claude], hợp đồng: report/ENGAGEMENT_SPEC.md §2c)
// Flashcard GHI, app này chỉ ĐỌC : shared:plan = { v:1, exam, days:{ ngày:[{ id, app, go, vi, en, need:{unit,n,pct}, done }] } }
// App này GHI, flashcard chỉ ĐỌC : shared:done = { ngày: { "<unit>": { n, pct, at } } }
//   unit: lesson:<mã bài> | shadow | tone | confuse | mistakes | cards.  n cộng dồn trong ngày, pct giữ mức cao nhất, giữ 120 ngày.
// Phần thuần (không đụng DOM) test bằng node: test/progress.test.js
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Progress = api;
})(typeof self !== 'undefined' ? self : globalThis, function (W) {
  'use strict';

  const DONE_KEY = 'shared:done', PLAN_KEY = 'shared:plan', TODAY_KEY = 'pa:today', RUN_KEY = 'pa:run';
  const MIN_MATCH = 60; // đọc khớp dưới mức này thì chưa tính là một câu
  const KEEP = 120;
  const EXAM_DEFAULT = '2027-02-27'; // tạm lấy khi flashcard chưa ghi shared:plan.exam
  const PLAN_URL = 'https://thinh16-th.github.io/toeic-flashcard/#plan';
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const UNIT_RE = /^(lesson:U\d+(L\d+|R)|shadow|tone|confuse|mistakes|cards)$/;
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const int = (v) => (Number.isFinite(+v) && +v > 0 ? Math.floor(+v) : 0);

  // ---------- Thuần ----------
  function addDays(s, n) { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function clampPct(p) { return Math.max(0, Math.min(100, Math.round(+p || 0))); }
  /** 0.8 hay 80 đều hiểu là 80 %. */
  function needPct(p) { p = +p; return !(p > 0) ? 0 : p <= 1 ? Math.round(p * 100) : Math.min(100, Math.round(p)); }

  /** Bỏ mọi thứ sai dạng, giữ phần đọc được. */
  function normDone(raw) {
    const out = {};
    if (!isObj(raw)) return out;
    Object.keys(raw).forEach(day => {
      if (!DAY_RE.test(day) || !isObj(raw[day])) return;
      const units = {};
      Object.keys(raw[day]).forEach(u => {
        const r = raw[day][u];
        if (isObj(r)) units[u] = Object.assign({}, r, { n: int(r.n), pct: clampPct(r.pct), at: typeof r.at === 'string' ? r.at : '' });
      });
      if (Object.keys(units).length) out[day] = units;
    });
    return out;
  }
  /** Gộp 1 lần học vào bản đọc từ máy. Trả về object mới; ngày cũ quá 120 ngày thì bỏ. */
  function mergeDone(raw, day, unit, add, at) {
    const all = normDone(raw);
    const d = all[day] || (all[day] = {});
    const old = d[unit] || { n: 0, pct: 0 };
    d[unit] = Object.assign({}, old, { n: old.n + int(add.n), pct: Math.max(old.pct, clampPct(add.pct)), at });
    const from = addDays(day, -(KEEP - 1));
    Object.keys(all).forEach(k => { if (k < from) delete all[k]; });
    return all;
  }

  function normTask(t) {
    if (!isObj(t) || t.app !== 'pa' || (typeof t.vi !== 'string' && typeof t.en !== 'string')) return null;
    const nd = isObj(t.need) ? t.need : {};
    const unit = typeof nd.unit === 'string' && UNIT_RE.test(nd.unit) ? nd.unit : '';
    return { id: String(t.id == null ? '' : t.id), go: typeof t.go === 'string' ? t.go : '', vi: t.vi || t.en,
      need: { unit, n: int(nd.n), pct: needPct(nd.pct) }, done: t.done ? 1 : 0 };
  }
  /** { has, exam, tasks } của một ngày. has = false khi chưa có lộ trình dùng được. */
  function planDay(raw, day) {
    const exam = isObj(raw) && DAY_RE.test(raw.exam || '') ? raw.exam : '';
    if (!isObj(raw) || !isObj(raw.days)) return { has: false, exam, tasks: [] };
    const list = Array.isArray(raw.days[day]) ? raw.days[day] : [];
    return { has: true, exam, tasks: list.map(normTask).filter(Boolean) };
  }

  /** Trạng thái một việc theo bằng chứng trong ngày. left = còn thiếu bao nhiêu (0 = đủ số). */
  function taskState(task, dayUnits, lessonOk) {
    const need = task.need || {}, rec = (dayUnits || {})[need.unit] || { n: 0, pct: 0 };
    const n = need.n || (need.unit ? 1 : 0);
    const enough = !!need.unit && rec.n >= n && rec.pct >= (need.pct || 0);
    const done = !!task.done || enough || !!lessonOk;
    return { done, n: Math.min(rec.n, n), need: n, left: done ? 0 : Math.max(0, n - rec.n), pct: rec.pct, needPct: need.pct || 0,
      lowPct: !done && !!need.unit && rec.n >= n && rec.pct < (need.pct || 0) };
  }

  const GO = { mistakes: 'scr-mistakes', confuse: 'scr-confuse', study: 'scr-study', cards: 'scr-study', shadow: 'shadow', lessons: 'scr-lessons', practice: 'scr-practice', mocks: 'scr-plan', badges: 'scr-badges', settings: 'scr-settings' };
  /** Đọc hash (hoặc trường `go`, hoặc link đầy đủ) → { type, ... } hay null. */
  function parseRoute(s) {
    s = String(s || '').trim();
    const cut = s.indexOf('#');
    if (cut >= 0) s = s.slice(cut + 1); else if (/^https?:/i.test(s)) return null;
    let m;
    if ((m = /^lesson[=:](U\d+(?:L\d+|R))$/i.exec(s)) || (m = /^(U\d+(?:L\d+|R))$/i.exec(s))) return { type: 'lesson', id: m[1].toUpperCase() };
    if ((m = /^say\?(.*)$/.exec(s))) return { type: 'say' };
    if (s === 'tone' || s === 'go=tone') return { type: 'screen', id: 'scr-tone' };
    if (s === 'ipa' || s === 'go=ipa') return { type: 'screen', id: 'scr-ipa' };
    m = /^(?:go=)?([a-z]+)$/.exec(s);
    if (m && Object.prototype.hasOwnProperty.call(GO, m[1])) return GO[m[1]] === 'shadow' ? { type: 'shadow' } : { type: 'screen', id: GO[m[1]] };
    return null;
  }

  // ---------- Đọc / ghi máy ----------
  const ls = () => { try { return W.localStorage || null; } catch (e) { return null; } };
  function read(key) { try { const raw = ls() && ls().getItem(key); return raw == null ? null : JSON.parse(raw); } catch (e) { return null; } }
  function write(key, v) { try { ls().setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function today() {
    if (W.Shared && W.Shared.dayKey) return W.Shared.dayKey();
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  /** Ghi bằng chứng: record('confuse', { n: 1 }) mỗi câu; record('confuse', { pct: 85 }) khi hết vòng. */
  function record(unit, add) {
    if (!UNIT_RE.test(unit)) return null;
    const day = today();
    const all = mergeDone(read(DONE_KEY), day, unit, add || {}, new Date().toISOString());
    write(DONE_KEY, all);
    return all[day][unit];
  }
  // pa:run = { date, <unit>: [1,0,1…] | { c: mã câu, … } }: phần đếm trong ngày, không chứa chữ của bài
  function runOf() { const r = read(RUN_KEY), d = today(); return isObj(r) && r.date === d ? r : { date: d }; }
  /** % đúng của `win` câu gần nhất; chưa đủ câu thì null. */
  function lastPct(list, win) { return list.length < win ? null : Math.round(list.slice(-win).reduce((a, b) => a + b, 0) / win * 100); }
  /**
   * Một câu trả lời (confuse, mistakes). % tính trên đúng số câu lộ trình đòi (mặc định def), lấy các câu gần nhất trong ngày,
   * nên bấm Dừng rồi vào lại không xoá được câu sai.
   */
  function answer(unit, ok, def) {
    const r = runOf(), t = tasks().find(x => x.need.unit === unit), win = (t && t.need.n) || def;
    const list = (Array.isArray(r[unit]) ? r[unit] : []).concat(ok ? 1 : 0).slice(-Math.max(win, 100));
    r[unit] = list; write(RUN_KEY, r);
    const pct = lastPct(list, win);
    return record(unit, pct == null ? { n: 1 } : { n: 1, pct });
  }
  /** Một câu đã đọc (shadow, tone): mỗi câu tính 1 lần trong ngày và phải khớp từ 60%. Trả về true nếu vừa được tính. */
  function sentence(unit, text, pct, self) {
    let h = 0x811c9dc5; for (const c of String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
    const r = runOf(), seen = Array.isArray(r[unit]) ? r[unit] : [], fresh = pct >= MIN_MATCH && !seen.includes(h);
    if (fresh) { r[unit] = seen.concat(h); write(RUN_KEY, r); }
    if (pct >= MIN_MATCH) record(unit, { n: fresh ? 1 : 0, pct: self ? 0 : pct });
    return fresh;
  }
  const dayUnits = (day) => normDone(read(DONE_KEY))[day || today()] || {};
  const plan = (day) => planDay(read(PLAN_KEY), day || today());
  const exam = () => plan().exam || EXAM_DEFAULT;

  /** Bài đã đạt trước khi có shared:done: ghi bù đúng ngày đạt (chỉ ngày chưa có), để flashcard thấy. */
  function backfillLessons(lessons) {
    const all = normDone(read(DONE_KEY)), from = addDays(today(), -(KEEP - 1));
    let changed = false;
    Object.keys(lessons || {}).forEach(id => {
      const l = lessons[id], u = 'lesson:' + id;
      if (!l || !l.completed || !UNIT_RE.test(u) || !DAY_RE.test(l.passedAt || '') || l.passedAt < from || l.passedAt > today()) return;
      // Bản cũ ghi passedAt theo giờ UTC nên có thể lệch 1 ngày so với bằng chứng thật
      if ([-1, 0, 1].some(k => (all[addDays(l.passedAt, k)] || {})[u])) return;
      const d = all[l.passedAt] || (all[l.passedAt] = {});
      d[u] = { n: 1, pct: clampPct(l.score), at: l.passedAt + 'T00:00:00.000Z' };
      changed = true;
    });
    if (changed) write(DONE_KEY, all);
    return changed;
  }

  /** Còn thiếu mấy câu cho việc `unit` hôm nay; không có việc thì dùng def. Dùng làm độ dài một vòng luyện. */
  function roundSize(unit, def) {
    const t = tasks().find(x => x.need.unit === unit);
    if (!t) return def;
    const st = taskState(t, dayUnits());
    return st.done || !st.left ? Math.max(5, t.need.n || def) : Math.max(5, st.left);
  }

  // Gợi ý khi chưa có lộ trình: chốt một lần mỗi ngày để làm xong bài thì dòng đó vẫn còn và được tích
  let suggest = null; // () => [{...task}] do today.js đặt
  function tasks() {
    const p = plan();
    if (p.has) return p.tasks;
    const day = today(), saved = read(TODAY_KEY);
    if (isObj(saved) && saved.date === day && Array.isArray(saved.tasks) && saved.tasks.length) return saved.tasks.map(normTask).filter(Boolean);
    const list = suggest ? suggest() : [];
    if (list.length) write(TODAY_KEY, { date: day, tasks: list });
    return list.map(normTask).filter(Boolean);
  }

  return { record, answer, sentence, MIN_MATCH, dayUnits, plan, exam, tasks, roundSize, backfillLessons, today, PLAN_URL, EXAM_DEFAULT,
    setSuggest: (fn) => { suggest = fn; },
    parseRoute, taskState, _: { lastPct, normDone, mergeDone, planDay, normTask, needPct, addDays, KEEP } };
});
