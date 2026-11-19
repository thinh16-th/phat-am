// rewritten, based on: renderCard/flip/rate (flashcard/index.html L2609-2650, L4462-4495)
// Flashcard Thẻ Lật Module — UI thẻ lật 2 mặt, âm thanh TTS, chấm Quên/Thuộc áp dụng MemCore
(function () {
  'use strict';

  function createCardView(card, opts = {}) {
    const isFlipped = opts.isFlipped || false;
    const today = new Date().toISOString().slice(0, 10);
    const cData = card;

    const frontHtml = `
      <div class="card-face front-face flex flex-col items-center justify-center p-8 text-center space-y-4 min-h-[260px] bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm transition hover:shadow-md">
        <span class="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-mono uppercase tracking-wider">
          ${card.id || 'THẺ PHÁT ÂM'}
        </span>
        <div class="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight">
          ${card.front || ''}
        </div>
        <button onclick="FlashcardTTS.speak(${window.jsStr(card.tts || card.front)}); event.stopPropagation();" class="p-3 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 hover:scale-110 active:scale-95 transition shadow-sm" title="Nghe phát âm">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
        </button>
        <div class="text-xs text-slate-400 font-medium">
          Rê chuột vào thẻ để nghe · chạm thẻ để lật mặt sau
        </div>
      </div>
    `;

    const backHtml = `
      <div class="card-face back-face flex flex-col items-center justify-between p-6 sm:p-8 text-center space-y-4 min-h-[260px] bg-slate-50 dark:bg-slate-900/90 rounded-3xl border-2 border-emerald-500/30 dark:border-emerald-500/20 shadow-md">
        <div class="space-y-2">
          <div class="text-2xl font-extrabold text-slate-900 dark:text-white">${card.front || ''}</div>
          <div class="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-100/50 dark:bg-emerald-950/50 px-4 py-1.5 rounded-2xl inline-block">
            ${card.back?.ipa || ''}
          </div>
        </div>

        <div class="p-3 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 w-full max-w-sm text-xs space-y-1">
          <div class="font-bold text-slate-700 dark:text-slate-300">Quy tắc phát âm:</div>
          <div class="text-emerald-700 dark:text-emerald-300 font-semibold">${card.back?.rule || '—'}</div>
          ${card.back?.note ? `<div class="text-[11px] text-slate-500 mt-1">${card.back.note}</div>` : ''}
        </div>

        <div class="flex items-center gap-4 w-full max-w-xs pt-2" onclick="event.stopPropagation()">
          <button onclick="window.LessonPlayer.rateCurrentCard(false)" class="flex-1 py-3 px-4 rounded-2xl border-2 border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-bold text-xs hover:bg-red-100 dark:hover:bg-red-900/60 transition shadow-sm flex items-center justify-center gap-1.5">
            <span>✗</span>
            <span>Chưa nhớ</span>
          </button>
          <button onclick="window.LessonPlayer.rateCurrentCard(true)" class="flex-1 py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-md flex items-center justify-center gap-1.5">
            <span>✓</span>
            <span>Đã thuộc</span>
          </button>
        </div>
      </div>
    `;

    return `
      <div id="flashcard-container" ${window.speakAttr(card.tts || card.front)} onclick="window.LessonPlayer.flipCard()" class="cursor-pointer max-w-md w-full mx-auto select-none transition-transform duration-200">
        ${isFlipped ? backHtml : frontHtml}
      </div>
    `;
  }

  window.CardFlipUI = {
    createCardView
  };
})();
