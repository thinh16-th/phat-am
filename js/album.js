// app/js/album.js — C4 Album sticker Vàng + C17 Bảng thành thạo 41 âm IPA (màn Ôn tập) (2026-12-12 [claude] peer D)
// Hợp đồng: report/ENGAGEMENT_SPEC.md (mục 1 luật cứng, mục 3 asset) · ý tưởng: report/ENGAGEMENT_BRAINSTORM.md C4, C17.
//
// C4: sticker = từ có icon riêng trong manifest G03 (bỏ icon nhóm khái niệm) VÀ là mặt trước của một thẻ trong khoá.
//     Sticker "có" khi một thẻ của từ đó từng lên hũ Vàng (box 6). Lưu ở AppStorage state.album = { words: { từ: ngày } },
//     rớt hũ vẫn giữ sticker, chỉ hiện chấm "cần ôn". Trang theo chủ đề = thư mục icon trong manifest.
// C17: bảng thẻ → âm dựng LÚC CHẠY trong bộ nhớ từ back.ipa của thẻ (bài đã tải qua LessonPlayer.loadLessonsWithContent),
//     không ghi nội dung bài ra đâu cả. Màu ô = hũ trung bình của các thẻ đã học chứa âm đó.
//
// API: window.Album = { render(), onStudyResult(slotEl) }.
// Gọi lười: AppStorage / App / LessonPlayer / Shared / Engage / MotionFx / MouthRig / FlashcardTTS đều có thể chưa nạp.
(function () {
  'use strict';

  const ICON_DIR = './vendor/flashcard/assets/words/';
  const ART = './assets/daily/';
  const MIN_LEARNED = 3; // số thẻ đã học tối thiểu để một âm được tính "thành thạo" (tránh 1 thẻ may mắn)
  const reduce = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => (window.Shared && window.Shared.dayKey) ? window.Shared.dayKey() : new Date().toLocaleDateString('sv-SE');
  const award = id => { try { return !!(window.Shared && window.Shared.award && window.Shared.award(id)); } catch (e) { return false; } };
  const play = n => { try { if (window.Engage && window.Engage.play) window.Engage.play(n); } catch (e) { /* tắt tiếng */ } };
  const speak = t => { if (t && window.FlashcardTTS) window.FlashcardTTS.speak(t); };
  const wordKey = w => String(w || '').toLowerCase().split('(')[0].replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

  const THEME_VI = {
    actions: 'Hành động', things: 'Đồ vật', people: 'Con người', travel: 'Đi lại', shopping: 'Mua sắm',
    feelings: 'Cảm xúc', home: 'Nhà cửa', clothing: 'Quần áo', body: 'Cơ thể', food: 'Đồ ăn', weather_time: 'Thời tiết & giờ',
    water: 'Nước', animals: 'Động vật', city: 'Thành phố', nature: 'Thiên nhiên', sweets: 'Đồ ngọt', health: 'Sức khoẻ',
    office: 'Văn phòng', play: 'Vui chơi', tech: 'Công nghệ'
  };
  const SKIP_DIRS = new Set(['concept', 'mouth', 'anim96']);

  // ---------- 41 âm Mỹ (khoá = khoá rig vendor/flashcard/ipa-mouth.js; nhãn = kiểu ghi trong bài) ----------
  const GROUPS = [
    { id: 'v', label: 'Nguyên âm đơn', keys: ['i', 'ɪ', 'ɛ', 'æ', 'ɑ', 'ɔ', 'ʊ', 'u', 'ʌ', 'ə', 'ɝ', 'ɚ'] },
    { id: 'd', label: 'Nguyên âm đôi', keys: ['eɪ', 'aɪ', 'ɔɪ', 'aʊ', 'oʊ'] },
    { id: 'c', label: 'Phụ âm', keys: ['p', 'b', 't', 'd', 'k', 'ɡ', 'f', 'v', 'θ', 'ð', 's', 'z', 'ʃ', 'ʒ', 'tʃ', 'dʒ', 'h', 'm', 'n', 'ŋ', 'l', 'r', 'w', 'j'] }
  ];
  const LABEL = { i: 'iː', u: 'uː', ɑ: 'ɑː', ɔ: 'ɔː', ɛ: 'e', ɝ: 'ɜːr', ɚ: 'ər' };
  const KW_FALLBACK = { i: 'see', 'ɪ': 'sit', 'ʊ': 'book', u: 'food', 'ɛ': 'bed', 'ə': 'about', 'ɚ': 'teacher', 'ɝ': 'bird', 'æ': 'cat', 'ʌ': 'cup', 'ɑ': 'father', 'ɔ': 'law',
    'eɪ': 'say', 'aɪ': 'my', 'ɔɪ': 'boy', 'aʊ': 'now', 'oʊ': 'go', p: 'pen', b: 'bad', t: 'tea', d: 'do', 'tʃ': 'chair', 'dʒ': 'job', k: 'key', 'ɡ': 'get',
    f: 'fan', v: 'van', 'θ': 'think', 'ð': 'this', s: 'sun', z: 'zoo', 'ʃ': 'she', 'ʒ': 'vision', m: 'man', n: 'no', 'ŋ': 'sing', h: 'hat', l: 'leg', r: 'red', w: 'we', j: 'yes' };
  const kw = k => ((window.IPAMouth && window.IPAMouth.KW) || KW_FALLBACK)[k] || KW_FALLBACK[k] || '';

  // Tách chuỗi IPA của thẻ thành tập âm (khớp dài nhất trước). Ký hiệu kiểu sách VN + kiểu CMU đều nhận.
  const VOWEL_CH = new Set('iɪeɛæaɑɒɔoʊuʌəɜɝɚ'.split(''));
  const MULTI = [
    ['ɜːr', 'ɝ'], ['ɜr', 'ɝ'], ['ɜː', 'ɝ'],
    ['eɪ', 'eɪ'], ['aɪ', 'aɪ'], ['ɔɪ', 'ɔɪ'], ['aʊ', 'aʊ'], ['oʊ', 'oʊ'], ['əʊ', 'oʊ'],
    ['tʃ', 'tʃ'], ['dʒ', 'dʒ'],
    ['iː', 'i'], ['uː', 'u'], ['ɑː', 'ɑ'], ['ɔː', 'ɔ']
  ];
  const SINGLE = {
    i: 'i', 'ɪ': 'ɪ', e: 'ɛ', 'ɛ': 'ɛ', 'æ': 'æ', a: 'ɑ', 'ɑ': 'ɑ', 'ɒ': 'ɑ', 'ɔ': 'ɔ', o: 'oʊ', 'ʊ': 'ʊ', u: 'u', 'ʌ': 'ʌ', 'ə': 'ə', 'ɝ': 'ɝ', 'ɚ': 'ɚ',
    p: 'p', b: 'b', t: 't', d: 'd', k: 'k', 'ɡ': 'ɡ', g: 'ɡ', f: 'f', v: 'v', 'θ': 'θ', 'ð': 'ð', s: 's', z: 'z', 'ʃ': 'ʃ', 'ʒ': 'ʒ',
    h: 'h', m: 'm', n: 'n', 'ŋ': 'ŋ', l: 'l', r: 'r', 'ɹ': 'r', w: 'w', j: 'j', y: 'j', 'ɾ': 't'
  };
  function ipaSounds(ipa) {
    const s = String(ipa || '').normalize('NFC').replace(/[\/\[\]ˈˌ.‿̩̚()ʔ↗↘\s\-,|]/g, '');
    const out = new Set();
    for (let i = 0; i < s.length;) {
      // /ər/ trước phụ âm hoặc cuối = ɚ; trước nguyên âm thì là /ə/ + /r/ (vd /əraɪv/)
      if (s[i] === 'ə' && s[i + 1] === 'r' && !VOWEL_CH.has(s[i + 2] || '')) { out.add('ɚ'); i += 2; continue; }
      const m = MULTI.find(([k]) => s.startsWith(k, i));
      if (m) { out.add(m[1]); i += m[0].length; continue; }
      const one = SINGLE[s[i]];
      if (one) out.add(one);
      i += 1; // ː lẻ, dấu lạ: bỏ qua
    }
    return out;
  }

  // ---------- Dữ liệu (chỉ trong bộ nhớ phiên) ----------
  let manifestP = null;
  let indexP = null;   // Promise<{ words: Map(key → {key, theme, file, cards:[id]}), themes: [{id, keys}], sounds: Map(sym → [cardId]) }>

  function loadManifest() {
    const LP = window.LessonPlayer;
    if (LP && LP.wordIcons && Object.keys(LP.wordIcons).length) return Promise.resolve(LP.wordIcons);
    if (!manifestP) {
      manifestP = fetch(ICON_DIR + 'manifest.json').then(r => (r.ok ? r.json() : {})).then(j => j.items || {}).catch(() => ({}));
    }
    return manifestP;
  }

  function buildIndex() {
    if (indexP) return indexP;
    indexP = (async () => {
      const LP = window.LessonPlayer;
      const [icons, lessons] = await Promise.all([loadManifest(), LP && LP.loadLessonsWithContent ? LP.loadLessonsWithContent(null) : []]);
      const words = new Map();
      const sounds = new Map();
      (lessons || []).forEach(l => (l.cards || []).forEach(c => {
        const k = wordKey(c.front);
        const it = icons[k];
        if (it && !it.concept && it.file) {
          const theme = String(it.file).split('/')[0];
          if (!SKIP_DIRS.has(theme)) {
            if (!words.has(k)) words.set(k, { key: k, word: k.replace(/_/g, ' '), theme, file: it.file, cards: [] });
            words.get(k).cards.push(c.id);
          }
        }
        ipaSounds(c.back && c.back.ipa).forEach(sym => {
          if (!sounds.has(sym)) sounds.set(sym, []);
          sounds.get(sym).push(c.id);
        });
      }));
      const byTheme = new Map();
      words.forEach(w => { if (!byTheme.has(w.theme)) byTheme.set(w.theme, []); byTheme.get(w.theme).push(w.key); });
      const themes = [...byTheme].map(([id, keys]) => ({ id, keys: keys.sort() })).sort((a, b) => b.keys.length - a.keys.length);
      // Khoá học/danh sách bài chưa nạp xong (bấm Ôn tập sớm) → không giữ chỉ mục rỗng cả phiên
      if (!lessons || !lessons.length) indexP = null;
      return { words, themes, sounds };
    })().catch(e => { indexP = null; throw e; });
    return indexP;
  }

  function albumState() {
    const st = window.AppStorage && window.AppStorage.getState();
    if (!st) return null;
    if (!st.album || typeof st.album !== 'object') st.album = { words: {} };
    if (!st.album.words || typeof st.album.words !== 'object') st.album.words = {};
    return st;
  }
  const box = id => { const c = window.AppStorage && window.AppStorage.getCard(id); return c ? (c.box || 1) : 0; };

  // Ghi sticker mới cho từ có thẻ đang ở hũ Vàng. Trả về danh sách khoá từ vừa có.
  function syncGold(words) {
    const st = albumState();
    if (!st) return [];
    const got = st.album.words;
    const fresh = [];
    words.forEach(w => { if (!got[w.key] && w.cards.some(id => box(id) === 6)) { got[w.key] = today(); fresh.push(w.key); } });
    if (fresh.length) window.AppStorage.saveState();
    return fresh;
  }

  function checkAlbumAwards(idx) {
    const st = albumState();
    if (!st) return;
    const got = st.album.words;
    if (idx.themes.some(t => t.keys.length && t.keys.every(k => got[k]))) award('album_theme');
    if (Object.keys(got).length >= 100) award('album_100');
  }

  function soundStats(idx) {
    const res = new Map();
    GROUPS.forEach(g => g.keys.forEach(k => {
      const ids = idx.sounds.get(k) || [];
      const learned = ids.map(box).filter(b => b > 0);
      const avg = learned.length ? learned.reduce((a, b) => a + b, 0) / learned.length : 0;
      res.set(k, { total: ids.length, learned: learned.length, avg, gold: learned.filter(b => b === 6).length,
        mastered: learned.length >= MIN_LEARNED && avg >= 4 });
    }));
    return res;
  }

  function checkIpaAwards(stats) {
    const vals = [...stats.values()];
    const mastered = vals.filter(v => v.mastered).length;
    const possible = vals.filter(v => v.total > 0);
    if (mastered >= 10) award('ipa_10');
    if (possible.length && possible.every(v => v.mastered)) award('ipa_all');
  }

  // ---------- Giao diện ----------
  let curTheme = null;
  let detailKey = null;

  function ensureStyle() {
    if (document.getElementById('album-style')) return;
    const st = document.createElement('style');
    st.id = 'album-style';
    st.textContent = `
@keyframes alb-fly { 0% { opacity: 0; transform: translateY(28px) scale(.4) rotate(-12deg); } 70% { opacity: 1; transform: translateY(-4px) scale(1.08) rotate(3deg); } 100% { opacity: 1; transform: none; } }
.alb-fly { animation: alb-fly 500ms cubic-bezier(.2,.9,.3,1.2) backwards; }
.alb-sil { filter: brightness(0); opacity: .15; }
.dark .alb-sil { filter: brightness(0) invert(1); opacity: .12; }
.alb-slot { background: url(${ART}album_slot.svg) center/contain no-repeat; }
@media (prefers-reduced-motion: reduce) { .alb-fly { animation: none; } }`;
    document.head.appendChild(st);
  }

  function root() {
    let el = document.getElementById('study-extras');
    if (!el) {
      const scr = document.getElementById('scr-study');
      if (!scr) return null;
      el = document.createElement('div');
      el.id = 'study-extras';
      el.className = 'space-y-6';
      scr.appendChild(el);
    }
    return el;
  }

  const CARD = 'bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3';

  function cellCls(v) {
    if (!v.total) return 'bg-slate-50 dark:bg-slate-900 text-slate-300 dark:text-slate-700 border-slate-100 dark:border-slate-800';
    if (!v.learned) return 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700';
    if (v.avg >= 5.5) return 'bg-yellow-300 dark:bg-yellow-500/80 text-yellow-950 border-yellow-400';
    if (v.avg >= 4) return 'bg-emerald-500 dark:bg-emerald-600 text-white border-emerald-600';
    if (v.avg >= 3) return 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-900';
    if (v.avg >= 2) return 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-900';
    return 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-900';
  }

  function tip(k, v) {
    const head = `/${LABEL[k] || k}/ · ${kw(k)}`;
    if (!v.total) return `${head} — chưa có thẻ`;
    if (!v.learned) return `${head} — ${v.total} thẻ, chưa học`;
    return `${head} — đã học ${v.learned}/${v.total} thẻ · hũ TB ${v.avg.toFixed(1)}${v.gold ? ` · ${v.gold} Vàng` : ''}${v.mastered ? ' · thành thạo' : ''}`;
  }

  function ipaHtml(stats) {
    const mastered = [...stats.values()].filter(v => v.mastered).length;
    const groups = GROUPS.map(g => `
      <div class="space-y-1">
        <div class="text-[10px] font-bold uppercase text-slate-400">${g.label}</div>
        <div class="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-12 gap-1.5">
          ${g.keys.map(k => {
            const v = stats.get(k);
            return `<button type="button" data-ipa="${esc(k)}" title="${esc(tip(k, v))}" aria-label="${esc(tip(k, v))}"
              class="h-10 rounded-lg border font-mono font-bold text-sm transition motion-safe:hover:scale-105 focus:outline-none focus:ring-2 focus:ring-emerald-400 ${cellCls(v)}${detailKey === k ? ' ring-2 ring-emerald-500' : ''}">${esc(LABEL[k] || k)}</button>`;
          }).join('')}
        </div>
      </div>`).join('');
    return `
      <section id="alb-ipa" class="${CARD}">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-white">Bảng 41 âm</h3>
          <span class="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 cursor-help"
            title="Màu = hũ trung bình của thẻ đã học chứa âm đó. Thành thạo: ≥ ${MIN_LEARNED} thẻ đã học, hũ TB ≥ 4. Bấm ô để nghe từ mẫu và xem khẩu hình.">${mastered}/41 thành thạo ⓘ</span>
        </div>
        ${groups}
        <div id="alb-ipa-detail"></div>
      </section>`;
  }

  // silent: vẽ lại khi quay về Ôn tập → không tự phát tiếng (chỉ phát khi người dùng bấm ô âm)
  function showDetail(k, stats, silent) {
    const pane = document.getElementById('alb-ipa-detail');
    if (!pane) return;
    detailKey = k;
    document.querySelectorAll('#alb-ipa [data-ipa]').forEach(b => b.classList.toggle('ring-2', b.dataset.ipa === k));
    document.querySelectorAll('#alb-ipa [data-ipa]').forEach(b => b.classList.toggle('ring-emerald-500', b.dataset.ipa === k));
    const v = stats.get(k);
    const R = window.MouthRig;
    const rig = R && window.IPAMouth && window.IPAMouth.PHON && window.IPAMouth.PHON[k] ? R.html([{ key: k, syms: [LABEL[k] || k] }], { small: true }) : '';
    pane.innerHTML = `
      <div class="flex flex-wrap items-center gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
        ${rig || `<button type="button" data-say="${esc(kw(k))}" class="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-mono font-bold">/${esc(LABEL[k] || k)}/ · ${esc(kw(k))} 🔊</button>`}
        <div class="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
          <div class="font-mono font-bold text-base text-slate-900 dark:text-white">/${esc(LABEL[k] || k)}/</div>
          <div>${v.learned ? `${v.learned}/${v.total} thẻ · hũ TB ${v.avg.toFixed(1)}` : (v.total ? `${v.total} thẻ, chưa học` : 'Chưa có thẻ')}</div>
        </div>
      </div>`;
    const sayBtn = pane.querySelector('[data-say]');
    if (sayBtn) sayBtn.addEventListener('click', () => speak(sayBtn.dataset.say));
    if (rig && R.activate) R.activate(pane, { delay: 0 });
    if (!silent) speak(kw(k));
    if (!silent && window.MotionFx && pane.firstElementChild) window.MotionFx.animIn(pane.firstElementChild, { y: 8 }, { preset: 'snappy' });
  }

  function iconImg(w, cls, sil) {
    return `<img src="${ICON_DIR}${esc(w.file)}" alt="" loading="lazy" decoding="async" draggable="false" class="${cls}${sil ? ' alb-sil' : ''} select-none" onerror="this.style.visibility='hidden'">`;
  }

  function albumHtml(idx) {
    const st = albumState();
    const got = (st && st.album.words) || {};
    const total = idx.words.size;
    const have = [...idx.words.keys()].filter(k => got[k]).length;
    if (!idx.themes.length) return '';
    if (!curTheme || !idx.themes.some(t => t.id === curTheme)) {
      const withGot = idx.themes.find(t => t.keys.some(k => got[k]));
      curTheme = (withGot || idx.themes[0]).id;
    }
    const tabs = idx.themes.map(t => {
      const n = t.keys.filter(k => got[k]).length;
      const on = t.id === curTheme;
      const done = n === t.keys.length;
      return `<button type="button" data-theme="${esc(t.id)}" aria-pressed="${on}" class="shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${on
        ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'}">${esc(THEME_VI[t.id] || t.id)} <span class="font-mono opacity-80">${done ? '★' : `${n}/${t.keys.length}`}</span></button>`;
    }).join('');
    const theme = idx.themes.find(t => t.id === curTheme);
    const slots = theme.keys.map(k => {
      const w = idx.words.get(k);
      const owned = !!got[k];
      const drop = owned && !w.cards.some(id => box(id) === 6);
      return `<button type="button" ${owned ? `data-word="${esc(w.word)}"` : 'disabled'} title="${owned ? esc(w.word) + (drop ? ' · cần ôn' : '') : 'Chưa có: đưa thẻ lên hũ Vàng'}"
        class="alb-slot relative aspect-square rounded-xl border p-1.5 flex flex-col items-center justify-center gap-0.5 transition ${owned
          ? 'border-yellow-300 dark:border-yellow-700 bg-yellow-50/60 dark:bg-yellow-950/20 motion-safe:hover:scale-105'
          : 'border-dashed border-slate-200 dark:border-slate-700 cursor-default'}">
        ${iconImg(w, 'w-3/5 h-3/5 object-contain', !owned)}
        <span class="text-[10px] leading-tight truncate max-w-full ${owned ? 'text-slate-700 dark:text-slate-200 font-semibold' : 'text-slate-300 dark:text-slate-600'}">${owned ? esc(w.word) : '?'}</span>
        ${drop ? '<span class="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-500" aria-label="Cần ôn"></span>' : ''}
      </button>`;
    }).join('');
    return `
      <section id="alb-album" class="${CARD}">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
            <img src="${ART}album_page.svg" alt="" class="w-5 h-5" onerror="this.remove()">Album sticker</h3>
          <span class="text-xs font-mono font-bold text-yellow-600 dark:text-yellow-400 cursor-help"
            title="Mỗi từ có hình được 1 sticker khi thẻ của nó lên hũ Vàng. Thẻ rớt hũ vẫn giữ sticker, chỉ hiện chấm cam “cần ôn”.">${have}/${total} ⓘ</span>
        </div>
        <div class="flex gap-1.5 overflow-x-auto pb-1">${tabs}</div>
        <div class="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2">${slots}</div>
      </section>`;
  }

  function bind(el, idx, stats) {
    el.querySelectorAll('[data-ipa]').forEach(b => b.addEventListener('click', () => showDetail(b.dataset.ipa, stats)));
    el.querySelectorAll('[data-theme]').forEach(b => b.addEventListener('click', () => {
      curTheme = b.dataset.theme;
      const sec = document.getElementById('alb-album');
      if (!sec) return;
      sec.outerHTML = albumHtml(idx);
      bind(document.getElementById('alb-album'), idx, stats);
      const tab = document.querySelector(`#alb-album [data-theme="${window.CSS && CSS.escape ? CSS.escape(curTheme) : curTheme}"]`);
      if (tab) tab.focus({ preventScroll: true }); // outerHTML thay cả mục → giữ tiêu điểm ở tab vừa chọn
      if (window.MotionFx && !reduce()) window.MotionFx.stagger([...document.querySelectorAll('#alb-album .alb-slot')].slice(0, 24), { y: 8, s: 0.9 }, { preset: 'snappy', dt: 0.015 });
    }));
    el.querySelectorAll('[data-word]').forEach(b => b.addEventListener('click', () => speak(b.dataset.word)));
  }

  let renderSeq = 0;
  async function render() {
    const el = root();
    if (!el || !window.AppStorage) return;
    ensureStyle();
    const seq = ++renderSeq;
    if (!el.innerHTML) el.innerHTML = `<p class="text-xs text-slate-400 text-center">Đang tải bảng âm và album…</p>`;
    let idx;
    try { idx = await buildIndex(); } catch (e) { console.warn('[ALBUM] Không dựng được chỉ mục:', e); el.innerHTML = ''; return; }
    if (seq !== renderSeq) return;
    syncGold(idx.words);
    const stats = soundStats(idx);
    el.innerHTML = ipaHtml(stats) + albumHtml(idx);
    bind(el, idx, stats);
    if (detailKey) showDetail(detailKey, stats, true);
    checkIpaAwards(stats);
    checkAlbumAwards(idx);
  }

  // Màn kết quả phiên Ôn tập: sticker mới bay vào (chỉ sau khi đã trả lời xong, không ở màn câu hỏi)
  async function onStudyResult(slot) {
    if (!slot || !window.AppStorage) return;
    ensureStyle();
    let idx;
    try { idx = await buildIndex(); } catch (e) { return; }
    const fresh = syncGold(idx.words);
    if (fresh.length) {
      const show = fresh.slice(0, 6);
      slot.innerHTML = `
        <div class="pt-1 space-y-1.5">
          <div class="text-xs font-bold text-yellow-700 dark:text-yellow-300">+${fresh.length} sticker mới</div>
          <div class="flex flex-wrap justify-center gap-2">
            ${show.map((k, i) => {
              const w = idx.words.get(k);
              return `<button type="button" data-word="${esc(w.word)}" title="${esc(w.word)}" style="animation-delay:${i * 20}ms"
                class="alb-fly w-14 h-14 rounded-xl border border-yellow-300 dark:border-yellow-700 bg-yellow-50 dark:bg-yellow-950/30 p-1.5 flex items-center justify-center">
                ${iconImg(w, 'w-full h-full object-contain', false)}</button>`;
            }).join('')}
            ${fresh.length > show.length ? `<span class="self-center text-xs font-mono text-slate-500">+${fresh.length - show.length}</span>` : ''}
          </div>
        </div>`;
      slot.querySelectorAll('[data-word]').forEach(b => b.addEventListener('click', () => speak(b.dataset.word)));
      play('pop');
    }
    checkAlbumAwards(idx);
    checkIpaAwards(soundStats(idx));
  }

  window.Album = { render, onStudyResult, _ipaSounds: ipaSounds };
})();
