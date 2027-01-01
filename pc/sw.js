// Lưu sẵn ứng dụng để mở được ngay khi mất sóng hoặc sóng chập chờn.
// Khi mở, luôn dùng bản đã lưu trên máy trước (không chờ mạng). Khi tệp này đổi, trình duyệt tải ngầm trọn bộ bản mới; tải xong thì js/capnhat.js chọn lúc rảnh để tự chuyển, hoặc lần mở kế tiếp là bản mới.
// V: tên bản, tools/build.js đặt theo nội dung; chạy bản nhiều tệp thì tự tăng số này. SO: số bản, tools/build.js lấy ở js/capnhat.js.
const V = 'mocranh-b21d45f3b9', SO = 61, TILES = 'mocranh-nen-v1', SHARED = 'mocranh-nhan', MAX_TILES = 4000;
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png'];
const TILE_HOSTS = ['tile.openstreetmap.org', 'server.arcgisonline.com'];
// Máy chủ trang tĩnh có bộ nhớ đệm riêng: ít phút sau khi đưa bản mới lên, có nơi còn trả tệp của bản cũ. Vì vậy:
//   - tải trang bằng địa chỉ có kèm tên bản để không trúng bộ nhớ đệm; trang tải về không ghi đúng tên V thì bỏ lần tải này, lần hỏi sau trình duyệt tải lại;
//   - tệp sw.js lấy phải lại là của bản cũ hơn bản đang lưu (SO nhỏ hơn) thì không nhận, để máy không lùi về bản cũ rồi lại lên bản mới.
const BUILD = /^mocranh-[0-9a-f]{10}$/;
// Mỗi bản một kho. Mục 'dang' ghi số bản ngay khi bắt đầu tải; mục 'so' ghi số bản sau khi đã đủ tệp, js/capnhat.js đọc mục này để biết có bản mới
const soIn = async (k, m) => { const r = await (await caches.open(k)).match(m || 'so'); return r ? +(await r.text()) || 0 : -1; };
const others = async () => (await caches.keys()).filter(k => k !== V && BUILD.test(k));
async function load() {
  if (BUILD.test(V)) for (const k of await others()) if (await soIn(k) > SO) throw new Error(V + ' cũ hơn bản đang dùng');
  const c = await caches.open(V);
  try {
    await c.put('dang', new Response(String(SO)));
    const r = await fetch(new Request('./?ban=' + V, { cache: 'reload' })); if (!r.ok) throw new Error('máy chủ trả mã ' + r.status);
    const t = await r.text(), page = () => new Response(t, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }); if (BUILD.test(V) && !t.includes(V)) throw new Error('máy chủ chưa trả đúng bản ' + V);
    await c.addAll(FILES.filter(f => f !== './' && f !== 'index.html').map(f => new Request(f, { cache: 'reload' })));
    await c.put('index.html', page()); await c.put('./', page()); await c.put('so', new Response(String(SO)));          // trang là một tệp, hai địa chỉ: tải một lần
  } catch (err) { await caches.delete(V); throw err; }
}
// Kho để mở trang: bản mới nhất đã đủ tệp. sw.js mới có lúc phải chờ sw.js này làm xong việc dở (ô ảnh nền đang tải) mới được nhận việc; trong lúc chờ, tải lại trang vẫn ra bản mới
async function newest() { let k = V, n = SO; if (BUILD.test(V)) for (const x of await others()) { const m = await soIn(x); if (m >= n) { k = x; n = m; } } return caches.open(k); }
self.addEventListener('install', e => e.waitUntil(load().then(() => self.skipWaiting())));
// Dọn kho của các bản cũ. Kho của bản sau thì để yên: hai bản ra sát nhau, sw.js này có thể được nhận việc khi bản sau đã tải
async function tidy() { for (const k of await caches.keys()) if (k !== V && k !== TILES && k !== SHARED && !(BUILD.test(k) && BUILD.test(V) && await soIn(k, 'dang') > SO)) await caches.delete(k); }
self.addEventListener('activate', e => e.waitUntil(tidy().then(() => self.clients.claim())));
// Giữ lại các ô nền đã xem (tối đa MAX_TILES ô, bỏ ô cũ nhất) để mở lại được vùng đó khi mất sóng.
// Ô đã lưu quá OLD thì vẫn trả ngay, đồng thời hỏi máy chủ lấy ảnh mới cho lần xem sau, mỗi ô hỏi một lần trong một lượt chạy. Ngày lưu ghi ở X-Luc; ô tải kiểu thường (opaque) không ghi được ngày nên để nguyên
const OLD = 14 * 864e5, asked = new Set(); let puts = 0;
async function tile(req, e) {
  const c = await caches.open(TILES), hit = await c.match(req);
  if (hit) {
    if (hit.type !== 'opaque' && Date.now() - (+hit.headers.get('X-Luc') || 0) > OLD && navigator.onLine !== false && !asked.has(req.url)) { if (asked.size > 5000) asked.clear(); asked.add(req.url); try { e.waitUntil(pull(c, req).catch(() => {})); } catch (err) { /* lần xem sau */ } }
    return hit;
  }
  return pull(c, req);
}
async function pull(c, req) {
  const r = await fetch(req, { cache: 'no-cache' });
  if (r.ok) {
    const k = r.clone(); (k.type === 'opaque' ? Promise.resolve(k) : k.blob().then(b => new Response(b, { headers: { 'Content-Type': k.headers.get('Content-Type') || b.type || 'image/jpeg', 'X-Luc': String(Date.now()) } }))).then(x => c.put(req, x)).catch(() => {});
    if (++puts % 60 === 0) c.keys().then(ks => { for (let i = 0; i < ks.length - MAX_TILES; i++) c.delete(ks[i]); });
  }
  return r;
}
async function own(req, e) {
  const nav = req.mode === 'navigate', c = await (nav ? newest() : caches.open(V)), hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  if (nav && !await c.match('./')) try { e.waitUntil(load().catch(() => {})); } catch (err) { /* lần mở sau */ }          // kho mất tệp (máy dọn bộ nhớ): mở bằng mạng, đồng thời tải lại cho lần mất sóng sau
  try { return await fetch(req); }
  catch (err) { const home = nav && await c.match('./'); if (home) return home; throw err; }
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
  if (TILE_HOSTS.includes(u.hostname)) { e.respondWith(tile(e.request, e)); return; }
  if (u.origin === location.origin) e.respondWith(own(e.request, e));
});
