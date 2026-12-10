/*
 * ui.js
 * p5.js 實例模式 HUD、提示、太陽資訊、四地點 4×4 題庫、滑鼠／鍵盤作答，
 * 以及答題狀態管理。three.js 場景透過 initUI 傳入的資料介面使用，不循環 import。
 */
let p5Instance;
let activeQuiz = null;
let sceneAccess = null;
let movementLockHandler = () => {};
let stampCompleteHandler = () => {};
let allStampsCompleteHandler = () => {};
let allStampsCompleteNotified = false;
let gameStartHandler = () => {};
let setupScreen = null;
let progressHandler = () => {};
let multiplayerStatus = "單機模式";
let leaderboardEntries = [];
let multiplayerRoundId = 1;
let localCompletedPoints = 0;
let localFirstCorrectPoints = 0;
const QUIZ_REOPEN_DELAY_MS = 1400;
export const questionBanks = {
  park: [
    { prompt: "植物的根最主要的功能是什麼？", choices: ["吸收水分和礦物質", "製造陽光", "讓土壤變硬", "發出聲音"], answer: 0 },
    { prompt: "下列哪一種土壤通常最適合多數植物生長？", choices: ["完全沒有空氣的土壤", "含有腐植質且排水良好的土壤", "全是塑膠的土壤", "永遠泡在水中的土壤"], answer: 1 },
    { prompt: "植物進行光合作用時，主要利用哪一種能量？", choices: ["月光能量", "風的能量", "陽光能量", "聲音能量"], answer: 2 },
    { prompt: "把落葉分解成養分，對土壤有幫助的生物常見的是什麼？", choices: ["蚯蚓和微生物", "玻璃珠", "橡皮擦", "金屬螺絲"], answer: 0 }
  ],
  market: [
    { prompt: "一本筆記本 35 元，買 2 本要付多少元？", choices: ["50 元", "60 元", "70 元", "75 元"], answer: 2 },
    { prompt: "原價 80 元的帽子打八折，折扣後是多少元？", choices: ["64 元", "68 元", "72 元", "76 元"], answer: 0 },
    { prompt: "小安付 200 元買 128 元的商品，應找回多少元？", choices: ["62 元", "72 元", "82 元", "92 元"], answer: 1 },
    { prompt: "一盒彩筆有 12 枝，每枝 6 元，買一盒共要多少元？", choices: ["60 元", "66 元", "72 元", "78 元"], answer: 2 }
  ],
  school: [
    { prompt: "下列哪一句的主詞是「小鳥」？", choices: ["小鳥在樹上唱歌。", "我們喜歡海邊。", "海邊的孩子很開心。", "我把風景畫下來。"], answer: 0 },
    { prompt: "「不但……而且……」最適合用來表示什麼關係？", choices: ["轉折", "遞進", "假設", "選擇"], answer: 1 },
    { prompt: "下列哪一個詞語最適合形容做事很有耐心？", choices: ["半途而廢", "井然有序", "持之以恆", "狼吞虎嚥"], answer: 2 },
    { prompt: "「海風吹過，浪花在陽光下閃耀。」這句話主要描寫什麼？", choices: ["海邊的景色", "市場的價格", "學校的課程", "植物的根部"], answer: 0 }
  ],
  harbor: [
    { prompt: "空氣有重量嗎？", choices: ["有，空氣也是物質", "沒有，空氣什麼都不是", "只有晚上才有", "只有在水裡才有"], answer: 0 },
    { prompt: "風吹動旗子，表示空氣正在怎麼樣？", choices: ["凝固", "流動", "消失", "變成土壤"], answer: 1 },
    { prompt: "晴朗白天時，靠近地面的空氣受熱上升，較冷的空氣會怎麼樣？", choices: ["下降補位", "立刻消失", "變成岩石", "停止流動"], answer: 0 },
    { prompt: "氣象預報中的降雨機率，主要是在說什麼？", choices: ["雨滴的顏色", "某地某時段下雨的可能性", "雲的重量", "風的音量"], answer: 1 }
  ]
};


export function openQuiz(marker) {
  marker.quizOpen = true;
  activeQuiz = { marker, questionIndex: 0, answered: false, selectedIndex: -1, feedback: "", attempts: 0, questionCorrect: false, questionCounted: false, stationFirstTry: true };
  sceneAccess?.clearTarget();
  movementLockHandler(true);
}

function closeQuiz() {
  if (!activeQuiz) return;
  const marker = activeQuiz.marker;
  marker.quizOpen = false;
  marker.quizCooldownUntil = performance.now() + QUIZ_REOPEN_DELAY_MS;
  marker.waitForExit = true;
  activeQuiz = null;
  sceneAccess?.clearTarget();
  movementLockHandler(false);
}

