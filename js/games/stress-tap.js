// app/js/games/stress-tap.js — Game Chạm âm tiết nhấn (Stress Tap)
// Từ: hiện từng âm tiết, chạm âm tiết được nhấn. Câu: hiện từng từ, chạm các từ được nhấn (chọn nhiều).
// Item: { w, cardId?, syl: [...], a: [chỉ số] | chỉ số, ipa?, why, rule, tts? }
(function () {
  'use strict';

  const CHIP = 'stress-chip px-3 py-2 rounded-2xl border-2 font-black font-mono text-xl sm:text-2xl transition active:scale-95 ';
  const CHIP_IDLE = CHIP + 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-100 hover:border-orange-400';
  const CHIP_SEL = CHIP + 'border-orange-500 bg-orange-100 dark:bg-orange-950/70 text-orange-800 dark:text-orange-200 shadow-sm';
  const CHIP_OK = CHIP + 'border-emerald-500 bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-200';
  const CHIP_MISS = CHIP + 'border-amber-500 bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-200 animate-pulse';
  const CHIP_WRONG = CHIP + 'border-red-500 bg-red-100 dark:bg-red-950/80 text-red-800 dark:text-red-200 line-through';

  function toSet(a) {
    if (Array.isArray(a)) return new Set(a);
    if (typeof a === 'number') return new Set([a]);
    return new Set();
  }

  class StressTapGame {
    constructor(container, options = {}) {
      this.container = container;
      this.prompt = options.prompt || 'Chạm vào âm tiết được nhấn:';
      this.items = (options.items || []).slice();
      this.onComplete = options.onComplete || (() => {});
      this.onWrong = options.onWrong || (() => {});
      this.currentIndex = 0;
      this.score = 0;
      this.selected = new Set();
      this.isEvaluated = false;
      this.initUI();
      this.loadItem(0);
    }

    initUI() {
      this.container.innerHTML = `
        <div class="stress-tap-wrapper max-w-xl w-full mx-auto p-4 sm:p-6 space-y-6 select-none animate-in fade-in duration-200">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 font-mono">Trọng âm</span>
            <span id="stress-progress" class="text-sm font-bold text-slate-500 dark:text-slate-400 tabular-nums"></span>
          </div>
          <div class="text-center space-y-3">
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">${this.prompt}</h3>
            <div class="flex justify-center">
              <button id="stress-btn-audio" class="p-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-md transition flex items-center gap-2">
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
                <span class="text-xs font-bold pr-1">Nghe</span>
              </button>
            </div>
          </div>
          <div class="bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8">
            <div id="stress-chips" class="flex flex-wrap items-center justify-center gap-2"></div>
            <div id="stress-hint" class="text-center text-[11px] text-slate-400 mt-4"></div>
          </div>
          <div class="flex justify-center">
            <button id="stress-check-btn" class="px-8 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white font-extrabold text-xs shadow-md transition active:scale-95">Kiểm tra</button>
          </div>
          <div id="stress-explanation" class="hidden"></div>
        </div>
      `;
    }

    speak(q) {
      if (window.TTS) window.TTS.speak(q.tts || q.w || (q.syl || []).join(' '));
    }

    loadItem(index) {
      if (index >= this.items.length) { this.renderFinish(); return; }
      this.currentIndex = index;
      this.selected.clear();
      this.isEvaluated = false;
      const q = this.items[index];
      const multi = toSet(q.a).size > 1;
      const isSentence = (q.syl || []).length > 0 && (q.w || '').trim().split(/\s+/).length === (q.syl || []).length && (q.syl || []).length > 1 && /\s/.test(q.w || '');

      document.getElementById('stress-progress').innerText = `Còn ${this.items.length - index} từ`;
      const audioBtn = document.getElementById('stress-btn-audio');
      audioBtn.onclick = () => this.speak(q);
      setTimeout(() => this.speak(q), 150);

      document.getElementById('stress-hint').innerText = isSentence
        ? `Từ: ${q.w} · chọn ${multi ? 'các từ' : 'từ'} được nhấn`
        : `Từ: ${q.w || ''} · ${multi ? 'chọn mọi âm tiết nhấn' : 'chọn 1 âm tiết nhấn chính'}`;

      const exp = document.getElementById('stress-explanation');
      exp.className = 'hidden';

      const chips = document.getElementById('stress-chips');
      chips.innerHTML = (q.syl || []).map((sy, i) => `
        ${i > 0 && !isSentence ? '<span class="text-slate-300 font-bold">·</span>' : ''}
        <button id="stress-chip-${i}" class="${CHIP_IDLE}">${sy}</button>
      `).join('');
      (q.syl || []).forEach((_, i) => {
        document.getElementById(`stress-chip-${i}`).onclick = () => this.toggle(i, multi);
      });

      const btn = document.getElementById('stress-check-btn');
      btn.innerText = 'Kiểm tra';
      btn.className = 'px-8 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white font-extrabold text-xs shadow-md transition active:scale-95';
      btn.onclick = () => this.evaluate();
    }

    toggle(i, multi) {
      if (this.isEvaluated) return;
      if (this.selected.has(i)) {
        this.selected.delete(i);
      } else {
        if (!multi) {
          this.selected.forEach(j => { const el = document.getElementById(`stress-chip-${j}`); if (el) el.className = CHIP_IDLE; });
          this.selected.clear();
        }
        this.selected.add(i);
      }
      const el = document.getElementById(`stress-chip-${i}`);
      if (el) el.className = this.selected.has(i) ? CHIP_SEL : CHIP_IDLE;
    }

    evaluate() {
      if (this.isEvaluated) return;
      if (this.selected.size === 0) {
        if (window.App && window.App.showToast) window.App.showToast('Hãy chạm chọn ít nhất 1 ô trước khi kiểm tra.', 'info');
        return;
      }
      this.isEvaluated = true;
      const q = this.items[this.currentIndex];
      const ans = toSet(q.a);
      const syl = q.syl || [];
      let ok = this.selected.size === ans.size;
      this.selected.forEach(i => { if (!ans.has(i)) ok = false; });

      if (q.cardId && window.AppStorage && window.MemCore) {
        const today = new Date().toISOString().slice(0, 10);
        const rev = window.MemCore.applyReview(window.AppStorage.getCard(q.cardId), ok, 'stress_tap', today);
        window.AppStorage.saveCard(q.cardId, rev.card);
      }
      // Đếm 1 lượt pa cho mục tiêu ngày (game này không qua AdvanceGate — ENGAGEMENT_SPEC §2)
      try { if (window.Shared && window.Shared.tick) window.Shared.tick('pa', 1); } catch (e) { /* phụ */ }

      syl.forEach((_, i) => {
        const el = document.getElementById(`stress-chip-${i}`);
        if (!el) return;
        const inA = ans.has(i), sel = this.selected.has(i);
        el.className = inA && sel ? CHIP_OK : inA ? CHIP_MISS : sel ? CHIP_WRONG : CHIP_IDLE;
      });

      const sep = /\s/.test(q.w || '') ? ' ' : '·';
      const pattern = syl.map((s, i) => ans.has(i) ? s.toUpperCase() : s).join(sep);
      const exp = document.getElementById('stress-explanation');
      if (ok) {
        this.score++;
        exp.className = 'p-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs space-y-1';
        exp.innerHTML = `<div class="font-bold">✓ Chính xác! <span class="font-mono">${pattern}</span> ${q.ipa ? `<span class="font-mono">${q.ipa}</span>` : ''}</div><div>${q.why || ''}</div>`;
      } else {
        this.onWrong({
          word: q.w || syl.join(''),
          ipa: q.ipa || '',
          rule: q.why || 'Sai vị trí nhấn',
          ruleId: q.rule || '',
          userAns: syl.map((s, i) => this.selected.has(i) ? s.toUpperCase() : s).join(sep),
          correctAns: pattern
        });
        exp.className = 'p-4 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs space-y-1';
        exp.innerHTML = `<div class="font-bold">✗ Chưa đúng. Đáp án: <span class="font-mono">${pattern}</span> ${q.ipa ? `<span class="font-mono">${q.ipa}</span>` : ''}</div><div>${q.why || ''}</div>`;
      }

      // Hạt trọng âm (js/speech-fx.js): hạt to = âm tiết nhấn; nhịp chia đều, bấm "Nghe nhịp" để nghe lại
      if (window.SpeechFx && syl.length > 1) {
        exp.insertAdjacentHTML('beforeend', window.SpeechFx.beads(syl, ans, { text: q.tts || q.w || syl.join('') }));
        window.SpeechFx.playBeads(exp, true);
      }

      const btn = document.getElementById('stress-check-btn');
      btn.innerText = 'Câu tiếp theo →';
      btn.className = 'px-8 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md transition active:scale-95';
      btn.onclick = () => this.loadItem(this.currentIndex + 1);
    }

    renderFinish() {
      const pct = this.items.length ? Math.round((this.score / this.items.length) * 100) : 100;
      this.container.innerHTML = `
        <div class="p-8 max-w-md mx-auto text-center space-y-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="w-16 h-16 rounded-2xl bg-orange-100 dark:bg-orange-950/80 text-orange-600 mx-auto flex items-center justify-center text-3xl font-bold">🎯</div>
          <h3 class="text-lg font-extrabold text-slate-900 dark:text-white">Hoàn thành phần luyện trọng âm!</h3>
          <p class="text-xs text-slate-500">Kết quả: <b class="text-orange-600 font-mono text-sm">${this.score}/${this.items.length} (${pct}%)</b></p>
          <button id="stress-finish-btn" class="w-full py-3 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs shadow-md transition">Bước tiếp theo →</button>
        </div>
      `;
      document.getElementById('stress-finish-btn').onclick = () => this.onComplete({ score: this.score, total: this.items.length, pct });
    }
  }

  window.StressTapGame = StressTapGame;
})();
