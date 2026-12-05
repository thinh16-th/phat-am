// app/js/games/minpair.js — Game Cặp Tối Thiểu (Minimal Pairs)
// Luyện tai phân biệt 2 âm dễ nhầm lẫn hoặc độ dài nguyên âm
// Cập nhật: Random từ được phát, xáo nút bấm, phân bố đều 50/50, cập nhật điểm nhớ theo MODE_W (0.7)
(function () {
  'use strict';

  class MinPairGame {
    constructor(container, options = {}) {
      this.container = container;
      this.prompt = options.prompt || 'Nghe và chọn từ phát âm bạn nghe được:';
      this.items = (options.items || []).slice();
      this.onComplete = options.onComplete || (() => {});
      this.onWrong = options.onWrong || (() => {});

      this.currentIndex = 0;
      this.score = 0;
      this.isAnswering = false;

      this.prepareItems();
      this.initUI();
      this.loadItem(0);
    }

    // Chuẩn bị các câu hỏi: phân bố đều 50/50 từ được chọn để phát âm
    prepareItems() {
      // Đảm bảo số lượng câu chọn từ index 0 và index 1 là cân bằng
      const half = Math.floor(this.items.length / 2);
      const targetIndices = [];
      for (let i = 0; i < this.items.length; i++) {
        targetIndices.push(i < half ? 0 : 1);
      }
      // Xáo mảng targetIndices
      for (let i = targetIndices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [targetIndices[i], targetIndices[j]] = [targetIndices[j], targetIndices[i]];
      }

      this.preparedList = this.items.map((item, idx) => {
        const rawPair = item.pair || [];
        const p0 = typeof rawPair[0] === 'string' ? { w: rawPair[0] } : rawPair[0];
        const p1 = typeof rawPair[1] === 'string' ? { w: rawPair[1] } : rawPair[1];
        const pair = [p0, p1];

        const targetIdx = targetIndices[idx];
        const targetObj = pair[targetIdx];

        // Xáo thứ tự 2 nút bấm trên giao diện
        const swapButtons = Math.random() < 0.5;
        const displayPair = swapButtons ? [pair[1], pair[0]] : [pair[0], pair[1]];

        return {
          originalItem: item,
          pair,
          targetWord: targetObj.w,
          targetIpa: targetObj.ipa || item.targetIpa || '',
          cardId: targetObj.cardId || item.cardId || null,
          displayPair,
          diff: item.diff || '',
          why: item.why || '',
          rule: item.rule || ''
        };
      });
    }

    initUI() {
      this.container.innerHTML = `
        <div class="minpair-game-wrapper max-w-xl w-full mx-auto p-4 sm:p-6 space-y-6 select-none animate-in fade-in duration-200">
          
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-mono">
              MINIMAL PAIRS
            </span>
            <span id="minpair-progress-text" class="text-xs font-mono font-bold text-slate-500">1/${this.preparedList.length}</span>
          </div>

          <div class="text-center space-y-3">
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">${this.prompt}</h3>
            
            <div class="flex justify-center">
              <button id="minpair-btn-audio" class="p-4 rounded-3xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-lg shadow-emerald-600/30 transition flex items-center gap-2">
                <svg class="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
                <span class="text-xs font-bold pr-1">Bấm để nghe âm thanh</span>
              </button>
            </div>
          </div>

          <!-- 2 Cards Choice -->
          <div id="minpair-options-container" class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <!-- Rendered by JS -->
          </div>

          <!-- Explanation box -->
          <div id="minpair-explanation" class="hidden p-4 rounded-2xl border text-xs space-y-1 transition">
          </div>
        </div>
      `;
    }

    loadItem(index) {
      if (index >= this.preparedList.length) {
        this.finish();
        return;
      }
      this.currentIndex = index;
      this.isAnswering = false;

      const q = this.preparedList[index];
      const prog = document.getElementById('minpair-progress-text');
      if (prog) prog.innerText = `${index + 1}/${this.preparedList.length}`;

      const btnAudio = document.getElementById('minpair-btn-audio');
      if (btnAudio) {
        btnAudio.onclick = () => {
          if (window.FlashcardTTS) window.FlashcardTTS.speak(q.targetWord);
        };
        // Tự động phát âm khi load câu hỏi
        if (window.FlashcardTTS) window.FlashcardTTS.speak(q.targetWord);
      }

      const exp = document.getElementById('minpair-explanation');
      if (exp) exp.className = 'hidden';

      const container = document.getElementById('minpair-options-container');
      if (!container) return;

      container.innerHTML = q.displayPair.map((opt) => `
        <button ${window.speakAttr(opt.tts || opt.w)} onclick="window.ActiveMinPairGame.handleSelect(${window.jsStr(opt.w)})" class="minpair-opt-btn p-5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 transition shadow-sm text-center space-y-1 active:scale-98">
          <div class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">${opt.w}</div>
          <div class="text-[11px] text-slate-400">Chạm để chọn từ này</div>
        </button>
      `).join('');

      window.ActiveMinPairGame = this;
    }

    handleSelect(chosenWord) {
      if (this.isAnswering) return;
      this.isAnswering = true;

      const q = this.preparedList[this.currentIndex];
      const isCorrect = chosenWord === q.targetWord;
      const exp = document.getElementById('minpair-explanation');

      // Cập nhật điểm nhớ theo MODE_W = 0.7 cho thẻ nếu có cardId
      if (q.cardId && window.AppStorage && window.MemCore) {
        const today = new Date().toISOString().slice(0, 10);
        const curCard = window.AppStorage.getCard(q.cardId);
        const rev = window.MemCore.applyReview(curCard, isCorrect, 'minpair', today);
        window.AppStorage.saveCard(q.cardId, rev.card);
      }

      const btns = document.querySelectorAll('.minpair-opt-btn');
      btns.forEach(btn => {
        const txt = btn.querySelector('.text-xl, .text-2xl')?.innerText?.trim();
        // data-ans: CSS trong index.html (class Tailwind thêm sau bị border-slate-* có sẵn đè mất)
        btn.setAttribute('data-ans', txt === q.targetWord ? 'correct' : (txt === chosenWord && !isCorrect ? 'wrong' : 'other'));
      });

      if (exp) {
        exp.classList.remove('hidden');
        if (isCorrect) {
          this.score++;
          exp.className = 'p-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-xs space-y-1';
          exp.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✓</span> Chính xác! Bạn vừa nghe từ <b>${q.targetWord}</b> ${q.targetIpa ? '(' + q.targetIpa + ')' : ''}</div>
            <div>${q.diff || ''} — ${q.why || ''}</div>
          `;
        } else {
          exp.className = 'p-4 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 text-xs space-y-1';
          exp.innerHTML = `
            <div class="font-bold flex items-center gap-1"><span>✗</span> Chưa đúng! Từ phát ra là <b>${q.targetWord}</b> ${q.targetIpa ? '(' + q.targetIpa + ')' : ''}</div>
            <div>${q.diff || ''} — ${q.why || ''}</div>
          `;
          // Sai: so khẩu hình 2 âm khác nhau (js/mouth-rig.js), bấm để xem lại; không chặn nút Tiếp tục
          const MR = window.MouthRig, mk = MR ? MR.keysFrom(`${q.diff} ${q.why}`, 2) : [];
          if (mk.length) { exp.insertAdjacentHTML('beforeend', `<div class="pt-2">${MR.html(mk, { small: true })}</div>`); MR.activate(exp, { delay: 250 }); }

          this.onWrong({
            word: q.targetWord,
            ipa: q.targetIpa || '',
            rule: q.why || q.diff || '',
            ruleId: q.rule || '',
            userAns: chosenWord,
            correctAns: q.targetWord
          });
        }
      }

      // Sai: giữ lời giải, chờ người dùng bấm Enter/Space/nút "Tiếp tục"
      window.AdvanceGate.wait({ isCorrect, host: exp, delayOk: 1400, onNext: () => this.loadItem(this.currentIndex + 1) });
    }

    finish() {
      this.onComplete({
        score: this.score,
        total: this.preparedList.length,
        pct: Math.round((this.score / this.preparedList.length) * 100)
      });
    }
  }

  window.MinPairGame = MinPairGame;
})();
