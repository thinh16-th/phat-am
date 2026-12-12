// app/js/confusion-mode.js — Chế độ "Âm dễ nhầm" (2026-11-15 [claude])
// Quiz nghe-chọn lặp vô hạn trên các cặp từ dễ nhầm, gom từ 3 nguồn:
//   1. content/confusables.json — hồ sơ lỗi cá nhân (BASEMENT.md §5)
//   2. Mọi bước minpair trong các bài đã có nội dung (gom lúc chạy, không chép dữ liệu)
//   3. Sổ lỗi: các lần chọn nhầm từ A thành từ B (userAns/correctAns đều là từ đơn)
// Vòng lặp: hết hàng đợi → trộn lại và chạy tiếp. Cặp làm sai được chèn lại sau 3 và 8 câu.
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
    }

    renderPicker(root) {
      const total = this.countSelectedPairs();
      const section = (src, label) => {
        const gs = this.groups.filter(g => g.source === src);
        if (!gs.length) return '';
        return `
          <div class="space-y-2">
            <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">${label}</div>
            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              ${gs.map(g => `
                <label class="p-3 rounded-xl border ${this.selected.has(g.id) ? 'border-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'} flex items-start gap-3 cursor-pointer transition hover:border-emerald-400">
                  <input type="checkbox" class="mt-0.5 accent-emerald-600" ${this.selected.has(g.id) ? 'checked' : ''} onchange="ConfusionMode.toggleGroup('${g.id}', this.checked)">
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-slate-800 dark:text-slate-100">${esc(g.title)} <span class="font-mono text-slate-400 font-semibold">· ${g.pairs.length} cặp</span></div>
                    <div class="text-[11px] text-slate-500 mt-0.5 truncate">${g.pairs.slice(0, 4).map(p => `${esc(p.a.w)}/${esc(p.b.w)}`).join(' · ')}${g.pairs.length > 4 ? ' …' : ''}</div>
                  </div>
                </label>`).join('')}
            </div>
          </div>`;
      };

      root.innerHTML = `
        <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 class="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">Âm dễ nhầm · Quiz lặp</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Nghe một từ trong cặp, chọn từ bạn nghe được. Chạy vòng lặp đến khi bạn bấm Dừng; cặp làm sai sẽ quay lại sớm hơn.</p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button onclick="ConfusionMode.selectAll(true)" class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">Chọn hết</button>
            <button onclick="ConfusionMode.selectAll(false)" class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">Bỏ hết</button>
            <button onclick="ConfusionMode.start()" ${total ? '' : 'disabled'} class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-xs shadow-md transition">▶ Bắt đầu loop (${total} cặp)</button>
          </div>
        </div>
        ${section('mistakes', 'Từ chính bạn đã chọn nhầm')}
        ${section('personal', 'Hồ sơ lỗi của tôi (BASEMENT §5)')}
        ${section('lesson', 'Cặp tối thiểu trong các bài học')}
      `;
      if (window.SprintGame) window.SprintGame.mountEntry(root, this);
    }

    countSelectedPairs() {
      const keys = new Set();
      this.groups.filter(g => this.selected.has(g.id)).forEach(g => g.pairs.forEach(p => keys.add(pairKey(p.a, p.b))));
      return keys.size;
    }

    toggleGroup(id, on) {
      if (on) this.selected.add(id); else this.selected.delete(id);
      this.renderPicker(document.getElementById('confuse-root'));
    }

    selectAll(on) {
      this.selected = new Set(on ? this.groups.map(g => g.id) : []);
      this.renderPicker(document.getElementById('confuse-root'));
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
      this.stats = { n: 0, ok: 0, streak: 0, best: 0, round: 1, wrong: {} };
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
      if (!this.queue.length) {
        this.queue = shuffle(this.pool);
        this.stats.round++;
      }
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
      const pct = s.n ? Math.round((s.ok / s.n) * 100) : 0;
      const q = this.current;
      root.innerHTML = `
        <div class="max-w-2xl w-full mx-auto space-y-5 select-none">
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-mono">ÂM DỄ NHẦM</span>
              <span class="text-[11px] text-slate-500 truncate max-w-[16rem]">${esc(q.pair.groupTitle)}</span>
            </div>
            <div class="flex items-center gap-3 text-[11px] font-mono font-bold text-slate-500">
              <span title="Vòng lặp">Vòng ${s.round}</span>
              <span title="Đúng / đã làm">${s.ok}/${s.n} (${pct}%)</span>
              <span title="Chuỗi đúng liên tiếp" class="text-amber-600">🔥 ${s.streak}</span>
              <button onclick="ConfusionMode.stop()" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-sans">■ Dừng</button>
            </div>
          </div>

          <div class="text-center space-y-3">
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Bạn nghe được từ nào?</h3>
            <button onclick="ConfusionMode.replay()" class="px-5 py-3 rounded-3xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-lg shadow-emerald-600/30 transition inline-flex items-center gap-2">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
              <span class="text-xs font-bold">Nghe lại <span class="font-mono opacity-70">(R / Space)</span></span>
            </button>
          </div>

          <div class="grid grid-cols-2 gap-4">
            ${q.options.map((o, i) => `
              <button id="confuse-opt-${i}" ${this.answered ? window.speakAttr(o.tts || o.w) : ''} onclick="ConfusionMode.choose(${i})" class="confuse-opt p-5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-500 transition shadow-sm text-center space-y-1 active:scale-98">
                <div class="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono">${esc(o.w)}</div>
                <div class="confuse-ipa text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 ${this.answered ? '' : 'invisible'}">${esc(o.ipa || '')}</div>
                <div class="text-[10px] text-slate-400 font-mono">phím ${i + 1} / ${i === 0 ? '←' : '→'}</div>
              </button>`).join('')}
          </div>

          <div id="confuse-feedback" class="hidden p-4 rounded-2xl border text-xs space-y-1"></div>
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
        fb.className = 'p-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs space-y-1';
        fb.innerHTML = `<div class="font-bold">✓ Đúng: <b>${esc(q.target.w)}</b> ${esc(q.target.ipa)}</div>${explain ? `<div>${explain}</div>` : ''}`;
      } else {
        fb.className = 'p-4 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs space-y-1.5';
        fb.innerHTML = `
          <div class="font-bold">✗ Từ được đọc là <b>${esc(q.target.w)}</b> ${esc(q.target.ipa)} — bạn chọn <b>${esc(chosen.w)}</b> ${esc(chosen.ipa)}</div>
          ${explain ? `<div>${explain}</div>` : ''}
          <div class="flex flex-wrap gap-2 pt-1">
            ${[q.target, chosen].map(o => `<button ${window.speakAttr(o.tts || o.w)} onclick="FlashcardTTS.speak(${window.jsStr(o.tts || o.w)})" class="px-3 py-1.5 rounded-lg bg-white/70 dark:bg-slate-900/60 border border-red-200 dark:border-red-900 font-mono font-bold">🔊 ${esc(o.w)} ${esc(o.ipa)}</button>`).join('')}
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
      const pct = s.n ? Math.round((s.ok / s.n) * 100) : 0;
      const worst = Object.values(s.wrong).sort((x, y) => y.n - x.n).slice(0, 10);
      root.innerHTML = `
        <div class="max-w-xl w-full mx-auto p-6 space-y-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-center space-y-1">
            <div class="text-3xl">🎧</div>
            <h3 class="text-lg font-extrabold text-slate-900 dark:text-white">Kết thúc phiên Âm dễ nhầm</h3>
            <p class="text-xs text-slate-500">${s.n} câu · đúng ${s.ok} (${pct}%) · chuỗi dài nhất ${s.best} · ${s.round} vòng</p>
          </div>
          ${worst.length ? `
            <div class="space-y-2">
              <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Cặp còn nhầm (đã lưu vào Sổ lỗi)</div>
              ${worst.map(w => `
                <div class="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div class="font-mono text-sm font-bold text-slate-800 dark:text-slate-100">
                    <span ${window.speakAttr(w.pair.a.tts || w.pair.a.w)} class="cursor-default">${esc(w.pair.a.w)} <span class="text-emerald-600 text-xs">${esc(w.pair.a.ipa)}</span></span>
                    <span class="text-slate-400 mx-1">↔</span>
                    <span ${window.speakAttr(w.pair.b.tts || w.pair.b.w)} class="cursor-default">${esc(w.pair.b.w)} <span class="text-emerald-600 text-xs">${esc(w.pair.b.ipa)}</span></span>
                  </div>
                  <span class="text-xs font-bold text-red-500">sai ${w.n}×</span>
                </div>`).join('')}
            </div>` : '<div class="text-center text-xs font-bold text-emerald-600">Không sai cặp nào. Tuyệt vời!</div>'}
          <div class="flex gap-3">
            <button onclick="ConfusionMode.render()" class="flex-1 py-3 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800">← Chọn nhóm khác</button>
            <button onclick="ConfusionMode.start()" class="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md">🔄 Loop tiếp</button>
          </div>
        </div>`;
    }
  }

  window.ConfusionMode = new ConfusionMode();
})();
