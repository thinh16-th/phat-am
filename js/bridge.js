// app/js/bridge.js — Cầu nối 2 app (C23) + Gương giọng khi shadowing (C24). [claude] 12/12/2026, module E của ENGAGEMENT_SPEC.
// C23: #say?w=<từ> mở tấm thẻ nghe / IPA / khẩu hình của một từ (không cần nội dung bài, ipa-us.json là dữ liệu công khai).
//      Chạy được cả trước khi qua cổng mật khẩu bản web: tấm thẻ nằm dưới lớp cổng (z-index thấp hơn), mở khoá xong là thấy.
//      confusables.json bị cổng giữ lại tới khi mở khoá → nút "Luyện cặp âm" hiện muộn, không chặn tấm thẻ.
//      Sổ lỗi: Bridge.mistakeLinks(word) → nút nghe (#say) + link "Mở nghĩa bên Flashcard" (#w=).
// C24: Bridge.mountMirror(host, root) gắn nút "Soi giọng": chỉ khi người học bấm mới xin micro, vẽ sóng + đường cao độ
//      (tự tương quan 60–400 Hz) tối đa 15 s rồi tắt micro. Âm thanh chỉ xử lý trong máy, không ghi, không gửi đi đâu.
// Không đụng MEM-CORE / điểm. Mọi gọi sang module khác (Shared, App, ConfusionMode, IPAMouth) đều kiểm tra lúc gọi.
(function () {
  'use strict';

  const FC_URL = 'https://thinh16-th.github.io/toeic-flashcard/#w=';
  const MIRROR_MS = 15000;
  const WORD_RE = /^[A-Za-z][A-Za-z'’\- ]{0,39}$/;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduce = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const cleanWord = w => String(w || '').replace(/’/g, "'").trim().replace(/\s+/g, ' ');
  const isWord = w => WORD_RE.test(cleanWord(w));

  function tick() {
    const S = window.Shared;
    if (S && typeof S.tick === 'function') { try { S.tick('pa', 1); } catch (e) { /* noop */ } }
  }

  // ---------- Dữ liệu (tải lười, 1 lần) ----------
  let ipaP = null, confP = null;
  function ipaDict() {
    if (!ipaP) {
      ipaP = fetch('./content/ipa-us.json').then(r => (r.ok ? r.json() : null)).then(d => (d && d.w) || {}).catch(() => ({}));
    }
    return ipaP;
  }
  // confusables.json: bản web chỉ trả sau khi mở khoá (web-gate giữ fetch) → không await ở đường chính
  function confGroups() {
    if (!confP) {
      confP = fetch('./content/confusables.json').then(r => (r.ok ? r.json() : null)).then(d => (d && d.groups) || []).catch(() => []);
    }
    return confP;
  }
  // Từ điển là chính tả Mỹ; flashcard có thể gửi chính tả Anh (analyse, colour, centre, travelled…) → thử dạng Mỹ.
  function usVariants(x) {
    const v = [];
    const rules = [[/yse(s|d)?$/, 'yze$1'], [/ise(s|d)?$/, 'ize$1'], [/isation(s)?$/, 'ization$1'], [/ising$/, 'izing'],
      [/our(s|ed|ing|ful|ite)?$/, 'or$1'], [/tre(s|d)?$/, 'ter$1'], [/ll(ed|ing|er)$/, 'l$1'], [/ogue(s)?$/, 'og$1'], [/ence$/, 'ense']];
    rules.forEach(([re, rep]) => { if (re.test(x)) v.push(x.replace(re, rep)); });
    return v;
  }
  function lookup(d, x) {
    if (d[x]) return d[x];
    const alt = usVariants(x).find(y => d[y]);
    return alt ? d[alt] : '';
  }
  async function ipaOf(word) {
    const d = await ipaDict();
    const w = cleanWord(word).toLowerCase();
    if (lookup(d, w)) return lookup(d, w);
    const parts = w.split(' ').map(x => lookup(d, x));
    return parts.length > 1 && parts.every(Boolean) ? '/' + parts.map(p => p.replace(/^\/|\/$/g, '')).join(' ') + '/' : '';
  }
  async function confGroupOf(word) {
    const w = cleanWord(word).toLowerCase();
    const groups = await confGroups();
    return groups.find(g => (g.pairs || []).some(p => (p || []).some(x => x && String(x.w || '').toLowerCase() === w))) || null;
  }

  // ---------- C23: tấm thẻ #say?w= ----------
  let sheet = null, sheetWord = '', ticked = false, mouthSeq = 0, sheetPrev = null; // sheetPrev: nơi có tiêu điểm trước khi mở

  function wordFromHash() {
    const h = location.hash || '';
    const m = /^#say\?(.*)$/.exec(h);
    if (!m) return null;
    let w = '';
    try { w = new URLSearchParams(m[1]).get('w') || ''; } catch (e) { return null; }
    w = cleanWord(w);
    return isWord(w) ? w : null;
  }

  function practiced() {
    if (ticked) return;
    ticked = true;
    tick();
  }

  function closeSheet(keepHash, reopening) {
    mouthSeq++;
    const had = !!sheet;
    if (sheet) { sheet.remove(); sheet = null; }
    document.removeEventListener('keydown', onKey);
    if (!reopening) {
      if (had && sheetPrev && sheetPrev.isConnected && sheetPrev.focus) { try { sheetPrev.focus({ preventScroll: true }); } catch (e) { /* noop */ } }
      sheetPrev = null;
    }
    sheetWord = '';
    if (!keepHash && /^#say\?/.test(location.hash)) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
    }
  }
  function onKey(e) {
    if (e.key === 'Escape') { closeSheet(); return; }
    if (e.key !== 'Tab' || !sheet) return;
    // Giữ Tab trong hộp (aria-modal): vòng giữa nút đầu và nút cuối
    const f = [...sheet.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])')].filter(el => !el.disabled && el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!sheet.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  function sayWord(word, slow) {
    const T = window.FlashcardTTS;
    if (T && typeof T.speak === 'function') T.speak(word, slow ? { rate: 0.6 } : undefined);
  }

  async function animateMouth(rig, phones) {
    const IM = window.IPAMouth;
    if (!IM || !rig) return;
    const my = ++mouthSeq;
    const list = phones.filter(p => IM.PHON[p]);
    if (!list.length) return;
    if (reduce()) { rig.set(IM.PHON[IM.GLIDE[list[0]] ? IM.GLIDE[list[0]][1] : list[0]]); return; }
    rig.set(IM.PHON.rest);
    for (const p of list) {
      if (my !== mouthSeq) return;
      await rig.say(p, 170);
    }
    if (my === mouthSeq) await rig.to(IM.PHON.rest, 220);
  }

  async function openSay(word) {
    word = cleanWord(word);
    if (!isWord(word)) return;
    if (sheet && sheetWord === word) return;
    if (!sheet) sheetPrev = document.activeElement; // mở từ link Sổ lỗi → đóng xong trả tiêu điểm về đó
    closeSheet(true, true);
    sheetWord = word;
    ticked = false;
    const IM = window.IPAMouth;

    sheet = document.createElement('div');
    sheet.className = 'fixed inset-0 z-[9000] flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'Cách đọc: ' + word);
    sheet.innerHTML = `
      <div class="br-card w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="text-2xl font-extrabold text-slate-900 dark:text-white break-all">${esc(word)}</div>
            <div class="br-ipa text-base font-mono text-emerald-700 dark:text-emerald-300 min-h-[1.5rem]">…</div>
          </div>
          <button type="button" class="br-x w-11 h-11 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 text-lg" aria-label="Đóng" title="Đóng (Esc)">✕</button>
        </div>
        <div class="br-mouth hidden flex items-center justify-center gap-2" title="Khẩu hình: nhìn thẳng · mặt cắt lưỡi">
          <span class="br-front block w-24 h-[5.5rem]"></span><span class="br-side block w-24 h-[5.5rem]"></span>
        </div>
        <div class="br-phones hidden flex flex-wrap justify-center gap-1.5"></div>
        <div class="flex gap-2">
          <button type="button" class="br-play flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm motion-safe:active:scale-95">▶ Nghe</button>
          <button type="button" class="br-slow px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm motion-safe:active:scale-95" title="Nghe chậm" aria-label="Nghe chậm">🐢</button>
        </div>
        <div class="br-links flex flex-wrap gap-2 empty:hidden"></div>
      </div>`;
    document.body.appendChild(sheet);
    document.addEventListener('keydown', onKey);
    const $ = s => sheet && sheet.querySelector(s);
    sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
    $('.br-x').onclick = () => closeSheet();
    try { $('.br-play').focus({ preventScroll: true }); } catch (e) { /* noop */ } // đưa tiêu điểm vào hộp
    if (window.MotionFx && typeof window.MotionFx.animIn === 'function') { try { window.MotionFx.animIn($('.br-card')); } catch (e) { /* noop */ } }

    const me = sheet;
    const ipa = await ipaOf(word);
    if (sheet !== me) return;
    $('.br-ipa').textContent = ipa || 'Chưa có IPA cho từ này';
    if (!ipa) $('.br-ipa').className = 'br-ipa text-xs text-slate-400 min-h-[1.5rem]';

    // Khẩu hình chạy theo chuỗi âm của IPA (rig vendor/flashcard/ipa-mouth.js)
    let rig = null, phones = [];
    if (ipa && IM && typeof IM.mount === 'function' && typeof IM.split === 'function') {
      phones = IM.split(ipa).filter(p => IM.PHON[p] && p !== 'rest');
      if (phones.length) {
        $('.br-mouth').classList.remove('hidden');
        try {
          rig = IM.mount($('.br-front'), $('.br-side'));
          rig.front.style.cssText = rig.side.style.cssText = 'width:100%;height:100%;display:block';
          rig.set(IM.PHON.rest);
        } catch (e) { rig = null; $('.br-mouth').classList.add('hidden'); }
        if (rig) {
          const box = $('.br-phones');
          box.classList.remove('hidden');
          box.innerHTML = phones.map((p, i) => `<button type="button" data-i="${i}" class="min-w-11 min-h-11 px-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-mono text-sm hover:bg-emerald-100 dark:hover:bg-emerald-900/50" title="${esc((IM.KW && IM.KW[p]) ? 'Âm /' + p + '/ · như ' + IM.KW[p] : 'Âm /' + p + '/')}">${esc(p)}</button>`).join('');
          box.querySelectorAll('button').forEach(b => {
            b.onclick = () => { mouthSeq++; const p = phones[+b.dataset.i]; reduce() ? rig.set(IM.PHON[IM.GLIDE[p] ? IM.GLIDE[p][1] : p]) : rig.say(p, 260); practiced(); };
          });
        }
      }
    }
    $('.br-play').onclick = () => { sayWord(word, false); animateMouth(rig, phones); practiced(); };
    $('.br-slow').onclick = () => { sayWord(word, true); animateMouth(rig, phones); practiced(); };

    // Nút "Luyện cặp âm" khi từ có trong hồ sơ cặp dễ nhầm (bản web: hiện sau khi mở khoá)
    confGroupOf(word).then(g => {
      if (!g || sheet !== me) return;
      const links = $('.br-links');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'flex-1 py-2.5 rounded-2xl border-2 border-violet-300 dark:border-violet-800 text-violet-700 dark:text-violet-300 font-bold text-sm';
      b.textContent = '👂 Luyện cặp âm';
      b.title = g.title || 'Âm dễ nhầm';
      b.onclick = () => {
        const CM = window.ConfusionMode, A = window.App;
        if (!A || typeof A.showScreen !== 'function') return;
        if (CM && g.id) CM.selected = new Set([g.id]);
        practiced();
        closeSheet();
        A.showScreen('scr-confuse');
      };
      links.appendChild(b);
    });
  }

  function route() {
    const w = wordFromHash();
    if (w) openSay(w);
    else if (sheet) closeSheet(true);
  }

  // Link trong mỗi dòng Sổ lỗi (hook ở app.js renderMistakes). Chỉ với một từ / cụm ngắn tiếng Anh.
  function mistakeLinks(word) {
    const w = cleanWord(word);
    if (!isWord(w)) return '';
    const enc = encodeURIComponent(w.toLowerCase());
    return `<span class="inline-flex items-center shrink-0">
      <a href="#say?w=${enc}" class="grid place-items-center w-11 h-11 rounded-xl text-emerald-700 dark:text-emerald-300 hover:bg-slate-100 dark:hover:bg-slate-800" title="Nghe, IPA, khẩu hình" aria-label="Nghe cách đọc ${esc(w)}"><svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.540 8.460a5 5 0 0 1 0 7.070"/></svg></a>
      <a href="${FC_URL}${enc}" target="_blank" rel="noopener" class="grid place-items-center h-11 px-2 rounded-xl text-sm font-semibold text-sky-700 dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800" title="Mở nghĩa bên Flashcard" aria-label="Nghĩa của ${esc(w)} bên Flashcard">Nghĩa</a>
    </span>`;
  }

  // ---------- C24: gương giọng (sóng + cao độ) ----------
  let mirror = null; // { stream, ctx, raf, timer, ui }

  // mirrorSeq: mỗi lần bắt đầu/dừng +1 → lời xin micro đang chờ (getUserMedia chưa xong) tự huỷ khi trả về
  let mirrorSeq = 0, pendingUi = null;
  const shown = (el) => !!(el && el.isConnected && el.offsetParent !== null); // màn bị ẩn (.hidden) → offsetParent null
  function resetBtn(ui, msg) {
    if (!ui || !ui.btn || !ui.btn.isConnected) return;
    ui.btn.textContent = '〰 Soi giọng';
    ui.btn.setAttribute('aria-pressed', 'false');
    ui.btn.removeAttribute('aria-busy');
    if (msg != null) ui.status.textContent = msg;
  }
  function stopMirror(msg) {
    mirrorSeq++;
    if (pendingUi) { const u = pendingUi; pendingUi = null; resetBtn(u, msg); }
    const m = mirror;
    if (!m) return;
    mirror = null;
    cancelAnimationFrame(m.raf);
    clearTimeout(m.timer);
    try { m.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* noop */ }
    try { m.ctx.close(); } catch (e) { /* noop */ }
    resetBtn(m.ui, msg);
  }

  // Tự tương quan chuẩn hoá trên khung thời gian → Hz trong [60, 400] hoặc null (lặng / không rõ cao độ)
  function detectPitch(buf, sr) {
    const n = buf.length;
    let rms = 0;
    for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / n);
    if (rms < 0.01) return null;
    const minLag = Math.floor(sr / 400), maxLag = Math.min(Math.floor(sr / 60), n - 64);
    const len = n - maxLag;
    let e0 = 0;
    for (let i = 0; i < len; i++) e0 += buf[i] * buf[i];
    let best = -1, bestLag = 0, prev = 1, rising = false;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let c = 0, e1 = 0;
      for (let i = 0; i < len; i++) { c += buf[i] * buf[i + lag]; e1 += buf[i + lag] * buf[i + lag]; }
      const r = c / (Math.sqrt(e0 * e1) || 1);
      if (r > prev) rising = true;
      if (rising && r > best) { best = r; bestLag = lag; }
      prev = r;
    }
    return best > 0.6 && bestLag ? sr / bestLag : null;
  }

  function mountMirror(host, root) {
    if (!host || host.querySelector('.br-mirror')) return;
    const wrap = document.createElement('div');
    wrap.className = 'br-mirror space-y-2 pt-1';
    wrap.innerHTML = `
      <div class="flex items-center gap-2">
        <button type="button" class="br-mbtn px-3 min-h-11 rounded-xl border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-bold motion-safe:active:scale-95" aria-pressed="false"
          title="Xem sóng và cao độ giọng bạn trong 15 giây. Âm thanh chỉ xử lý trên máy, không ghi, không gửi đi.">〰 Soi giọng</button>
        <span class="br-mstatus text-xs text-slate-500" aria-live="polite"></span>
      </div>
      <canvas class="br-mcanvas hidden w-full h-28 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800" aria-label="Sóng âm và đường cao độ giọng bạn"></canvas>`;
    host.appendChild(wrap);
    const ui = { btn: wrap.querySelector('.br-mbtn'), status: wrap.querySelector('.br-mstatus'), canvas: wrap.querySelector('.br-mcanvas') };
    ui.btn.onclick = () => {
      if ((mirror && mirror.ui === ui) || pendingUi === ui) { stopMirror(''); return; } // bấm lần 2 khi đang xin micro = huỷ
      startMirror(ui);
    };
    // Nhận giọng nói của game cần micro → nhường micro (iOS chỉ cho 1 nơi dùng)
    if (root && !root._brMirrorBound) {
      root._brMirrorBound = true;
      root.addEventListener('click', e => { if (e.target.closest && e.target.closest('.sh-rec, .sh-dual, .sh-skip, .sh-next')) stopMirror(''); }, true);
    }
  }

  async function startMirror(ui) {
    stopMirror();
    const AC = window.AudioContext || window.webkitAudioContext;
    const md = navigator.mediaDevices;
    if (!AC || !md || typeof md.getUserMedia !== 'function') {
      ui.status.textContent = 'Trình duyệt này chưa cho soi giọng.';
      return;
    }
    let ctx;
    try { ctx = new AC(); } catch (e) { ui.status.textContent = 'Trình duyệt này chưa cho soi giọng.'; return; }
    const my = ++mirrorSeq;
    pendingUi = ui;
    ui.btn.textContent = '■ Dừng';
    ui.btn.setAttribute('aria-busy', 'true');
    ui.status.textContent = 'Đang mở micro…';
    let stream;
    try {
      stream = await md.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      try { ctx.close(); } catch (x) { /* noop */ }
      if (my !== mirrorSeq) return; // đã bị huỷ / có lần bấm mới
      pendingUi = null;
      const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      resetBtn(ui, denied ? 'Chưa được dùng micro (cho phép trong cài đặt trình duyệt).' : 'Không mở được micro.');
      return;
    }
    // Huỷ trong lúc chờ (bấm lại, rời màn Shadow, ghi âm) → trả micro ngay, không để rò
    const bail = () => {
      stream.getTracks().forEach(t => t.stop());
      try { ctx.close(); } catch (x) { /* noop */ }
      if (my === mirrorSeq) { pendingUi = null; resetBtn(ui, ''); }
    };
    if (my !== mirrorSeq || !shown(ui.btn)) { bail(); return; }
    try { await ctx.resume(); } catch (e) { /* noop */ }
    if (my !== mirrorSeq || !shown(ui.btn)) { bail(); return; }
    pendingUi = null;
    ui.btn.removeAttribute('aria-busy');
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 2048;
    src.connect(an); // không nối ra loa → không vọng tiếng
    const buf = new Float32Array(an.fftSize);
    const cv = ui.canvas;
    cv.classList.remove('hidden');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(200, cv.clientWidth), H = Math.max(80, cv.clientHeight);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dark = document.documentElement.classList.contains('dark');
    const colWave = dark ? '#38bdf8' : '#0284c7', colPitch = dark ? '#fbbf24' : '#d97706', colGrid = dark ? '#1e293b' : '#e2e8f0';
    const waveH = H * 0.4, pTop = waveH + 6, pH = H - pTop - 4;
    const lo = Math.log(60), hi = Math.log(400);
    const yOf = hz => pTop + pH * (1 - (Math.log(hz) - lo) / (hi - lo));
    const pts = []; // [t (0..1), hz|null]
    const t0 = performance.now();
    const slow = reduce();
    let frame = 0;
    const m = { stream, ctx, raf: 0, timer: 0, ui };
    mirror = m;
    ui.btn.textContent = '■ Dừng';
    ui.btn.setAttribute('aria-pressed', 'true');
    ui.status.textContent = 'Nói câu mẫu…';
    m.timer = setTimeout(() => { if (mirror === m) stopMirror('Xong 15 giây.'); }, MIRROR_MS);

    const draw = () => {
      if (mirror !== m) return;
      if (!shown(cv) || document.hidden) { stopMirror(''); return; }
      m.raf = requestAnimationFrame(draw);
      frame++;
      if (slow && frame % 6) return; // giảm chuyển động: ~10 khung/giây
      an.getFloatTimeDomainData(buf);
      const t = Math.min(1, (performance.now() - t0) / MIRROR_MS);
      if (frame % 2 === 0 || slow) pts.push([t, detectPitch(buf, ctx.sampleRate)]);
      g.clearRect(0, 0, W, H);
      // lưới cao độ 100 / 200 Hz
      g.strokeStyle = colGrid; g.lineWidth = 1;
      [100, 200].forEach(hz => { const y = yOf(hz); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); });
      // sóng hiện tại
      g.strokeStyle = colWave; g.lineWidth = 1.5; g.beginPath();
      const step = buf.length / W;
      for (let x = 0; x < W; x++) {
        const v = buf[Math.floor(x * step)] || 0;
        const y = waveH / 2 - Math.max(-1, Math.min(1, v * 2.5)) * (waveH / 2 - 2);
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
      // đường cao độ theo thời gian (đứt đoạn ở chỗ lặng / phụ âm vô thanh)
      g.strokeStyle = colPitch; g.lineWidth = 2.5; g.lineJoin = 'round'; g.beginPath();
      let pen = false;
      for (const [pt, hz] of pts) {
        if (!hz) { pen = false; continue; }
        const x = pt * W, y = yOf(hz);
        pen ? g.lineTo(x, y) : g.moveTo(x, y);
        pen = true;
      }
      g.stroke();
      // vạch thời gian
      g.fillStyle = colGrid; g.fillRect(t * W, pTop, 1.5, pH);
    };
    m.raf = requestAnimationFrame(draw);
  }

  // ---------- Khởi động ----------
  window.addEventListener('hashchange', route);
  window.addEventListener('pagehide', () => stopMirror());
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopMirror(''); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(route, 0));
  else setTimeout(route, 0);

  window.Bridge = { openSay, closeSay: closeSheet, mistakeLinks, mountMirror, stopMirror, detectPitch, ipaOf };
})();
