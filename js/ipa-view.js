// app/js/ipa-view.js — Màn "Bảng khẩu hình IPA" (#ipa): 41 âm Mỹ, môi + lưỡi chuyển động, nghe âm mẫu và từ mẫu (2026-12-30 [claude])
// Nhận từ flashcard lab/ipa-demo.html. Rig: vendor/flashcard/ipa-mouth.js (một bản duy nhất). Nhóm âm + màu thành thạo: js/album.js.
// Âm mẫu: Wikimedia Commons (CC BY-SA 3.0), cần mạng; không tải được hoặc âm chưa có bản ghi → đọc từ mẫu.
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduce = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const AUD = { p: '5/51 Voiceless_bilabial_plosive', b: '2/2c Voiced_bilabial_plosive', t: '0/02 Voiceless_alveolar_plosive', d: '0/01 Voiced_alveolar_plosive',
    k: 'e/e3 Voiceless_velar_plosive', 'ɡ': '1/12 Voiced_velar_plosive_02', f: '3/33 Voiceless_labiodental_fricative', v: '8/85 Voiced_labiodental_fricative',
    'θ': '8/80 Voiceless_dental_fricative', 'ð': '6/6a Voiced_dental_fricative', s: 'a/ac Voiceless_alveolar_sibilant', z: 'c/c0 Voiced_alveolar_sibilant',
    'ʃ': 'c/cc Voiceless_palato-alveolar_sibilant', 'ʒ': '3/30 Voiced_palato-alveolar_sibilant', h: 'd/da Voiceless_glottal_fricative',
    'tʃ': '9/97 Voiceless_palato-alveolar_affricate', 'dʒ': 'e/e6 Voiced_palato-alveolar_affricate', m: 'a/a9 Bilabial_nasal', n: '2/29 Alveolar_nasal',
    'ŋ': '3/39 Velar_nasal', l: 'b/bc Alveolar_lateral_approximant', r: '1/1f Alveolar_approximant', w: 'f/f2 Voiced_labio-velar_approximant', j: 'e/e8 Palatal_approximant',
    i: '9/91 Close_front_unrounded_vowel', 'ɪ': '4/4c Near-close_near-front_unrounded_vowel', 'ɛ': '7/71 Open-mid_front_unrounded_vowel', 'æ': 'c/c9 Near-open_front_unrounded_vowel',
    'ɑ': 'e/e5 Open_back_unrounded_vowel', 'ɔ': '0/02 Open-mid_back_rounded_vowel', 'ʊ': 'd/d5 Near-close_near-back_rounded_vowel', u: '5/5d Close_back_rounded_vowel',
    'ʌ': '9/92 Open-mid_back_unrounded_vowel', 'ə': 'd/d9 Mid-central_vowel' };
  const audUrl = k => { if (!AUD[k]) return ''; const [h, f] = AUD[k].split(' '); return `https://upload.wikimedia.org/wikipedia/commons/transcoded/${h}/${f}.ogg/${f}.ogg.mp3`; };
  let cur = 'i', rig = null, stats = null, player = null, seq = 0;
  const label = k => (window.Album.LABEL[k] || k);
  const kw = k => (window.IPAMouth.KW || {})[k] || '';

  function move(k) {
    const IM = window.IPAMouth; if (!rig) return;
    if (reduce()) { rig.set(IM.PHON[IM.GLIDE[k] ? IM.GLIDE[k][1] : k]); return; }
    rig.set(IM.PHON.rest); rig.say(k, 320);
  }
  function sayWord() { move(cur); if (kw(cur)) window.FlashcardTTS.speak(kw(cur), { rate: 0.8 }); }
  function saySound() {
    const url = audUrl(cur), my = ++seq;
    window.FlashcardTTS.stopVoice(); move(cur);
    if (!url) { sayWord(); return; }
    player = player || new Audio();
    player.onerror = () => { if (my === seq) sayWord(); };
    player.src = url;
    player.play().catch(() => { /* onerror lo phần mất mạng; bị ngắt giữa chừng thì thôi */ });
  }

  function cells() {
    return window.Album.GROUPS.map(g => `<div class="space-y-1"><h3 class="text-sm font-semibold text-slate-600 dark:text-slate-300">${g.label}</h3>
      <div class="grid grid-cols-6 sm:grid-cols-8 gap-1.5">${g.keys.map(k => `<button type="button" data-ipa="${esc(k)}" aria-pressed="${k === cur}" class="ipa-cell ${stats ? window.Album.cellCls(stats.get(k)) : 'bg-white dark:bg-slate-900'}">${esc(label(k))}</button>`).join('')}</div></div>`).join('');
  }
  function detail() {
    const v = stats && stats.get(cur), el = document.getElementById('ipa-detail'); if (!el) return;
    el.innerHTML = `<div class="flex items-baseline gap-2"><span class="text-2xl font-black text-slate-900 dark:text-white">/${esc(label(cur))}/</span><span class="text-base text-slate-600 dark:text-slate-300">${esc(kw(cur))}</span>
        ${v && v.learned ? `<span class="ml-auto text-sm text-slate-500 dark:text-slate-400 tabular-nums">${v.learned}/${v.total} thẻ đã học</span>` : ''}</div>
      <p class="text-sm leading-snug text-slate-700 dark:text-slate-200 sm:min-h-10">${esc((window.IPAMouth.TIP || {})[cur] || '')}</p>
      <div class="flex gap-2"><button type="button" class="btn-main flex-1 !px-3" data-ipa-act="sound">Nghe âm</button><button type="button" class="btn-sub flex-1 !min-h-12" data-ipa-act="word">Nghe từ</button></div>`;
  }
  function pick(k, sound) {
    cur = k;
    document.querySelectorAll('#ipa-root [data-ipa]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ipa === k)));
    detail();
    if (sound) saySound(); else move(k);
  }

  function open() {
    const root = document.getElementById('ipa-root'); if (!root) return;
    if (!root.firstChild) {
      root.innerHTML = `<div class="grid gap-3 lg:grid-cols-[19rem_minmax(0,1fr)] items-start">
        <section class="card-x p-3 space-y-2 sticky top-[calc(3.75rem+env(safe-area-inset-top))] z-10 lg:static">
          <div class="grid grid-cols-2 gap-2" role="img" aria-label="Khẩu hình: môi nhìn thẳng, lưỡi mặt cắt"><div id="ipa-front" class="h-28 lg:h-36"></div><div id="ipa-side" class="h-28 lg:h-36"></div></div>
          <div id="ipa-detail" class="space-y-2" aria-live="polite"></div>
        </section>
        <div class="space-y-3">
          <section id="ipa-grid" class="card-x p-3 sm:p-4 space-y-3"></section>
          <form id="ipa-word" class="flex gap-2" autocomplete="off"><input name="w" maxlength="40" placeholder="Gõ một từ để xem cách đọc" aria-label="Từ tiếng Anh" autocapitalize="off" spellcheck="false" class="flex-1 min-w-0 min-h-11 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base"><button class="btn-sub">Xem</button></form>
        </div></div>`;
      rig = window.IPAMouth.mount(document.getElementById('ipa-front'), document.getElementById('ipa-side'));
      rig.front.style.cssText = rig.side.style.cssText = 'width:100%;height:100%;display:block';
      root.addEventListener('click', e => {
        const c = e.target.closest('[data-ipa]'), a = e.target.closest('[data-ipa-act]');
        if (c) pick(c.dataset.ipa, true); else if (a) (a.dataset.ipaAct === 'sound' ? saySound : sayWord)();
      });
      root.querySelector('#ipa-word').addEventListener('submit', e => { e.preventDefault(); const w = e.target.elements.w.value.trim(); if (w) window.Bridge.openSay(w); });
    }
    const paint = () => { document.getElementById('ipa-grid').innerHTML = cells(); pick(cur, false); };
    paint();
    window.Album.soundTable().then(s => {
      stats = s; paint();
      const n = [...s.values()].filter(v => v.mastered).length, el = document.getElementById('ipa-count');
      if (el) { el.textContent = `${n}/41 âm thành thạo`; el.title = 'Màu ô = mức nhớ trung bình của các thẻ đã học có âm đó'; }
    }).catch(() => { /* chưa mở khoá nội dung: bảng vẫn dùng được, chỉ thiếu màu */ });
  }
  window.IpaView = { open };
})();
