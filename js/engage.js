// app/js/engage.js — Đợt 1 "giữ chân người học" (2026-12-12 [claude], xem report/ENGAGEMENT_BRAINSTORM.md mục 4.1)
// 1. Sfx: tiếng hiệu ứng tổng hợp bằng WebAudio (không tải file). Mặc định TẮT, bật trong Cài đặt (settings.sfx).
//    Tiếng "đúng" cao dần nửa cung theo chuỗi đúng liên tiếp (tối đa +7). Đang đọc TTS thì hạ âm lượng.
// 2. Phản hồi đúng/sai: móc vào AdvanceGate.wait (mọi game/quiz đều gọi sau khi trả lời) → tiếng + nhịp nảy/lắc nhẹ
//    trên khung lời giải. Chỉ chạy SAU khi đã trả lời; giảm chuyển động → không animation.
// 3. Dải "Ngày mai", kệ hũ bằng ảnh hu_*.svg, số xu, "ôn thêm" có điểm dừng (tối đa 2 vòng/ngày).
// 4. Nhắc học: tải file lịch .ics (hằng ngày, giờ tự chọn) + số thẻ đến hạn trên tiêu đề tab (+ badge nếu trình duyệt hỗ trợ).
// Không đổi luật chấm điểm mem-core; chỉ đọc cards[].box/due.
(function () {
  'use strict';

  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const st = () => (window.AppStorage ? window.AppStorage.getState() : { settings: {}, cards: {} });
  const iso = (d) => d.toISOString().slice(0, 10);
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };

  // ---------- 1. Sfx ----------
  let ctx = null;
  let combo = 0;
  function ac() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function enabled() { return st().settings.sfx === true; }
  function vol() {
    const ducked = window.speechSynthesis && window.speechSynthesis.speaking;
    return 0.16 * (ducked ? 0.4 : 1);
  }
  // Một nốt: tần số f (Hz), bắt đầu sau t0 giây, dài dur giây, dạng sóng type, trượt tới f2
  function note(a, f, t0, dur, type, f2, gain) {
    const o = a.createOscillator(), g = a.createGain();
    const t = a.currentTime + t0;
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol() * (gain || 1), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  const semi = (f, n) => f * Math.pow(2, n / 12);
  const SOUNDS = {
    ok: (a, k) => { const b = semi(784, k); note(a, b, 0, 0.09, 'sine'); note(a, semi(b, 4), 0.07, 0.14, 'sine'); },
    miss: (a) => note(a, 240, 0, 0.18, 'triangle', 180, 0.8),
    pop: (a) => note(a, 520, 0, 0.12, 'sine', 980),
    coin: (a) => { note(a, 1319, 0, 0.07, 'triangle', null, 0.7); note(a, 1760, 0.06, 0.16, 'triangle', null, 0.7); },
    gold: (a) => [523, 659, 784, 1047].forEach((f, i) => note(a, f, i * 0.08, 0.22, 'sine')),
    done: (a) => [659, 784, 1047].forEach((f, i) => note(a, f, i * 0.1, 0.25, 'sine')),
  };
  function play(name, k) {
    if (!enabled()) return;
    const a = ac();
    if (!a || !SOUNDS[name]) return;
    try { SOUNDS[name](a, k || 0); } catch (e) { /* âm thanh chỉ là phụ */ }
  }

  // ---------- 2. Phản hồi đúng/sai ----------
  let lastAns = 0;
  function feedback(isCorrect, host) {
    if (Date.now() - lastAns > 120000) combo = 0;   // phiên mới / nghỉ lâu → chuỗi đúng tính lại
    lastAns = Date.now();
    if (isCorrect) { combo++; play('ok', Math.min(combo - 1, 7)); } else { combo = 0; play('miss'); }
    if (!host || !host.animate || reduce()) return;
    if (isCorrect) host.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.025)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    else host.animate([0, -4, 4, -3, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 300, easing: 'ease-in-out' });
  }
  if (window.AdvanceGate && !window.AdvanceGate._engage) {
    const orig = window.AdvanceGate.wait;
    window.AdvanceGate.wait = function (o) {
      // neutral: người gọi chỉ mượn isCorrect:false để giữ nút "Tiếp tục" (vd toeic-exam sau khi nộp) → không phải câu sai
      try { if (o && !o.neutral) feedback(!!o.isCorrect, o.host); } catch (e) { /* không chặn luồng game */ }
      return orig.apply(this, arguments);
    };
    window.AdvanceGate._engage = true;
  }

  // ---------- 3. Hũ, ngày mai, xu ----------
  const JAR_IMG = ['hu_1', 'hu_2', 'hu_3', 'hu_4', 'hu_5', 'hu_vang'];
  const JAR_NAME = ['Hũ 1', 'Hũ 2', 'Hũ 3', 'Hũ 4', 'Hũ 5', 'Hũ Vàng'];
  const jarSrc = (i) => `./vendor/flashcard/assets/hu/${JAR_IMG[i]}.svg`;

  /** Thanh hũ nhỏ ở header: ảnh hũ + số thẻ. */
  function headerJarsHtml(jars) {
    return JAR_IMG.map((_, i) => `
      <div class="flex items-center gap-0.5 text-[11px] px-1.5 py-0.5 rounded-lg ${i === 5 ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold' : 'text-slate-700 dark:text-slate-300'}" title="${JAR_NAME[i]}: ${jars[i + 1]} thẻ">
        <img src="${jarSrc(i)}" alt="" class="w-3.5 h-5 object-contain" loading="lazy">
        <span class="sr-only">${JAR_NAME[i]}:</span><span class="font-bold font-mono">${jars[i + 1]}</span>
      </div>`).join('');
  }

  /** Kệ 6 hũ ở màn Ôn tập (chỉ xem). */
  function jarsHtml(jars) {
    if (window.Look) return window.Look.shelf(jars); // kệ vẽ theo số thẻ (look.js)
    return `<div class="grid grid-cols-6 gap-1 items-end p-2" data-engage-shelf>` + JAR_IMG.map((_, i) => `
      <div class="flex flex-col items-center" title="${JAR_NAME[i]}: ${jars[i + 1] || 0} thẻ"><img src="${jarSrc(i)}" alt="${JAR_NAME[i]}" class="w-9 h-12 object-contain"><span class="text-sm font-bold tabular-nums text-slate-800 dark:text-slate-100">${jars[i + 1] || 0}</span></div>`).join('') + '</div>';
  }

  /** Kệ hũ ở màn kết quả ôn: hũ có thẻ mới vào thì nảy lên + nhãn +n. */
  function shelfHtml(before, after) {
    return `<div class="grid grid-cols-6 gap-1.5 items-end" data-engage-shelf>` + JAR_IMG.map((_, i) => {
      const d = (after[i + 1] || 0) - (before[i + 1] || 0);
      return `
        <div class="flex flex-col items-center gap-0.5 ${d > 0 ? 'jar-up' : ''}" title="${JAR_NAME[i]}">
          <span class="text-[10px] font-bold font-mono h-3.5 ${d > 0 ? 'text-emerald-600 dark:text-emerald-400' : d < 0 ? 'text-slate-400' : 'invisible'}">${d > 0 ? '+' + d : d < 0 ? d : '0'}</span>
          <img src="${jarSrc(i)}" alt="${JAR_NAME[i]}" class="w-8 h-11 object-contain">
          <span class="text-[11px] font-black font-mono text-slate-800 dark:text-slate-200">${after[i + 1] || 0}</span>
          <span class="text-[10px] text-slate-500 dark:text-slate-400">${i === 5 ? 'Vàng' : 'H' + (i + 1)}</span>
        </div>`;
    }).join('') + `</div>`;
  }
  function animateShelf(root, before, after) {
    const ups = root ? root.querySelectorAll('.jar-up') : [];
    if (ups.length && window.MotionFx && !reduce()) window.MotionFx.stagger(Array.from(ups), { y: -18, s: 0.85 }, { preset: 'playful' });
    const gold = (after[6] || 0) > (before[6] || 0);
    if (ups.length) setTimeout(() => play(gold ? 'gold' : 'pop'), 150);
  }

  /** Thẻ đến hạn ngày mai (tính cả thẻ hôm nay chưa ôn) + thẻ hũ 5 sắp lên Vàng. Chỉ đọc. */
  function tomorrow() {
    const t = addDays(today(), 1);
    let due = 0, nearGold = 0;
    Object.values(st().cards || {}).forEach(c => {
      if (!c || c.box === 6 || !c.due || c.due > t) return;
      due++;
      if (c.box === 5) nearGold++;
    });
    return { due, nearGold };
  }
  function tomorrowHtml() {
    const { due, nearGold } = tomorrow();
    const txt = due
      ? `Ngày mai: <b>${due}</b> thẻ đến hạn${nearGold ? ` · <b>${nearGold}</b> thẻ có thể vào hũ Vàng` : ''}`
      : 'Ngày mai chưa có thẻ đến hạn';
    return `<p class="text-sm text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5"><img src="${jarSrc(nearGold ? 5 : 2)}" alt="" class="w-3 h-4 object-contain shrink-0"><span>${txt}</span></p>`;
  }

  // Số xu ở header; tăng thì nảy + tiếng xu
  let lastCoins = null;
  function updateCoins() {
    const el = document.getElementById('header-coins');
    if (!el) return;
    const n = st().coins || 0;
    const num = el.querySelector('[data-n]');
    if (num) num.textContent = n;
    el.title = `${n} xu`;
    if (lastCoins != null && n > lastCoins) {
      play('coin');
      if (el.animate && !reduce()) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
    }
    lastCoins = n;
  }

  // "Ôn thêm" có điểm dừng: tối đa 2 vòng thêm mỗi ngày (đếm trong phiên trình duyệt)
  const extra = { d: '', n: 0 };
  const EXTRA_MAX = 2;
  function extraLeft() { if (extra.d !== today()) { extra.d = today(); extra.n = 0; } return EXTRA_MAX - extra.n; }
  async function moreHtml() {
    if (extraLeft() <= 0) return `<p class="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Đủ rồi, hẹn ngày mai nhé. Nghỉ cũng là một phần của việc nhớ.</p>`;
    let left = 0;
    try { const r = await window.LessonPlayer.collectStudyCards(); left = r.due.length + r.fresh.length; } catch (e) { left = 0; }
    const btn = 'btn-sub w-full';
    return left > 0
      ? `<button class="${btn}" onclick="Engage.more('study')">Ôn thêm ${Math.min(left, 5)} thẻ</button>`
      : `<button class="${btn}" onclick="Engage.more('confuse')">Luyện thêm Âm dễ nhầm</button>`;
  }
  async function more(kind) {
    extraLeft();
    extra.n++;
    if (kind === 'study' && window.LessonPlayer) return window.LessonPlayer.startStudy(5);
    if (window.App) window.App.showScreen('scr-confuse');
  }

  // ---------- 4. Nhắc học ----------
  const BASE_TITLE = document.title;
  function updateTitle() {
    if (!window.AppStorage) return;
    const n = window.AppStorage.getDueCardsCount();
    document.title = n > 0 ? `(${n}) ${BASE_TITLE}` : BASE_TITLE;
    try {
      if (navigator.setAppBadge) (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
    } catch (e) { /* badge chỉ là phụ */ }
  }
  // RFC 5545 §3.1: gấp dòng > 75 byte UTF-8 (dòng tiếp bắt đầu bằng 1 dấu cách)
  function fold(line) {
    const enc = new TextEncoder();
    const out = [];
    let cur = '', n = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
      cur += ch; n += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function icsText(hhmm) {
    const [h, m] = (hhmm || '20:00').split(':').map(x => String(parseInt(x, 10) || 0).padStart(2, '0'));
    const d = today().replace(/-/g, '');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//phat-am//engage//VI', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:phat-am-daily-remind@thinh16-th.github.io', // UID cố định: tải lại → lịch cập nhật, không nhân đôi
      `DTSTAMP:${stamp}`,
      `DTSTART:${d}T${h}${m}00`,
      `SEQUENCE:${Math.floor(Date.now() / 1000)}`, // tăng mỗi lần tải → lịch thay bản cũ cùng UID
      'DURATION:PT15M',
      'RRULE:FREQ=DAILY',
      'SUMMARY:Ôn Phát âm & TOEIC (15 phút)',
      'DESCRIPTION:Mở app và ôn thẻ đến hạn: https://thinh16-th.github.io/phat-am/',
      'URL:https://thinh16-th.github.io/phat-am/',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Đến giờ ôn Phát âm & TOEIC', 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ].map(fold).join('\r\n') + '\r\n';
  }
  function downloadIcs() {
    const t = (document.getElementById('setting-remind-time') || {}).value || st().settings.remindTime || '20:00';
    if (window.AppStorage) window.AppStorage.updateSettings({ remindTime: t });
    const url = URL.createObjectURL(new Blob([icsText(t)], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'nhac-on-phat-am.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Đưa 2 ô cài đặt của engage về đúng state (gọi lại sau Nhập/Đặt lại — App.renderSettings). */
  function syncSettings() {
    const s = st().settings;
    const chk = document.getElementById('setting-sfx');
    if (chk) chk.checked = s.sfx === true;
    const tm = document.getElementById('setting-remind-time');
    if (tm) tm.value = s.remindTime || '20:00';
  }
  function bindSettings() {
    syncSettings();
    const chk = document.getElementById('setting-sfx');
    if (chk) {
      chk.addEventListener('change', (e) => { window.AppStorage.updateSettings({ sfx: e.target.checked }); if (e.target.checked) play('done'); });
    }
    const tm = document.getElementById('setting-remind-time');
    if (tm) {
      tm.addEventListener('change', (e) => window.AppStorage.updateSettings({ remindTime: e.target.value }));
    }
    const btn = document.getElementById('btn-download-ics');
    if (btn) btn.addEventListener('click', downloadIcs);
  }

  /** Gọi mỗi lần header cập nhật (App.updateHeaderStats). */
  function refresh() {
    updateCoins();
    updateTitle();
  }

  // Tiêu đề tab/badge không cũ đi khi để app mở qua đêm
  document.addEventListener('visibilitychange', () => { if (!document.hidden) updateTitle(); });
  window.addEventListener('focus', updateTitle);
  setInterval(updateTitle, 10 * 60 * 1000);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindSettings);
  else bindSettings();

  window.Engage = { syncSettings, play, feedback, jarsHtml, headerJarsHtml, shelfHtml, animateShelf, tomorrow, tomorrowHtml, moreHtml, more, refresh, icsText, downloadIcs };
})();
