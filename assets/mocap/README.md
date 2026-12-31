# Mocap Assets (Mixamo / DeepMotion GLB & BVH)

你可以把從 **DeepMotion**（用 `sample/zozOWOUQiVU.mp4` 轉出）或 **Mixamo** 匯出的 `.glb` / `.bvh` 檔案直接拖放到遊戲畫面測試；若想讓 GitHub Pages 線上版自動載入，請把檔案放到這個資料夾並建立 `manifest.json`：

```json
{
  "model": "player.glb",
  "shot": "curry_jumpshot.glb",
  "dribble": "dribble.glb",
  "releaseRatio": 0.58
}
```

- `model`（選填）：標準人形 `.glb` 角色（例如 Mixamo / Ready Player Me）。若只放 `.bvh` 動捕檔，程式會自動生成關節人形直接播放。
- `shot`（選填）：投籃動捕 `.glb` 或 `.bvh`（例如 DeepMotion 轉出的 Curry 跳投）。
- `dribble`（選填）：運球／移動動捕 `.glb` 或 `.bvh`。
- `releaseRatio`（選填）：`0.15`–`0.92`，指定籃球離開手掌的動畫進度比例（預設 `0.58`）。