function answerQuiz(choiceIndex) {
  if (!activeQuiz || activeQuiz.answered) return;
  const question = questionBanks[activeQuiz.marker.spot.id][activeQuiz.questionIndex];
  activeQuiz.attempts += 1;
  activeQuiz.selectedIndex = choiceIndex;
  activeQuiz.answered = true;
  activeQuiz.questionCorrect = choiceIndex === question.answer;
  if (!activeQuiz.questionCorrect) activeQuiz.stationFirstTry = false;
  if (activeQuiz.questionCorrect && !activeQuiz.questionCounted) activeQuiz.questionCounted = true;
  activeQuiz.feedback = choiceIndex === question.answer ? "答對了！做得很好。" : "答錯了，可以再試一次，或繼續下一題。";
}

function retryQuizQuestion() {
  if (!activeQuiz) return;
  activeQuiz.answered = false;
  activeQuiz.selectedIndex = -1;
  activeQuiz.feedback = "";
}

function nextQuizQuestion() {
  if (!activeQuiz || !activeQuiz.answered) return;
  const marker = activeQuiz.marker;
  if (activeQuiz.questionIndex >= questionBanks[marker.spot.id].length - 1) {
    marker.collected = true;
    localCompletedPoints = Math.min(localCompletedPoints + 1, 4);
    if (activeQuiz.stationFirstTry) localFirstCorrectPoints = Math.min(localFirstCorrectPoints + 1, 4);
    progressHandler({ completedPoints: localCompletedPoints, firstCorrectPoints: localFirstCorrectPoints });
    activeQuiz.completed = true;
    stampCompleteHandler(marker);
    const markers = sceneAccess?.getState?.().stampMarkers || [];
    if (!allStampsCompleteNotified && markers.length > 0 && markers.every((candidate) => candidate.collected)) {
      allStampsCompleteNotified = true;
      allStampsCompleteHandler();
    }
    activeQuiz.feedback = `${marker.spot.name}已完成 4 題，成功集章！`;
    return;
  }
  activeQuiz.questionIndex += 1;
  activeQuiz.answered = false;
  activeQuiz.selectedIndex = -1;
  activeQuiz.feedback = "";
  activeQuiz.attempts = 0;
  activeQuiz.questionCorrect = false;
  activeQuiz.questionCounted = false;
}

function getQuizLayout(p) {
  const width = Math.min(720, p.width - 28);
  const x = (p.width - width) / 2;
  const y = Math.max(16, (p.height - 570) / 2);
  const optionW = width - 44;
  return { x, y, width, optionW, optionX: x + 22 };
}

function getQuizOptionAt(p, mouseX, mouseY) {
  if (!activeQuiz || activeQuiz.completed) return -1;
  const layout = getQuizLayout(p);
  const optionTop = layout.y + 238;
  for (let i = 0; i < 4; i += 1) {
    const oy = optionTop + i * 54;
    if (mouseX >= layout.optionX && mouseX <= layout.optionX + layout.optionW && mouseY >= oy && mouseY <= oy + 43) return i;
  }
  return -1;
}

function handleQuizClick(p, mouseX, mouseY) {
  if (!activeQuiz) return false;
  const layout = getQuizLayout(p);
  if (mouseX >= layout.x + layout.width - 112 && mouseX <= layout.x + layout.width - 22 && mouseY >= layout.y + 14 && mouseY <= layout.y + 52) {
    closeQuiz();
    return true;
  }
  if (activeQuiz.completed) {
    if (mouseX >= layout.x + layout.width - 154 && mouseX <= layout.x + layout.width - 22 && mouseY >= layout.y + 500 && mouseY <= layout.y + 548) closeQuiz();
    return true;
  }
  if (!activeQuiz.answered) {
    const optionIndex = getQuizOptionAt(p, mouseX, mouseY);
    if (optionIndex >= 0) {
      answerQuiz(optionIndex);
    } else if (mouseX >= layout.x + layout.width - 154 && mouseX <= layout.x + layout.width - 22 && mouseY >= layout.y + 500 && mouseY <= layout.y + 548) {
      closeQuiz();
    }
    return true;
  }
  if (mouseX >= layout.x + 22 && mouseX <= layout.x + 166 && mouseY >= layout.y + 500 && mouseY <= layout.y + 548) {
    if (activeQuiz.selectedIndex !== questionBanks[activeQuiz.marker.spot.id][activeQuiz.questionIndex].answer) retryQuizQuestion();
    return true;
  }
  if (mouseX >= layout.x + layout.width - 176 && mouseX <= layout.x + layout.width - 22 && mouseY >= layout.y + 500 && mouseY <= layout.y + 548) {
    nextQuizQuestion();
    return true;
  }
  return true;
}



