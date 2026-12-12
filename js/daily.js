// app/js/daily.js — Đợt 2 "vòng lõi giữ chân" (2026-12-12 [claude] peer A, xem report/ENGAGEMENT_SPEC.md mục 2)
// window.Shared: dữ liệu ngày dùng chung 2 app (key shared:*), luật chuỗi/băng/nghỉ, rương, huy hiệu, đồ trang trí.
// window.Daily : giao diện — thẻ "Hôm nay" ở Home (C1 vòng mục tiêu, C2 chuỗi, C8 rương, C7 chào lại, C15 cấp),
//                lửa nhỏ ở header, heatmap 12 tuần + tóm tắt tuần ở tab Lộ trình (C10), mục tiêu + chế độ nghỉ ở Cài đặt.
// Đếm "đơn vị học thật" pa: tự móc AdvanceGate.wait (mỗi câu đã trả lời, bỏ câu neutral) và
// LessonPlayer.rateCurrentCard (mỗi thẻ ôn) — không sửa engage.js / lesson-player.js.
// Ngày = ngày địa phương YYYY-MM-DD. Không đổi mem-core, không đổi luật chấm. Không đếm ngược, không doạ mất chuỗi.
(function (root) {
  'use strict';

  const W = root;
  const HAS_DOM = typeof document !== 'undefined';
  const LOCAL_KEY = 'pa:daily'; // trạng thái riêng của Phát âm (ngày quay lại, số rương đã mở, cờ khởi tạo)
  const KEEP_DAYS = 400;
  const PRESETS = { nhe: { fc: 10, pa: 5 }, vua: { fc: 20, pa: 10 }, cham: { fc: 35, pa: 20 } };
  const PRESET_NAME = { nhe: 'Nhẹ', vua: 'Vừa', cham: 'Chăm' };
  const LOWER = { cham: 'vua', vua: 'nhe', nhe: 'nhe' };
  const FREEZE_MAX = 2;
  const REST_MAX = 14;
  const ASSET = './assets/daily/';

  // ---------- Thời gian (test có thể đặt đồng hồ giả qua Shared._setNow) ----------
  let fakeNow = null;
  const now = () => (fakeNow ? new Date(fakeNow) : new Date());
  const pad = (n) => String(n).padStart(2, '0');
  /** Ngày địa phương YYYY-MM-DD (giống toLocaleDateString('sv-SE')). */
  function dayKey(d) { d = d || now(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function addDays(s, n) { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function diffDays(a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000); }
  const fmtDM = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;

  // ---------- localStorage an toàn ----------
  function store() { try { return W.localStorage || null; } catch (e) { return null; } }
  function get(key, def) {
    try {
      const ls = store();
      const raw = ls && ls.getItem(key);
      return raw == null ? def : JSON.parse(raw);
    } catch (e) { return def; }
  }
  function set(key, val) {
    try { const ls = store(); if (ls) ls.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }
  const local = () => get(LOCAL_KEY, {}) || {};
  function setLocal(patch) { set(LOCAL_KEY, Object.assign(local(), patch)); }
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

  // ---------- Ngày + mục tiêu ----------
  function days() { return obj(get('shared:days', {})); }
  function baseGoal() {
    const g = obj(get('shared:goal', null));
    const preset = PRESETS[g.preset] ? g.preset : 'vua';
    return {
      preset,
      fc: g.fc > 0 ? g.fc : PRESETS[preset].fc,
      pa: g.pa > 0 ? g.pa : PRESETS[preset].pa,
    };
  }
  /** Ngày hoạt động theo mục tiêu gốc (dùng cho ngày quá khứ). */
  function activeBase(rec, g) { rec = rec || {}; return (rec.fc || 0) >= g.fc || (rec.pa || 0) >= g.pa; }

  // C7: ngày quay lại = vắng ≥ 2 ngày (ngày hoạt động gần nhất ≤ hôm nay - 3). Kết quả cố định trong ngày.
  // Chốt dùng chung 2 app (spec 2b): shared:ret = { checked: 'YYYY-MM-DD', days: [ngày quay lại] }; app nào xét trước trong ngày thì quyết cho cả hai.
  function retShared() {
    const r = obj(get('shared:ret'));
    return { checked: typeof r.checked === 'string' ? r.checked : '', days: Array.isArray(r.days) ? r.days.filter(x => typeof x === 'string') : [] };
  }
  function isReturnDay(date) {
    const L = local();
    const R = retShared();
    const list = R.days.concat((Array.isArray(L.ret) ? L.ret : []).filter(x => typeof x === 'string' && !R.days.includes(x)));
    if (R.checked !== date && (L.retChecked === date || list.includes(date)) && date === dayKey()) {
      set('shared:ret', { checked: date, days: list.slice().sort().slice(-50) }); // bản cũ chỉ chốt ở local → công bố cho app kia
    }
    if (list.includes(date)) return true;
    if (R.checked === date || L.retChecked === date) return false;
    const today = dayKey();
    if (date !== today) return false;
    const g = baseGoal();
    const D = days();
    let lastActive = null;
    Object.keys(D).forEach(k => { if (k < today && activeBase(D[k], g) && (!lastActive || k > lastActive)) lastActive = k; });
    const s = rawStreak();
    if (s.last && s.last < today && (!lastActive || s.last > lastActive)) lastActive = s.last;
    const ret = !!lastActive && diffDays(lastActive, today) >= 3;
    const keep = (ret ? list.concat(today) : list).sort().slice(-50);
    set('shared:ret', { checked: today, days: keep });
    setLocal({ retChecked: today, ret: keep });
    return ret;
  }
  /** Mục tiêu cho 1 ngày (ngày quay lại: hạ 1 nấc, lấy min với số đang đặt). */
  function goalFor(date) {
    const g = baseGoal();
    if (!isReturnDay(date)) return Object.assign({ lowered: false }, g);
    const lo = PRESETS[LOWER[g.preset]];
    return { preset: LOWER[g.preset], fc: Math.min(g.fc, lo.fc), pa: Math.min(g.pa, lo.pa), lowered: g.preset !== 'nhe' };
  }
  function goal() { return goalFor(dayKey()); }

  function rawStreak() {
    const s = obj(get('shared:streak', {}));
    return {
      days: s.days | 0, best: s.best | 0, last: s.last || null,
      freezes: Math.min(FREEZE_MAX, Math.max(0, s.freezes | 0)),
      usedFreeze: Array.isArray(s.usedFreeze) ? s.usedFreeze : [],
      rest: s.rest && s.rest.from && s.rest.to ? s.rest : null,
      // Các khoảng nghỉ cũ chưa được chuỗi "đi qua" (bật nghỉ mới khi chưa học lại) — giữ để ngày đó không thành ngày vắng
      restPast: Array.isArray(s.restPast) ? s.restPast.filter(r => r && r.from && r.to) : [],
      _raw: s,
    };
  }
  const inRest = (s, d) => !!((s.rest && d >= s.rest.from && d <= s.rest.to) ||
    (s.restPast && s.restPast.some(r => d >= r.from && d <= r.to)));

  function dayState(date) {
    date = date || dayKey();
    const rec = days()[date] || {};
    const g = goalFor(date);
    const fc = rec.fc || 0, pa = rec.pa || 0;
    const s = rawStreak();
    const paDone = pa >= g.pa, fcDone = fc >= g.fc;
    return {
      date, fc, pa, goal: g, paDone, fcDone,
      active: paDone || fcDone, closed: paDone && fcDone,
      rest: inRest(s, date), frozen: s.usedFreeze.includes(date),
    };
  }

  // ---------- Luật chuỗi (thuần, test được) ----------
  /**
   * Đi qua các ngày from..to (gồm cả 2 đầu). Ngày hoạt động → +1 (vắng ở giữa: đủ băng thì dùng băng, thiếu thì
   * về 1 và giữ nguyên băng). Ngày nghỉ không tính vắng. Cứ đủ bội số 7 ngày chuỗi → +1 băng (tối đa 2).
   * Trả về cả `pending` = các ngày vắng cuối dải chưa xử lý.
   */
  function walk(s, from, to, isActive, isRest) {
    let n = s.days, best = s.best, fr = s.freezes, last = s.last;
    const used = [];
    let pending = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      if (isActive(d)) {
        if (!last) n = 0;
        else if (pending.length <= fr) { fr -= pending.length; used.push(...pending); }
        else n = 0;
        pending = [];
        n++; last = d;
        if (n % 7 === 0) fr = Math.min(FREEZE_MAX, fr + 1);
        if (n > best) best = n;
      } else if (!isRest(d)) pending.push(d);
    }
    return { days: n, best, freezes: fr, last, used, pending };
  }
  function activeFnFor(today) {
    const D = days(), g = baseGoal();
    const L = local();
    const ret = Array.isArray(L.ret) ? L.ret : [];
    return (d) => {
      const rec = D[d];
      if (!rec) return false;
      if (d === today) return dayState(d).active;
      if (ret.includes(d)) { const lo = PRESETS[LOWER[g.preset]]; return (rec.fc || 0) >= Math.min(g.fc, lo.fc) || (rec.pa || 0) >= Math.min(g.pa, lo.pa); }
      return activeBase(rec, g);
    };
  }
  /** Ghi chuỗi khi hôm nay đã hoạt động (giống streakUpdate() của flashcard). Trả về {changed, before, after}. */
  function streakUpdate() {
    const today = dayKey();
    const s = rawStreak();
    if (s.last === today || !dayState(today).active) return { changed: false, after: s };
    let from = s.last ? addDays(s.last, 1) : today;
    if (!s.last) { // chưa có chuỗi: bù những ngày hoạt động app kia đã ghi (tối đa 400 ngày)
      const keys = Object.keys(days()).filter(k => k < today).sort();
      if (keys.length) from = keys[0];
    }
    if (diffDays(from, today) > KEEP_DAYS) from = addDays(today, -KEEP_DAYS);
    const r = walk(s, from, today, activeFnFor(today), (d) => inRest(s, d));
    const keepFrom = addDays(today, -KEEP_DAYS);
    const next = Object.assign({}, s._raw, {
      days: r.days, best: r.best, last: r.last, freezes: r.freezes,
      usedFreeze: s.usedFreeze.concat(r.used).filter(d => d >= keepFrom),
      rest: s.rest,
      restPast: s.restPast.filter(x => x.to >= keepFrom),
    });
    if (!next.restPast.length) delete next.restPast;
    set('shared:streak', next);
    return { changed: true, before: s, after: rawStreak() };
  }
  /** Chuỗi để hiển thị (không ghi): hôm nay chưa hoạt động thì xem trước còn giữ được không. */
  function streak() {
    const today = dayKey();
    const s = rawStreak();
    const st = dayState(today);
    let shown = s.days, fr = s.freezes, alive = true;
    if (s.last !== today) {
      if (!s.last) { shown = 0; alive = false; }
      else {
        const r = walk(s, addDays(s.last, 1), addDays(today, -1), activeFnFor(today), (d) => inRest(s, d));
        alive = r.pending.length <= r.freezes;
        shown = alive ? r.days : 0;
        fr = alive ? r.freezes - r.pending.length : r.freezes;
      }
    }
    const n = shown;
    const tier = n >= 100 ? 't100' : n >= 30 ? 't30' : n >= 7 ? 't7' : n >= 3 ? 't3' : 't1';
    return { days: n, best: Math.max(s.best, n), freezes: fr, alive, todayActive: st.active, todayClosed: st.closed, tier, last: s.last, rest: s.rest, usedFreeze: s.usedFreeze };
  }

  function setRest(nDays) {
    const s = rawStreak();
    const today = dayKey();
    const y = addDays(today, -1);
    if (nDays > 0) {
      const n = Math.min(REST_MAX, Math.max(1, nDays | 0));
      // Khoảng nghỉ cũ đã bắt đầu mà chuỗi chưa đi qua (chưa học lại từ đó) → cất vào restPast, không mất bảo vệ
      if (s.rest && s.rest.from <= y && (!s.last || s.last < s.rest.to)) {
        const old = { from: s.rest.from, to: y < s.rest.to ? y : s.rest.to };
        const keepFrom = addDays(today, -KEEP_DAYS);
        s._raw.restPast = s.restPast.concat(old).filter(x => x.to >= keepFrom);
      }
      s._raw.rest = { from: today, to: addDays(today, n - 1) };
    } else if (s.rest) {
      // Tắt nghỉ: giữ lại phần đã nghỉ (tới hôm qua) để những ngày đó không làm gãy chuỗi
      s._raw.rest = s.rest.from <= y ? { from: s.rest.from, to: y < s.rest.to ? y : s.rest.to } : null;
    } else return;
    s._raw.restSet = now().toISOString(); // §2b: bản có restSet mới hơn thắng phần `rest` khi gộp
    set('shared:streak', s._raw);
  }
  function setGoal(preset) {
    if (!PRESETS[preset]) return;
    const g = obj(get('shared:goal', {}));
    set('shared:goal', Object.assign(g, { preset }, PRESETS[preset]));
  }

  // ---------- Rương (C8) ----------
  /** FNV-1a 32 bit của chuỗi ngày "YYYY-MM-DD" — giống hệt flashcard (ENGAGEMENT_SPEC 2b) để 2 app ra cùng phần thưởng. */
  function hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  const ODDS_TEXT = '10–30 xu: 70% · 50 xu: 20% · Băng giữ chuỗi: 8% · Đồ trang trí: 2%';
  function catalogIds() {
    try {
      const S = W.Shop;
      const list = S && (Array.isArray(S.catalog) ? S.catalog : Array.isArray(S.ITEMS) ? S.ITEMS : typeof S.list === 'function' ? S.list() : null);
      return Array.isArray(list) ? list.map(x => (typeof x === 'string' ? x : x && x.id)).filter(Boolean) : [];
    } catch (e) { return []; }
  }
  /** Kết quả rương của 1 ngày: thuần theo (ngày, số băng hiện có, đồ đã có). */
  function chestRoll(date, freezes, ownedIds, catalog) {
    const roll = hash(date);
    const r = roll % 100, k = Math.floor(roll / 100);
    const small = 10 + (k % 21);
    let items;
    if (r < 70) items = [{ type: 'coins', n: small }];
    else if (r < 90) items = [{ type: 'coins', n: 50 }];
    else if (r < 98) items = freezes < FREEZE_MAX ? [{ type: 'freeze', n: 1 }] : [{ type: 'coins', n: small }];
    else {
      const free = (catalog || []).filter(id => !(ownedIds || []).includes(id)); // giữ thứ tự danh mục chung, không sort
      items = free.length ? [{ type: 'cosmetic', id: free[k % free.length] }] : [{ type: 'coins', n: 50 }];
    }
    return { date, roll, items };
  }
  function chestState() {
    const today = dayKey();
    const c = obj(get('shared:chest', null));
    return { opened: c.date === today, chest: c.date === today ? c : null, available: dayState(today).active && c.date !== today };
  }
  /** Mở rương hôm nay (1 lần/ngày, khi ngày đã hoạt động). Trả về object rương hoặc null. */
  function openChestData() {
    const today = dayKey();
    const cs = chestState();
    if (!cs.available) return null;
    const s = rawStreak();
    const own = owned();
    const res = chestRoll(today, s.freezes, own.owned, catalogIds());
    set('shared:chest', res);
    res.items.forEach(it => {
      if (it.type === 'coins' && W.AppStorage) W.AppStorage.addCoins(it.n);
      if (it.type === 'freeze') { const raw = rawStreak()._raw; raw.freezes = Math.min(FREEZE_MAX, (raw.freezes | 0) + 1); set('shared:streak', raw); }
      if (it.type === 'cosmetic') { const o = owned(); if (!o.owned.includes(it.id)) o.owned.push(it.id); set('shared:owned', o); }
    });
    const L = local();
    setLocal({ chests: (L.chests | 0) + 1 });
    noteChest(today);
    return res;
  }
  /** Sổ rương chung 2 app: shared:chestLog = { dates: [...] } (KHÔNG ghi vào shared:badges — §2 chỉ chứa id → ngày). */
  function noteChest(date) {
    if (date) {
      const lg = obj(get('shared:chestLog', {}));
      const ds = Array.isArray(lg.dates) ? lg.dates.filter(x => typeof x === 'string') : [];
      if (!ds.includes(date)) set('shared:chestLog', Object.assign({}, lg, { dates: ds.concat(date).sort().slice(-KEEP_DAYS) }));
    }
    return chestCount();
  }
  /** Số rương đã mở (nơi DUY NHẤT xét chest_7). Lấy max với bộ đếm cũ để không lùi số của người dùng cũ. */
  function chestCount() {
    const lg = obj(get('shared:chestLog', {}));
    const L = local();
    return Math.max(Array.isArray(lg.dates) ? lg.dates.length : 0, L.chests | 0, L.chestsLegacy | 0);
  }
  /** Dọn khoá cũ `_chests` mà bản trước của shop.js ghi lẫn vào shared:badges. */
  function migrateChestCounter() {
    const b = obj(get('shared:badges', {}));
    if (!Object.prototype.hasOwnProperty.call(b, '_chests')) return;
    const c = b._chests;
    const n = c && typeof c === 'object' ? (c.n | 0) : 0;
    if (n > (local().chestsLegacy | 0)) setLocal({ chestsLegacy: n });
    if (c && c.last) noteChest(c.last);
    delete b._chests;
    set('shared:badges', b);
  }

  // ---------- Đồ trang trí + huy hiệu ----------
  function owned() {
    const o = obj(get('shared:owned', {}));
    return { owned: Array.isArray(o.owned) ? o.owned : [], equipped: obj(o.equipped) };
  }
  function equip(slot, id) {
    const o = owned();
    if (id != null && !o.owned.includes(id)) return false;
    o.equipped[slot] = id || null;
    set('shared:owned', o);
    return true;
  }
  const BADGE_NAME = {
    first_day: 'Ngày đầu tiên', streak_7: 'Chuỗi 7 ngày', streak_30: 'Chuỗi 30 ngày', streak_100: 'Chuỗi 100 ngày',
    gold_10: '10 thẻ Vàng', gold_50: '50 thẻ Vàng', gold_100: '100 thẻ Vàng', sprint_pb: 'Kỷ lục Sprint',
    ipa_10: '10 âm thành thạo', ipa_all: 'Thuộc hết bảng âm', album_theme: 'Đủ một chủ đề', album_100: '100 sticker',
    mock_pr: 'Kỷ lục thi thử', chest_7: '7 rương', return: 'Quay lại học',
  };
  const badgeLabel = (id) => (/^lvl_\d+$/.test(id) ? `Cấp ${id.slice(4)}` : BADGE_NAME[id] || id);
  /**
   * Trao huy hiệu; true nếu mới đạt (toast + dấu đóng + tiếng gold).
   * opts.quiet: chỉ ghi, không báo. opts.defer: ghi ngay, phần báo xếp hàng chờ flushCelebrations()
   * (dùng khi đang ở màn câu hỏi — §1 không hiệu ứng trước khi trả lời).
   */
  function award(id, opts) {
    const b = obj(get('shared:badges', {}));
    if (b[id]) return false;
    b[id] = dayKey();
    set('shared:badges', b);
    if (opts && opts.quiet) return true;
    if (opts && opts.defer) { pendingFx.push({ kind: 'badge', id }); return true; }
    celebrateBadge(id, true);
    return true;
  }
  function celebrateBadge(id, withSound) {
    try { if (W.App) W.App.showToast(`Huy hiệu mới: ${badgeLabel(id)}`, 'success'); } catch (e) { /* phụ */ }
    if (withSound) { try { if (W.Engage) W.Engage.play('gold'); } catch (e) { /* phụ */ } }
    stampBadge(id);
  }

  // ---------- Hàng chờ ăn mừng (đạt mục tiêu / huy hiệu) ----------
  // tick() chạy NGAY trong lúc trả lời; màn kế tiếp có thể đã là câu hỏi mới → không báo tại chỗ,
  // chỉ xếp hàng. Xả ở Home (render), màn kết quả bài/ôn thẻ, Sprint.finish.
  const pendingFx = [];
  let flushTimer = null;
  /** Phát lần lượt các ăn mừng đang chờ. delay: ms trước khi bắt đầu (để màn kết quả hiện xong). */
  function flushCelebrations(delay) {
    if (!HAS_DOM || !pendingFx.length || flushTimer) return;
    const run = () => {
      flushTimer = null;
      const q = pendingFx.splice(0);
      const done = q.some(x => x.kind === 'done');
      const badges = q.filter(x => x.kind === 'badge').map(x => x.id);
      let t = 0;
      if (done) {
        try { if (W.Engage) W.Engage.play('done'); } catch (e) { /* phụ */ }
        try { if (W.App) W.App.showToast(chestState().available ? 'Hôm nay xong. Có rương ở trang chủ.' : 'Hôm nay xong mục tiêu.', 'success'); } catch (e) { /* phụ */ }
        t = badges.length ? 700 : 0;
      }
      // Mỗi dấu cách nhau 2,1 s (dấu sống 2 s) → không chồng lên nhau; tiếng gold chỉ 1 lần mỗi đợt
      badges.forEach((id, i) => setTimeout(() => celebrateBadge(id, i === 0), t + i * 2100));
    };
    if (delay > 0) flushTimer = setTimeout(run, delay); else run();
  }

  // ---------- Cấp người học (C15) ----------
  const levelOf = (total) => Math.floor(Math.sqrt(Math.max(0, total) / 50)) + 1;
  const levelFloor = (n) => 50 * (n - 1) * (n - 1);
  function scoreTotal() {
    try {
      const cards = (W.AppStorage && W.AppStorage.getState().cards) || {};
      return Object.values(cards).reduce((a, c) => a + ((c && c.score) || 0), 0);
    } catch (e) { return 0; }
  }
  function goldCount() {
    try { return Object.values((W.AppStorage && W.AppStorage.getState().cards) || {}).filter(c => c && c.box === 6).length; } catch (e) { return 0; }
  }
  function maxLevelBadge() {
    let m = 0;
    Object.keys(obj(get('shared:badges', {}))).forEach(k => { const x = /^lvl_(\d+)$/.exec(k); if (x) m = Math.max(m, +x[1]); });
    return m;
  }
  function level() {
    const total = scoreTotal();
    const cur = levelOf(total);
    const shown = Math.max(cur, maxLevelBadge());
    return { level: shown, current: cur, total, next: levelFloor(cur + 1) };
  }

  /** Ghi cấp cao nhất từng đạt (C15) — gọi mỗi lần tính lại điểm, không chỉ lúc mở trang. */
  function recordLevel(q) {
    const cur = levelOf(scoreTotal());
    if (cur > maxLevelBadge()) award('lvl_' + cur, q);
  }
  /**
   * Kiểm các huy hiệu dùng chung (daily.js là chủ DUY NHẤT của first_day, streak_*, gold_*, chest_7, return, lvl_*;
   * shop.js chỉ hiển thị + mock_pr). q = { quiet } (lần đầu chạy: dữ liệu cũ → ghi im lặng) hoặc { defer } (đang trả lời).
   */
  function checkBadges(q) {
    q = q || {};
    const s = streak();
    if (s.todayActive) award('first_day', q);
    const top = Math.max(s.days, s.best); // kỷ lục chuỗi cũng tính (người dùng cũ đã từng giữ 30 ngày)
    [[7, 'streak_7'], [30, 'streak_30'], [100, 'streak_100']].forEach(([n, id]) => { if (top >= n) award(id, q); });
    const g = goldCount();
    [[10, 'gold_10'], [50, 'gold_50'], [100, 'gold_100']].forEach(([n, id]) => { if (g >= n) award(id, q); });
    if (chestCount() >= 7) award('chest_7', q);
    if (s.todayActive && isReturnDay(dayKey())) award('return', q);
    recordLevel(q);
  }

  // ---------- Đếm đơn vị học ----------
  /** Cộng n đơn vị cho app ('pa' | 'fc') vào ngày hôm nay (đọc → gộp → ghi). */
  function tick(app, n) {
    if (app !== 'pa' && app !== 'fc') return null;
    n = n == null ? 1 : n | 0;
    if (n <= 0) return null;
    const today = dayKey();
    const before = dayState(today);
    const D = days();
    const rec = Object.assign({ fc: 0, pa: 0 }, obj(D[today]));
    rec[app] = (rec[app] || 0) + n;
    D[today] = rec;
    const keepFrom = addDays(today, -KEEP_DAYS);
    Object.keys(D).forEach(k => { if (k < keepFrom) delete D[k]; });
    set('shared:days', D);
    const after = dayState(today);
    // Không ăn mừng tại chỗ: màn kế có thể là câu hỏi chưa trả lời (§1) → xếp hàng, xả ở Home/màn kết quả
    const q = local().init ? { defer: true } : { quiet: true };
    if (after.active && !before.active) {
      streakUpdate();
      if (HAS_DOM) checkBadges(q);
    } else if (HAS_DOM) recordLevel(q); // điểm có thể vừa vượt mốc cấp giữa phiên → ghi ngay, kẻo lùi cấp
    if (HAS_DOM && app === 'pa' && after.paDone && !before.paDone && !pendingFx.some(x => x.kind === 'done')) pendingFx.push({ kind: 'done' });
    if (HAS_DOM) renderHeader();
    return after;
  }

  // ---------- Móc vào luồng có sẵn (không sửa file khác) ----------
  function hookSources() {
    const AG = W.AdvanceGate;
    if (AG && !AG._daily) {
      const orig = AG.wait;
      AG.wait = function (o) {
        try { if (o && !o.neutral) tick('pa', 1); } catch (e) { /* không chặn luồng game */ }
        return orig.apply(this, arguments);
      };
      AG._daily = true;
    }
    const LP = W.LessonPlayer;
    if (LP && typeof LP.rateCurrentCard === 'function' && !LP._daily) {
      const origRate = LP.rateCurrentCard;
      LP.rateCurrentCard = function () {
        const cards = (this.lessonData && this.lessonData.cards) || [];
        const had = !!cards[this.currentCardIndex];
        const r = origRate.apply(this, arguments);
        if (had) { try { tick('pa', 1); } catch (e) { /* phụ */ } }
        // Hết bộ thẻ → màn "Đã học xong" (không phải câu hỏi) → được ăn mừng
        if (this.currentCardIndex >= cards.length) flushCelebrations(500);
        return r;
      };
      if (typeof LP.renderResultScreen === 'function') {
        const origRes = LP.renderResultScreen;
        LP.renderResultScreen = function () {
          const r = origRes.apply(this, arguments);
          flushCelebrations(900); // sau hiệu ứng của màn kết quả
          return r;
        };
      }
      LP._daily = true;
    }
  }

  // ================= Giao diện =================
  const reduce = () => !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Hình dự phòng khi asset G04/G07 chưa có (peer khác tạo song song)
  const FLAME_COLOR = { flame_rest: '#94A3B8', flame_half: '#FDBA74', flame_t1: '#FB923C', flame_t3: '#F97316', flame_t7: '#EA580C', flame_t30: '#DC2626', flame_t100: '#A855F7' };
  function fallbackSvg(name) {
    const st = 'stroke="#2F3E66" stroke-width="1.2" stroke-linejoin="round"';
    if (name.startsWith('flame')) return `<svg viewBox="0 0 24 24" class="dl-fb" aria-hidden="true"><path d="M12 2.5c.8 3.6 5.5 5.6 5.5 11a5.5 5.5 0 0 1-11 0c0-2.9 1.6-4.3 2.4-6.6.9 1 1.5 2.1 1.6 3.6 1.3-2.1 1.8-4.8 1.5-8z" fill="${FLAME_COLOR[name] || '#F97316'}" ${st}/></svg>`;
    if (name === 'ice_cube' || name === 'cal_stamp_ice') return `<svg viewBox="0 0 24 24" class="dl-fb" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="#BAE6FD" ${st}/><path d="M8 9l3-2" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    if (name === 'cal_stamp_flame') return fallbackSvg('flame_t3');
    if (name.startsWith('chest')) return `<svg viewBox="0 0 32 28" class="dl-fb" aria-hidden="true"><rect x="3" y="11" width="26" height="14" rx="2" fill="#B45309" ${st}/><path d="M3 11c0-5 4-8 13-8s13 3 13 8z" fill="${name === 'chest_open' ? '#FCD34D' : '#D97706'}" ${st}/><rect x="13.5" y="13" width="5" height="6" rx="1" fill="#FDE68A" ${st}/></svg>`;
    if (name === 'coin') return `<svg viewBox="0 0 16 16" class="dl-fb" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="#F5B82E" stroke="#B7791F" stroke-width="1.2"/><circle cx="8" cy="8" r="4.2" fill="none" stroke="#B7791F"/></svg>`;
    if (name === 'trophy_best') return `<svg viewBox="0 0 24 24" class="dl-fb" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0zM10 15h4v3h3v2H7v-2h3z" fill="#FBBF24" ${st}/></svg>`;
    if (name === 'rest_moon') return `<svg viewBox="0 0 24 24" class="dl-fb" aria-hidden="true"><path d="M15 3a8 8 0 1 0 6 13A7 7 0 0 1 15 3z" fill="#C7D2FE" ${st}/></svg>`;
    if (name === 'level_ring' || name.startsWith('badge_')) return `<svg viewBox="0 0 24 24" class="dl-fb" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="#FEF3C7" stroke="#D97706" stroke-width="2.4"/></svg>`;
    return '';
  }
  /** <img> asset kèm dự phòng: lỗi tải → thay bằng SVG nội tuyến. */
  function art(name, cls, alt) {
    return `<span class="dl-art inline-flex items-center justify-center ${cls || ''}"${name.startsWith('flame_') ? ' data-flame' : ''}><img src="${ASSET}${name}.svg" alt="${esc(alt || '')}" class="w-full h-full object-contain" onerror="Daily._fb(this,'${name}')"></span>`;
  }
  function _fb(img, name) {
    try { const sp = img.parentNode; if (!sp) return; sp.innerHTML = fallbackSvg(name); } catch (e) { /* phụ */ }
  }

  function injectStyle() {
    if (!HAS_DOM || document.getElementById('daily-style')) return;
    const css = `
      .dl-art svg.dl-fb{width:100%;height:100%}
      @keyframes dl-flicker{0%,100%{transform:scale(1) rotate(0)}50%{transform:scale(1.05,0.97) rotate(-2deg)}}
      .dl-flicker{animation:dl-flicker 2.4s ease-in-out infinite;transform-origin:50% 90%}
      html.dl-hidden .dl-flicker{animation-play-state:paused}
      @keyframes dl-wobble{0%,100%{transform:rotate(0)}25%{transform:rotate(-8deg)}75%{transform:rotate(8deg)}}
      @keyframes dl-lid{0%{transform:scale(.8) translateY(6px);opacity:.4}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
      @keyframes dl-stamp{0%{transform:scale(1.6);opacity:0}70%{transform:scale(.94);opacity:1}100%{transform:scale(1)}}
      @keyframes dl-rise{0%{transform:translateY(6px);opacity:0}100%{transform:none;opacity:1}}
      .dl-wobble{animation:dl-wobble 300ms ease-in-out}
      .dl-lid{animation:dl-lid 300ms ease-out}
      .dl-stamp{animation:dl-stamp 350ms ease-out}
      .dl-rise{animation:dl-rise 300ms ease-out both}
      .dl-ring-fill{transition:stroke-dashoffset 400ms ease-out}
      @media (prefers-reduced-motion: reduce){.dl-flicker,.dl-wobble,.dl-lid,.dl-stamp,.dl-rise{animation:none!important}.dl-ring-fill{transition:none}}
    `;
    const el = document.createElement('style');
    el.id = 'daily-style';
    el.textContent = css;
    document.head.appendChild(el);
    const vis = () => document.documentElement.classList.toggle('dl-hidden', document.hidden);
    document.addEventListener('visibilitychange', vis);
    vis();
  }

  // Lửa nửa: chỉ có ý nghĩa khi người học có dùng flashcard (có fc trong 30 ngày gần đây)
  function usesFlashcard() {
    const D = days(), from = addDays(dayKey(), -30);
    return Object.keys(D).some(k => k >= from && (D[k].fc || 0) > 0);
  }
  function flameName(s) {
    if (!s.todayActive) return 'flame_rest';
    if (!s.todayClosed && usesFlashcard()) return 'flame_half';
    return 'flame_' + s.tier;
  }
  function streakTitle(s) {
    const parts = [`Chuỗi ${s.days} ngày`, `Kỷ lục ${s.best}`];
    if (s.freezes) parts.push(`${s.freezes} băng giữ chuỗi`);
    if (!s.todayActive) parts.push('Lửa đang nghỉ, học hôm nay để nhóm lại');
    return parts.join(' · ');
  }

  // --- Vòng mục tiêu (C1) ---
  let prevPaPct = null;
  const C_IN = 2 * Math.PI * 30, C_OUT = 2 * Math.PI * 38;
  function ringHtml(st, showFc) {
    const pPct = Math.min(1, st.pa / Math.max(1, st.goal.pa));
    const fPct = Math.min(1, st.fc / Math.max(1, st.goal.fc));
    const start = prevPaPct == null || reduce() ? pPct : prevPaPct;
    const done = st.paDone;
    return `
      <div class="relative w-[84px] h-[84px] shrink-0" title="Phát âm: ${st.pa}/${st.goal.pa} lượt${showFc ? ` · Từ vựng: ${st.fc}/${st.goal.fc}` : ''}">
        <svg viewBox="0 0 84 84" class="w-full h-full -rotate-90" aria-hidden="true">
          ${showFc ? `<circle cx="42" cy="42" r="38" fill="none" stroke-width="2.5" class="stroke-slate-100 dark:stroke-slate-800"/>
          <circle cx="42" cy="42" r="38" fill="none" stroke-width="2.5" stroke-linecap="round" class="stroke-sky-400 dark:stroke-sky-500" stroke-dasharray="${C_OUT.toFixed(1)}" stroke-dashoffset="${(C_OUT * (1 - fPct)).toFixed(1)}"/>` : ''}
          <circle cx="42" cy="42" r="30" fill="none" stroke-width="7" class="stroke-slate-100 dark:stroke-slate-800"/>
          <circle data-dl-ring cx="42" cy="42" r="30" fill="none" stroke-width="7" stroke-linecap="round"
            class="dl-ring-fill ${done ? 'stroke-emerald-500' : 'stroke-emerald-400 dark:stroke-emerald-500'}"
            stroke-dasharray="${C_IN.toFixed(1)}" stroke-dashoffset="${(C_IN * (1 - start)).toFixed(1)}" data-to="${(C_IN * (1 - pPct)).toFixed(1)}"/>
        </svg>
        <div class="absolute inset-0 flex flex-col items-center justify-center leading-none">
          ${done
            ? `<svg class="w-6 h-6 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`
            : `<span class="text-base font-black font-mono text-slate-800 dark:text-slate-100">${st.pa}</span><span class="text-[10px] text-slate-400 font-mono">/${st.goal.pa}</span>`}
        </div>
      </div>`;
  }
  function animateRing(rootEl, st) {
    const pct = Math.min(1, st.pa / Math.max(1, st.goal.pa));
    const c = rootEl.querySelector('[data-dl-ring]');
    const was = prevPaPct;
    prevPaPct = pct;
    if (!c || was == null || reduce() || was === pct) return;
    const to = c.getAttribute('data-to');
    requestAnimationFrame(() => requestAnimationFrame(() => c.setAttribute('stroke-dashoffset', to)));
    if (pct >= 1 && was < 1) {
      const box = c.closest('.relative');
      setTimeout(() => {
        if (box && box.animate) box.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 250, easing: 'ease-out' });
        if (W.MotionFx && box) try { W.MotionFx.burst(box, 10, { base: 480 }); } catch (e) { /* phụ */ }
      }, 40); // chạy cùng lúc vòng tô → cả chuỗi ≤ 600 ms (§1)
    }
  }

  // --- Rương ---
  function itemHtml(it) {
    if (it.type === 'coins') return `<span class="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300">${art('coin', 'w-4 h-4')}+${it.n} xu</span>`;
    if (it.type === 'freeze') return `<span class="inline-flex items-center gap-1 font-bold text-sky-700 dark:text-sky-300">${art('ice_cube', 'w-4 h-4')}+1 băng giữ chuỗi</span>`;
    if (it.type === 'cosmetic') return `<span class="inline-flex items-center gap-1 font-bold text-violet-700 dark:text-violet-300">Đồ trang trí mới</span>`;
    return '';
  }
  const oddsHtml = () => `<details class="text-[10px] text-slate-400"><summary class="cursor-pointer select-none list-none" title="Tỉ lệ rương">Tỉ lệ</summary><p class="mt-1 max-w-full sm:max-w-[12rem] leading-snug">${ODDS_TEXT}. Mỗi ngày 1 rương khi đạt mục tiêu.</p></details>`;
  function chestHtml(st) {
    const cs = chestState();
    if (cs.opened) {
      return `<div class="flex flex-col items-center gap-1 text-[11px] basis-full sm:basis-auto outline-none" data-dl-chest tabindex="-1">
        ${art('chest_open', 'w-10 h-9', 'Rương đã mở')}
        <div class="text-center" role="status" aria-live="polite"><span class="sr-only">Rương hôm nay: </span>${cs.chest.items.map(itemHtml).join('<br>')}</div>${oddsHtml()}</div>`;
    }
    if (cs.available) {
      return `<div class="flex flex-col items-center gap-1 basis-full sm:basis-auto" data-dl-chest>
        <button type="button" onclick="Daily.openChest(this)" class="flex flex-col items-center gap-0.5 px-2 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition" title="Mở rương hôm nay">
          ${art('chest_closed', 'w-10 h-9 dl-chest-img', 'Rương')}<span class="text-[11px] font-bold text-amber-800 dark:text-amber-300">Mở rương</span>
        </button>${oddsHtml()}</div>`;
    }
    return `<div class="flex flex-col items-center gap-1 opacity-60 basis-full sm:basis-auto" data-dl-chest title="Đạt mục tiêu hôm nay để mở rương">
      ${art('chest_closed', 'w-10 h-9 grayscale', 'Rương')}<span class="sr-only">Đạt mục tiêu hôm nay để mở rương</span>${oddsHtml()}</div>`;
  }
  function openChest(btn) {
    const res = openChestData();
    if (!res) { render(); return; }
    const box = btn && btn.closest('[data-dl-chest]');
    const finish = () => {
      if (W.Engage) {
        const hasCoin = res.items.some(i => i.type === 'coins');
        if (hasCoin && document.getElementById('header-coins')) W.Engage.refresh(); else if (hasCoin) W.Engage.play('coin');
      }
      render();
      const nb = document.querySelector('#daily-home [data-dl-chest]');
      if (nb && nb.focus) { try { nb.focus({ preventScroll: true }); } catch (e) { /* phụ */ } } // nút cũ đã bị thay → giữ tiêu điểm ở rương
      if (nb && !reduce()) {
        const img = nb.querySelector('.dl-art'); if (img) img.classList.add('dl-lid');
        nb.querySelectorAll('span.inline-flex').forEach(el => el.classList.add('dl-rise'));
      }
    };
    const img = box && box.querySelector('.dl-chest-img');
    if (img && !reduce()) { img.classList.add('dl-wobble'); setTimeout(finish, 300); } else finish();
  }

  // --- Dấu huy hiệu nổi ---
  function stampBadge(id) {
    if (!HAS_DOM || !document.body) return;
    const el = document.createElement('div');
    el.className = 'fixed left-1/2 top-20 -translate-x-1/2 z-50 pointer-events-none flex flex-col items-center gap-1';
    const name = /^lvl_/.test(id) ? 'level_ring' : 'badge_' + id;
    el.innerHTML = `<div class="${reduce() ? '' : 'dl-stamp'} w-16 h-16 relative">${art(name, 'w-16 h-16')}${/^lvl_/.test(id) ? `<span class="absolute inset-0 flex items-center justify-center font-black text-amber-800 text-lg">${id.slice(4)}</span>` : ''}</div>
      <span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/90 dark:bg-slate-900/90 text-slate-800 dark:text-slate-100 shadow">${esc(badgeLabel(id))}</span>`;
    document.body.appendChild(el);
    setTimeout(() => {
      if (el.animate && !reduce()) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).onfinish = () => el.remove();
      else el.remove();
    }, 1700);
  }

  // --- Thẻ "Hôm nay" (Home) ---
  function greetingHtml(st) {
    const today = dayKey();
    if (!isReturnDay(today) || local().greetHidden === today) return '';
    return `<div class="flex items-center gap-3 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 dl-rise">
      <img src="./vendor/flashcard/assets/choco_happy.svg" alt="" class="w-9 h-9 object-contain shrink-0" onerror="this.remove()">
      <span class="flex-1">Chào mừng quay lại!${st.goal.lowered ? ` Hôm nay mục tiêu nhẹ hơn: <b>${st.goal.pa}</b> lượt.` : ''}</span>
      <button type="button" onclick="Daily.hideGreeting()" class="px-1.5 text-emerald-700/70 dark:text-emerald-300/70 hover:text-emerald-900" title="Ẩn" aria-label="Ẩn">×</button>
    </div>`;
  }
  function levelChip(lv) {
    return `<span class="relative inline-flex items-center justify-center w-7 h-7" title="Cấp ${lv.level} · tổng điểm nhớ ${lv.total}${lv.current === lv.level ? ` · cấp sau ở ${lv.next}` : ''}">
      ${art('level_ring', 'absolute inset-0 w-7 h-7', '')}<span class="relative text-[11px] font-black font-mono text-amber-800 dark:text-amber-200">${lv.level}</span></span>`;
  }
  function homeHtml() {
    const today = dayKey();
    const st = dayState(today);
    const s = streak();
    const lv = level();
    const fl = flameName(s);
    const showFc = usesFlashcard();
    const rest = s.rest && today >= s.rest.from && today <= s.rest.to;
    return `${greetingHtml(st)}
      <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap sm:flex-nowrap items-center gap-4">
        ${ringHtml(st, showFc)}
        <div class="flex-1 min-w-0 space-y-1.5">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold uppercase tracking-wider text-slate-400">${st.paDone ? 'Hôm nay xong' : 'Hôm nay'}</span>
            ${rest ? `<span class="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300" title="Chế độ nghỉ đến ${fmtDM(s.rest.to)}">${art('rest_moon', 'w-3 h-3')}Nghỉ</span>` : ''}
          </div>
          <div class="flex flex-wrap items-center gap-2" title="${esc(streakTitle(s))}">
            ${art(fl, 'w-8 h-8 ' + (s.todayActive ? 'dl-flicker' : ''), 'Lửa chuỗi')}
            <span class="text-2xl font-black font-mono text-slate-900 dark:text-white">${s.days}</span>
            <span class="text-xs text-slate-500 dark:text-slate-400">ngày</span>
            ${levelChip(lv)}
          </div>
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span class="inline-flex items-center gap-1" title="Kỷ lục chuỗi">${art('trophy_best', 'w-3.5 h-3.5')}${s.best}</span>
            <span class="inline-flex items-center gap-1" title="Băng giữ chuỗi: tự dùng khi vắng 1 ngày; +1 mỗi 7 ngày chuỗi, tối đa 2">${art('ice_cube', 'w-3.5 h-3.5')}${s.freezes}/${FREEZE_MAX}</span>
            ${showFc ? `<span class="inline-flex items-center gap-1" title="Từ vựng (vòng ngoài)"><span class="w-2 h-2 rounded-full bg-sky-400"></span>${st.fc}/${st.goal.fc}</span>` : ''}
          </div>
        </div>
        ${chestHtml(st)}
      </div>`;
  }

  // --- Header ---
  function renderHeader() {
    if (!HAS_DOM) return;
    const el = document.getElementById('header-daily');
    if (!el) return;
    const s = streak();
    el.title = streakTitle(s);
    el.innerHTML = `${art(flameName(s), 'w-4 h-4')}<span class="font-bold font-mono">${s.days}</span><span class="sr-only"> ngày chuỗi</span>`;
  }

  // --- Heatmap 12 tuần + tóm tắt tuần (C10) ---
  function cellClass(st) {
    const u = st.pa + st.fc;
    if (st.closed) return 'bg-emerald-600 dark:bg-emerald-500';
    if (st.active) return 'bg-emerald-400 dark:bg-emerald-600';
    if (u > 0) return 'bg-emerald-200 dark:bg-emerald-900';
    if (st.rest) return 'bg-indigo-100 dark:bg-indigo-950';
    return 'bg-slate-100 dark:bg-slate-800';
  }
  function planHtml() {
    const today = dayKey();
    const dow = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7; // 0 = Thứ 2
    const monThis = addDays(today, -dow);
    const start = addDays(monThis, -77); // 12 tuần, bắt đầu Thứ 2
    const s = rawStreak();
    const D = days();
    const af = activeFnFor(today);
    const bg = baseGoal();
    const cols = [];
    for (let w = 0; w < 12; w++) {
      const cells = [];
      for (let r = 0; r < 7; r++) {
        const d = addDays(start, w * 7 + r);
        if (d > today) { cells.push('<div class="w-4 h-4"></div>'); continue; }
        const rec = D[d] || {};
        const st = { pa: rec.pa || 0, fc: rec.fc || 0, rest: inRest(s, d) };
        st.active = af(d);
        st.closed = st.active && st.pa >= bg.pa && st.fc >= bg.fc;
        const frozen = s.usedFreeze.includes(d);
        const stamp = frozen ? art('cal_stamp_ice', 'absolute inset-0.5') : (st.active && d === today ? art('cal_stamp_flame', 'absolute inset-0.5') : '');
        const tip = `${fmtDM(d)}: ${st.pa} lượt phát âm${st.fc ? ` · ${st.fc} từ vựng` : ''}${frozen ? ' · dùng băng' : ''}${st.rest ? ' · nghỉ' : ''}`;
        cells.push(`<div class="relative w-4 h-4 rounded-[4px] ${frozen ? 'bg-sky-200 dark:bg-sky-900' : cellClass(st)} ${d === today ? 'ring-2 ring-emerald-500/60' : ''}" title="${tip}">${stamp}</div>`);
      }
      cols.push(`<div class="grid grid-rows-7 gap-1">${cells.join('')}</div>`);
    }
    const sumRange = (a, b) => { let u = 0, act = 0; for (let d = a; d <= b; d = addDays(d, 1)) { const r = D[d] || {}; u += (r.pa || 0) + (r.fc || 0); if (af(d)) act++; } return { u, act }; };
    const thisW = sumRange(monThis, today);
    const lastW = sumRange(addDays(monThis, -7), addDays(monThis, -1));
    const sk = streak();
    const tile = (label, val, sub) => `<div class="flex-1 min-w-[6rem] p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
      <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">${label}</div>
      <div class="text-lg font-black font-mono text-slate-900 dark:text-white">${val}</div>
      <div class="text-[10px] text-slate-500 dark:text-slate-400">${sub}</div></div>`;
    const dayLbl = ['T2', '', 'T4', '', 'T6', '', 'CN'];
    return `<div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">12 tuần gần đây</h3>
        <div class="flex items-center gap-1 text-[10px] text-slate-400" title="Đậm hơn = học nhiều hơn. Xanh băng = ngày dùng băng giữ chuỗi. Tím nhạt = ngày nghỉ.">
          <span class="w-3 h-3 rounded-[3px] bg-slate-100 dark:bg-slate-800"></span><span class="w-3 h-3 rounded-[3px] bg-emerald-200 dark:bg-emerald-900"></span><span class="w-3 h-3 rounded-[3px] bg-emerald-400 dark:bg-emerald-600"></span><span class="w-3 h-3 rounded-[3px] bg-emerald-600 dark:bg-emerald-500"></span>
        </div>
      </div>
      <div class="flex gap-1 overflow-x-auto pb-1">
        <div class="grid grid-rows-7 gap-1 pr-1 text-[9px] leading-4 text-slate-400">${dayLbl.map(l => `<div class="h-4">${l}</div>`).join('')}</div>
        ${cols.join('')}
      </div>
      <div class="flex flex-wrap gap-2">
        ${tile('Tuần này', thisW.u, `Tuần trước: ${lastW.u}`)}
        ${tile('Ngày học', `${thisW.act}<span class="text-xs text-slate-400">/${dow + 1}</span>`, `Tuần trước: ${lastW.act}/7`)}
        ${tile('Kỷ lục chuỗi', sk.best, `Hiện tại: ${sk.days}`)}
      </div>
    </div>`;
  }

  // --- Cài đặt ---
  function settingsHtml() {
    const g = baseGoal();
    const s = rawStreak();
    const today = dayKey();
    const resting = s.rest && today >= s.rest.from && today <= s.rest.to;
    const btn = (p) => `<button type="button" role="radio" aria-checked="${g.preset === p}" onclick="Daily.setGoal('${p}')"
        class="flex-1 px-3 py-2 rounded-xl border text-xs font-semibold transition ${g.preset === p ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}"
        title="Phát âm ${PRESETS[p].pa} lượt · Từ vựng ${PRESETS[p].fc} thẻ mỗi ngày">${PRESET_NAME[p]}<span class="block text-[10px] font-mono opacity-70">${PRESETS[p].pa} lượt</span></button>`;
    return `<div class="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
      <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400" title="1 lượt = 1 câu đã trả lời hoặc 1 thẻ đã ôn. Dùng chung với app từ vựng.">Mục tiêu mỗi ngày</h3>
      <div role="radiogroup" aria-label="Mục tiêu mỗi ngày" class="flex gap-2 max-w-sm">${['nhe', 'vua', 'cham'].map(btn).join('')}</div>
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <span class="font-semibold text-slate-700 dark:text-slate-300" title="Ngày nghỉ không làm gãy chuỗi. Tối đa ${REST_MAX} ngày.">Chế độ nghỉ</span>
        ${resting
          ? `<span class="text-indigo-700 dark:text-indigo-300">đến ${fmtDM(s.rest.to)}</span><button type="button" onclick="Daily.setRest(0)" class="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold">Học lại</button>`
          : [3, 7, 14].map(n => `<button type="button" onclick="Daily.setRest(${n})" class="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 font-semibold">${n} ngày</button>`).join('')}
      </div>
    </div>`;
  }

  // --- Render tổng: vẽ mọi chỗ gắn đang có trong DOM ---
  let inited = false;
  function render() {
    if (!HAS_DOM) return;
    injectStyle();
    hookSources();
    try {
      if (dayState().active) streakUpdate(); // app kia đã ghi đủ hôm nay → ghi chuỗi
      if (!inited) {
        inited = true;
        migrateChestCounter();
      }
      const ch = obj(get('shared:chest', null));
      if (ch.date) noteChest(ch.date); // rương mở ở app kia cũng được đếm
      const L = local();
      checkBadges(L.init ? { defer: true } : { quiet: true });
      if (!L.init) setLocal({ init: dayKey() });
      const home = document.getElementById('daily-home');
      if (home) {
        home.innerHTML = homeHtml();
        animateRing(home, dayState());
      }
      renderHeader();
      const plan = document.getElementById('plan-daily');
      if (plan) plan.innerHTML = planHtml();
      const set_ = document.getElementById('daily-settings');
      if (set_) set_.innerHTML = settingsHtml();
      flushCelebrations(home ? 300 : 0); // Home / Lộ trình / Cài đặt không phải màn câu hỏi
    } catch (e) { console.error('[daily] render lỗi:', e); }
  }

  const Shared = {
    dayKey, get, set, tick, goal, dayState, streak, award, owned, equip, noteChest, chestCount, flushCelebrations,
    _: { walk, hash, chestRoll, addDays, diffDays, levelOf, streakUpdate, rawStreak, PRESETS, ODDS_TEXT },
    _setNow(t) { fakeNow = t == null ? null : (t instanceof Date ? t.getTime() : t); },
  };
  const Daily = {
    render, renderHeader, openChest, openChestData, chestState, level, setRest: (n) => { setRest(n); render(); },
    setGoal: (p) => { setGoal(p); render(); }, hideGreeting: () => { setLocal({ greetHidden: dayKey() }); render(); },
    flushCelebrations, _fb, _setRest: setRest, _setGoal: setGoal, _pendingFx: pendingFx,
  };
  W.Shared = Shared;
  W.Daily = Daily;

  if (HAS_DOM) {
    hookSources();
    // Để app mở qua đêm: quay lại tab thì vẽ lại (ngày mới, lửa nghỉ)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { try { renderHeader(); } catch (e) { /* phụ */ } } });
  }
})(typeof window !== 'undefined' ? window : globalThis);
