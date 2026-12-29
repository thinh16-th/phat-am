// app/js/games/sort-buckets.js — Skin mặc định cho engine sort (Chạm hoặc kéo thả vào rổ)
// Dùng khi không kích hoạt skin arcade phi thuyền (skin: "buckets" hoặc mặc định)
(function () {
  'use strict';

  class SortBucketsGame {
    constructor(container, options = {}) {
      this.container = container;
      this.prompt = options.prompt || 'Phân loại từ vào đúng rổ:';
      this.buckets = options.buckets || ['Rổ 1', 'Rổ 2'];
      this.items = options.items || [];
      this.onComplete = options.onComplete || (() => {});
      this.onWrong = options.onWrong || (() => {});

      this.currentIndex = 0;
      this.score = 0;
      this.isAnswering = false;

      this.initUI();
      this.loadItem(0);
    }

    initUI() {
      this.container.innerHTML = `
        <div class="sort-buckets-wrapper max-w-2xl w-full mx-auto p-4 sm:p-6 space-y-6 select-none animate-in fade-in duration-200">
          
          <!-- Top Status -->
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-mono">
              Xếp vào rổ
            </span>
            <div class="flex items-center gap-3">
              <span id="sort-progress-text" class="text-sm font-bold text-slate-500 dark:text-slate-400 tabular-nums"></span>
              <span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">Điểm: <b id="sort-score-text" class="text-emerald-600">0</b></span>
            </div>
          </div>

          <!-- Prompt -->
          <div class="text-center">
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">${this.prompt}</h3>
          </div>

          <!-- Active Word Card (Draggable) -->
          <div class="flex flex-col items-center justify-center py-4">
            <div id="sort-draggable-card" draggable="true" class="p-5 px-8 rounded-3xl bg-white dark:bg-slate-900 border-2 border-emerald-500 shadow-xl shadow-emerald-500/10 cursor-grab active:cursor-grabbing flex items-center gap-3 transition transform hover:scale-102">
              <span id="sort-word-text" class="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono">---</span>
              <button id="sort-btn-tts" class="grid place-items-center w-11 h-11 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200 transition" title="Nghe phát âm">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
              </button>
            </div>
            <div id="sort-feedback" class="mt-3 text-xs font-semibold text-slate-400 min-h-[20px]">
              Chạm hoặc kéo thả từ vào một trong các rổ bên dưới
            </div>
          </div>

          <!-- Target Buckets (Drop Zones) -->
          <div class="grid grid-cols-${Math.min(this.buckets.length, 3)} gap-3 pt-2" id="sort-buckets-container">
            ${this.buckets.map((bName, bIdx) => `
              <div onclick="window.ActiveSortBucketsGame.chooseBucket(${bIdx})" data-bucket-idx="${bIdx}" class="sort-bucket-target p-4 sm:p-5 rounded-3xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 hover:border-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 cursor-pointer transition flex flex-col items-center justify-center gap-2 text-center active:scale-98">
                <div class="w-10 h-10 rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center text-lg">
                  🧺
                </div>
                <div class="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white font-mono">${bName}</div>
                <div class="text-[10px] text-slate-400 font-sans">Chạm hoặc thả vào đây</div>
              </div>
            `).join('')}
          </div>

        </div>
      `;

      this.setupDragAndDrop();
    }

    setupDragAndDrop() {
      const card = document.getElementById('sort-draggable-card');
      if (card) {
        card.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', this.currentIndex);
        });
      }

      const buckets = document.querySelectorAll('.sort-bucket-target');
      buckets.forEach(b => {
        b.addEventListener('dragover', (e) => {
          e.preventDefault();
          b.classList.add('border-emerald-500', 'bg-emerald-50/60');
        });
        b.addEventListener('dragleave', () => {
          b.classList.remove('border-emerald-500', 'bg-emerald-50/60');
        });
        b.addEventListener('drop', (e) => {
          e.preventDefault();
          b.classList.remove('border-emerald-500', 'bg-emerald-50/60');
          const bIdx = parseInt(b.dataset.bucketIdx, 10);
          this.chooseBucket(bIdx);
        });
      });
    }

    loadItem(index) {
      if (index >= this.items.length) {
        this.finish();
        return;
      }
      this.currentIndex = index;
      this.isAnswering = false;

      const item = this.items[index];
      const prog = document.getElementById('sort-progress-text');
      if (prog) prog.innerText = `Còn ${this.items.length - index} câu`;

      const wText = document.getElementById('sort-word-text');
      if (wText) wText.innerText = item.w;

      const btnTts = document.getElementById('sort-btn-tts');
      if (btnTts) {
        btnTts.onclick = () => {
          if (window.FlashcardTTS) window.FlashcardTTS.speak(item.w);
        };
        if (window.FlashcardTTS) window.FlashcardTTS.speak(item.w);
      }

      const fb = document.getElementById('sort-feedback');
      if (fb) {
        fb.className = 'mt-3 text-xs font-semibold text-slate-400 min-h-[20px]';
        fb.innerText = 'Chạm hoặc kéo thả từ vào một trong các rổ bên dưới';
      }

      window.ActiveSortBucketsGame = this;
    }

    chooseBucket(chosenIdx) {
      if (this.isAnswering) return;
      this.isAnswering = true;

      const item = this.items[this.currentIndex];
      const isCorrect = chosenIdx === item.a;
      const fb = document.getElementById('sort-feedback');

      // Cập nhật điểm nhớ theo MODE_W = 0.7 cho thẻ nếu có cardId
      if (item.cardId && window.AppStorage && window.MemCore) {
        const today = new Date().toISOString().slice(0, 10);
        const curCard = window.AppStorage.getCard(item.cardId);
        const rev = window.MemCore.applyReview(curCard, isCorrect, 'sort', today);
        window.AppStorage.saveCard(item.cardId, rev.card);
      }

      const buckets = document.querySelectorAll('.sort-bucket-target');
      // data-ans: CSS trong index.html (class Tailwind thêm sau bị border-slate-* có sẵn đè mất)
      buckets.forEach((b, idx) => {
        if (idx === item.a) b.setAttribute('data-ans', 'correct');
        else if (idx === chosenIdx && !isCorrect) b.setAttribute('data-ans', 'wrong');
      });

      if (fb) {
        if (isCorrect) {
          this.score += 10;
          const scoreEl = document.getElementById('sort-score-text');
          if (scoreEl) scoreEl.innerText = String(this.score);

          fb.className = 'mt-3 text-xs font-bold text-emerald-600 dark:text-emerald-400 min-h-[20px]';
          fb.innerText = `✓ ĐÚNG RỒI! ${item.why || ''}`;
        } else {
          fb.className = 'mt-3 text-xs font-bold text-red-600 dark:text-red-400 min-h-[20px]';
          fb.innerText = `✗ CHƯA ĐÚNG! Rổ đúng là: ${this.buckets[item.a]} (${item.why || ''})`;

          this.onWrong({
            word: item.w,
            ipa: item.ipa || '',
            rule: item.why || '',
            ruleId: item.rule || '',
            userAns: this.buckets[chosenIdx],
            correctAns: this.buckets[item.a]
          });
        }
      }

      // Sai: giữ lời giải, chờ người dùng bấm Enter/Space/nút "Tiếp tục"
      window.AdvanceGate.wait({
        isCorrect, host: fb, delayOk: 1200,
        onNext: () => {
          buckets.forEach(b => b.removeAttribute('data-ans'));
          this.loadItem(this.currentIndex + 1);
        }
      });
    }

    finish() {
      this.onComplete({
        score: this.score,
        total: this.items.length * 10,
        pct: Math.round((this.score / (this.items.length * 10)) * 100)
      });
    }
  }

  window.SortBucketsGame = SortBucketsGame;
})();
