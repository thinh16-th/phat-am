// rewritten, based on: openPicker/pickTiles (flashcard/index.html L2467-2510)
// Flashcard Hũ Picker Module — Hộp thoại chọn hũ / bộ thẻ ôn tập ngắt quãng
(function () {
  'use strict';

  let currentCallback = null;

  function openPicker(opts = {}) {
    let dlg = document.getElementById('dlg-pick');
    if (!dlg) {
      dlg = createPickerModal();
      document.body.appendChild(dlg);
    }

    currentCallback = opts.onSelect || null;
    renderTiles();
    dlg.classList.remove('hidden');
    dlg.classList.add('flex');
  }

  function closePicker() {
    const dlg = document.getElementById('dlg-pick');
    if (dlg) {
      dlg.classList.add('hidden');
      dlg.classList.remove('flex');
    }
    currentCallback = null;
  }

  function renderTiles() {
    const container = document.getElementById('pick-tiles-container');
    if (!container) return;

    const jars = window.AppStorage ? window.AppStorage.getJarsSummary() : { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    const jarNames = ['Hũ 1', 'Hũ 2', 'Hũ 3', 'Hũ 4', 'Hũ 5', 'Hũ Vàng'];
    const jarColors = [
      'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900',
      'border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20',
      'border-indigo-300 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/20',
      'border-purple-300 dark:border-purple-800 bg-purple-50/50 dark:bg-purple-950/20',
      'border-pink-300 dark:border-pink-800 bg-pink-50/50 dark:bg-pink-950/20',
      'border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20'
    ];

    container.innerHTML = jarNames.map((name, i) => {
      const jarNum = i + 1;
      const count = jars[jarNum] || 0;
      return `
        <div onclick="FlashcardPicker.selectJar(${jarNum})" class="p-3.5 rounded-2xl border-2 ${jarColors[i]} cursor-pointer hover:scale-102 hover:shadow-md transition text-center flex flex-col items-center justify-center gap-1">
          <div class="text-xs font-bold text-slate-800 dark:text-slate-200">${name}</div>
          <div class="text-xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">${count}</div>
          <div class="text-[10px] text-slate-400">thẻ đến hạn</div>
        </div>
      `;
    }).join('');
  }

  function selectJar(jarNum) {
    if (currentCallback) {
      currentCallback(jarNum);
    } else if (window.App && window.App.showToast) {
      window.App.showToast(`Đã chọn ôn tập Hũ ${jarNum}`, 'info');
    }
    closePicker();
  }

  function createPickerModal() {
    const el = document.createElement('div');
    el.id = 'dlg-pick';
    el.className = 'fixed inset-0 z-50 hidden items-center justify-center bg-black/60 backdrop-blur-sm p-4';
    el.innerHTML = `
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-200">
        <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 class="text-base font-extrabold text-slate-900 dark:text-white">Chọn Hũ Để Ôn Tập</h3>
            <p class="text-xs text-slate-500 mt-0.5">Rút thẻ phát âm theo hệ thống 6 hũ ngắt quãng</p>
          </div>
          <button onclick="FlashcardPicker.closePicker()" class="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>

        <div id="pick-tiles-container" class="grid grid-cols-3 gap-3">
          <!-- Rendered by JS -->
        </div>

        <div class="pt-2 flex justify-end">
          <button onclick="FlashcardPicker.closePicker()" class="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
            Đóng
          </button>
        </div>
      </div>
    `;
    return el;
  }

  window.FlashcardPicker = {
    openPicker,
    closePicker,
    selectJar
  };
})();
