// app/js/games/ipa-pick.js — Game Lựa chọn ký hiệu IPA đúng
// Giúp học viên nhận diện ký hiệu phiên âm quốc tế tương ứng với âm thanh nghe được
(function () {
  'use strict';

  class IpaPickGame {
    constructor(container, options = {}) {
      this.container = container;
      this.prompt = options.prompt || 'Nghe âm thanh và chọn ký hiệu IPA chính xác:';
      this.items = (options.items || []).slice();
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
        <div class="ipa-pick-game-wrapper max-w-xl w-full mx-auto p-4 sm:p-6 space-y-6 select-none animate-in fade-in duration-200">
          
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono">
              Chọn phiên âm
            </span>
            <span id="ipa-pick-progress-text" class="text-sm font-bold text-slate-500 dark:text-slate-400 tabular-nums"></span>
          </div>

          <div class="text-center space-y-3">
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">${this.prompt}</h3>
            
            <div class="flex justify-center items-center gap-3">
              <button id="ipa-pick-btn-audio" class="p-4 rounded-3xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-lg shadow-emerald-600/30 transition flex items-center gap-2">
                <svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
                <span class="text-xs font-bold pr-1">Nghe phát âm</span>
              </button>
            </div>
            <div id="ipa-pick-word-display" class="text-lg font-black font-mono text-slate-700 dark:text-slate-300"></div>
          </div>

          <!-- Options Grid -->
          <div id="ipa-pick-options-container" class="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
            <!-- Rendered by JS -->
          </div>

          <!-- Explanation box -->
          <div id="ipa-pick-explanation" class="hidden p-4 rounded-2xl border text-xs space-y-1 transition">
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
      this.isAnswering = false;
      const q = this.items[index];

      const prog = document.getElementById('ipa-pick-progress-text');
      if (prog) prog.innerText = `Còn ${this.items.length - index} câu`;

      const wordDisplay = document.getElementById('ipa-pick-word-display');
      if (wordDisplay) {
        wordDisplay.innerText = q.w || '';
      }

      const audioBtn = document.getElementById('ipa-pick-btn-audio');
      if (audioBtn) {
        audioBtn.onclick = () => {
          if (window.TTS) {
            window.TTS.speak(q.tts || q.w);
          }
        };
        // Auto play on load
        setTimeout(() => {
          if (window.TTS) window.TTS.speak(q.tts || q.w);
        }, 150);
      }

      const exp = document.getElementById('ipa-pick-explanation');
      if (exp) exp.className = 'hidden';

      const container = document.getElementById('ipa-pick-options-container');
      if (!container) return;

      const options = q.options || [];
      container.innerHTML = options.map((opt, optIdx) => `
        <button onclick="window.ActiveIpaPickGame.handleSelect(${optIdx})" class="ipa-pick-opt-btn p-4 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 transition shadow-sm text-center space-y-1 active:scale-98">
          <div class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">${opt}</div>
        </button>
      `).join('');

      window.ActiveIpaPickGame = this;
    }

    handleSelect(optIdx) {
      if (this.isAnswering) return;
      this.isAnswering = true;

      const q = this.items[this.currentIndex];
      const isCorrect = optIdx === q.a;
      const exp = document.getElementById('ipa-pick-explanation');
      const correctIpa = q.options[q.a];
      const selectedIpa = q.options[optIdx];

      // Cap nhat bo nho cho the theo MODE_W.ipa_pick (0.7)
      if (q.cardId && window.AppStorage && window.MemCore) {
        const today = new Date().toISOString().slice(0, 10);
        const curCard = window.AppStorage.getCard(q.cardId);
        const rev = window.MemCore.applyReview(curCard, isCorrect, 'ipa_pick', today);
        window.AppStorage.saveCard(q.cardId, rev.card);
      }

      const btns = document.querySelectorAll('.ipa-pick-opt-btn');
      btns.forEach((btn, idx) => {
        // data-ans: CSS trong index.html (class Tailwind thêm sau bị border-slate-* có sẵn đè mất)
        btn.setAttribute('data-ans', idx === q.a ? 'correct' : (idx === optIdx && !isCorrect ? 'wrong' : 'other'));
      });

      if (exp) {
        exp.classList.remove('hidden');
        if (isCorrect) {
          this.score++;
          exp.className = 'p-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs space-y-1';
          exp.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✓</span> Chính xác! Ký hiệu đúng là <b>${correctIpa}</b> ${q.ipa ? '(' + q.ipa + ')' : ''}</div>
            <div>${q.why || ''}</div>
          `;
        } else {
          this.onWrong({
            word: q.w || correctIpa,
            ipa: q.ipa || correctIpa,
            rule: q.why || 'Nhầm ký hiệu IPA',
            ruleId: q.rule || '',
            userAns: selectedIpa,
            correctAns: correctIpa
          });

          exp.className = 'p-4 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs space-y-1';
          exp.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✗</span> Chưa đúng! Đáp án chính xác là <b>${correctIpa}</b> ${q.ipa ? '(' + q.ipa + ')' : ''}</div>
            <div>${q.why || ''}</div>
          `;
          // Sai: khẩu hình âm đúng rồi âm đã chọn (js/mouth-rig.js); ký hiệu không phải 1 âm thì bỏ qua
          const MR = window.MouthRig;
          const mk = MR ? MR.keysFrom([correctIpa, selectedIpa].map(x => '/' + String(x).replace(/\//g, '') + '/').join(' '), 2) : [];
          if (mk.length) { exp.insertAdjacentHTML('beforeend', `<div class="pt-2">${MR.html(mk, { small: true })}</div>`); MR.activate(exp, { delay: 250 }); }
        }
      }

      // Sai: giữ lời giải, chờ người dùng bấm Enter/Space/nút "Tiếp tục"
      window.AdvanceGate.wait({ isCorrect, host: exp, delayOk: 1200, onNext: () => this.loadItem(this.currentIndex + 1) });
    }

    renderFinish() {
      const pct = Math.round((this.score / this.items.length) * 100);
      this.container.innerHTML = `
        <div class="p-8 max-w-md mx-auto text-center space-y-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm animate-in zoom-in-95 duration-200">
          <div class="w-16 h-16 rounded-2xl bg-indigo-100 dark:bg-indigo-950/80 text-indigo-600 mx-auto flex items-center justify-center text-3xl font-bold">
            🎯
          </div>
          <h3 class="text-lg font-extrabold text-slate-900 dark:text-white">Hoàn thành bài luyện IPA!</h3>
          <p class="text-xs text-slate-500">Kết quả: <b class="text-indigo-600 dark:text-indigo-400 font-mono text-sm">${this.score}/${this.items.length} (${pct}%)</b></p>
          <button id="ipa-pick-finish-btn" class="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition">
            Bước tiếp theo →
          </button>
        </div>
      `;

      const btn = document.getElementById('ipa-pick-finish-btn');
      if (btn) {
        btn.onclick = () => {
          this.onComplete({ score: this.score, total: this.items.length, pct });
        };
      }
    }
  }

  window.IpaPickGame = IpaPickGame;
})();
