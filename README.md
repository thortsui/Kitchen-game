# 廚房大亂鬥

## 🎮 立即遊玩

### 👉 **[https://thortsui.github.io/Kitchen-game/](https://thortsui.github.io/Kitchen-game/)** 👈

手機或電腦用瀏覽器點開連結就能玩，不用安裝。

第一人稱的黏土風廚房遊戲：照客人點的餐切、拍、煎、煮、裝盤，賺錢把還在施工的廚房蓋好。工地裡的錘子、電鑽、電鋸、水泥也都能拿來做菜。可以單人，也可以最多 6 人連線合作。

## 本機執行

在這個資料夾執行 `python -m http.server 8080`，再打開 `http://localhost:8080/`。需要網路（three.js 和連線程式從 jsDelivr 載入）。

## 操作

| 動作 | 手機 | 電腦 |
|---|---|---|
| 走路 | 左下搖桿 | WASD |
| 轉視角 | 在畫面上滑動 | 按住滑鼠拖曳 |
| 互動（字會變成現在能做的事） | 右下大按鈕 | E 或空白鍵 |
| 丟（按住蓄力，放開丟出） | 丟 | F |
| 衝刺 | 衝刺 | Shift |

## 玩法

- 一次只能拿一樣東西，能做什麼看「手上的東西」和「對準的東西」。
- 刀切出來是碎，第二塊菜板、錘子拍出來是泥，不同料理要用不同的。
- 煮太久會焦，再不管會著火，要拿滅火器滅。
- 客人會一直等。髒盤可以洗，也可以摔碎，3 秒後自動補貨。
- 累計賺到 $500 蓋好排餐區、$1500 蓋好燉菜區，不扣錢。蓋好後，工地的工具搬到角落繼續能用。
- 連線時錢算給出餐的人，解鎖看全房間加起來的錢。

完整規則在 `docs/規格.md`，程式說明在 `docs/核心說明.md`、`docs/介面約定.md`。

## 檔案

| 位置 | 內容 |
|---|---|
| `js/` | 程式；數值都在 `config.js` |
| `assets/models/` | 模型，出處寫在 `manifest.json` |
| `assets/music/bgm.mp3` | 背景音樂，由 `tools/music/make_bgm.py` 產生 |
| `tools/` | 產生模型、圖示、音樂的腳本；改名用 `node tools/ui/name.mjs 新名稱` |
| `tests/` | 測試。核心：`node tests/layout.mjs`、`rules`、`sim`、`fuzz`、`net`；`ui_*` 和 `play_*` 需要 Playwright，先設 `PW` 為裝有 playwright-core 的資料夾 |

## 修改紀錄（由 Claude 協助修改）

- **2026-12-31**：第一版完成：10 種料理、火候與著火、兩區施工與 8 樣怪工具、單人與 6 人連線、教學、音效、長笛背景音樂。公開上線：https://thortsui.github.io/Kitchen-game/
