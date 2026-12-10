# 島嶼小鎮漫遊：GitHub Pages 完整前端

這個資料夾是可直接發布的靜態前端，已包含實際可執行的本地 library，不依賴 GitHub Pages 同源的 Socket.IO，也不依賴 CDN。

## 前端檔案結構

```text
github-pages/
├─ index.html
├─ main.js
├─ ui.js
├─ libraries/
│  ├─ p5.min.js
│  ├─ three.module.js
│  └─ socket.io.min.js
└─ README.md
```

## 上傳到 GitHub Pages（重要）

1. 解壓縮本 ZIP。
2. 開啟其中的 `github-pages` 資料夾。
3. **將 `github-pages` 資料夾裡面的內容直接上傳到 GitHub Repository 根目錄；不要把 `github-pages` 資料夾本身當成 Repository 根目錄。**
4. Repository 根目錄必須直接看到：

   ```text
   index.html
   main.js
   ui.js
   libraries/
   ```

5. 到 GitHub：**Settings → Pages**。
6. 在 **Build and deployment** 選擇 **Deploy from a branch**。
7. 選擇上傳檔案所在的 branch（通常是 `main`）與資料夾 **`/ (root)`**，儲存後等待部署完成。
8. 使用 GitHub Pages 顯示的 HTTPS 網址開啟遊戲。

GitHub Pages 專案網站通常是：

```text
https://你的帳號.github.io/你的repository名稱/
```

### 絕對不能改成根路徑

HTML 必須使用：

```html
<script type="module" src="./main.js"></script>
```

不能使用：

```html
<script type="module" src="/main.js"></script>
```

`/main.js` 會指向網域根目錄，GitHub Pages 專案網站會因此找錯位置而出現 404。`main.js` 內的 `ui.js` 匯入也必須維持 `./ui.js`。

## 本地 library 載入方式

`index.html` 已使用以下相對路徑：

```html
<script type="importmap">{"imports":{"three":"./libraries/three.module.js"}}</script>
<script src="./libraries/p5.min.js"></script>
<script src="./libraries/socket.io.min.js"></script>
<script type="module" src="./main.js"></script>
```

- `p5.min.js`：提供 HUD、題目視窗、排行榜與輸入介面。
- `three.module.js`：提供 3D 島嶼、角色、相機、碰撞、太陽與陰影；importmap 將 `three` 指向本地檔案，所以 `main.js` 的 `import * as THREE from "three"` 可在 GitHub Pages 子路徑執行。
- `socket.io.min.js`：提供多人連線的瀏覽器 client。

這三個檔案都是實際公開版本內容，不是空檔案或 placeholder。部署時請連同 `libraries/` 整個資料夾一起上傳。

**不要使用以下寫法：**

```html
<script src="/socket.io/socket.io.js"></script>
```

也不要使用同源的 `io()` 來猜測 GitHub Pages 主機。此專案改由本地 `./libraries/socket.io.min.js` 載入 client，再由 `main.js` 連到固定伺服器。

## 固定多人伺服器

`main.js` 使用：

```js
const SERVER_URL = 'https://cfchen58.synology.me:3443';
```

因此學生只需部署 GitHub Pages 前端，不需要在瀏覽器端執行 Node.js。伺服器管理者必須讓固定網址可使用 HTTPS、Socket.IO WebSocket upgrade 或 HTTPS polling。

伺服器的 `ALLOW_ORIGIN` 必須加入實際 GitHub Pages 的 **Origin**，例如：

```bash
ALLOW_ORIGIN='https://你的帳號.github.io'
```

請注意：Origin 只包含 `https://`、網域與可能的埠號，**不包含** `/你的repository名稱/`，也不要多加最後的 `/`。例如專案網址雖然是 `https://teacher.github.io/island-town/`，ALLOW_ORIGIN 通常是：

```bash
ALLOW_ORIGIN='https://teacher.github.io'
```

若有多個允許來源，可用逗號分隔：

```bash
ALLOW_ORIGIN='https://teacher.github.io,http://localhost:5500'
```

請不要把伺服器管理密碼、私密金鑰或其他秘密資料放在這個前端資料夾、GitHub Repository 或任何公開檔案裡。

## 連線失敗時

如果固定伺服器無法連線，畫面會顯示清楚的多人連線失敗訊息，並切換到單機模式；遊戲仍可開始。常見原因包括：

- 固定伺服器沒有啟動。
- HTTPS 憑證失效或網域不符合憑證。
- 3443 埠或反向代理未開放 WebSocket / polling。
- 伺服器端 `ALLOW_ORIGIN` 尚未加入 GitHub Pages Origin。

## 保留的遊戲功能

- 開始遊戲前必須輸入玩家名字，不預填名字。
- 可選擇衣服與帽子；玩家名字顯示在玩家頭頂，NPC 不顯示名字。
- 6 位散步 NPC。
- WASD／方向鍵移動、滑鼠左鍵點地移動、滑鼠右鍵拖曳視角、滾輪縮放。
- 移動碰撞與可進入打卡點。
- 太陽東至西 30 秒週期、光線顏色變化與動態陰影。
- 橘子公園、彩虹市集、海島學校、海風碼頭四個打卡點；每站 4 題。
- 四站全部完成後，太陽移到正上方並爆炸。
- 多人 state、progress、rank、reset；伺服器每 100ms 廣播狀態。
