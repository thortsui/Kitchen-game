# 模型處理腳本

從共用的 3D 模型庫取件、減面、壓縮，加上程式自製的模型，輸出到 `assets/models/`。

## 重跑

套件裝在專案外的資料夾（不要在專案裡留 `node_modules`）：

```
npm i --prefix <資料夾> @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions draco3dgltf meshoptimizer@0.22 sharp three@0.180.0 playwright-core
export MODTOOLS=<資料夾>
node tools/models/build.mjs            # 全部重做
node tools/models/build.mjs pan pot    # 只重做幾個；人物用 people
node tools/models/shot.mjs             # 用瀏覽器載入每個模型，產生 docs/模型總覽.png
node tools/models/shot.mjs --quad 輸出.jpg pan pot   # 四個角度檢查，紅線是 +X
```

可選的環境變數：`MODEL_LIB`（模型庫 glb 資料夾）、`ICE_DIR`（冰淇淋店專案）、`OUT_DIR`、`CHROME`（瀏覽器執行檔，預設用已安裝的 Chrome）。

## 檔案

- `recipes.mjs`：每個模型從哪裡來、留下哪些零件、尺寸、面數、節點、熟焦顏色。
- `handmade.mjs`：自製模型（碎、泥、起司、施工地面、骨架、防塵布、工具角）。
- `people.mjs`：複製冰淇淋店的客人和店員，做出戴主廚帽的 `chef`。
- `build.mjs`、`lib.mjs`：流程和工具。`preview.html`、`shot.mjs`：拍圖檢查。

## 使用

- 載入要用 `GLTFLoader` 加 `MeshoptDecoder`。單位公尺，原點在底部中心（`lamp` 在頂端），把手朝 +X，正面朝 +Z。
- 熟、焦：對 `manifest.json` 裡 `tint.cooked` 或 `tint.burnt` 列出的每個材質做 `material.color.setRGB(r, g, b)`（線性值，可能大於 1）；回到生的就設回 1, 1, 1。材質要先 `clone()`。