const shirtChoices = [
  { value: "sunset-orange", label: "夕陽橘", color: "#ef7655" },
  { value: "ocean-blue", label: "海洋藍", color: "#5c91d5" },
  { value: "leaf-green", label: "葉子綠", color: "#5fa866" },
  { value: "berry-pink", label: "莓果粉", color: "#d95362" },
  { value: "lemon-yellow", label: "檸檬黃", color: "#f3c653" }
];
const hatChoices = [
  { value: "none", label: "不戴帽子", color: "#d8e1e5" },
  { value: "cap-red", label: "紅色棒球帽", color: "#d95362" },
  { value: "beanie-purple", label: "紫色毛帽", color: "#9366c2" },
  { value: "sun-yellow", label: "黃色遮陽帽", color: "#f3c653" },
  { value: "bucket-green", label: "綠色漁夫帽", color: "#5fa866" },
  { value: "sailor-blue", label: "藍色水手帽", color: "#5c91d5" }
];

function createSettingsScreen(onStart) {
  const style = document.createElement("style");
  style.id = "island-character-setup-style";
  style.textContent = `
    .character-setup { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; padding: 18px; background: rgba(30, 69, 83, .48); font-family: "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif; }
    .character-setup[hidden] { display: none; }
    .character-setup-card { width: min(680px, 100%); max-height: calc(100vh - 36px); overflow: auto; padding: 28px; border: 4px solid rgba(255,255,255,.8); border-radius: 28px; background: linear-gradient(145deg, #fffaf0, #eef8ef); box-shadow: 0 22px 70px rgba(24, 50, 63, .34); color: #27354a; }
    .character-setup h1 { margin: 0 0 7px; font-size: clamp(25px, 5vw, 37px); }
    .character-setup .setup-lead { margin: 0 0 19px; color: #536878; line-height: 1.6; }
    .character-setup fieldset { margin: 16px 0 0; padding: 0; border: 0; }
    .character-setup legend { margin-bottom: 9px; font-weight: 800; font-size: 17px; }
    .character-name { width: 100%; padding: 12px 14px; border: 2px solid #b7d7d3; border-radius: 13px; background: #fff; color: #27354a; font-size: 16px; outline: none; }
    .character-name:focus { border-color: #4ea9b7; box-shadow: 0 0 0 4px rgba(78,169,183,.18); }
    .choice-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); gap: 9px; }
    .choice-button { min-height: 70px; padding: 9px 6px; border: 2px solid #d7e2df; border-radius: 14px; background: #fff; color: #27354a; cursor: pointer; font: inherit; transition: transform .15s, border-color .15s, box-shadow .15s; }
    .choice-button:hover { transform: translateY(-2px); border-color: #78bfc5; }
    .choice-button[aria-pressed="true"] { border-color: #ef7655; box-shadow: 0 0 0 3px rgba(239,118,85,.18); background: #fff8e9; }
    .choice-swatch { display: block; width: 30px; height: 30px; margin: 0 auto 5px; border-radius: 50%; border: 2px solid rgba(39,53,74,.2); }
    .choice-button small { display: block; line-height: 1.25; }
    .setup-error { min-height: 22px; margin: 12px 0 0; color: #b63b3b; font-weight: 700; }
    .start-game-button { width: 100%; margin-top: 5px; padding: 14px 18px; border: 0; border-radius: 15px; background: #4eaa8f; color: #fff; cursor: pointer; font: inherit; font-size: 18px; font-weight: 800; box-shadow: 0 7px 0 #37806c; }
    .start-game-button:hover { background: #429b82; }
    .start-game-button:active { transform: translateY(3px); box-shadow: 0 4px 0 #37806c; }
    @media (max-width: 480px) { .character-setup-card { padding: 21px 17px; border-radius: 21px; } .choice-grid { grid-template-columns: repeat(3, 1fr); } .choice-button { min-height: 66px; font-size: 12px; } }
  `;
  document.head.appendChild(style);

  setupScreen = document.createElement("section");
  setupScreen.className = "character-setup";
  setupScreen.setAttribute("aria-label", "角色設定與開始遊戲");
  const card = document.createElement("div");
  card.className = "character-setup-card";
  setupScreen.appendChild(card);

  const title = document.createElement("h1");
  title.textContent = "🏝️ 準備開始島嶼漫遊";
  card.appendChild(title);
  const lead = document.createElement("p");
  lead.className = "setup-lead";
  lead.textContent = "先設定你的旅人外觀，按下開始後就能在小鎮自由探索、散步與挑戰題目。";
  card.appendChild(lead);

  const nameField = document.createElement("fieldset");
  const nameLegend = document.createElement("legend");
  nameLegend.textContent = "旅人名字";
  nameField.appendChild(nameLegend);
  const nameInput = document.createElement("input");
  nameInput.className = "character-name";
  nameInput.type = "text";
  nameInput.value = "";
  nameInput.maxLength = 12;
  nameInput.minLength = 1;
  nameInput.required = true;
  nameInput.placeholder = "請輸入 1～12 個字";
  nameInput.setAttribute("aria-label", "旅人名字");
  nameField.appendChild(nameInput);
  card.appendChild(nameField);

  const selected = { shirt: shirtChoices[0].value, hat: hatChoices[0].value };
  const addChoiceField = (legendText, choices, key) => {
    const field = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = legendText;
    field.appendChild(legend);
    const grid = document.createElement("div");
    grid.className = "choice-grid";
    choices.forEach((choice) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "choice-button";
      button.setAttribute("aria-pressed", String(choice.value === selected[key]));
      button.setAttribute("aria-label", choice.label);
      const swatch = document.createElement("span");
      swatch.className = "choice-swatch";
      swatch.style.background = choice.color;
      button.appendChild(swatch);
      const label = document.createElement("small");
      label.textContent = choice.label;
      button.appendChild(label);
      button.addEventListener("click", () => {
        selected[key] = choice.value;
        grid.querySelectorAll(".choice-button").forEach((candidate) => {
          candidate.setAttribute("aria-pressed", String(candidate === button));
        });
      });
      grid.appendChild(button);
    });
    field.appendChild(grid);
    card.appendChild(field);
  };
  addChoiceField("衣服顏色", shirtChoices, "shirt");
  addChoiceField("帽子款式", hatChoices, "hat");

  const error = document.createElement("div");
  error.className = "setup-error";
  error.setAttribute("role", "status");
  card.appendChild(error);
  const startButton = document.createElement("button");
  startButton.type = "button";
  startButton.className = "start-game-button";
  startButton.textContent = "開始遊戲，出發！";
  startButton.addEventListener("click", () => {
    const trimmedName = nameInput.value.trim();
    const nameCharacters = Array.from(trimmedName);
    if (nameCharacters.length < 1) {
      error.textContent = "請先輸入 1～12 個字的名字，才能開始遊戲。";
      nameInput.focus();
      return;
    }
    if (nameCharacters.length > 12) {
      error.textContent = "名字限制為 1～12 個字，請重新輸入。";
      nameInput.focus();
      return;
    }
    const name = nameCharacters.join("");
    error.textContent = "";
    const shirtIndex = shirtChoices.findIndex((choice) => choice.value === selected.shirt);
    const hatIndex = hatChoices.findIndex((choice) => choice.value === selected.hat);
    const roleId = Math.max(0, Math.min(39, shirtIndex * 8 + hatIndex));
    onStart({ name, shirt: selected.shirt, hat: selected.hat, roleId });
    setupScreen.hidden = true;
    setupScreen.remove();
    document.getElementById("island-character-setup-style")?.remove();
  });
  card.appendChild(startButton);
  document.body.appendChild(setupScreen);
}

