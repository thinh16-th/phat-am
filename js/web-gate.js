// web-gate.js — CHỈ có trong bản web (01_Phat_Am/web), do tools/build_web.py chèn vào. Bản local không dùng.
// 1. Nội dung bài học (tóm tắt tài liệu nội bộ của cô Vi) nằm trong content.bin, mã hóa AES-256-GCM.
//    Lần đầu mở: nhập mật khẩu → PBKDF2 ra khóa → giải mã → nhớ KHÓA (không nhớ mật khẩu) trên máy.
// 2. Chặn fetch('./content/...') của app và trả nội dung đã giải mã, nên app.js / lesson-player.js không phải sửa.
// 3. Đăng ký service worker (sw.js) để chạy offline và "Thêm vào Màn hình chính".
(function () {
  'use strict';

  var ITER = 200000;
  var SALT_HEX = 'f81f07058f8ce57752f024866e3fac54';
  var KEY_LS = 'pa:webkey';
  var SECRET = ['content/course.json', 'content/confusables.json', 'content/lessons/', 'content/prompts/'];

  var files = null;
  var resolveReady;
  var ready = new Promise(function (r) { resolveReady = r; });
  var origFetch = window.fetch.bind(window);
  var basePath = new URL('./', location.href).pathname;

  function relPath(u) {
    try {
      var url = new URL(u, location.href);
      if (url.origin !== location.origin || url.pathname.indexOf(basePath) !== 0) return null;
      return decodeURIComponent(url.pathname.slice(basePath.length));
    } catch (e) { return null; }
  }

  window.fetch = function (input, init) {
    var u = typeof input === 'string' ? input : (input && input.url);
    var rel = relPath(u);
    if (rel && SECRET.some(function (p) { return rel.indexOf(p) === 0; })) {
      var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      return ready.then(function () {
        var body = files[rel];
        if (body == null) return new Response('Not found', { status: 404 });
        var type = /\.json$/.test(rel) ? 'application/json' : 'text/markdown';
        return new Response(method === 'HEAD' ? null : body, { status: 200, headers: { 'Content-Type': type + '; charset=utf-8' } });
      });
    }
    return origFetch(input, init);
  };

  function hex(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
  function b64(buf) { var s = ''; new Uint8Array(buf).forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); }
  function unb64(s) { var bin = atob(s), a = new Uint8Array(bin.length); for (var i = 0; i < a.length; i++) a[i] = bin.charCodeAt(i); return a; }

  var blobP = null;
  function loadBlob() {
    if (!blobP) {
      blobP = origFetch('./content.bin', { cache: 'no-cache' })
        .then(function (r) { if (!r.ok) throw new Error('content.bin ' + r.status); return r.arrayBuffer(); })
        .then(function (b) { return new Uint8Array(b); });
    }
    return blobP;
  }

  function derive(pass) {
    var enc = new TextEncoder().encode(pass.normalize('NFC').trim());
    return crypto.subtle.importKey('raw', enc, 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: hex(SALT_HEX), iterations: ITER, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
    });
  }

  function decrypt(key) {
    return loadBlob().then(function (blob) {
      // định dạng: "PA1" (3) + salt (16) + iv (12) + ciphertext
      var iv = blob.slice(19, 31), ct = blob.slice(31);
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, ct);
    }).then(function (plain) {
      var ds = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(ds).text();
    }).then(function (txt) { return JSON.parse(txt); });
  }

  function unlockWith(key, remember) {
    return decrypt(key).then(function (map) {
      files = map;
      if (remember) {
        crypto.subtle.exportKey('raw', key).then(function (raw) {
          try { localStorage.setItem(KEY_LS, JSON.stringify({ salt: SALT_HEX, k: b64(raw) })); } catch (e) { /* noop */ }
        });
      }
      resolveReady();
    });
  }

  function savedKey() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY_LS) || 'null');
      if (!s || s.salt !== SALT_HEX) return Promise.resolve(null);
      return crypto.subtle.importKey('raw', unb64(s.k), { name: 'AES-GCM' }, true, ['decrypt']);
    } catch (e) { return Promise.resolve(null); }
  }

  function showGate(msg) {
    var mount = function () {
      var el = document.createElement('div');
      el.id = 'pa-gate';
      // Cổng hiện trước khi nạp xong CSS của app nên mang theo style riêng; sóng chỉ dùng transform, tắt khi giảm chuyển động
      var H = [14, 22, 34, 26, 48, 62, 40, 72, 96, 70, 84, 56, 38, 60, 44, 28, 52, 36, 20, 30, 16];
      var bars = H.map(function (h, i) { return '<i style="height:' + h + '%;animation-delay:-' + (i * 0.17).toFixed(2) + 's"' + (i > 6 && i < 11 ? ' class="y"' : '') + '></i>'; }).join('');
      el.innerHTML =
        '<style>#pa-gate{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;padding:16px;overflow:auto;background:#063D2D;color:#fff;font-family:"Plus Jakarta Sans","Segoe UI",Arial,sans-serif}' +
        '#pa-gate form{width:100%;max-width:380px;text-align:center}#pa-gate .lg{display:block;margin:0 auto;width:88px;height:88px;border-radius:20px;border:3px solid #BFF3DC}' +
        '#pa-gate h1{font-size:26px;line-height:1.2;font-weight:800;margin:14px 0 0}#pa-gate .wv{display:flex;align-items:center;justify-content:center;gap:6px;height:92px;margin:14px 0}' +
        '#pa-gate .wv i{width:8px;border-radius:8px;background:#BFF3DC;animation:paw 2.6s ease-in-out infinite}#pa-gate .wv .y{background:#FFD34E}@keyframes paw{50%{transform:scaleY(.62)}}' +
        '#pa-gate label{display:block;text-align:left;font-size:14px;font-weight:600;margin-bottom:6px;color:#BFF3DC}' +
        '#pa-gate input{width:100%;box-sizing:border-box;height:52px;font:600 16px "Plus Jakarta Sans","Segoe UI",Arial,sans-serif;padding:0 16px;border:3px solid #BFF3DC;border-radius:14px;background:#fff;color:#063D2D;outline:none}#pa-gate input:focus{border-color:#FFD34E}' +
        '#pa-err{min-height:22px;font-size:14px;font-weight:600;color:#FFC9BF;margin:8px 0}' +
        '#pa-go{width:100%;height:54px;border:0;border-radius:14px;background:#FFD34E;color:#063D2D;font:800 17px "Plus Jakarta Sans","Segoe UI",Arial,sans-serif;box-shadow:0 4px 0 #C48F0C;cursor:pointer}#pa-go:active{transform:translateY(4px);box-shadow:none}#pa-go:focus-visible{outline:3px solid #fff;outline-offset:3px}#pa-go:disabled{opacity:.7}' +
        '#pa-gate p{font-size:14px;color:#BFF3DC;margin:16px 0 0}@media(prefers-reduced-motion:reduce){#pa-gate .wv i{animation:none}}</style>' +
        '<form>' +
        '<svg class="lg" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#0B6B4F"/><rect x="6.70" y="19" width="5.6" height="7" rx="2.8" fill="#BFF3DC"/><rect x="15.70" y="11" width="5.6" height="21" rx="2.8" fill="#BFF3DC"/><rect x="24.70" y="20" width="5.6" height="17.5" rx="2.8" fill="#BFF3DC"/><rect x="33.70" y="6" width="5.6" height="31.5" rx="2.8" fill="#FFD34E"/><rect x="42.70" y="14" width="5.6" height="18" rx="2.8" fill="#BFF3DC"/><rect x="51.70" y="18" width="5.6" height="8" rx="2.8" fill="#BFF3DC"/><path d="M22.500 46.500h19v2.500a9.500 9.500 0 0 1-19 0z" fill="#FFF3DC"/><rect x="21" y="42" width="22" height="5.600" rx="2.800" fill="#063D2D"/></svg>' +
        '<h1>Phát âm &amp; TOEIC</h1><div class="wv" aria-hidden="true">' + bars + '</div>' +
        '<label for="pa-pass">Mật khẩu</label><input id="pa-pass" type="password" autocomplete="current-password">' +
        '<div id="pa-err" role="alert">' + (msg || '') + '</div>' +
        '<button id="pa-go" type="submit">Mở khóa</button>' +
        '<p>Nhập một lần, máy này sẽ nhớ.</p></form>';
      document.body.appendChild(el);
      var inp = el.querySelector('#pa-pass');
      inp.focus();
      el.querySelector('form').onsubmit = function (e) {
        e.preventDefault();
        var btn = el.querySelector('#pa-go'), err = el.querySelector('#pa-err');
        btn.disabled = true; btn.textContent = 'Đang mở…'; err.textContent = '';
        derive(inp.value).then(function (k) { return unlockWith(k, true); })
          .then(function () { el.remove(); })
          .catch(function (ex) {
            btn.disabled = false; btn.textContent = 'Mở khóa';
            err.textContent = /content\.bin/.test(String(ex)) ? 'Không tải được dữ liệu (mất mạng?).' : 'Sai mật khẩu, thử lại.';
            inp.select();
          });
      };
    };
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  }

  if (!window.crypto || !crypto.subtle || typeof DecompressionStream === 'undefined') {
    showGate('Trình duyệt quá cũ: cần iOS 16.4+ / Chrome / Edge bản mới.');
  } else {
    savedKey().then(function (k) {
      if (!k) return showGate('');
      return unlockWith(k, false).catch(function () {
        try { localStorage.removeItem(KEY_LS); } catch (e) { /* noop */ }
        showGate('Mật khẩu đã đổi, nhập lại nhé.');
      });
    });
  }

  // Offline + cài lên màn hình chính
  if ('serviceWorker' in navigator) {
    // Bản mới đã nắm quyền (skipWaiting + claim) → tải lại 1 lần để chạy JS mới, khỏi phải đóng/mở app (2026-12-03 [claude])
    var hadController = !!navigator.serviceWorker.controller, reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || reloaded) return;
      reloaded = true;
      window.location.reload();
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller && window.App && window.App.showToast) {
              window.App.showToast('Đã có bản mới — đóng app và mở lại để cập nhật.', 'info');
            }
          });
        });
      }).catch(function () { /* noop */ });
    });
  }
})();
