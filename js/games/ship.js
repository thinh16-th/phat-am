// app/js/games/ship.js — Game Phi Thuyền 3 Làn (Skin Arcade cho engine sort)
// Phân loại phát âm 3 nhóm (VD: /t/, /d/, /ɪd/ hoặc /s/, /z/, /ɪz/)
(function () {
  'use strict';

  class ShipGame {
    constructor(container, options = {}) {
      this.container = container;
      this.prompt = options.prompt || 'Điều khiển phi thuyền vào đúng làn phát âm!';
      this.buckets = options.buckets || ['Làn 1', 'Làn 2', 'Làn 3'];
      this.items = options.items || [];
      this.onComplete = options.onComplete || (() => {});
      this.onWrong = options.onWrong || (() => {});

      this.currentIndex = 0;
      this.currentLane = 1; // 0: Trái, 1: Giữa, 2: Phải
      this.score = 0;
      this.lives = 3;
      this.isAnswering = false;

      this.initUI();
      this.bindControls();
      this.loadItem(0);
    }

    initUI() {
      this.container.innerHTML = `
        <div class="ship-game-wrapper max-w-2xl w-full mx-auto p-4 sm:p-6 space-y-4 select-none">
          
          <!-- Top HUD -->
          <div class="flex items-center justify-between px-2">
            <div class="flex items-center gap-2">
              <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 font-mono">
                Lái tàu
              </span>
              <span id="ship-question-index" class="text-xs font-bold text-slate-500 font-mono">1/10</span>
            </div>
            
            <div class="flex items-center gap-3">
              <div id="ship-lives" class="flex items-center gap-1 text-red-500 font-bold text-sm">
                ❤️❤️❤️
              </div>
              <div class="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                Điểm: <span id="ship-score" class="text-emerald-600 font-bold">0</span>
              </div>
            </div>
          </div>

          <!-- Prompt bar -->
          <div class="text-center">
            <h3 class="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">${this.prompt}</h3>
          </div>

          <!-- Space Canvas Arena -->
          <div class="relative bg-slate-950 rounded-3xl overflow-hidden border-2 border-slate-800 shadow-2xl h-[340px] flex flex-col justify-between p-3">
            
            <!-- Stars background animation -->
            <div class="absolute inset-0 opacity-40 bg-[radial-gradient(#38bdf8_1px,transparent_1px)] [background-size:16px_16px]"></div>

            <!-- Top 3 Buckets Header -->
            <div class="relative z-10 grid grid-cols-3 gap-2 text-center">
              ${this.buckets.map((b, idx) => `
                <div class="p-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-200 text-xs sm:text-sm font-extrabold font-mono shadow-sm">
                  ${b}
                </div>
              `).join('')}
            </div>

            <!-- 3 Vertical Lanes Divider -->
            <div class="absolute inset-0 grid grid-cols-3 pointer-events-none">
              <div class="border-r border-dashed border-slate-800/80"></div>
              <div class="border-r border-dashed border-slate-800/80"></div>
              <div></div>
            </div>

            <!-- Middle Target Item Area -->
            <div id="ship-target-box" class="relative z-10 my-auto text-center space-y-2 py-4 animate-in fade-in zoom-in duration-200">
              <div class="inline-flex items-center gap-2 p-1.5 px-3 rounded-2xl bg-slate-900/90 border border-emerald-500/50 shadow-lg shadow-emerald-500/10">
                <span id="ship-target-word" class="text-2xl sm:text-3xl font-black text-white font-mono tracking-wide">
                  ---
                </span>
                <button id="ship-btn-tts" class="grid place-items-center w-11 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition shadow" title="Nghe từ">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
                </button>
              </div>
              <div id="ship-feedback-box" class="text-xs font-semibold text-slate-400 min-h-[20px]">
                Chọn làn tương ứng bên dưới
              </div>
            </div>

            <!-- Bottom Spaceship Container (3 positions) -->
            <div class="relative z-10 grid grid-cols-3 h-14 items-center">
              <div id="ship-lane-0" class="flex justify-center transition-all duration-150"></div>
              <div id="ship-lane-1" class="flex justify-center transition-all duration-150"></div>
              <div id="ship-lane-2" class="flex justify-center transition-all duration-150"></div>
            </div>
          </div>

          <!-- Mobile / Touch 3 Lanes Action Buttons -->
          <div class="grid grid-cols-3 gap-2 pt-1">
            ${this.buckets.map((b, idx) => `
              <button onclick="window.ActiveShipGame.chooseLane(${idx})" class="py-3 px-2 rounded-2xl bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border-2 border-slate-200 dark:border-slate-800 hover:border-emerald-500 text-slate-900 dark:text-white font-extrabold text-xs sm:text-sm font-mono shadow-sm transition active:scale-95 flex flex-col items-center justify-center gap-1">
                <span class="text-[10px] text-slate-400 font-sans">Làn ${idx + 1}</span>
                <span class="text-emerald-600 dark:text-emerald-400 text-sm sm:text-base">${b}</span>
              </button>
            `).join('')}
          </div>

          <div class="text-center text-[11px] text-slate-400">
            Dùng phím mũi tên <b>← / →</b> trên bàn phím hoặc bấm 3 nút làn bên trên
          </div>
        </div>
      `;

      this.renderShip();
    }

    renderShip() {
      for (let i = 0; i < 3; i++) {
        const laneEl = document.getElementById(`ship-lane-${i}`);
        if (!laneEl) continue;
        if (i === this.currentLane) {
          laneEl.innerHTML = `
            <div class="w-12 h-12 rounded-2xl bg-gradient-to-t from-emerald-600 to-teal-400 flex items-center justify-center text-white shadow-lg shadow-emerald-500/50 transform transition hover:scale-105 animate-pulse">
              <svg class="w-7 h-7" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2L4 19l8-3 8 3L12 2z"/>
              </svg>
            </div>
          `;
        } else {
          laneEl.innerHTML = '';
        }
      }
    }

    bindControls() {
      this.keyHandler = (e) => {
        if (!document.getElementById('ship-btn-tts')) { window.removeEventListener('keydown', this.keyHandler); return; } // đã rời trò
        if (this.isAnswering) return;
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          this.moveLane(-1);
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          this.moveLane(1);
        } else if (e.key === ' ' || e.key === 'Enter') {
          this.confirmChoice();
        }
      };
      window.addEventListener('keydown', this.keyHandler);

      window.ActiveShipGame = this;
    }

    moveLane(dir) {
      this.currentLane = Math.max(0, Math.min(2, this.currentLane + dir));
      this.renderShip();
    }

    chooseLane(laneIdx) {
      if (this.isAnswering) return;
      this.currentLane = laneIdx;
      this.renderShip();
      this.confirmChoice();
    }

    loadItem(index) {
      if (index >= this.items.length) {
        this.finish();
        return;
      }
      this.currentIndex = index;
      this.isAnswering = false;

      const item = this.items[index];
      const qIdx = document.getElementById('ship-question-index');
      if (qIdx) qIdx.innerText = `Còn ${this.items.length - index} từ`;

      const wordEl = document.getElementById('ship-target-word');
      if (wordEl) wordEl.innerText = item.w;

      const btnTts = document.getElementById('ship-btn-tts');
      if (btnTts) {
        btnTts.onclick = () => {
          if (window.FlashcardTTS) window.FlashcardTTS.speak(item.w);
        };
        // Tự động phát âm khi câu hỏi xuất hiện
        if (window.FlashcardTTS) window.FlashcardTTS.speak(item.w);
      }

      const fb = document.getElementById('ship-feedback-box');
      if (fb) {
        fb.className = 'text-xs font-semibold text-slate-400 min-h-[20px]';
        fb.innerText = 'Chọn làn tương ứng với phát âm đuôi';
      }
    }

    confirmChoice() {
      if (this.isAnswering) return;
      this.isAnswering = true;

      const item = this.items[this.currentIndex];
      const isCorrect = this.currentLane === item.a;
      const fb = document.getElementById('ship-feedback-box');

      // Cập nhật điểm nhớ theo MODE_W = 0.7 cho thẻ nếu có cardId
      if (item.cardId && window.AppStorage && window.MemCore) {
        const today = new Date().toISOString().slice(0, 10);
        const curCard = window.AppStorage.getCard(item.cardId);
        const rev = window.MemCore.applyReview(curCard, isCorrect, 'sort', today);
        window.AppStorage.saveCard(item.cardId, rev.card);
      }

      if (isCorrect) {
        // Đếm lượt pa khi ĐÚNG (nhánh sai đã được đếm qua AdvanceGate.wait — không đếm 2 lần)
        try { if (window.Shared && window.Shared.tick) window.Shared.tick('pa', 1); } catch (e) { /* phụ */ }
        this.score += 10;
        const scoreEl = document.getElementById('ship-score');
        if (scoreEl) scoreEl.innerText = String(this.score);

        if (fb) {
          fb.className = 'text-xs font-bold text-emerald-400 animate-bounce min-h-[20px]';
          fb.innerText = `✓ CHÍNH XÁC! ${item.why || ''}`;
        }

        setTimeout(() => {
          this.loadItem(this.currentIndex + 1);
        }, 1100);

      } else {
        this.lives--;
        const livesEl = document.getElementById('ship-lives');
        if (livesEl) {
          livesEl.innerText = '❤️'.repeat(Math.max(0, this.lives)) + '🖤'.repeat(3 - Math.max(0, this.lives));
        }

        if (fb) {
          fb.className = 'text-xs font-bold text-red-400 min-h-[20px]';
          fb.innerText = `✗ SAI RỒI! Đúng là làn ${item.a + 1} (${this.buckets[item.a]}): ${item.why || ''}`;
        }

        // Bắt lỗi tự động vào Sổ lỗi
        this.onWrong({
          word: item.w,
          ipa: item.ipa || '',
          rule: item.why || '',
          ruleId: item.rule || '',
          userAns: this.buckets[this.currentLane],
          correctAns: this.buckets[item.a]
        });

        // Sai: giữ lời giải, chờ người dùng bấm Enter/Space/nút "Tiếp tục"
        window.AdvanceGate.wait({ isCorrect: false, host: fb, onNext: () => this.loadItem(this.currentIndex + 1) });
      }
    }

    finish() {
      this.destroy();
      this.onComplete({
        score: this.score,
        total: this.items.length * 10,
        pct: Math.round((this.score / (this.items.length * 10)) * 100)
      });
    }

    destroy() {
      if (this.keyHandler) {
        window.removeEventListener('keydown', this.keyHandler);
      }
    }
  }

  window.ShipGame = ShipGame;
})();
