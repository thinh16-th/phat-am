// app/js/shop.js — Đợt 2 engage, module B (2026-12-12 [claude] peer B; hợp đồng: report/ENGAGEMENT_SPEC.md)
// C9  Ví xu + cửa hàng đồ trang trí: chủ đề màu nhấn, khung kệ hũ, kiểu lửa. Giá 100–400 xu. Chỉ đồ trang trí,
//     không rương bán, không đếm ngược. Sở hữu/đang dùng ở localStorage `shared:owned` (đọc → gộp → ghi, chung với flashcard).
//     Xu tiêu từ ví riêng của app này (AppStorage state.coins) qua getState + saveState.
// C16 Kệ huy hiệu ở Home (`shared:badges`, ảnh G07 ./assets/daily/badge_<id>.svg, thiếu ảnh → vòng tròn tô màu hạng).
//     Tự xét + trao: first_day, streak_7/30/100, gold_10/50/100, return, chest_7, mock_pr. Các huy hiệu sprint_pb, ipa_*,
//     album_* do module C/D trao qua Shared.award — ở đây chỉ hiển thị.
//     Choco: Home (idle / happy khi hôm nay đã đạt mục tiêu) và màn kết quả (happy đạt / sad chưa đạt). Không bao giờ ở slide bài.
// Không đổi luật chấm điểm, không đụng mem-core. Mọi truy cập localStorage bọc try/catch.
(function () {
  'use strict';

  // ---------- tiện ích ----------
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const S = () => window.Shared || null;
  const dayKey = () => {
    try { if (S() && S().dayKey) return S().dayKey(); } catch (e) { /* dùng cách dưới */ }
    return new Date().toLocaleDateString('sv-SE');
  };
  function readKey(key, def) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? def : v; } catch (e) { return def; }
  }
  function writeKey(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }
  const play = (n) => { try { if (window.Engage) window.Engage.play(n); } catch (e) { /* tiếng là phụ */ } };
  const toast = (m, t) => { if (window.App && window.App.showToast) window.App.showToast(m, t || 'success'); };
  // Ảnh có phương án dự phòng: ảnh lỗi (G04/G07 chưa sync) → ẩn ảnh, hiện khối thay thế ngay sau nó
  const imgFb = (src, cls, fb) =>
    `<img src="${src}" alt="" class="${cls}" loading="lazy" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display=''">` +
    `<span style="display:none" class="contents">${fb}</span>`;
  const DAILY = './assets/daily/';
  const CHOCO = './vendor/flashcard/assets/';

  // ---------- CSS: chủ đề, khung hũ, lửa, animation (≤ 600 ms, tắt khi giảm chuyển động) ----------
  // Chủ đề: đổi biến --color-emerald-* của Tailwind v4 (+ --primary/--ring của basecoat) → mọi màu nhấn đổi theo, dark mode giữ nguyên.
  // Ô đáp án đúng [data-ans="correct"] giữ màu xanh lá để không lẫn nghĩa đúng/sai.
  const PAL = {
    // Tên/thứ tự theo danh mục chung với flashcard (ENGAGEMENT_SPEC 2b): mint ≈ teal, coral ≈ rose, grape ≈ violet
    mint: ['#f0fdfa', '#ccfbf1', '#99f6e4', '#5eead4', '#2dd4bf', '#14b8a6', '#0d9488', '#0f766e', '#115e59', '#134e4a', '#042f2e'],
    coral: ['#fff1f2', '#ffe4e6', '#fecdd3', '#fda4af', '#fb7185', '#f43f5e', '#e11d48', '#be123c', '#9f1239', '#881337', '#4c0519'],
    grape: ['#f5f3ff', '#ede9fe', '#ddd6fe', '#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed', '#6d28d9', '#5b21b6', '#4c1d95', '#2e1065'],
  };
  const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
  function themeCss(name) {
    const p = PAL[name];
    const vars = STEPS.map((s, i) => `--color-emerald-${s}:${p[i]};`).join('') + `--primary:${p[6]};--ring:${p[5]};`;
    return `html.pa-acc-${name}{${vars}}`;
  }
  const CSS = `
${Object.keys(PAL).map(themeCss).join('\n')}
html[class*="pa-acc-"] [data-ans="correct"]{border-color:#10b981;background-color:color-mix(in oklab,#10b981 14%,transparent)}
/* Khung kệ hũ: viền vẽ bằng CSS (luôn có) + ảnh G04 nhỏ ở góc (thiếu ảnh thì thôi) */
.pa-jf-wood #header-jars,.pa-jf-wood [data-engage-shelf],.pa-jf-wood[data-jar-frame]{position:relative;border:3px double #8b5e34 !important;border-radius:14px;box-shadow:inset 0 0 0 1px #c89b6d}
.pa-jf-star #header-jars,.pa-jf-star [data-engage-shelf],.pa-jf-star[data-jar-frame]{position:relative;border:2px dashed #e0a526 !important;border-radius:14px;box-shadow:0 0 0 2px rgba(245,184,46,.25)}
.pa-jf-wood #header-jars::before,.pa-jf-wood [data-engage-shelf]::before,.pa-jf-wood[data-jar-frame]::before,
.pa-jf-star #header-jars::before,.pa-jf-star [data-engage-shelf]::before,.pa-jf-star[data-jar-frame]::before{content:"";position:absolute;top:-9px;left:-9px;width:16px;height:16px;background:center/contain no-repeat;pointer-events:none}
.pa-jf-wood #header-jars::before,.pa-jf-wood [data-engage-shelf]::before,.pa-jf-wood[data-jar-frame]::before{background-image:url(${DAILY}jar_frame_wood.svg)}
.pa-jf-star #header-jars::before,.pa-jf-star [data-engage-shelf]::before,.pa-jf-star[data-jar-frame]::before{background-image:url(${DAILY}jar_frame_star.svg)}
/* Kiểu lửa: module A gắn data-flame lên ảnh lửa ở Home */
.pa-fl-blue [data-flame]{filter:hue-rotate(185deg) saturate(1.3)}
.pa-fl-violet [data-flame]{filter:hue-rotate(245deg) saturate(1.2)}
.pa-fl-gold [data-flame]{filter:saturate(1.6) brightness(1.08) drop-shadow(0 0 3px #f5b82e)}
/* Huy hiệu khoá: viền mờ */
.shop-badge-off{opacity:.28;filter:grayscale(1)}
#shop-dialog{margin:auto;inset:0}
#shop-dialog::backdrop{background:rgba(15,23,42,.55)}
@media (prefers-reduced-motion: no-preference){
  @keyframes shop-choco-up{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}
  .shop-choco{animation:shop-choco-up 300ms ease-out both}
  @keyframes shop-badge-stamp{0%{transform:scale(1.5);opacity:0}60%{transform:scale(.92);opacity:1}100%{transform:scale(1)}}
  .shop-stamp{animation:shop-badge-stamp 350ms ease-out both}
}`;
  function injectCss() {
    if (document.getElementById('shop-css')) return;
    const st = document.createElement('style');
    st.id = 'shop-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // ---------- C9: danh mục đồ trang trí ----------
  // id dùng chung với flashcard (cùng `shared:owned`). slot: theme | jarFrame | flame.
  const ITEMS = [
    // THỨ TỰ CỐ ĐỊNH, dùng chung với flashcard (rương chọn left[k % len]); món mới chỉ thêm CUỐI và báo phiên flashcard
    { id: 'jar_frame_wood', slot: 'jarFrame', cls: 'pa-jf-wood', name: 'Khung gỗ', price: 150 },
    { id: 'jar_frame_star', slot: 'jarFrame', cls: 'pa-jf-star', name: 'Khung sao', price: 300 },
    { id: 'theme_mint', slot: 'theme', cls: 'pa-acc-mint', name: 'Bạc hà', price: 120, sw: PAL.mint[5] },
    { id: 'theme_coral', slot: 'theme', cls: 'pa-acc-coral', name: 'San hô', price: 120, sw: PAL.coral[5] },
    { id: 'theme_grape', slot: 'theme', cls: 'pa-acc-grape', name: 'Nho tím', price: 120, sw: PAL.grape[5] },
    { id: 'flame_blue', slot: 'flame', cls: 'pa-fl-blue', name: 'Lửa xanh', price: 200 },
    { id: 'flame_violet', slot: 'flame', cls: 'pa-fl-violet', name: 'Lửa tím', price: 200 },
  ];
  const SLOTS = [['theme', 'Màu nhấn'], ['jarFrame', 'Khung kệ hũ'], ['flame', 'Kiểu lửa']];
  const byId = (id) => ITEMS.find(i => i.id === id) || null;

  function ownedState() {
    const o = readKey('shared:owned', {}) || {};
    return { owned: Array.isArray(o.owned) ? o.owned : [], equipped: Object.assign({ theme: null, jarFrame: null, flame: null }, o.equipped || {}) };
  }
  // đọc → gộp → ghi: owned lấy hợp, equipped chỉ đổi slot được truyền
  function saveOwned(addIds, equipPatch) {
    const cur = ownedState();
    const owned = Array.from(new Set(cur.owned.concat(addIds || [])));
    const equipped = Object.assign({}, cur.equipped, equipPatch || {});
    writeKey('shared:owned', Object.assign({}, readKey('shared:owned', {}) || {}, { owned, equipped }));
    return { owned, equipped };
  }
  const isOwned = (id) => ownedState().owned.includes(id);

  /** Gắn class đồ đang dùng lên <html>. extra: {slot: id} để xem thử (không lưu). */
  function applyEquipped(extra) {
    const eq = Object.assign({}, ownedState().equipped, extra || {});
    const root = document.documentElement;
    ITEMS.forEach(i => root.classList.remove(i.cls));
    Object.keys(eq).forEach(slot => { const it = byId(eq[slot]); if (it && it.slot === slot) root.classList.add(it.cls); });
  }

  function coins() { try { return (window.AppStorage.getState().coins) || 0; } catch (e) { return 0; } }
  /** Trừ xu ví của app này. Đủ → true; thiếu → false, không đổi gì. */
  function spendCoins(n) {
    if (!window.AppStorage) return false;
    const st = window.AppStorage.getState();
    if ((st.coins || 0) < n) return false;
    st.coins = (st.coins || 0) - n;
    window.AppStorage.saveState();
    if (window.Engage) window.Engage.refresh();
    return true;
  }

  /** Trao 1 món (vd rương 2%) mà không trừ xu. Trả về true nếu là món mới. */
  function grant(id) {
    if (!byId(id) || isOwned(id)) return false;
    saveOwned([id]);
    return true;
  }
  /** Món chưa có (cho rương C8 chọn ngẫu nhiên). */
  const notOwned = () => ITEMS.filter(i => !isOwned(i.id)).map(i => i.id);

  function equip(slot, id) {
    if (id && (!byId(id) || byId(id).slot !== slot || !isOwned(id))) return false;
    saveOwned([], { [slot]: id || null });
    applyEquipped();
    return true;
  }

  // ---------- cửa hàng (dialog) ----------
  let preview = {};     // slot → id đang xem thử
  let confirmId = null; // món đang chờ bấm "Xác nhận"
  function itemArt(it) {
    if (it.slot === 'theme') {
      const p = PAL[it.cls.replace('pa-acc-', '')];
      return `<span class="flex gap-0.5">${[3, 5, 7].map(k => `<span class="w-3.5 h-7 rounded" style="background:${p[k]}"></span>`).join('')}</span>`;
    }
    if (it.slot === 'jarFrame') {
      return `<span data-jar-frame class="${it.cls} flex items-end gap-0.5 p-1 bg-slate-100 dark:bg-slate-800">${[1, 3, 6].map(k =>
        `<img src="./vendor/flashcard/assets/hu/${k === 6 ? 'hu_vang' : 'hu_' + k}.svg" alt="" class="w-3.5 h-5 object-contain">`).join('')}</span>`;
    }
    const fb = `<svg viewBox="0 0 24 24" class="w-7 h-7" data-flame><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 0 2 1 3 2 3 0-3-1-5 1-8z" fill="#f59e0b" stroke="#2F3E66" stroke-width="1.2"/></svg>`;
    return `<span class="${it.cls}">${imgFb(DAILY + 'flame_t7.svg', 'w-7 h-7 object-contain" data-flame="1', fb)}</span>`;
  }
  function itemRow(it, eq, have) {
    const using = eq[it.slot] === it.id;
    const trying = preview[it.slot] === it.id;
    const owned = have.includes(it.id);
    const short = Math.max(0, it.price - coins());
    const base = 'px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap';
    let act;
    if (owned) {
      act = using
        ? `<button data-act="unequip" data-id="${it.id}" class="${base} bg-emerald-600 text-white" title="Bấm để bỏ dùng">Đang dùng</button>`
        : `<button data-act="equip" data-id="${it.id}" class="${base} border border-emerald-400 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40">Dùng</button>`;
    } else if (confirmId === it.id) {
      act = `<button data-act="buy" data-id="${it.id}" class="${base} bg-amber-500 hover:bg-amber-600 text-white">Xác nhận ${it.price} xu</button>`;
    } else {
      act = `<button data-act="ask" data-id="${it.id}" ${short ? `disabled title="Cần thêm ${short} xu"` : ''} class="${base} border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 ${short ? 'opacity-50 cursor-not-allowed' : 'hover:bg-amber-50 dark:hover:bg-amber-950/40'}">${it.price} xu</button>`;
    }
    return `
      <div class="flex items-center gap-3 p-2 rounded-xl border ${using ? 'border-emerald-400' : 'border-slate-200 dark:border-slate-800'}">
        <span class="w-14 h-9 flex items-center justify-center shrink-0">${itemArt(it)}</span>
        <span class="flex-1 text-xs font-semibold text-slate-800 dark:text-slate-100">${esc(it.name)}</span>
        <button data-act="try" data-id="${it.id}" class="${base} ${trying ? 'bg-slate-200 dark:bg-slate-700' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}" title="Xem thử, đóng cửa hàng là trả lại">Thử</button>
        ${act}
      </div>`;
  }
  function shopHtml() {
    const { owned, equipped } = ownedState();
    return `
      <div class="flex items-center justify-between gap-3 mb-3">
        <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Cửa hàng</h3>
        <span class="flex items-center gap-1 text-xs font-bold font-mono px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300" title="Xu kiếm từ bài học, ôn thẻ và rương ngày">
          ${coinSvg()}<span>${coins()}</span>
        </span>
        <button data-act="close" class="ml-auto p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Đóng">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <div class="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
        ${SLOTS.map(([slot, label]) => `
          <section class="space-y-1.5">
            <h4 class="text-[11px] font-bold uppercase tracking-wider text-slate-400">${label}</h4>
            ${ITEMS.filter(i => i.slot === slot).map(i => itemRow(i, equipped, owned)).join('')}
          </section>`).join('')}
      </div>
      <p class="mt-3 text-[10px] text-slate-400">Chỉ đồ trang trí, không ảnh hưởng điểm học.</p>`;
  }
  const coinSvg = () => `<svg class="w-3.5 h-3.5" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="#F5B82E" stroke="#B7791F" stroke-width="1.2"/><circle cx="8" cy="8" r="4.2" fill="none" stroke="#B7791F" stroke-width="1"/></svg>`;

  function dialogEl() {
    let d = document.getElementById('shop-dialog');
    if (d) return d;
    d = document.createElement('dialog');
    d.id = 'shop-dialog';
    d.className = 'w-[min(26rem,calc(100vw-1.5rem))] p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl';
    d.setAttribute('aria-label', 'Cửa hàng đồ trang trí');
    d.addEventListener('click', onShopClick);
    d.addEventListener('close', () => { preview = {}; confirmId = null; applyEquipped(); });
    document.body.appendChild(d);
    return d;
  }
  // Vùng đọc cho trình đọc màn hình: 1 node giữ nguyên qua các lần redraw (innerHTML thay cả dialog)
  let liveEl = null;
  function announce(text) {
    const d = document.getElementById('shop-dialog');
    if (!d) return;
    if (!liveEl) { liveEl = document.createElement('p'); liveEl.className = 'sr-only'; liveEl.setAttribute('aria-live', 'polite'); }
    if (liveEl.parentNode !== d) d.appendChild(liveEl);
    liveEl.textContent = '';
    setTimeout(() => { liveEl.textContent = text; }, 60);
  }
  function redraw() {
    const d = document.getElementById('shop-dialog');
    if (!d) return;
    d.innerHTML = shopHtml();
    if (liveEl) d.appendChild(liveEl);
  }
  function open() {
    const d = dialogEl();
    preview = {}; confirmId = null;
    d.innerHTML = shopHtml();
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
    if (window.MotionFx && !reduce()) window.MotionFx.animIn(d, { y: 16, s: 0.97 });
  }
  function close() { const d = document.getElementById('shop-dialog'); if (d && d.open) d.close(); }

  function onShopClick(e) {
    const d = e.currentTarget;
    if (e.target === d) return close(); // bấm ra nền
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const it = byId(b.dataset.id);
    const act = b.dataset.act;
    let say = '';
    switch (act) {
      case 'close': return close();
      case 'try':
        preview[it.slot] = preview[it.slot] === it.id ? undefined : it.id;
        applyEquipped(Object.fromEntries(Object.entries(preview).filter(([, v]) => v)));
        say = preview[it.slot] ? `Đang xem thử ${it.name}` : `Bỏ xem thử ${it.name}`;
        break;
      case 'ask': confirmId = it.id; say = `Bấm Xác nhận ${it.price} xu để mua ${it.name}`; break;
      case 'buy': {
        confirmId = null;
        // Tab khác (flashcard) có thể vừa mua món này qua shared:owned → không trừ xu lần 2
        if (isOwned(it.id)) { toast('Đã có món này', 'info'); say = `Đã có ${it.name}`; break; }
        if (!spendCoins(it.price)) { toast('Chưa đủ xu', 'info'); say = 'Chưa đủ xu'; break; }
        saveOwned([it.id], { [it.slot]: it.id });
        delete preview[it.slot];
        applyEquipped(Object.fromEntries(Object.entries(preview).filter(([, v]) => v)));
        play('coin');
        toast(`Đã mua ${it.name}`);
        say = `Đã mua và đang dùng ${it.name}`;
        break;
      }
      case 'equip': saveOwned([], { [it.slot]: it.id }); delete preview[it.slot]; applyEquipped(); play('pop'); say = `Đang dùng ${it.name}`; break;
      case 'unequip': saveOwned([], { [it.slot]: null }); delete preview[it.slot]; applyEquipped(); say = `Bỏ dùng ${it.name}`; break;
    }
    if (act !== 'ask') confirmId = null;
    redraw();
    refreshHomeCoins();
    // redraw thay cả dialog → đưa tiêu điểm về nút tương ứng của đúng món đó
    const sel = (a) => d.querySelector(`[data-act="${a}"][data-id="${it.id}"]`);
    const focusTo = act === 'try' ? sel('try') : (sel('buy') || sel('unequip') || sel('equip') || sel('ask') || sel('try'));
    (focusTo || d.querySelector('[data-act="close"]'))?.focus();
    if (say) announce(say);
    if (act === 'buy' && window.MotionFx) {
      const row = sel('unequip');
      if (row) window.MotionFx.burst(row, 10, { base: 480 });
    }
  }

  // ---------- C16: huy hiệu ----------
  // tier: 1 đồng · 2 bạc · 3 vàng (màu vòng dự phòng khi thiếu ảnh G07)
  const BADGES = [
    { id: 'first_day', tier: 1, name: 'Ngày đầu', how: 'Đạt mục tiêu ngày lần đầu' },
    { id: 'streak_7', tier: 1, name: 'Chuỗi 7', how: 'Giữ chuỗi 7 ngày' },
    { id: 'streak_30', tier: 2, name: 'Chuỗi 30', how: 'Giữ chuỗi 30 ngày' },
    { id: 'streak_100', tier: 3, name: 'Chuỗi 100', how: 'Giữ chuỗi 100 ngày' },
    { id: 'gold_10', tier: 1, name: '10 thẻ Vàng', how: 'Có 10 thẻ trong hũ Vàng' },
    { id: 'gold_50', tier: 2, name: '50 thẻ Vàng', how: 'Có 50 thẻ trong hũ Vàng' },
    { id: 'gold_100', tier: 3, name: '100 thẻ Vàng', how: 'Có 100 thẻ trong hũ Vàng' },
    { id: 'sprint_pb', tier: 2, name: 'Kỷ lục Sprint', how: 'Lập kỷ lục mới ở Sprint âm dễ nhầm' },
    { id: 'ipa_10', tier: 1, name: '10 âm IPA', how: 'Thành thạo 10 âm IPA' },
    { id: 'ipa_all', tier: 3, name: 'Đủ âm IPA', how: 'Thành thạo mọi âm IPA' },
    { id: 'album_theme', tier: 2, name: 'Trang album', how: 'Đủ một trang album chủ đề' },
    { id: 'album_100', tier: 3, name: '100 sticker', how: 'Sưu tầm 100 sticker' },
    { id: 'mock_pr', tier: 2, name: 'Kỷ lục mock', how: 'Điểm mock mới cao nhất từ trước tới nay' },
    { id: 'chest_7', tier: 1, name: '7 rương', how: 'Mở 7 rương ngày' },
    { id: 'return', tier: 1, name: 'Quay lại', how: 'Học lại sau vài ngày nghỉ' },
  ];
  const TIER_COLOR = ['', '#c07a3e', '#9aa7b8', '#e0a526'];
  const badgesMap = () => readKey('shared:badges', {}) || {};

  /** Trao huy hiệu: ưu tiên Shared.award (toast + badge-stamp + tiếng gold); chưa có module A thì tự ghi. */
  function award(id, opts) {
    try { if (S() && S().award) return !!S().award(id, opts); } catch (e) { /* rơi xuống cách tự ghi */ }
    const m = badgesMap();
    if (m[id]) return false;
    m[id] = dayKey();
    writeKey('shared:badges', Object.assign({}, badgesMap(), { [id]: m[id] }));
    if (opts && opts.quiet) return true;
    const b = BADGES.find(x => x.id === id);
    toast(`Huy hiệu mới: ${b ? b.name : id}`);
    play('gold');
    return true;
  }

  function goal() {
    const P = { nhe: { fc: 10, pa: 5 }, vua: { fc: 20, pa: 10 }, cham: { fc: 35, pa: 20 } };
    let g = null;
    try { if (S() && S().goal) g = S().goal(); } catch (e) { g = null; }
    if (!g) g = readKey('shared:goal', null) || {};
    const p = P[g.preset] || P.vua;
    return { fc: Number(g.fc) || p.fc, pa: Number(g.pa) || p.pa };
  }
  function dayActive(date) {
    try {
      if (S() && S().dayState) { const ds = S().dayState(date); if (ds && typeof ds.active === 'boolean') return ds.active; }
    } catch (e) { /* tự tính */ }
    const d = (readKey('shared:days', {}) || {})[date] || {};
    const g = goal();
    return (d.fc || 0) >= g.fc || (d.pa || 0) >= g.pa;
  }
  // Đếm rương: chủ là daily.js (shared:chestLog). Giữ Shop.noteChest cho tương thích, KHÔNG ghi gì vào shared:badges.
  function noteChest(date) {
    try { if (S() && S().noteChest) return S().noteChest(date || (readKey('shared:chest', null) || {}).date); } catch (e) { /* bỏ qua */ }
    return 0;
  }
  function mockIsPr() {
    try {
      const mocks = (window.AppStorage.getPlanState().mocks || []).filter(m => m && m.total);
      if (mocks.length < 2) return false;
      const last = mocks[mocks.length - 1];   // storage giữ mocks theo ngày tăng dần
      const best = Math.max(...mocks.map(m => m.total));
      return last.total === best && mocks.filter(m => m.total === best).length === 1;
    } catch (e) { return false; }
  }
  /**
   * Xét huy hiệu module B lo. Chỉ còn mock_pr — first_day / streak_* / gold_* / chest_7 / return do daily.js
   * (Shared) làm chủ, tránh 2 bộ luật lệch nhau. Lần đầu chạy (pa:shop.init chưa có) → ghi im lặng (dữ liệu cũ).
   * Trả về danh sách id vừa đạt.
   */
  function checkAwards() {
    const got = [];
    const L = readKey('pa:shop', {}) || {};
    const quiet = !L.init;
    const tryAward = (id, ok) => { if (ok && !badgesMap()[id] && award(id, { quiet }) && !quiet) got.push(id); };
    tryAward('mock_pr', mockIsPr());
    if (quiet) writeKey('pa:shop', Object.assign({}, L, { init: dayKey() }));
    return got;
  }

  function badgeHtml(b, earned, fresh) {
    const tip = earned ? `${b.name} · ${earned}` : `${b.name}: ${b.how}`;
    const fb = `<span class="block w-full h-full rounded-full border-[3px] bg-white dark:bg-slate-800" style="border-color:${TIER_COLOR[b.tier]}"></span>`;
    return `<span class="relative block shrink-0 w-9 h-9 ${earned ? '' : 'shop-badge-off'} ${fresh ? 'shop-stamp' : ''}" title="${esc(tip)}" role="img" aria-label="${esc(tip)}">
      ${earned
        ? imgFb(`${DAILY}badge_${b.id}.svg`, 'w-9 h-9 object-contain', fb)
        : `<span class="block w-full h-full rounded-full border-2 border-dashed border-slate-400 dark:border-slate-500"></span>`}
    </span>`;
  }

  // ---------- Choco ----------
  /** Choco nhỏ cho màn kết quả (bài / ôn thẻ). ok=true → vui, false → buồn; hoặc truyền tên tư thế
   *  ('idle'|'happy'|'sad'|'surprised'). Không dùng trong slide bài. */
  function chocoHtml(ok, cls) {
    const pose = 'choco_' + (typeof ok === 'string' ? ok : ok ? 'happy' : 'sad');
    return `<img src="${CHOCO}${pose}.svg" alt="" class="shop-choco ${cls || 'w-12 h-14 mx-auto'} object-contain pointer-events-none select-none" onerror="this.remove()">`;
  }

  // ---------- Home: Choco + kệ huy hiệu + nút cửa hàng ----------
  function homeBox() {
    let box = document.getElementById('shop-home');
    if (box) return box;
    const anchor = document.getElementById('smart-next-banner');
    if (!anchor || !anchor.parentNode) return null;
    box = document.createElement('div');
    box.id = 'shop-home';
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
    return box;
  }
  function renderHome() {
    injectCss();
    applyEquipped();
    const box = homeBox();
    if (!box) return;
    const fresh = checkAwards();
    const m = badgesMap();
    const n = BADGES.filter(b => m[b.id]).length;
    const active = dayActive(dayKey());
    box.innerHTML = `
      <div class="bg-white dark:bg-slate-900 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center gap-3">
        ${chocoHtml(active ? 'happy' : 'idle', 'w-12 h-14 shrink-0')}
        <div class="flex-1 min-w-0 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold text-slate-700 dark:text-slate-200" title="Rê chuột lên huy hiệu để xem cách đạt">Huy hiệu <span class="font-mono text-slate-400">${n}/${BADGES.length}</span></span>
            <button type="button" data-shop-open class="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[11px] font-bold hover:bg-amber-100 dark:hover:bg-amber-900/60 transition" title="Cửa hàng đồ trang trí">
              ${coinSvg()}<span data-shop-coins class="font-mono">${coins()}</span><span class="font-sans">· Cửa hàng</span>
            </button>
          </div>
          <div class="flex gap-1.5 overflow-x-auto pb-0.5">${BADGES.map(b => badgeHtml(b, m[b.id], fresh.includes(b.id))).join('')}</div>
        </div>
      </div>`;
    const btn = box.querySelector('[data-shop-open]');
    if (btn) btn.addEventListener('click', open);
  }
  function refreshHomeCoins() {
    const el = document.querySelector('#shop-home [data-shop-coins]');
    if (el) el.textContent = coins();
  }

  // ---------- khởi động ----------
  function bindHeader() {
    const hc = document.getElementById('header-coins');
    if (!hc || hc.dataset.shop) return;
    hc.dataset.shop = '1';
    hc.classList.add('cursor-pointer');
    hc.setAttribute('role', 'button');
    hc.setAttribute('tabindex', '0');
    hc.setAttribute('aria-label', 'Mở cửa hàng');
    hc.addEventListener('click', open);
    hc.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  }
  function boot() {
    injectCss();
    try { applyEquipped(); } catch (e) { /* hỏng shared:owned → bỏ qua trang trí */ }
    bindHeader();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  // App kia đổi đồ/huy hiệu trong tab khác → cập nhật trang trí
  window.addEventListener('storage', (e) => {
    if (e.key !== 'shared:owned') return;
    applyEquipped();
    const d = document.getElementById('shop-dialog');
    if (d && d.open) redraw(); // nút "Xác nhận" cũ không còn đúng nếu tab kia vừa mua
  });

  window.Shop = {
    ITEMS, BADGES,
    open, close, renderHome, chocoHtml, checkAwards,
    spendCoins, grant, notOwned, equip, applyEquipped,
    noteChest, award,
  };
})();
