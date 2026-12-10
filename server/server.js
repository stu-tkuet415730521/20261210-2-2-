// 載入 Express 以提供靜態網頁與 HTTP 服務。
const express = require('express'); // 載入 Express 執行環境依賴。
// 載入 Node.js HTTP 模組以和 Socket.IO 共用同一個伺服器。
const http = require('http'); // 建立可掛載 Socket.IO 的 HTTP 伺服器。
// 載入 Socket.IO 以處理即時多人連線。
const { Server } = require('socket.io'); // 只使用 Socket.IO 作為即時通訊依賴。
// 讀取環境變數並設定基本常數。
const PORT = Number.parseInt(process.env.PORT || '3000', 10); // PORT 未設定時使用三千埠。
const TEACHER_KEY = process.env.TEACHER_KEY || ''; // 老師密碼只留在伺服器記憶體中。
const PUBLIC_DIR = require('path').join(__dirname, 'public'); // 指定靜態網頁資料夾。
const MAX_EVENT_BYTES = 4096; // 限制每個事件資料的 JSON 大小。
const WORLD_LIMIT = 100; // 限制玩家座標的合理世界範圍。
const MAX_NAME_LENGTH = 12; // 限制暱稱最多十二個 Unicode 字元。
const MAX_ROLE_ID = 39; // 角色編號限定為前端衣服帽子組合的有限範圍。
const MAX_COMPLETED_POINTS = 4; // 多人完成單位固定是四個打卡點。
const TICK_MS = 100; // 每零點一秒廣播一次玩家狀態。
// 解析允許的跨網域來源，空值時僅開放同源與本機開發來源。
const allowedOrigins = String(process.env.ALLOW_ORIGIN || '').split(',').map((item) => item.trim()).filter(Boolean); // 支援逗號分隔來源。
// 建立 Express 與共用 HTTP 伺服器。
const app = express(); // 建立網頁應用程式。
const httpServer = http.createServer(app); // 建立 HTTP 伺服器供 Express 與 Socket.IO 共用。
// 判斷來源是否符合目前的跨網域政策。
function isAllowedOrigin(origin) { // 集中管理 Express 與 Socket.IO 的來源規則。
  if (!origin) return true; // 非瀏覽器請求或同源無 Origin 時允許。
  if (allowedOrigins.length > 0) return allowedOrigins.includes(origin); // 設定 ALLOW_ORIGIN 後只允許列出的完整 URL。
  return /^https?:\/\/(localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin); // 未設定時開放本機開發來源。
} // 結束來源判斷函式。
// 以手動標頭提供與 Socket.IO 一致的 Express 跨網域行為，不加入其他套件。
app.use((req, res, next) => { // 為每個 HTTP 請求套用來源政策。
  const origin = req.headers.origin; // 讀取瀏覽器送來的來源。
  if (isAllowedOrigin(origin)) { // 僅對通過檢查的來源回覆 CORS 標頭。
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin); // 回覆精確來源，避免萬用星號。
    res.setHeader('Vary', 'Origin'); // 讓快取依來源分開保存。
    res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,OPTIONS'); // 只開放靜態讀取需要的方法。
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); // 允許必要的請求標頭。
  } // 結束通過來源的標頭設定。
  if (req.method === 'OPTIONS') return res.sendStatus(isAllowedOrigin(origin) ? 204 : 403); // 拒絕不合格的預檢請求。
  return next(); // 繼續處理一般請求。
}); // 結束 Express 來源中介層。
// 提供 public 資料夾內的所有前端檔案。
app.use(express.static(PUBLIC_DIR, { index: 'index.html' })); // 以 Express 提供靜態網頁。
// 建立 Socket.IO 並使用與 Express 完全相同的來源判斷。
const io = new Server(httpServer, { // 建立即時伺服器。
  cors: { origin: (origin, callback) => callback(null, isAllowedOrigin(origin)), methods: ['GET', 'POST'] }, // 套用允許來源。
  maxHttpBufferSize: 65536 // 限制 Socket.IO 單次傳輸大小，避免超大事件。
}); // 結束 Socket.IO 設定。
// 每位連線玩家只保留必要的公開遊戲資料。
const players = new Map(); // 以 socket id 作為內部索引，不公開給前端。
const ranks = new Map(); // 以 socket id 保存本局排行榜資料，斷線後完成資料可保留。
let roundId = 1; // 以記憶體中的編號辨識目前遊戲局。
let roundStartedAt = Date.now(); // 以伺服器時間記錄本局開始時間。
let completionSequence = 0; // 以遞增序號穩定記錄完成順序。
// 只接受普通物件並拒絕可能污染原型鏈的鍵。
function isSafeObject(value) { // 驗證事件資料的基本結構。
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false; // 拒絕 null、陣列與非物件。
  const prototype = Object.getPrototypeOf(value); // 讀取物件原型供安全檢查。
  if (prototype !== Object.prototype && prototype !== null) return false; // 拒絕自訂原型物件。
  return Object.keys(value).every((key) => !['__proto__', 'prototype', 'constructor'].includes(key)); // 拒絕危險鍵。
} // 結束普通物件檢查。
// 驗證事件資料的大小，並避免直接廣播未驗證物件。
function isSmallEnough(value) { // 限制事件資料的 JSON 編碼大小。
  try { return Buffer.byteLength(JSON.stringify(value), 'utf8') <= MAX_EVENT_BYTES; } catch (error) { return false; } // 無法序列化時拒絕。
} // 結束大小檢查。
// 驗證數字為有限值且位於指定範圍。
function isFiniteNumber(value, minimum, maximum) { // 統一檢查座標與面向。
  return typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= maximum; // 拒絕 NaN、無限大與超界數字。
} // 結束有限數字檢查。
// 以 Unicode code point 計算名稱長度，並拒絕控制字元。
function cleanName(value) { // 清理並驗證玩家暱稱。
  if (typeof value !== 'string') return null; // 暱稱必須是字串。
  const name = value.trim(); // 先移除頭尾空白。
  const characters = Array.from(name); // 以 Unicode 字元而非 UTF-16 單位計算。
  if (characters.length < 1 || characters.length > MAX_NAME_LENGTH) return null; // 檢查一至十二字。
  if ([...name].some((character) => /[\u0000-\u001f\u007f]/u.test(character))) return null; // 拒絕控制字元。
  return characters.join(''); // 回傳經過驗證的安全名稱。
} // 結束名稱清理。
// 僅允許有限整數角色編號。
function isValidRoleId(value) { // 驗證衣服帽子轉換後的角色編號。
  return Number.isInteger(value) && value >= 0 && value <= MAX_ROLE_ID; // 限制在零至三十九。
} // 結束角色編號檢查。
// 將新格式或相容格式轉成四個打卡點的內部進度。
function normalizeProgress(payload) { // 統一解析 completedPoints、completedStamps 與 stamps。
  const completedCandidates = []; // 保存所有收到的完成點數候選值。
  if (Object.prototype.hasOwnProperty.call(payload, 'completedPoints')) completedCandidates.push(payload.completedPoints); // 優先接受新格式完成點數。
  if (Object.prototype.hasOwnProperty.call(payload, 'completedStamps')) completedCandidates.push(payload.completedStamps); // 接受相容格式 completedStamps。
  if (Object.prototype.hasOwnProperty.call(payload, 'stamps')) { // 接受相容格式 stamps。
    if (Array.isArray(payload.stamps)) { // stamps 陣列以四個布林狀態表示。
      if (payload.stamps.length > MAX_COMPLETED_POINTS || payload.stamps.some((item) => typeof item !== 'boolean')) return null; // 陣列長度與元素都必須有效。
      completedCandidates.push(payload.stamps.filter(Boolean).length); // 將已完成布林狀態轉成點數。
    } else completedCandidates.push(payload.stamps); // 也接受相容格式的整數點數。
  } // 結束相容欄位解析。
  if (completedCandidates.length < 1) return null; // 沒有完成點數就拒絕進度事件。
  if (completedCandidates.some((value) => !Number.isInteger(value) || value < 0 || value > MAX_COMPLETED_POINTS)) return null; // 驗證完成點數必須介於零至四。
  if (!completedCandidates.every((value) => value === completedCandidates[0])) return null; // 多個別名同時存在時必須完全一致。
  const firstValue = payload.firstCorrectPoints; // 讀取第一次完成的打卡點數。
  if (!Number.isInteger(firstValue) || firstValue < 0 || firstValue > MAX_COMPLETED_POINTS || firstValue > completedCandidates[0]) return null; // 驗證第一次完成數範圍。
  return { completedPoints: completedCandidates[0], firstCorrectPoints: firstValue }; // 回傳伺服器內部統一格式。
} // 結束進度正規化函式。
// 建立不含 socket id 的公開排行榜資料。
function publicRank() { // 排序並複製排行榜欄位。
  const entries = [...ranks.values()].sort((a, b) => { // 先完成者依伺服器順序，其餘依打卡點進度排序。
    if (a.completed !== b.completed) return a.completed ? -1 : 1; // 已完成玩家排在前面。
    if (a.completed && b.completed) return a.completionSequence - b.completionSequence; // 完成者依伺服器記錄的順序排列。
    if (a.completedPoints !== b.completedPoints) return b.completedPoints - a.completedPoints; // 未完成者先比已完成打卡點數。
    return b.firstCorrectPoints - a.firstCorrectPoints; // 同點數時比第一次完成打卡點數。
  }); // 結束排序。
  return entries.map((entry, index) => ({ // 只輸出必要公開欄位。
    rank: index + 1, // 輸出名次。
    name: entry.name, // 輸出已驗證暱稱，不輸出 socket id。
    completedPoints: entry.completedPoints, // 輸出已完成打卡點數。
    firstCorrectPoints: entry.firstCorrectPoints, // 輸出第一次就完成的打卡點數。
    elapsedMs: entry.elapsedMs, // 未完成者為 null，完成者為伺服器計算用時。
    completedAt: entry.completedAt, // 未完成者為 null，完成者為伺服器時間的 ISO 字串。
    completed: entry.completed // 輸出是否已完成四個打卡點。
  })); // 結束排行榜安全資料映射。
} // 結束排行榜產生函式。
// 廣播排行榜與目前局號。
function broadcastRank() { // 只廣播自行建立的安全資料。
  io.emit('rank', { roundId, entries: publicRank() }); // 完成或進度改變時通知所有人。
} // 結束排行榜廣播。
// 建立或更新單一玩家在排行榜中的記錄。
function ensureRank(socketId, player) { // 確保已加入玩家有排行榜項目。
  if (!ranks.has(socketId)) ranks.set(socketId, { name: player.name, completedPoints: 0, firstCorrectPoints: 0, completed: false, elapsedMs: null, completedAt: null, completionSequence: null }); // 初始化本局進度。
  return ranks.get(socketId); // 回傳內部記錄供伺服器使用。
} // 結束排行榜記錄函式。
// 週期性廣播所有目前已加入玩家的位置與必要公開資料。
function broadcastState() { // 僅從已驗證 players 建立新的輸出物件。
  const state = [...players.values()].map((player) => ({ id: player.id, name: player.name, roleId: player.roleId, x: player.x, z: player.z, facing: player.facing })); // 不包含密碼或私密欄位。
  io.emit('state', { roundId, players: state }); // 廣播目前局的玩家狀態。
} // 結束狀態廣播。
// 處理 Socket.IO 新連線與事件。
io.on('connection', (socket) => { // 每一條連線都有獨立的驗證生命週期。
  socket.on('join', (payload) => { // 接收玩家加入事件。
    if (!isSafeObject(payload) || !isSmallEnough(payload)) return; // 拒絕不安全或過大的資料。
    const keys = Object.keys(payload); // 取得輸入欄位以限制資料結構。
    if (keys.some((key) => !['name', 'roleId'].includes(key))) return; // 拒絕額外與污染型欄位。
    if (players.has(socket.id)) return; // 同一連線只允許加入一次。
    const name = cleanName(payload.name); // 驗證並清理暱稱。
    if (!name || !isValidRoleId(payload.roleId)) return; // 名稱或角色不合格就拒絕加入。
    const player = { id: socket.id, name, roleId: payload.roleId, x: 0, z: 8.1, facing: 0, joinedAt: Date.now() }; // 只建立必要內部資料。
    players.set(socket.id, player); // 只保留已完成 join 驗證的玩家。
    ensureRank(socket.id, player); // 為本局排行榜建立進度。
    socket.emit('joined', { roundId }); // 回覆加入成功但不洩漏內部資料。
    broadcastRank(); // 新玩家加入後更新排行榜。
    broadcastState(); // 新玩家加入後立即更新位置狀態。
  }); // 結束 join 事件。
  socket.on('move', (payload) => { // 接收玩家移動事件。
    const player = players.get(socket.id); // 只讀取已加入玩家。
    if (!player || !isSafeObject(payload) || !isSmallEnough(payload)) return; // 未加入或資料不安全時拒絕。
    const keys = Object.keys(payload); // 取得移動資料鍵。
    if (keys.some((key) => !['x', 'z', 'facing'].includes(key))) return; // 拒絕額外資料。
    if (!isFiniteNumber(payload.x, -WORLD_LIMIT, WORLD_LIMIT) || !isFiniteNumber(payload.z, -WORLD_LIMIT, WORLD_LIMIT) || !isFiniteNumber(payload.facing, -Math.PI, Math.PI)) return; // 驗證座標與面向。
    player.x = payload.x; // 保存已驗證的 x 座標。
    player.z = payload.z; // 保存已驗證的 z 座標。
    player.facing = payload.facing; // 保存已驗證的面向弧度。
  }); // 結束 move 事件。
  socket.on('progress', (payload) => { // 接收玩家四個打卡點進度事件。
    const player = players.get(socket.id); // 只處理已加入玩家。
    if (!player || !isSafeObject(payload) || !isSmallEnough(payload)) return; // 拒絕未加入或不安全資料。
    const keys = Object.keys(payload); // 取得進度資料鍵。
    if (keys.some((key) => !['completedPoints', 'firstCorrectPoints', 'completedStamps', 'stamps'].includes(key))) return; // 僅允許新格式與指定相容欄位。
    const progress = normalizeProgress(payload); // 驗證並正規化四個打卡點進度。
    if (!progress) return; // 進度格式不合格就拒絕。
    const rank = ensureRank(socket.id, player); // 取得本局排行榜記錄。
    if (rank.completed && progress.completedPoints < MAX_COMPLETED_POINTS) return; // 完成後拒絕倒退進度。
    const oldCompletedPoints = rank.completedPoints; // 保存更新前的打卡點數。
    const oldFirstCorrectPoints = rank.firstCorrectPoints; // 保存更新前的第一次完成數。
    rank.completedPoints = Math.max(rank.completedPoints, progress.completedPoints); // 防止舊封包讓打卡點數倒退。
    rank.firstCorrectPoints = Math.max(rank.firstCorrectPoints, Math.min(progress.firstCorrectPoints, rank.completedPoints)); // 防止第一次完成數超過目前點數。
    if (rank.completedPoints === MAX_COMPLETED_POINTS && !rank.completed) { // 四個打卡點全部完成時只記錄一次。
      const completedAtMs = Date.now(); // 使用伺服器 Date.now() 記錄唯一完成時刻。
      rank.completed = true; // 標記本局四個打卡點完成。
      rank.completionSequence = ++completionSequence; // 使用伺服器順序記錄完成次序。
      rank.elapsedMs = Math.max(0, completedAtMs - roundStartedAt); // 使用伺服器時間計算本局用時。
      rank.completedAt = new Date(completedAtMs).toISOString(); // 使用同一個伺服器時間記錄完成時間。
    } // 結束四點完成條件。
    const changed = oldCompletedPoints !== rank.completedPoints || oldFirstCorrectPoints !== rank.firstCorrectPoints || rank.completed; // 判斷排行榜是否有變化。
    if (changed) broadcastRank(); // 有進度或完成變化時廣播排行榜。
  }); // 結束 progress 事件。
  socket.on('reset', (payload) => { // 接收老師開新局事件。
    if (!isSafeObject(payload) || !isSmallEnough(payload)) return; // 拒絕不安全或過大的 reset 資料。
    const keys = Object.keys(payload); // 取得 reset 欄位。
    if (keys.length !== 1 || keys[0] !== 'password') return; // 僅接受 password 欄位。
    if (!TEACHER_KEY || payload.password !== TEACHER_KEY) return; // 未設定或密碼不完全相等都拒絕。
    roundId += 1; // 增加新一局編號。
    roundStartedAt = Date.now(); // 以伺服器時間開始新一局。
    completionSequence = 0; // 重設新一局完成順序。
    ranks.clear(); // 清空本局排行榜與四點進度。
    for (const player of players.values()) { // 重置所有仍連線玩家的本局資料。
      player.x = 0; // 將玩家 x 位置重置到起點。
      player.z = 8.1; // 將玩家 z 位置重置到起點。
      player.facing = 0; // 將玩家面向重置。
      ensureRank(player.id, player); // 建立新局的空白進度。
    } // 結束玩家重置。
    io.emit('resetDone', { roundId }); // 通知前端重置成功，不輸出密碼。
    io.emit('roundState', { roundId, startedAt: roundStartedAt }); // 廣播新局狀態。
    broadcastRank(); // 廣播清空後的新排行榜。
    broadcastState(); // 廣播重置後的位置。
  }); // 結束 reset 事件。
  socket.on('disconnect', () => { // 清理離線連線資料。
    players.delete(socket.id); // 移除即時位置資料避免記憶體洩漏。
    const savedRank = ranks.get(socket.id); // 讀取斷線玩家的本局排行榜資料。
    if (!savedRank || !savedRank.completed) ranks.delete(socket.id); // 未完成資料不保留，完成排行榜資料可留到 reset。
  }); // 結束斷線處理，完成排行榜資料可依需求留到 reset。
}); // 結束 Socket.IO 連線處理。
// 以固定零點一秒頻率廣播狀態，並保存 interval 供關閉時清理。
const stateInterval = setInterval(broadcastState, TICK_MS); // 定時送出所有目前玩家位置。
// 啟動 HTTP 與 Socket.IO 共用伺服器。
httpServer.listen(PORT, () => { // 使用 PORT 環境變數或三千埠。
  console.log(`Island Town server listening on port ${PORT}`); // 不輸出老師密碼或私人資料。
}); // 結束啟動回呼。
// 進程結束時清除 interval 並關閉伺服器，避免背景資源遺留。
function closeServer() { // 集中處理正常關閉。
  clearInterval(stateInterval); // 清除零點一秒廣播計時器。
  httpServer.close(() => process.exit(0)); // 關閉 HTTP 與 Socket.IO 伺服器。
} // 結束正常關閉函式。
// 監聽常見的容器與終端停止訊號。
process.on('SIGTERM', closeServer); // 服務停止時執行清理。
process.on('SIGINT', closeServer); // Ctrl+C 時執行清理。
