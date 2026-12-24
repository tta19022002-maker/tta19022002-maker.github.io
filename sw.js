// Lưu sẵn ứng dụng để mở được ngay khi mất sóng hoặc sóng chập chờn.
// Khi mở, luôn dùng bản đã lưu trên máy trước (không chờ mạng). Khi V đổi, trình duyệt tải ngầm trọn bộ bản mới
// và dùng từ lần mở kế tiếp. tools/build.js tự đặt V theo nội dung; chạy bản nhiều tệp thì tự tăng số này.
const V = 'mocranh-134a85644d', TILES = 'mocranh-nen-v1', SHARED = 'mocranh-nhan', MAX_TILES = 4000;
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png'];
const TILE_HOSTS = ['tile.openstreetmap.org', 'server.arcgisonline.com'];
// Máy chủ trang tĩnh có bộ nhớ đệm riêng: ít phút sau khi đưa bản mới lên, có nơi còn trả index.html của bản cũ. tools/build.js ghi số V vào index.html;
// trang tải về không chứa đúng số V thì bỏ lần tải này, lần mở sau trình duyệt tải lại. Không có bước này, máy có thể giữ bản cũ mà tưởng đã lên bản mới.
async function load() {
  const c = await caches.open(V);
  try {
    await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
    if (/-[0-9a-f]{10}$/.test(V)) for (const f of ['./', 'index.html']) if (!(await (await c.match(f)).text()).includes(V)) throw new Error('máy chủ chưa trả đúng bản ' + V);
  } catch (err) { await caches.delete(V); throw err; }
}
self.addEventListener('install', e => e.waitUntil(load().then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== TILES && k !== SHARED).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Giữ lại các ô nền đã xem (tối đa MAX_TILES ô, bỏ ô cũ nhất) để mở lại được vùng đó khi mất sóng.
let puts = 0;
async function tile(req) {
  const c = await caches.open(TILES), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) {
    c.put(req, r.clone()).catch(() => {});
    if (++puts % 60 === 0) c.keys().then(ks => { for (let i = 0; i < ks.length - MAX_TILES; i++) c.delete(ks[i]); });
  }
  return r;
}
async function own(req) {
  const c = await caches.open(V), hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try { return await fetch(req); }
  catch (err) { const home = req.mode === 'navigate' && await c.match('./'); if (home) return home; throw err; }
}
// Tệp chia sẻ từ Zalo, trình quản lý tệp… (share_target trong manifest): cất tạm rồi mở ứng dụng, js/extra.js đọc tiếp.
async function receive(req) {
  let n = 0;
  try {
    const fd = await req.formData(), c = await caches.open(SHARED);
    for (const k of await c.keys()) await c.delete(k);
    for (const f of fd.getAll('tep')) if (f && f.size && n < 20) await c.put('./_nhan/' + n++, new Response(f, { headers: { 'X-Ten': encodeURIComponent(f.name || 'tep') } }));
  } catch (err) { /* mở ứng dụng và báo không nhận được */ }
  return Response.redirect('./?nhan=' + n, 303);
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.origin === location.origin && u.searchParams.has('nhan')) { e.respondWith(receive(e.request)); return; }
  if (e.request.method !== 'GET') return;
  if (TILE_HOSTS.includes(u.hostname)) { e.respondWith(tile(e.request)); return; }
  if (u.origin === location.origin) e.respondWith(own(e.request));
});