function drawHud(p, now) {
  const state = sceneAccess?.getState();
  if (!state) return;
  const { stampMarkers, player, targetPoint } = state;
  p.clear();
  const collected = stampMarkers.filter((marker) => marker.collected).length;
  const margin = Math.max(16, Math.min(30, p.width * 0.03));
  const panelW = Math.min(330, p.width - margin * 2);
  const panelH = 188;
  p.noStroke();
  p.fill(255, 250, 240, 232);
  p.rect(margin, margin, panelW, panelH, 18);
  p.fill(39, 53, 74);
  p.textAlign(p.LEFT, p.TOP);
  p.textStyle(p.BOLD);
  p.textSize(20);
  p.text("🏝️ 島嶼小鎮漫遊", margin + 18, margin + 16);
  p.textStyle(p.NORMAL);
  p.textSize(13);
  p.fill(75, 92, 111);
  p.text("p5.js HUD × three.js 低多邊形小鎮", margin + 18, margin + 47);
  p.fill(39, 53, 74);
  p.textSize(13);
  p.text(state.playerName ? `旅人：${state.playerName}` : "旅人：未設定", margin + 18, margin + 68);
  p.fill(239, 118, 85);
  p.rect(margin + 18, margin + 91, 112, 31, 15);
  p.fill(255);
  p.textAlign(p.CENTER, p.CENTER);
  p.textSize(14);
  p.text(`集章 ${collected} / ${stampMarkers.length}`, margin + 74, margin + 106);
  p.textAlign(p.LEFT, p.TOP);
  p.fill(39, 53, 74);
  p.textSize(12);
  p.text("WASD／方向鍵移動　｜　點擊地面自動前往", margin + 18, margin + 130);
  p.text("滾輪縮放　｜　走近集章點開啟四題挑戰", margin + 18, margin + 148);
  p.fill(multiplayerStatus === "已連線" ? 54 : 180, multiplayerStatus === "已連線" ? 150 : 80, multiplayerStatus === "已連線" ? 92 : 65);
  p.text(`多人：${multiplayerStatus}`, margin + 18, margin + 168);

  const sunPanelW = 194;
  p.fill(255, 250, 240, 226);
  p.rect(p.width - margin - sunPanelW, margin, sunPanelW, 70, 16);
  p.fill(39, 53, 74);
  p.textAlign(p.LEFT, p.TOP);
  p.textSize(12);
  p.text(`☀ 太陽時間 ${state.getSunTimeLabel(now)}`, p.width - margin - sunPanelW + 14, margin + 13);
  p.fill(222, 104, 61);
  p.text(state.getSunStatus(now), p.width - margin - sunPanelW + 14, margin + 38);
  p.fill(255, 175, 84);
  p.ellipse(p.width - margin - 18, margin + 35, 12, 12);

  if (state.sunCelebration?.triggered) {
    const message = state.sunCelebration.phase === "complete"
      ? "🎉 四個地點全部完成！太陽已在正上方完成爆炸！"
      : state.sunCelebration.phase === "exploding"
        ? "☀️ 四站集章完成！正上方太陽爆炸中！"
        : "☀️ 四站集章完成！太陽正在前往正上方！";
    const messageW = Math.min(560, p.width - margin * 2);
    p.fill(255, 245, 194, 238);
    p.stroke(222, 126, 48, 220);
    p.strokeWeight(2);
    p.rect((p.width - messageW) / 2, margin + 86, messageW, 46, 16);
    p.noStroke();
    p.fill(115, 62, 27);
    p.textAlign(p.CENTER, p.CENTER);
    p.textSize(14);
    p.text(message, p.width / 2, margin + 109);
  }

  const rankW = Math.min(280, p.width - margin * 2);
  const rankH = Math.min(300, 54 + Math.min(leaderboardEntries.length, 5) * 42);
  p.fill(255, 250, 240, 232);
  p.rect(margin, margin + panelH + 12, rankW, rankH, 16);
  p.fill(39, 53, 74);
  p.textAlign(p.LEFT, p.TOP);
  p.textStyle(p.BOLD);
  p.textSize(14);
  p.text(`🏆 四點排行榜（第 ${multiplayerRoundId} 局）`, margin + 14, margin + panelH + 25);
  p.textStyle(p.NORMAL);
  p.textSize(12);
  leaderboardEntries.slice(0, 5).forEach((entry, index) => {
    const completedPoints = Number.isInteger(entry.completedPoints) ? entry.completedPoints : 0;
    const firstCorrectPoints = Number.isInteger(entry.firstCorrectPoints) ? entry.firstCorrectPoints : 0;
    const elapsed = entry.completed ? `${Math.round((entry.elapsedMs || 0) / 1000)} 秒` : "未完成";
    const completedTime = entry.completedAt ? new Date(entry.completedAt).toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—";
    const y = margin + panelH + 51 + index * 42;
    p.text(`${entry.rank || index + 1}. ${entry.name}　打卡 ${completedPoints}/4　首次 ${firstCorrectPoints}/4`, margin + 14, y);
    p.text(`用時 ${elapsed}　完成時間 ${completedTime}`, margin + 28, y + 17);
  });

  const positionText = `位置：${player.group.position.x.toFixed(1)}, ${player.group.position.z.toFixed(1)}`;
  const statusText = player.speed > 0 ? "移動中 🚶" : targetPoint ? "前往目的地…" : "探索中 🌴";
  p.textAlign(p.RIGHT, p.TOP);
  p.fill(255, 250, 240, 225);
  p.rect(p.width - margin - 210, p.height - margin - 62, 210, 62, 16);
  p.fill(39, 53, 74);
  p.textSize(13);
  p.text(positionText, p.width - margin - 16, p.height - margin - 48);
  p.fill(78, 155, 143);
  p.text(statusText, p.width - margin - 16, p.height - margin - 27);

  // 玩家名稱是跟隨角色的世界座標投影標籤，不是固定在角落的 HUD。
  drawPlayerNameTag(p, state, now);

  if (state.remotePlayers instanceof Map) {
    state.remotePlayers.forEach((remote) => drawRemoteNameTag(p, state, remote));
  }

  // 把 3D 集章點投影成 p5.js 2D 標籤。
  p.textAlign(p.CENTER, p.CENTER);
  stampMarkers.forEach((marker) => {
    const projected = state.projectWorldToScreen(marker.spot.x, 3.25, marker.spot.z, p.width, p.height);
    const sx = projected.x;
    const sy = projected.y;
    if (projected.depth < -1 || projected.depth > 1 || sx < -100 || sx > p.width + 100 || sy < -80 || sy > p.height + 80) return;
    const labelW = 112;
    p.fill(marker.collected ? 94 : 255, marker.collected ? 173 : 250, marker.collected ? 111 : 240, 232);
    p.stroke(255, 255, 255, 190);
    p.strokeWeight(2);
    p.rect(sx - labelW / 2, sy - 17, labelW, 31, 12);
    p.noStroke();
    p.fill(marker.collected ? 255 : 39, marker.collected ? 255 : 53, marker.collected ? 255 : 74);
    p.textSize(12);
    p.text(`${marker.spot.icon} ${marker.spot.name}${marker.collected ? " ✓" : ""}`, sx, sy - 1);
    p.stroke(marker.collected ? 94 : 255, marker.collected ? 173 : 240, marker.collected ? 111 : 240, 210);
    p.strokeWeight(2);
    p.line(sx, sy + 14, sx, sy + 31);
    p.noStroke();
  });

  if (targetPoint && !activeQuiz) {
    const projected = state.projectWorldToScreen(targetPoint.x, 1.6, targetPoint.z, p.width, p.height);
    const tx = projected.x;
    const ty = projected.y;
    // 只保留方向十字，不繪製人物背後或目標位置的圓形選取圈。
    p.noFill();
    p.stroke(255, 255, 255, 210);
    p.strokeWeight(3);
    p.line(tx - 15, ty, tx - 7, ty);
    p.line(tx + 7, ty, tx + 15, ty);
    p.line(tx, ty - 15, tx, ty - 7);
    p.line(tx, ty + 7, tx, ty + 15);
  }

  if (activeQuiz) drawQuizOverlay(p);
}

