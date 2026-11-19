// copied from flashcard index.html APP_VER 1.20.0 — functions: jarOf, jarInterval, timing, applyReview, migrateCard, knownCard, manualCard, capReached, dayOf, dAdd, JAR_MIN
    // <MEM-CORE> lõi điểm nhớ: hàm thuần, không đụng DOM (test: docs/test/mem_core.test.js). Spec: docs/SPEC-v1.6-hu-diem-nho.md
    // Hũ = dải điểm: 1 [0,5) · 2 [5,15) · 3 [15,30) · 4 [30,50) · 5 [50,100) · 6 = Hũ vàng (100, khoá)
    const JAR_MIN = [0, 0, 5, 15, 30, 50, 100];
    const JAR_GAIN = { 1: 5, 2: 10, 3: 15, 4: 20, 5: 25 };
    const MODE_W = {
  // Mức 1.0: Tự nhớ lại
  card: 1, reverse: 1, cloze: 1, dictation: 1, mark_link: 1, stress_tap: 1,
  // Mức 0.7: Nhận diện / áp quy tắc
  quiz: 0.7, p7: 0.7, sort: 0.7, minpair: 0.7, ipa_pick: 0.7, tune: 0.7,
  // Mức 0.5: Arcade / ghép nối
  ship: 0.5, badminton: 0.5, pig: 0.5, match: 0.5,
  // Đọc micro: không tính điểm nhớ, chỉ tính xu
  read_score: 0
};
    const PENALTY = 15, EARLY_GAIN = 2, LOG_MAX = 30, GOLD = 6, GOLD_DUE = "9999-12-31";
    const OLD_BOX_SCORE = { 1: 0, 2: 5, 3: 15, 4: 30, 5: 50 };
    const OLD_INTERVAL = { 1: 0, 2: 1, 3: 3, 4: 7, 5: 14 };
    const jarOf = (score) => (score >= 100 ? 6 : score >= 50 ? 5 : score >= 30 ? 4 : score >= 15 ? 3 : score >= 5 ? 2 : 1);
    const jarInterval = (jar, score) => (jar <= 2 ? 1 : jar === 3 ? 3 : jar === 4 ? 7 : jar === 5 ? (score >= 75 ? 30 : 14) : 0);
    const dDiff = (a, b) => Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 864e5);
    const dAdd = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
    /** n = lần đầu · e = sớm · o = đúng hạn (trễ ≤ max(1, chu kỳ/2) ngày) · l = trễ */
    function timing(card, today) {
      if (!card) return "n";
      if (today < card.due) return "e";
      return dDiff(today, card.due) <= Math.max(1, Math.floor((card.iv || 0) / 2)) ? "o" : "l";
    }
    const logLine = (today, delta, kind, mode, from, to) => `${today}|${delta > 0 ? "+" : ""}${delta}|${kind}|${mode}|${from}|${to}`;
    function migrateCard(c, today) {
      if (typeof c.score === "number") return c;
      const box = Math.min(5, Math.max(1, c.box || 1));
      c.score = OLD_BOX_SCORE[box]; c.box = jarOf(c.score); c.iv = OLD_INTERVAL[box];
      c.last = c.last || ""; c.ok = c.ok || 0; c.log = [logLine(today, c.score, "c", "-", box, c.box)];
      return c;
    }
    // Trần điểm trong ngày (v1.19): lượt chấm đầu tiên trong ngày đặt "điểm của ngày" g (theo hũ + đúng hạn/sớm/trễ, chưa nhân hệ số chế độ).
    // Trong ngày điểm nhớ nằm trong [s0 − PENALTY, s0 + g] (s0 = điểm đầu ngày): quên thì trừ (× hệ số), nhớ đúng thì cộng g × hệ số tới trần.
    // Đủ trần (hoặc Hũ vàng): lượt sau là luyện thêm (p), không đổi điểm. r = gỡ lại (lượt nhớ đúng sau lượt đầu ngày).
    function dayGain(c, kind) { const base = JAR_GAIN[c.box] || JAR_GAIN[1]; return Math.max(1, Math.round(kind === "e" ? EARLY_GAIN : kind === "l" ? base / 2 : base)); }
    function dayOf(c, today) {
      if (!c) return null;
      if (c.day && c.day.d === today) return c.day;
      if (c.last !== today) return null;
      // thẻ đã chấm hôm nay bằng bản cũ (chưa có trần): suy điểm đầu ngày từ nhật ký
      let s0 = c.score || 0;
      for (const ln of c.log || []) { const a = String(ln).split("|"); if (a[0] === today) s0 -= Number(a[1]) || 0; }
      s0 = Math.max(0, Math.min(100, s0)); const g = JAR_GAIN[jarOf(s0)] || JAR_GAIN[1];
      // còn đến hạn hôm nay = vừa quên ở bản cũ: vẫn cho gỡ tới s0 + g (không thì từ quên ở 0 điểm kẹt cả ngày)
      return { d: today, s0, cap: c.due <= today ? Math.min(100, s0 + g) : Math.max(c.score || 0, s0), g };
    }
    /** từ đã đủ điểm hôm nay (hoặc ở Hũ vàng): học lại không đổi điểm nhớ */
    function capReached(c, today) { if (!c) return false; if (c.box === GOLD) return true; const d = dayOf(c, today); return !!d && (c.score || 0) >= d.cap; }
    /** một lượt chấm → thẻ mới + sự kiện; điểm trong ngày có trần và có thể gỡ lại (xem trên), Hũ vàng khoá */
    function applyReview(prev, known, mode, today) {
      const c = prev ? JSON.parse(JSON.stringify(prev)) : { box: 1, score: 0, due: today, iv: 0, last: "", seen: 0, lapses: 0, ok: 0, log: [] };
      const from = prev ? c.box : 0; const w = (mode in MODE_W ? MODE_W[mode] : 1); const before = c.score || 0;
      // Chế độ trọng số 0 (như read_score đọc micro): không đổi thẻ, delta = 0; nếu chưa có thẻ thì trả về card: null. Player không gọi applyReview, chỉ cộng xu
      if (w === 0) {
        return { card: prev ? JSON.parse(JSON.stringify(prev)) : null, ev: { delta: 0, kind: "p", from: prev ? prev.box : 0, to: prev ? prev.box : 0, score: prev ? prev.score || 0 : 0 } };
      }
      c.seen = (c.seen || 0) + 1;
      let kind, delta = 0, d = prev ? dayOf(c, today) : null; const first = !d;
      if (c.box === GOLD) kind = "p";
      else {
        const k0 = first ? timing(prev, today) : null;
        if (first) { const g = dayGain(c, k0); d = { d: today, s0: before, cap: Math.min(100, before + g), g }; }
        if (!known) {
          kind = "f"; c.lapses = (c.lapses || 0) + 1;
          const floor = Math.max(0, d.s0 - PENALTY);   // một ngày trừ tối đa PENALTY
          c.score = Math.max(before - Math.max(1, Math.round(PENALTY * w)), Math.min(before, floor));
        } else if (before >= d.cap) kind = "p";
        else {
          kind = first ? k0 : "r";
          c.score = Math.min(d.cap, before + Math.max(1, Math.round(d.g * w)));
          if (kind === "o") c.ok = (c.ok || 0) + 1;
        }
      }
      if (kind !== "p") {
        c.score = Math.max(0, Math.min(100, c.score)); c.box = jarOf(c.score); delta = c.score - before;
        if (kind === "f") { c.iv = 0; c.due = today; }
        else { c.iv = jarInterval(c.box, c.score); c.due = c.box === GOLD ? GOLD_DUE : dAdd(today, c.iv); }
        c.last = today; c.day = { d: today, s0: d.s0, cap: d.cap, g: d.g };
      }
      c.log = [...(c.log || []), logLine(today, delta, kind, mode, from, c.box)].slice(-LOG_MAX);
      return { card: c, ev: { delta, kind, from, to: c.box, score: c.score } };
    }
    function knownCard(mode, today) {
      return { box: 5, score: 75, iv: 30, due: dAdd(today, 30), last: today, seen: 1, lapses: 0, ok: 0, day: { d: today, s0: 75, cap: 75, g: 0 }, log: [logLine(today, 75, "k", mode, 0, 5)] };
    }
    function manualCard(prev, jar, today) {
      const c = prev ? JSON.parse(JSON.stringify(prev)) : { seen: 0, lapses: 0, ok: 0, log: [] };
      const from = prev ? prev.box : 0; const before = prev ? prev.score || 0 : 0;
      c.score = JAR_MIN[jar]; c.box = jarOf(c.score); c.iv = jarInterval(c.box, c.score);
      c.due = c.box === GOLD ? GOLD_DUE : dAdd(today, c.iv); c.last = c.last || "";
      if (c.last === today) c.day = { d: today, s0: c.score, cap: c.score, g: JAR_GAIN[c.box] || JAR_GAIN[1] }; else delete c.day;
      c.log = [...(c.log || []), logLine(today, c.score - before, "m", "-", from, c.box)].slice(-LOG_MAX);
      return c;
    }
    // </MEM-CORE>

// Browser & Node.js Universal Export
const MemCore = {
  JAR_MIN, JAR_GAIN, MODE_W, PENALTY, EARLY_GAIN, LOG_MAX, GOLD, GOLD_DUE,
  jarOf, jarInterval, dDiff, dAdd, timing, migrateCard, capReached, dayOf,
  applyReview, knownCard, manualCard
};

if (typeof window !== 'undefined') {
  window.MemCore = MemCore;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = MemCore;
}
