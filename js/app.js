// app/js/app.js — Điều hướng 5 mục, route (#lesson, #go, #tone, #ipa), màn Bài học / Luyện âm / Ôn tập, cài đặt
(function () {
  'use strict';

  let courseData = null;
  let activeScreen = 'scr-home';
  // Tập id các bài đã có file nội dung content/lessons/<id>.json (dò lúc nạp app)
  let availableLessons = new Set();

  // Khởi tạo
  async function init() {
    AppStorage.loadState();
    initTheme();
    setupNavigation();
    setupSettingsEvents();
    if (window.PlanView) window.PlanView.init();
    if (window.Progress) window.Progress.backfillLessons(AppStorage.getState().lessons);
    markNav('scr-home');
    await loadCourse(); // bản web: chờ ở đây tới khi qua cổng mật khẩu
    await detectAvailableLessons();
    ready = true;
    renderHome();
    updateHeaderStats();
    go(location.hash);
    window.addEventListener('hashchange', () => go(location.hash));
  }

  let ready = false;
  /** Mở theo route: '#lesson=U11L1', '#go=confuse', '#tone', '#ipa'... (#say do bridge.js lo). Trả về true nếu đã mở. */
  function go(hash) {
    const r = window.Progress.parseRoute(hash);
    if (!ready || !r || r.type === 'say') return false;
    if (r.type === 'lesson') openLesson(r.id);
    else if (r.type === 'shadow') window.LessonPlayer.startShadow();
    else showScreen(r.id);
    return true;
  }
  /** Mở bài; đang học dở đúng bài này thì vào lại bước đó. */
  function openLesson(id) {
    const R = AppStorage.getState().resume;
    return startLesson(id, R && R.id === id ? R.step : 0);
  }
  // Mục con sáng tab cha
  const PARENT = { 'scr-confuse': 'scr-practice', 'scr-tone': 'scr-practice', 'scr-ipa': 'scr-practice', 'scr-mistakes': 'scr-study', 'scr-album': 'scr-study', 'scr-badges': 'scr-settings', 'scr-plan': 'scr-settings' };
  function markNav(id) {
    const cur = PARENT[id] || id;
    document.querySelectorAll('.nav-btn').forEach(b => { if (b.dataset.target === cur) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  }

  // Quản lý theme
  function initTheme() {
    const s = AppStorage.getState().settings;
    const isDark = s.theme === 'dark' || 
      (s.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', isDark);

    const btn = document.getElementById('btn-theme-toggle');
    if (btn) {
      btn.addEventListener('click', () => {
        const currentlyDark = document.documentElement.classList.contains('dark');
        const nextTheme = currentlyDark ? 'light' : 'dark';
        document.documentElement.classList.toggle('dark', !currentlyDark);
        AppStorage.updateSettings({ theme: nextTheme });
      });
    }
  }

  // Điều hướng màn hình
  function showScreen(screenId) {
    // Rời màn đang chơi: hủy chờ "Tiếp tục" và dừng vòng lặp Âm dễ nhầm
    if (screenId === 'scr-player' && activeScreen !== 'scr-player') beforePlayer = activeScreen;
    if (screenId !== 'scr-player' && activeScreen === 'scr-player' && window.LessonPlayer) window.LessonPlayer.leave();
    const dlgT = document.getElementById('dlg-review-theory'); if (dlgT) dlgT.remove();
    if (window.AdvanceGate) window.AdvanceGate.cancel();
    if (window.Bridge && window.Bridge.stopMirror) window.Bridge.stopMirror(''); // trả micro "Soi giọng" khi rời màn
    if (window.ConfusionMode && screenId !== 'scr-confuse') window.ConfusionMode.stopLoop();
    if (window.ToneView && screenId !== 'scr-tone') window.ToneView.leave();
    if (window.FlashcardTTS) window.FlashcardTTS.stopVoice();
    document.querySelectorAll('.app-screen').forEach(el => el.classList.add('hidden'));
    document.body.classList.toggle('in-player', screenId === 'scr-player'); // ẩn thanh trên + thanh tab khi đang học bài
    const target = document.getElementById(screenId);
    if (target) {
      target.classList.remove('hidden');
      activeScreen = screenId;
      window.scrollTo(0, 0);
    }
    markNav(screenId);
    // Xoá route đã dùng để bấm lại đúng link đó vẫn mở được (trừ #say của bridge.js)
    if (location.hash && !/^#say\?/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* noop */ } }

    if (screenId === 'scr-home') renderHome();
    if (screenId === 'scr-lessons') renderLessons();
    if (screenId === 'scr-practice') renderPractice();
    if (screenId === 'scr-settings') renderSettings();
    if (screenId === 'scr-mistakes' && window.MistakeDrill) window.MistakeDrill.render();
    if (screenId === 'scr-study') renderStudy();
    if (screenId === 'scr-album' && window.Album) window.Album.render();
    if (screenId === 'scr-badges' && window.Shop) window.Shop.renderHome();
    if (screenId === 'scr-plan' && window.PlanView) window.PlanView.render();
    if (screenId === 'scr-tone' && window.ToneView) window.ToneView.open();
    if (screenId === 'scr-ipa' && window.IpaView) window.IpaView.open();
    if (window.Daily && (screenId === 'scr-badges' || screenId === 'scr-settings')) window.Daily.render();
    if (screenId === 'scr-confuse' && window.ConfusionMode) window.ConfusionMode.render();
  }

  function setupNavigation() {
    document.querySelectorAll('[data-target]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const target = btn.dataset.target;
        if (target) showScreen(target);
      });
    });
  }

  // Tải dữ liệu khóa học
  async function loadCourse() {
    try {
      const res = await fetch('./content/course.json');
      if (!res.ok) throw new Error('Không thể tải course.json: ' + res.status);
      courseData = await res.json();
    } catch (e) {
      console.error('[APP] Lỗi nạp course.json:', e);
      showToast('Lỗi nạp cấu trúc khóa học. Vui lòng mở qua start.bat (localhost:8766)!', 'error');
    }
  }

  // Dò bài nào đã có nội dung: HEAD từng file bài học (song song)
  async function detectAvailableLessons() {
    if (!courseData) return;
    const ids = (courseData.lessons || []).map(l => l.id);
    const res = await Promise.all(ids.map(id =>
      fetch(`./content/lessons/${id}.json`, { method: 'HEAD', cache: 'no-store' })
        .then(r => r.ok ? id : null)
        .catch(() => null)
    ));
    availableLessons = new Set(res.filter(Boolean));
  }

  function hasContent(lessonId) {
    return availableLessons.has(lessonId);
  }

  // Kiểm tra bài tiên quyết (MỀM: chỉ nhắc, không khóa; bài tiên quyết chưa có nội dung thì bỏ qua)
  function checkPrereq(lesson) {
    if (!lesson.prereq || lesson.prereq.length === 0) return { unlocked: true, missing: [] };
    const missing = [];
    lesson.prereq.forEach(reqId => {
      if (hasContent(reqId) && !AppStorage.isLessonCompleted(reqId)) {
        // Tìm tên bài
        const reqLesson = (courseData?.lessons || []).find(l => l.id === reqId);
        missing.push(reqLesson ? reqLesson.code : reqId);
      }
    });
    return {
      unlocked: missing.length === 0,
      missing: missing
    };
  }

  function renderHome() {
    if (!courseData) return;
    updateHeaderStats();
    if (window.Today) window.Today.render();
  }

  function courseProgress() {
    const ls = (courseData && courseData.lessons) || [];
    return { done: ls.filter(l => AppStorage.isLessonCompleted(l.id)).length, total: ls.length };
  }

  function updateHeaderStats() {
    if (window.Engage) window.Engage.refresh();
    if (window.Daily) window.Daily.render();
  }

  /** Bài kế tiếp: bài đầu tiên chưa đạt theo suggested_order. */
  function nextLesson() {
    if (!courseData) return null;
    const open = l => l && hasContent(l.id) && !AppStorage.isLessonCompleted(l.id);
    for (const item of courseData.suggested_order || []) {
      const l = item.unit !== undefined
        ? courseData.lessons.find(x => x.unit === item.unit && open(x))
        : courseData.lessons.find(x => x.id === item.lesson && open(x));
      if (l) return l;
    }
    return courseData.lessons.find(open) || null;
  }

  // ---------- Màn Bài học: chọn nhóm → chương → bài. Chỉ một chương mở. ----------
  const TRACK = { pron: 'Phát âm', errors: 'Sửa lỗi', grammar: 'Ngữ pháp', read: 'Đọc', listen: 'Nghe', speak: 'Nói' };
  const WIDE = window.matchMedia('(min-width: 1024px)');
  let curTrack = null, curUnit = null;
  const shortTitle = t => String(t).replace(/^Chương \d+\s*[—–-]\s*/, '');
  const trackOf = u => u.track || 'pron';

  function renderLessons() {
    const root = document.getElementById('lessons-root');
    if (!root || !courseData) return;
    const units = courseData.units, next = nextLesson();
    if (!curTrack) { const u = units.find(x => next && x.id === next.unit) || units[0]; curTrack = trackOf(u); curUnit = u.id; }
    const list = units.filter(u => trackOf(u) === curTrack);
    const wide = WIDE.matches;
    if (wide && !list.some(u => u.id === curUnit)) curUnit = list[0].id;
    const p = courseProgress();
    const unitRow = u => {
      const ls = courseData.lessons.filter(l => l.unit === u.id), d = ls.filter(l => AppStorage.isLessonCompleted(l.id)).length;
      const on = u.id === curUnit, full = d === ls.length && ls.length > 0;
      return `<div><button type="button" class="unit-row" data-unit="${u.id}" aria-expanded="${on}">
          <span class="grid place-items-center w-9 h-9 shrink-0 rounded-lg text-sm font-bold ${full ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'}">${full ? '✓' : u.id}</span>
          <span class="flex-1 min-w-0 text-[15px] font-semibold leading-tight text-slate-900 dark:text-white line-clamp-2">${shortTitle(u.title)}</span>
          <span class="text-sm text-slate-500 dark:text-slate-400 tabular-nums">${d}/${ls.length}</span>
        </button>${on && !wide ? `<div class="pb-2">${lessonRows(u, next)}</div>` : ''}</div>`;
    };
    root.innerHTML = `
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-lg font-extrabold text-slate-900 dark:text-white">Bài học <span class="font-semibold text-slate-500 dark:text-slate-400 tabular-nums">${p.done}/${p.total}</span></h2>
        <div id="rl-slot"></div>
      </div>
      <div class="grid grid-cols-3 sm:grid-cols-6 gap-2" role="radiogroup" aria-label="Nhóm bài">
        ${(courseData.tracks || []).map(t => `<button type="button" role="radio" aria-checked="${t.id === curTrack}" data-track="${t.id}" class="btn-sub !px-1" title="${t.title}">${TRACK[t.id] || t.title}</button>`).join('')}
      </div>
      <div class="grid gap-3 lg:grid-cols-[21rem_minmax(0,1fr)] items-start">
        <div class="card-x p-1.5">${list.map(unitRow).join('')}</div>
        ${wide ? `<div class="card-x p-3">${lessonRows(list.find(u => u.id === curUnit), next, true)}</div>` : ''}
      </div>`;
    if (window.RandomLesson) window.RandomLesson.mount();
  }

  function lessonRows(u, next, head) {
    const ls = courseData.lessons.filter(l => l.unit === u.id);
    const R = AppStorage.getState().resume;
    const row = (id, code, title, sub, cta) => {
      const st = AppStorage.getState().lessons[id], done = !!(st && st.completed);
      const mid = R && R.id === id && R.step > 0, main = next && next.id === id, on = hasContent(id) || /R$/.test(id);
      return `<li class="todo flex items-center gap-3 px-2.5 sm:px-3 py-1.5 min-h-14">
          <span class="todo-tick ${done ? 'on' : ''}" role="img" aria-label="${done ? 'Đã đạt' : 'Chưa học'}"><span class="text-xs font-bold ${done ? '' : 'text-slate-500 dark:text-slate-400'}">${done ? '✓' : code}</span></span>
          <div class="flex-1 min-w-0"><div class="text-[15px] font-semibold leading-snug text-slate-900 dark:text-white line-clamp-2">${title}</div>
            <div class="text-[13px] text-slate-500 dark:text-slate-400">${mid ? `Đang ở bước ${R.step + 1}/${R.total}` : done ? `Đã đạt ${st.score}%` : sub}</div></div>
          <button type="button" class="${main && !done ? 'btn-main !min-h-11 !px-4 !text-sm' : 'btn-sub'} shrink-0" ${on ? '' : 'disabled'} data-lesson="${id}" aria-label="${mid ? 'Học tiếp' : done ? 'Học lại' : 'Học'}: ${title.replace(/"/g, '&quot;')}">${mid ? 'Tiếp' : done ? 'Lại' : cta || 'Học'}</button>
        </li>`;
    };
    return `${head ? `<h3 class="px-2.5 pt-1 pb-2 font-extrabold text-slate-900 dark:text-white">${shortTitle(u.title)}</h3>` : ''}<ul>
      ${ls.map((l, i) => { const miss = checkPrereq(l).missing; return row(l.id, i + 1, l.title, miss.length ? `Nên học trước: ${miss.join(', ')}` : `Khoảng ${l.minutes} phút`); }).join('')}
      ${u.review ? row(u.review, 'Ôn', 'Ôn cả chương', '20 câu, đạt từ 80%', 'Ôn') : ''}</ul>`;
  }

  function onLessonsClick(e) {
    const b = e.target.closest('#lessons-root button'); if (!b) return;
    if (b.dataset.track) { curTrack = b.dataset.track; const us = courseData.units.filter(u => trackOf(u) === curTrack); curUnit = us.length === 1 ? us[0].id : null; renderLessons(); }
    else if (b.dataset.unit) { const id = +b.dataset.unit, wide = WIDE.matches; curUnit = curUnit === id && !wide ? null : id; renderLessons();
      const nb = document.querySelector(`#lessons-root [data-unit="${id}"]`); if (nb) { nb.focus({ preventScroll: true }); if (!wide) nb.scrollIntoView({ block: 'nearest' }); } }
    else if (b.dataset.lesson) openLesson(b.dataset.lesson);
  }
  document.addEventListener('click', onLessonsClick);
  WIDE.addEventListener('change', () => { if (activeScreen === 'scr-lessons') renderLessons(); });

  // ---------- Màn Luyện âm ----------
  function renderPractice() {
    const root = document.getElementById('practice-root'); if (!root) return;
    const U = window.Progress.dayUnits(), T = window.Progress.tasks();
    const st = (unit, name) => {
      const t = T.find(x => x.need.unit === unit), s = t && window.Progress.taskState(t, U);
      if (s && !s.done) return s.left ? `Hôm nay còn ${s.left} ${name}` : `Cần đúng ${s.needPct}%`;
      const n = (U[unit] || {}).n;
      return n ? `Hôm nay ${n} ${name}` : '';
    };
    const ico = d => `<svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const tile = (go, title, sub, stat, d) => `
      <button type="button" data-go="${go}" class="card-x flex items-center gap-4 p-4 sm:p-5 text-left min-h-24 hover:border-emerald-500 transition">
        <span class="grid place-items-center w-14 h-14 shrink-0 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">${ico(d)}</span>
        <span class="min-w-0"><span class="block text-base font-extrabold text-slate-900 dark:text-white">${title}</span>
        <span class="block text-sm text-slate-500 dark:text-slate-400">${sub}</span>${stat ? `<span class="block text-sm font-semibold text-emerald-700 dark:text-emerald-300">${stat}</span>` : ''}</span>
      </button>`;
    root.innerHTML = tile('#go=confuse', 'Âm dễ nhầm', 'Nghe rồi chọn 1 trong 2 từ', st('confuse', 'câu'), '<path d="M7 9a5 5 0 0 1 10 0c0 3.5-3 4-3 7a2.5 2.5 0 0 1-4.6 1.4M10 9.5a2 2 0 1 1 3 1.7"/>')
      + tile('#tone', 'Ngữ điệu &amp; Nối âm', 'Lên xuống giọng, chỗ nối từ', st('tone', 'câu'), '<path d="M3 13c2.5 0 2.5-7 5-7s2.500 9 5 9 2.500-6 4-6 2 2 4 2M5 19q3 2.500 6 0M13 19q3 2.500 6 0"/>')
      + tile('#ipa', 'Bảng khẩu hình IPA', '41 âm, xem môi và lưỡi', '', '<path d="M3.500 11.500c3-4 6-4.500 8.500-2.500 2.500-2 5.500-1.500 8.500 2.500-2.500 5-5.500 6.500-8.500 6.500s-6-1.500-8.500-6.500z"/><path d="M3.500 11.500c5 1.500 12 1.500 17 0"/>')
      + tile('#go=shadow', 'Shadowing', 'Nghe mẫu rồi nói theo, 5 câu', st('shadow', 'câu'), '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21"/>');
  }

  function startLesson(lessonId, step) {
    if (window.LessonPlayer) return window.LessonPlayer.startLesson(lessonId, step || 0);
  }
  /** Thoát giữa bài: bước đang học đã được nhớ, về màn trước đó. */
  let beforePlayer = 'scr-home';
  function leaveLesson() { showScreen(beforePlayer); }

  function startReviewLesson(reviewId) {
    if (window.LessonPlayer && window.LessonPlayer.startReview) {
      window.LessonPlayer.startReview(reviewId);
    }
  }

  function getCourse() { return courseData; }
  function getAvailableLessons() { return Array.from(availableLessons); }

  function showUpcomingNotice(code) {
    showToast(`Bài ${code} đang được soạn, chưa có nội dung.`, 'info');
  }

  // Sao chép prompt gia sư AI từ content/prompts/
  async function copyTutorPrompt(promptFileName) {
    if (!promptFileName) {
      showToast('Bài này chưa có file prompt!', 'error');
      return;
    }
    try {
      const res = await fetch(`./content/prompts/${promptFileName}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}: Không tìm thấy file prompt`);
      const text = await res.text();
      await navigator.clipboard.writeText(text);
      showToast(`Đã sao chép prompt ${promptFileName} cho Gia Sư AI!`, 'success');
    } catch (e) {
      console.error('[TUTOR] Lỗi tải prompt:', e);
      showToast(`Không thể tải prompt: ${e.message}`, 'error');
    }
  }

  // Màn Cài Đặt
  function setupSettingsEvents() {
    const btnTestVoice = document.getElementById('btn-test-voice');
    if (btnTestVoice) {
      // Thử đúng giọng máy đang chọn với 2 từ từng đọc lạ
      btnTestVoice.addEventListener('click', () => {
        const rate = parseFloat(document.getElementById('setting-rate').value || '0.9');
        if (window.FlashcardTTS) window.FlashcardTTS.speak('town. tale. The town has a tale.', { rate, machine: true });
      });
    }

    const voiceSel = document.getElementById('setting-voice');
    if (voiceSel) {
      voiceSel.addEventListener('change', (e) => AppStorage.updateSettings({ voiceName: e.target.value }));
      window.onTTSVoicesChanged = () => renderVoiceOptions();
    }
    const srcSel = document.getElementById('setting-audio-source');
    if (srcSel) srcSel.addEventListener('change', (e) => AppStorage.updateSettings({ audioSource: e.target.value }));
    const hoverChk = document.getElementById('setting-hover-speak');
    if (hoverChk) hoverChk.addEventListener('change', (e) => AppStorage.updateSettings({ hoverSpeak: e.target.checked }));

    const rateInput = document.getElementById('setting-rate');
    const rateVal = document.getElementById('setting-rate-val');
    if (rateInput && rateVal) {
      rateInput.addEventListener('input', (e) => {
        rateVal.innerText = `${e.target.value}x`;
      });
      rateInput.addEventListener('change', (e) => {
        AppStorage.updateSettings({ rate: parseFloat(e.target.value) });
      });
    }

    const cardsInput = document.getElementById('setting-cards-day');
    if (cardsInput) {
      cardsInput.addEventListener('change', (e) => {
        AppStorage.updateSettings({ newCardsPerDay: parseInt(e.target.value, 10) || 15 });
      });
    }

    // Export JSON
    const btnExport = document.getElementById('btn-export-json');
    if (btnExport) {
      btnExport.addEventListener('click', () => {
        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(AppStorage.exportJSON());
        const dl = document.createElement('a');
        dl.setAttribute("href", dataStr);
        dl.setAttribute("download", `vspeak_progress_${new Date().toISOString().slice(0, 10)}.json`);
        dl.click();
        showToast('Đã xuất file JSON thành công!', 'success');
      });
    }

    // Import JSON
    const fileImport = document.getElementById('file-import-json');
    if (fileImport) {
      fileImport.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
          const res = AppStorage.importJSON(event.target.result);
          if (res.success) {
            showToast(`Khôi phục dữ liệu thành công! (${res.countLessons} bài đã học)`, 'success');
            if (window.Progress) window.Progress.backfillLessons(AppStorage.getState().lessons);
            renderHome();
            if (window.PlanView && activeScreen === 'scr-plan') window.PlanView.render();
            renderSettings();
          } else {
            showToast('Lỗi nhập file: ' + res.error, 'error');
          }
        };
        reader.readAsText(file);
      });
    }

    // Reset All
    const btnReset = document.getElementById('btn-reset-progress');
    if (btnReset) {
      btnReset.addEventListener('click', () => {
        if (confirm('Bạn có chắc chắn muốn xóa toàn bộ tiến độ học và làm lại từ đầu?')) {
          AppStorage.resetAll();
          showToast('Đã đặt lại tiến độ về mặc định!', 'info');
          renderHome();
          renderSettings();
        }
      });
    }
  }

  function renderSettings() {
    const s = AppStorage.getState().settings;
    if (window.Engage) window.Engage.syncSettings();
    const rateInput = document.getElementById('setting-rate');
    const rateVal = document.getElementById('setting-rate-val');
    if (rateInput && rateVal) {
      rateInput.value = s.rate || 0.9;
      rateVal.innerText = `${s.rate || 0.9}x`;
    }
    const cardsInput = document.getElementById('setting-cards-day');
    if (cardsInput) cardsInput.value = s.newCardsPerDay || 15;
    const srcSel = document.getElementById('setting-audio-source');
    if (srcSel) srcSel.value = s.audioSource === 'machine' ? 'machine' : 'human';
    const hoverChk = document.getElementById('setting-hover-speak');
    if (hoverChk) hoverChk.checked = s.hoverSpeak !== false;
    renderVoiceOptions();
  }

  // Danh sách giọng en đã xếp hạng (tốt nhất trên cùng); '' = tự chọn giọng tốt nhất
  function renderVoiceOptions() {
    const sel = document.getElementById('setting-voice');
    if (!sel || !window.FlashcardTTS) return;
    const voices = window.FlashcardTTS.getVoices();
    const auto = window.FlashcardTTS.getAutoVoice();
    const cur = AppStorage.getState().settings.voiceName || '';
    const opt = (v, label) => `<option value="${v.replace(/"/g, '&quot;')}"${v === cur ? ' selected' : ''}>${label.replace(/</g, '&lt;')}</option>`;
    sel.innerHTML = opt('', `Tự chọn tốt nhất${auto ? ' (' + auto.name + ')' : ''}`) +
      voices.map(v => opt(v.name, `${v.name} · ${v.lang}${v.localService ? '' : ' · online'}`)).join('');
  }

  // Màn Ôn tập: hũ nhớ + Sổ lỗi + album, vừa một màn
  async function renderStudy() {
    const panel = document.getElementById('study-panel');
    if (!panel || !window.LessonPlayer) return;
    const nErr = (AppStorage.getState().mistakes || []).length, can = window.MistakeDrill ? window.MistakeDrill.count() : 0;
    const draw = (c) => {
      const total = c ? c.due.length + c.fresh.length : 0;
      panel.innerHTML = `
      <section class="card-x p-4 sm:p-5 space-y-4">
        <div class="flex items-baseline justify-between gap-3"><h3 class="font-extrabold text-slate-900 dark:text-white">Hũ nhớ</h3>
          <span class="text-sm text-slate-500 dark:text-slate-400 tabular-nums">${c ? `${c.due.length} đến hạn, ${c.fresh.length} mới` : ''}</span></div>
        ${window.Engage.jarsHtml(AppStorage.getJarsSummary())}
        ${!c ? '<button type="button" class="btn-main w-full" disabled>Đang đếm thẻ</button>'
          : total ? `<button type="button" class="btn-main w-full" onclick="App.startLesson('STUDY')">Ôn ${total} thẻ</button>`
          : '<p class="text-sm font-semibold text-emerald-700 dark:text-emerald-300 text-center">Hôm nay hết thẻ cần ôn</p>'}
      </section>
      <section class="card-x p-4 sm:p-5 space-y-3">
        <div class="flex items-baseline justify-between gap-3"><h3 class="font-extrabold text-slate-900 dark:text-white">Sổ lỗi</h3><span class="text-sm text-slate-500 dark:text-slate-400 tabular-nums">${nErr} lỗi</span></div>
        <div class="grid grid-cols-2 gap-2"><button type="button" class="btn-main !px-2" ${can ? '' : 'disabled'} onclick="App.showScreen('scr-mistakes');MistakeDrill.start()">Ôn lỗi</button>
          <button type="button" class="btn-sub !min-h-12" onclick="App.showScreen('scr-mistakes')">Xem sổ</button></div>
      </section>
      <button type="button" onclick="App.showScreen('scr-album')" class="card-x set-link">Album sticker<span class="text-slate-400" aria-hidden="true">›</span></button>`;
    };
    draw(null);
    const c = await window.LessonPlayer.collectStudyCards();
    if (activeScreen === 'scr-study') draw(c);
  }

  function exportMistakes() {
    const blob = new Blob(["\uFEFF" + AppStorage.exportMistakesCSV()], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `so_loi_phat_am_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast('Đã xuất file CSV', 'success');
  }

  // Toast Notification
  function showToast(msg, type = 'info') {
    const c = document.getElementById('toast-container');
    if (!c) return;
    const t = document.createElement('div');
    const color = type === 'error' ? 'bg-red-600 text-white' : type === 'success' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-white';
    t.className = `px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold ${color} transform transition-[opacity,translate] duration-300 translate-y-2 opacity-0 flex items-center gap-2`;
    t.innerText = msg;
    c.appendChild(t);

    setTimeout(() => {
      t.classList.remove('translate-y-2', 'opacity-0');
    }, 10);

    setTimeout(() => {
      t.classList.add('opacity-0');
      setTimeout(() => t.remove(), 300);
    }, 3000);
  }

  // Public API
  window.App = {
    init,
    showScreen,
    go,
    openLesson,
    leaveLesson,
    nextLesson,
    courseProgress,
    exportMistakes,
    screen: () => activeScreen,
    lastScreen: () => beforePlayer,
    startLesson,
    startReviewLesson,
    showUpcomingNotice,
    copyTutorPrompt,
    getCourse,
    getAvailableLessons,
    hasContent,
    showToast
  };

  document.addEventListener('DOMContentLoaded', init);
})();
