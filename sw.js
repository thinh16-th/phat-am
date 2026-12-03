// sw.js — sinh bởi tools/build_web.py. Phiên bản đổi mỗi lần nội dung đổi → máy tự tải bản mới.
const VERSION = '5ab7a00d43fd';
const CACHE = 'pa-web-' + VERSION;
const PRECACHE = [
  "./",
  "./content.bin",
  "./content/ipa-us.json",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./index.html",
  "./js/app.js",
  "./js/confusion-mode.js",
  "./js/games/dictation.js",
  "./js/games/ipa-pick.js",
  "./js/games/mark-link.js",
  "./js/games/minpair.js",
  "./js/games/quiz.js",
  "./js/games/ship.js",
  "./js/games/sort-buckets.js",
  "./js/games/stress-tap.js",
  "./js/games/toeic-exam.js",
  "./js/games/toeic-games.js",
  "./js/lesson-player.js",
  "./js/motion-fx.js",
  "./js/plan-view.js",
  "./js/storage.js",
  "./js/ux-helpers.js",
  "./js/web-gate.js",
  "./manifest.webmanifest",
  "./vendor/basecoat.cdn.min.css",
  "./vendor/flashcard/assets/choco_happy.svg",
  "./vendor/flashcard/assets/choco_idle.svg",
  "./vendor/flashcard/assets/choco_sad.svg",
  "./vendor/flashcard/assets/choco_surprised.svg",
  "./vendor/flashcard/assets/hu/hu_1.svg",
  "./vendor/flashcard/assets/hu/hu_2.svg",
  "./vendor/flashcard/assets/hu/hu_3.svg",
  "./vendor/flashcard/assets/hu/hu_4.svg",
  "./vendor/flashcard/assets/hu/hu_5.svg",
  "./vendor/flashcard/assets/hu/hu_moi.svg",
  "./vendor/flashcard/assets/hu/hu_vang.svg",
  "./vendor/flashcard/assets/hu/sparkle.svg",
  "./vendor/flashcard/assets/hu/word_card.svg",
  "./vendor/flashcard/assets/p04/be_cau_angry.svg",
  "./vendor/flashcard/assets/p04/be_cau_burnt.svg",
  "./vendor/flashcard/assets/p04/be_cau_cry.svg",
  "./vendor/flashcard/assets/p04/be_cau_pilot.svg",
  "./vendor/flashcard/assets/p04/crosshair.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w01.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w02.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w03.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w04.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w05.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w06.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w07.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w08.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w09.svg",
  "./vendor/flashcard/assets/p04/heo/heo_un_w10.svg",
  "./vendor/flashcard/assets/p04/heo/shuttle_classic.svg",
  "./vendor/flashcard/assets/p04/heo/shuttle_mono_coral.svg",
  "./vendor/flashcard/assets/p04/heo/shuttle_mono_grape.svg",
  "./vendor/flashcard/assets/p04/heo/shuttle_mono_mint.svg",
  "./vendor/flashcard/assets/p04/heo/shuttle_mono_sky.svg",
  "./vendor/flashcard/assets/p04/heo/shuttle_rainbow.svg",
  "./vendor/flashcard/assets/p04/heo/shuttle_yexno.svg",
  "./vendor/flashcard/assets/p04/shuttle_bad.svg",
  "./vendor/flashcard/assets/p04/shuttle_good.svg",
  "./vendor/flashcard/assets/p04/shuttle_lv1.svg",
  "./vendor/flashcard/assets/p04/shuttle_lv2.svg",
  "./vendor/flashcard/assets/p04/shuttle_lv3.svg",
  "./vendor/flashcard/assets/p04/shuttle_lv4.svg",
  "./vendor/flashcard/assets/p04/shuttle_lv5.svg",
  "./vendor/flashcard/assets/p04/shuttle_lv6.svg",
  "./vendor/flashcard/assets/words/animals/bear.png",
  "./vendor/flashcard/assets/words/animals/bird.png",
  "./vendor/flashcard/assets/words/animals/cat.png",
  "./vendor/flashcard/assets/words/animals/dog.png",
  "./vendor/flashcard/assets/words/animals/sheep.png",
  "./vendor/flashcard/assets/words/food/banana.png",
  "./vendor/flashcard/assets/words/food/breakfast.png",
  "./vendor/flashcard/assets/words/food/champagne.png",
  "./vendor/flashcard/assets/words/food/lemon.png",
  "./vendor/flashcard/assets/words/food/lunch_box.png",
  "./vendor/flashcard/assets/words/food/potato.png",
  "./vendor/flashcard/assets/words/food/snack.png",
  "./vendor/flashcard/assets/words/food/steak.png",
  "./vendor/flashcard/assets/words/food/vegetable.png",
  "./vendor/flashcard/assets/words/manifest.json",
  "./vendor/flashcard/assets/words/nature/fire.png",
  "./vendor/flashcard/assets/words/nature/greenhouse.png",
  "./vendor/flashcard/assets/words/nature/lake.png",
  "./vendor/flashcard/assets/words/nature/mountain.png",
  "./vendor/flashcard/assets/words/nature/seed.png",
  "./vendor/flashcard/assets/words/nature/sky.png",
  "./vendor/flashcard/assets/words/sweets/chocolate_bar.png",
  "./vendor/flashcard/assets/words/sweets/sugar_cubes.png",
  "./vendor/flashcard/assets/words/water/anchor.png",
  "./vendor/flashcard/assets/words/water/boat.png",
  "./vendor/flashcard/assets/words/water/bottle.png",
  "./vendor/flashcard/assets/words/water/dock.png",
  "./vendor/flashcard/assets/words/water/pool.png",
  "./vendor/flashcard/assets/words/water/ship.png",
  "./vendor/flashcard/assets/words/water/umbrella.png",
  "./vendor/flashcard/assets/words/water/water.png",
  "./vendor/flashcard/card-flip.js",
  "./vendor/flashcard/mem-core.js",
  "./vendor/flashcard/picker.js",
  "./vendor/flashcard/tts.js",
  "./vendor/tailwind-browser.js"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pa-web-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Font Google: cache dần khi có mạng
  if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((r) => { c.put(req, r.clone()); return r; }).catch(() => hit))));
    return;
  }
  if (url.origin !== location.origin) return; // audio từ điển: để trình duyệt tự xử lý

  // Trang HTML: ưu tiên mạng (lấy bản mới), mất mạng thì dùng cache
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); return r; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  // Còn lại: cache trước
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