function drawPlayerNameTag(p, state, now) {
  const player = state.player;
  const name = String(state.playerName ?? player?.userData?.displayName ?? "").trim();
  if (!player || !name || !state.projectWorldToScreen) return;

  // 角色頭部與帽子高度約 3.1；標籤固定投影在頭頂上方，會隨移動、相機旋轉與縮放更新。
  const projected = state.projectWorldToScreen(
    player.group.position.x,
    player.group.position.y + 3.55,
    player.group.position.z,
    p.width,
    p.height
  );
  if (projected.depth < -1 || projected.depth > 1 || projected.x < -180 || projected.x > p.width + 180 || projected.y < -90 || projected.y > p.height + 90) return;

  const tagWidth = Math.max(86, Math.min(220, p.textWidth(name) + 28));
  const tagHeight = 30;
  const tagX = projected.x - tagWidth / 2;
  const tagY = projected.y - tagHeight;
  const bob = Math.sin(now * 0.004) * 0.5;

  p.push();
  p.textAlign(p.CENTER, p.CENTER);
  p.textStyle(p.BOLD);
  p.textSize(14);
  p.stroke(255, 255, 255, 225);
  p.strokeWeight(2);
  p.fill(39, 53, 74, 235);
  p.rect(tagX, tagY + bob, tagWidth, tagHeight, 12);
  p.noStroke();
  p.fill(255);
  p.text(name, projected.x, tagY + tagHeight / 2 + bob);
  p.stroke(255, 255, 255, 210);
  p.strokeWeight(2);
  p.line(projected.x, tagY + tagHeight + bob, projected.x, projected.y + 3);
  p.pop();
}

