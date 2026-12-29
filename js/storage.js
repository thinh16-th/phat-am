// app/js/storage.js — Quản lý lưu trữ localStorage và tiến độ (pa:thinh)
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AppStorage = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STORAGE_KEY = 'pa:thinh';

  const DEFAULT_STATE = {
    version: '1.0.0',
    user: 'thinh',
    settings: {
      voice: 'en-US',
      voiceName: '',        // '' = tự chọn giọng en-US tốt nhất (tts.js scoreVoice)
      audioSource: 'human', // 'human' = audio từ điển cho từ đơn | 'machine' = chỉ giọng máy
      hoverSpeak: true,     // rê chuột vào thẻ là phát âm
      rate: 0.9,
      newCardsPerDay: 15,
      theme: 'system' // 'light' | 'dark' | 'system'
    },
    // Tiến độ hoàn thành bài học: { "U4L1": { completed: true, score: 90, passedAt: "2026-11-08" } }
    lessons: {},
    // Dữ liệu thẻ lặp lại ngắt quãng theo mem-core: { "card_id": cardObject }
    cards: {},
    // Sổ lỗi tự động gom các câu làm sai trong Game & Quiz
    mistakes: [],
    // Xu tích lũy
    coins: 0,
    // Tab Lộ trình (plan-view.js): done = { "2026-11-23": { "1123-am": true } }; mocks = [{ id, date, n?, source, l, r, parts:{p1..p7} }]
    plan: { done: {}, mocks: [] },
    updatedAt: new Date().toISOString()
  };

  let state = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        state = JSON.parse(JSON.stringify(DEFAULT_STATE));
        saveState();
        return state;
      }
      state = Object.assign({}, DEFAULT_STATE, JSON.parse(raw));
      state.settings = Object.assign({}, DEFAULT_STATE.settings, state.settings || {});
      normalizePlan();
      return state;
    } catch (e) {
      console.error('[STORAGE] Lỗi đọc state, dùng default:', e);
      state = JSON.parse(JSON.stringify(DEFAULT_STATE));
      return state;
    }
  }

  function saveState() {
    if (!state) state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    state.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      console.error('[STORAGE] Lỗi ghi state:', e);
      return false;
    }
  }

  // plan luôn là object riêng (không dùng chung tham chiếu với DEFAULT_STATE)
  function normalizePlan() {
    const p = (state.plan && typeof state.plan === 'object' && state.plan !== DEFAULT_STATE.plan)
      ? JSON.parse(JSON.stringify(state.plan)) : {};
    state.plan = {
      done: (p.done && typeof p.done === 'object') ? p.done : {},
      mocks: Array.isArray(p.mocks) ? p.mocks : []
    };
  }

  function getPlanState() {
    if (!state) loadState();
    return state.plan;
  }

  function setPlanTaskDone(dateStr, taskId, done) {
    if (!state) loadState();
    const d = state.plan.done[dateStr] || (state.plan.done[dateStr] = {});
    if (done) d[taskId] = true; else delete d[taskId];
    if (!Object.keys(d).length) delete state.plan.done[dateStr];
    saveState();
  }

  function isPlanTaskDone(dateStr, taskId) {
    if (!state) loadState();
    return !!(state.plan.done[dateStr] && state.plan.done[dateStr][taskId]);
  }

  function addMockResult(entry) {
    if (!state) loadState();
    const e = Object.assign({}, entry);
    e.id = e.id || ('m' + Date.now().toString(36));
    const i = state.plan.mocks.findIndex(m => m.id === e.id);
    if (i >= 0) state.plan.mocks[i] = e; else state.plan.mocks.push(e);
    state.plan.mocks.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    saveState();
    return e;
  }

  function deleteMockResult(id) {
    if (!state) loadState();
    state.plan.mocks = state.plan.mocks.filter(m => m.id !== id);
    saveState();
  }

  function getState() {
    if (!state) loadState();
    return state;
  }

  function updateSettings(newSettings) {
    if (!state) loadState();
    state.settings = Object.assign({}, state.settings, newSettings);
    saveState();
    return state.settings;
  }

  function markLessonComplete(lessonId, score) {
    if (!state) loadState();
    state.lessons[lessonId] = {
      completed: true,
      score: score,
      passedAt: new Date().toLocaleDateString('sv-SE') // ngày địa phương, khớp shared:done
    };
    saveState();
  }

  /** Bài đang học dở: { id, step, total } hoặc null khi đã xong. Chỉ lưu mã bài + số bước. */
  function setResume(r) {
    if (!state) loadState();
    if (r) state.resume = { id: r.id, step: r.step, total: r.total }; else delete state.resume;
    saveState();
  }

  function isLessonCompleted(lessonId) {
    if (!state) loadState();
    return !!(state.lessons[lessonId] && state.lessons[lessonId].completed);
  }

  function addMistake(item) {
    if (!state) loadState();
    // item: { id, word, ipa, prompt, userAns, correctAns, rule, lessonId, date }
    item.date = item.date || new Date().toISOString().slice(0, 10);
    // Tránh trùng lặp hoàn toàn
    const existIdx = state.mistakes.findIndex(m => m.word === item.word && m.rule === item.rule && m.lessonId === item.lessonId);
    if (existIdx >= 0) {
      state.mistakes[existIdx] = item;
    } else {
      state.mistakes.unshift(item);
    }
    // Giới hạn 500 lỗi gần nhất
    if (state.mistakes.length > 500) state.mistakes = state.mistakes.slice(0, 500);
    saveState();
  }

  // Dữ liệu dùng chung với flashcard đi kèm file sao lưu; khi nhập chỉ GỘP, không đè phần đang có trên máy
  const SHARED = ['shared:days', 'shared:goal', 'shared:streak', 'shared:chest', 'shared:chestLog', 'shared:badges', 'shared:owned', 'shared:done'];
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  function readLs(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  /** Gộp sâu: số lấy lớn hơn, khoá thiếu thì thêm, còn lại giữ bản đang có. */
  function mergeKeep(cur, add) {
    if (cur == null) return add;
    if (typeof cur === 'number' && typeof add === 'number') return Math.max(cur, add);
    if (isObj(cur) && isObj(add)) { const o = Object.assign({}, cur); Object.keys(add).forEach(k => { o[k] = mergeKeep(cur[k], add[k]); }); return o; }
    return cur;
  }

  function exportJSON() {
    if (!state) loadState();
    const shared = {};
    SHARED.forEach(k => { const v = readLs(k); if (v != null) shared[k] = v; });
    return JSON.stringify(Object.assign({}, state, { _shared: shared }), null, 2);
  }

  function importJSON(jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      // Phải đúng là file sao lưu của app này, nếu không sẽ xoá sạch tiến độ
      if (!isObj(parsed) || !isObj(parsed.lessons) || !(isObj(parsed.cards) || isObj(parsed.settings))) throw new Error('đây không phải file sao lưu của app Phát âm');
      const shared = isObj(parsed._shared) ? parsed._shared : {};
      delete parsed._shared;
      if (!isObj(parsed.cards)) parsed.cards = {};
      if (!Array.isArray(parsed.mistakes)) parsed.mistakes = [];
      state = Object.assign({}, DEFAULT_STATE, parsed);
      state.settings = Object.assign({}, DEFAULT_STATE.settings, isObj(parsed.settings) ? parsed.settings : {});
      normalizePlan();
      if (!saveState()) throw new Error('máy hết chỗ lưu');
      SHARED.forEach(k => {
        if (!isObj(shared[k])) return;
        const cur = readLs(k);
        // Chuỗi, mục tiêu, rương là một khối: chỉ lấy khi máy chưa có
        const v = isObj(cur) && ['shared:streak', 'shared:goal', 'shared:chest'].includes(k) ? cur : mergeKeep(cur, shared[k]);
        try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* đầy bộ nhớ */ }
      });
      return { success: true, countLessons: Object.keys(state.lessons).length };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  function exportMistakesCSV() {
    if (!state) loadState();
    const headers = ['Từ / Cụm', 'Phiên âm IPA', 'Bài học', 'Quy tắc', 'Đáp án của bạn', 'Đáp án đúng', 'Ngày sai'];
    const rows = (state.mistakes || []).map(m => [
      `"${(m.word || '').replace(/"/g, '""')}"`,
      `"${(m.ipa || '').replace(/"/g, '""')}"`,
      `"${(m.lessonId || '').replace(/"/g, '""')}"`,
      `"${(m.rule || '').replace(/"/g, '""')}"`,
      `"${(m.userAns || '').replace(/"/g, '""')}"`,
      `"${(m.correctAns || '').replace(/"/g, '""')}"`,
      `"${(m.date || '').replace(/"/g, '""')}"`
    ]);
    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  }

  function getJarsSummary() {
    if (!state) loadState();
    const jars = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
    Object.values(state.cards || {}).forEach(c => {
      const b = c.box || 1;
      if (jars[b] !== undefined) jars[b]++;
    });
    return jars;
  }

  function getDueCardsCount(today) {
    if (!state) loadState();
    const t = today || new Date().toISOString().slice(0, 10);
    let count = 0;
    Object.values(state.cards || {}).forEach(c => {
      if (c.due && c.due <= t && c.box !== 6) count++;
    });
    return count;
  }

  function resetAll() {
    state = JSON.parse(JSON.stringify(DEFAULT_STATE));
    saveState();
  }

  function addCoins(n) {
    if (!state) loadState();
    state.coins = (state.coins || 0) + (n || 0);
    saveState();
    return state.coins;
  }

  function saveCard(cardId, cardData) {
    if (!state) loadState();
    if (!state.cards) state.cards = {};
    state.cards[cardId] = cardData;
    saveState();
  }

  function getCard(cardId) {
    if (!state) loadState();
    return (state.cards && state.cards[cardId]) || null;
  }

  return {
    STORAGE_KEY,
    loadState,
    saveState,
    getState,
    updateSettings,
    markLessonComplete,
    completeLesson: markLessonComplete,
    isLessonCompleted,
    setResume,
    addMistake,
    addCoins,
    saveCard,
    getCard,
    exportJSON,
    importJSON,
    exportMistakesCSV,
    getJarsSummary,
    getDueCardsCount,
    getPlanState,
    setPlanTaskDone,
    isPlanTaskDone,
    addMockResult,
    deleteMockResult,
    resetAll
  };
});
