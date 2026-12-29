// app/js/games/toeic-games.js — 3 engine cho track TOEIC (2026-11-19 [claude])
// 1. Part5Game     — câu Part 5/6 có đồng hồ, tô "từ khóa manh mối" sau khi trả lời.
// 2. ListenPickGame — nghe rồi chọn: mode "part2" (máy đọc câu hỏi + A/B/C, chữ ẩn),
//                     "part1" (mô tả tranh bằng chữ + máy đọc A–D), "heard" (chọn câu đúng y chữ đã nghe),
//                     "intent" (nghe 2 người nói, chọn ý ngầm của người 2; say = [câu 1, câu 2] đọc bằng 2 giọng).
// 3. ShadowGame    — nghe câu mẫu, nói đuổi theo; nhận giọng nói (Web Speech) so từng từ, tô xanh/đỏ.
// Cùng giao diện với các game cũ: new X(container, { prompt, items, onWrong, onComplete, ... }).
(function () {
  'use strict';

  const LETTERS = ['A', 'B', 'C', 'D', 'E'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function md(s) { // **đậm** và `code` trong lời giải
    return esc(s)
      .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
      .replace(/`(.*?)`/g, '<code class="font-mono text-emerald-700 dark:text-emerald-300">$1</code>');
  }
  function shuffleIdx(n) {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function tts() { return window.FlashcardTTS; }
  function say(text, opts) { if (tts()) tts().speak(text, Object.assign({ machine: true }, opts || {})); }
  function stopVoice() { if (tts()) tts().stopVoice(); }

  // Đọc 1 câu bằng giọng riêng vp = {voice, pitch, rateMul} (từ ToeicExamUtil.assignVoices)
  function sayVoiced(text, vp, opts) {
    if (!vp || !('speechSynthesis' in window)) return say(text, opts);
    try {
      const u = new SpeechSynthesisUtterance(text);
      if (vp.voice) { u.voice = vp.voice; u.lang = vp.voice.lang || 'en-US'; } else u.lang = 'en-US';
      u.pitch = vp.pitch || 1;
      const s = (window.AppStorage && window.AppStorage.getState().settings) || {};
      u.rate = Math.max(0.6, Math.min(1.3, (s.rate || 0.9) * (vp.rateMul || 1)));
      if (opts && opts.onend) u.onend = opts.onend;
      if (opts && opts.onerror) u.onerror = opts.onerror;
      window.speechSynthesis.speak(u);
    } catch (e) { say(text, opts); }
  }

  // Đọc lần lượt nhiều câu; mỗi phần tử là chuỗi hoặc {text, vp}; trả về hàm hủy
  function speakChain(texts, gapMs) {
    let i = 0, cancelled = false, timer = null;
    function next() {
      if (cancelled || i >= texts.length) return;
      const el = texts[i++];
      const t = typeof el === 'string' ? el : el.text;
      let done = false;
      const go = () => { if (done) return; done = true; timer = setTimeout(next, gapMs || 450); };
      if (typeof el === 'string') say(t, { onend: go, onerror: go });
      else sayVoiced(t, el.vp, { onend: go, onerror: go });
      // dự phòng khi trình duyệt không bắn onend: ước lượng thời lượng
      timer = setTimeout(go, 1200 + t.split(/\s+/).length * 480);
    }
    next();
    return () => { cancelled = true; clearTimeout(timer); stopVoice(); };
  }

  function feedbackBox(ok, html) {
    const cls = ok
      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100'
      : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-100';
    return `<div class="p-4 rounded-2xl border ${cls} text-sm space-y-1.5">${html}</div>`;
  }

  function summary(container, title, lines, onDone) {
    container.innerHTML = `
      <div class="max-w-md mx-auto p-6 text-center space-y-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div class="text-3xl">🏁</div>
        <h3 class="text-base font-extrabold text-slate-900 dark:text-white">${esc(title)}</h3>
        <div class="text-sm text-slate-600 dark:text-slate-300 space-y-1">${lines.map(l => `<p>${l}</p>`).join('')}</div>
        <button class="tg-done w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md">Tiếp tục bài học →</button>
      </div>`;
    container.querySelector('.tg-done').onclick = onDone;
  }

  // ============================================================
  // 1. PART 5 — câu điền có đồng hồ
  // ============================================================
  class Part5Game {
    constructor(container, o = {}) {
      this.c = container;
      this.prompt = o.prompt || 'Chọn đáp án đúng';
      this.items = (o.items || []).slice();
      this.seconds = o.seconds || 25;
      // Tùy chọn theo bước (2026-11-22): label = nhãn góc trái (mặc định 'PART 5'), pace = mục tiêu giây/câu khi tổng kết (mặc định 20)
      this.label = o.label || 'PART 5';
      this.pace = o.pace || 20;
      this.onWrong = o.onWrong || (() => {});
      this.onComplete = o.onComplete || (() => {});
      this.i = 0; this.score = 0; this.combo = 0; this.bestCombo = 0; this.times = [];
      this.onKey = this.onKey.bind(this);
      document.addEventListener('keydown', this.onKey);
      this.load();
    }

    load() {
      clearInterval(this.tick);
      if (this.i >= this.items.length) return this.finish();
      const it = this.items[this.i];
      this.order = shuffleIdx(it.options.length);
      this.answered = false;
      this.t0 = Date.now();
      const qHtml = esc(it.q).replace('____', '<span class="inline-block min-w-[4.5rem] border-b-2 border-indigo-500 mx-1">&nbsp;</span>');
      this.c.innerHTML = `
        <div class="max-w-2xl w-full mx-auto p-4 sm:p-6 space-y-5 select-none">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono">${esc(this.label)} · ${this.seconds}s</span>
            <span class="hidden sm:block text-sm text-slate-500 dark:text-slate-400">${esc(this.prompt)}</span>
            <span class="text-sm font-bold text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">Còn ${this.items.length - this.i} câu${this.combo >= 2 ? ` · 🔥${this.combo}` : ''}</span>
          </div>
          <div class="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"><div class="p5-bar h-full bg-indigo-500 transition-[width] duration-200" style="width:100%"></div></div>
          <div class="p5-q whitespace-pre-line text-base sm:text-lg font-semibold leading-relaxed text-slate-900 dark:text-white">${qHtml}</div>
          <div class="space-y-2.5">
            ${this.order.map((oi, k) => `
              <button data-k="${k}" class="p5-opt w-full p-3.5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-left text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-3 transition hover:border-indigo-400">
                <span class="w-7 h-7 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-xs flex items-center justify-center">${LETTERS[k]}</span>
                <span>${esc(it.options[oi])}</span>
              </button>`).join('')}
          </div>
          <div class="p5-fb"></div>
        </div>`;
      this.c.querySelectorAll('.p5-opt').forEach(b => { b.onclick = () => this.answer(parseInt(b.dataset.k, 10)); });
      const bar = this.c.querySelector('.p5-bar');
      this.tick = setInterval(() => {
        const left = this.seconds - (Date.now() - this.t0) / 1000;
        if (bar) bar.style.width = Math.max(0, left / this.seconds * 100) + '%';
        if (bar && left < 6) bar.classList.replace('bg-indigo-500', 'bg-red-500');
        if (left <= 0) this.answer(-1);
      }, 200);
    }

    onKey(e) {
      if (this.answered || this.dead || !this.c.isConnected) return;
      const k = '1234abcd'.indexOf(e.key.toLowerCase());
      if (k >= 0) { e.preventDefault(); this.answer(k % 4); }
    }

    answer(k) {
      if (this.answered) return;
      this.answered = true;
      clearInterval(this.tick);
      const it = this.items[this.i];
      const chosen = k >= 0 ? this.order[k] : -1;
      const ok = chosen === it.a;
      const used = Math.min(this.seconds, (Date.now() - this.t0) / 1000);
      this.times.push(used);
      if (ok) { this.score++; this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo); } else this.combo = 0;

      this.c.querySelectorAll('.p5-opt').forEach(b => {
        const oi = this.order[parseInt(b.dataset.k, 10)];
        b.setAttribute('data-ans', oi === it.a ? 'correct' : (oi === chosen ? 'wrong' : 'other'));
        b.disabled = true;
      });
      // Điền đáp án đúng vào chỗ trống + tô manh mối
      const filled = it.q.replace('____', it.options[it.a]);
      let qHtml = esc(it.q).replace('____', `<b class="text-emerald-600 dark:text-emerald-400 underline">${esc(it.options[it.a])}</b>`);
      if (it.clue) {
        const ce = esc(it.clue);
        const at = qHtml.toLowerCase().indexOf(ce.toLowerCase());
        if (at >= 0) qHtml = qHtml.slice(0, at) + `<mark class="bg-amber-200 dark:bg-amber-700/60 rounded px-0.5">${qHtml.slice(at, at + ce.length)}</mark>` + qHtml.slice(at + ce.length);
      }
      this.c.querySelector('.p5-q').innerHTML = qHtml;

      const head = k < 0 ? '⏰ Hết giờ!' : (ok ? `✓ Đúng · ${used.toFixed(1)}s` : '✗ Chưa đúng');
      const fb = this.c.querySelector('.p5-fb');
      fb.innerHTML = feedbackBox(ok, `
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <b>${head}</b>
          <span class="flex items-center gap-2">
            ${it.type ? `<span class="text-[11px] px-2 py-0.5 rounded-lg bg-white/70 dark:bg-slate-800 font-semibold">${esc(it.type)}</span>` : ''}
            <button class="p5-say text-xs px-2 py-1 rounded-lg bg-white/80 dark:bg-slate-800 font-semibold">🔊 Nghe câu</button>
          </span>
        </div>
        ${it.clue ? `<div>🔎 Manh mối: <mark class="bg-amber-200 dark:bg-amber-700/60 rounded px-1">${esc(it.clue)}</mark></div>` : ''}
        <div>${md(it.why || '')}</div>`);
      fb.querySelector('.p5-say').onclick = (e) => { e.stopPropagation(); say(it.say || filled); };

      if (!ok) {
        this.onWrong({
          word: it.q.length > 60 ? it.q.slice(0, 58) + '…' : it.q,
          ipa: '', rule: it.why || '', ruleId: it.rule || '',
          userAns: chosen >= 0 ? it.options[chosen] : '(hết giờ)', correctAns: it.options[it.a]
        });
      }
      window.AdvanceGate.wait({ isCorrect: ok, host: fb.firstElementChild, delayOk: 1600, onNext: () => { this.i++; this.load(); } });
    }

    finish() {
      document.removeEventListener('keydown', this.onKey);
      const n = this.items.length;
      const avg = this.times.length ? (this.times.reduce((a, b) => a + b, 0) / this.times.length) : 0;
      const isP5 = this.label === 'PART 5';
      const pace = avg <= this.pace
        ? `✅ Kịp tốc độ ${isP5 ? 'thi (Part 5 nên ' : 'mục tiêu ('}≤ ${this.pace} giây/câu)`
        : `⚠️ Chậm hơn tốc độ ${isP5 ? 'thi' : 'mục tiêu'} (mục tiêu ≤ ${this.pace} giây/câu)`;
      const head = isP5 ? 'Part 5' : this.label.charAt(0) + this.label.slice(1).toLowerCase();
      summary(this.c, `${head}: ${this.score}/${n} câu đúng`, [
        `Thời gian trung bình: <b>${avg.toFixed(1)} giây/câu</b>`,
        pace,
        `Chuỗi đúng dài nhất: 🔥 ${this.bestCombo}`
      ], () => this.onComplete({ score: this.score, total: n }));
    }
  }

  // ============================================================
  // 2. LISTEN PICK — nghe rồi chọn (Part 1 / Part 2 / nghe đúng chữ)
  // ============================================================
  class ListenPickGame {
    constructor(container, o = {}) {
      this.c = container;
      this.prompt = o.prompt || 'Nghe và chọn đáp án đúng';
      this.mode = o.mode || 'part2';
      this.showText = o.show_text != null ? !!o.show_text : (this.mode === 'heard' || this.mode === 'intent');
      this.items = (o.items || []).slice();
      this.onWrong = o.onWrong || (() => {});
      this.onComplete = o.onComplete || (() => {});
      this.i = 0; this.score = 0;
      this.cancel = () => {};
      this.onKey = this.onKey.bind(this);
      document.addEventListener('keydown', this.onKey);
      this.load();
    }

    // say: chuỗi (1 giọng) hoặc mảng [người 1, người 2, ...] (đổi giọng nam/nữ xen kẽ như thi máy)
    sayLines(it) {
      if (!it.say) return [];
      if (!Array.isArray(it.say)) return [it.say];
      const U = window.ToeicExamUtil;
      const vm = U && U.assignVoices ? U.assignVoices([{ id: 'S1', voice: 'male' }, { id: 'S2', voice: 'female' }]) : null;
      return it.say.map((t, k) => (vm ? { text: t, vp: vm[k % 2 ? 'S2' : 'S1'] } : t));
    }
    sayText(it) { return Array.isArray(it.say) ? it.say.join(' — ') : (it.say || ''); }

    script(it) {
      const parts = this.sayLines(it);
      if (!this.showText) this.order.forEach((oi, k) => parts.push(`${LETTERS[k]}. ${it.options[oi]}`));
      return parts;
    }

    playAll() {
      this.cancel();
      this.cancel = speakChain(this.script(this.items[this.i]), 500);
    }

    load() {
      this.cancel();
      if (this.i >= this.items.length) return this.finish();
      const it = this.items[this.i];
      // part1/part2: giữ thứ tự A/B/C như đề (đọc theo thứ tự) nhưng xáo để đáp án không cố định vị trí
      this.order = shuffleIdx(it.options.length);
      this.answered = false;
      const badge = { part1: 'PART 1 · TRANH', part2: 'PART 2 · HỎI–ĐÁP', heard: 'NGHE ĐÚNG CHỮ', paraphrase: 'NGHE → CÙNG Ý', intent: 'Ý ĐỊNH / NGỤ Ý' }[this.mode] || 'NGHE';
      const sceneHtml = it.scene ? `
        <div class="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-sm text-sky-900 dark:text-sky-100 flex gap-3 items-start">
          <span class="text-2xl leading-none">🖼️</span><span><b>Tranh:</b> ${esc(it.scene)}</span>
        </div>` : '';
      this.c.innerHTML = `
        <div class="max-w-2xl w-full mx-auto p-4 sm:p-6 space-y-5 select-none">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-mono">${badge}</span>
            <span class="text-sm font-bold text-slate-500 dark:text-slate-400 tabular-nums">Còn ${this.items.length - this.i} câu</span>
          </div>
          <p class="text-sm font-bold text-slate-800 dark:text-slate-100">${esc(this.prompt)}</p>
          ${sceneHtml}
          <div class="flex flex-wrap gap-2">
            <button class="lp-play px-4 py-3 rounded-2xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm shadow-md active:scale-95">🔊 Nghe ${it.say && !this.showText ? 'câu hỏi + đáp án' : (it.say ? 'câu' : 'đáp án')}</button>
            ${it.say && !this.showText ? '<button class="lp-q px-3 py-3 rounded-2xl border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300 font-semibold text-sm">Chỉ câu hỏi</button>' : ''}
          </div>
          <div class="lp-say hidden text-sm italic text-slate-600 dark:text-slate-300"></div>
          <div class="space-y-2.5">
            ${this.order.map((oi, k) => `
              <div class="flex gap-2">
                <button data-k="${k}" class="lp-opt flex-1 p-3.5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-left text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-3 transition hover:border-sky-400">
                  <span class="w-7 h-7 shrink-0 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-xs flex items-center justify-center">${LETTERS[k]}</span>
                  <span class="lp-txt">${this.showText ? esc(it.options[oi]) : '<span class="text-slate-400">• • •</span>'}</span>
                </button>
                ${this.showText ? '' : `<button data-k="${k}" class="lp-one px-3 rounded-2xl border border-slate-200 dark:border-slate-800 text-sm" title="Nghe riêng đáp án ${LETTERS[k]}">🔈</button>`}
              </div>`).join('')}
          </div>
          <div class="lp-fb"></div>
        </div>`;
      this.c.querySelector('.lp-play').onclick = () => this.playAll();
      const q = this.c.querySelector('.lp-q');
      if (q) q.onclick = () => { this.cancel(); this.cancel = speakChain(this.sayLines(it), 500); };
      this.c.querySelectorAll('.lp-one').forEach(b => {
        b.onclick = () => { this.cancel(); const k = +b.dataset.k; say(it.options[this.order[k]]); };
      });
      this.c.querySelectorAll('.lp-opt').forEach(b => { b.onclick = () => this.answer(+b.dataset.k); });
      setTimeout(() => { if (this.c.isConnected && !this.answered && this.items[this.i] === it) this.playAll(); }, 350);
    }

    onKey(e) {
      if (this.answered || this.dead || !this.c.isConnected) return;
      const key = e.key.toLowerCase();
      if (key === 'r') { e.preventDefault(); this.playAll(); return; }
      const k = '1234abcd'.indexOf(key) % 4;
      const n = this.items[this.i] ? this.items[this.i].options.length : 0;
      if ('1234abcd'.includes(key) && key.length === 1 && k < n) { e.preventDefault(); this.answer(k); }
    }

    answer(k) {
      if (this.answered) return;
      this.answered = true;
      this.cancel();
      const it = this.items[this.i];
      const chosen = this.order[k];
      const ok = chosen === it.a;
      if (ok) this.score++;
      this.c.querySelectorAll('.lp-opt').forEach(b => {
        const kk = +b.dataset.k, oi = this.order[kk];
        b.setAttribute('data-ans', oi === it.a ? 'correct' : (oi === chosen ? 'wrong' : 'other'));
        b.querySelector('.lp-txt').innerHTML = esc(it.options[oi]);
        b.disabled = true;
      });
      if (it.say) {
        const s = this.c.querySelector('.lp-say');
        s.classList.remove('hidden');
        s.innerHTML = `🎧 Câu đã nghe: <b class="not-italic text-slate-900 dark:text-white">${esc(this.sayText(it))}</b>`;
      }
      const fb = this.c.querySelector('.lp-fb');
      fb.innerHTML = feedbackBox(ok, `
        <b>${ok ? '✓ Chính xác!' : `✗ Đáp án đúng: ${LETTERS[this.order.indexOf(it.a)]}. ${esc(it.options[it.a])}`}</b>
        ${it.trap ? `<div>🪤 Bẫy: <b>${esc(it.trap)}</b></div>` : ''}
        <div>${md(it.why || '')}</div>`);
      if (!ok) {
        this.onWrong({
          word: this.sayText(it) || it.scene || '', ipa: '', rule: it.why || '', ruleId: it.rule || '',
          userAns: it.options[chosen], correctAns: it.options[it.a]
        });
      }
      window.AdvanceGate.wait({ isCorrect: ok, host: fb.firstElementChild, delayOk: 1800, onNext: () => { this.i++; this.load(); } });
    }

    finish() {
      document.removeEventListener('keydown', this.onKey);
      const n = this.items.length;
      summary(this.c, `Nghe: ${this.score}/${n} câu đúng`, [
        this.score / n >= 0.8 ? '✅ Tai đã bắt được bẫy!' : '⚠️ Câu sai đã vào Sổ lỗi — ôn lại sau 1 ngày.'
      ], () => this.onComplete({ score: this.score, total: n }));
    }
  }

  // ============================================================
  // 3. SHADOW — nói đuổi + chấm bằng nhận giọng nói
  // ============================================================
  const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty'];
  const CONTR = [[/n't\b/g, ' not'], [/'ll\b/g, ' will'], [/'re\b/g, ' are'], [/'ve\b/g, ' have'], [/'m\b/g, ' am'],
    [/\bcan not\b/g, 'cannot'], [/\bwo not\b/g, 'will not'], [/\bca not\b/g, 'can not'],
    [/\b(it|that|there|here|what|where|who|he|she|let)'s\b/g, (m, w) => (w === 'let' ? 'let us' : w + ' is')], [/'d\b/g, ' would']];

  function normWords(s) {
    let t = String(s || '').toLowerCase().replace(/[’‘]/g, "'");
    CONTR.forEach(([re, rep]) => { t = t.replace(re, rep); });
    t = t.replace(/\b(\d{1,2})\b/g, (m, d) => (NUM[+d] || (+d === 30 ? 'thirty' : +d === 40 ? 'forty' : +d === 50 ? 'fifty' : d)));
    t = t.replace(/%/g, ' percent').replace(/&/g, ' and ').replace(/-/g, ' ');
    return t.replace(/[^a-z0-9' ]+/g, ' ').replace(/'/g, '').split(/\s+/).filter(Boolean);
  }

  // LCS trên mảng từ → đánh dấu từ nào của câu mẫu đã nói đúng
  function alignHits(target, heard) {
    const n = target.length, m = heard.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = target[i] === heard[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
    const hit = new Array(n).fill(false);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (target[i] === heard[j]) { hit[i] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
    }
    return hit;
  }

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  class ShadowGame {
    constructor(container, o = {}) {
      this.c = container;
      this.prompt = o.prompt || 'Nghe rồi nói đuổi theo';
      this.items = (o.items || []).slice();
      this.pass = o.pass || 0.7;
      this.onWrong = o.onWrong || (() => {});
      this.onComplete = o.onComplete || (() => {});
      this.i = 0; this.results = [];
      this.rate = 0.85;
      this.hideText = false;
      this.load();
    }

    // Câu mẫu: chia cụm "/" + tô đậm từ nhấn; mỗi từ là 1 span để tô màu sau khi chấm
    renderTarget(it, hits) {
      const stress = new Set((it.stress || []).map(w => normWords(w).join(' ')));
      const chunks = (it.chunks || it.text).split('/').map(s => s.trim()).filter(Boolean);
      let wi = 0;
      return chunks.map(ch => ch.split(/\s+/).map(tok => {
        const nw = normWords(tok);
        const isStress = stress.has(nw.join(' '));
        let cls = isStress ? 'font-extrabold underline decoration-2 decoration-amber-400 underline-offset-4' : 'font-medium';
        if (hits) {
          const k = nw.length; const ok = hits.slice(wi, wi + k).every(Boolean);
          cls += ok ? ' text-emerald-600 dark:text-emerald-400' : ' text-red-500 dark:text-red-400';
          wi += k;
        }
        return `<span class="${cls}">${esc(tok)}</span>`;
      }).join(' ')).map(h => `<span class="sh-chunk px-0.5 transition-colors">${h}</span>`)  // speech-fx: cụm sáng khi nghe mẫu
        .join('<span class="text-slate-300 dark:text-slate-600 font-light mx-1.5">/</span>');
    }

    load() {
      this.stopRec();
      if (this.i >= this.items.length) return this.finish();
      const it = this.items[this.i];
      this.best = 0; this.tries = 0;
      const noSR = !SR;
      this.c.innerHTML = `
        <div class="max-w-2xl w-full mx-auto p-3 sm:p-6 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-mono">Shadowing</span>
            <span class="text-sm font-bold text-slate-500 tabular-nums">Còn ${this.items.length - this.i} câu</span>
          </div>
          <p class="text-sm font-bold text-slate-800 dark:text-slate-100">${esc(this.prompt)}</p>
          <div class="sh-card p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
            <div class="sh-text text-lg sm:text-xl leading-relaxed text-slate-900 dark:text-white ${this.hideText ? 'blur-sm' : ''}">${this.renderTarget(it)}</div>
            ${it.vi ? `<div class="text-sm text-slate-500 italic">${esc(it.vi)}</div>` : ''}
            ${it.tip ? `<div class="text-xs text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 rounded-xl px-3 py-2">💡 ${md(it.tip)}</div>` : ''}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button class="sh-play px-4 py-3 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-sm active:scale-95">▶ Nghe mẫu</button>
            <select class="sh-rate px-2 min-h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
              ${[[0.7, 'Chậm 0.7×'], [0.85, 'Vừa 0.85×'], [1, 'Thật 1.0×']].map(([v, l]) => `<option value="${v}" ${v === this.rate ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
            <label class="flex items-center gap-2 min-h-11 text-sm text-slate-600 dark:text-slate-300 ml-auto"><input type="checkbox" class="sh-hide" ${this.hideText ? 'checked' : ''}> Che chữ</label>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button class="sh-rec py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-base shadow-md active:scale-95 ${noSR ? 'opacity-50' : ''}" ${noSR ? 'disabled' : ''}>🎙 Nói lại câu</button>
            <button class="sh-dual py-3 rounded-2xl border-2 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-bold text-sm ${noSR ? 'opacity-50' : ''}" ${noSR ? 'disabled' : ''}>🎧 Nói đuổi cùng lúc (đeo tai nghe)</button>
          </div>
          ${noSR ? `<div class="text-xs text-slate-500">Trình duyệt này không có nhận giọng nói (dùng Safari/Chrome bản mới). Bạn vẫn luyện được: nghe mẫu → nói theo → tự chấm.</div>
            <div class="flex gap-2">${['😣 Chưa được', '🙂 Còn vấp', '😎 Trôi chảy'].map((l, k) => `<button data-s="${[0.3, 0.7, 1][k]}" class="sh-self flex-1 py-3 rounded-2xl border border-slate-200 dark:border-slate-700 text-sm font-semibold">${l}</button>`).join('')}</div>` : ''}
          <div class="sh-status text-sm text-slate-500 min-h-[1.25rem]"></div>
          <div class="sh-fb"></div>
          <div class="flex justify-between gap-2">
            <button class="sh-skip px-4 min-h-11 rounded-xl text-sm text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">Bỏ qua câu này</button>
            <button class="sh-next hidden px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md">Câu tiếp →</button>
          </div>
        </div>`;
      const $ = s => this.c.querySelector(s);
      // Nghe mẫu: cụm "/" sáng lần lượt (js/speech-fx.js), theo từ đang đọc nếu trình duyệt báo
      const sayModel = () => {
        const chunks = (it.chunks || it.text).split('/').map(x => x.trim()).filter(Boolean);
        const fx = window.SpeechFx && !this.hideText ? window.SpeechFx.chunkPulse(this.c.querySelectorAll('.sh-chunk'), chunks.map(ch => ch.split(/\s+/).length), this.rate) : {};
        say(it.text, Object.assign({ rate: this.rate }, fx));
      };
      $('.sh-play').onclick = sayModel;
      $('.sh-rate').onchange = e => { this.rate = parseFloat(e.target.value); };
      $('.sh-hide').onchange = e => { this.hideText = e.target.checked; $('.sh-text').classList.toggle('blur-sm', this.hideText); };
      if (!noSR) {
        $('.sh-rec').onclick = () => this.record(false);
        $('.sh-dual').onclick = () => this.record(true);
      }
      this.c.querySelectorAll('.sh-self').forEach(b => { b.onclick = () => this.grade(parseFloat(b.dataset.s), null); });
      $('.sh-skip').onclick = () => this.next(true);
      $('.sh-next').onclick = () => this.next(false);
      if (window.Bridge) window.Bridge.mountMirror(this.c.querySelector('.sh-card'), this.c);
      setTimeout(() => { if (this.c.isConnected && this.items[this.i] === it) sayModel(); }, 300);
    }

    stopRec() {
      if (this.rec) { this.rec.onend = this.rec.onresult = this.rec.onerror = null; try { this.rec.abort(); } catch (e) { /* noop */ } this.rec = null; }
    }

    record(dual) {
      const it = this.items[this.i];
      this.stopRec();
      stopVoice();
      const status = this.c.querySelector('.sh-status');
      const rec = new SR();
      this.rec = rec;
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;
      let finalText = '', interim = '', ended = false;
      const words = it.text.split(/\s+/).length;
      const limit = Math.max(4000, words * (dual ? 650 : 800) + 2500);
      const stopTimer = setTimeout(() => { try { rec.stop(); } catch (e) { /* noop */ } }, limit);
      rec.onresult = (ev) => {
        interim = '';
        for (let k = ev.resultIndex; k < ev.results.length; k++) {
          const r = ev.results[k];
          if (r.isFinal) finalText += ' ' + r[0].transcript; else interim += ' ' + r[0].transcript;
        }
        status.innerHTML = `🎙 <i>${esc((finalText + interim).trim())}</i>`;
      };
      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          status.textContent = '⚠️ Chưa cho phép micro. Bật quyền micro cho trang này rồi thử lại.';
        } else if (ev.error === 'no-speech') {
          status.textContent = 'Không nghe thấy gì — nói to và rõ hơn, thử lại nhé.';
        }
      };
      rec.onend = () => {
        if (ended || this.dead) return; ended = true;
        clearTimeout(stopTimer);
        this.rec = null;
        const heard = (finalText + ' ' + interim).trim();
        if (heard) this.grade(null, heard);
      };
      try {
        rec.start();
        status.innerHTML = dual ? '🎧 Đang phát mẫu — nói đuổi theo ngay…' : '🔴 Đang nghe bạn nói… (tự dừng khi xong)';
        this.c.querySelector('.sh-rec').textContent = '■ Dừng';
        this.c.querySelector('.sh-rec').onclick = () => { try { rec.stop(); } catch (e) { /* noop */ } };
        if (dual) setTimeout(() => { if (!this.dead) say(it.text, { rate: this.rate }); }, 250);
      } catch (e) {
        status.textContent = '⚠️ Không mở được micro: ' + e.message;
      }
    }

    grade(selfScore, heard) {
      const it = this.items[this.i];
      const $ = s => this.c.querySelector(s);
      const recBtn = $('.sh-rec');
      if (recBtn) { recBtn.textContent = '🎙 Nói lại câu'; recBtn.onclick = () => this.record(false); }
      this.tries++;
      let score, hits = null;
      if (heard != null) {
        const tw = normWords(it.text);
        hits = alignHits(tw, normWords(heard));
        score = hits.filter(Boolean).length / Math.max(1, tw.length);
        $('.sh-text').classList.remove('blur-sm');
        $('.sh-text').innerHTML = this.renderTarget(it, hits);
        $('.sh-status').innerHTML = `Máy nghe được: <i>“${esc(heard)}”</i>`;
      } else score = selfScore;
      this.best = Math.max(this.best, score);
      // Bằng chứng: mỗi câu tính 1 lần trong ngày, phải khớp từ 60%
      if (window.Progress) window.Progress.sentence('shadow', it.text, Math.round(score * 100), heard == null);
      const pct = Math.round(score * 100);
      const ok = score >= this.pass;
      $('.sh-fb').innerHTML = feedbackBox(ok, heard != null
        ? `<b>${ok ? '✓' : '✗'} Khớp ${pct}%</b> ${ok ? '— tốt! Thử tốc độ 1.0× hoặc che chữ để khó hơn.' : '— từ đỏ là chỗ máy không nghe ra: thường do nuốt âm cuối, nối âm chưa rõ hoặc nhấn sai. Nghe lại mẫu chậm rồi nói lại.'}
           <div class="text-xs opacity-80">Lần ${this.tries} · tốt nhất ${Math.round(this.best * 100)}% · đạt từ ${Math.round(this.pass * 100)}%</div>`
        : `<b>Tự chấm: ${['😣', '🙂', '😎'][score >= 1 ? 2 : score >= 0.7 ? 1 : 0]}</b> — nghe lại mẫu và nói thêm 2–3 lần cho trôi.`);
      $('.sh-next').classList.remove('hidden');
    }

    next(skipped) {
      this.stopRec();
      stopVoice();
      const it = this.items[this.i];
      this.results.push(skipped ? 0 : this.best);
      if (skipped || this.best < this.pass) {
        this.onWrong({ word: it.text, ipa: '', rule: it.tip || 'Shadowing chưa đạt', ruleId: it.rule || '',
          userAns: skipped ? '(bỏ qua)' : `khớp ${Math.round(this.best * 100)}%`, correctAns: it.chunks || it.text });
      }
      this.i++;
      this.load();
    }

    finish() {
      const n = this.items.length;
      const passed = this.results.filter(s => s >= this.pass).length;
      const avg = Math.round(this.results.reduce((a, b) => a + b, 0) / Math.max(1, n) * 100);
      summary(this.c, `Shadowing: ${passed}/${n} câu đạt`, [
        `Độ khớp trung bình: <b>${avg}%</b>`,
        'Mẹo: mỗi ngày shadow lại 5 câu khó nhất (Sổ lỗi) ở tốc độ 1.0×.'
      ], () => this.onComplete({ score: passed, total: n }));
    }
  }

  window.Part5Game = Part5Game;
  window.ListenPickGame = ListenPickGame;
  window.ShadowGame = ShadowGame;
  window.ToeicGamesUtil = { normWords, alignHits };
})();
