// app/js/lesson-player.js — Trình phát bài học đa bước (Lesson Player)
// Quản lý chuỗi steps: theory -> game (sort/ship) -> minpair -> quiz -> màn kết quả
(function () {
  'use strict';

  class LessonPlayer {
    constructor() {
      this.lessonData = null;
      this.currentStepIndex = 0;
      this.currentCardIndex = 0;
      this.isCardFlipped = false;
      this.quizResult = null;
      this.lessonMistakes = [];
    }

    async fetchLesson(lessonId) {
      // Nhớ chữ của file trong phiên (nhiều màn cần cả 63 bài); mỗi lần trả về bản mới vì startLesson sửa steps
      const cache = this._files || (this._files = {});
      cache[lessonId] = cache[lessonId] || fetch(`./content/lessons/${lessonId}.json`).then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}: Không tìm thấy bài học`);
        return res.text();
      }).catch(e => { delete cache[lessonId]; throw e; });
      return JSON.parse(await cache[lessonId]);
    }

    // Icon minh hoạ từ (bộ dùng chung Visualize/G03-word-icons, app chỉ chép những từ bài học dùng).
    // Không có manifest hoặc từ không có hình → thẻ ví dụ giữ nguyên, không ghép hình cho có.
    async loadWordIcons() {
      if (this.wordIcons) return;
      try {
        const r = await fetch('./vendor/flashcard/assets/words/manifest.json');
        const j = r.ok ? await r.json() : {};
        this.wordIcons = j.items || {};
        this.mouthShapes = j.mouth || {}; // âm IPA → hình khẩu hình (G03-word-icons/mouth)
      } catch (e) { this.wordIcons = {}; this.mouthShapes = {}; }
    }

    // Dải khẩu hình cho slide lý thuyết: mỗi /âm/ đứng riêng có hình → tối đa 3 hình, trùng hình thì gộp (2026-12-03 [claude])
    // 2026-12-05: âm có trong rig SVG (js/mouth-rig.js) → khẩu hình chuyển động; còn lại giữ ảnh PNG
    mouthStrip(text) {
      const R = window.MouthRig;
      const rig = R ? R.keysFrom(text, 3) : [];
      if (rig.length) return `<div class="fx-c sm:pl-14">${R.html(rig)}</div>`;
      const map = this.mouthShapes || {};
      const seen = new Map();
      for (const m of String(text || '').matchAll(/\/([^\/\s]{1,3})\//g)) {
        const f = map[m[1]];
        if (!f) continue;
        if (!seen.has(f)) seen.set(f, []);
        if (!seen.get(f).includes(m[1])) seen.get(f).push(m[1]);
        if (seen.size >= 3) break;
      }
      if (!seen.size) return '';
      const items = [...seen].map(([f, ipas]) => `
        <figure class="flex flex-col items-center gap-1">
          <img src="./vendor/flashcard/assets/words/${f}" alt="Khẩu hình ${ipas.join(' ')}" loading="lazy" draggable="false" class="w-16 h-16 sm:w-20 sm:h-20 select-none">
          <figcaption class="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300">${ipas.map(x => '/' + x + '/').join(' ')}</figcaption>
        </figure>`).join('');
      return `<div class="fx-c flex flex-wrap items-end justify-center sm:justify-start gap-4 sm:pl-14">${items}</div>`;
    }

    wordIcon(word) {
      const it = this.wordEntry(word);
      return it ? `./vendor/flashcard/assets/words/${it.file}` : '';
    }

    // Ảnh icon của từ: có bản động (Noto, 96 px, chạy 1 lần rồi đứng) thì dùng, tải lười; giảm chuyển động → PNG tĩnh (2026-12-06 [claude], lộ trình mục 7)
    wordIconHtml(word, cls, attrs) {
      const it = this.wordEntry(word);
      if (!it) return '';
      const png = `./vendor/flashcard/assets/words/${it.file}`;
      if (!it.anim || it.concept) return `<img src="${png}" alt="" loading="lazy" draggable="false" class="${cls}" ${attrs || ''}>`;
      return `<picture class="contents"><source srcset="${png}" media="(prefers-reduced-motion: reduce)"><img src="./vendor/flashcard/assets/words/${it.anim}" onerror="this.onerror=null;this.src='${png}'" alt="" loading="lazy" draggable="false" class="${cls}" ${attrs || ''}></picture>`;
    }

    wordEntry(word) {
      const key = String(word || '').toLowerCase().split('(')[0].replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      const map = this.wordIcons || {};
      let it = map[key];
      if (!it && key.includes('_')) {
        // Ví dụ là câu/cụm: lấy icon danh từ cụ thể trong câu, ưu tiên đồ vật/nơi chốn (noun 1) hơn người (noun 2)
        const hits = key.split('_').map((t) => [t, t.replace(/es$/, ''), t.replace(/s$/, '')])
          .map((cs) => cs.map((c) => map[c]).find((x) => x && x.noun)).filter(Boolean);
        it = hits.find((x) => x.noun === 1) || hits[0];
      }
      return it || null;
    }

    // Nhãn nhóm khái niệm (từ nối, tích cực/tiêu cực…) khi icon là icon nhóm, không phải hình của chính từ
    wordConcept(word) {
      const key = String(word || '').toLowerCase().split('(')[0].replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      const it = this.wordIcons && this.wordIcons[key];
      return (it && it.concept) || '';
    }

    async startLesson(lessonId, initialStep = 0) {
      await this.loadWordIcons();
      // Bài ôn chương (U0R, U4R…) và phiên Ôn tập thẻ là bài tổng hợp, không có file riêng
      if (/^U\d+R$/.test(lessonId)) return this.startReview(lessonId);
      if (lessonId === 'STUDY') return this.startStudy();
      let data;
      try {
        data = await this.fetchLesson(lessonId);
      } catch (e) {
        console.error('[PLAYER] Lỗi tải bài học:', e);
        if (window.App && window.App.showToast) {
          window.App.showToast(`Bài ${lessonId} chưa có nội dung.`, 'error');
        }
        return;
      }
      // Lộ trình không còn bước flashcard (2026-12-29): lật thẻ dễ bấm nhầm. Thẻ vẫn học ở mục Ôn tập (startStudy).
      data.steps = (data.steps || []).filter(st => st.type !== 'cards');
      if (typeof initialStep === 'number') initialStep = Math.max(0, Math.min(initialStep, data.steps.length - 1));
      this.beginLesson(data, initialStep);
    }

    /** Shadowing lẻ (#go=shadow): trộn câu từ các bài có bước shadow, mặc định 5 câu hoặc đúng số câu lộ trình còn thiếu. */
    async startShadow() {
      const lessons = await this.loadLessonsWithContent(null);
      const items = lessons.flatMap(l => (l.steps || []).filter(st => st.engine === 'shadow').flatMap(st => (st.items || []).map(it => Object.assign({}, it, { rule: '' }))));
      if (!items.length) { if (window.App) window.App.showToast('Chưa có câu shadowing nào.', 'info'); return; }
      const n = Math.min(items.length, window.Progress ? window.Progress.roundSize('shadow', 5) : 5);
      this.beginLesson({ id: 'SHADOW', synthetic: 'shadow', title: 'Shadowing', layer: '', cards: [],
        steps: [{ type: 'game', engine: 'shadow', prompt: 'Nghe mẫu rồi nói theo', items: this.shuffle(items).slice(0, n) }] }, 0);
    }

    // Danh sách bài (đã có nội dung) của một chương, hoặc của cả khóa nếu unitId == null
    async loadLessonsWithContent(unitId) {
      const course = window.App && window.App.getCourse ? window.App.getCourse() : null;
      if (!course) return [];
      const ids = (course.lessons || [])
        .filter(l => (unitId == null || l.unit === unitId) && window.App.hasContent(l.id))
        .map(l => l.id);
      const out = await Promise.all(ids.map(id => this.fetchLesson(id).catch(() => null)));
      return out.filter(Boolean);
    }

    shuffle(arr) {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }

    // Bài ôn chương: trộn câu quiz của mọi bài đã có trong chương, tối đa 20 câu, đạt ≥ 80%
    async startReview(reviewId) {
      const unitId = parseInt(reviewId.slice(1), 10);
      const lessons = await this.loadLessonsWithContent(unitId);
      if (lessons.length === 0) {
        if (window.App) window.App.showToast('Chương này chưa có bài nào để ôn.', 'info');
        return;
      }
      const items = [];
      const extraTheories = [];
      lessons.forEach(l => {
        (l.steps || []).forEach(st => {
          if (st.type === 'theory') extraTheories.push(Object.assign({}, st, { id: `${l.id}:${st.id}` }));
          if (st.type === 'quiz') {
            (st.items || []).forEach(it => items.push(Object.assign({}, it, { rule: it.rule ? `${l.id}:${it.rule}` : '' })));
          }
        });
      });
      const picked = this.shuffle(items).slice(0, 20);
      const course = window.App.getCourse();
      const unit = (course.units || []).find(u => u.id === unitId) || {};
      this.beginLesson({
        id: reviewId,
        synthetic: 'review',
        title: `Ôn chương ${unitId}`,
        layer: unit.layer || '',
        prompt: lessons[0].prompt,
        cards: [],
        extraTheories,
        steps: [{ type: 'quiz', n: picked.length, pass: 0.8, prompt: `Ôn chương ${unitId}`, items: picked }]
      }, 0);
    }

    // Phiên Ôn tập: thẻ đến hạn + thẻ mới (giới hạn mỗi ngày) từ mọi bài đã có
    async collectStudyCards() {
      const lessons = await this.loadLessonsWithContent(null);
      const today = new Date().toISOString().slice(0, 10);
      const due = [];
      const fresh = [];
      lessons.forEach(l => (l.cards || []).forEach(c => {
        const st = window.AppStorage.getCard(c.id);
        if (!st) fresh.push(c);
        else if (st.box !== 6 && st.due && st.due <= today) due.push(c);
      }));
      const limit = (window.AppStorage.getState().settings || {}).newCardsPerDay || 15;
      return { due, fresh: fresh.slice(0, limit), freshTotal: fresh.length };
    }

    async startStudy(limit) {
      const { due, fresh } = await this.collectStudyCards();
      let cards = due.concat(fresh);
      if (limit) cards = cards.slice(0, limit);   // "Ôn thêm 5 thẻ" (engage.js)
      if (cards.length === 0) {
        if (window.App) window.App.showToast('Hôm nay không còn thẻ nào cần ôn.', 'info');
        return;
      }
      this.beginLesson({
        id: 'STUDY',
        synthetic: 'study',
        title: `Ôn ${cards.length} thẻ`,
        layer: 'Hũ nhớ',
        prompt: '',
        cards,
        steps: [{ type: 'cards', deck: 'STUDY', title: 'Ôn thẻ' }]
      }, 0);
      this.jarsBefore = window.AppStorage.getJarsSummary();
    }

    beginLesson(data, initialStep = 0) {
      const lessonId = data.id;
      this.lessonData = data;
      this.currentCardIndex = 0;
      this.isCardFlipped = false;
      this.lessonMistakes = [];
      this.known = 0; this.rated = 0; // phiên ôn thẻ: % đã thuộc
      this.th = null; // trạng thái slide lý thuyết
      if (window.AdvanceGate) window.AdvanceGate.cancel();
      this.prefetchAudio(data);

      if (initialStep === 'result') {
        this.lessonMistakes = [
          { word: 'laughed', ipa: '/læft/', lessonId: lessonId, rule: 'gh đọc là /f/ vô thanh → đuôi đọc là /t/', ruleId: 't1', userAns: '/d/', correctAns: '/t/', date: '2026-11-08' },
          { word: 'naked', ipa: '/ˈneɪkɪd/', lessonId: lessonId, rule: 'Ngoại lệ tính từ đuôi -ed luôn đọc là /ɪd/', ruleId: 't2', userAns: '/t/', correctAns: '/ɪd/', date: '2026-11-08' }
        ];
        this.quizResult = { score: 8, total: 10, pct: 80, passed: true, wrongList: this.lessonMistakes };
        this.currentStepIndex = this.lessonData.steps.length;
      } else {
        this.quizResult = null;
        this.currentStepIndex = typeof initialStep === 'number' ? initialStep : parseInt(initialStep, 10) || 0;
      }

      // Mở màn hình Player
      if (window.App && window.App.showScreen) {
        window.App.showScreen('scr-player');
      }
      this.renderPlayerHeader();
      this.renderCurrentStep();
    }

    // Tải trước audio người thật cho mọi từ đơn trong bài (thẻ, ví dụ, game)
    prefetchAudio(data) {
      if (!window.FlashcardTTS || !window.FlashcardTTS.prefetch) return;
      const words = [];
      (data.cards || []).forEach(c => words.push(c.tts || c.front));
      (data.steps || []).forEach(st => {
        (st.examples || []).forEach(ex => words.push(ex.tts || ex.w));
        (st.items || []).forEach(it => {
          if (it.w) words.push(it.tts || it.w);
          (it.pair || []).forEach(p => words.push(typeof p === 'string' ? p : (p.tts || p.w)));
        });
      });
      window.FlashcardTTS.prefetch(Array.from(new Set(words.filter(Boolean))));
    }

    renderPlayerHeader() {
      const titleEl = document.getElementById('player-lesson-title');
      const progressEl = document.getElementById('player-step-progress');
      const barEl = document.getElementById('player-step-bar');

      if (titleEl) titleEl.innerText = this.lessonData.title;

      const totalSteps = this.lessonData.steps.length;
      const done = this.currentStepIndex >= totalSteps;
      const left = totalSteps - this.currentStepIndex;
      const cards = this.lessonData.synthetic === 'study' ? (this.lessonData.cards || []).length : 0;
      // Một bước duy nhất (ôn thẻ, ôn chương, shadowing): số câu nằm trong trò, thanh tiến độ của thẻ tính theo thẻ
      if (progressEl) progressEl.innerText = done ? 'Xong' : cards ? `Còn ${Math.max(0, cards - this.currentCardIndex)} thẻ` : totalSteps > 1 ? (left === 1 ? 'Bước cuối' : `Còn ${left} bước`) : '';
      if (barEl) barEl.style.width = `${done ? 100 : Math.round((cards ? this.currentCardIndex / cards : this.currentStepIndex / totalSteps) * 100)}%`;
      if (window.LessonFx) window.LessonFx.progress(this.currentStepIndex, totalSteps);
    }

    /** Rời màn học: dừng trò đang chạy (đồng hồ, giọng đọc, micro) và gỡ khỏi trang để phím bấm không còn tác dụng. */
    leave() {
      const g = this.game; this.game = null;
      if (g) { g.dead = true; try { if (g.stopRec) g.stopRec(); if (g.clearTimers) g.clearTimers(); if (g.cancel) g.cancel(); clearInterval(g.tick); } catch (e) { /* noop */ } }
      const c = document.getElementById('player-step-content'); if (c) c.innerHTML = '';
    }

    /** Nhớ bước đang học (chỉ bài thật) để lần sau "Học tiếp" vào đúng chỗ. */
    saveResume() {
      const d = this.lessonData;
      if (!d || d.synthetic || !window.AppStorage) return;
      const n = d.steps.length, i = this.currentStepIndex;
      const cur = window.AppStorage.getState().resume;
      if (i > 0 && i < n) window.AppStorage.setResume({ id: d.id, step: i, total: n });
      else if (i >= n && this.quizResult && !this.quizResult.passed && n > 1 && !window.AppStorage.isLessonCompleted(d.id)) window.AppStorage.setResume({ id: d.id, step: n - 1, total: n });
      else if (i >= n && cur && cur.id === d.id) window.AppStorage.setResume(null);
    }

    renderCurrentStep() {
      const container = document.getElementById('player-step-content');
      if (!container) return;

      this.renderPlayerHeader();
      container.scrollTop = 0;
      this.saveResume();

      if (this.currentStepIndex >= this.lessonData.steps.length) {
        this.renderResultScreen(container);
        return;
      }

      const step = this.lessonData.steps[this.currentStepIndex];

      if (step.type === 'theory') {
        this.renderTheoryStep(container, step);
      } else if (step.type === 'cards') {
        this.renderCardsStep(container, step);
      } else if (step.type === 'game' && step.engine === 'sort') {
        this.renderSortGameStep(container, step);
      } else if (step.type === 'game' && step.engine === 'minpair') {
        this.renderMinPairStep(container, step);
      } else if (step.type === 'game' && step.engine === 'ipa_pick') {
        this.renderIpaPickStep(container, step);
      } else if (step.type === 'game' && step.engine === 'mark_link') {
        this.renderMarkLinkStep(container, step);
      } else if (step.type === 'game' && step.engine === 'dictation') {
        this.renderDictationStep(container, step);
      } else if (step.type === 'game' && step.engine === 'stress_tap') {
        this.renderStressTapStep(container, step);
      } else if (step.type === 'game' && ['part5', 'listen_pick', 'shadow', 'part34', 'part7'].includes(step.engine)) {
        // Track TOEIC (2026-11-19): js/games/toeic-games.js ; part34 / part7 (2026-11-22): js/games/toeic-exam.js
        const Cls = {
          part5: window.Part5Game, listen_pick: window.ListenPickGame, shadow: window.ShadowGame,
          part34: window.Part34Game, part7: window.Part7Game
        }[step.engine];
        if (!Cls) { this.nextStep(); return; }
        this.game = new Cls(container, Object.assign({}, step, {
          onWrong: (mistake) => this.recordMistake(mistake),
          onComplete: () => this.nextStep()
        }));
      } else if (step.type === 'quiz') {
        this.renderQuizStep(container, step);
      } else {
        container.innerHTML = `
          <div class="p-8 text-center text-slate-500 space-y-4">
            <p>Bước chưa hỗ trợ: <b>${step.type}</b></p>
            <button onclick="window.LessonPlayer.nextStep()" class="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-xs">
              Bỏ qua bước này →
            </button>
          </div>
        `;
      }
    }

    // 1. Bước Thẻ Lý Thuyết (Theory) — dạng slide (2026-12-03 [claude])
    // body_md tách lúc chạy, không đổi dữ liệu bài: dòng in đậm đầu = slide mở đầu, mỗi dòng sau = 1 slide
    // (dòng "**... TOEIC**:" thành slide Bẫy TOEIC). Slide cuối = Tóm tắt: toàn bộ nội dung + ví dụ như bản cũ.
    theoryFmt(line, speakable) {
      return line
        .replace(/\*\*(.*?)\*\*/g, '<b class="text-slate-900 dark:text-white">$1</b>')
        .replace(/\*([^*\n]+?)\*/g, '<i>$1</i>')
        .replace(/`(.*?)`/g, (m, w) => (speakable && /^[A-Za-z][A-Za-z' .,-]*$/.test(w))
          ? `<code ${window.speakAttr(w)} onclick="FlashcardTTS.speak(${window.jsStr(w)})" class="inline-block font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded cursor-pointer">${w}</code>`
          : `<code class="font-mono text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded text-[0.9em]">${w}</code>`);
    }

    buildTheorySlides(step) {
      const lines = (step.body_md || '').split('\n').map(l => l.trim()).filter(Boolean);
      const head = (lines.length > 1 && /^\*\*[^*]+\*\*$/.test(lines[0])) ? lines.shift() : '';
      const slides = [{ kind: 'intro', text: head, ex: [] }];
      lines.forEach(l => {
        const words = [...l.matchAll(/`([^`]+)`/g)].map(m => m[1].toLowerCase());
        const ex = (step.examples || []).filter(e => words.includes(String(e.w || '').toLowerCase()));
        const trap = /^\*\*[^*]*TOEIC[^*]*\*\*/i.test(l);
        slides.push({
          kind: trap ? 'trap' : 'point',
          num: (l.match(/^(\d+)\./) || [])[1] || '',
          text: trap ? l.replace(/^\*\*[^*]*\*\*\s*:?\s*/, '') : l.replace(/^\d+\.\s*/, ''),
          ex
        });
      });
      return slides;
    }

    theoryExCard(ex) {
      return `
        <div ${window.speakAttr(ex.tts || ex.w)} class="fx-ex p-2 sm:p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shadow-sm hover:border-emerald-300 transition cursor-default">
          ${this.wordIcon(ex.w) ? (this.wordConcept(ex.w)
            ? `<figure class="shrink-0 w-14 flex flex-col items-center gap-0.5" title="${this.wordConcept(ex.w)}"><img src="${this.wordIcon(ex.w)}" alt="" loading="lazy" draggable="false" class="w-9 h-9 select-none"><figcaption class="text-[10px] leading-tight text-center text-slate-500 dark:text-slate-400">${this.wordConcept(ex.w)}</figcaption></figure>`
            : this.wordIconHtml(ex.w, 'w-11 h-11 shrink-0 select-none')) : ''}
          <div class="min-w-0 flex-1 space-y-0.5">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-base font-extrabold text-slate-900 dark:text-white font-mono">${ex.w}</span>
              <span class="text-sm font-bold text-emerald-700 dark:text-emerald-300">${ex.ipa || ''}</span>
            </div>
            <div class="text-xs text-slate-500 dark:text-slate-400">${ex.rule || ''}${ex.vi ? ` <span class="italic">${ex.vi}</span>` : ''}</div>
          </div>
          <button onclick="FlashcardTTS.speak(${window.jsStr(ex.tts || ex.w)})" class="shrink-0 grid place-items-center w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900 transition" title="Nghe phát âm" aria-label="Nghe ${ex.w}">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>
          </button>
        </div>`;
    }

    renderTheoryStep(container, step) {
      const key = `${this.lessonData.id}:${step.id}`;
      if (!this.th || this.th.key !== key) {
        this.th = { key, step, slides: this.buildTheorySlides(step), i: 0, seen: new Set([0]), dir: 1 };
      }
      this.th.container = container;
      this.bindTheoryKeys();
      this.renderTheoryDeck();
    }

    theoryGo(k) {
      const th = this.th;
      if (!th) return;
      const last = th.slides.length; // = Tóm tắt
      k = Math.max(0, Math.min(last, k));
      if (k === th.i) return;
      th.dir = k > th.i ? 1 : -1;
      th.i = k;
      if (k < last) th.seen.add(k);
      const paint = () => {
        this.renderTheoryDeck();
      };
      if (window.LessonFx) window.LessonFx.theoryLeave(th.container, th.dir, paint); else paint();
    }

    bindTheoryKeys() {
      if (this._theoryKeysBound) return;
      this._theoryKeysBound = true;
      window.addEventListener('keydown', e => {
        const st = this.lessonData && this.lessonData.steps[this.currentStepIndex];
        const scr = document.getElementById('scr-player');
        if (!this.th || !st || st.type !== 'theory' || !scr || scr.classList.contains('hidden')) return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); this.theoryGo(this.th.i + 1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); this.theoryGo(this.th.i - 1); }
      });
    }

    renderTheoryDeck() {
      const th = this.th;
      const { step, slides, i, seen, dir, container } = th;
      const last = slides.length;
      const atSummary = i >= last;
      const nPoints = slides.length - 1;
      const seenPoints = [...seen].filter(k => k >= 1).length;
      const allSeen = seenPoints >= nPoints;
      const isSpeak = step.tag === 'speak';
      const tag = isSpeak
        ? `<span title="Nên nói theo" class="hidden sm:inline shrink-0 text-[11px] font-bold px-2 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300">Nói theo</span>`
        : `<span title="Chỉ cần nhận ra khi nghe" class="hidden sm:inline shrink-0 text-[11px] font-bold px-2 py-1 rounded-lg bg-blue-100 dark:bg-blue-950/80 text-blue-800 dark:text-blue-300">Nhận ra</span>`;

      const summaryBtn = `
        <button onclick="window.LessonPlayer.theoryGo(${last})" class="shrink-0 min-h-11 px-3 rounded-xl text-sm font-bold transition flex items-center gap-1.5 ${atSummary
          ? 'bg-emerald-600 text-white'
          : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300'}">
          <span>${allSeen ? '✓' : '☰'}</span><span>Tóm tắt</span>
          <span class="font-mono text-[10px] ${atSummary ? 'text-emerald-100' : 'text-slate-400'}">${seenPoints}/${nPoints}</span>
        </button>`;

      const segs = slides.map((_, k) => `
        <button onclick="window.LessonPlayer.theoryGo(${k})" aria-label="${k === 0 ? 'Mở đầu' : 'Ý ' + k}" class="flex-1 min-h-6 grid items-center group">
          <span class="block w-full h-1.5 rounded-full transition-colors duration-300 ${k === i ? 'bg-emerald-500' : seen.has(k) ? 'bg-emerald-300 dark:bg-emerald-800' : 'bg-slate-200 dark:bg-slate-800 group-hover:bg-slate-300'}"></span>
        </button>`).join('');

      let stage = '';
      if (atSummary) {
        const body = (step.body_md || '').split('\n').filter(l => l.trim())
          .map(l => `<p class="fx-line leading-relaxed">${this.theoryFmt(l, true)}</p>`).join('');
        stage = `
          <div class="space-y-3">
            <div class="flex items-center gap-3">
              <span class="fx-check shrink-0 w-10 h-10 rounded-full grid place-items-center font-black ${allSeen ? 'bg-emerald-600 text-white text-lg' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-sm'}">${allSeen ? '✓' : `${seenPoints}/${nPoints}`}</span>
              <div class="font-extrabold text-slate-900 dark:text-white">${allSeen ? `Đã xem ${nPoints} ý` : `Còn ${nPoints - seenPoints} ý chưa xem`}</div>
            </div>
            <ol class="sm:hidden bg-slate-50 dark:bg-slate-800/40 rounded-2xl px-1.5 py-1">${slides.slice(1).map((s, k) => `<li><button type="button" onclick="window.LessonPlayer.theoryGo(${k + 1})" class="w-full min-h-11 px-2 py-1 text-left text-sm leading-snug text-slate-700 dark:text-slate-200"><span class="line-clamp-2">${s.kind === 'trap' ? '<b class="text-amber-700 dark:text-amber-300">Bẫy TOEIC</b> ' : `<b>${s.num || k + 1}.</b> `}${this.theoryFmt(s.text)}</span></button></li>`).join('')}</ol>
            <div class="max-sm:hidden text-sm text-slate-700 dark:text-slate-300 space-y-1 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl">${body}</div>
            ${(step.examples || []).length ? `<div class="hidden sm:flex flex-wrap gap-2">${step.examples.slice(0, step.examples.some(e => String(e.w).length > 24) ? 2 : 8).map(ex => `<button type="button" ${window.speakAttr(ex.tts || ex.w)} onclick="FlashcardTTS.speak(${window.jsStr(ex.tts || ex.w)})" class="fx-ex inline-flex items-center gap-1.5 min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white hover:border-emerald-400 text-left">${ex.w}<span class="font-normal text-emerald-700 dark:text-emerald-300">${ex.ipa || ''}</span></button>`).join('')}</div>` : ''}
          </div>`;
      } else {
        const s = slides[i];
        const chip = ex => `<button type="button" ${window.speakAttr(ex.tts || ex.w)} onclick="FlashcardTTS.speak(${window.jsStr(ex.tts || ex.w)})" class="fx-ex inline-flex items-center gap-1.5 min-h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-[15px] font-semibold text-slate-900 dark:text-white text-left">${ex.w}<span class="font-normal text-emerald-700 dark:text-emerald-300">${ex.ipa || ''}</span></button>`;
        const exGrid = s.ex.length > 3 || (s.ex.length > 1 && window.innerWidth < 640) ? `<div class="flex flex-wrap gap-2 sm:pl-14">${s.ex.map(chip).join('')}</div>`
          : s.ex.length ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">${s.ex.map(ex => this.theoryExCard(ex)).join('')}</div>` : '';
        if (s.kind === 'intro') {
          // Biểu tượng động (Noto Animated Emoji, CC BY 4.0) + hàng hình các từ ví dụ của thẻ: xem trước thẻ dạy gì (2026-12-03 [claude])
          const anim = isSpeak ? 'speak' : 'ear';
          const seenIc = new Set();
          const icons = (step.examples || []).filter(e => {
            const src = this.wordIcon(e.w);
            if (!src || seenIc.has(src) || this.wordConcept(e.w) || String(e.w).split(' ').length > 3) return false; // hàng mở đầu chỉ hiện hình thật
            seenIc.add(src);
            return true;
          }).slice(0, 5);
          const iconRow = icons.length ? `
              <div class="flex flex-wrap justify-center gap-2 sm:gap-5 pt-1">
                ${icons.map((e, k) => `
                <button type="button" onclick="FlashcardTTS.speak(${window.jsStr(e.tts || e.w)})" title="Nghe ${e.w}" class="fx-ic flex flex-col items-center gap-1 rounded-2xl p-1.5 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition">
                  ${this.wordEntry(e.w).anim ? this.wordIconHtml(e.w, 'w-12 h-12 sm:w-16 sm:h-16 select-none') : `<img src="${this.wordIcon(e.w)}" alt="" draggable="false" class="ic-bob w-12 h-12 sm:w-16 sm:h-16 select-none" style="animation-delay:${(k * 0.4).toFixed(1)}s">`}
                  <span class="text-[11px] sm:text-xs font-mono font-bold text-slate-500 dark:text-slate-400">${e.w}</span>
                </button>`).join('')}
              </div>` : '';
          stage = `
            <div class="text-center space-y-3 py-2 sm:py-6">
              <div class="fx-pic flex justify-center">
                <picture>
                  <source srcset="./vendor/flashcard/assets/anim/${anim}_still.png" media="(prefers-reduced-motion: reduce)">
                  <img src="./vendor/flashcard/assets/anim/${anim}.webp" alt="${isSpeak ? 'Nói theo' : 'Nhận ra'}" draggable="false" class="w-16 h-16 sm:w-28 sm:h-28 select-none">
                </picture>
              </div>
              <h4 class="fx-a text-xl sm:text-3xl font-black text-slate-900 dark:text-white text-balance">${step.title}</h4>
              ${s.text ? `<p class="fx-b text-base sm:text-xl text-slate-600 dark:text-slate-300 text-balance">${this.theoryFmt(s.text, true)}</p>` : ''}
              ${iconRow}
              <p class="fx-c text-sm text-slate-500 dark:text-slate-400">${isSpeak ? 'Nên nói theo' : 'Chỉ cần nhận ra khi nghe'}, ${nPoints} ý</p>
            </div>`;
        } else if (s.kind === 'trap') {
          stage = `
            <div class="space-y-4">
              <div class="fx-box rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-5 space-y-2">
                <div class="text-xs font-black uppercase tracking-wide text-amber-700 dark:text-amber-400">⚠️ Bẫy TOEIC</div>
                <p class="text-base sm:text-xl leading-relaxed text-slate-800 dark:text-slate-100">${this.theoryFmt(s.text, true)}</p>
              </div>
              ${this.mouthStrip(s.text)}
              ${exGrid}
            </div>`;
        } else {
          stage = `
            <div class="space-y-4">
              <div class="flex items-start gap-3 sm:gap-4">
                <span class="fx-num shrink-0 w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-emerald-600 text-white font-black grid place-items-center sm:text-lg">${s.num || i}</span>
                <p class="fx-text text-base sm:text-xl leading-relaxed text-slate-700 dark:text-slate-200 pt-1">${this.theoryFmt(s.text, true)}</p>
              </div>
              ${this.mouthStrip(s.text)}
              ${exGrid}
            </div>`;
        }
      }

      const nav = atSummary ? `
        <div class="flex gap-2">
          <button type="button" onclick="window.LessonPlayer.theoryGo(0)" class="btn-sub !min-h-12" aria-label="Xem lại từng ý">Xem lại</button>
          <button type="button" onclick="window.LessonPlayer.nextStep()" class="btn-main flex-1">Bước tiếp</button>
        </div>` : `
        <div class="flex gap-2">
          <button type="button" onclick="window.LessonPlayer.theoryGo(${i - 1})" ${i === 0 ? 'disabled' : ''} class="btn-sub !min-h-12" aria-label="Ý trước">Trước</button>
          <button type="button" onclick="window.LessonPlayer.theoryGo(${i + 1})" class="btn-main flex-1">${i === last - 1 ? 'Xem tóm tắt' : 'Tiếp'}</button>
        </div>`;

      container.innerHTML = `
        <div class="theory-deck max-w-3xl w-full mx-auto p-3 sm:p-6 flex flex-col gap-3">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <h3 class="flex-1 min-w-0 text-sm sm:text-base font-black text-slate-900 dark:text-white truncate" title="${String(step.title).replace(/"/g, '&quot;')}">${atSummary || i > 0 ? step.title : ''}</h3>
              ${tag}
              ${summaryBtn}
            </div>
            <div class="flex gap-1.5">${segs}</div>
          </div>
          <div class="theory-stage flex-1 flex flex-col justify-center overflow-x-clip">${stage}</div>
          ${nav}
        </div>`;

      const stageEl = container.querySelector('.theory-stage');
      let x0 = null, y0 = null;
      stageEl.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      stageEl.addEventListener('touchend', e => {
        if (x0 == null) return;
        const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
        x0 = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) this.theoryGo(this.th.i + (dx < 0 ? 1 : -1));
      }, { passive: true });
      this.theoryFx();
    }

    // Hiệu ứng lò xo cho slide vừa vẽ (js/motion-fx.js). Màn Tóm tắt lần đầu đủ ý: sao lấp lánh + "+N ý".
    theoryFx() {
      const F = window.MotionFx;
      if (!F) return;
      const th = this.th, root = th.container, dir = th.dir;
      const one = sel => root.querySelector(sel), all = sel => root.querySelectorAll(sel);
      if (window.LessonFx) window.LessonFx.theoryEnter(root, { summary: th.i >= th.slides.length, dir });
      if (th.i >= th.slides.length) {
        const nPoints = th.slides.length - 1;
        const allSeen = [...th.seen].filter(k => k >= 1).length >= nPoints;
        F.animIn(one('.fx-check'), { s: 0.3 }, { preset: 'playful' });
        F.stagger(all('.fx-line'), { x: -14 }, { preset: 'snappy', delay: 0.12, dt: 0.05 });
        F.stagger(all('.fx-ex'), { y: 16 }, { preset: 'base', delay: 0.3, dt: 0.05 });
        if (allSeen && !th.celebrated) {
          th.celebrated = true;
          setTimeout(() => { F.burst(one('.fx-check'), 12); F.floatText(one('.fx-check'), `+${nPoints} ý`); }, 200);
        }
        return;
      }
      const kind = th.slides[th.i].kind;
      if (kind === 'intro') {
        F.animIn(one('.fx-pic'), { y: 30, s: 0.5 }, { preset: 'playful' });
        F.stagger(all('.fx-a, .fx-b, .fx-c'), { y: 14 }, { preset: 'base', delay: 0.1, dt: 0.08 });
        F.stagger(all('.fx-ic'), { y: 26, s: 0.3, r: -12 }, { preset: 'playful', delay: 0.3, dt: 0.09 });
      } else if (kind === 'trap') {
        F.animIn(one('.fx-box'), { x: 44 * dir, r: 2 * dir }, { preset: 'snappy' });
      } else {
        F.animIn(one('.fx-num'), { s: 0.2, r: -40 }, { preset: 'playful' });
        F.animIn(one('.fx-text'), { x: 44 * dir }, { preset: 'snappy', delay: 0.04 });
      }
      F.stagger(all('.fx-text code, .fx-box code'), { y: 8, s: 0.6 }, { preset: 'playful', delay: 0.22, dt: 0.07 });
      F.stagger(all('.fx-ex'), { y: 18 }, { preset: 'base', delay: 0.32, dt: 0.08 });
      if (window.MouthRig) window.MouthRig.activate(root, { delay: 500 }); // khẩu hình chuyển động (js/mouth-rig.js)
    }

    // 2. Bước Thẻ Lật (Cards)
    renderCardsStep(container, step) {
      const cards = this.lessonData.cards || [];
      if (cards.length === 0) {
        container.innerHTML = `<div class="p-8 text-center text-slate-400">Bài học chưa có thẻ từ vựng.</div>`;
        return;
      }

      if (this.currentCardIndex >= cards.length) {
        // Đã hoàn thành bộ thẻ
        container.innerHTML = `
          <div class="p-8 max-w-md mx-auto text-center space-y-4 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <div class="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 mx-auto flex items-center justify-center text-2xl font-bold">
              ✓
            </div>
            <h3 class="text-lg font-extrabold text-slate-900 dark:text-white">Đã ôn xong ${cards.length} thẻ</h3>
            <button type="button" onclick="window.LessonPlayer.nextStep()" class="btn-main w-full">Xem kết quả</button>
          </div>
        `;
        return;
      }

      const card = cards[this.currentCardIndex];
      const cardHtml = window.CardFlipUI.createCardView(card, { isFlipped: this.isCardFlipped });

      container.innerHTML = `
        <div class="cards-step-wrapper max-w-xl w-full mx-auto p-4 sm:p-6 space-y-5 animate-in fade-in duration-200">
          <div class="flex justify-end"><button type="button" onclick="FlashcardPicker.openPicker()" class="btn-sub">Hũ nhớ</button></div>

          ${cardHtml}
        </div>
      `;
    }

    flipCard() {
      this.isCardFlipped = !this.isCardFlipped;
      const step = this.lessonData.steps[this.currentStepIndex];
      const container = document.getElementById('player-step-content');
      if (container && step) {
        if (window.LessonFx) window.LessonFx.flipCard(container, () => this.renderCardsStep(container, step), this.isCardFlipped);
        else this.renderCardsStep(container, step);
      }
    }

    rateCurrentCard(isKnown) {
      const cards = this.lessonData.cards || [];
      const card = cards[this.currentCardIndex];
      const today = new Date().toISOString().slice(0, 10);

      if (window.AppStorage && window.MemCore) {
        const curCardState = window.AppStorage.getCard(card.id);
        const res = window.MemCore.applyReview(curCardState, isKnown, 'card', today);
        window.AppStorage.saveCard(card.id, res.card);
      }
      this.rated++; if (isKnown) this.known++;
      if (window.Progress) window.Progress.record('cards', { n: 1 });

      const fxFrom = window.LessonFx ? window.LessonFx.cardRect() : null;
      this.isCardFlipped = false;
      this.currentCardIndex++;
      const step = this.lessonData.steps[this.currentStepIndex];
      const container = document.getElementById('player-step-content');
      if (container && step) {
        this.renderCardsStep(container, step);
        this.renderPlayerHeader();
        if (window.LessonFx) window.LessonFx.cardRated(container, isKnown, fxFrom);
      }
    }

    // 3. Bước Game Sort (Skin Ship hoặc Skin Mặc Định Rổ Kéo/Chạm)
    renderSortGameStep(container, step) {
      if (step.skin === 'ship' && window.ShipGame) {
        new window.ShipGame(container, {
          prompt: step.prompt,
          buckets: step.buckets,
          items: step.items,
          onWrong: (mistake) => this.recordMistake(mistake),
          onComplete: (res) => this.nextStep()
        });
      } else if (window.SortBucketsGame) {
        new window.SortBucketsGame(container, {
          prompt: step.prompt,
          buckets: step.buckets,
          items: step.items,
          onWrong: (mistake) => this.recordMistake(mistake),
          onComplete: (res) => this.nextStep()
        });
      } else {
        new window.ShipGame(container, {
          prompt: step.prompt,
          buckets: step.buckets,
          items: step.items,
          onWrong: (mistake) => this.recordMistake(mistake),
          onComplete: (res) => this.nextStep()
        });
      }
    }

    // 4. Bước Game Cặp Tối Thiểu (MinPair)
    renderMinPairStep(container, step) {
      new window.MinPairGame(container, {
        prompt: step.prompt,
        items: step.items,
        onWrong: (mistake) => this.recordMistake(mistake),
        onComplete: (res) => {
          this.nextStep();
        }
      });
    }

    // 4b. Bước Game Nhận Diện IPA (IpaPick)
    renderIpaPickStep(container, step) {
      if (window.IpaPickGame) {
        new window.IpaPickGame(container, {
          prompt: step.prompt,
          items: step.items,
          onWrong: (mistake) => this.recordMistake(mistake),
          onComplete: (res) => {
            this.nextStep();
          }
        });
      } else {
        this.nextStep();
      }
    }

    // 4c. Bước Game Nối Âm (MarkLink)
    renderMarkLinkStep(container, step) {
      if (window.MarkLinkGame) {
        new window.MarkLinkGame(container, {
          prompt: step.prompt,
          label: step.label,
          slotLabel: step.slot_label,
          items: step.items,
          onWrong: (mistake) => this.recordMistake(mistake),
          onComplete: (res) => {
            this.nextStep();
          }
        });
      } else {
        this.nextStep();
      }
    }

    // 4d. Bước Game Chép Chính Tả (Dictation)
    renderDictationStep(container, step) {
      if (window.DictationGame) {
        new window.DictationGame(container, {
          prompt: step.prompt,
          items: step.items,
          onWrong: (mistake) => this.recordMistake(mistake),
          onComplete: (res) => {
            this.nextStep();
          }
        });
      } else {
        this.nextStep();
      }
    }

    // 4e. Bước Game Chạm Âm Tiết Nhấn (StressTap)
    renderStressTapStep(container, step) {
      if (window.StressTapGame) {
        new window.StressTapGame(container, {
          prompt: step.prompt,
          items: step.items,
          onWrong: (mistake) => this.recordMistake(mistake),
          onComplete: () => this.nextStep()
        });
      } else {
        this.nextStep();
      }
    }

    // 5. Bước Quiz Chốt Bài
    renderQuizStep(container, step) {
      new window.QuizEngine(container, {
        prompt: step.prompt,
        pass: step.pass || 0.8,
        items: step.items,
        onWrong: (mistake) => this.recordMistake(mistake),
        onComplete: (res) => {
          this.quizResult = res;
          // Bằng chứng học thật: chỉ ghi khi làm xong phần kiểm tra
          if (window.Progress && /^U\d+(L\d+|R)$/.test(this.lessonData.id)) window.Progress.record('lesson:' + this.lessonData.id, { n: res.total, pct: res.pct });
          this.nextStep();
        }
      });
    }

    recordMistake(m) {
      const today = new Date().toISOString().slice(0, 10);
      const mistakeObj = {
        word: m.word,
        ipa: m.ipa || '',
        lessonId: this.lessonData.id,
        rule: m.rule,
        ruleId: m.ruleId || '',
        userAns: m.userAns,
        correctAns: m.correctAns,
        date: today
      };
      this.lessonMistakes.push(mistakeObj);
      if (window.AppStorage) {
        window.AppStorage.addMistake(mistakeObj);
      }
    }

    nextStep() {
      this.currentStepIndex++;
      this.renderCurrentStep();
      if (window.LessonFx) window.LessonFx.stepEnter(document.getElementById('player-step-content'));
    }

    // Màn Kết Quả Bài Học (Result)
    renderResultScreen(container) {
      const passed = this.quizResult ? this.quizResult.passed : true;
      const pct = this.quizResult ? this.quizResult.pct : 100;
      const score = this.quizResult ? this.quizResult.score : 10;
      const total = this.quizResult ? this.quizResult.total : 10;

      const back = window.App.lastScreen ? window.App.lastScreen() : 'scr-home';
      const M = (pose, cls) => (window.Mascot ? window.Mascot.html(pose, cls) : '');
      if (this.lessonData.synthetic === 'shadow') {
        if (window.AppStorage) window.AppStorage.addCoins(10);
        container.innerHTML = `
          <div class="p-6 max-w-md w-full mx-auto text-center space-y-4">${M('mai', 'w-28 h-28 mx-auto')}
            <h3 class="text-xl font-extrabold text-slate-900 dark:text-white">Xong lượt shadowing</h3>
            <div class="flex gap-2"><button type="button" onclick="LessonPlayer.startShadow()" class="btn-sub flex-1 !min-h-12">Thêm lượt nữa</button>
              <button type="button" onclick="App.showScreen('${back}')" class="btn-main flex-1">Xong</button></div>
          </div>`;
        return;
      }
      if (this.lessonData.synthetic === 'study') {
        const n = (this.lessonData.cards || []).length;
        if (window.AppStorage) window.AppStorage.addCoins(10);
        if (window.Progress && this.rated) window.Progress.record('cards', { pct: this.known / this.rated * 100 });
        const E = window.Engage;
        const after = window.AppStorage ? window.AppStorage.getJarsSummary() : {};
        const before = this.jarsBefore || after;
        container.innerHTML = `
          <div class="p-4 sm:p-6 max-w-md w-full mx-auto text-center space-y-3">
            ${M('happy', 'w-20 h-20 mx-auto')}
            <h3 class="text-xl font-extrabold text-slate-900 dark:text-white">Đã ôn xong ${n} thẻ</h3>
            ${E ? E.shelfHtml(before, after) : ''}
            ${E ? E.tomorrowHtml() : ''}
            <div id="album-new"></div>
            <div id="study-more" class="min-h-11"></div>
            <button type="button" onclick="App.showScreen('${back}')" class="btn-main w-full">Xong</button>
          </div>`;
        if (E) {
          if (window.Album) window.Album.onStudyResult(document.getElementById('album-new'));
          E.animateShelf(container, before, after);
          E.moreHtml().then(h => { const m = document.getElementById('study-more'); if (m) m.innerHTML = h; });
          E.refresh();
        }
        return;
      }

      // Đánh dấu hoàn thành nếu đạt (giữ điểm cao nhất khi học lại)
      if (passed && window.AppStorage) {
        const old = window.AppStorage.getState().lessons[this.lessonData.id];
        window.AppStorage.completeLesson(this.lessonData.id, Math.max(pct, (old && old.score) || 0));
        window.AppStorage.addCoins(50);
      }

      const wrong = this.lessonMistakes;
      container.innerHTML = `
        <div id="lesson-result-view" class="max-w-2xl w-full mx-auto p-4 sm:p-6 space-y-4 select-none">
          <div class="text-center space-y-2">
            <div id="result-badge">${M(passed ? 'happy' : 'sad', 'w-24 h-24 sm:w-28 sm:h-28 mx-auto')}</div>
            <h2 class="text-2xl font-black text-slate-900 dark:text-white">${passed ? 'Đạt rồi!' : 'Chưa đạt, cần từ 80%'}</h2>
            ${window.Look ? window.Look.scoreHtml(pct) : ''}
            <div class="flex items-center justify-center gap-8 tabular-nums">
              <div><div class="text-3xl font-black ${passed ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}"><span id="result-pct">${pct}%</span></div><div class="text-sm text-slate-500 dark:text-slate-400">kiểm tra</div></div>
              <div><div class="text-3xl font-black text-slate-800 dark:text-slate-100">${score}/${total}</div><div class="text-sm text-slate-500 dark:text-slate-400">câu đúng</div></div>
              ${passed ? '<div><div class="text-3xl font-black text-amber-600 dark:text-amber-400">+50</div><div class="text-sm text-slate-500 dark:text-slate-400">xu</div></div>' : ''}
            </div>
          </div>
          ${wrong.length ? `
            <details class="set-card set-group"><summary>${wrong.length} câu sai, đã lưu vào Sổ lỗi</summary>
              <ul class="max-h-64 overflow-y-auto">${wrong.map(m => `
                <li class="todo flex items-center gap-3 px-4 py-2">
                  <div class="flex-1 min-w-0 text-sm"><b class="text-slate-900 dark:text-white">${m.word}</b> ${m.ipa || ''}
                    <div><span class="text-red-600 dark:text-red-400 line-through">${m.userAns}</span> <span class="font-semibold text-emerald-700 dark:text-emerald-300">${m.correctAns}</span></div></div>
                  ${m.ruleId && this.findTheory(m.ruleId) ? `<button type="button" onclick="window.LessonPlayer.openTheoryModal('${m.ruleId}')" class="btn-sub shrink-0">Xem lý thuyết</button>` : ''}
                </li>`).join('')}</ul>
            </details>` : ''}
          <div class="flex gap-2">
            <button type="button" onclick="window.LessonPlayer.startLesson('${this.lessonData.id}'${passed ? '' : `, ${Math.max(0, this.lessonData.steps.length - 1)}`})" class="${passed ? 'btn-sub !min-h-12' : 'btn-main'} flex-1">${passed ? 'Học lại' : 'Kiểm tra lại'}</button>
            <button type="button" onclick="App.showScreen('${back}')" class="${passed ? 'btn-main' : 'btn-sub !min-h-12'} flex-1">Xong</button>
          </div>
        </div>
      `;

      const F = window.MotionFx;
      if (F) {
        const badge = document.getElementById('result-badge');
        F.animIn(badge, { y: 24, s: 0.5 }, { preset: 'playful' });
        F.countUp(document.getElementById('result-pct'), pct, '%');
        if (passed) setTimeout(() => F.burst(badge, 14), 250);
      }
      if (window.LessonFx) window.LessonFx.result(container);
    }

    findTheory(ruleId) {
      if (!this.lessonData || !ruleId) return null;
      const pool = (this.lessonData.steps || []).concat(this.lessonData.extraTheories || []);
      return pool.find(s => s.type === 'theory' && s.id === ruleId) || null;
    }

    // Modal xem lại thẻ lý thuyết tương ứng
    openTheoryModal(ruleId) {
      if (!this.lessonData) return;
      const step = this.findTheory(ruleId);
      if (!step) return;

      let dlg = document.getElementById('dlg-review-theory');
      if (!dlg) {
        dlg = document.createElement('div');
        dlg.id = 'dlg-review-theory';
        dlg.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4';
        document.body.appendChild(dlg);
      }
      const from = document.activeElement;
      const close = () => { dlg.remove(); document.removeEventListener('keydown', onEsc); if (from && from.isConnected) from.focus(); };
      const onEsc = e => { if (e.key === 'Escape') close(); };
      document.addEventListener('keydown', onEsc);
      dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', step.title);
      dlg.onclick = e => { if (e.target === dlg || e.target.closest('[data-close]')) close(); };

      const formattedBody = (step.body_md || '')
        .replace(/\*\*(.*?)\*\*/g, '<b class="text-slate-900 dark:text-white">$1</b>')
        .replace(/\*([^*\n]+?)\*/g, '<i>$1</i>') // *nghiêng* (2026-11-19)
        .replace(/`(.*?)`/g, '<code class="font-mono text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded text-xs">$1</code>')
        .split('\n')
        .filter(l => l.trim())
        .map(l => `<p class="leading-relaxed">${l}</p>`)
        .join('');

      dlg.innerHTML = `
        <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-200 max-h-[85vh] overflow-y-auto">
          <div class="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div class="flex items-center gap-2">
              <span class="text-xs font-mono font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-300">
                LÝ THUYẾT ${step.id.toUpperCase()}
              </span>
              <h3 class="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">${step.title}</h3>
            </div>
            <button type="button" data-close class="grid place-items-center w-11 h-11 shrink-0 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Đóng">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>

          <div class="text-xs text-slate-700 dark:text-slate-300 space-y-2">
            ${formattedBody}
          </div>

          <div class="pt-3 flex justify-end">
            <button type="button" data-close class="btn-main">
              Đã hiểu
            </button>
          </div>
        </div>
      `;
      dlg.querySelector('.btn-main').focus();
    }
  }

  window.LessonPlayer = new LessonPlayer();

  // URL Query Helper hỗ trợ test và chụp ảnh tự động
  document.addEventListener('DOMContentLoaded', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const qLesson = urlParams.get('lesson');
    const qStep = urlParams.get('step');

    if (qLesson) {
      window.LessonPlayer.startLesson(qLesson, qStep !== null ? qStep : 0);
    }
  });
})();
