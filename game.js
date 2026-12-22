"use strict";

const WIDTH = 10;
const HEIGHT = 20;
const SHAPES = [
  [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  [[1, 1], [1, 1]],
  [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
  [[1, 0, 0], [1, 1, 1], [0, 0, 0]]
];

const get = id => document.getElementById(id);
const boardElement = get("board");
const cells = Array.from({ length: WIDTH * HEIGHT }, () => {
  const cell = document.createElement("div");
  cell.className = "cell";
  boardElement.append(cell);
  return cell;
});

let grid, queue, current, held, holdUsed, score, lines, level, mode;
let gravityTime = 0;
let lockTime = 0;
let lockResets = 0;
let lastFrame = performance.now();
let soundEnabled = true;
let audioContext;
let best = 0;
let toastTimer;

try { best = Number(localStorage.getItem("jelly-pop-best")) || 0; } catch {}

function refillQueue() {
  while (queue.length < 7) {
    const bag = SHAPES.map((_, index) => index);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    queue.push(...bag);
  }
}

function makePiece(type) {
  const shape = SHAPES[type].map(row => [...row]);
  return { type, shape, x: Math.floor((WIDTH - shape.length) / 2), y: -1 };
}

function occupied(piece, callback) {
  for (let row = 0; row < piece.shape.length; row++) {
    for (let col = 0; col < piece.shape[row].length; col++) {
      if (piece.shape[row][col]) callback(piece.x + col, piece.y + row);
    }
  }
}

function collides(piece) {
  let blocked = false;
  occupied(piece, (x, y) => {
    if (x < 0 || x >= WIDTH || y >= HEIGHT || (y >= 0 && grid[y][x] !== null)) blocked = true;
  });
  return blocked;
}

function spawn(type = queue.shift()) {
  refillQueue();
  current = makePiece(type);
  gravityTime = 0;
  lockTime = 0;
  lockResets = 0;
  if (collides(current)) finish();
  renderPreviews();
  renderBoard();
}

function reset(startImmediately = false) {
  grid = Array.from({ length: HEIGHT }, () => Array(WIDTH).fill(null));
  queue = [];
  refillQueue();
  held = null;
  holdUsed = false;
  score = 0;
  lines = 0;
  level = 1;
  mode = startImmediately ? "playing" : "ready";
  get("effects").replaceChildren();
  get("toast").classList.remove("show");
  get("toast").textContent = "";
  clearTimeout(toastTimer);
  spawn();
  updateStats();
  updateMode();
  lastFrame = performance.now();
}

function renderBoard() {
  const display = grid.map(row => row.map(type => type === null ? "cell" : `cell jelly type-${type}`));
  if (current && mode !== "over") {
    const ghost = { ...current };
    while (!collides({ ...ghost, y: ghost.y + 1 })) ghost.y++;
    occupied(ghost, (x, y) => {
      if (y >= 0 && y < HEIGHT && x >= 0 && x < WIDTH) display[y][x] = `cell ghost type-${ghost.type}`;
    });
    occupied(current, (x, y) => {
      if (y >= 0 && y < HEIGHT && x >= 0 && x < WIDTH) display[y][x] = `cell jelly type-${current.type}`;
    });
  }
  display.flat().forEach((className, index) => {
    if (cells[index].className !== className) cells[index].className = className;
  });
}

function makePreview(type) {
  const piece = makePiece(type);
  const locations = [];
  occupied(piece, (x, y) => locations.push({ x, y }));
  const left = Math.min(...locations.map(cell => cell.x));
  const top = Math.min(...locations.map(cell => cell.y));
  const right = Math.max(...locations.map(cell => cell.x));
  const bottom = Math.max(...locations.map(cell => cell.y));
  const preview = document.createElement("div");
  preview.className = "mini-piece";
  preview.style.gridTemplateColumns = `repeat(${right - left + 1}, auto)`;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const cell = document.createElement("div");
      const filled = locations.some(location => location.x === x && location.y === y);
      cell.className = filled ? `mini-cell jelly type-${type}` : "mini-cell";
      cell.style.width = "var(--mini-size, 18px)";
      preview.append(cell);
    }
  }
  return preview;
}

