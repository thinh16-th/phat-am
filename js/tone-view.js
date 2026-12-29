// app/js/tone-view.js — Màn "Ngữ điệu & Nối âm" (#tone), nhận từ flashcard (2026-12-30 [claude])
// Luật phân tích: vendor/flashcard/tone-core.js (toneAnalyze, toneDetect; chép nguyên, KHÔNG sửa ở đây).
// Câu lấy lúc chạy từ bài học của app (shadowing, nối âm, ví dụ dài) hoặc người học tự gõ; không lưu, không chép câu ra file.
// Mỗi câu khác nhau đã đọc và chấm = 1 lượt vào shared:done unit "tone".
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COL = { cv: '#E5484D', vv: '#8E4EC6', cc: '#3E63DD', yod: '#E8590C' };
  const MOD_COL = { ed: '#D93644', s: '#177B57', flap: '#C2410C', nt: '#8E4EC6', held: '#3E63DD', link: '#D93644', assim: '#B45309', weak: '#6B7280', contr: '#0069D1' };
  const RULE = {
    ed: '<b>-ed</b> theo âm cuối của từ gốc: sau /t d/ đọc /ɪd/ (wanted); sau /p k f s ʃ tʃ θ/ đọc /t/ (helped); còn lại /d/ (played).',
    s: '<b>-s, -es</b>: sau /s z ʃ ʒ tʃ dʒ/ đọc /ɪz/ (offices); sau /p t k f θ/ đọc /s/ (reports); còn lại /z/ (plans).',
    flap: '<b>Flap T</b>: t giữa nguyên âm và âm tiết không nhấn đọc lướt /ɾ/, gần “đ” nhẹ: better, get‿it.',
    nt: '<b>NT + nguyên âm</b>: người Mỹ hay bỏ t, twenty nghe như “twenny”. Cần nghe ra, khi nói đọc đủ t vẫn đúng.',
    held: '<b>Âm chặn</b>: p b t d k g trước phụ âm thì giữ lại, không bật hơi. -st -nd -ft -nt trước phụ âm rụng t/d (next week).',
    link: '<b>Nối âm</b>: phụ âm cuối nối sang nguyên âm đầu (pick‿up); hai nguyên âm nối bằng /w/ hoặc /j/ (go‿out).',
    assim: '<b>Đồng hoá</b>: t/d + you thành /tʃ/ /dʒ/ (did you); n trước p b m thành /m/ (can buy).',
    weak: '<b>Dạng yếu</b>: to /tə/, for /fɚ/, and /ən/, can /kən/ đọc nhẹ. can\'t luôn nhấn /kænt/.',
    contr: '<b>Rút gọn</b>: I\'m, it\'s, don\'t đọc liền một khối, nhấn vào từ nội dung.'
  };
  const T = { all: null, view: null, i: 0, mod: '', ipa: false, src: 'lesson', mine: '', r: null, run: 0, rec: null, tick: 0, dict: null };
  try { T.ipa = localStorage.getItem('pa:tone-ipa') === '1'; T.mine = localStorage.getItem('pa:tone-mine') || ''; } catch (e) { /* noop */ }
  const analyze = t => window.toneAnalyze(t);
  const marksOf = r => (T.dict && r ? window.toneDetect(r, w => T.dict[w] || '') : []);
  const speak = (t, o) => window.FlashcardTTS && window.FlashcardTTS.speak(t, Object.assign({ machine: / /.test(t) }, o || {}));

  async function load() {
    const [lessons, d] = await Promise.all([window.LessonPlayer.loadLessonsWithContent(null), fetch('./content/ipa-us.json').then(r => r.json()).catch(() => null)]);
    T.dict = (d && d.w) || null;
    const seen = new Set(), out = [];
    const add = (t, vi) => {
      t = String(t || '').replace(/\s*\/\s*/g, ' ').replace(/[‿ˈˌ*`]/g, ' ').replace(/\s+/g, ' ').trim();
      const n = t.split(' ').length, k = t.toLowerCase();
      if (n < 4 || n > 14 || seen.has(k) || /[^\x20-\x7e’‘“”–—]/.test(t) || /[_→=+]/.test(t)) return;
      seen.add(k); out.push({ t, vi: vi || '' });
    };
    lessons.forEach(l => (l.steps || []).forEach(s => {
      if (s.engine === 'shadow') (s.items || []).forEach(i => add(i.text, i.vi));
      if (s.engine === 'mark_link') (s.items || []).forEach(i => add(i.tts || (i.tokens || []).join(' ')));
      (s.examples || []).forEach(e => add(e.tts || e.w, e.vi));
    }));
    // Trộn theo ngày: mỗi ngày gặp câu khác nhưng trong ngày thứ tự đứng yên
    let h = 7; const day = window.Progress.today(); for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const rnd = () => { h = (Math.imul(h, 1103515245) + 12345) >>> 0; return h / 4294967296; };
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    out.forEach(e => { e.mods = new Set(marksOf(analyze(e.t)).map(m => m.mod)); });
    T.all = out;
  }

  function shell() {
    const root = $('tone-root');
    if (root.firstChild) return;
    root.innerHTML = `<div class="space-y-3">
      <div class="flex flex-wrap gap-2">
        <div class="flex gap-1" role="radiogroup" aria-label="Nguồn câu"><button type="button" role="radio" class="btn-sub" data-tone="lesson">Câu trong bài</button><button type="button" role="radio" class="btn-sub" data-tone="mine">Tự nhập</button></div>
        <select id="tone-mod" aria-label="Luyện riêng" class="flex-1 min-w-36 min-h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold"></select>
        <button type="button" class="btn-sub" data-tone="ipa" aria-pressed="false">IPA</button>
      </div>
      <form id="tone-form" class="hidden flex gap-2" autocomplete="off"><input id="tone-input" maxlength="200" placeholder="Gõ một câu tiếng Anh" aria-label="Câu tiếng Anh" class="flex-1 min-w-0 min-h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base"><button class="btn-sub">Phân tích</button></form>
      <section class="card-x p-3 sm:p-5 space-y-2">
        <div class="tone-stage" id="tone-stage"><svg class="tone-svg" id="tone-svg" aria-hidden="true"></svg><p class="tone-text" id="tone-text" lang="en"></p></div>
        <p class="text-center text-sm text-slate-500 dark:text-slate-400" id="tone-vi"></p>
        <p class="text-center text-sm text-slate-700 dark:text-slate-200" id="tone-rule"></p>
        <p class="min-h-6 text-center text-[15px] font-semibold text-slate-800 dark:text-slate-100" id="tone-result" aria-live="polite"></p>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button type="button" class="btn-sub !min-h-12" data-tone="play">Nghe</button><button type="button" class="btn-sub !min-h-12" data-tone="slow">Nghe chậm</button>
          <button type="button" class="btn-main !px-2" data-tone="rec" id="tone-rec">Đọc và chấm</button><button type="button" class="btn-sub !min-h-12" data-tone="next" id="tone-next">Câu tiếp</button>
        </div>
        <div id="tone-self" class="hidden grid grid-cols-3 gap-2"></div>
      </section>
      <details class="set-card set-group"><summary>Cách đọc ký hiệu</summary><div class="px-4 pb-3 space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
        <p><b style="color:#D93644">Đỏ đậm</b>: nhấn chính. <b>Đậm</b>: nhấn. Nhạt: đọc lướt. Đường cong: giọng lên xuống.</p>
        <p><b style="color:${COL.cv}">‿</b> phụ âm nối nguyên âm (ɾ: t đọc lướt). <b style="color:${COL.vv}">‿</b> hai nguyên âm nối /w/ /j/.</p>
        <p><b style="color:${COL.cc}">‿</b> t/d giữ lại hoặc gộp âm. <b style="color:${COL.yod}">‿</b> t/d + you thành /tʃ/ /dʒ/. Chạm vào cung để nghe riêng.</p>
        <p>Ký hiệu do luật tạo ra, người bản xứ có thể nhấn khác khi muốn nhấn mạnh.</p></div></details></div>`;
    root.addEventListener('click', e => {
      const arc = e.target.closest('.hit');
      if (arc && T.r) { const i = +arc.dataset.i, w = T.r.words, a = $('tone-svg').querySelector(`.tone-arc[data-i="${i}"]`); if (a) { a.classList.add('flash'); setTimeout(() => a.classList.remove('flash'), 900); } speak(`${w[i].core} ${w[i + 1].core}`, { rate: 0.75 }); return; }
      const tw = e.target.closest('.tw'); if (tw && T.r) { const c = T.r.words[+tw.dataset.i].core; if (c) speak(c, { rate: 0.8 }); return; }
      const b = e.target.closest('[data-tone]'); if (!b || b.disabled) return;
      const a = b.dataset.tone;
      if (a === 'lesson' || a === 'mine') setSrc(a);
      else if (a === 'ipa') { T.ipa = !T.ipa; try { localStorage.setItem('pa:tone-ipa', T.ipa ? '1' : '0'); } catch (x) { /* noop */ } b.setAttribute('aria-pressed', String(T.ipa)); draw(); }
      else if (a === 'play') play(0.9); else if (a === 'slow') play(0.65); else if (a === 'rec') record();
      else if (a === 'next') show(T.i + 1); else if (a === 'self') count(+b.dataset.v, true);
    });
    $('tone-form').addEventListener('submit', e => { e.preventDefault(); T.mine = $('tone-input').value.replace(/\s+/g, ' ').trim(); try { localStorage.setItem('pa:tone-mine', T.mine); } catch (x) { /* noop */ } render(T.mine, ''); });
    $('tone-mod').addEventListener('change', e => { T.mod = e.target.value; T.view = null; T.i = 0; if (T.src === 'lesson') show(0); else draw(); });
    let ro = 0; new ResizeObserver(() => { cancelAnimationFrame(ro); ro = requestAnimationFrame(curves); }).observe($('tone-stage'));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(curves);
  }

  function modOptions() {
    const n = id => T.all.filter(e => e.mods.has(id)).length;
    $('tone-mod').innerHTML = `<option value="">Mọi hiện tượng</option>` + window.TONE_MODS.map(m => { const c = n(m.id); return c ? `<option value="${m.id}" ${m.id === T.mod ? 'selected' : ''}>${esc(m.vi)} (${c})</option>` : ''; }).join('');
  }
  async function open() {
    shell();
    root().querySelector('[data-tone="ipa"]').setAttribute('aria-pressed', String(T.ipa));
    if (!T.all) { $('tone-text').innerHTML = '<span class="text-base text-slate-500">Đang lấy câu trong bài…</span>'; await load(); }
    if (window.App.screen() !== 'scr-tone') return;
    modOptions(); setSrc(T.src);
  }
  const root = () => $('tone-root');
  function setSrc(s) {
    T.src = s;
    root().querySelectorAll('[role="radio"]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.tone === s)));
    $('tone-form').classList.toggle('hidden', s !== 'mine'); $('tone-next').disabled = s === 'mine';
    if (s === 'mine') { $('tone-input').value = T.mine; render(T.mine, ''); } else show(T.i);
  }
  function show(i) {
    if (!T.view) T.view = T.mod ? T.all.filter(e => e.mods.has(T.mod)) : T.all;
    if (!T.view.length) T.view = T.mod ? [] : T.all;
    if (!T.view.length) { render('', ''); return; }
    T.i = (i + T.view.length) % T.view.length;
    render(T.view[T.i].t, T.view[T.i].vi);
  }

  function goal() {
    const t = window.Progress.tasks().find(x => x.need.unit === 'tone'), n = (window.Progress.dayUnits().tone || {}).n || 0;
    const st = t && window.Progress.taskState(t, window.Progress.dayUnits());
    $('tone-count').textContent = st && !st.done && st.left ? `Còn ${st.left} câu` : n ? `Đã đọc ${n} câu hôm nay` : '';
  }
  function render(text, vi) {
    T.run++; stopRec(); window.FlashcardTTS.stopVoice();
    T.r = text ? analyze(text) : null;
    $('tone-vi').textContent = vi; $('tone-result').textContent = '';
    ['play', 'slow', 'rec'].forEach(k => { root().querySelector(`[data-tone="${k}"]`).disabled = !T.r; });
    $('tone-self').classList.add('hidden');
    goal(); draw();
  }
  function draw() {
    const box = $('tone-text'), r = T.r;
    const col = MOD_COL[T.mod];
    $('tone-rule').innerHTML = RULE[T.mod] || '';
    if (!r) { $('tone-svg').innerHTML = ''; box.innerHTML = '<span class="text-base text-slate-500">Gõ một câu rồi bấm Phân tích</span>'; return; }
    const mk = {}; marksOf(r).forEach(m => { if (m.mod === T.mod) mk[m.i] = m; });
    box.innerHTML = r.words.map((x, i) => {
      const c = x.core, bare = c.toLowerCase().replace(/’/g, "'").replace(/[^a-z']/g, ''), m = mk[i];
      const ipa = !T.ipa || !bare ? '' : !x.stress && window.TONE_WEAK[bare] ? `/${window.TONE_WEAK[bare]}/` : (T.dict && T.dict[bare]) || '·';
      const w = c.length > 1 ? `<span class="tw-a">${esc(c[0])}</span>${esc(c.slice(1, -1))}<span class="tw-z">${esc(c.slice(-1))}</span>` : `<span class="tw-a tw-z">${esc(c)}</span>`;
      return `<span class="tw" data-i="${i}" data-s="${x.stress}" ${m ? `style="--mc:${col}"` : ''}><span class="tw-w">${esc(x.pre)}${w}${esc(x.post)}</span>${T.ipa ? `<span class="tw-ipa">${esc(ipa)}</span>` : ''}${m ? `<span class="tw-m">${esc(m.label)}</span>` : ''}</span>`;
    }).join('');
    requestAnimationFrame(curves);
  }
  function curve(p) { // Catmull-Rom → Bézier
    let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
    for (let i = 0; i < p.length - 1; i++) { const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
      d += ` C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)},${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)},${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}`; }
    return d;
  }
  /** Đường ngữ điệu trên mỗi dòng + cung nối âm dưới chữ. */
  function curves() {
    const r = T.r, svg = $('tone-svg'), stage = $('tone-stage');
    if (!r || !svg || !stage.offsetParent) return;
    const st = stage.getBoundingClientRect(); svg.setAttribute('viewBox', `0 0 ${st.width} ${st.height}`);
    const box = [...$('tone-text').querySelectorAll('.tw')].map(sp => { const b = sp.querySelector('.tw-w').getBoundingClientRect(); return { x: b.left - st.left, y: b.top - st.top, w: b.width, h: b.height, sp }; });
    if (box.length !== r.words.length) return;
    const fs = parseFloat(getComputedStyle($('tone-text')).fontSize), amp = fs * 0.95, gap = fs * 0.4;
    const at = {}; r.tunes.forEach(t => { at[t.end] = t; });
    let h = '<defs><linearGradient id="tone-g" x1="0" x2="1"><stop offset="0" stop-color="#E5484D"/><stop offset="1" stop-color="#F76B15"/></linearGradient></defs>';
    const lines = []; box.forEach((b, i) => { const l = lines[lines.length - 1]; if (l && Math.abs(l.y - b.y) < b.h * 0.5) l.idx.push(i); else lines.push({ y: b.y, idx: [i] }); });
    const lvl = s => (s === 2 ? 1 : s === 1 ? 0.62 : 0.18);
    lines.forEach(ln => {
      const top = Math.min(...ln.idx.map(i => box[i].y)) - gap, y = v => top - v * amp, pts = [[box[ln.idx[0]].x - fs * 0.2, y(0.3)]], dots = [];
      ln.idx.forEach(i => { const b = box[i], s = r.words[i].stress, p = [b.x + b.w / 2, y(lvl(s))]; pts.push(p); if (s) dots.push(p);
        const t = at[i]; if (t) pts.push([b.x + b.w + fs * 0.45, y(t.kind === 'fall' ? -0.05 : t.kind === 'rise' ? 1.15 : 0.45)]); });
      h += `<path class="tone-line" d="${curve(pts)}" stroke="url(#tone-g)"/>` + dots.map(([x, v]) => `<circle cx="${x.toFixed(1)}" cy="${v.toFixed(1)}" r="${(fs * 0.12).toFixed(1)}" fill="#fff" stroke="#E5484D" stroke-width="2"/>`).join('');
      const t = at[ln.idx[ln.idx.length - 1]];
      if (t && t.kind !== 'cont') { const [x, v] = pts[pts.length - 1], dy = t.kind === 'fall' ? 1 : -1, a = fs * 0.32;
        h += `<path d="M${x - a},${v - dy * a * 0.2} L${x},${v} L${x - a * 0.2},${v - dy * a}" fill="none" stroke="#F76B15" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`; }
    });
    r.words.forEach((x, i) => {
      if (!x.link || !box[i + 1] || Math.abs(box[i].y - box[i + 1].y) > box[i].h * 0.5) return;
      const ra = box[i].sp.querySelector('.tw-z').getBoundingClientRect(), rb = box[i + 1].sp.querySelector('.tw-a').getBoundingClientRect();
      const x1 = ra.left - st.left + ra.width * 0.35, x2 = rb.left - st.left + rb.width * 0.65, y = box[i].y + box[i].h + 1, dep = Math.min(14, fs * 0.4), mid = (x1 + x2) / 2;
      const c = COL[x.link.type] || COL.cv, d = `M${x1.toFixed(1)},${y.toFixed(1)} Q${mid.toFixed(1)},${(y + dep * 2).toFixed(1)} ${x2.toFixed(1)},${y.toFixed(1)}`;
      h += `<path class="tone-arc" data-i="${i}" d="${d}" stroke="${c}"/>`;
      if (x.link.label && x.link.type !== 'cc' && !T.ipa && !T.mod) h += `<text class="tone-lab" x="${mid.toFixed(1)}" y="${(y + dep + 14).toFixed(1)}" fill="${c}">${esc(x.link.label)}</text>`;
      h += `<path class="hit" data-i="${i}" d="${d}" stroke="transparent" stroke-width="24" fill="none"/>`;
    });
    svg.innerHTML = h;
  }

  function play(rate) {
    const r = T.r; if (!r) return; const run = ++T.run; stopRec();
    const spans = [...$('tone-text').querySelectorAll('.tw')], text = r.words.map(x => x.w).join(' ');
    const starts = []; let pos = 0; r.words.forEach(x => { starts.push(pos); pos += x.w.length + 1; });
    const mark = k => spans.forEach((s, j) => s.classList.toggle('on', j === k));
    let live = false, timer = 0;
    // Máy không báo từ đang đọc → ước lượng theo độ dài và độ nhấn
    timer = setTimeout(() => { const w = r.words.map(x => (x.stress ? 1.5 : 0.8) * Math.sqrt(Math.max(2, x.core.length))), tot = w.reduce((a, b) => a + b, 0), dur = (0.34 * r.words.length + 0.4) / rate * 1000;
      let k = 0; const step = () => { if (run !== T.run || live) return; mark(k); timer = k < w.length - 1 ? setTimeout(step, dur * w[k++] / tot) : setTimeout(() => { if (run === T.run) mark(-1); }, 700); }; step(); }, 400);
    speak(text, { rate, machine: true,
      onboundary: ev => { if (run !== T.run || (ev.name && ev.name !== 'word')) return; live = true; let k = 0; while (k + 1 < starts.length && starts[k + 1] <= ev.charIndex) k++; mark(k); },
      onend: () => { clearTimeout(timer); if (run === T.run) setTimeout(() => mark(-1), 250); } });
  }

  // ---------- Đọc và chấm: nhận giọng nói của trình duyệt, so từng từ với câu mẫu ----------
  const norm = t => String(t).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
  function stopRec() { clearInterval(T.tick); if (T.rec) { const x = T.rec; T.rec = null; x.onend = x.onresult = x.onerror = null; try { x.abort(); } catch (e) { /* noop */ } } const b = $('tone-rec'); if (b) b.textContent = 'Đọc và chấm'; }
  function count(pct, self) {
    const fresh = window.Progress.sentence('tone', T.r.words.map(x => x.core).join(' '), pct, self);
    if (fresh && window.Shared) window.Shared.tick('pa', 1);
    const low = pct < window.Progress.MIN_MATCH, out = $('tone-result');
    if (self) { $('tone-self').classList.add('hidden'); out.textContent = low ? 'Nghe lại rồi đọc thêm nhé' : fresh ? 'Đã ghi 1 câu' : 'Câu này hôm nay đã tính rồi'; }
    else if (low) out.textContent += `. Cần từ ${window.Progress.MIN_MATCH}% mới tính`;
    else if (!fresh) out.textContent += '. Câu này hôm nay đã tính rồi';
    goal();
  }
  function selfGrade(msg) {
    $('tone-result').textContent = msg;
    $('tone-self').innerHTML = [['Chưa được', 30], ['Còn vấp', 70], ['Trôi chảy', 100]].map(([l, v]) => `<button type="button" class="btn-sub !px-1" data-tone="self" data-v="${v}">${l}</button>`).join('');
    $('tone-self').classList.remove('hidden');
  }
  function record() {
    const r = T.r; if (!r) return;
    if (T.rec) { try { T.rec.stop(); } catch (e) { /* noop */ } return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { selfGrade('Trình duyệt này không nghe được giọng nói. Đọc to cả câu rồi tự chấm.'); return; }
    T.run++; window.FlashcardTTS.stopVoice();
    const rec = new SR(), out = $('tone-result'), btn = $('tone-rec'); T.rec = rec;
    rec.lang = 'en-US'; rec.interimResults = true; rec.continuous = true;
    const spans = [...$('tone-text').querySelectorAll('.tw')]; spans.forEach(s => s.classList.remove('ok', 'miss', 'on'));
    const max = Math.max(10000, 4000 + r.words.length * 900), t0 = Date.now();
    let quiet = setTimeout(() => { try { rec.stop(); } catch (e) { /* noop */ } }, 8000), best = '', err = '';
    btn.textContent = 'Dừng'; out.textContent = 'Đang nghe, đọc cả câu…';
    T.tick = setInterval(() => { if (Date.now() - t0 > max) { try { rec.stop(); } catch (e) { /* noop */ } } }, 300);
    rec.onresult = ev => { best = [...ev.results].map(x => x[0].transcript).join(' ').trim(); out.textContent = `“${best}”`; clearTimeout(quiet); quiet = setTimeout(() => { try { rec.stop(); } catch (e) { /* noop */ } }, 2500); };
    rec.onerror = ev => { err = ev.error; };
    rec.onend = () => {
      clearTimeout(quiet); clearInterval(T.tick); T.rec = null; btn.textContent = 'Đọc và chấm';
      if (!best) {
        if (/not-allowed/.test(err)) out.textContent = 'Chưa có quyền dùng micro. Cho phép trong cài đặt trình duyệt.';
        else if (err === 'network' || err === 'service-not-allowed' || err === 'audio-capture') selfGrade(err === 'audio-capture' ? 'Không thấy micro. Đọc to rồi tự chấm.' : 'Không nhận được giọng nói lúc này. Đọc to rồi tự chấm.');
        else out.textContent = 'Chưa nghe thấy tiếng, thử đọc to hơn.';
        return;
      }
      // Mỗi từ của câu có thể tách thành nhiều mảnh (well-known) → từ đúng khi mọi mảnh đều khớp
      const parts = r.words.map(x => norm(x.core)), hits = window.ToeicGamesUtil.alignHits(parts.flat(), norm(best));
      let k = 0, ok = 0, tot = 0;
      parts.forEach((p, j) => { if (!p.length) return; tot++; const hit = hits.slice(k, k + p.length).every(Boolean); k += p.length; if (hit) ok++; spans[j].classList.add(hit ? 'ok' : 'miss'); });
      const pct = Math.round(ok / Math.max(1, tot) * 100);
      out.textContent = `Khớp ${ok}/${tot} từ, ${pct}%` + (pct < 100 ? '. Từ gạch đỏ: đọc lại cho rõ' : '');
      count(pct, false);
    };
    try { rec.start(); } catch (e) { stopRec(); out.textContent = 'Không mở được micro.'; }
  }
  function leave() { T.run++; stopRec(); }
  window.ToneView = { open, leave, _T: T };
})();
