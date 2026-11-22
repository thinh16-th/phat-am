// app/js/app.js — Logic chính cho màn Home, điều hướng và cài đặt
(function () {
  'use strict';

  let courseData = null;
  let activeScreen = 'scr-home';
  let smartNextId = null; // bài gợi ý tiếp theo: dòng duy nhất có nút "Bắt đầu" màu nhấn
  // Tập id các bài đã có file nội dung content/lessons/<id>.json (dò lúc nạp app)
  let availableLessons = new Set();

  // Khởi tạo
  async function init() {
    AppStorage.loadState();
    initTheme();
    setupNavigation();
    setupSettingsEvents();
    setupMistakesEvents();
    if (window.PlanView) window.PlanView.init();
    await loadCourse();
    await detectAvailableLessons();
    renderHome();
    updateHeaderStats();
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
    if (window.AdvanceGate) window.AdvanceGate.cancel();
    if (window.ConfusionMode && screenId !== 'scr-confuse') window.ConfusionMode.stopLoop();
    document.querySelectorAll('.app-screen').forEach(el => el.classList.add('hidden'));
    document.body.classList.toggle('in-player', screenId === 'scr-player'); // ẩn thanh tab đáy khi đang học bài
    const target = document.getElementById(screenId);
    if (target) {
      target.classList.remove('hidden');
      activeScreen = screenId;
      window.scrollTo(0, 0);
    }
    // Cập nhật nav active
    document.querySelectorAll('.nav-btn').forEach(btn => {
      const targetId = btn.dataset.target;
      if (targetId === screenId) {
        btn.classList.add('text-emerald-600', 'dark:text-emerald-400', 'font-bold');
      } else {
        btn.classList.remove('text-emerald-600', 'dark:text-emerald-400', 'font-bold');
      }
    });

    if (screenId === 'scr-home') renderHome();
    if (screenId === 'scr-settings') renderSettings();
    if (screenId === 'scr-mistakes') renderMistakes();
    if (screenId === 'scr-study') renderStudy();
    if (screenId === 'scr-plan' && window.PlanView) window.PlanView.render();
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

  // Render Màn Home
  function renderHome() {
    if (!courseData) return;
    updateHeaderStats();
    renderSmartNext();
    renderCourseUnits();
  }

  function updateHeaderStats() {
    const jars = AppStorage.getJarsSummary();
    const container = document.getElementById('header-jars');
    if (container) {
      const jarNames = ['1', '2', '3', '4', '5', 'Vàng'];
      const jarColors = [
        'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300',
        'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300',
        'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300',
        'bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300',
        'bg-pink-100 dark:bg-pink-950 text-pink-700 dark:text-pink-300',
        'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-bold border border-amber-300'
      ];
      container.innerHTML = jarNames.map((name, i) => `
        <div class="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg ${jarColors[i]}" title="Hũ ${name}: ${jars[i + 1]} thẻ">
          <span>H${name}:</span>
          <span class="font-bold">${jars[i + 1]}</span>
        </div>
      `).join('');
    }

    // Đếm tổng bài đã xong
    let doneCount = 0;
    (courseData?.lessons || []).forEach(l => {
      if (AppStorage.isLessonCompleted(l.id)) doneCount++;
    });
    const total = (courseData?.lessons || []).length || 32;
    const pct = Math.round((doneCount / total) * 100);

    const progressText = document.getElementById('home-progress-text');
    if (progressText) progressText.innerText = `${doneCount}/${total} bài (${pct}%)`;

    const meta = document.getElementById('home-course-meta');
    if (meta && courseData) {
      meta.innerText = `${(courseData.units || []).length} chương · ${total} bài học · ${(courseData.reviews || []).length} bài ôn chương · ${(courseData.tracks || []).length} mảng: ${(courseData.tracks || []).map(t => t.title).join(', ')}`;
    }

    const progressBar = document.getElementById('home-progress-bar');
    if (progressBar) progressBar.style.width = `${pct}%`;
  }

  // Render Smart Next Banner (Bài nên học tiếp theo theo thứ tự ưu tiên TOEIC)
  function renderSmartNext() {
    const banner = document.getElementById('smart-next-banner');
    if (!banner || !courseData) return;

    // Tìm bài đầu tiên chưa xong theo suggested_order
    let nextLesson = null;
    let nextReason = '';

    for (const item of courseData.suggested_order) {
      if (item.unit !== undefined) {
        const uLessons = courseData.lessons.filter(l => l.unit === item.unit);
        for (const l of uLessons) {
          if (hasContent(l.id) && !AppStorage.isLessonCompleted(l.id)) {
            nextLesson = l;
            nextReason = item.reason;
            break;
          }
        }
      } else if (item.lesson) {
        const l = courseData.lessons.find(x => x.id === item.lesson);
        if (l && hasContent(l.id) && !AppStorage.isLessonCompleted(l.id)) {
          nextLesson = l;
          nextReason = item.reason;
        }
      }
      if (nextLesson) break;
    }

    smartNextId = nextLesson ? nextLesson.id : null;
    if (!nextLesson) {
      // Đã xong toàn bộ lộ trình
      banner.innerHTML = `
        <div class="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 flex items-center justify-between">
          <div>
            <div class="text-xs font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">🎉 Chúc mừng bạn!</div>
            <div class="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">Bạn đã hoàn thành mọi bài hiện có!</div>
            <p class="text-xs text-slate-600 dark:text-slate-400 mt-1">Hãy tiếp tục ôn luyện các thẻ đến hạn trong hũ nhớ mỗi ngày.</p>
          </div>
          <button data-target="scr-study" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-semibold text-xs shadow-md hover:bg-emerald-700 transition">
            Ôn tập ngay
          </button>
        </div>
      `;
      setupNavigation();
      return;
    }

    const prereqStatus = checkPrereq(nextLesson);

    banner.innerHTML = `
      <div class="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-transparent border border-emerald-300 dark:border-emerald-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white uppercase tracking-wider">Gợi ý bài tiếp theo</span>
            <span class="text-xs text-slate-500 dark:text-slate-400 font-medium">Lý do: ${nextReason}</span>
          </div>
          <div class="text-base font-extrabold text-slate-900 dark:text-white">
            Bài ${nextLesson.code} · ${nextLesson.title}
          </div>
          <div class="text-xs text-slate-600 dark:text-slate-400">
            Tầng: <b class="font-mono text-emerald-600">${nextLesson.layer}</b> · Thời lượng: ~${nextLesson.minutes} phút · Trang: ${nextLesson.pages}
          </div>
        </div>

        <div class="flex flex-col items-stretch sm:items-end gap-1.5">
          <button onclick="App.startLesson('${nextLesson.id}')" class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-2">
            <span>Học bài này</span>
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3"/></svg>
          </button>
          ${prereqStatus.unlocked ? '' : `<span class="text-[11px] text-amber-600 dark:text-amber-400">Nên học trước: ${prereqStatus.missing.join(', ')}</span>`}
        </div>
      </div>
    `;
  }

  // Render Danh sách 8 Chương
  function renderCourseUnits() {
    const container = document.getElementById('course-units-container');
    if (!container || !courseData) return;

    // 2026-11-19: nhóm chương theo track (pron / errors / grammar / read / listen / speak), chèn tiêu đề mỗi khi đổi track.
    // Thứ tự hiển thị = thứ tự mảng units trong course.json (2026-11-22: U13 sau U7, U15 sau U10, U14 sau U11).
    const trackMeta = {};
    (courseData.tracks || []).forEach(t => { trackMeta[t.id] = t; });
    let lastTrack = null;
    container.innerHTML = courseData.units.map((unit, uIdx) => {
      const tr = unit.track || 'pron';
      let trackHeader = '';
      if (tr !== lastTrack && trackMeta[tr]) {
        const tm = trackMeta[tr];
        const icon = { pron: '🗣️', errors: '🛠️', grammar: '📘', read: '📖', listen: '🎧', speak: '🎙' }[tr] || '📚';
        trackHeader = `<div class="pt-4 first:pt-0 pb-1 px-1"><h2 class="text-sm font-black uppercase tracking-wide text-slate-800 dark:text-slate-100">${icon} ${tm.title}</h2><p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${tm.desc}</p></div>`;
      }
      lastTrack = tr;
      const uLessons = courseData.lessons.filter(l => l.unit === unit.id);
      let doneCount = 0;
      uLessons.forEach(l => {
        if (AppStorage.isLessonCompleted(l.id)) doneCount++;
      });
      const isAllDone = doneCount === uLessons.length && uLessons.length > 0;
      const unitHasContent = uLessons.some(l => hasContent(l.id));
      const reviewDone = unit.review && AppStorage.isLessonCompleted(unit.review);
      const reviewBtn = unitHasContent
        ? `<button onclick="App.startReviewLesson('${unit.review}')" class="px-3 py-1.5 rounded-lg ${reviewDone ? 'border border-emerald-300 text-emerald-700 dark:text-emerald-300' : 'bg-emerald-600 hover:bg-emerald-700 text-white'} text-xs font-semibold transition">${reviewDone ? '✓ Ôn lại' : 'Bắt đầu ôn'}</button>`
        : `<button disabled class="opacity-50 cursor-not-allowed px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-400">Chưa có bài</button>`;

      return trackHeader + `
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition">
          <!-- Accordion Header -->
          <div onclick="App.toggleUnitAccordion(${unit.id})" class="p-4 sm:p-5 flex items-center justify-between cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl ${isAllDone ? 'bg-emerald-500 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'} font-black text-sm flex items-center justify-center font-mono">
                ${unit.code}
              </div>
              <div>
                <div class="flex items-center gap-2">
                  <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">${unit.title}</h3>
                  <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">${unit.layer}</span>
                </div>
                <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">${unit.desc}</p>
              </div>
            </div>

            <div class="flex items-center gap-3">
              <div class="text-right hidden sm:block">
                <div class="text-xs font-bold ${isAllDone ? 'text-emerald-600' : 'text-slate-600 dark:text-slate-400'}">${doneCount}/${uLessons.length} bài</div>
                <div class="text-[10px] text-slate-400">hoàn thành</div>
              </div>
              <svg id="unit-icon-${unit.id}" class="w-5 h-5 text-slate-400 transform transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </div>
          </div>

          <!-- Lessons List Container -->
          <div id="unit-body-${unit.id}" class="divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
            ${uLessons.map(lesson => renderLessonRow(lesson)).join('')}
            
            <!-- Bài Ôn Chương -->
            <div class="p-3.5 sm:p-4 flex items-center justify-between bg-emerald-50/30 dark:bg-emerald-950/10">
              <div class="flex items-center gap-2.5">
                <span class="text-xs font-bold px-2 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 font-mono">ÔN CHƯƠNG</span>
                <span class="text-xs font-semibold text-slate-800 dark:text-slate-200">Bài kiểm tra tổng hợp Chương ${unit.id} (tối đa 20 câu · Đạt ≥ 80%)</span>
              </div>
              ${reviewBtn}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderLessonRow(lesson) {
    const isDone = AppStorage.isLessonCompleted(lesson.id);
    const prereq = checkPrereq(lesson);
    const hasData = hasContent(lesson.id);

    let statusBadge = '';
    let actionBtn = '';
    const promptBtn = lesson.prompt ? `
      <button onclick="App.copyTutorPrompt('${lesson.prompt}')" title="Sao chép prompt Gia sư AI" class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:border-emerald-300 dark:hover:border-emerald-700 transition flex items-center gap-1.5">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"/></svg>
        <span>Hỏi gia sư</span>
      </button>
    ` : '';

    if (isDone) {
      statusBadge = '<span class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1"><span>✓</span> Đã hoàn thành</span>';
      actionBtn = `<div class="flex items-center gap-2">${promptBtn}<button onclick="App.startLesson('${lesson.id}')" class="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950 transition">Học lại</button></div>`;
    } else if (!hasData) {
      statusBadge = '<span class="text-[11px] text-slate-400">Đang soạn</span>';
      actionBtn = `<div class="flex items-center gap-2">${promptBtn}<button onclick="App.showUpcomingNotice('${lesson.code}')" class="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-500 hover:border-slate-400 transition">Chi tiết</button></div>`;
    } else {
      statusBadge = prereq.unlocked
        ? '<span class="text-[11px] font-semibold text-emerald-600">Sẵn sàng</span>'
        : `<span class="text-[11px] text-amber-600 dark:text-amber-400">Nên học trước: ${prereq.missing.join(', ')}</span>`;
      // Chỉ bài được gợi ý dùng màu nhấn; các bài còn lại nút viền trung tính để hành động chính nổi lên
      const startCls = lesson.id === smartNextId
        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
        : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300';
      actionBtn = `<div class="flex items-center gap-2">${promptBtn}<button onclick="App.startLesson('${lesson.id}')" class="px-3 py-1.5 rounded-lg ${startCls} font-semibold text-xs transition">Bắt đầu</button></div>`;
    }

    return `
      <div class="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white dark:hover:bg-slate-900 transition">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <span class="w-6 h-6 rounded-md bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center justify-center font-mono">${lesson.code}</span>
            <span class="text-xs font-bold text-slate-900 dark:text-white ${isDone ? 'line-through text-slate-400' : ''}">${lesson.title}</span>
          </div>
          <div class="flex items-center gap-3 text-[11px] text-slate-500 pl-8">
            <span>Tài liệu: ${lesson.pages}</span>
            <span>·</span>
            <span>Thời lượng: ~${lesson.minutes}p</span>
            <span>·</span>
            ${statusBadge}
          </div>
        </div>

        <div class="self-end sm:self-center pl-8 sm:pl-0">
          ${actionBtn}
        </div>
      </div>
    `;
  }

  function toggleUnitAccordion(unitId) {
    const body = document.getElementById(`unit-body-${unitId}`);
    const icon = document.getElementById(`unit-icon-${unitId}`);
    if (body) {
      const isHidden = body.classList.toggle('hidden');
      if (icon) icon.style.transform = isHidden ? 'rotate(-90deg)' : 'rotate(0deg)';
    }
  }

  function startLesson(lessonId) {
    if (window.LessonPlayer) {
      window.LessonPlayer.startLesson(lessonId);
    } else {
      showToast(`Đang mở bài ${lessonId}...`, 'info');
    }
  }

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

  // Màn Ôn tập
  async function renderStudy() {
    const panel = document.getElementById('study-panel');
    if (!panel || !window.LessonPlayer) return;
    panel.innerText = 'Đang đếm thẻ…';
    const { due, fresh, freshTotal } = await window.LessonPlayer.collectStudyCards();
    const total = due.length + fresh.length;
    panel.innerHTML = `
      <div class="flex items-center justify-center gap-6 py-2 font-mono">
        <div><div class="text-2xl font-black text-amber-600">${due.length}</div><div class="text-[10px] uppercase text-slate-400 font-sans font-bold">đến hạn</div></div>
        <div><div class="text-2xl font-black text-emerald-600">${fresh.length}</div><div class="text-[10px] uppercase text-slate-400 font-sans font-bold">thẻ mới (còn ${freshTotal})</div></div>
      </div>
      ${total > 0
        ? `<button onclick="App.startLesson('STUDY')" class="mt-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition">Bắt đầu ôn ${total} thẻ</button>`
        : `<p class="text-xs text-slate-500 mt-2">🎉 Hôm nay không còn thẻ nào cần ôn. Quay lại vào ngày mai nhé!</p>`}
    `;
  }

  // Màn Sổ Lỗi
  function setupMistakesEvents() {
    const btnCsv = document.getElementById('btn-export-mistakes-csv');
    if (btnCsv) {
      btnCsv.addEventListener('click', () => {
        const csv = AppStorage.exportMistakesCSV();
        const blob = new Blob(["\uFEFF" + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `so_loi_phat_am_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        showToast('Đã xuất file CSV để dán vào Excel!', 'success');
      });
    }
  }

  function renderMistakes() {
    const list = AppStorage.getState().mistakes || [];
    const container = document.getElementById('mistakes-list');
    const countBadge = document.getElementById('mistakes-count-badge');
    if (countBadge) countBadge.innerText = `${list.length} lỗi`;

    if (!container) return;
    if (list.length === 0) {
      container.innerHTML = `
        <div class="p-8 text-center text-slate-400">
          <svg class="w-12 h-12 mx-auto text-slate-300 dark:text-slate-700 mb-2" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          <p class="text-sm font-semibold">Chưa có lỗi nào trong sổ tay!</p>
          <p class="text-xs mt-1">Khi bạn làm sai trong Game hoặc Quiz, các từ đó sẽ tự động được lưu vào đây để ôn luyện lại.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = list.map(m => `
      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
        <div class="space-y-0.5">
          <div class="flex items-center gap-2">
            <span class="text-sm font-bold text-slate-900 dark:text-white">${m.word}</span>
            <span class="text-xs font-mono text-emerald-600 dark:text-emerald-400">${m.ipa || ''}</span>
            <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">${m.lessonId || ''}</span>
          </div>
          <div class="text-xs text-slate-500">Quy tắc: <span class="text-slate-700 dark:text-slate-300">${m.rule || 'Không có'}</span> · Ngày: ${m.date}</div>
        </div>
        <div class="text-right text-xs">
          <div class="text-red-500 line-through">Bạn chọn: ${m.userAns || '—'}</div>
          <div class="text-emerald-600 font-bold">Đúng: ${m.correctAns || '—'}</div>
        </div>
      </div>
    `).join('');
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
    toggleUnitAccordion,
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
