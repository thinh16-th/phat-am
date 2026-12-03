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
      el.setAttribute('style', 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:#0f172a;font-family:system-ui,-apple-system,sans-serif');
      el.innerHTML =
        '<form style="width:100%;max-width:360px;background:#fff;border-radius:24px;padding:28px 22px;box-shadow:0 20px 60px rgba(0,0,0,.4);text-align:center">' +
        '<div style="font-size:40px">🔒</div>' +
        '<h1 style="font-size:18px;font-weight:800;margin:8px 0 4px;color:#0f172a">Phát âm & TOEIC</h1>' +
        '<p style="font-size:13px;color:#64748b;margin:0 0 18px">Nội dung riêng tư. Nhập mật khẩu một lần, máy này sẽ nhớ.</p>' +
        '<input id="pa-pass" type="password" autocomplete="current-password" placeholder="Mật khẩu" style="width:100%;box-sizing:border-box;font-size:16px;padding:12px 14px;border:2px solid #e2e8f0;border-radius:14px;outline:none">' +
        '<div id="pa-err" style="min-height:18px;font-size:12px;color:#dc2626;margin:8px 0">' + (msg || '') + '</div>' +
        '<button id="pa-go" type="submit" style="width:100%;padding:13px;border:0;border-radius:14px;background:#059669;color:#fff;font-weight:800;font-size:15px">Mở khóa</button>' +
        '</form>';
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