function renderPreviews() {
  const next = get("next-previews");
  next.replaceChildren(...queue.slice(0, 3).map(type => {
    const slot = document.createElement("div");
    slot.className = "next-slot";
    slot.append(makePreview(type));
    return slot;
  }));
  const hold = get("hold-preview");
  if (held === null) {
    const empty = document.createElement("span");
    empty.className = "empty-preview";
    empty.textContent = "비어 있어요";
    hold.replaceChildren(empty);
  } else {
    hold.replaceChildren(makePreview(held));
  }
  hold.style.opacity = holdUsed ? ".55" : "1";
}

function updateStats() {
  if (score > best) {
    best = score;
    try { localStorage.setItem("jelly-pop-best", String(best)); } catch {}
  }
  get("score").textContent = score.toLocaleString("ko-KR");
  get("best-score").textContent = best.toLocaleString("ko-KR");
  get("level").textContent = String(level).padStart(2, "0");
  get("lines").textContent = String(lines).padStart(2, "0");
  get("board-level").textContent = `LEVEL ${String(level).padStart(2, "0")}`;
  get("level-progress").style.width = `${(lines % 10) * 10}%`;
  get("progress-caption").textContent = `다음 레벨까지 ${10 - lines % 10}줄`;
}

function updateMode() {
  const overlay = get("overlay");
  overlay.hidden = mode === "playing";
  get("status-dot").classList.toggle("active", mode === "playing");
  get("pause-label").textContent = mode === "paused" ? "계속하기" : "일시정지";
  const descriptions = {
    ready: ["플레이 준비", "젤리 한 판?", "달콤한 젤리를\n차곡차곡 쌓아 보세요!", "게임 시작"],
    playing: ["플레이 중"],
    paused: ["일시정지", "잠깐 쉬어 가요", "젤리는 기다리고 있어요.", "계속하기"],
    over: ["게임 종료", "퐁당! 게임 종료", `최종 점수 ${score.toLocaleString("ko-KR")}점\n한 번 더 도전해 보세요!`, "다시 하기"]
  };
  const [status, title, message, button] = descriptions[mode];
  get("game-status").textContent = status;
  if (mode !== "playing") {
    get("overlay-title").textContent = title;
    get("overlay-text").textContent = message;
    get("overlay-button").textContent = button;
  }
}

function beginOrResume() {
  if (mode === "over") reset(true);
  else {
    mode = "playing";
    lastFrame = performance.now();
    updateMode();
  }
  get("overlay-button").blur();
  playSound("start");
}

function togglePause() {
  if (mode === "playing") {
    mode = "paused";
    updateMode();
  } else if (mode === "paused") beginOrResume();
}

function finish() {
  mode = "over";
  updateStats();
  updateMode();
  renderBoard();
  playSound("over");
}

function move(dx, dy, manual = false) {
  const next = { ...current, x: current.x + dx, y: current.y + dy };
  if (collides(next)) return false;
  current = next;
  if (dy !== 0) lockTime = 0;
  else resetLockDelay();
  if (manual && dy > 0) {
    score++;
    gravityTime = 0;
    updateStats();
  }
  if (manual) playSound(dy > 0 ? "down" : "move");
  renderBoard();
  return true;
}

function resetLockDelay() {
  if (lockTime > 0 && lockResets < 15) {
    lockTime = 0;
    lockResets++;
  }
}

function rotate() {
  if (current.type === 1) {
    playSound("rotate");
    return;
  }
  const size = current.shape.length;
  const shape = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => current.shape[size - x - 1][y]));
  const kicks = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [-1, -1], [1, -1], [0, -2]];
  for (const [dx, dy] of kicks) {
    const next = { ...current, shape, x: current.x + dx, y: current.y + dy };
    if (!collides(next)) {
      current = next;
      resetLockDelay();
      renderBoard();
      playSound("rotate");
      return;
    }
  }
}

