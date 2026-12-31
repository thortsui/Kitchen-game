// 重做徽章、App 圖示、首頁背景：PW=<裝有 playwright-core 的資料夾> node tools/ui/art.mjs [badge] [scene]
// 圖都是用 assets/models/ 的模型在瀏覽器拍出來合成的；three.js 從 jsDelivr 下載，和遊戲同一版。OUT 可以改輸出資料夾。
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const ROOT = path.resolve(import.meta.dirname, '../..'), OUT = process.env.OUT || ROOT + '/icons', { chromium } = createRequire(path.resolve(process.env.PW || '.', 'x.js'))('playwright-core'), want = process.argv.slice(2), on = k => !want.length || want.includes(k);
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); fs.readFile(ROOT + (u === '/' ? '/tools/ui/art.html' : u), (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': { html: 'text/html', json: 'application/json' }[u === '/' ? 'html' : u.split('.').pop()] || 'application/octet-stream' }); r.end(e ? '' : b); }); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }), p = await b.newPage(); p.on('pageerror', e => console.log('錯誤', e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/`); await p.waitForFunction('window.ready', null, { timeout: 60000 }); fs.mkdirSync(OUT, { recursive: true });
const save = (n, u) => { const d = Buffer.from(u.split(',')[1], 'base64'); fs.writeFileSync(path.join(OUT, n), d); console.log(n, Math.round(d.length / 1024) + ' KB'); };
if (on('badge')) for (const [n, u] of Object.entries(await p.evaluate(() => badge()))) save(n, u);
if (on('scene')) { save('home-wide.webp', await p.evaluate(() => scene(1600, 900))); save('home-tall.webp', await p.evaluate(() => scene(900, 1600, { cam: [0, 1.7, 6.6], at: [0, 1.5, 0], fov: 23.5 }))); }
await b.close(); srv.close();
