// app/js/motion-fx.js — hiệu ứng chuyển động cho slide lý thuyết và màn kết quả (2026-12-03 [claude])
// Lõi lò xo port từ Project Cowork/Agent research/Studio/motion/lib/motion.js (spring, PRESETS, lagged);
// ngôi sao lấp lánh lấy hình từ Visualize/G01-hu-tu-vung/fx/sparkle.svg.
// Cách chạy: lấy mẫu đường cong lò xo thành keyframe Web Animations (WAAPI) → không cần thư viện ngoài.
// Người dùng bật "giảm chuyển động": chỉ mờ dần 150ms, không nảy, không bắn sao.
(function () {
  'use strict';

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, k) => a + (b - a) * k;
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Lò xo tắt dần dạng đóng từ 0 → 1, bắt đầu ở t = 0. k = độ cứng, d = giảm chấn (khối lượng = 1).
  function spring(t, k = 170, d = 26) {
    if (t <= 0) return 0;
    const w = Math.sqrt(k), z = d / (2 * w);
    if (z < 1) {                                   // dưới tới hạn: vượt nhẹ rồi về
      const wd = w * Math.sqrt(1 - z * z);
      return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
    }
    return 1 - Math.exp(-w * t) * (1 + w * t);     // tới hạn
  }

  const PRESETS = { snappy: [320, 30], base: [170, 26], heavy: [120, 24], playful: [200, 12] };

  // Thời gian lò xo ổn định (lệch < 0,3%), tối đa 1,4 s
  function settle(k, d) {
    for (let t = 0.1; t < 1.4; t += 1 / 60) {
      let ok = true;
      for (let u = t; u < t + 0.15; u += 1 / 60) if (Math.abs(1 - spring(u, k, d)) > 0.003) { ok = false; break; }
      if (ok) return t;
    }
    return 1.4;
  }
  const settleCache = {};

  /**
   * Cho phần tử "bật vào" vị trí bằng lò xo.
   * @param {Element} el
   * @param {{x?:number,y?:number,s?:number,r?:number}} from  lệch ban đầu (px, tỉ lệ, độ); đích luôn là vị trí gốc
   * @param {{preset?:string, delay?:number}} opts  delay tính bằng giây
   */
  function animIn(el, from = {}, opts = {}) {
    if (!el || !el.animate) return;
    const delay = (opts.delay || 0) * 1000;
    if (reduce()) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, delay, fill: 'backwards' }); return; }
    const name = opts.preset || 'base';
    const [k, d] = PRESETS[name] || PRESETS.base;
    const T = settleCache[name] || (settleCache[name] = settle(k, d));
    const N = Math.max(12, Math.round(T * 30));
    const fx = from.x || 0, fy = from.y || 0, fs = from.s == null ? 1 : from.s, fr = from.r || 0;
    const frames = [];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * T, p = spring(t, k, d);
      frames.push({
        offset: i / N,
        opacity: clamp(t / 0.12),
        transform: `translate(${lerp(fx, 0, p).toFixed(2)}px, ${lerp(fy, 0, p).toFixed(2)}px) scale(${lerp(fs, 1, p).toFixed(4)}) rotate(${lerp(fr, 0, p).toFixed(2)}deg)`
      });
    }
    el.animate(frames, { duration: T * 1000, delay, easing: 'linear', fill: 'backwards' });
  }

  /** Các phần tử bật vào so le (mẫu `lagged` của motion.js). dt = giây giữa hai phần tử. */
  function stagger(els, from, opts = {}) {
    Array.from(els || []).forEach((el, i) =>
      animIn(el, from, Object.assign({}, opts, { delay: (opts.delay || 0) + i * (opts.dt || 0.06) })));
  }

  const STAR = '<svg viewBox="0 0 32 32" width="100%" height="100%" aria-hidden="true"><path d="M16 2l3.6 10.4L30 16l-10.4 3.6L16 30l-3.6-10.4L2 16l10.4-3.6z" fill="#FFE27A" stroke="#2F3E66" stroke-width="2" stroke-linejoin="round"/></svg>';

  /** Bắn ngôi sao lấp lánh từ tâm một phần tử. Sao tự gỡ khi bay xong. */
  // opts.base: thời lượng gốc mỗi sao (ms, mặc định 760). Module đợt 2 truyền 480 để cả chùm ≤ 600 ms (ENGAGEMENT_SPEC §1).
  function burst(anchor, n = 10, opts) {
    const base = (opts && opts.base) || 760;
    if (!anchor || reduce()) return;
    const b = anchor.getBoundingClientRect();
    const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (i % 2) * 0.3;
      const dist = 46 + (i % 3) * 18, size = 12 + (i % 3) * 5;
      const el = document.createElement('span');
      el.innerHTML = STAR;
      el.style.cssText = `position:fixed;left:${cx - size / 2}px;top:${cy - size / 2}px;width:${size}px;height:${size}px;pointer-events:none;z-index:60`;
      document.body.appendChild(el);
      const dx = Math.cos(a) * dist, dy = Math.sin(a) * dist;
      el.animate([
        { transform: 'translate(0,0) scale(.2) rotate(0deg)', opacity: 0 },
        { transform: `translate(${dx * 0.7}px,${dy * 0.7}px) scale(1.1) rotate(90deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(${dx}px,${dy + 14}px) scale(.4) rotate(180deg)`, opacity: 0 }
      ], { duration: base + (i % 4) * (base < 760 ? 25 : 60), easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' }).onfinish = () => el.remove();
    }
  }

  /** Chữ nổi lên rồi mờ (kiểu "+5 ý"), đặt ngay trên phần tử neo. */
  function floatText(anchor, text, cls = '') {
    if (!anchor) return;
    const b = anchor.getBoundingClientRect();
    const el = document.createElement('span');
    el.textContent = text;
    el.className = `fixed z-[60] pointer-events-none font-black text-emerald-500 text-lg ${cls}`;
    el.style.left = `${b.left + b.width / 2}px`;
    el.style.top = `${b.top - 8}px`;
    document.body.appendChild(el);
    const dur = reduce() ? 900 : 1100;
    el.animate([
      { transform: 'translate(-50%, 6px)', opacity: 0 },
      { transform: 'translate(-50%, -6px)', opacity: 1, offset: 0.2 },
      { transform: 'translate(-50%, -34px)', opacity: 0 }
    ], { duration: dur, easing: 'ease-out', fill: 'forwards' }).onfinish = () => el.remove();
  }

  /** Số chạy từ 0 lên giá trị đích (giữ hậu tố, vd "%"). */
  function countUp(el, to, suffix = '', ms = 700) {
    if (!el) return;
    if (reduce()) { el.textContent = to + suffix; return; }
    const t0 = performance.now();
    const tick = now => {
      const k = clamp((now - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(to * e) + suffix;
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  window.MotionFx = { spring, PRESETS, animIn, stagger, burst, floatText, countUp, reduce };
})();
