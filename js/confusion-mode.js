// app/js/confusion-mode.js — Chế độ "Âm dễ nhầm" (2026-11-15 [claude])
// Quiz nghe-chọn lặp vô hạn trên các cặp từ dễ nhầm, gom từ 3 nguồn:
//   1. content/confusables.json — hồ sơ lỗi cá nhân (BASEMENT.md §5)
//   2. Mọi bước minpair trong các bài đã có nội dung (gom lúc chạy, không chép dữ liệu)
//   3. Sổ lỗi: các lần chọn nhầm từ A thành từ B (userAns/correctAns đều là từ đơn)
// Một vòng = số câu lộ trình còn thiếu (mặc định 20); % ghi vào shared:done tính trên các câu gần nhất trong ngày (Progress.answer). Cặp làm sai được chèn lại sau 3 và 8 câu.
// Phím: 1/← chọn trái · 2/→ chọn phải · R nghe lại · Enter/Space sang câu (khi đã trả lời).
(function () {
  'use strict';

  const SESSION_LESSON_ID = 'CONFUSE';
  const SINGLE_WORD = /^[A-Za-z]+(['-][A-Za-z]+)?$/;

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function normWord(p) {
    if (!p) return null;
    if (typeof p === 'string') return { w: p, ipa: '' };
    return { w: p.w, ipa: p.ipa || '', tts: p.tts, cardId: p.cardId || null };
  }

  function pairKey(a, b) {
    return [a.w.toLowerCase(), b.w.toLowerCase()].sort().join('|');
  }

  class ConfusionMode {
    constructor() {
      this.groups = [];       // [{ id, title, tip, source, pairs: [{a, b, diff, why, rule, lessonId}] }]
      this.selected = null;   // Set id nhóm đã chọn (null = chưa khởi tạo)
      this.queue = [];
      this.pool = [];
      this.current = null;
      this.answered = false;
      this.stats = null;
      this.keyHandler = null;
    }

    // ---------- Gom dữ liệu ----------
    async loadGroups() {
      const groups = [];

      // 1. Hồ sơ lỗi cá nhân
      try {
        const res = await fetch('./content/confusables.json');
        if (res.ok) {
          const data = await res.json();
          (data.groups || []).forEach(g => groups.push({
            id: g.id,
            title: g.title,
            tip: g.tip || '',
            source: 'personal',
            pairs: (g.pairs || []).map(p => ({ a: normWord(p[0]), b: normWord(p[1]), diff: '', why: g.tip || '', rule: '', lessonId: '' }))
          }));
        }
      } catch (e) {
        console.error('[CONFUSE] Lỗi tải confusables.json:', e);
      }

      // 2. Cặp minpair trong bài học
      if (window.LessonPlayer) {
        const lessons = await window.LessonPlayer.loadLessonsWithContent(null);
        lessons.forEach(l => {
          const pairs = [];
          (l.steps || []).filter(st => st.engine === 'minpair').forEach(st => (st.items || []).forEach(it => {
            const a = normWord((it.pair || [])[0]);
            const b = normWord((it.pair || [])[1]);
            if (a && b && a.w && b.w) pairs.push({ a, b, diff: it.diff || '', why: it.why || '', rule: it.rule || '', lessonId: l.id });
          }));
          if (pairs.length) {
            groups.push({ id: 'L-' + l.id, title: `${l.id} · ${l.title}`, tip: '', source: 'lesson', pairs });
          }
        });
      }

      // 3. Từ đã nghe nhầm trong Sổ lỗi — chỉ nhận cặp có trong nguồn 1–2 (loại đáp án kiểu nhãn rổ, câu quiz)
      const knownPairs = new Set();
      groups.forEach(g => g.pairs.forEach(p => knownPairs.add(pairKey(p.a, p.b))));
      const seen = new Set();
      const mistakePairs = [];
      const mistakes = (window.AppStorage && window.AppStorage.getState().mistakes) || [];
      mistakes.forEach(m => {
        const u = String(m.userAns || '').trim();
        const c = String(m.correctAns || '').trim();
        if (!SINGLE_WORD.test(u) || !SINGLE_WORD.test(c) || u.toLowerCase() === c.toLowerCase()) return;
        const a = { w: c, ipa: m.ipa || '' };
        const b = { w: u, ipa: '' };
        const k = pairKey(a, b);
        if (seen.has(k) || !knownPairs.has(k)) return;
        seen.add(k);
        mistakePairs.push({ a, b, diff: '', why: m.rule || '', rule: m.ruleId || '', lessonId: m.lessonId || '' });
      });
      if (mistakePairs.length) {
        groups.unshift({ id: 'M-mine', title: 'Từ tôi đã nghe nhầm (Sổ lỗi)', tip: '', source: 'mistakes', pairs: mistakePairs });
      }

      // Bổ sung IPA còn thiếu từ các nhóm khác
      const ipaMap = {};
      groups.forEach(g => g.pairs.forEach(p => [p.a, p.b].forEach(x => { if (x.ipa) ipaMap[x.w.toLowerCase()] = x.ipa; })));
      groups.forEach(g => g.pairs.forEach(p => [p.a, p.b].forEach(x => { if (!x.ipa) x.ipa = ipaMap[x.w.toLowerCase()] || ''; })));

      this.groups = groups;
      if (!this.selected) {
        this.selected = new Set(groups.filter(g => g.source !== 'lesson').map(g => g.id));
        if (this.selected.size === 0) groups.forEach(g => this.selected.add(g.id));
      }
    }

    // ---------- Màn chọn nhóm ----------
    async render() {
      const root = document.getElementById('confuse-root');
      if (!root) return;
      this.stopLoop();
      root.innerHTML = '<div class="p-8 text-center text-xs text-slate-400">Đang gom các cặp âm dễ nhầm…</div>';
      await this.loadGroups();
      this.renderPicker(root);
      // Vào từ "Âm hôm nay": chơi ngay một nhóm, không đổi các nhóm đang chọn
      const only = this.only; this.only = null;
      if (only && window.App.screen() === 'scr-confuse' && this.groups.some(g => g.id === only)) {
        const keep = this.selected;
        this.selected = new Set([only]); this.start(); this.selected = keep;
      }
    }
    openGroup(id) { this.only = id; window.App.showScreen('scr-confuse'); }

    renderPicker(root) {
      const total = this.countSelectedPairs();
      const size = window.Progress.roundSize('confuse', 20);
      const best = window.SprintGame ? window.SprintGame.best() : 0;
      const chip = g => `<button type="button" role="checkbox" aria-checked="${this.selected.has(g.id)}" class="btn-sub !justify-start text-left" onclick="ConfusionMode.toggleGroup('${g.id}')" title="${esc(g.pairs.slice(0, 4).map(p => p.a.w + '/' + p.b.w).join(', '))}">${esc(g.title)}</button>`;
      const mine = this.groups.filter(g => g.source !== 'lesson'), les = this.groups.filter(g => g.source === 'lesson');
      const open = root.querySelector('#confuse-groups details[open]'), gopen = root.querySelector('#confuse-groups[open]');
      root.innerHTML = `<div class="space-y-3">
        <div class="flex items-center gap-1 min-h-11">
          <button type="button" onclick="App.showScreen('scr-practice')" class="grid place-items-center w-11 h-11 -ml-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Quay lại"><svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m7-7-7 7 7 7"/></svg></button>
          <h2 class="flex-1 text-lg font-extrabold text-slate-900 dark:text-white">Âm dễ nhầm</h2>
        </div>
        <section class="card-x p-4 sm:p-5 space-y-3">
          <p class="text-[15px] text-slate-700 dark:text-slate-200">Nghe một từ, chọn đúng từ đó. Cặp sai sẽ quay lại.</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" id="confuse-start" onclick="ConfusionMode.start()" ${total ? '' : 'disabled'} class="btn-main flex-1 sm:flex-none">Bắt đầu ${size} câu</button>
            ${window.SprintGame ? `<button type="button" onclick="SprintGame.start(SprintGame.ALL)" class="btn-sub !min-h-12" title="60 giây, trộn mọi cặp">60 giây${best ? `, kỷ lục ${best}` : ''}</button>` : ''}
          </div>
        </section>
        <details id="confuse-groups" class="set-card set-group" ${gopen ? 'open' : ''}><summary>Nhóm âm, đang chọn ${total} cặp</summary><div class="px-3 pb-3 space-y-2">
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${mine.map(chip).join('')}</div>
          ${les.length ? `<details ${open ? 'open' : ''}><summary class="inline-flex items-center min-h-11 cursor-pointer text-sm font-semibold text-slate-600 dark:text-slate-300">Thêm cặp trong bài học (${les.length})</summary><div class="grid sm:grid-cols-2 gap-2 pt-1 max-h-72 overflow-y-auto">${les.map(chip).join('')}</div></details>` : ''}
        </div></details></div>`;
    }

    countSelectedPairs() {
      const keys = new Set();
      this.groups.filter(g => this.selected.has(g.id)).forEach(g => g.pairs.forEach(p => keys.add(pairKey(p.a, p.b))));
      return keys.size;
    }

    toggleGroup(id) {
      if (this.selected.has(id)) this.selected.delete(id); else this.selected.add(id);
      const root = document.getElementById('confuse-root'), y = (root.querySelector('details .overflow-y-auto') || {}).scrollTop || 0;
      this.renderPicker(root);
      const box = root.querySelector('details .overflow-y-auto'); if (box) box.scrollTop = y;
    }

    // ---------- Vòng lặp quiz ----------
    start() {
      const byKey = new Map();
      this.groups.filter(g => this.selected.has(g.id)).forEach(g => g.pairs.forEach(p => {
        const k = pairKey(p.a, p.b);
        const cur = byKey.get(k);
        // Giữ bản có lời giải đầy đủ nhất
        if (!cur || (!cur.diff && p.diff)) byKey.set(k, Object.assign({ groupTitle: g.title, tip: g.tip }, p));
      }));
      this.pool = Array.from(byKey.values());
      if (!this.pool.length) return;
      if (window.FlashcardTTS && window.FlashcardTTS.prefetch) {
        window.FlashcardTTS.prefetch(this.pool.flatMap(p => [p.a.tts || p.a.w, p.b.tts || p.b.w]));
      }
      this.queue = shuffle(this.pool);
      this.stats = { n: 0, ok: 0, streak: 0, best: 0, size: window.Progress.roundSize('confuse', 20), wrong: {} };
      this.bindKeys();
      this.nextQuestion();
    }

    bindKeys() {
      this.unbindKeys();
      this.keyHandler = (e) => {
        if (!this.current || e.repeat) return;
        const scr = document.getElementById('scr-confuse');
        if (!scr || scr.classList.contains('hidden')) return;
        const k = e.key;
        if (k === 'r' || k === 'R') { e.preventDefault(); this.replay(); return; }
        if (this.answered) return;
        if (k === '1' || k === 'ArrowLeft') { e.preventDefault(); this.choose(0); }
        else if (k === '2' || k === 'ArrowRight') { e.preventDefault(); this.choose(1); }
        else if (k === ' ') { e.preventDefault(); this.replay(); }
      };
      window.addEventListener('keydown', this.keyHandler);
    }

    unbindKeys() {
      if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }

    stopLoop() {
      this.unbindKeys();
      if (window.AdvanceGate) window.AdvanceGate.cancel();
      this.current = null;
    }

    nextQuestion() {
      if (this.stats.n >= this.stats.size) { this.stop(); return; }
      if (!this.queue.length) this.queue = shuffle(this.pool);
      const p = this.queue.shift();
      const targetIdx = Math.random() < 0.5 ? 0 : 1;
      const options = Math.random() < 0.5 ? [p.a, p.b] : [p.b, p.a];
      this.current = { pair: p, target: targetIdx === 0 ? p.a : p.b, options };
      this.answered = false;
      this.renderQuestion();
      this.replay();
    }

    replay() {
      if (this.current && window.FlashcardTTS) {
        const t = this.current.target;
        window.FlashcardTTS.speak(t.tts || t.w);
      }
    }

    renderQuestion() {
      const root = document.getElementById('confuse-root');
      if (!root || !this.current) return;
      const s = this.stats;
      const q = this.current;
      root.innerHTML = `
        <div class="max-w-2xl w-full mx-auto space-y-4 select-none">
          <div class="flex items-center justify-between gap-3">
            <div class="text-[15px] font-bold text-slate-900 dark:text-white tabular-nums">Còn ${s.size - s.n} câu <span class="font-semibold text-slate-500 dark:text-slate-400">${s.n ? `đúng ${s.ok}/${s.n}` : ''}</span></div>
            <button type="button" onclick="ConfusionMode.stop()" class="btn-sub">Dừng</button>
          </div>
          <div class="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"><div class="h-full bg-emerald-500" style="width:${s.n / s.size * 100}%"></div></div>

          <div class="text-center space-y-3">
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Bạn nghe được từ nào?</h3>
            <button onclick="ConfusionMode.replay()" class="px-5 py-3 rounded-3xl bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white transition inline-flex items-center gap-2">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
              <span class="text-base font-bold">Nghe lại</span>
            </button>
          </div>

          <div class="grid grid-cols-2 gap-4">
            ${q.options.map((o, i) => `
              <button id="confuse-opt-${i}" ${this.answered ? window.speakAttr(o.tts || o.w) : ''} onclick="ConfusionMode.choose(${i})" class="confuse-opt p-5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-500 transition shadow-sm text-center space-y-1 active:scale-98">
                <div class="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono">${esc(o.w)}</div>
                <div class="confuse-ipa text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 ${this.answered ? '' : 'invisible'}">${esc(o.ipa || '')}</div>
                <div class="hidden md:block text-xs text-slate-500 dark:text-slate-400">phím ${i + 1}</div>
              </button>`).join('')}
          </div>

          <div id="confuse-feedback" class="hidden p-4 rounded-2xl border text-sm space-y-1"></div>
        </div>
      `;
    }

    choose(idx) {
      if (!this.current || this.answered) return;
      this.answered = true;
      const q = this.current;
      const chosen = q.options[idx];
      const isCorrect = chosen.w === q.target.w;
      const s = this.stats;
      s.n++;
      window.Progress.answer('confuse', isCorrect, 20);
      if (isCorrect) { s.ok++; s.streak++; s.best = Math.max(s.best, s.streak); } else { s.streak = 0; }

      // Điểm nhớ (thẻ gốc trong bài, nếu có)
      if (q.target.cardId && window.AppStorage && window.MemCore) {
        const today = new Date().toISOString().slice(0, 10);
        const rev = window.MemCore.applyReview(window.AppStorage.getCard(q.target.cardId), isCorrect, 'minpair', today);
        window.AppStorage.saveCard(q.target.cardId, rev.card);
      }

      // Hiện IPA + cho rê chuột nghe từng từ
      q.options.forEach((o, i) => {
        const btn = document.getElementById('confuse-opt-' + i);
        if (!btn) return;
        btn.setAttribute('data-speak', o.tts || o.w);
        const ipa = btn.querySelector('.confuse-ipa');
        if (ipa) ipa.classList.remove('invisible');
        // data-ans: CSS trong index.html (class Tailwind thêm sau bị border-slate-* có sẵn đè mất)
        btn.setAttribute('data-ans', o.w === q.target.w ? 'correct' : 'wrong');
      });

      const fb = document.getElementById('confuse-feedback');
      const explain = [q.pair.diff, q.pair.why && q.pair.why !== q.pair.diff ? q.pair.why : '']
        .filter(Boolean).map(esc).join(' — ') || esc(q.pair.tip || '');
      if (isCorrect) {
        fb.className = 'p-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-sm space-y-1';
        fb.innerHTML = `<div class="font-bold">✓ Đúng: <b>${esc(q.target.w)}</b> ${esc(q.target.ipa)}</div>${explain ? `<div>${explain}</div>` : ''}`;
      } else {
        fb.className = 'p-4 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-sm space-y-1.5';
        fb.innerHTML = `
          <div class="font-bold">✗ Từ được đọc là <b>${esc(q.target.w)}</b> ${esc(q.target.ipa)} — bạn chọn <b>${esc(chosen.w)}</b> ${esc(chosen.ipa)}</div>
          ${explain ? `<div>${explain}</div>` : ''}
          <div class="flex flex-wrap gap-2 pt-1">
            ${[q.target, chosen].map(o => `<button ${window.speakAttr(o.tts || o.w)} onclick="FlashcardTTS.speak(${window.jsStr(o.tts || o.w)})" class="px-3 min-h-11 rounded-lg bg-white/70 dark:bg-slate-900/60 border border-red-200 dark:border-red-900 font-mono font-bold">🔊 ${esc(o.w)} ${esc(o.ipa)}</button>`).join('')}
          </div>`;
        // Cặp sai quay lại sau 3 câu và 8 câu
        this.queue.splice(Math.min(3, this.queue.length), 0, q.pair);
        this.queue.splice(Math.min(8, this.queue.length), 0, q.pair);
        const k = pairKey(q.pair.a, q.pair.b);
        s.wrong[k] = s.wrong[k] || { pair: q.pair, n: 0 };
        s.wrong[k].n++;
        if (window.AppStorage) {
          window.AppStorage.addMistake({
            word: q.target.w,
            ipa: q.target.ipa || '',
            lessonId: q.pair.lessonId || SESSION_LESSON_ID,
            rule: q.pair.why || q.pair.diff || q.pair.tip || '',
            ruleId: q.pair.rule || '',
            userAns: chosen.w,
            correctAns: q.target.w
          });
        }
      }

      window.AdvanceGate.wait({ isCorrect, host: fb, delayOk: 1000, onNext: () => this.nextQuestion() });
    }

    stop() {
      const s = this.stats;
      this.stopLoop();
      const root = document.getElementById('confuse-root');
      if (!root || !s) { this.render(); return; }
      if (!s.n) { this.render(); return; }
      const pct = Math.round((s.ok / s.n) * 100), full = s.n >= s.size;
      const worst = Object.values(s.wrong).sort((x, y) => y.n - x.n).slice(0, 4);
      const w1 = o => `<button type="button" onclick="FlashcardTTS.speak(${window.jsStr(o.tts || o.w)})" class="min-h-11 px-2 rounded-lg font-bold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800">${esc(o.w)} <span class="font-normal text-emerald-700 dark:text-emerald-300">${esc(o.ipa)}</span></button>`;
      root.innerHTML = `
        <div class="card-x max-w-xl w-full mx-auto p-4 sm:p-6 space-y-4">
          <div class="text-center space-y-1">${window.Mascot.html(full && pct >= 80 ? 'happy' : 'an', 'w-24 h-24 mx-auto')}
            <h3 class="text-xl font-extrabold text-slate-900 dark:text-white">Đúng ${s.ok}/${s.n} câu, ${pct}%</h3>
            ${full ? '' : `<p class="text-sm text-slate-500 dark:text-slate-400">Dừng sớm, còn ${s.size - s.n} câu mới hết vòng</p>`}
          </div>
          ${worst.length ? `<div><h4 class="text-sm font-semibold text-slate-600 dark:text-slate-300">Cặp còn nhầm</h4><ul>${worst.map(w => `<li class="todo flex items-center justify-between gap-2"><span>${w1(w.pair.a)}${w1(w.pair.b)}</span><span class="text-sm text-red-600 dark:text-red-400">sai ${w.n}</span></li>`).join('')}</ul></div>` : ''}
          <div class="flex gap-2"><button type="button" onclick="ConfusionMode.render()" class="btn-sub flex-1 !min-h-12">Xong</button>
            <button type="button" onclick="ConfusionMode.start()" class="btn-main flex-1 !px-3">Thêm vòng nữa</button></div>
        </div>`;
      if (window.Daily) window.Daily.flushCelebrations(700);
    }
  }

  window.ConfusionMode = new ConfusionMode();
})();
