# 島嶼小鎮漫遊：Node.js 多人伺服器

這個資料夾是保留的 Node.js 後端。伺服器只使用 `express` 與 `socket.io`，不使用資料庫；玩家、進度與排行榜只存在記憶體。

## 檔案

```text
server/
├─ server.js
├─ package.json
└─ README.md
```

## 安裝與啟動

在 `server` 資料夾執行：

```bash
npm install
npm start
```

預設監聽：

```text
http://localhost:3000
```

`package.json` 的 dependencies 只有：

- `express`
- `socket.io`

## 環境變數

```bash
PORT=3000
ALLOW_ORIGIN=https://你的帳號.github.io
TEACHER_KEY=請只在伺服器環境設定
npm start
```

Linux / macOS：

```bash
PORT=3000 ALLOW_ORIGIN='https://teacher.github.io' TEACHER_KEY='請在伺服器設定' npm start
```

Windows PowerShell：

```powershell
$env:PORT="3000"
$env:ALLOW_ORIGIN="https://teacher.github.io"
$env:TEACHER_KEY="請在伺服器設定"
npm start
```

`ALLOW_ORIGIN` 可用逗號分隔多個完整 Origin，例如：

```bash
ALLOW_ORIGIN='https://teacher.github.io,http://localhost:5500'
```

GitHub Pages 專案網址即使包含 `/repository名稱/`，瀏覽器 Origin 通常仍只有：

```text
https://teacher.github.io
```

伺服器對外使用 `https://cfchen58.synology.me:3443` 時，請由反向代理或主機網路將 HTTPS/WSS 流量正確轉送到 Node.js 的 PORT，並確保憑證有效、WebSocket upgrade 可用。

## Socket.IO 事件

- `join`：玩家送出已驗證的暱稱與角色編號。
- `move`：玩家送出 `x`、`z`、`facing`；伺服器檢查範圍後保存。
- `state`：伺服器每 100ms 廣播目前玩家位置、名字、角色與面向。
- `progress`：玩家送出 `completedPoints` 與 `firstCorrectPoints`，範圍都是 0～4。
- `rank`：排行榜有變化時廣播。
- `reset`：只有提供伺服器環境設定的管理密碼才可清空並開始新一局。

四個打卡點全部完成（`completedPoints === 4`）時，伺服器以 `Date.now()` 記錄完成時間、完成順序與本局用時。排行榜不寫入磁碟，重啟伺服器或 reset 後會清除。

## 安全驗證

`server.js` 會驗證：

- 暱稱必須是 1～12 個 Unicode 字元，並拒絕控制字元。
- 角色編號、座標、面向與四站進度必須在允許範圍。
- 事件 payload 必須是安全普通物件、限制欄位與大小。
- `progress` 不可讓已記錄的進度倒退。
- 管理 reset 必須完全符合伺服器端設定的密碼。
- 前端不會取得管理密碼。

## 可選的內建靜態頁面

為了保留 `server.js` 的 `express.static(__dirname/public)` 功能，伺服器包另外包含 `public/` 前端副本與本地 library。若直接在伺服器包執行 `npm start`，Express 會提供這份網頁；學生部署 GitHub Pages 時，請優先使用同層的 `github-pages/` 資料夾內容。
