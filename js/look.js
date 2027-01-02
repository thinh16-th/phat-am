// app/js/look.js — Lớp hình "Sân khấu âm thanh" (2027-01-02 [claude]). Nạp cuối; đi kèm assets/look/look.css.
// Chỉ lo phần nhìn: sóng vẽ theo phiên âm của từ, khẩu hình trên sân khấu, cảnh động ở Luyện âm, hình chương, kệ hũ,
// đồng hồ sóng khi trả lời. Không đụng chấm điểm, không ghi localStorage.
// Màn nào cần hình thì đặt thẻ có data-lk="tên"; MutationObserver tự gắn (không phải gọi tay).
// Mọi hình động dùng chung một vòng requestAnimationFrame, dừng khi khuất, khi ẩn tab, và khi bật giảm chuyển động.
(function () {
  'use strict';
  const mqR = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduce = () => mqR.matches;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const rnd = i => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }; // ngẫu nhiên cố định theo vị trí: sóng của một từ luôn như nhau

  // ---------- 1. Vòng vẽ chung ----------
  const items = new Set();
  let raf = 0;
  const io = new IntersectionObserver(es => { es.forEach(e => { const it = e.target._lk; if (it) it.on = e.isIntersecting; }); kick(); }, { rootMargin: '20px' });
  const ro = new ResizeObserver(es => es.forEach(e => { const it = e.target._lk; if (it) { size(it); paint(it, performance.now()); } }));
  function size(it) {
    it.w = it.el.clientWidth; it.h = it.el.clientHeight;
    if (!it.c || !it.w) return;
    const d = Math.min(2, window.devicePixelRatio || 1);
    it.el.width = Math.round(it.w * d); it.el.height = Math.round(it.h * d);
    it.c.setTransform(d, 0, 0, d, 0, 0);
    if (it.fit) it.fit();
  }
  function paint(it, t) { if (!it.w || !it.h) return; if (it.c) it.c.clearRect(0, 0, it.w, it.h); it.at = t; it.draw(it, t); }
  function add(el, draw, extra) {
    const it = Object.assign({ el, c: el.getContext ? el.getContext('2d') : null, draw, on: false, busy: false, at: 0, w: 0, h: 0, t0: performance.now() }, extra);
    el._lk = it; items.add(it); io.observe(el); ro.observe(el);
    return it;
  }
  function loop(t) {
    raf = 0;
    if (document.hidden) return;
    let live = false;
    items.forEach(it => {
      if (!it.el.isConnected) { items.delete(it); io.unobserve(it.el); ro.unobserve(it.el); return; }
      if (!it.on) return;
      if (reduce() && !it.busy) return;
      live = true;
      if (it.busy || t - it.at > 32) paint(it, t);
    });
    if (live) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && !document.hidden) raf = requestAnimationFrame(loop); }
  document.addEventListener('visibilitychange', kick);
  const css = (el, name) => getComputedStyle(el).getPropertyValue(name).trim() || '#BFF3DC';
  // Đổi sáng/tối hoặc đổi đồ trang trí: đọc lại màu
  new MutationObserver(() => items.forEach(it => { it.col = null; paint(it, performance.now()); })).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  const colors = it => it.col || (it.col = { a: css(it.el, '--w1'), b: css(it.el, '--w2') });
  function bar(c, x, y, w, h, fill, alpha) {
    c.globalAlpha = alpha == null ? 1 : alpha; c.fillStyle = fill;
    c.beginPath(); c.roundRect(x, y - h / 2, w, h, w / 2); c.fill(); c.globalAlpha = 1;
  }

  // ---------- 2. Phiên âm → sóng ----------
  const PAIR2 = ['aɪ', 'aʊ', 'ɔɪ', 'eɪ', 'oʊ', 'əʊ', 'tʃ', 'dʒ'];
  const LOUD = { 'æ': 1, 'ɑ': 1, 'ɒ': 1, a: 1, 'aɪ': 1, 'aʊ': 1, 'ɔ': .95, 'ɔɪ': .95, 'ʌ': .9, 'ɛ': .86, e: .86, 'eɪ': .9, o: .9, 'oʊ': .9, 'əʊ': .9, 'ə': .5, 'ɚ': .55, 'ɪ': .74, 'ʊ': .7, i: .78, u: .72, 'ɝ': .82, 'ɜ': .82 };
  const RIG = { e: 'ɛ', 'ɜ': 'ɝ', 'ɾ': 'd', 'ɒ': 'ɑ', 'əʊ': 'oʊ', g: 'ɡ', 'ɹ': 'r', o: 'oʊ' };
  const kind = s => LOUD[s] ? 'v' : /^[mnŋlrwjɹ]$/.test(s) ? 'n' : /^[fvθðszʃʒh]$/.test(s) ? 'f' : 's';
  /** Tách phiên âm thành âm: s = ký hiệu như trong bài, k = khoá khẩu hình, t = loại, st = có nhấn. */
  function tokens(ipa) {
    const out = [], s = String(ipa || ''); let st = 0;
    for (let i = 0; i < s.length;) {
      const ch = s[i], two = PAIR2.find(x => s.startsWith(x, i));
      if (ch === 'ˈ') { st = 1; i++; continue; }
      if (ch === 'ː') { if (out.length) { out[out.length - 1].s += 'ː'; out[out.length - 1].long = 1; } i++; continue; }
      if (!two && !/[a-zæðŋɑɒɔəɚɛɜɝɡɪɹɾʃʊʌʒθ]/.test(ch)) { if (ch === ' ' && out.length) out.push({ s: '', t: 'gap' }); i++; continue; }
      const sym = two || ch, t = kind(sym);
      out.push({ s: sym, k: RIG[sym] || sym, t, st: t === 'v' ? st : 0 }); if (t === 'v') st = 0;
      i += sym.length;
    }
    const v = out.filter(x => x.t === 'v');
    if (v.length && !v.some(x => x.st)) v[0].st = 1;
    out.forEach(x => { x.w = x.t === 'v' ? (/^.[ɪʊ]$/.test(x.k) ? 8 : x.long ? 7 : x.s === 'ə' ? 3.5 : 5) : x.t === 'n' ? 3.4 : x.t === 'f' ? 4 : x.t === 'gap' ? 2 : x.k.length > 1 ? 4 : 2.6; });
    return out;
  }
  /** Câu không có phiên âm: lấy dáng sóng theo chữ cái (nguyên âm cao, phụ âm thấp, dấu cách là chỗ nghỉ). */
  function letters(text) {
    const words = String(text).toLowerCase().split(/\s+/), out = [];
    words.forEach((w, i) => {
      if (i) out.push({ s: '', t: 'gap', w: 2 });
      const big = w.replace(/[^a-z]/g, '').length > 3;
      for (const m of w.matchAll(/[aeiouy]+|[^aeiouy\W]/g)) { const v = /[aeiouy]/.test(m[0]); out.push({ s: '', k: v ? 'ʌ' : 'rest', t: v ? 'v' : kind(m[0]), st: v && big ? 1 : 0, w: v ? 4 : 2 }); }
    });
    return out;
  }
  /** Chia n vạch theo độ dài từng âm → [{a: cao 0..1, hot: nguyên âm nhấn, i: âm thứ mấy}] */
  function shape(toks, n) {
    const W = toks.reduce((a, x) => a + x.w, 0), pad = W * .07, all = W + pad * 2, many = toks.filter(x => x.t === 'v').length > 1, out = [];
    let i = 0, acc = pad;
    for (let b = 0; b < n; b++) {
      const p = (b + .5) / n * all;
      while (i < toks.length && p > acc + toks[i].w) { acc += toks[i].w; i++; }
      const x = p < pad ? null : toks[i];
      if (!x || x.t === 'gap') { out.push({ a: .04, hot: 0, i: -1 }); continue; }
      const u = (p - acc) / x.w; let a;
      if (x.t === 'v') { const s = String(x.k); a = (LOUD[s] || .85) * (.66 + .34 * Math.sin(Math.PI * clamp(u, 0, 1))) * (s.length > 1 ? 1.06 - .38 * u : 1) * (many && !x.st ? .66 : 1); }
      else if (x.t === 'n') a = .36 + .08 * Math.sin(u * 6);
      else if (x.t === 'f') a = .2 + .22 * rnd(b + 3);
      else a = u < .42 ? .05 : .58 * (1.35 - u);
      out.push({ a: clamp(a * (.9 + .2 * rnd(b)), .04, 1), hot: x.t === 'v' && x.st ? 1 : 0, i });
    }
    return out;
  }
  const STEP = w => (w < 260 ? 7 : w < 420 ? 8 : 10);

  // ---------- 3. Sân khấu bài kế tiếp ----------
  const models = {};
  function model(id) {
    if (models[id]) return models[id];
    const pick = d => {
      const ex = (d.steps || []).filter(s => s.type === 'theory').flatMap(s => s.examples || []).concat((d.cards || []));
      const a = ex.find(e => e && e.w && e.w.length <= 14 && /[a-zæɑɔəɛɪʊʌ]/.test(e.ipa || ''));
      if (a) return { text: a.w, ipa: a.ipa, toks: tokens(a.ipa), rig: true };
      const cut = s => String(s || '').split(/\s[—→/]\s?/)[0].trim();
      const b = ex.map(e => cut(e && e.w)).filter(Boolean).sort((x, y) => x.length - y.length)[0];
      return b ? { text: b, ipa: '', toks: letters(b), rig: false } : null;
    };
    return (models[id] = window.LessonPlayer.fetchLesson(id).then(pick).catch(() => null));
  }
  function drawWord(it, t) {
    const c = it.c, col = colors(it), mid = it.h / 2, H = it.h * .94, n = it.bars.length, st = it.w / n, bw = Math.max(3, st * .58);
    const p = it.busy ? (t - it.p0) / it.dur : -1;
    it.hv += ((it.hover ? 1 : 0) - it.hv) * .12;
    const still = reduce(), amp = .05 + .1 * it.hv;
    for (let i = 0; i < n; i++) {
      const b = it.bars[i], x = (i + .5) / n;
      let a = b.a * (still ? 1 : 1 + amp * Math.sin(t * (.0016 + .003 * it.hv) + i * .42)), al = 1;
      if (p >= 0) { const d = (x - p) * 9; if (!still) a = b.a * (.62 + .5 * Math.exp(-d * d)) + .1 * Math.exp(-d * d * 2); al = x <= p + .01 ? 1 : .42; }
      bar(c, i * st + (st - bw) / 2, mid, bw, Math.max(bw, Math.min(1, a) * H), b.hot ? col.b : col.a, al);
    }
    if (p >= 0) {
      const b = it.bars[clamp(Math.floor(p * n), 0, n - 1)];
      if (b && b.i !== it.cur) { it.cur = b.i; if (it.onTok) it.onTok(b.i); }
      if (p >= 1) { it.busy = false; it.cur = -1; if (it.onTok) it.onTok(-1); }
    }
  }
  /** Gắn sóng của một từ vào canvas; trả về {play} */
  function wordWave(cv, toks) {
    const it = add(cv, drawWord, { bars: [], hv: 0, hover: false, cur: -1, fit() { this.bars = shape(toks, Math.max(12, Math.round(this.w / STEP(this.w)))); } });
    it.play = () => { it.p0 = performance.now(); it.dur = clamp(toks.reduce((a, x) => a + x.w, 0) * 46, 620, 3600); it.busy = true; it.cur = -1; kick(); };
    return it;
  }
  const PHON = () => (window.IPAMouth || {}).PHON || {};
  const endShape = k => { const g = (window.IPAMouth.GLIDE || {})[k]; return PHON()[g ? g[0] : k] || PHON().rest; };
  function rigIn(front, side) {
    const r = window.IPAMouth.mount(front, side || document.createElement('div'));
    r.front.style.cssText = r.side.style.cssText = 'width:100%;height:100%;display:block';
    return r;
  }
  const MIC = '<span class="lk-i i-volume" aria-hidden="true"></span>';

  async function mountStage(sec) {
    const m = await model(sec.dataset.lesson);
    if (!sec.isConnected || !m || !m.toks.length) return;
    const tr = sec.querySelector('.lk-track'), face = sec.querySelector('.lk-face');
    tr.querySelector('.lk-word').innerHTML = `<b>${esc(m.text)}</b>${m.ipa ? `<i>${esc(m.ipa)}</i>` : ''}`;
    tr.setAttribute('aria-label', 'Nghe: ' + m.text);
    tr.title = m.text; tr.disabled = false;
    const W = m.toks.reduce((a, x) => a + x.w, 0), all = W * 1.14, lab = tr.querySelector('.lk-sounds');
    if (m.rig && m.toks.filter(x => x.s).length <= 11) {
      let p = W * .07; lab.innerHTML = m.toks.map(x => { const at = (p + x.w / 2) / all * 100; p += x.w; return `<span class="${x.st ? 'hot' : ''}" style="left:${at.toFixed(1)}%">${esc(x.s)}</span>`; }).join('');
    } else tr.classList.add('no-lab');
    const it = wordWave(tr.querySelector('canvas'), m.toks), spans = lab.children;
    let rig = null; const main = (m.toks.find(x => x.st) || m.toks[0]).k;
    if (m.rig && face && !face.dataset.keep && window.IPAMouth) {
      face.innerHTML = '<span class="lk-front"></span><span class="lk-side"></span>';
      rig = rigIn(face.children[0], face.children[1]); rig.set(endShape(main));
    }
    it.onTok = i => {
      for (let j = 0; j < spans.length; j++) spans[j].classList.toggle('on', j === i);
      if (!rig) return;
      if (i >= 0) { if (reduce()) rig.set(endShape(m.toks[i].k)); else rig.say(PHON()[m.toks[i].k] ? m.toks[i].k : 'rest', 110); }
      else setTimeout(() => { if (!it.busy && rig.front.isConnected) rig.to(endShape(main), reduce() ? 0 : 260); }, 260);
    };
    const play = () => { window.FlashcardTTS.speak(m.text); it.play(); };
    tr.addEventListener('click', play);
    if (rig) face.addEventListener('click', play);
    tr.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') it.hover = true; });
    tr.addEventListener('pointerleave', () => { it.hover = false; });
    window.FlashcardTTS.prefetch([m.text]);
  }

  // ---------- 4. Âm hôm nay: một cặp dễ nhầm, đổi theo ngày ----------
  let confP = null;
  function dayPair() {
    confP = confP || fetch('./content/confusables.json').then(r => r.json()).then(d => (d.groups || []).map(g => {
      const ps = (g.pairs || []).map(([a, b]) => {
        if (!a || !b || !a.ipa || !b.ipa) return null;
        const x = tokens(a.ipa), y = tokens(b.ipa), df = x.map((v, i) => i).filter(i => y[i] && x[i].s !== y[i].s);
        if (x.length !== y.length || df.length !== 1) return null;
        const p = x[df[0]], q = y[df[0]];
        return PHON()[p.k] && PHON()[q.k] && p.k !== q.k ? { a, b, p, q } : null;
      }).filter(Boolean);
      return ps.length ? { id: g.id, ps } : null;
    }).filter(Boolean)).catch(() => []);
    return confP.then(gs => {
      if (!gs.length) return null;
      const [y, mo, d] = window.Progress.today().split('-').map(Number), n = Math.floor(Date.UTC(y, mo - 1, d) / 864e5), g = gs[n % gs.length];
      return Object.assign({ gid: g.id }, g.ps[Math.floor(n / gs.length) % g.ps.length]);
    });
  }
  async function mountPair(sec) {
    const d = await dayPair();
    if (!sec.isConnected) return;
    if (!d) { sec.remove(); return; }
    const side = (w, s) => `<button type="button" class="lk-half" aria-label="Nghe: ${esc(w.w)}"><span class="lk-half-m"></span><span class="lk-half-s">/${esc(s.s)}/</span><span class="lk-half-w"><b>${esc(w.w)}</b>${MIC}</span></button>`;
    sec.querySelector('.lk-halves').innerHTML = side(d.a, d.p) + side(d.b, d.q);
    [[d.a, d.p], [d.b, d.q]].forEach(([w, s], i) => {
      const b = sec.querySelectorAll('.lk-half')[i], r = rigIn(b.firstElementChild); r.set(endShape(s.k));
      b.addEventListener('click', () => {
        window.FlashcardTTS.speak(w.tts || w.w);
        if (!reduce()) { r.set(PHON().rest); r.say(s.k, 260); }
      });
    });
    const go = sec.querySelector('.btn-sub'); go.disabled = false;
    go.addEventListener('click', () => window.ConfusionMode.openGroup(d.gid));
    window.FlashcardTTS.prefetch([d.a.w, d.b.w]);
  }

  // ---------- 5. Hình từng chương (khung 120 × 72), vẽ đúng nội dung chương ----------
  const K = 'stroke="var(--ik)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';
  const T = (x, y, s, fs, fill, ex) => `<text x="${x}" y="${y}" font-size="${fs}" font-weight="800" text-anchor="middle" fill="${fill || 'var(--ik)'}" ${ex || ''}>${s}</text>`;
  const G03 = './vendor/flashcard/assets/words/'; // bộ icon có sẵn của app (Fluent Emoji + G03)
  const pic = (f, cls) => `<img src="${G03}${f}.png" alt="" class="${cls || ''}">`;
  let sagittal = '';
  /** Mặt cắt bộ máy phát âm, lấy từ rig khẩu hình thật (âm /æ/). */
  function head() {
    if (!sagittal && window.IPAMouth) { const r = window.IPAMouth.mount(document.createElement('div'), document.createElement('div')); r.set(PHON()['æ']); r.side.setAttribute('x', 20); r.side.setAttribute('y', 0); r.side.setAttribute('width', 80); r.side.setAttribute('height', 72); sagittal = r.side.outerHTML; }
    return sagittal;
  }
  const ART = {
    0: () => head(),
    // TH: đầu lưỡi giữa hai hàm răng
    1: () => T(28, 46, 'th', 30) + `<path d="M64 42c8-9 26-10 40-5 5 2 5 8 0 9-14 4-32 4-40-4z" fill="#FF9EAA" ${K}/><path d="M62 16h11v15q-5.500 4-11 0zM75 16h11v16q-5.500 4-11 0zM88 16h11v14q-5.500 4-11 0z" fill="#fff" ${K}/><path d="M64 60v-8q5-4 10 0v8zM76 60v-8q5-4 10 0v8zM88 60v-8q5-4 10 0v8z" fill="#fff" ${K}/>`,
    // e câm cuối từ kéo a đọc thành /eɪ/
    2: () => T(24, 58, 'm', 27) + `<rect x="36" y="35" width="23" height="29" rx="7" fill="#FFD34E" ${K}/>` + T(47.500, 57, 'a', 27, '#063D2D') + T(70, 58, 'k', 27) + T(91, 58, 'e', 27, 'var(--ik)', 'opacity=".45"') + `<path d="M91 34C86 10 54 8 48.500 26" fill="none" ${K}/><path d="M42 20l6 8 8-5" fill="none" ${K}/>`,
    // ba âm tiết, âm giữa nhấn
    3: () => `<rect x="14" y="38" width="26" height="20" rx="7" fill="var(--a1)" ${K}/><rect x="46" y="14" width="30" height="44" rx="8" fill="#FFD34E" ${K}/><rect x="82" y="38" width="26" height="20" rx="7" fill="var(--a1)" ${K}/><path d="M39 10l-3 14" fill="none" stroke="var(--ik)" stroke-width="5" stroke-linecap="round"/>`,
    // gốc từ + đuôi
    4: () => `<path d="M10 22h56v9a7 7 0 1 1 0 12v9H10z" fill="var(--a1)" ${K}/><path d="M70 22h40v30H70v-6a9.500 9.500 0 0 0 0-18z" fill="#FFD34E" ${K}/>` + T(37, 45, 'stop', 20) + T(94, 45, 'ed', 20, '#063D2D'),
    // t đổi thành âm vỗ ɾ
    5: () => `<circle cx="30" cy="38" r="20" fill="var(--a1)" ${K}/><circle cx="90" cy="38" r="20" fill="#FFD34E" ${K}/>` + T(30, 47, 't', 27) + T(90, 46, 'ɾ', 27, '#063D2D') + `<path d="M17 51L43 25" fill="none" stroke="#D6453D" stroke-width="4" stroke-linecap="round"/><path d="M50 22q10-10 20 0M71 13v10h-10" fill="none" ${K}/>`,
    // phụ âm cuối nối sang nguyên âm đầu
    6: () => `<rect x="8" y="18" width="38" height="28" rx="8" fill="var(--a1)" ${K}/><rect x="56" y="18" width="56" height="28" rx="8" fill="var(--a1)" ${K}/>` + T(27, 39, 'an', 19) + T(84, 39, 'apple', 19) + `<path d="M35 52q17 16 33 0" fill="none" stroke="var(--hot)" stroke-width="5" stroke-linecap="round"/>`,
    // xuống giọng, lên giọng
    7: () => `<path d="M10 26c10-14 20-12 26 4 4 10 8 14 14 14M70 46c8 4 14 2 20-10 4-9 9-16 17-20" fill="none" stroke="var(--hot)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M43 50l9-5-5-9M98 15l11-1 0 11" fill="none" stroke="var(--hot)" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/><g fill="var(--ik)"><circle cx="14" cy="62" r="3"/><circle cx="28" cy="62" r="5"/><circle cx="42" cy="62" r="3"/><circle cx="74" cy="62" r="3"/><circle cx="88" cy="62" r="3"/><circle cx="103" cy="62" r="5"/></g>`,
    errors: () => `<g fill="var(--a1)" ${K}><rect x="12" y="32" width="9" height="10" rx="4.500"/><rect x="26" y="24" width="9" height="26" rx="4.500"/><rect x="40" y="33" width="9" height="8" rx="4"/></g><path d="M56 37h12M63 31l6 6-6 6" fill="none" ${K}/><g fill="#FFD34E" ${K}><rect x="77" y="28" width="9" height="18" rx="4.500"/><rect x="91" y="12" width="9" height="50" rx="4.500"/><rect x="105" y="26" width="9" height="22" rx="4.500"/></g>`,
    grammar: () => `<rect x="8" y="24" width="30" height="26" rx="7" fill="var(--a1)" ${K}/><rect x="45" y="24" width="30" height="26" rx="7" fill="#FFD34E" ${K}/><rect x="82" y="24" width="30" height="26" rx="7" fill="var(--a1)" ${K}/>` + T(23, 43, 'S', 17) + T(60, 43, 'V', 17, '#063D2D') + T(97, 43, 'O', 17),
    read: () => pic('things/document'), listen: () => pic('body/ear'), speak: () => pic('things/microphone')
  };
  const art = u => { const a = (ART[u.id] || ART[u.track] || ART[0])(); return `<span class="lk-art" data-bg="${u.id % 4}">${a.startsWith('<img') ? a : `<svg viewBox="0 0 120 72" aria-hidden="true">${a}</svg>`}</span>`; };

  // ---------- 6. Bản đồ 8 chương trên đường sóng ----------
  const short = t => String(t).replace(/^Chương \d+\s*[—–-]\s*/, '').replace(/\s*\(.*\)$/, '');
  function mapHtml() {
    const C = window.App.getCourse(); if (!C) return '';
    const us = C.units.filter(u => (u.track || 'pron') === 'pron'), next = window.App.nextLesson(), n = us.length;
    const st = us.map(u => { const ls = C.lessons.filter(l => l.unit === u.id); return { u, t: ls.length, d: ls.filter(l => window.AppStorage.isLessonCompleted(l.id)).length }; });
    const d = st.reduce((a, x) => a + x.d, 0), t = st.reduce((a, x) => a + x.t, 0);
    const y = i => (i % 2 ? 68 : 32); let path = `M0 50C25 50 25 ${y(0)} 50 ${y(0)}`;
    for (let i = 1; i < n; i++) path += `S${i * 100} ${y(i)} ${i * 100 + 50} ${y(i)}`;
    path += `S${n * 100 - 10} 50 ${n * 100} 50`;
    let k = st.findIndex(x => x.d < x.t); if (k < 0) k = n;
    const prog = k >= n ? 100 : (k + (k || st[0].d ? .5 * (st[k].d ? 1 : 0) : 0) + st[k].d / st[k].t * .5) / n * 100;
    const svg = (cls, sty) => `<svg class="${cls}" viewBox="0 0 ${n * 100} 100" preserveAspectRatio="none" aria-hidden="true" style="${sty || ''}"><path d="${path}" vector-effect="non-scaling-stroke"/></svg>`;
    return `<section class="lk-map" aria-label="Các chương phát âm">
      <div class="lk-map-h"><h2>Các chương</h2><span class="tabular-nums">${d}/${t} bài</span></div>
      <div class="lk-map-b">${svg('lk-line')}${svg('lk-line on', `clip-path:inset(-10px ${(100 - prog).toFixed(1)}% -10px 0)`)}
      <div class="lk-nodes">${st.map(({ u, t: tt, d: dd }, i) => `<button type="button" class="lk-node${dd === tt ? ' full' : ''}${next && next.unit === u.id ? ' next' : ''}" data-lk-unit="${u.id}" aria-label="Chương ${u.id}: ${esc(short(u.title))}, ${dd}/${tt} bài" title="${esc(short(u.title))}">
        ${art(u)}<span class="lk-num">${u.id}</span><span class="lk-node-t">${esc(short(u.title))}</span><span class="lk-node-n tabular-nums">${dd}/${tt}</span></button>`).join('')}</div></div></section>`;
  }
  document.addEventListener('click', e => { const b = e.target.closest('[data-lk-unit]'); if (b) window.App.openUnit(+b.dataset.lkUnit); });

  function homeHtml() {
    return `<section class="card-x lk-pair" data-lk="pair" aria-labelledby="lk-pair-h"><div class="lk-pair-h"><h2 id="lk-pair-h">Âm hôm nay</h2><button type="button" class="btn-sub" disabled>Luyện cặp này</button></div><div class="lk-halves"></div></section>` + mapHtml();
  }

  // ---------- 7. Bốn cảnh ở Luyện âm ----------
  const P04 = './vendor/flashcard/assets/p04/';
  const SCENE = {
    duo: '<canvas></canvas>', tone: '<canvas></canvas>',
    mouth: '<span class="lk-front"></span><span class="lk-side"></span>',
    mic: `<img src="${P04}an.svg" alt=""><canvas></canvas><img src="${P04}mai.svg" alt="">${pic('things/microphone', 'lk-mic')}`
  };
  const sceneHtml = n => `<span class="lk-scene" data-lk="scene" data-scene="${n}" aria-hidden="true">${SCENE[n]}</span>`;
  const A = tokens('/ʃiːp/'), B = tokens('/ʃɪp/');
  function drawDuo(it, t) { // sheep ở trên, ship ở dưới: nguyên âm dài hơn nên hai sóng lệch nhau
    const n = Math.round(it.w / 11), st = it.w / n, bw = st * .58, col = colors(it);
    if (it.n !== n) { it.n = n; it.x = shape(A, Math.round(n * .86)); it.y = shape(B, Math.round(n * .58)); }
    const off = Math.round(n * .07), sh = reduce() ? 0 : Math.sin(t * .0009) * st * 1.6;
    const pass = (t * .00028) % 1.5;
    const row = (bars, y, h, fill, dx) => bars.forEach((b, i) => { const q = ((i + .5) / n - pass) * 8; const g = reduce() ? 0 : Math.exp(-q * q); bar(it.c, (i + off) * st + dx, y, bw, Math.max(bw, b.a * h * (.8 + .24 * g)), fill, .78 + .22 * g); });
    row(it.x, it.h * .3, it.h * .5, col.a, sh); row(it.y, it.h * .74, it.h * .42, col.b, -sh);
  }
  const mixPts = (ps, u) => { // Catmull-Rom: đường cong mượt qua mọi điểm
    const x = clamp(u, 0, 1) * (ps.length - 1), i = Math.min(ps.length - 2, Math.floor(x)), k = x - i, b = ps[i], c = ps[i + 1], a = i ? ps[i - 1] : 2 * b - c, d = i + 2 < ps.length ? ps[i + 2] : 2 * c - b;
    return .5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k);
  };
  function drawTone(it, t) { // câu trần thuật xuống giọng, câu hỏi lên giọng
    const c = it.c, { w, h } = it, col = colors(it), P = [[.05, .46, [.5, .3, .16, .5, .74], [1, 1, 2, 1]], [.55, .96, [.62, .66, .74, .5, .12], [1, 2, 1, 1]]];
    const cyc = reduce() ? 1 : (t * .00022) % 1.2;
    P.forEach(([x0, x1, ys, sy], k) => {
      const X = u => (x0 + (x1 - x0) * u) * w, Y = u => mixPts(ys, u) * h * .82 + h * .02, u = clamp((cyc - k * .5) / .46, 0, 1);
      sy.forEach((s, i) => { const at = (i + .5) / sy.length; c.globalAlpha = u >= at || reduce() ? 1 : .35; c.fillStyle = col.a; c.beginPath(); c.arc(X(at), h * .92, s > 1 ? h * .05 : h * .028, 0, 7); c.fill(); });
      const line = (to, al) => { c.globalAlpha = al; c.strokeStyle = col.a; c.lineWidth = Math.max(5, h * .045); c.lineCap = c.lineJoin = 'round'; c.beginPath(); for (let i = 0; i <= 48; i++) { const q = i / 48 * to; if (i) c.lineTo(X(q), Y(q)); else c.moveTo(X(q), Y(q)); } c.stroke(); };
      line(1, .25); if (u > 0) line(u, 1);
      const e = 1, a = Math.atan2(Y(1) - Y(.93), X(1) - X(.93)), L = h * .12; c.globalAlpha = u >= .98 ? 1 : .25; c.beginPath(); c.moveTo(X(e) - L * Math.cos(a - .6), Y(e) - L * Math.sin(a - .6)); c.lineTo(X(e), Y(e)); c.lineTo(X(e) - L * Math.cos(a + .6), Y(e) - L * Math.sin(a + .6)); c.stroke();
      c.globalAlpha = 1; if (u > 0 && u < 1) { c.fillStyle = col.b; c.strokeStyle = col.a; c.lineWidth = 4; c.beginPath(); c.arc(X(u), Y(u), h * .065, 0, 7); c.fill(); c.stroke(); }
    });
  }
  const M = tokens('/rɪˈpiːt/');
  function drawMic(it, t) { // An đọc mẫu, Mai đọc lại đúng dáng sóng đó
    const n = Math.round(it.w / 11), st = it.w / n, bw = st * .58, col = colors(it), half = Math.floor(n / 2) - 1;
    if (it.n !== n) { it.n = n; it.x = shape(M, half); }
    const ph = reduce() ? 1 : (t * .00035) % 1.25;
    [0, 1].forEach(s => it.x.forEach((b, i) => { const at = (s + (i + .5) / half) / 2, on = ph >= at, q = (ph - at) * 14, g = reduce() ? 0 : Math.exp(-q * q); bar(it.c, (i + s * (half + 2)) * st, it.h * .5, bw, Math.max(bw, (on ? b.a : .05) * it.h * (.78 + .22 * g)), s ? col.b : col.a, on ? 1 : .45); }));
  }
  function mountScene(el) {
    const s = el.dataset.scene, cv = el.querySelector('canvas');
    if (s === 'duo') add(cv, drawDuo); else if (s === 'tone') add(cv, drawTone); else if (s === 'mic') add(cv, drawMic);
    else if (s === 'mouth' && window.IPAMouth) {
      const r = rigIn(el.children[0], el.children[1]), seq = ['i', 'æ', 'u', 'θ', 'ɑ', 'ʃ']; let i = 1, last = 0;
      r.set(PHON()['æ']);
      add(el, (it, t) => { if (reduce()) return; if (!last) last = t; if (t - last < 1500) return; last = t; i = (i + 1) % seq.length; r.to(PHON()[seq[i]], 380); });
    }
  }

  // ---------- 8. Kệ hũ nhớ ----------
  // Hình hũ là bộ hu_*.svg có sẵn; mực nước + thẻ bên trong được dời theo số thẻ thật của hũ.
  const HU = ['hu_1', 'hu_2', 'hu_3', 'hu_4', 'hu_5', 'hu_vang'], JN = ['Hũ 1', 'Hũ 2', 'Hũ 3', 'Hũ 4', 'Hũ 5', 'Hũ Vàng'], huP = {};
  const hu = i => (huP[i] = huP[i] || fetch(`./vendor/flashcard/assets/hu/${HU[i]}.svg`).then(r => r.text()));
  setTimeout(() => HU.forEach((_, i) => hu(i).catch(() => { delete huP[i]; })), 0);
  async function mountJar(el) {
    const i = +el.dataset.i, n = +el.dataset.n, d = new DOMParser().parseFromString(await hu(i), 'image/svg+xml').documentElement;
    const g = d.querySelector('g[clip-path]'), rect = g.querySelector('rect'), y0 = +rect.getAttribute('y');
    const to = n ? 150 - 104 * (.08 + .92 * Math.min(1, n / +el.dataset.max)) : 175;
    rect.setAttribute('height', 320);
    const inner = document.createElementNS('http://www.w3.org/2000/svg', 'g'); inner.append(...g.childNodes); g.append(inner);
    inner.setAttribute('transform', `translate(0 ${(to - y0).toFixed(1)})`);
    d.setAttribute('aria-hidden', 'true'); d.removeAttribute('width'); d.removeAttribute('height');
    el.replaceChildren(document.importNode(d, true));
  }
  function shelf(jars) {
    const n = JN.map((_, i) => jars[i + 1] || 0), max = Math.max(30, ...n);
    return `<div class="lk-shelf" data-engage-shelf>${n.map((v, i) => `<div title="${JN[i]}: ${v} thẻ"><span class="lk-jar" data-lk="jar" data-i="${i}" data-n="${v}" data-max="${max}"></span><b class="tabular-nums"><span class="sr-only">${JN[i]}: </span>${v}</b></div>`).join('')}</div>`;
  }
  const BOOK = pic('things/exam', 'lk-pic');
  const STICK = `<span class="lk-stick" aria-hidden="true">${['an', 'be_cau', 'mai'].map(x => `<span><img src="${P04}${x}.svg" alt=""></span>`).join('')}</span>`;

  // ---------- 9. Đồng hồ sóng khi trả lời + màn kết quả ----------
  const MB = [.34, .62, .42, 1, .56, .8, .38];
  function drawMeter(it, t) {
    const col = colors(it), n = MB.length, st = it.w / n, bw = st * .6, k = t - (it.mt || 0);
    MB.forEach((b, i) => {
      let a = b * .42, f = i === 3 ? col.b : col.a;
      if (it.mode === 'ok' && k < 900) a = b * (.42 + .58 * Math.abs(Math.sin(Math.min(1, k / 900) * Math.PI * 2 - i * .25)) * (1 - k / 1100) + .16);
      else if (it.mode === 'bad' && k < 1400) { a = .1; f = '#FF9A8F'; }
      else if (it.talk) a = b * (.55 + .4 * Math.sin(t * .012 + i * 1.3));
      bar(it.c, i * st + (st - bw) / 2, it.h / 2, bw, Math.max(bw, a * it.h), f);
    });
    if (k > 1400 && !it.talk && it.busy) it.busy = false;
  }
  const shake = el => { if (el.animate && !reduce()) el.animate([0, -4, 4, -3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 260, easing: 'ease-out' }); };
  const bounce = el => { if (el.animate && !reduce()) el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' }); };
  let meter = null, okN = 0;
  function mountMeter(el) { meter = add(el.querySelector('canvas'), drawMeter, { mode: '' }); meter.box = el; okN = 0; el.querySelector('b').textContent = '0'; }
  function chip() { // Âm dễ nhầm, Ôn lỗi: không có thanh bài học nên hiện thẻ nổi ngắn
    let el = document.getElementById('lk-chip');
    if (!el) { el = document.createElement('div'); el.id = 'lk-chip'; el.className = 'lk-meter'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<canvas></canvas><b></b>'; document.body.appendChild(el); el._it = add(el.firstChild, drawMeter, { mode: '' }); el._it.box = el; }
    clearTimeout(el._t); el.classList.add('show'); el._t = setTimeout(() => el.classList.remove('show'), 1100);
    return el._it;
  }
  function answer(ok) {
    const inP = document.body.classList.contains('in-player'), it = inP && meter && meter.el.isConnected ? meter : chip();
    it.mode = ok ? 'ok' : 'bad'; it.mt = performance.now(); it.busy = !reduce(); paint(it, it.mt); kick();
    const b = it.box.querySelector('b');
    if (ok) { if (inP) okN++; b.textContent = inP ? okN : '+1'; bounce(b); } else { if (!inP) b.textContent = ''; shake(it.box); }
  }
  const AG = window.AdvanceGate;
  if (AG && !AG._look) { const w = AG.wait; AG.wait = function (o) { try { if (o && !o.neutral) answer(!!o.isCorrect); } catch (e) { /* hình là phụ */ } return w.apply(this, arguments); }; AG._look = true; }
  new MutationObserver(() => { // vào bài mới thì đếm lại từ 0
    const on = document.body.classList.contains('in-player');
    if (on && !mount._p && meter) { okN = 0; meter.box.querySelector('b').textContent = '0'; meter.mode = ''; }
    mount._p = on;
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // Đang phát tiếng trong bài: đồng hồ sóng nhấp nhô theo
  const TTS = window.FlashcardTTS;
  if (TTS && !TTS._look) {
    let tm = 0;
    const talk = v => { if (!meter) return; meter.talk = v; if (v) { meter.busy = !reduce(); kick(); } };
    const sp = TTS.speak, sv = TTS.stopVoice;
    TTS.speak = function (text, o) {
      clearTimeout(tm); talk(true); tm = setTimeout(() => talk(false), 1200 + String(text || '').length * 90);
      const end = o && o.onend;
      return sp.call(this, text, Object.assign({}, o, { onend: function () { clearTimeout(tm); talk(false); if (end) return end.apply(this, arguments); } }));
    };
    TTS.stopVoice = function () { clearTimeout(tm); talk(false); return sv.apply(this, arguments); };
    TTS._look = true;
  }

  const scoreHtml = pct => `<div class="lk-score-w" data-lk="score" data-pct="${+pct || 0}" aria-hidden="true"><canvas></canvas><i></i></div>`;
  function mountScore(el) {
    const pct = +el.dataset.pct / 100;
    add(el.firstElementChild, (it, t) => {
      const n = Math.round(it.w / 11), st = it.w / n, bw = st * .58, col = colors(it), k = reduce() ? 1 : clamp((t - it.t0) / 800, 0, 1), e = (1 - Math.pow(1 - k, 3)) * pct;
      for (let i = 0; i < n; i++) { const x = (i + .5) / n, on = x <= e, a = on ? .34 + .6 * Math.abs(Math.sin(i * .55) * Math.cos(i * .21 + .6)) + (reduce() ? 0 : .05 * Math.sin(t * .003 + i * .5)) : .04; bar(it.c, i * st + (st - bw) / 2, it.h / 2, bw, Math.max(bw, a * it.h), on ? (pct >= .8 && x > e - .12 ? col.b : col.a) : col.a, on ? 1 : .4); }
    });
  }

  // ---------- 10. Tự gắn ----------
  const MOUNT = { stage: mountStage, pair: mountPair, scene: mountScene, score: mountScore, jar: mountJar, meter: mountMeter };
  function mount() { document.querySelectorAll('[data-lk]').forEach(el => { const f = MOUNT[el.dataset.lk]; el.removeAttribute('data-lk'); if (f) { try { Promise.resolve(f(el)).catch(e => console.error('[LOOK]', e)); } catch (e) { console.error('[LOOK]', e); } } }); }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });

  window.Look = { art, homeHtml, sceneHtml, shelf, scoreHtml, BOOK, STICK, MIC, tokens, shape };
  mount();
})();