function drawRemoteNameTag(p, state, remote) {
  const name = String(remote?.group?.userData?.displayName || remote?.userData?.displayName || "").trim();
  if (!name || !remote?.group || !state.projectWorldToScreen) return;
  const projected = state.projectWorldToScreen(remote.group.position.x, remote.group.position.y + 3.55, remote.group.position.z, p.width, p.height);
  if (projected.depth < -1 || projected.depth > 1 || projected.x < -120 || projected.x > p.width + 120 || projected.y < -60 || projected.y > p.height + 60) return;
  p.push();
  p.textAlign(p.CENTER, p.CENTER);
  p.textStyle(p.NORMAL);
  p.textSize(12);
  const tagWidth = Math.max(72, Math.min(170, p.textWidth(name) + 20));
  p.fill(39, 53, 74, 210);
  p.rect(projected.x - tagWidth / 2, projected.y - 27, tagWidth, 24, 9);
  p.fill(255);
  p.text(name, projected.x, projected.y - 15);
  p.pop();
}

function drawQuizOverlay(p) {
  const layout = getQuizLayout(p);
  const marker = activeQuiz.marker;
  const bank = questionBanks[marker.spot.id];
  const question = bank[activeQuiz.questionIndex];
  p.noStroke();
  p.fill(24, 39, 56, 118);
  p.rect(0, 0, p.width, p.height);
  p.fill(255, 251, 239, 248);
  p.rect(layout.x, layout.y, layout.width, 570, 24);
  p.fill(39, 53, 74);
  p.textAlign(p.LEFT, p.TOP);
  p.textStyle(p.BOLD);
  p.textSize(22);
  p.text(`📍 ${marker.spot.name}`, layout.x + 22, layout.y + 20);
  drawQuizButton(p, layout.x + layout.width - 112, layout.y + 14, 90, 38, "關閉", 104, 123, 135);
  p.textStyle(p.NORMAL);
  p.textSize(13);
  p.fill(92, 108, 122);
  if (activeQuiz.completed) {
    p.text("挑戰完成", layout.x + 22, layout.y + 57);
    p.textSize(24);
    p.fill(63, 143, 91);
    p.text("🎉 恭喜完成這個地點的 4 題！", layout.x + 22, layout.y + 148);
    p.textSize(15);
    p.fill(39, 53, 74);
    p.text("集章狀態已更新，可以關閉視窗繼續探索。", layout.x + 22, layout.y + 205);
    drawQuizButton(p, layout.x + layout.width - 154, layout.y + 500, 132, 48, "關閉", 63, 143, 91);
    return;
  }
  p.text(`第 ${activeQuiz.questionIndex + 1} / ${bank.length} 題　（可按鍵盤 1～4）`, layout.x + 22, layout.y + 57);
  p.fill(39, 53, 74);
  p.textSize(18);
  p.text(question.prompt, layout.x + 22, layout.y + 104, layout.width - 44, 76);

  question.choices.forEach((choice, index) => {
    const oy = layout.y + 238 + index * 54;
    let fillColor = [237, 242, 244];
    if (activeQuiz.answered && index === question.answer) fillColor = [190, 231, 194];
    if (activeQuiz.answered && index === activeQuiz.selectedIndex && index !== question.answer) fillColor = [250, 199, 190];
    p.fill(...fillColor);
    p.stroke(190, 204, 210);
    p.strokeWeight(1);
    p.rect(layout.optionX, oy, layout.optionW, 43, 12);
    p.noStroke();
    p.fill(39, 53, 74);
    p.textSize(15);
    p.text(`${index + 1}. ${choice}`, layout.optionX + 14, oy + 12);
  });

  if (activeQuiz.answered) {
    p.textSize(14);
    p.fill(activeQuiz.selectedIndex === question.answer ? 52 : 205, activeQuiz.selectedIndex === question.answer ? 137 : 80, activeQuiz.selectedIndex === question.answer ? 76 : 65);
    p.text(activeQuiz.feedback, layout.x + 22, layout.y + 463);
    if (activeQuiz.selectedIndex !== question.answer) drawQuizButton(p, layout.x + 22, layout.y + 500, 144, 48, "再試一次", 214, 117, 67);
    drawQuizButton(p, layout.x + layout.width - 176, layout.y + 500, 154, 48, activeQuiz.questionIndex === bank.length - 1 ? "完成並集章" : "繼續下一題", 63, 143, 91);
  } else {
    p.fill(92, 108, 122);
    p.textSize(13);
    p.text("請點選答案；答題時角色與左鍵點地移動會暫停。", layout.x + 22, layout.y + 463);
    drawQuizButton(p, layout.x + layout.width - 154, layout.y + 500, 132, 48, "關閉", 104, 123, 135);
  }
  p.fill(92, 108, 122);
  p.textSize(12);
  p.text("Esc：關閉題目視窗", layout.x + 22, layout.y + 555);
}