function hold() {
  if (holdUsed) return;
  const previous = held;
  held = current.type;
  holdUsed = true;
  spawn(previous === null ? undefined : previous);
  playSound("hold");
}

function hardDrop() {
  let distance = 0;
  while (!collides({ ...current, y: current.y + 1 })) {
    current.y++;
    distance++;
  }
  score += distance * 2;
  lockPiece();
}

function lockPiece() {
  let aboveBoard = false;
  occupied(current, (x, y) => {
    if (y < 0) aboveBoard = true;
    else grid[y][x] = current.type;
  });
  if (aboveBoard) {
    finish();
    return;
  }
  const completed = grid.map((row, index) => row.every(type => type !== null) ? index : -1).filter(index => index >= 0);
  if (completed.length) {
    burst(completed);
    grid = grid.filter((_, index) => !completed.includes(index));
    while (grid.length < HEIGHT) grid.unshift(Array(WIDTH).fill(null));
    score += [0, 100, 300, 500, 800][completed.length] * level;
    lines += completed.length;
    level = Math.floor(lines / 10) + 1;
    showToast(["", "JELLY POP!", "DOUBLE POP!", "TRIPLE POP!", "SUPER POP!"][completed.length]);
    playSound("clear");
  } else playSound("land");
  holdUsed = false;
  updateStats();
  spawn();
}

function showToast(message) {
  const toast = get("toast");
  clearTimeout(toastTimer);
  toast.classList.remove("show");
  void toast.offsetWidth;
  toast.textContent = message;
  toast.classList.add("show");
  toastTimer = setTimeout(() => toast.classList.remove("show"), 900);
}

function burst(rows) {
  const effects = get("effects");
  for (const row of rows) {
    for (let col = 0; col < WIDTH; col++) {
      for (let i = 0; i < 2; i++) {
        const particle = document.createElement("i");
        particle.className = `particle type-${grid[row][col]}`;
        particle.style.left = `${(col + .5) / WIDTH * 100}%`;
        particle.style.top = `${(row + .5) / HEIGHT * 100}%`;
        particle.style.setProperty("--dx", `${(Math.random() - .5) * 130}px`);
        particle.style.setProperty("--dy", `${-25 - Math.random() * 65}px`);
        effects.append(particle);
        setTimeout(() => particle.remove(), 650);
      }
    }
  }
}

// Short pitch glides give the jelly its bouncy, bubbly sound.
const soundCues = {
  move: [{ from: 510, to: 330, duration: .055, volume: .035 }],
  down: [{ from: 390, to: 230, duration: .07, volume: .045 }],
  rotate: [
    { from: 430, to: 690, duration: .09, volume: .055 },
    { from: 790, to: 620, duration: .07, volume: .04, delay: .065 }
  ],
  hold: [
    { from: 580, to: 380, duration: .1, volume: .065 },
    { from: 430, to: 860, duration: .13, volume: .055, delay: .075 }
  ],
  land: [
    { from: 310, to: 105, duration: .17, volume: .13 },
    { from: 960, to: 370, duration: .085, volume: .045, delay: .02 }
  ],
  clear: [
    { from: 850, to: 280, duration: .1, volume: .09 },
    { from: 1040, to: 350, duration: .1, volume: .07, delay: .065 },
    { from: 523, to: 523, duration: .19, volume: .09, delay: .1, wave: "triangle" },
    { from: 659, to: 659, duration: .19, volume: .08, delay: .19, wave: "triangle" },
    { from: 784, to: 784, duration: .2, volume: .08, delay: .28, wave: "triangle" },
    { from: 1047, to: 1047, duration: .3, volume: .07, delay: .37, wave: "triangle" }
  ],
  start: [
    { from: 392, to: 418, duration: .14, volume: .09, wave: "triangle" },
    { from: 523, to: 557, duration: .14, volume: .085, delay: .1, wave: "triangle" },
    { from: 659, to: 698, duration: .14, volume: .08, delay: .2, wave: "triangle" },
    { from: 784, to: 1047, duration: .23, volume: .08, delay: .3 }
  ],
  over: [
    { from: 659, to: 587, duration: .18, volume: .08, wave: "triangle" },
    { from: 523, to: 440, duration: .18, volume: .07, delay: .15, wave: "triangle" },
    { from: 392, to: 330, duration: .32, volume: .07, delay: .3, wave: "triangle" }
  ]
};

