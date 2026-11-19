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
      passedAt: new Date().toISOString().slice(0, 10)
    };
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

  function exportJSON() {
    if (!state) loadState();
    return JSON.stringify(state, null, 2);
  }

  function importJSON(jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      if (!parsed || typeof parsed !== 'object') throw new Error('Dữ liệu JSON không hợp lệ');
      state = Object.assign({}, DEFAULT_STATE, parsed);
      saveState();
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
    addMistake,
    addCoins,
    saveCard,
    getCard,
    exportJSON,
    importJSON,
    exportMistakesCSV,
    getJarsSummary,
    getDueCardsCount,
    resetAll
  };
});