function drawQuizButton(p, x, y, width, height, label, r, g, b) {
  p.noStroke();
  p.fill(r, g, b);
  p.rect(x, y, width, height, 12);
  p.fill(255);
  p.textAlign(p.CENTER, p.CENTER);
  p.textSize(14);
  p.text(label, x + width / 2, y + height / 2);
  p.textAlign(p.LEFT, p.TOP);
}



let isRightDragging = false;
let rightDragLastX = 0;
let rightDragLastY = 0;


function createP5() {
  p5Instance = new window.p5((p) => {
    p.setup = () => {
      const canvas = p.createCanvas(window.innerWidth, window.innerHeight);
      canvas.parent(document.body);
      canvas.elt.classList.add("island-hud");
      canvas.elt.setAttribute("aria-label", "遊戲 HUD 與輸入畫布");
      canvas.elt.addEventListener("contextmenu", (event) => event.preventDefault());
      p.textFont("Noto Sans TC, Microsoft JhengHei, sans-serif");
      p.frameRate(60);
    };
    p.draw = () => drawHud(p, performance.now());
    p.mousePressed = () => {
      if (p.mouseButton === p.RIGHT) {
        rightDragState.active = true;
        rightDragState.x = p.mouseX;
        rightDragState.y = p.mouseY;
        return false;
      }
      if (p.mouseButton === p.LEFT && p.mouseX >= 0 && p.mouseX <= p.width && p.mouseY >= 0 && p.mouseY <= p.height) {
        if (activeQuiz) handleQuizClick(p, p.mouseX, p.mouseY);
        else sceneAccess?.setTargetFromScreen(p.mouseX, p.mouseY);
      }
      return false;
    };
    p.mouseDragged = () => {
      if (!rightDragState.active) return false;
      sceneAccess?.applyCameraDrag(p.mouseX - rightDragState.x, p.mouseY - rightDragState.y);
      rightDragState.x = p.mouseX;
      rightDragState.y = p.mouseY;
      return false;
    };
    p.mouseReleased = () => {
      rightDragState.active = false;
      return false;
    };
    p.mouseWheel = (event) => {
      sceneAccess?.zoomCamera(event.delta);
      return false;
    };
    p.keyPressed = () => {
      if (activeQuiz) {
        if (p.keyCode === 27) { closeQuiz(); return false; }
        if (!activeQuiz.answered && p.keyCode >= 49 && p.keyCode <= 52) { answerQuiz(p.keyCode - 49); return false; }
        if (p.keyCode === 13 && activeQuiz.answered) { nextQuizQuestion(); return false; }
        return false;
      }
      if ([32, 37, 38, 39, 40].includes(p.keyCode)) return false;
    };
    p.windowResized = () => {
      p.resizeCanvas(window.innerWidth, window.innerHeight, true);
      window.dispatchEvent(new Event("island-ui-resized"));
    };
  });
}

