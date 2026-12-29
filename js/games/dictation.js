// app/js/games/dictation.js — Game Nghe & Chép Chính Tả (Dictation)
// Luyện tai nghe phân biệt âm và phản xạ viết chính tả âm cuối / âm nối
(function () {
  'use strict';

  class DictationGame {
    constructor(container, options = {}) {
      this.container = container;
      this.prompt = options.prompt || 'Nghe và nhập từ/cụm từ bạn nghe được:';
      this.items = (options.items || []).slice();
      this.onComplete = options.onComplete || (() => {});
      this.onWrong = options.onWrong || (() => {});

      this.currentIndex = 0;
      this.score = 0;
      this.isEvaluated = false;

      this.initUI();
      this.loadItem(0);
    }

    initUI() {
      this.container.innerHTML = `
        <div class="dictation-game-wrapper max-w-xl w-full mx-auto p-4 sm:p-6 space-y-6 select-none animate-in fade-in duration-200">
          
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-mono">
              Nghe và gõ
            </span>
            <span id="dictation-progress-text" class="text-sm font-bold text-slate-500 dark:text-slate-400 tabular-nums"></span>
          </div>

          <div class="text-center space-y-4">
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">${this.prompt}</h3>
            
            <div class="flex justify-center items-center gap-3">
              <button id="dictation-btn-audio" class="p-4 rounded-3xl bg-amber-700 hover:bg-amber-800 active:scale-95 text-white shadow-lg shadow-amber-500/30 transition flex items-center gap-2">
                <svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
                <span class="text-xs font-bold pr-1">Nghe phát âm</span>
              </button>
            </div>
          </div>

          <!-- Input area -->
          <div class="space-y-3">
            <div id="dictation-sentence-context" class="text-center text-sm font-semibold text-slate-600 dark:text-slate-400"></div>
            
            <form id="dictation-form" onsubmit="event.preventDefault(); window.ActiveDictationGame.evaluateAnswer();" class="flex gap-2 max-w-md mx-auto">
              <input type="text" id="dictation-input" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Nhập từ nghe được..." class="flex-1 px-4 py-3 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-base focus:border-amber-500 focus:outline-none transition shadow-sm" />
              <button type="submit" id="dictation-submit-btn" class="px-5 min-h-12 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white font-bold text-xs shadow-md transition active:scale-95">
                Kiểm tra
              </button>
            </form>
          </div>

          <!-- Explanation box -->
          <div id="dictation-explanation" class="hidden p-4 rounded-2xl border text-xs space-y-1 transition">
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
      this.isEvaluated = false;
      const q = this.items[index];

      const prog = document.getElementById('dictation-progress-text');
      if (prog) prog.innerText = `Còn ${this.items.length - index} câu`;

      const contextEl = document.getElementById('dictation-sentence-context');
      if (contextEl) {
        contextEl.innerHTML = q.context ? q.context.replace('___', '<span class="underline decoration-amber-500 decoration-2 font-mono font-bold text-slate-900 dark:text-white">_____</span>') : '';
      }

      const input = document.getElementById('dictation-input');
      if (input) {
        input.value = '';
        input.disabled = false;
        input.focus();
      }

      const audioBtn = document.getElementById('dictation-btn-audio');
      if (audioBtn) {
        const speakText = q.tts || q.w || q.sentence || '';
        audioBtn.onclick = () => {
          if (window.TTS) window.TTS.speak(speakText);
        };
        setTimeout(() => {
          if (window.TTS) window.TTS.speak(speakText);
        }, 150);
      }

      const exp = document.getElementById('dictation-explanation');
      if (exp) exp.className = 'hidden';

      const submitBtn = document.getElementById('dictation-submit-btn');
      if (submitBtn) {
        submitBtn.innerText = 'Kiểm tra';
        submitBtn.className = 'px-5 min-h-12 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white font-bold text-xs shadow-md transition active:scale-95';
        submitBtn.onclick = (e) => {
          if (this.isEvaluated) {
            e.preventDefault();
            this.loadItem(this.currentIndex + 1);
          }
        };
      }

      window.ActiveDictationGame = this;
    }

    evaluateAnswer() {
      if (this.isEvaluated) {
        this.loadItem(this.currentIndex + 1);
        return;
      }

      const input = document.getElementById('dictation-input');
      if (!input) return;

      const userText = input.value.trim().toLowerCase().replace(/[‘’`´]/g, "'").replace(/[.,!?;:"]/g, '').replace(/\s+/g, ' ');
      const q = this.items[this.currentIndex];
      const targetText = (q.w || q.target || '').trim().toLowerCase().replace(/[‘’`´]/g, "'").replace(/[.,!?;:"]/g, '').replace(/\s+/g, ' ');

      if (!userText) {
        input.focus();
        return;
      }

      this.isEvaluated = true;
      input.disabled = true;

      const isCorrect = userText === targetText;
      const exp = document.getElementById('dictation-explanation');

      // Update Spaced Repetition via MODE_W.dictation (0.8)
      if (q.cardId && window.AppStorage && window.MemCore) {
        const today = new Date().toISOString().slice(0, 10);
        const curCard = window.AppStorage.getCard(q.cardId);
        const rev = window.MemCore.applyReview(curCard, isCorrect, 'dictation', today);
        window.AppStorage.saveCard(q.cardId, rev.card);
      }
      // Đếm 1 lượt pa cho mục tiêu ngày (game này không qua AdvanceGate — ENGAGEMENT_SPEC §2)
      try { if (window.Shared && window.Shared.tick) window.Shared.tick('pa', 1); } catch (e) { /* phụ */ }

      if (exp) {
        exp.classList.remove('hidden');
        if (isCorrect) {
          this.score++;
          input.classList.add('border-emerald-500', 'bg-emerald-50', 'dark:bg-emerald-950/40');
          exp.className = 'p-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs space-y-1';
          exp.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✓</span> Chính xác! Từ đúng là <b>${q.w}</b> ${q.ipa ? '(' + q.ipa + ')' : ''}</div>
            <div>${q.why || ''}</div>
          `;
        } else {
          this.onWrong({
            word: q.w,
            ipa: q.ipa || '',
            rule: q.why || 'Chính tả âm sai',
            ruleId: q.rule || '',
            userAns: userText,
            correctAns: targetText
          });

          input.classList.add('border-red-500', 'bg-red-50', 'dark:bg-red-950/40');
          exp.className = 'p-4 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs space-y-1';
          exp.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✗</span> Chưa đúng! Đáp án chính xác là <b>${q.w}</b> ${q.ipa ? '(' + q.ipa + ')' : ''}</div>
            <div>${q.why || ''}</div>
          `;
        }
      }

      const submitBtn = document.getElementById('dictation-submit-btn');
      if (submitBtn) {
        submitBtn.innerText = 'Câu tiếp theo →';
        submitBtn.className = 'px-5 py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md transition active:scale-95';
      }
    }

    renderFinish() {
      const pct = Math.round((this.score / this.items.length) * 100);
      this.container.innerHTML = `
        <div class="p-8 max-w-md mx-auto text-center space-y-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm animate-in zoom-in-95 duration-200">
          <div class="w-16 h-16 rounded-2xl bg-amber-100 dark:bg-amber-950/80 text-amber-600 mx-auto flex items-center justify-center text-3xl font-bold">
            ✍️
          </div>
          <h3 class="text-lg font-extrabold text-slate-900 dark:text-white">Hoàn thành bài Chép Chính Tả!</h3>
          <p class="text-xs text-slate-500">Kết quả: <b class="text-amber-600 dark:text-amber-400 font-mono text-sm">${this.score}/${this.items.length} (${pct}%)</b></p>
          <button id="dictation-finish-btn" class="w-full py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md transition">
            Bước tiếp theo →
          </button>
        </div>
      `;

      const btn = document.getElementById('dictation-finish-btn');
      if (btn) {
        btn.onclick = () => {
          this.onComplete({ score: this.score, total: this.items.length, pct });
        };
      }
    }
  }

  window.DictationGame = DictationGame;
})();
