// rewritten, based on: speak/loadVoices (flashcard/index.html L4678-4735)
// Flashcard TTS Module — phát âm chuẩn Mỹ en-US.
// 2026-11-15 [claude]: (1) xếp hạng giọng: Natural/Online > Google > Aria/Jenny/Guy > còn lại,
//   David/Zira (SAPI cũ, đọc từ đơn rất lạ: town, tale...) xếp cuối; người dùng chọn tay trong Cài đặt.
// (2) Từ đơn: ưu tiên audio NGƯỜI THẬT giọng Mỹ (Google Dictionary/Oxford → dictionaryapi.dev, cần mạng), cache theo từ;
//   không có / lỗi mạng → rơi về giọng máy. Câu / cụm luôn dùng giọng máy.
(function () {
  'use strict';

  let voices = [];
  let voiceAuto = null;

  // Điểm càng cao càng ưu tiên
  function scoreVoice(v) {
    const n = v.name || '';
    let s = 0;
    if (v.lang === 'en-US' || v.lang === 'en_US') s += 100;
    else if (v.lang && v.lang.toLowerCase().startsWith('en')) s += 20;
    if (/Natural|Online/i.test(n)) s += 50;
    if (/Google/i.test(n)) s += 40;
    if (/Aria|Jenny|Guy|Ana|Michelle|Christopher|Eric|Samantha/i.test(n)) s += 20;
    if (/David|Zira|Mark/i.test(n) && !/Natural|Online/i.test(n)) s -= 30;
    return s;
  }

  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = (window.speechSynthesis.getVoices() || []).filter(v => v.lang && v.lang.toLowerCase().startsWith('en'));
    voices.sort((a, b) => scoreVoice(b) - scoreVoice(a));
    voiceAuto = voices[0] || null;
    if (typeof window.onTTSVoicesChanged === 'function') window.onTTSVoicesChanged(voices);
  }

  if ('speechSynthesis' in window) {
    loadVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  function getSettings() {
    return (window.AppStorage && window.AppStorage.getState().settings) || {};
  }

  function pickVoice() {
    const name = getSettings().voiceName;
    if (name) {
      const v = voices.find(x => x.name === name);
      if (v) return v;
    }
    return voiceAuto;
  }

  function stripParen(text) {
    return String(text || '').replace(/\([^)]*\)/g, '').trim();
  }

  // ---------- Audio người thật (từ điển) ----------
  const CACHE_KEY = 'pa:audio-cache';
  let audioCache = {};
  try { audioCache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch (e) { audioCache = {}; }
  const pending = {};
  let currentAudio = null;
  let speakToken = 0;

  function saveCache() {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(audioCache)); } catch (e) { /* đầy bộ nhớ: bỏ qua */ }
  }

  // Thử tải metadata một file audio: true nếu phát được
  function probeAudio(url) {
    return new Promise(resolve => {
      const a = new Audio();
      a.preload = 'metadata';
      const t = setTimeout(() => resolve(null), 6000); // quá hạn ≈ mất mạng
      a.onloadedmetadata = () => { clearTimeout(t); resolve(true); };
      a.onerror = () => { clearTimeout(t); resolve(false); };
      a.src = url;
    });
  }

  // Nguồn 2: dictionaryapi.dev, chỉ lấy file giọng Mỹ (-us.mp3)
  function lookupDictApi(w) {
    return fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(w))
      .then(r => (r.ok ? r.json() : []))
      .then(data => {
        const urls = [];
        (Array.isArray(data) ? data : []).forEach(en => (en.phonetics || []).forEach(p => { if (p.audio) urls.push(p.audio); }));
        return urls.find(u => /-us(-\d+)?\.mp3$/i.test(u)) || '';
      });
  }

  // Trả về URL mp3 giọng Mỹ, '' nếu không có, null nếu lỗi mạng (không cache).
  // Nguồn 1: Google Dictionary (Oxford) giọng Mỹ — phủ cả tale, shaw mà nguồn 2 thiếu.
  function lookupHumanAudio(word) {
    const w = word.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(audioCache, w)) return Promise.resolve(audioCache[w]);
    if (pending[w]) return pending[w];
    const g = 'https://ssl.gstatic.com/dictionary/static/sounds/oxford/' + encodeURIComponent(w) + '--_us_1.mp3';
    pending[w] = probeAudio(g)
      .then(ok => {
        if (ok) return g;
        if (ok === null) return null;
        return lookupDictApi(w);
      })
      .then(url => {
        if (url !== null) { audioCache[w] = url; saveCache(); }
        return url;
      })
      .catch(() => null)
      .finally(() => { delete pending[w]; });
    return pending[w];
  }

  // Từ đồng tự khác âm (live /lɪv/–/laɪv/, record N–V...): audio từ điển có thể đọc nhầm dạng → dùng giọng máy
  const HETERONYMS = new Set(('live lives read lead leads wind wound close closes tear tears bow bows row rows use ' +
    'excuse house minute record records present object desert content permit project produce refuse conduct ' +
    'contract increase decrease subject convert invalid does dove bass sow polish separate estimate moderate ' +
    'graduate alternate appropriate associate attribute combine compound conflict contest export import insult ' +
    'progress protest rebel suspect torment transport upset').split(' '));

  function isSingleWord(t) {
    return /^[A-Za-z]+(['-][A-Za-z]+)?$/.test(t) && !HETERONYMS.has(t.toLowerCase());
  }

  function stopAll() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (currentAudio) { try { currentAudio.pause(); } catch (e) { /* noop */ } currentAudio = null; }
  }

  function speakMachine(clean, opts) {
    if (!('speechSynthesis' in window)) {
      if (window.App && window.App.showToast) window.App.showToast('Trình duyệt không hỗ trợ Web Speech.', 'error');
      return;
    }
    try {
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'en-US';
      const v = pickVoice();
      if (v) u.voice = v;
      let rate = 0.9;
      if (opts && typeof opts.rate === 'number') rate = opts.rate;
      else rate = getSettings().rate || 0.9;
      u.rate = Math.max(0.6, Math.min(1.3, rate));
      if (opts && opts.onend) u.onend = opts.onend;
      if (opts && opts.onerror) u.onerror = opts.onerror;
      if (opts && opts.onboundary) u.onboundary = opts.onboundary; // speech-fx: cụm sáng theo từ đang đọc
      window.speechSynthesis.speak(u);
    } catch (e) {
      console.error('[TTS] Lỗi phát âm:', e);
    }
  }

  function speak(text, opts) {
    if (!text) return;
    const clean = stripParen(text);
    if (!clean) return;
    stopAll();
    const token = ++speakToken;
    // Âm mẫu dựng sẵn (app Phát âm: js/clip-audio.js, Kokoro đọc theo IPA bài → có nối âm/flap thật); lỗi tải → giọng máy
    const clip = getSettings().audioSource !== 'machine' && window.ClipAudio && window.ClipAudio.url(clean);
    if (clip) {
      const a = new Audio(clip);
      currentAudio = a;
      const rate = (opts && typeof opts.rate === 'number') ? opts.rate : (getSettings().rate || 0.9);
      a.playbackRate = Math.max(0.6, Math.min(1.3, rate / 0.9)); // clip đọc sẵn ở tốc độ chuẩn 0.9
      a.preservesPitch = true;
      if (opts && opts.onend) a.onended = opts.onend;
      a.play().catch(() => { if (token === speakToken) speakMachine(clean, opts); });
      return;
    }
    const useHuman = getSettings().audioSource !== 'machine' && !(opts && opts.machine) && isSingleWord(clean);
    if (!useHuman) { speakMachine(clean, opts); return; }

    lookupHumanAudio(clean).then(url => {
      if (token !== speakToken) return; // đã có yêu cầu phát mới hơn
      if (!url) { speakMachine(clean, opts); return; }
      const a = new Audio(url);
      currentAudio = a;
      const rate = (opts && typeof opts.rate === 'number') ? opts.rate : (getSettings().rate || 0.9);
      a.playbackRate = Math.max(0.6, Math.min(1.3, rate));
      a.preservesPitch = true;
      if (opts && opts.onend) a.onended = opts.onend;
      a.play().catch(() => { if (token === speakToken) speakMachine(clean, opts); });
    });
  }

  // Tải trước audio cho danh sách từ (gọi khi mở bài / mở chế độ âm dễ nhầm)
  // Hàng đợi tối đa 3 request song song để không dồn API
  const prefetchQueue = [];
  let prefetchRunning = 0;
  function pumpPrefetch() {
    while (prefetchRunning < 3 && prefetchQueue.length) {
      const w = prefetchQueue.shift();
      prefetchRunning++;
      lookupHumanAudio(w).finally(() => { prefetchRunning--; pumpPrefetch(); });
    }
  }
  function prefetch(words) {
    if (getSettings().audioSource === 'machine') return;
    (words || []).forEach(w => {
      const c = stripParen(w);
      if (isSingleWord(c) && !Object.prototype.hasOwnProperty.call(audioCache, c.toLowerCase())) prefetchQueue.push(c);
    });
    pumpPrefetch();
  }

  function stopVoice() {
    speakToken++;
    stopAll();
  }

  window.FlashcardTTS = {
    speak,
    stopVoice,
    loadVoices,
    prefetch,
    getVoices: () => voices.slice(),
    getAutoVoice: () => voiceAuto
  };
  // Alias: các game dictation / ipa-pick / mark-link / stress-tap gọi window.TTS
  window.TTS = window.FlashcardTTS;

  // jsStr(s): trả về một chuỗi JS literal an toàn để nhúng trong onclick="..."
  // (xử lý dấu ' trong they're, dấu " , \ , <, xuống dòng).
  window.jsStr = function (s) {
    return "'" + String(s == null ? '' : s)
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/"/g, '&quot;')
      .replace(/</g, '\\x3c')
      .replace(/\r?\n/g, '\\n') + "'";
  };
})();
