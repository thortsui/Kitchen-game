// 改遊戲名稱：node tools/ui/name.mjs 新名稱 [主畫面短名]   （不給名稱就只檢查兩邊是否一致）
// 名稱只出現在 index.html 的 <title> 和 manifest.webmanifest；首頁大標題讀 <title>。
import fs from 'node:fs'; import path from 'node:path';
const R = path.resolve(import.meta.dirname, '../..'), H = R + '/index.html', M = R + '/manifest.webmanifest', [name, short = name] = process.argv.slice(2); let h = fs.readFileSync(H, 'utf8'), m = fs.readFileSync(M, 'utf8');
if (name) { const e = name.replace(/&/g, '&amp;').replace(/</g, '&lt;'); h = h.replace(/<title>.*?<\/title>/, () => `<title>${e}</title>`); m = m.replace(/"name": ".*?"/, () => `"name": ${JSON.stringify(name)}`).replace(/"short_name": ".*?"/, () => `"short_name": ${JSON.stringify(short)}`); fs.writeFileSync(H, h); fs.writeFileSync(M, m); }
const a = h.match(/<title>(.*?)<\/title>/)[1], b = JSON.parse(m).name; console.log('網頁：' + a, '主畫面：' + b); process.exit(a.replace(/&lt;/g, '<').replace(/&amp;/g, '&') === b ? 0 : 1);
