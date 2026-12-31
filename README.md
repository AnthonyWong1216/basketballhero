# 山邊球場｜3D / VR

以 `background/` 的四張照片為參考，用 WebGL 建出四個相鄰的籃球場、雙面籃架、圍網、樹木及遠景。不需要安裝套件或連接 CDN。球場採 28 × 15 米作為建模基準，不代表現場實測。場地以外的配置和未拍到的部分是近似建模，並非攝影測量或 360° 全景拼接。

## 直接預覽

用 Chrome 或 Edge 開啟 `index.html`。

- **環看全場**：拖曳旋轉，滾輪或雙指縮放。
- **走進球場**：拖曳看四周，用 WASD、方向鍵或螢幕箭頭移動。
- **操控 Yip**：斜後方第三人稱，用 WASD、方向鍵或螢幕箭頭移動並自動運球。按住滑鼠右鍵（觸控用「按住投籃」）停步、屈膝和舉球；放開後伸臂出手、壓腕及落地。以放開時的直條判定，**70–80%** 會命中；過早、過晚都顯示紅色並投偏。此練習模式會自動瞄準固定籃框，球投出後會自動撿回。人體使用 MakeHuman，運球使用 CMU 動作捕捉，投籃使用獨立關鍵姿勢；不是 Yip 本人的掃描。練習模式不在 VR 內運行。
- **原始照片**：僅在以 `file:` 開啟且保有 `background/` 照片的本機版本顯示，不會上傳到公開版本。
- **球員換裝**：在 Yip 練習模式展開選單，可切換整套造型或分開搭配衣褲。Yip 2 預設色可自訂，也可選擇本機 `charater/yip2.jpg` 並點照片取色；圖片只在瀏覽器處理，不會上傳。投籃條 1 秒到頂，放手命中區間為 0.70–0.80 秒。

## GitHub Pages

- [線上遊玩](https://anthonywong1216.github.io/basketballhero/)
- 靜態 HTML、JavaScript 與 WebGL，從 `main` 分支根目錄部署，無需建置或後端。資產授權見 [THIRD_PARTY.md](THIRD_PARTY.md)。

## 使用 VR 頭盔

把整個資料夾部署到靜態 HTTPS 網站，再用支援沉浸式 WebXR 的頭盔瀏覽器打開並按 **進入 VR**。頭盔可轉頭和使用實體空間追蹤；這版沒有 VR 手把移動。

若支援 WebXR 的電腦瀏覽器和頭盔連在同一台電腦，可在 PowerShell 執行：

```powershell
Set-Location 'C:\Users\kfpsp\mycode\basketballhero'
py -3 -m http.server 8000 --bind 127.0.0.1
```

然後在該電腦的瀏覽器打開 `http://localhost:8000/`。獨立頭盔需要可從頭盔連線的 HTTPS 網址，不能用電腦的 `localhost`。