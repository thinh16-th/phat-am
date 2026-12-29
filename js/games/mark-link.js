// app/js/games/mark-link.js — Game Đánh dấu điểm nối âm (Mark Linking)
// Giúp học viên nhận diện và kích hoạt phản xạ nối âm Phụ âm + Nguyên âm (C+V)
(function () {
  'use strict';

  class MarkLinkGame {
    constructor(container, options = {}) {
      this.container = container;
      this.prompt = options.prompt || 'Chạm vào điểm nối âm (C+V) giữa các từ:';
      this.items = (options.items || []).slice();
      this.onComplete = options.onComplete || (() => {});
      this.onWrong = options.onWrong || (() => {});
      this.label = options.label || 'LINKING SOUNDS (C+V)';
      this.slotLabel = options.slotLabel || 'nối';
      this.customLabel = !!options.label;

      this.currentIndex = 0;
      this.score = 0;
      this.selectedLinks = new Set();
      this.isEvaluated = false;

      this.initUI();
      this.loadItem(0);
    }

    initUI() {
      this.container.innerHTML = `
        <div class="mark-link-game-wrapper max-w-xl w-full mx-auto p-4 sm:p-6 space-y-6 select-none animate-in fade-in duration-200">
          
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-mono">
              ${this.label}
            </span>
            <span id="mark-link-progress-text" class="text-sm font-bold text-slate-500 dark:text-slate-400 tabular-nums"></span>
          </div>

          <div class="text-center space-y-3">
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">${this.prompt}</h3>
            
            <div class="flex justify-center items-center gap-3">
              <button id="mark-link-btn-audio" class="p-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-md transition flex items-center gap-2">
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
                <span class="text-xs font-bold pr-1">Nghe câu</span>
              </button>
            </div>
          </div>

          <!-- Tokens & Linking Arc Display -->
          <div class="bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-center gap-y-6 gap-x-2">
            <div id="mark-link-tokens-container" class="flex flex-wrap items-center justify-center gap-y-4">
              <!-- Rendered by JS -->
            </div>
          </div>

          <!-- Action Button -->
          <div class="flex justify-center">
            <button id="mark-link-check-btn" class="px-8 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 text-white font-extrabold text-xs shadow-md transition active:scale-95">
              Kiểm tra
            </button>
          </div>

          <!-- Explanation box -->
          <div id="mark-link-explanation" class="hidden p-4 rounded-2xl border text-xs space-y-1 transition">
          </div>
        </div>
      `;
    }

    loadItem(index) {
      if (index >= this.items.length) {
        this.renderFinish();
        return;
      }

      this.currentIndex = index;
      this.selectedLinks.clear();
      this.isEvaluated = false;
      const q = this.items[index];

      const prog = document.getElementById('mark-link-progress-text');
      if (prog) prog.innerText = `Còn ${this.items.length - index} câu`;

      const audioBtn = document.getElementById('mark-link-btn-audio');
      if (audioBtn) {
        const fullText = (q.tokens || []).join(' ') || q.w || '';
        audioBtn.onclick = () => {
          if (window.TTS) window.TTS.speak(q.tts || fullText);
        };
        setTimeout(() => {
          if (window.TTS) window.TTS.speak(q.tts || fullText);
        }, 150);
      }

      const exp = document.getElementById('mark-link-explanation');
      if (exp) exp.className = 'hidden';

      const checkBtn = document.getElementById('mark-link-check-btn');
      if (checkBtn) {
        checkBtn.innerText = 'Kiểm tra';
        checkBtn.className = 'px-8 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 text-white font-extrabold text-xs shadow-md transition active:scale-95';
        checkBtn.onclick = () => this.evaluateAnswer();
      }

      const container = document.getElementById('mark-link-tokens-container');
      if (!container) return;

      const tokens = q.tokens || [];
      let html = '';

      for (let i = 0; i < tokens.length; i++) {
        html += `
          <span class="text-xl sm:text-2xl font-black font-mono text-slate-800 dark:text-slate-100 px-2 py-1">
            ${tokens[i]}
          </span>
        `;
        if (i < tokens.length - 1) {
          // Linking slot between tokens[i] and tokens[i+1]
          html += `
            <button onclick="window.ActiveMarkLinkGame.toggleLink(${i})" id="mark-slot-${i}" class="mark-slot-btn px-2.5 py-1.5 mx-1 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-cyan-500 hover:bg-cyan-50 dark:hover:bg-cyan-950/40 text-slate-400 hover:text-cyan-600 font-mono text-base font-bold transition flex items-center gap-1 active:scale-95">
              <span class="arc-icon text-lg">⁀</span>
              <span class="arc-label text-[10px] hidden sm:inline">${this.slotLabel}</span>
            </button>
          `;
        }
      }

      container.innerHTML = html;
      window.ActiveMarkLinkGame = this;
    }

    toggleLink(slotIndex) {
      if (this.isEvaluated) return;
      const btn = document.getElementById(`mark-slot-${slotIndex}`);
      if (!btn) return;

      if (this.selectedLinks.has(slotIndex)) {
        this.selectedLinks.delete(slotIndex);
        btn.className = 'mark-slot-btn px-2.5 py-1.5 mx-1 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-400 font-mono text-base font-bold transition flex items-center gap-1 active:scale-95';
      } else {
        this.selectedLinks.add(slotIndex);
        btn.className = 'mark-slot-btn px-2.5 py-1.5 mx-1 rounded-xl border-2 border-cyan-500 bg-cyan-100 dark:bg-cyan-950/80 text-cyan-800 dark:text-cyan-200 font-mono text-base font-bold shadow-sm transition flex items-center gap-1 active:scale-95';
      }
    }

    evaluateAnswer() {
      if (this.isEvaluated) return;
      this.isEvaluated = true;

      const q = this.items[this.currentIndex];
      const correctLinks = new Set(q.links || []);
      
      let isCorrect = this.selectedLinks.size === correctLinks.size;
      for (const link of this.selectedLinks) {
        if (!correctLinks.has(link)) {
          isCorrect = false;
          break;
        }
      }

      // Memory update via MODE_W.mark_link (0.7)
      if (q.cardId && window.AppStorage && window.MemCore) {
        const today = new Date().toISOString().slice(0, 10);
        const curCard = window.AppStorage.getCard(q.cardId);
        const rev = window.MemCore.applyReview(curCard, isCorrect, 'mark_link', today);
        window.AppStorage.saveCard(q.cardId, rev.card);
      }
      // Đếm 1 lượt pa cho mục tiêu ngày (game này không qua AdvanceGate — ENGAGEMENT_SPEC §2)
      try { if (window.Shared && window.Shared.tick) window.Shared.tick('pa', 1); } catch (e) { /* phụ */ }

      // Highlight slots
      const tokens = q.tokens || [];
      for (let i = 0; i < tokens.length - 1; i++) {
        const btn = document.getElementById(`mark-slot-${i}`);
        if (!btn) continue;
        const shouldBeLinked = correctLinks.has(i);
        const userSelected = this.selectedLinks.has(i);

        if (shouldBeLinked && userSelected) {
          btn.className = 'mark-slot-btn px-2.5 py-1.5 mx-1 rounded-xl border-2 border-emerald-500 bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-200 font-mono text-base font-bold shadow-sm';
        } else if (shouldBeLinked && !userSelected) {
          btn.className = 'mark-slot-btn px-2.5 py-1.5 mx-1 rounded-xl border-2 border-amber-500 bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-200 font-mono text-base font-bold animate-pulse';
        } else if (!shouldBeLinked && userSelected) {
          btn.className = 'mark-slot-btn px-2.5 py-1.5 mx-1 rounded-xl border-2 border-red-500 bg-red-100 dark:bg-red-950/80 text-red-800 dark:text-red-200 font-mono text-base font-bold';
        }
      }

      const slotName = (i) => `${tokens[i]}‿${tokens[i + 1]}`;
      const correctTxt = Array.from(correctLinks).sort((a, b) => a - b).map(slotName).join(', ') || '(không có)';
      const answerLabel = this.customLabel ? 'Đáp án' : 'Điểm nối âm đúng';
      const exp = document.getElementById('mark-link-explanation');
      if (exp) {
        exp.classList.remove('hidden');
        if (isCorrect) {
          this.score++;
          exp.className = 'p-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs space-y-1';
          exp.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✓</span> Chính xác! ${answerLabel}: <b>${correctTxt}</b></div>
            ${q.ipa ? `<div class="font-mono">${q.ipa}</div>` : ''}
            <div>${q.why || ''}</div>
          `;
        } else {
          this.onWrong({
            word: (q.tokens || []).join(' '),
            ipa: q.ipa || '',
            rule: q.why || 'Sai điểm nối âm',
            ruleId: q.rule || '',
            userAns: Array.from(this.selectedLinks).sort((a, b) => a - b).map(slotName).join(', ') || '(không chọn)',
            correctAns: correctTxt
          });

          exp.className = 'p-4 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs space-y-1';
          exp.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✗</span> Chưa đúng. ${answerLabel}: <b>${correctTxt}</b></div>
            ${q.ipa ? `<div class="font-mono">${q.ipa}</div>` : ''}
            <div>${q.why || ''}</div>
          `;
        }
      }

      // Cung nối ‿ tự vẽ giữa các từ được nối (js/speech-fx.js) — chỉ game nối âm (nhãn mặc định), không áp cho biến thể nhãn khác
      if (exp && window.SpeechFx && !this.customLabel && correctLinks.size) {
        exp.insertAdjacentHTML('afterbegin', window.SpeechFx.linkStrip(tokens, [...correctLinks]));
        window.SpeechFx.playLinks(exp);
      }

      const checkBtn = document.getElementById('mark-link-check-btn');
      if (checkBtn) {
        checkBtn.innerText = 'Câu tiếp theo →';
        checkBtn.className = 'px-8 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md transition active:scale-95';
        checkBtn.onclick = () => {
          this.loadItem(this.currentIndex + 1);
        };
      }
    }

    renderFinish() {
      const pct = Math.round((this.score / this.items.length) * 100);
      this.container.innerHTML = `
        <div class="p-8 max-w-md mx-auto text-center space-y-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm animate-in zoom-in-95 duration-200">
          <div class="w-16 h-16 rounded-2xl bg-cyan-100 dark:bg-cyan-950/80 text-cyan-600 mx-auto flex items-center justify-center text-3xl font-bold">
            ⚡
          </div>
          <h3 class="text-lg font-extrabold text-slate-900 dark:text-white">Hoàn thành phần luyện ${this.customLabel ? this.label : 'nối âm'}!</h3>
          <p class="text-xs text-slate-500">Kết quả: <b class="text-cyan-600 dark:text-cyan-400 font-mono text-sm">${this.score}/${this.items.length} (${pct}%)</b></p>
          <button id="mark-link-finish-btn" class="w-full py-3 rounded-2xl bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs shadow-md transition">
            Bước tiếp theo →
          </button>
        </div>
      `;

      const btn = document.getElementById('mark-link-finish-btn');
      if (btn) {
        btn.onclick = () => {
          this.onComplete({ score: this.score, total: this.items.length, pct });
        };
      }
    }
  }

  window.MarkLinkGame = MarkLinkGame;
})();
