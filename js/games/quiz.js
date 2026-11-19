// app/js/games/quiz.js — Engine Quiz Trắc Nghiệm Chốt Bài
// Đánh giá tỷ lệ đạt (pass threshold >= 80%), ghi nhận câu sai kèm liên kết quy tắc
(function () {
  'use strict';

  class QuizEngine {
    constructor(container, options = {}) {
      this.container = container;
      this.prompt = options.prompt || 'Bài kiểm tra trắc nghiệm chốt bài';
      this.items = options.items || [];
      this.passThreshold = options.pass || 0.8;
      this.onComplete = options.onComplete || (() => {});
      this.onWrong = options.onWrong || (() => {});

      this.currentIndex = 0;
      this.score = 0;
      this.wrongList = [];
      this.isAnswering = false;

      this.initUI();
      this.loadItem(0);
    }

    initUI() {
      this.container.innerHTML = `
        <div class="quiz-wrapper max-w-2xl w-full mx-auto p-4 sm:p-6 space-y-6 select-none">
          
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono">
                FINAL QUIZ
              </span>
              <span class="text-xs text-slate-500 font-medium">Đạt ≥ 80% để hoàn thành</span>
            </div>
            <span id="quiz-progress-text" class="text-xs font-mono font-bold text-slate-500">1/10</span>
          </div>

          <div class="space-y-2">
            <div id="quiz-question-text" class="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              ---
            </div>
          </div>

          <!-- Options -->
          <div id="quiz-options-container" class="space-y-3">
            <!-- Rendered by JS -->
          </div>

          <!-- Feedback / Explanation -->
          <div id="quiz-feedback" class="hidden p-4 rounded-2xl border text-xs space-y-1 transition">
          </div>
        </div>
      `;
    }

    loadItem(index) {
      if (index >= this.items.length) {
        this.finish();
        return;
      }
      this.currentIndex = index;
      this.isAnswering = false;

      const item = this.items[index];
      const prog = document.getElementById('quiz-progress-text');
      if (prog) prog.innerText = `${index + 1}/${this.items.length}`;

      const qText = document.getElementById('quiz-question-text');
      if (qText) qText.innerText = item.q;

      const fb = document.getElementById('quiz-feedback');
      if (fb) fb.className = 'hidden';

      const container = document.getElementById('quiz-options-container');
      if (!container) return;

      container.innerHTML = item.options.map((opt, oIdx) => `
        <button onclick="window.ActiveQuizEngine.handleAnswer(${oIdx})" class="quiz-opt-btn w-full p-4 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 text-left text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 transition shadow-sm flex items-center justify-between gap-3 active:scale-99">
          <div class="flex items-center gap-3">
            <span class="w-7 h-7 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono font-bold text-xs flex items-center justify-center">
              ${['A', 'B', 'C', 'D'][oIdx] || oIdx + 1}
            </span>
            <span>${opt}</span>
          </div>
        </button>
      `).join('');

      window.ActiveQuizEngine = this;
    }

    handleAnswer(chosenIdx) {
      if (this.isAnswering) return;
      this.isAnswering = true;

      const item = this.items[this.currentIndex];
      const isCorrect = chosenIdx === item.a;
      const fb = document.getElementById('quiz-feedback');

      // Cập nhật điểm nhớ theo MODE_W = 0.7 cho thẻ nếu có cardId
      if (item.cardId && window.AppStorage && window.MemCore) {
        const today = new Date().toISOString().slice(0, 10);
        const curCard = window.AppStorage.getCard(item.cardId);
        const rev = window.MemCore.applyReview(curCard, isCorrect, 'quiz', today);
        window.AppStorage.saveCard(item.cardId, rev.card);
      }

      const btns = document.querySelectorAll('.quiz-opt-btn');
      // data-ans: CSS trong index.html (class Tailwind thêm sau bị border-slate-* có sẵn đè mất)
      btns.forEach((btn, idx) => {
        btn.setAttribute('data-ans', idx === item.a ? 'correct' : (idx === chosenIdx && !isCorrect ? 'wrong' : 'other'));
      });

      if (fb) {
        fb.classList.remove('hidden');
        if (isCorrect) {
          this.score++;
          fb.className = 'p-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs space-y-1';
          fb.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✓</span> Chính xác!</div>
            <div>${item.why || ''}</div>
          `;
        } else {
          fb.className = 'p-4 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs space-y-1';
          fb.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✗</span> Chưa đúng! Đáp án đúng: <b>${['A', 'B', 'C', 'D'][item.a]}: ${item.options[item.a]}</b></div>
            <div>${item.why || ''}</div>
          `;

          const mistakeObj = {
            word: item.q.length > 50 ? item.q.slice(0, 48) + '...' : item.q,
            ipa: '',
            rule: item.why || '',
            ruleId: item.rule || '',
            userAns: item.options[chosenIdx],
            correctAns: item.options[item.a]
          };
          this.wrongList.push(mistakeObj);
          this.onWrong(mistakeObj);
        }
      }

      // Sai: giữ lời giải, chờ người dùng bấm Enter/Space/nút "Tiếp tục"
      window.AdvanceGate.wait({ isCorrect, host: fb, delayOk: 1300, onNext: () => this.loadItem(this.currentIndex + 1) });
    }

    finish() {
      const pct = Math.round((this.score / this.items.length) * 100);
      const passed = (this.score / this.items.length) >= this.passThreshold;

      this.onComplete({
        score: this.score,
        total: this.items.length,
        pct,
        passed,
        wrongList: this.wrongList
      });
    }
  }

  window.QuizEngine = QuizEngine;
})();
