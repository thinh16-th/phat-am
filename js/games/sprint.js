// app/js/games/sprint.js — C6 "Sprint 60 giây" trên cặp âm dễ nhầm (2026-12-12 [claude] peer C)
// Gắn vào màn Âm dễ nhầm (#confuse-root): khu "thẻ đấu cặp" (mỗi thẻ = 1 nhóm cặp, kỷ lục + chấm thành thạo).
// Dữ liệu: dùng lại ConfusionMode.loadGroups() (confusables.json + minpair trong bài + Sổ lỗi), không chép nội dung bài.
// Luật: đồng hồ 60 s; nghe 1 từ, chọn 1 trong 2; lửa combo chỉ cập nhật SAU khi trả lời; không đổi luật chấm MemCore
// (chỉ gọi applyReview(...,'minpair',today) đúng như confusion-mode khi từ có cardId). Mỗi câu trả lời → Shared.tick('pa',1).
// Kỷ lục lưu ở AppStorage state.sprint = { <groupId>: { best, plays } } (chỉ id nhóm, không lưu từ).
// Phím: 1/← chọn trái · 2/→ chọn phải · Space/R nghe lại · Esc dừng sớm (không tính kỷ lục) · Enter chơi lại ở màn kết quả.
(function () {
  'use strict';

  const DURATION_MS = 60000;
  const ALL_ID = '__all__';
  const ART = './assets/daily/';
  const CHOCO = './vendor/flashcard/assets/';
  const DOT_STEPS = [5, 10, 15, 20, 25];
  const SINGLE_WORD = /^[A-Za-z]+(['-][A-Za-z]+)?$/;

  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = (n) => { try { if (window.Engage) window.Engage.play(n); } catch (e) { /* phụ */ } };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function pairKey(a, b) { return [a.w.toLowerCase(), b.w.toLowerCase()].sort().join('|'); }
  function speakText(o) { return (o && (o.tts || o.w)) || ''; }
  function speak(o) { if (window.FlashcardTTS && o) window.FlashcardTTS.speak(speakText(o)); }

  const SPK = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.536 8.464a5 5 0 010 7.072M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/></svg>';
  // Fallback khi asset G04 chưa có (peer asset làm song song)
  const FLAME_SVG = '<svg viewBox="0 0 24 24" class="w-full h-full" aria-hidden="true"><path d="M12 2c1 4 5 5.5 5 11a5 5 0 01-10 0c0-3 1.5-4.5 2.5-6 .3 2 1.2 3 2 3.2C11 7 11.5 4.5 12 2z" fill="#FF9F43" stroke="#2F3E66" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  const RIBBON_SVG = '<svg viewBox="0 0 64 40" class="w-full h-full" aria-hidden="true"><path d="M4 8h56l-6 12 6 12H4l6-12z" fill="#FFD166" stroke="#2F3E66" stroke-width="2" stroke-linejoin="round"/><circle cx="32" cy="20" r="7" fill="#FFF3C4" stroke="#2F3E66" stroke-width="2"/></svg>';

  // ảnh asset + fallback inline (img lỗi → hiện fallback)
  function art(name, fallback, cls) {
    return `<span class="relative inline-block ${cls}"><img src="${ART}${name}.svg" alt="" class="w-full h-full" onerror="this.nextElementSibling.classList.remove('hidden');this.remove()"><span class="hidden absolute inset-0">${fallback}</span></span>`;
  }

  // ---------- Kỷ lục ----------
  function records() {
    const S = window.AppStorage && window.AppStorage.getState();
    if (!S) return {};
    if (!S.sprint || typeof S.sprint !== 'object') S.sprint = {};
    return S.sprint;
  }
  function rec(gid) { return records()[gid] || { best: 0, plays: 0 }; }
  function dotsHtml(best) {
    const n = DOT_STEPS.filter(x => best >= x).length;
    return `<span class="inline-flex gap-0.5" title="Thành thạo ${n}/5 (mốc ${DOT_STEPS.join('·')})">${DOT_STEPS.map((_, i) =>
      `<span class="w-1.5 h-1.5 rounded-full ${i < n ? 'bg-amber-500' : 'bg-slate-200 dark:bg-slate-700'}"></span>`).join('')}</span>`;
  }

  class SprintGame {
    constructor() {
      this.cm = null;
      this.run = null;
      this.timer = null;
      this.keyHandler = null;
      this.lastGid = null;
    }

    // ---------- Khu thẻ đấu cặp (gọi từ ConfusionMode.renderPicker qua hook) ----------
    mountEntry(root, cm) {
      this.cm = cm || window.ConfusionMode;
      this.abort();
      if (!root || !this.cm || !this.cm.groups) return;
      const old = root.querySelector('#sprint-entry');
      if (old) old.remove();
      const groups = this.cm.groups.filter(g => g.pairs && g.pairs.length);
      if (!groups.length) return;

      const allN = new Set(groups.flatMap(g => g.pairs.map(p => pairKey(p.a, p.b)))).size;
      const card = (gid, title, sub) => {
        const r = rec(gid);
        return `
          <button type="button" data-sprint-gid="${esc(gid)}" class="sprint-card relative overflow-hidden text-left p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-400 dark:hover:border-amber-500 transition space-y-1.5">
            <img src="${ART}duel_frame.svg" alt="" class="absolute right-1 top-1 w-8 h-8 opacity-40 pointer-events-none" onerror="this.remove()">
            <div class="text-sm font-extrabold text-slate-800 dark:text-slate-100 font-mono pr-8 truncate">${esc(title)}</div>
            <div class="text-[11px] text-slate-500 truncate">${esc(sub)}</div>
            <div class="flex items-center justify-between gap-2 text-[11px] font-mono font-bold">
              <span class="${r.best ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}" title="Kỷ lục · số lượt">KL ${r.best || '–'}${r.plays ? ` · ${r.plays} lượt` : ''}</span>
              ${dotsHtml(r.best || 0)}
            </div>
          </button>`;
      };
      const sample = g => g.pairs.slice(0, 3).map(p => `${p.a.w}/${p.b.w}`).join(' · ');
      const main = groups.filter(g => g.source !== 'lesson');
      const lesson = groups.filter(g => g.source === 'lesson');

      const sec = document.createElement('div');
      sec.id = 'sprint-entry';
      sec.className = 'space-y-2';
      sec.innerHTML = `
        <div class="flex items-center gap-2">
          ${art('timer_ring', '<span class="block w-full h-full rounded-full border-2 border-amber-500"></span>', 'w-5 h-5')}
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Sprint 60 giây</div>
          <span class="text-[11px] text-slate-400 cursor-help" title="Nghe 1 từ, chọn từ đúng trong 2 từ. 60 giây, mỗi câu đúng +1 điểm. Phím 1/← · 2/→ chọn, Space nghe lại, Esc dừng.">ⓘ</span>
        </div>
        <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2">
          ${card(ALL_ID, 'Trộn tất cả', `${allN} cặp`)}
          ${main.map(g => card(g.id, g.title, sample(g))).join('')}
        </div>
        ${lesson.length ? `
          <details class="group">
            <summary class="cursor-pointer text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">Cặp trong bài (${lesson.length} nhóm)</summary>
            <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2 mt-2">
              ${lesson.map(g => card(g.id, g.title, sample(g))).join('')}
            </div>
          </details>` : ''}`;
      sec.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sprint-gid]');
        if (b) this.start(b.getAttribute('data-sprint-gid'));
      });
      const head = root.firstElementChild;
      if (head && head.nextSibling) root.insertBefore(sec, head.nextSibling); else root.appendChild(sec);
    }

    buildPool(gid) {
      const cm = this.cm || window.ConfusionMode;
      if (!cm || !cm.groups) return { title: '', pool: [] };
      const gs = gid === ALL_ID ? cm.groups : cm.groups.filter(g => g.id === gid);
      const byKey = new Map();
      gs.forEach(g => g.pairs.forEach(p => {
        if (!p.a || !p.b || !p.a.w || !p.b.w || p.a.w.toLowerCase() === p.b.w.toLowerCase()) return;
        const k = pairKey(p.a, p.b);
        if (!byKey.has(k)) byKey.set(k, Object.assign({ key: k, lessonId: '' }, p));
      }));
      const title = gid === ALL_ID ? 'Trộn tất cả' : ((gs[0] && gs[0].title) || '');
      return { title, pool: Array.from(byKey.values()) };
    }

    // ---------- Vòng chơi ----------
    start(gid) {
      const root = document.getElementById('confuse-root');
      if (!root) return;
      if (window.ConfusionMode && window.ConfusionMode.stopLoop) window.ConfusionMode.stopLoop();
      this.abort();
      const { title, pool } = this.buildPool(gid);
      if (!pool.length) {
        if (window.App && window.App.showToast) window.App.showToast('Nhóm này chưa có cặp từ.', 'error');
        return;
      }
      if (window.FlashcardTTS && window.FlashcardTTS.prefetch) {
        window.FlashcardTTS.prefetch(pool.flatMap(p => [speakText(p.a), speakText(p.b)]));
      }
      this.lastGid = gid;
      this.run = {
        gid, title, pool, n: 0, ok: 0, combo: 0, bestCombo: 0, wrong: new Map(),
        elapsed: 0, lastTs: performance.now(), current: null, locked: false, prevKey: '', ended: false
      };
      this.renderGame(root);
      this.bindKeys();
      this.timer = setInterval(() => this.tick(), 100);
      this.next();
    }

    renderGame(root) {
      const r = this.run;
      const C = 2 * Math.PI * 34;
      root.innerHTML = `
        <div id="sprint-game" class="max-w-2xl w-full mx-auto space-y-5 select-none">
          <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-2 min-w-0">
              <span class="text-xs font-bold px-2.5 py-1 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-mono shrink-0">SPRINT</span>
              <span class="text-[11px] text-slate-500 truncate">${esc(r.title)}</span>
            </div>
            <button data-sprint-act="stop" title="Dừng sớm (Esc) — không tính kỷ lục" class="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">■ Dừng</button>
          </div>

          <div class="flex items-center justify-center gap-6">
            <div class="relative w-20 h-20" title="Thời gian còn lại">
              <img src="${ART}timer_ring.svg" alt="" class="absolute inset-0 w-full h-full opacity-30" onerror="this.remove()">
              <svg viewBox="0 0 80 80" class="absolute inset-0 w-full h-full -rotate-90" aria-hidden="true">
                <circle cx="40" cy="40" r="34" fill="none" stroke-width="6" class="stroke-slate-200 dark:stroke-slate-800"/>
                <circle id="sprint-arc" cx="40" cy="40" r="34" fill="none" stroke-width="6" stroke-linecap="round" class="stroke-amber-500" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="0"/>
              </svg>
              <div id="sprint-sec" class="absolute inset-0 flex items-center justify-center text-xl font-black font-mono text-slate-800 dark:text-white">60</div>
            </div>
            <div class="text-center">
              <div id="sprint-score" class="text-3xl font-black font-mono text-slate-900 dark:text-white">0</div>
              <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">điểm</div>
            </div>
            <div class="flex flex-col items-center" title="Chuỗi đúng liên tiếp">
              <span id="sprint-flame" class="block w-9 h-9 opacity-30 transition-opacity">${art('combo_flame', FLAME_SVG, 'w-9 h-9')}</span>
              <span id="sprint-combo" class="text-xs font-black font-mono text-amber-600 dark:text-amber-400">×0</span>
            </div>
          </div>

          <div class="text-center">
            <button data-sprint-act="replay" class="px-5 py-3 rounded-3xl bg-emerald-600 hover:bg-emerald-500 motion-safe:active:scale-95 text-white shadow-lg shadow-emerald-600/30 transition inline-flex items-center gap-2" title="Nghe lại (Space / R)">
              ${SPK.replace('w-4 h-4', 'w-6 h-6')}<span class="text-xs font-bold">Nghe lại</span>
            </button>
          </div>

          <div class="grid grid-cols-2 gap-4">
            ${[0, 1].map(i => `
              <button id="sprint-opt-${i}" data-sprint-opt="${i}" class="p-5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-amber-400 transition shadow-sm text-center space-y-1">
                <div class="sprint-w text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono">&nbsp;</div>
                <div class="sprint-ipa text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 invisible">&nbsp;</div>
                <div class="text-[10px] text-slate-400 font-mono">${i + 1} / ${i === 0 ? '←' : '→'}</div>
              </button>`).join('')}
          </div>
        </div>`;
      root.querySelector('#sprint-game').addEventListener('click', (e) => {
        const opt = e.target.closest('[data-sprint-opt]');
        if (opt) { this.answer(+opt.getAttribute('data-sprint-opt')); return; }
        const act = e.target.closest('[data-sprint-act]');
        if (!act) return;
        const a = act.getAttribute('data-sprint-act');
        if (a === 'replay') this.replay();
        else if (a === 'stop') this.finish(true);
      });
    }

    next() {
      const r = this.run;
      if (!r || r.ended) return;
      let p = r.pool[Math.floor(Math.random() * r.pool.length)];
      if (r.pool.length > 1 && p.key === r.prevKey) p = r.pool[(r.pool.indexOf(p) + 1) % r.pool.length];
      r.prevKey = p.key;
      const target = Math.random() < 0.5 ? p.a : p.b;
      const options = Math.random() < 0.5 ? [p.a, p.b] : [p.b, p.a];
      r.current = { pair: p, target, options };
      r.locked = false;
      options.forEach((o, i) => {
        const btn = document.getElementById('sprint-opt-' + i);
        if (!btn) return;
        btn.removeAttribute('data-ans');
        btn.removeAttribute('data-speak');
        btn.querySelector('.sprint-w').textContent = o.w;
        const ipa = btn.querySelector('.sprint-ipa');
        ipa.textContent = o.ipa || ' ';
        ipa.classList.add('invisible');
      });
      this.replay();
    }

    replay() {
      const r = this.run;
      if (r && r.current && !r.ended) speak(r.current.target);
    }

    answer(idx) {
      const r = this.run;
      if (!r || r.ended || r.locked || !r.current) return;
      r.locked = true;
      const q = r.current;
      const chosen = q.options[idx];
      const ok = chosen.w === q.target.w;
      r.n++;
      if (ok) { r.ok++; r.combo++; r.bestCombo = Math.max(r.bestCombo, r.combo); } else { r.combo = 0; }

      // Điểm nhớ: đúng đường confusion-mode dùng (không đổi luật chấm)
      if (q.target.cardId && window.AppStorage && window.MemCore) {
        try {
          const today = new Date().toISOString().slice(0, 10);
          const rev = window.MemCore.applyReview(window.AppStorage.getCard(q.target.cardId), ok, 'minpair', today);
          window.AppStorage.saveCard(q.target.cardId, rev.card);
        } catch (e) { console.error('[SPRINT] applyReview:', e); }
      }
      try { if (window.Shared && window.Shared.tick) window.Shared.tick('pa', 1); } catch (e) { /* phụ */ }

      if (!ok) {
        const w = r.wrong.get(q.pair.key) || { pair: q.pair, n: 0 };
        w.n++;
        r.wrong.set(q.pair.key, w);
        if (window.AppStorage && window.AppStorage.addMistake && SINGLE_WORD.test(chosen.w) && SINGLE_WORD.test(q.target.w)) {
          window.AppStorage.addMistake({
            word: q.target.w, ipa: q.target.ipa || '', lessonId: q.pair.lessonId || 'CONFUSE',
            rule: q.pair.why || q.pair.diff || '', ruleId: q.pair.rule || '', userAns: chosen.w, correctAns: q.target.w
          });
        }
      }

      // Hiệu ứng tại chỗ (sau khi trả lời)
      q.options.forEach((o, i) => {
        const btn = document.getElementById('sprint-opt-' + i);
        if (!btn) return;
        btn.setAttribute('data-ans', o.w === q.target.w ? 'correct' : (i === idx ? 'wrong' : 'other'));
        btn.setAttribute('data-speak', speakText(o));
        btn.querySelector('.sprint-ipa').classList.remove('invisible');
      });
      play(ok ? 'ok' : 'miss');
      const chosenBtn = document.getElementById('sprint-opt-' + idx);
      if (chosenBtn && chosenBtn.animate && !reduce()) {
        if (ok) chosenBtn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'ease-out' });
        else chosenBtn.animate([0, -4, 4, -3, 3, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 280, easing: 'ease-in-out' });
      }
      this.updateHud(ok);
      setTimeout(() => { if (this.run === r && !r.ended) this.next(); }, ok ? 380 : 950);
    }

    updateHud(ok) {
      const r = this.run;
      const sc = document.getElementById('sprint-score');
      if (sc) sc.textContent = r.ok;
      const cb = document.getElementById('sprint-combo');
      if (cb) cb.textContent = '×' + r.combo;
      const fl = document.getElementById('sprint-flame');
      if (fl) {
        fl.classList.toggle('opacity-30', r.combo < 2);
        if (ok && r.combo >= 2 && fl.animate && !reduce()) {
          const s = 1 + Math.min(r.combo, 10) * 0.02;
          fl.animate([{ transform: 'scale(1)' }, { transform: `scale(${1.15 * s})` }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
        }
      }
    }

    tick() {
      const r = this.run;
      if (!r || r.ended) return;
      const scr = document.getElementById('scr-confuse');
      if (!scr || scr.classList.contains('hidden') || !document.getElementById('sprint-game')) { this.abort(); return; }
      const now = performance.now();
      if (!document.hidden) r.elapsed += now - r.lastTs;   // tab ẩn → tạm dừng giờ
      r.lastTs = now;
      const left = Math.max(0, DURATION_MS - r.elapsed);
      const sec = document.getElementById('sprint-sec');
      if (sec) sec.textContent = Math.ceil(left / 1000);
      const arc = document.getElementById('sprint-arc');
      if (arc) arc.setAttribute('stroke-dashoffset', ((2 * Math.PI * 34) * (1 - left / DURATION_MS)).toFixed(1));
      if (left <= 0) this.finish(false);
    }

    // ---------- Kết thúc ----------
    finish(early) {
      const r = this.run;
      if (!r || r.ended) return;
      r.ended = true;
      this.stopTimer();
      const root = document.getElementById('confuse-root');
      const acc = r.n ? Math.round((r.ok / r.n) * 100) : 0;
      let isPB = false, firstRec = false, prevBest = 0;
      if (!early && window.AppStorage) {
        const all = records();
        const cur = all[r.gid] || { best: 0, plays: 0 };
        prevBest = cur.best || 0;
        isPB = r.ok > prevBest && (cur.plays || 0) > 0;
        firstRec = !cur.plays && r.ok > 0;
        all[r.gid] = { best: Math.max(prevBest, r.ok), plays: (cur.plays || 0) + 1 };
        window.AppStorage.saveState();
      }
      if (!root) return;

      const wrong = Array.from(r.wrong.values()).sort((x, y) => y.n - x.n).slice(0, 10);
      const pose = isPB || acc >= 80 ? 'happy' : 'idle';
      const listen = o => `<button type="button" data-sprint-say="${esc(speakText(o))}" ${window.speakAttr ? window.speakAttr(speakText(o)) : ''} class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-mono text-xs font-bold text-slate-800 dark:text-slate-100">${SPK}${esc(o.w)} <span class="text-emerald-600 dark:text-emerald-400 font-semibold">${esc(o.ipa || '')}</span></button>`;
      root.innerHTML = `
        <div id="sprint-end" class="max-w-xl w-full mx-auto p-6 space-y-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-center space-y-2">
            <img src="${CHOCO}choco_${pose}.svg" alt="" class="w-16 h-16 mx-auto" onerror="this.remove()">
            ${isPB ? `<div id="sprint-ribbon" class="flex items-center justify-center gap-2">
                ${art('pb_ribbon', RIBBON_SVG, 'w-14 h-9')}
                <span class="text-sm font-extrabold text-amber-600 dark:text-amber-400">Kỷ lục mới!</span></div>` : ''}
            <div class="text-[11px] text-slate-500 truncate">${esc(r.title)}${early ? ' · dừng sớm, không tính kỷ lục' : ''}</div>
            <div class="flex items-end justify-center gap-6">
              <div><div id="sprint-final" class="text-4xl font-black font-mono text-slate-900 dark:text-white">${r.ok}</div><div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">điểm</div></div>
              <div><div class="text-2xl font-black font-mono text-slate-700 dark:text-slate-200">${acc}%</div><div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">chính xác</div></div>
              <div><div class="text-2xl font-black font-mono text-amber-600 dark:text-amber-400">×${r.bestCombo}</div><div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">combo</div></div>
            </div>
            <div class="text-[11px] text-slate-400 font-mono">${r.n} câu${early ? '' : ` · KL ${Math.max(prevBest, r.ok)}`}${firstRec ? ' · kỷ lục đầu tiên' : ''}</div>
          </div>
          ${wrong.length ? `
            <div class="space-y-2">
              <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Cặp còn nhầm</div>
              ${wrong.map(w => `
                <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div class="flex flex-wrap items-center gap-1.5">${listen(w.pair.a)}<span class="text-slate-400">↔</span>${listen(w.pair.b)}</div>
                  <span class="text-[11px] font-bold text-red-500 shrink-0">sai ${w.n}×</span>
                </div>`).join('')}
            </div>` : (r.n ? '<div class="text-center text-xs font-bold text-emerald-600 dark:text-emerald-400">Không sai cặp nào.</div>' : '')}
          <div class="flex gap-3">
            <button data-sprint-act="back" class="flex-1 py-3 rounded-2xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs hover:bg-slate-100 dark:hover:bg-slate-800">← Danh sách</button>
            <button data-sprint-act="again" title="Enter" class="flex-1 py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-md">Chơi lại</button>
          </div>
        </div>`;
      const end = root.querySelector('#sprint-end');
      end.addEventListener('click', (e) => {
        const say = e.target.closest('[data-sprint-say]');
        if (say) { if (window.FlashcardTTS) window.FlashcardTTS.speak(say.getAttribute('data-sprint-say')); return; }
        const act = e.target.closest('[data-sprint-act]');
        if (!act) return;
        if (act.getAttribute('data-sprint-act') === 'again') this.start(r.gid);
        else this.back();
      });

      if (window.MotionFx && !reduce()) window.MotionFx.animIn(end, { y: 16, s: 0.97 }, { preset: 'snappy' });
      if (window.MotionFx) window.MotionFx.countUp(document.getElementById('sprint-final'), r.ok, '', 500);
      const rib = document.getElementById('sprint-ribbon');
      if (rib && rib.animate && !reduce()) {
        rib.animate([{ transform: 'scaleX(0.2)', opacity: 0 }, { transform: 'scaleX(1)', opacity: 1 }], { duration: 400, easing: 'ease-out', fill: 'backwards', delay: 150 });
      }
      // Ăn mừng đạt mục tiêu/huy hiệu đã xếp hàng trong lúc chơi (không phát giữa câu hỏi — §1)
      const flush = () => { try { if (window.Daily && window.Daily.flushCelebrations) window.Daily.flushCelebrations(isPB ? 1400 : 900); } catch (e) { /* phụ */ } };
      if (early) { flush(); return; }
      if (isPB) {
        let fresh = false;
        try { if (window.Shared && window.Shared.award) fresh = !!window.Shared.award('sprint_pb'); } catch (e) { /* phụ */ }
        if (!fresh) play('gold');   // award mới tự phát 'gold'
        if (rib && window.MotionFx && !reduce()) window.MotionFx.burst(rib, 8, { base: 480 });
      } else {
        play('done');
      }
      flush();
    }

    back() {
      this.abort();
      if (window.ConfusionMode) window.ConfusionMode.render();
    }

    // ---------- Phím + dọn dẹp ----------
    bindKeys() {
      if (this.keyHandler) return;
      this.keyHandler = (e) => {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        const scr = document.getElementById('scr-confuse');
        if (!scr || scr.classList.contains('hidden')) return;
        const r = this.run;
        if (!r) return;
        const k = e.key;
        if (r.ended) {
          // Enter trên nút đang có tiêu điểm (Danh sách / nghe từ) giữ hành vi gốc của nút
          const onCtl = e.target && e.target.closest && e.target.closest('button,a,input,summary,[tabindex]');
          if (k === 'Enter' && document.getElementById('sprint-end') && !onCtl) { e.preventDefault(); this.start(r.gid); }
          return;
        }
        if (k === '1' || k === 'ArrowLeft') { e.preventDefault(); this.answer(0); }
        else if (k === '2' || k === 'ArrowRight') { e.preventDefault(); this.answer(1); }
        else if (k === ' ' || k === 'r' || k === 'R') { e.preventDefault(); this.replay(); }
        else if (k === 'Escape') { e.preventDefault(); this.finish(true); }
      };
      window.addEventListener('keydown', this.keyHandler);
    }

    stopTimer() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
    }

    abort() {
      this.stopTimer();
      if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
      if (this.run) this.run.ended = true;
      this.run = null;
    }
  }

  window.SprintGame = new SprintGame();
})();