const rightDragState = { active: false, x: 0, y: 0 };

export function isQuizOpen() {
  return Boolean(activeQuiz);
}

export function getKeyDown(code) {
  return Boolean(p5Instance && p5Instance.keyIsDown(code));
}

export function setMultiplayerStatus(status) {
  multiplayerStatus = String(status || "單機模式");
}

export function setLeaderboard(payload) {
  multiplayerRoundId = Number.isInteger(payload?.roundId) ? payload.roundId : multiplayerRoundId;
  leaderboardEntries = Array.isArray(payload?.entries) ? payload.entries.slice(0, 20) : [];
}

export function resetUIRound() {
  activeQuiz = null;
  allStampsCompleteNotified = false;
  localCompletedPoints = 0;
  localFirstCorrectPoints = 0;
  const markers = sceneAccess?.getState?.().stampMarkers || [];
  markers.forEach((marker) => { marker.collected = false; marker.quizOpen = false; marker.quizCooldownUntil = 0; marker.waitForExit = false; });
  movementLockHandler(false);
}

export function initUI({ getState, setMovementLocked = () => {}, onStampCompleted = () => {}, onAllStampsCompleted = () => {}, onGameStart = () => {}, onProgress = () => {} }) {
  sceneAccess = {
    getState,
    setTargetFromScreen: (x, y) => getState().setTargetFromScreen(x, y),
    clearTarget: () => getState().clearTarget(),
    applyCameraDrag: (dx, dy) => getState().applyCameraDrag(dx, dy),
    zoomCamera: (delta) => getState().zoomCamera(delta)
  };
  movementLockHandler = setMovementLocked;
  stampCompleteHandler = onStampCompleted;
  allStampsCompleteHandler = onAllStampsCompleted;
  progressHandler = onProgress;
  allStampsCompleteNotified = false;
  localCompletedPoints = 0;
  localFirstCorrectPoints = 0;
  gameStartHandler = onGameStart;
  createP5();
  createSettingsScreen((settings) => gameStartHandler(settings));
}

window.addEventListener("keydown", (event) => {
  if (!activeQuiz) return;
  if (event.key === "Escape") {
    closeQuiz();
    event.preventDefault();
  } else if (!activeQuiz.answered && ["1", "2", "3", "4"].includes(event.key)) {
    answerQuiz(Number(event.key) - 1);
    event.preventDefault();
  }
});
window.addEventListener("mouseup", () => { rightDragState.active = false; });