function playSound(kind) {
  if (!soundEnabled) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "running") scheduleSound(kind);
    else audioContext.resume().then(() => {
      if (soundEnabled) scheduleSound(kind);
    }).catch(() => {});
  } catch {}
}

function scheduleSound(kind) {
  const start = audioContext.currentTime + .005;
  for (const note of soundCues[kind]) {
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    const time = start + (note.delay || 0);
    const end = time + note.duration;

    oscillator.type = note.wave || "sine";
    oscillator.frequency.setValueAtTime(note.from, time);
    oscillator.frequency.exponentialRampToValueAtTime(note.to, end);

    envelope.gain.setValueAtTime(.0001, time);
    envelope.gain.exponentialRampToValueAtTime(note.volume, time + .009);
    envelope.gain.exponentialRampToValueAtTime(.0001, end);

    oscillator.connect(envelope).connect(audioContext.destination);
    oscillator.start(time);
    oscillator.stop(end + .015);
  }
}

function control(action) {
  if (mode === "ready") beginOrResume();
  if (mode !== "playing") return;
  switch (action) {
    case "left": move(-1, 0, true); break;
    case "right": move(1, 0, true); break;
    case "down": move(0, 1, true); break;
    case "rotate": rotate(); break;
    case "drop": hardDrop(); break;
    case "hold": hold(); break;
  }
}

const keyActions = { ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", ArrowUp: "rotate", " ": "drop", c: "hold", C: "hold" };
document.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key.toLowerCase() === "p" || event.key === "Escape") {
    event.preventDefault();
    if (!event.repeat) togglePause();
    return;
  }
  if (mode !== "playing" && event.key === " " && document.activeElement?.tagName === "BUTTON") return;
  const action = keyActions[event.key];
  if (!action) return;
  event.preventDefault();
  if (!event.repeat || ["left", "right", "down"].includes(action)) control(action);
});

get("overlay-button").addEventListener("click", beginOrResume);
get("pause-button").addEventListener("click", togglePause);
get("restart-button").addEventListener("click", () => { reset(true); playSound("start"); });
get("sound-button").addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  const label = soundEnabled ? "소리 끄기" : "소리 켜기";
  get("sound-button").setAttribute("aria-pressed", String(soundEnabled));
  get("sound-button").setAttribute("aria-label", label);
  get("sound-button").title = label;
  playSound("start");
});

for (const button of document.querySelectorAll("[data-control]")) {
  let delay, repeat;
  const stop = () => { clearTimeout(delay); clearInterval(repeat); };
  button.addEventListener("pointerdown", event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    stop();
    const action = button.dataset.control;
    control(action);
    if (["left", "right", "down"].includes(action)) {
      delay = setTimeout(() => { repeat = setInterval(() => control(action), 85); }, 210);
    }
  });
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointercancel", stop);
  button.addEventListener("lostpointercapture", stop);
  button.addEventListener("click", event => { if (event.detail === 0) control(button.dataset.control); });
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden && mode === "playing") togglePause();
});

function tick(now) {
  const elapsed = Math.min(now - lastFrame, 100);
  lastFrame = now;
  if (mode === "playing") {
    gravityTime += elapsed;
    const interval = Math.max(80, 950 * .78 ** (level - 1));
    if (gravityTime >= interval) {
      gravityTime %= interval;
      move(0, 1);
    }
    if (collides({ ...current, y: current.y + 1 })) {
      lockTime += elapsed;
      if (lockTime >= 450) lockPiece();
    } else lockTime = 0;
  }
  requestAnimationFrame(tick);
}

reset();
requestAnimationFrame(tick);
