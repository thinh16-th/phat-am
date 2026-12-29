// app/js/games/toeic-exam.js — 2 engine mô phỏng màn hình TOEIC THI TRÊN MÁY (2026-11-22 [claude])
// 1. Part34Game — Part 3 (hội thoại) / Part 4 (bài nói): xem trước câu hỏi có đếm ngược → nghe (giọng máy,
//    mỗi người nói một giọng khác nhau) → máy đọc câu hỏi → trả lời cả nhóm 3 câu → lời giải + câu chốt + transcript.
// 2. Part7Game  — Part 7: chia đôi màn hình (đoạn văn trái, câu hỏi phải) như thi máy; điện thoại: đoạn văn trên,
//    câu hỏi dính đáy. Back / Next / Mark for review, đồng hồ đã dùng so với mục tiêu, ô vị trí [1]–[4].
// Cùng giao diện với các game cũ: new X(container, { prompt, items, onWrong, onComplete, ... }).
// Chạy offline được: chỉ dùng Web Speech (giọng máy), không gọi mạng.
(function () {
  'use strict';

  const LETTERS = ['A', 'B', 'C', 'D'];

  // ---------- tiện ích chung ----------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function md(s) { // **đậm** và `code` trong lời giải tiếng Việt
    return esc(s)
      .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
      .replace(/`(.*?)`/g, '<code class="font-mono text-emerald-700 dark:text-emerald-300">$1</code>');
  }
  function ansOf(q) { return typeof q.answer === 'number' ? q.answer : q.a; } // nhận cả 'answer' và 'a'
  function short(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 2) + '…' : s; }
  function mmss(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function settings() { return (window.AppStorage && window.AppStorage.getState().settings) || {}; }
  function norm(s) { return String(s || '').toLowerCase().replace(/[’‘]/g, "'").replace(/\*\*/g, '').replace(/\s+/g, ' ').trim(); }

  // Bọc lần xuất hiện đầu tiên của các cụm cần tô trong chuỗi THÔ bằng ký tự đánh dấu \u0001…\u0002
  // (chạy trước esc / định dạng để không cắt ngang thẻ HTML).
  function markRaw(raw, needles) {
    let s = raw;
    (needles || []).forEach(n => {
      const t = String(n || '').trim();
      if (!t) return;
      let at = s.toLowerCase().indexOf(t.toLowerCase());
      if (at < 0) { // thử bỏ dấu ** trong dòng gốc
        const plain = s.replace(/\*\*/g, '');
        const at2 = plain.toLowerCase().indexOf(t.toLowerCase());
        if (at2 < 0) return;
        s = plain; at = at2;
      }
      s = s.slice(0, at) + '\u0001' + s.slice(at, at + t.length) + '\u0002' + s.slice(at + t.length);
    });
    return s;
  }
  const MARK_BASE = 'ins-mark inline-flex items-center justify-center min-w-[1.9rem] h-5 mx-0.5 px-1 rounded-md border font-mono text-[11px] font-bold align-middle ';
  const MARK_CLS = MARK_BASE + 'border-indigo-400 dark:border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300';
  const MARK_GOOD = MARK_BASE + 'border-emerald-500 ring-2 ring-emerald-500 bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200';
  function inline(raw, hl) {
    return esc(markRaw(raw, hl))
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>')
      .replace(/\[([1-4])\]/g, `<span data-mark="$1" class="${MARK_CLS}">[$1]</span>`)
      .replace(/\u0001/g, '<mark class="ev-mark bg-amber-200 dark:bg-amber-700/60 text-inherit rounded px-0.5">')
      .replace(/\u0002/g, '</mark>');
  }

  // Markdown tối giản cho đoạn văn TOEIC: tiêu đề #, bảng |..|, danh sách -, dòng đầu thư (From:/To:/Subject:...),
  // đoạn văn cách bằng dòng trống, xuống dòng giữ nguyên. kind='chat' → mỗi dòng "Tên (giờ): lời" là một tin nhắn.
  const HEAD_RE = /^(From|To|Cc|Subject|Date|Sent|Re|Attachment)\s*:\s*(.*)$/i;
  const CHAT_RE = /^\*{0,2}([^:*()\[\]]{1,40}?)\*{0,2}\s*(?:\(([^)]{1,20})\)|\[([^\]]{1,20})\])?\s*:\s*(.+)$/;
  function renderMd(src, opts) {
    const o = opts || {};
    const hl = o.hl || [];
    const lines = String(src || '').replace(/\r/g, '').split('\n');
    const out = [];
    let para = [], list = [], table = [], heads = [];
    const flushPara = () => { if (para.length) { out.push(`<p class="leading-relaxed">${para.map(l => inline(l, hl)).join('<br>')}</p>`); para = []; } };
    const flushList = () => { if (list.length) { out.push(`<ul class="list-disc pl-5 space-y-0.5">${list.map(l => `<li>${inline(l, hl)}</li>`).join('')}</ul>`); list = []; } };
    const flushHeads = () => {
      if (heads.length) {
        out.push(`<div class="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3 py-2 text-[13px] grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">${
          heads.map(h => `<span class="font-bold text-slate-500 dark:text-slate-400">${esc(h[0])}:</span><span class="text-slate-800 dark:text-slate-200 break-words">${inline(h[1], hl)}</span>`).join('')}</div>`);
        heads = [];
      }
    };
    const flushTable = () => {
      if (!table.length) return;
      const rows = table.filter(r => !/^\|?\s*:?-{2,}/.test(r)).map(r => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim()));
      const [h, ...body] = rows;
      out.push(`<div class="overflow-x-auto"><table class="w-full text-[13px] border-collapse">
        <thead><tr>${h.map(c => `<th class="border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-left font-bold">${inline(c, hl)}</th>`).join('')}</tr></thead>
        <tbody>${body.map(r => `<tr>${r.map(c => `<td class="border border-slate-300 dark:border-slate-700 px-2 py-1 align-top">${inline(c, hl)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>`);
      table = [];
    };
    const flushAll = () => { flushPara(); flushList(); flushTable(); flushHeads(); };

    lines.forEach(line => {
      const t = line.trim();
      if (!t) { flushAll(); return; }
      if (t.startsWith('|')) { flushPara(); flushList(); flushHeads(); table.push(t); return; }
      flushTable();
      const hm = !para.length && !list.length ? t.match(HEAD_RE) : null;
      if (hm) { heads.push([hm[1], hm[2]]); return; }
      flushHeads();
      const h = t.match(/^(#{1,3})\s+(.*)$/);
      if (h) { flushPara(); flushList(); out.push(`<div class="${h[1].length === 1 ? 'text-base' : 'text-sm'} font-extrabold text-slate-900 dark:text-white">${inline(h[2], hl)}</div>`); return; }
      const li = t.match(/^[-*•]\s+(.*)$/);
      if (li) { flushPara(); list.push(li[1]); return; }
      if (o.kind === 'chat') {
        const cm = t.match(CHAT_RE);
        if (cm) {
          flushPara(); flushList();
          const time = cm[2] || cm[3] || '';
          out.push(`<div class="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-100 dark:border-sky-900 px-3 py-2">
            <div class="text-[11px] font-bold text-sky-700 dark:text-sky-300">${esc(cm[1].trim())}${time ? ` <span class="font-mono font-normal opacity-70">${esc(time)}</span>` : ''}</div>
            <div class="leading-relaxed">${inline(cm[4], hl)}</div></div>`);
          return;
        }
      }
      flushList();
      para.push(t);
    });
    flushAll();
    return out.join('');
  }

  function feedbackBox(ok, html) {
    const cls = ok
      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100'
      : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-100';
    return `<div class="p-3.5 rounded-2xl border ${cls} text-sm space-y-1.5">${html}</div>`;
  }

  function summary(container, title, lines, onDone) {
    container.innerHTML = `
      <div class="max-w-md mx-auto p-6 text-center space-y-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div class="text-3xl">🏁</div>
        <h3 class="text-base font-extrabold text-slate-900 dark:text-white">${esc(title)}</h3>
        <div class="text-sm text-slate-600 dark:text-slate-300 space-y-1">${lines.map(l => `<p>${l}</p>`).join('')}</div>
        <button class="tx-done w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md">Tiếp tục bài học →</button>
      </div>`;
    container.querySelector('.tx-done').onclick = onDone;
  }

  // ---------- Giọng đọc theo người nói ----------
  const FEMALE_RE = /female|woman|aria|jenny|zira|samantha|michelle|\bana\b|emma|\bava\b|sonia|libby|susan|hazel|karen|moira|tessa|victoria|allison|catherine|natasha|clara|heera|linda|heather|joanna|salli|kendra|kimberly|\bivy\b|\bamy\b|nicole|olivia|serena|google us english/i;
  const MALE_RE = /\bmale|\bman\b|\bguy\b|david|\bmark\b|christopher|\beric\b|andrew|brian|ryan|roger|steffan|daniel|\balex\b|fred|\btom\b|george|james|william|liam|thomas|matthew|justin|joey|russell|google uk english male/i;
  function genderOf(v) {
    const n = (v && v.name) || '';
    if (FEMALE_RE.test(n)) return 'female';
    if (MALE_RE.test(n)) return 'male';
    return '';
  }
  function allVoices() {
    const t = window.FlashcardTTS;
    if (t && t.getVoices) { const v = t.getVoices(); if (v && v.length) return v; }
    if ('speechSynthesis' in window) return (window.speechSynthesis.getVoices() || []).filter(v => v.lang && /^en/i.test(v.lang));
    return [];
  }
  // speakers: [{id, voice:'male'|'female'}] → { id: {voice, pitch, rateMul, label} }, thêm '_N' cho người dẫn (đọc câu hỏi)
  function assignVoices(speakers) {
    const vs = allVoices();
    const s = settings();
    const base = (s.voiceName && vs.find(v => v.name === s.voiceName)) || (window.FlashcardTTS && window.FlashcardTTS.getAutoVoice && window.FlashcardTTS.getAutoVoice()) || vs[0] || null;
    const used = new Set();
    const map = {};
    const sameGenderCount = {};
    (speakers || []).forEach(sp => {
      const g = sp.voice === 'female' ? 'female' : (sp.voice === 'male' ? 'male' : '');
      const k = sameGenderCount[g] = (sameGenderCount[g] || 0) + 1;
      const cand = vs.find(v => !used.has(v.name) && g && genderOf(v) === g);
      if (cand) {
        used.add(cand.name);
        map[sp.id] = { voice: cand, pitch: 1, rateMul: 1, real: true };
      } else {
        // Không có giọng đúng giới tính → dùng giọng mặc định, đổi cao độ / tốc độ để phân biệt
        const pitch = g === 'male' ? 0.72 : (g === 'female' ? 1.3 : 1);
        map[sp.id] = { voice: base, pitch: Math.max(0.5, Math.min(1.8, pitch + (k - 1) * 0.18)), rateMul: 1 - (k - 1) * 0.06, real: false };
      }
    });
    const narr = vs.find(v => !used.has(v.name)) || base;
    map._N = { voice: narr, pitch: 1, rateMul: 1, real: true };
    return map;
  }

  function stopSpeech() {
    if (window.FlashcardTTS && window.FlashcardTTS.stopVoice) window.FlashcardTTS.stopVoice();
    else if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  // Đọc lần lượt [{text, vp}] ; onLine(i) khi bắt đầu từng dòng ; onDone khi hết. Trả về hàm hủy.
  function speakLines(lines, rate, gapMs, onLine, onDone) {
    let i = 0, cancelled = false, timer = null;
    if (!('speechSynthesis' in window)) {
      if (window.App && window.App.showToast) window.App.showToast('Trình duyệt không hỗ trợ Web Speech — đọc transcript sau khi nộp.', 'error');
      setTimeout(() => { if (!cancelled && onDone) onDone(); }, 50);
      return () => { cancelled = true; };
    }
    stopSpeech();
    function next() {
      if (cancelled) return;
      if (i >= lines.length) { if (onDone) onDone(); return; }
      const idx = i++;
      const ln = lines[idx];
      if (onLine) onLine(idx);
      let done = false;
      const go = () => { if (done || cancelled) return; done = true; clearTimeout(timer); timer = setTimeout(next, gapMs); };
      try {
        const u = new SpeechSynthesisUtterance(ln.text);
        const vp = ln.vp || {};
        if (vp.voice) { u.voice = vp.voice; u.lang = vp.voice.lang || 'en-US'; } else u.lang = 'en-US';
        u.pitch = vp.pitch || 1;
        u.rate = Math.max(0.6, Math.min(1.3, rate * (vp.rateMul || 1)));
        u.onend = go; u.onerror = go;
        window.speechSynthesis.speak(u);
      } catch (e) { go(); return; }
      // dự phòng khi trình duyệt không bắn onend: ước lượng thời lượng
      const words = ln.text.split(/\s+/).length;
      timer = setTimeout(go, 2000 + words * 430 / Math.max(0.6, rate));
    }
    next();
    return () => { cancelled = true; clearTimeout(timer); stopSpeech(); };
  }

  // ============================================================
  // 1. PART 3–4 — hội thoại / bài nói ngắn, 3 câu hỏi
  // ============================================================
  // step: { engine:'part34', prompt, exam?:bool, preview_sec?, answer_sec?, read_questions?:bool, rate?, items:[item] }
  // item: { part?:3|4, speakers:[{id, voice}], script:[{sp, text}], graphic_md?, questions:[{q, options[4], answer, why, key_quote?}] }
  class Part34Game {
    constructor(container, o = {}) {
      this.c = container;
      this.o = o;
      this.prompt = o.prompt || 'Nghe hội thoại và trả lời 3 câu hỏi';
      this.items = (o.items || []).slice();
      this.exam = !!o.exam;                         // true = như thi thật: không nghe lại, hết giờ tự nộp
      this.readQ = o.read_questions !== false;      // máy đọc câu hỏi sau bài nghe như đề thật
      this.onWrong = o.onWrong || (() => {});
      this.onComplete = o.onComplete || (() => {});
      this.i = 0; this.score = 0; this.total = 0; this.replaysAll = 0;
      this.cancel = () => {};
      this.onKey = this.onKey.bind(this);
      document.addEventListener('keydown', this.onKey);
      this.load();
    }

    // Khung #player-step-content được tái sử dụng giữa các bước → kiểm tra GỐC của game còn trong DOM,
    // không chỉ container (tránh đồng hồ / giọng đọc của bước cũ chạy tiếp khi đã sang bước khác).
    alive() { return this.c.isConnected && (!this.root || this.root.isConnected); }

    clearTimers() { clearInterval(this.tick); this.tick = null; }

    load() {
      this.cancel(); this.clearTimers();
      if (this.i >= this.items.length) return this.finish();
      const it = this.items[this.i];
      this.it = it;
      this.vmap = assignVoices(it.speakers);
      this.picks = it.questions.map(() => -1);
      this.active = 0;
      this.phase = 'preview';
      this.replays = 0;
      this.submitted = false;
      const part = it.part || this.o.part || ((it.speakers || []).length >= 2 ? 3 : 4);
      this.part = part;
      const nq = it.questions.length;

      this.c.innerHTML = `
        <div class="w-full mx-auto p-3 sm:p-5 space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 font-mono">PART ${part} · ${part === 3 ? 'HỘI THOẠI' : 'BÀI NÓI'}${this.exam ? ' · THI THẬT' : ''}</span>
            <span class="text-xs font-mono font-bold text-slate-500">Bộ ${this.i + 1}/${this.items.length}</span>
          </div>
          <p class="hidden sm:block text-sm font-bold text-slate-800 dark:text-slate-100">${esc(this.prompt)}</p>
          <div class="p34-status p-3 rounded-2xl border border-violet-200 dark:border-violet-900 bg-violet-50 dark:bg-violet-950/40 text-sm text-violet-900 dark:text-violet-100 space-y-2">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="p34-st-txt font-semibold">👀 Đọc trước câu hỏi…</span>
              <span class="flex gap-2">
                <button class="p34-start px-4 min-h-11 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm">Nghe ngay</button>
                <button class="p34-replay hidden px-4 min-h-11 rounded-xl border border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-300 font-semibold text-sm">Nghe lại</button>
              </span>
            </div>
            <div class="h-1.5 rounded-full bg-violet-200/70 dark:bg-violet-900/60 overflow-hidden"><div class="p34-bar h-full bg-violet-500 transition-[width] duration-200" style="width:100%"></div></div>
            ${this.exam ? '<div class="text-sm">Chỉ nghe 1 lần, hết giờ tự nộp.</div>' : ''}
          </div>
          ${it.graphic_md ? `
            <div class="p-3 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-200 space-y-2">
              <div class="text-[11px] font-bold uppercase tracking-wide text-slate-500">📊 Look at the graphic</div>
              ${renderMd(it.graphic_md)}
            </div>` : ''}
          <div class="p34-nav flex gap-2 lg:hidden">${it.questions.map((q, qi) => `<button type="button" data-tab="${qi}" class="btn-sub flex-1">Câu ${qi + 1}</button>`).join('')}</div>
          <div class="grid gap-3 lg:grid-cols-3">
            ${it.questions.map((q, qi) => `
              <div data-q="${qi}" class="p34-qbox p-3 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 transition">
                <div class="text-sm font-bold text-slate-900 dark:text-white"><span class="font-mono text-violet-600 dark:text-violet-400 mr-1">${qi + 1}.</span>${esc(q.q)}</div>
                <div class="grid gap-2">
                  ${q.options.map((op, k) => `
                    <button data-q="${qi}" data-k="${k}" class="p34-opt w-full p-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-left text-[13px] font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2.5 transition hover:border-violet-400">
                      <span class="p34-letter w-6 h-6 shrink-0 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-[11px] flex items-center justify-center">${LETTERS[k]}</span>
                      <span>${esc(op)}</span>
                    </button>`).join('')}
                </div>
                <div class="p34-qfb"></div>
              </div>`).join('')}
          </div>
          <div class="step-foot"><button type="button" class="p34-submit btn-main w-full" disabled>Nộp ${nq} câu</button></div>
          <div class="p34-fb"></div>
        </div>`;

      this.root = this.c.firstElementChild;
      const $ = (s) => this.c.querySelector(s);
      this.c.querySelectorAll('.p34-opt').forEach(b => { b.onclick = () => this.pick(+b.dataset.q, +b.dataset.k); });
      this.c.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => { this.active = +b.dataset.tab; this.highlightActive(); }; });
      $('.p34-start').onclick = () => this.play();
      $('.p34-replay').onclick = () => this.replay();
      $('.p34-submit').onclick = () => this.submit();
      this.highlightActive();

      // Đếm ngược đọc trước câu hỏi
      const pv = it.preview_sec || this.o.preview_sec || Math.min(20, 4 * nq + (it.graphic_md ? 4 : 0));
      this.countdown(pv, (left) => { $('.p34-st-txt').textContent = `👀 Đọc trước câu hỏi… ${Math.ceil(left)} giây`; }, () => this.play());
    }

    countdown(sec, onTick, onEnd) {
      this.clearTimers();
      const bar = this.c.querySelector('.p34-bar');
      const t0 = Date.now();
      if (bar) { bar.classList.remove('bg-red-500'); bar.classList.add('bg-violet-500'); }
      const step = () => {
        if (!this.alive()) { this.clearTimers(); this.cancel(); return; }
        const left = sec - (Date.now() - t0) / 1000;
        if (bar) {
          bar.style.width = Math.max(0, left / sec * 100) + '%';
          if (left < 4) bar.classList.replace('bg-violet-500', 'bg-red-500');
        }
        if (onTick) onTick(Math.max(0, left));
        if (left <= 0) { this.clearTimers(); onEnd(); }
      };
      step();
      this.tick = setInterval(step, 200);
    }

    audioLines() {
      const it = this.it;
      const lines = it.script.map(l => ({ text: l.text, vp: this.vmap[l.sp] || this.vmap._N, sp: l.sp }));
      return lines;
    }

    play() {
      if (this.submitted || !this.alive()) return;
      this.clearTimers();
      this.phase = 'listen';
      const $ = (s) => this.c.querySelector(s);
      $('.p34-start').classList.add('hidden');
      if (!this.exam) $('.p34-replay').classList.remove('hidden');
      const bar = $('.p34-bar');
      if (bar) { bar.style.width = '100%'; bar.classList.remove('bg-red-500'); bar.classList.add('bg-violet-500'); }
      const lines = this.audioLines();
      const qLines = this.readQ ? this.it.questions.map((q, qi) => ({ text: `Question ${qi + 1}. ${q.q.replace(/^\s*\d+\.\s*/, '')}`, vp: this.vmap._N, sp: '_N' })) : [];
      const all = lines.concat(qLines);
      const rate = this.o.rate || settings().rate || 0.95;
      this.cancel();
      this.cancel = speakLines(all, rate, 380, (idx) => {
        if (!this.alive()) { this.cancel(); return; }
        const st = $('.p34-st-txt');
        if (!st) return;
        if (idx < lines.length) {
          const sp = lines[idx].sp;
          st.textContent = `🎧 Đang nghe… ${idx + 1}/${lines.length} · ${this.part === 3 ? 'Người nói ' + sp : 'Bài nói'}`;
          if (bar) bar.style.width = Math.max(4, 100 - (idx / Math.max(1, lines.length)) * 100) + '%';
        } else {
          st.textContent = `❓ Máy đọc câu hỏi ${idx - lines.length + 1}/${qLines.length}`;
        }
      }, () => this.afterAudio());
    }

    replay() {
      if (this.exam || this.submitted) return;
      this.replays++; this.replaysAll++;
      this.play();
    }

    afterAudio() {
      if (this.submitted || !this.alive()) return;
      this.phase = 'answer';
      const it = this.it;
      const per = it.graphic_md ? 12 : 8; // đề thật: 8 giây/câu, câu có hình 12 giây
      const sec = this.o.answer_sec || per * it.questions.length;
      const st = this.c.querySelector('.p34-st-txt');
      this.countdown(sec, (left) => {
        if (st) st.textContent = `✍️ Thời gian trả lời như thi thật: còn ${Math.ceil(left)} giây`;
      }, () => {
        if (this.exam) { this.submit(true); return; }
        if (st) st.textContent = '⏰ Hết thời gian thi thật — vẫn có thể chọn rồi nộp (luyện tập).';
      });
    }

    highlightActive() {
      this.c.querySelectorAll('.p34-qbox').forEach(b => {
        const on = +b.dataset.q === this.active && !this.submitted;
        b.classList.toggle('border-violet-400', on);
        b.classList.toggle('dark:border-violet-600', on);
        // Điện thoại: chỉ hiện câu đang chọn
        b.classList.toggle('max-lg:hidden', +b.dataset.q !== this.active);
      });
      this.c.querySelectorAll('[data-tab]').forEach(b => {
        const i = +b.dataset.tab;
        b.setAttribute('aria-pressed', String(i === this.active));
        const r = this.submitted ? (this.picks[i] === ansOf(this.it.questions[i]) ? ' ✓' : ' ✗') : this.picks[i] >= 0 ? ' •' : '';
        b.textContent = `Câu ${i + 1}${r}`;
      });
    }

    pick(qi, k) {
      if (this.submitted) return;
      this.picks[qi] = k;
      this.c.querySelectorAll(`.p34-opt[data-q="${qi}"]`).forEach(b => {
        const sel = +b.dataset.k === k;
        b.classList.toggle('border-violet-500', sel);
        b.classList.toggle('bg-violet-50', sel);
        b.classList.toggle('dark:bg-violet-950/50', sel);
        const L = b.querySelector('.p34-letter');
        L.classList.toggle('bg-violet-600', sel); L.classList.toggle('text-white', sel);
      });
      const nextEmpty = this.picks.findIndex(p => p < 0);
      this.active = nextEmpty >= 0 ? nextEmpty : qi;
      this.highlightActive();
      this.c.querySelector('.p34-submit').disabled = this.picks.some(p => p < 0);
    }

    onKey(e) {
      if (!this.alive()) { document.removeEventListener('keydown', this.onKey); return; }
      if (this.submitted) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const key = (e.key || '').toLowerCase();
      if (key === 'r') { e.preventDefault(); if (this.phase === 'preview') this.play(); else this.replay(); return; }
      if (key === 'enter') {
        if (!this.picks.some(p => p < 0)) { e.preventDefault(); this.submit(); }
        return;
      }
      const k = '1234abcd'.indexOf(key);
      if (k >= 0 && key.length === 1) { e.preventDefault(); this.pick(this.active, k % 4); }
    }

    submit(timeout) {
      if (this.submitted) return;
      this.submitted = true;
      this.cancel(); this.clearTimers();
      const it = this.it;
      const $ = (s) => this.c.querySelector(s);
      let right = 0;
      it.questions.forEach((q, qi) => {
        const a = ansOf(q);
        const chosen = this.picks[qi];
        const ok = chosen === a;
        if (ok) right++;
        this.c.querySelectorAll(`.p34-opt[data-q="${qi}"]`).forEach(b => {
          const k = +b.dataset.k;
          b.setAttribute('data-ans', k === a ? 'correct' : (k === chosen ? 'wrong' : 'other'));
          b.disabled = true;
        });
        const box = this.c.querySelector(`.p34-qbox[data-q="${qi}"] .p34-qfb`);
        box.innerHTML = feedbackBox(ok, `
          <b>${ok ? '✓ Đúng' : (chosen < 0 ? `⏰ Bỏ trống — đáp án ${LETTERS[a]}` : `✗ Bạn chọn ${LETTERS[chosen]} — đáp án ${LETTERS[a]}`)}</b>
          ${q.key_quote ? `<div>🔑 Câu chốt: <mark class="bg-amber-200 dark:bg-amber-700/60 text-inherit rounded px-1">${esc(q.key_quote)}</mark></div>` : ''}
          <div>${md(q.why || '')}</div>`);
        if (!ok) {
          this.onWrong({
            word: short(`[P${this.part}] ${q.q}`, 70), ipa: '', rule: q.why || '', ruleId: q.rule || '',
            userAns: chosen >= 0 ? `${LETTERS[chosen]}. ${q.options[chosen]}` : '(bỏ trống)',
            correctAns: `${LETTERS[a]}. ${q.options[a]}${q.key_quote ? ' — "' + q.key_quote + '"' : ''}`
          });
        }
      });
      this.score += right; this.total += it.questions.length;
      const bad = it.questions.findIndex((q, k) => this.picks[k] !== ansOf(q));
      this.active = bad >= 0 ? bad : 0;
      this.highlightActive();
      $('.p34-submit').parentElement.classList.add('hidden');
      $('.p34-replay').classList.add('hidden');
      $('.p34-start').classList.add('hidden');
      $('.p34-st-txt').textContent = timeout ? '⏰ Hết giờ — đã tự nộp.' : '✅ Đã nộp.';
      const bar = $('.p34-bar'); if (bar) bar.style.width = '0%';

      const quotes = it.questions.map(q => q.key_quote).filter(Boolean);
      const transcript = it.script.map((l, li) => `
        <div class="flex gap-2 items-start">
          <span class="shrink-0 w-7 h-6 rounded-lg ${(it.speakers.find(s => s.id === l.sp) || {}).voice === 'female' ? 'bg-pink-100 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300' : 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'} font-mono text-[11px] font-bold flex items-center justify-center">${esc(l.sp)}</span>
          <span class="flex-1 leading-relaxed">${inline(l.text, quotes)}</span>
          <button data-li="${li}" class="p34-line w-11 h-11 shrink-0 rounded-md border border-slate-200 dark:border-slate-700" title="Nghe lại câu này">🔈</button>
        </div>`).join('');
      const fb = $('.p34-fb');
      fb.innerHTML = feedbackBox(right === it.questions.length, `
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <b>${right}/${it.questions.length} câu đúng${this.replays ? ` · nghe lại ${this.replays} lần` : ''}</b>
          <button class="p34-again btn-sub">Nghe lại cả bài</button>
        </div>
        <details class="p34-tr">
          <summary class="inline-flex items-center min-h-11 cursor-pointer text-sm font-bold">Lời thoại, câu chốt tô vàng</summary>
          <div class="mt-2 space-y-1.5 text-[13px] text-slate-800 dark:text-slate-200">${transcript}</div>
        </details>`);
      fb.querySelector('.p34-again').onclick = (e) => {
        e.stopPropagation();
        this.cancel();
        this.cancel = speakLines(this.audioLines(), this.o.rate || settings().rate || 0.95, 380, null, null);
      };
      fb.querySelectorAll('.p34-line').forEach(b => {
        b.onclick = (e) => {
          e.stopPropagation();
          const l = this.audioLines()[+b.dataset.li];
          this.cancel();
          this.cancel = speakLines([l], this.o.rate || settings().rate || 0.95, 0, null, null);
        };
      });
      // Luôn chờ người học bấm Tiếp tục: cần thời gian đọc transcript
      window.AdvanceGate.wait({ isCorrect: false, neutral: true, host: fb.firstElementChild, onNext: () => { this.cancel(); this.i++; this.load(); } });
    }

    finish() {
      this.cancel(); this.clearTimers();
      document.removeEventListener('keydown', this.onKey);
      const n = this.total || 1;
      const pct = Math.round(this.score / n * 100);
      summary(this.c, `Part 3–4: ${this.score}/${this.total} câu đúng (${pct}%)`, [
        this.replaysAll ? `Đã nghe lại <b>${this.replaysAll}</b> lần — lần sau thử bật chế độ thi (chỉ nghe 1 lần).` : '✅ Không nghe lại lần nào — đúng nhịp thi thật.',
        pct >= 80 ? '✅ Bắt ý tốt! Giữ thói quen đọc câu hỏi trước khi nghe.' : '⚠️ Câu sai đã vào Sổ lỗi — đọc lại câu chốt trong transcript.'
      ], () => this.onComplete({ score: this.score, total: this.total }));
    }
  }

  // ============================================================
  // 2. PART 7 — đọc hiểu, chia đôi màn hình như thi máy
  // ============================================================
  // step: { engine:'part7', prompt, items:[item] }
  // item: { passages:[{title?, kind, body_md}], questions:[{q, options[4], answer, why, evidence?}], time_sec? }
  const KIND_LABEL = {
    email: '✉️ E-mail', notice: '📢 Thông báo', chat: '💬 Tin nhắn', article: '📰 Bài báo', form: '📝 Biểu mẫu',
    ad: '🏷️ Quảng cáo', schedule: '🗓️ Lịch trình', letter: '✉️ Thư', memo: '🗒️ Bản ghi nhớ', webpage: '🌐 Trang web',
    review: '⭐ Đánh giá', invoice: '🧾 Hóa đơn'
  };
  function isInsertQ(q) { return (q.options || []).length === 4 && q.options.every(o => /^\s*\[[1-4]\]\s*$/.test(o)); }

  class Part7Game {
    constructor(container, o = {}) {
      this.c = container;
      this.o = o;
      this.prompt = o.prompt || 'Đọc và trả lời câu hỏi';
      this.items = (o.items || []).slice();
      this.onWrong = o.onWrong || (() => {});
      this.onComplete = o.onComplete || (() => {});
      this.i = 0; this.score = 0; this.total = 0; this.usedAll = 0; this.targetAll = 0;
      this.onKey = this.onKey.bind(this);
      document.addEventListener('keydown', this.onKey);
      this.load();
    }

    // Khung #player-step-content được tái sử dụng giữa các bước → kiểm tra GỐC của game còn trong DOM,
    // không chỉ container (tránh đồng hồ / giọng đọc của bước cũ chạy tiếp khi đã sang bước khác).
    alive() { return this.c.isConnected && (!this.root || this.root.isConnected); }

    load() {
      clearInterval(this.tick);
      if (this.i >= this.items.length) return this.finish();
      const it = this.items[this.i];
      this.it = it;
      this.qi = 0;
      this.picks = it.questions.map(() => -1);
      this.marks = it.questions.map(() => false);
      this.submitted = false;
      this.target = it.time_sec || this.o.time_sec || 60 * it.questions.length;
      this.t0 = Date.now();
      const np = it.passages.length;
      const label = np >= 3 ? 'BA ĐOẠN' : (np === 2 ? 'ĐOẠN KÉP' : 'ĐOẠN ĐƠN');

      this.c.innerHTML = `
        <div class="p7-root w-full mx-auto p-3 sm:p-5" data-pane="pass">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-mono">PART 7 · ${label}</span>
            <span class="text-xs font-mono font-bold text-slate-500">Bộ ${this.i + 1}/${this.items.length}</span>
          </div>
          <div class="flex items-center gap-2">
            <span class="p7-clock text-xs font-mono font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">⏱ 0:00 / ${mmss(this.target)}</span>
            <div class="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"><div class="p7-bar h-full bg-amber-500 transition-[width] duration-300" style="width:0%"></div></div>
          </div>
          <div class="flex gap-2 lg:hidden" role="radiogroup" aria-label="Phần đang xem"><button type="button" role="radio" data-pane-btn="pass" aria-checked="true" class="btn-sub flex-1">Bài đọc</button><button type="button" role="radio" data-pane-btn="q" aria-checked="false" class="btn-sub flex-1">Câu hỏi</button></div>
          <div class="p7-panes">
            <div class="p7-pass space-y-3">${this.passagesHtml([])}</div>
            <div class="p7-qpanel rounded-2xl border border-slate-200 dark:border-slate-800 p-3 sm:p-4 space-y-3"></div>
          </div>
        </div>`;
      this.root = this.c.firstElementChild;
      this.root.querySelectorAll('[data-pane-btn]').forEach(b => { b.onclick = () => this.pane(b.dataset.paneBtn); });
      this.renderQ();
      this.tick = setInterval(() => this.updateClock(), 500);
    }

    pane(p) {
      this.root.dataset.pane = p;
      this.root.querySelectorAll('[data-pane-btn]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.paneBtn === p)));
    }

    passagesHtml(hl, goodMarks) {
      const it = this.it;
      return it.passages.map((p, pi) => `
        <div class="p-3 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[14px] text-slate-800 dark:text-slate-200 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-bold uppercase tracking-wide text-slate-500">${KIND_LABEL[p.kind] || '📄 Văn bản'}${it.passages.length > 1 ? ` · ${pi + 1}/${it.passages.length}` : ''}</span>
          </div>
          ${p.title ? `<div class="text-sm font-extrabold text-slate-900 dark:text-white">${esc(p.title)}</div>` : ''}
          ${renderMd(p.body_md, { kind: p.kind, hl })}
        </div>`).join('').replace(/data-mark="([1-4])" class="[^"]*"/g, (m, n) =>
        (goodMarks || []).includes(n) ? `data-mark="${n}" class="${MARK_GOOD}"` : m);
    }

    updateClock() {
      if (!this.alive()) { clearInterval(this.tick); return; }
      if (this.submitted) return;
      const used = (Date.now() - this.t0) / 1000;
      const clock = this.c.querySelector('.p7-clock');
      const bar = this.c.querySelector('.p7-bar');
      const over = used > this.target;
      if (clock) {
        clock.textContent = `⏱ ${mmss(used)} / ${mmss(this.target)}${over ? ' · quá giờ' : ''}`;
        clock.classList.toggle('text-red-600', over);
      }
      if (bar) {
        bar.style.width = Math.min(100, used / this.target * 100) + '%';
        bar.classList.toggle('bg-red-500', over);
        bar.classList.toggle('bg-amber-500', !over);
      }
    }

    navHtml() {
      return `<div class="flex flex-wrap gap-1.5">${this.it.questions.map((q, k) => {
        let cls = 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300';
        if (this.submitted) cls = this.picks[k] === ansOf(q) ? 'border-emerald-500 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200' : 'border-red-500 bg-red-100 dark:bg-red-900/50 text-red-800 dark:text-red-200';
        else if (this.picks[k] >= 0) cls = 'border-amber-500 bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-100';
        const cur = k === this.qi ? ' ring-2 ring-offset-1 ring-slate-900 dark:ring-white dark:ring-offset-slate-900' : '';
        return `<button data-go="${k}" class="p7-go relative w-11 h-11 rounded-lg border-2 font-mono text-xs font-bold ${cls}${cur}">${k + 1}${this.marks[k] ? '<span class="absolute -top-1.5 -right-1.5 text-[10px]">🚩</span>' : ''}</button>`;
      }).join('')}</div>`;
    }

    renderQ() {
      const it = this.it;
      const q = it.questions[this.qi];
      const a = ansOf(q);
      const chosen = this.picks[this.qi];
      const n = it.questions.length;
      const answered = this.picks.filter(p => p >= 0).length;
      const panel = this.c.querySelector('.p7-qpanel');
      let fb = '';
      if (this.submitted) {
        const ok = chosen === a;
        fb = feedbackBox(ok, `
          <b>${ok ? '✓ Đúng' : (chosen < 0 ? `Bỏ trống — đáp án ${LETTERS[a]}` : `✗ Bạn chọn ${LETTERS[chosen]} — đáp án ${LETTERS[a]}`)}</b>
          ${q.evidence ? `<div>🔎 Bằng chứng: <mark class="bg-amber-200 dark:bg-amber-700/60 text-inherit rounded px-1">${esc(q.evidence)}</mark></div>` : ''}
          <div>${md(q.why || '')}</div>`);
      }
      panel.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-slate-500">Câu ${this.qi + 1}/${n} · đã chọn ${answered}/${n}</span>
          ${this.submitted ? '' : `<button class="p7-mark text-sm px-3 min-h-11 rounded-lg border ${this.marks[this.qi] ? 'border-red-400 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40' : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'} font-semibold">${this.marks[this.qi] ? 'Bỏ đánh dấu' : 'Đánh dấu'}</button>`}
        </div>
        ${this.navHtml()}
        <div class="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white leading-relaxed">${inline(q.q, [])}</div>
        ${q.sentence ? `<div class="text-[13px] italic p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 text-indigo-900 dark:text-indigo-100">"${esc(q.sentence)}"</div>` : ''}
        <div class="space-y-2">
          ${q.options.map((op, k) => {
            let ans = '';
            if (this.submitted) ans = ` data-ans="${k === a ? 'correct' : (k === chosen ? 'wrong' : 'other')}"`;
            const sel = !this.submitted && k === chosen;
            return `<button data-k="${k}"${ans} ${this.submitted ? 'disabled' : ''} class="p7-opt w-full p-2.5 rounded-xl border-2 ${sel ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'} text-left text-[13px] sm:text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2.5 transition hover:border-amber-400">
              <span class="w-6 h-6 shrink-0 rounded-lg ${sel ? 'bg-amber-500 text-white' : 'bg-slate-100 dark:bg-slate-800'} font-mono text-[11px] flex items-center justify-center">${LETTERS[k]}</span>
              <span>${esc(op)}</span>
            </button>`;
          }).join('')}
        </div>
        <div class="p7-fb">${fb}</div>
        <div class="step-foot flex items-center justify-between gap-2">
          <button class="p7-back btn-sub" ${this.qi === 0 ? 'disabled' : ''}>Trước</button>
          ${this.submitted
            ? `<span class="text-[11px] text-slate-500">${this.score}/${this.total} đúng tới giờ</span>`
            : `<button class="p7-submit btn-main !min-h-11 flex-1 !px-2 !text-sm">Nộp bài</button>`}
          <button class="p7-next btn-sub" ${this.qi === n - 1 ? 'disabled' : ''}>Sau</button>
        </div>
        ${this.submitted ? '<div class="p7-done"></div>' : ''}`;

      panel.querySelectorAll('.p7-opt').forEach(b => { b.onclick = () => this.pick(+b.dataset.k); });
      panel.querySelectorAll('.p7-go').forEach(b => { b.onclick = () => this.go(+b.dataset.go); });
      const $ = (s) => panel.querySelector(s);
      $('.p7-back').onclick = () => this.go(this.qi - 1);
      $('.p7-next').onclick = () => this.go(this.qi + 1);
      if ($('.p7-mark')) $('.p7-mark').onclick = () => { this.marks[this.qi] = !this.marks[this.qi]; this.renderQ(); };
      if ($('.p7-submit')) $('.p7-submit').onclick = () => this.submit();

      // Sau khi nộp: tô bằng chứng + ô vị trí đúng trong đoạn văn của câu đang xem
      if (this.submitted) {
        const good = isInsertQ(q) ? [String(q.options[a]).replace(/[^\d]/g, '')] : [];
        const pass = this.c.querySelector('.p7-pass');
        pass.innerHTML = this.passagesHtml(q.evidence ? [q.evidence] : [], good);
        const m = pass.querySelector('.ev-mark') || pass.querySelector('.ring-emerald-500');
        if (m && m.scrollIntoView) { try { m.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* noop */ } }
        this.gateDone();
      }
    }

    gateDone() {
      const host = this.c.querySelector('.p7-done');
      if (!host) return;
      host.innerHTML = `<div class="p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-700 dark:text-slate-200">
        Bộ này: <b>${this.setRight}/${this.it.questions.length}</b> đúng · thời gian <b>${mmss(this.used)}</b> / mục tiêu ${mmss(this.target)} ${this.used <= this.target ? '✅' : '⚠️ chậm'}. Bấm số câu để xem lời giải từng câu.</div>`;
      window.AdvanceGate.wait({ isCorrect: false, neutral: true, host: host.firstElementChild, onNext: () => { this.i++; this.load(); } });
    }

    go(k) {
      if (k < 0 || k >= this.it.questions.length) return;
      this.qi = k;
      this.renderQ();
    }

    pick(k) {
      if (this.submitted) return;
      this.picks[this.qi] = k;
      this.renderQ();
    }

    onKey(e) {
      if (!this.alive()) { document.removeEventListener('keydown', this.onKey); return; }
      if (this.submitted) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const key = (e.key || '').toLowerCase();
      if (key === 'n') { e.preventDefault(); this.go(this.qi + 1); return; }
      if (key === 'b') { e.preventDefault(); this.go(this.qi - 1); return; }
      if (key === 'm') { e.preventDefault(); this.marks[this.qi] = !this.marks[this.qi]; this.renderQ(); return; }
      const k = '1234'.indexOf(key);
      if (k >= 0 && key.length === 1) { e.preventDefault(); this.pick(k); }
    }

    submit() {
      if (this.submitted) return;
      const empty = this.picks.filter(p => p < 0).length;
      const flagged = this.marks.filter(Boolean).length;
      if ((empty || flagged) && !window.confirm(`${empty ? `Còn ${empty} câu bỏ trống. ` : ''}${flagged ? `${flagged} câu đang đánh dấu 🚩. ` : ''}Vẫn nộp?`)) return;
      this.submitted = true;
      clearInterval(this.tick);
      this.used = (Date.now() - this.t0) / 1000;
      this.usedAll += this.used; this.targetAll += this.target;
      this.updateClockFinal();
      const it = this.it;
      let right = 0;
      it.questions.forEach((q, k) => {
        const a = ansOf(q), chosen = this.picks[k];
        if (chosen === a) { right++; return; }
        this.onWrong({
          word: short(`[P7] ${q.q}`, 70), ipa: '', rule: q.why || '', ruleId: q.rule || '',
          userAns: chosen >= 0 ? `${LETTERS[chosen]}. ${q.options[chosen]}` : '(bỏ trống)',
          correctAns: `${LETTERS[a]}. ${q.options[a]}${q.evidence ? ' — "' + short(q.evidence, 90) + '"' : ''}`
        });
      });
      this.pane('q');
      this.setRight = right;
      this.score += right; this.total += it.questions.length;
      const firstWrong = this.picks.findIndex((p, k) => p !== ansOf(it.questions[k]));
      this.qi = firstWrong >= 0 ? firstWrong : 0;
      this.renderQ();
    }

    updateClockFinal() {
      const clock = this.c.querySelector('.p7-clock');
      if (clock) clock.textContent = `⏱ ${mmss(this.used)} / ${mmss(this.target)} · đã nộp`;
    }

    finish() {
      clearInterval(this.tick);
      document.removeEventListener('keydown', this.onKey);
      const n = this.total || 1;
      const pct = Math.round(this.score / n * 100);
      const perQ = this.usedAll / n;
      summary(this.c, `Part 7: ${this.score}/${this.total} câu đúng (${pct}%)`, [
        `Thời gian: <b>${mmss(this.usedAll)}</b> / mục tiêu ${mmss(this.targetAll)} · ${perQ.toFixed(0)} giây/câu`,
        this.usedAll <= this.targetAll ? '✅ Kịp tốc độ thi (Part 7 ≈ 1 phút/câu).' : '⚠️ Chậm hơn mục tiêu — đọc câu hỏi trước, rồi quét đoạn văn tìm từ khóa.',
        pct >= 80 ? '' : '⚠️ Câu sai đã vào Sổ lỗi kèm câu bằng chứng.'
      ].filter(Boolean), () => this.onComplete({ score: this.score, total: this.total }));
    }
  }

  window.Part34Game = Part34Game;
  window.Part7Game = Part7Game;
  window.ToeicExamUtil = { renderMd, assignVoices, genderOf, isInsertQ };
})();
