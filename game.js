'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#64b5f6', // J - pale blue
  '#ffb74d', // L - orange
  '#f06292', // + pentominó - magenta
  '#4db6ac', // U pentominó - teal
  '#7986cb', // Y pentominó - índigo
  '#ffd700', // single (recompensa) - dorado
  '#90a4ae', // 3x3 hueca (reto) - gris pizarra
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[0,8,0],[8,8,8],[0,8,0]],                  // + pentominó
  [[9,0,9],[9,9,9]],                           // U pentominó
  [[0,10],[10,10],[0,10],[0,10]],             // Y pentominó
  [[11]],                                      // single (recompensa)
  [[12,12,12],[12,0,12],[12,12,12]],          // 3x3 hueca (reto)
];

const STANDARD_TYPES = 7;                  // tipos clásicos 1..7
const OCCASIONAL_TYPES = [8, 9, 10, 12];   // +, U, Y, 3x3 hueca
const OCCASIONAL_CHANCE = 0.15;            // frecuencia moderada
const REWARD_TYPE = 11;                    // single tras Tetris

const LINE_SCORES = [0, 100, 300, 500, 800];

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeSwitch = document.getElementById('theme-switch');
const overlayNameEntry = document.getElementById('overlay-name-entry');
const overlayNameInput = document.getElementById('overlay-name-input');
const overlayNameSubmit = document.getElementById('overlay-name-submit');
const overlayHighscoresEl = document.getElementById('overlay-highscores');
const overlayResetBtn = document.getElementById('overlay-reset-scores');
const startScreen = document.getElementById('start-screen');
const startBtn = document.getElementById('start-btn');
const startHighscoresEl = document.getElementById('start-highscores');
const startResetBtn = document.getElementById('start-reset-scores');

const HIGHSCORES_KEY = 'tetris-highscores';

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;
let pendingReward;
let gridColor;
let combo, bestCombo;
let gameStarted = false;
let pendingHighScoreEntry = null;

function updateGridColor() {
  gridColor = getComputedStyle(document.documentElement).getPropertyValue('--grid-color').trim();
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function makePiece(type) {
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function randomPiece() {
  if (pendingReward) {
    pendingReward = false;
    return makePiece(REWARD_TYPE);
  }
  if (Math.random() < OCCASIONAL_CHANCE) {
    const type = OCCASIONAL_TYPES[Math.floor(Math.random() * OCCASIONAL_TYPES.length)];
    return makePiece(type);
  }
  const type = Math.floor(Math.random() * STANDARD_TYPES) + 1;
  return makePiece(type);
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared > 0) {
    combo++;
    if (combo > bestCombo) bestCombo = combo;
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    if (cleared === 4) pendingReward = true;
  } else {
    combo = 0;
  }
  updateHUD();
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function loadHighScores() {
  try {
    const raw = localStorage.getItem(HIGHSCORES_KEY);
    if (!raw) return { scores: [], maxLines: 0, bestCombo: 0 };
    const data = JSON.parse(raw);
    return {
      scores: Array.isArray(data.scores) ? data.scores.slice(0, 5) : [],
      maxLines: Number.isFinite(data.maxLines) ? data.maxLines : 0,
      bestCombo: Number.isFinite(data.bestCombo) ? data.bestCombo : 0,
    };
  } catch (e) {
    return { scores: [], maxLines: 0, bestCombo: 0 };
  }
}

function saveHighScores(data) {
  try {
    localStorage.setItem(HIGHSCORES_KEY, JSON.stringify(data));
  } catch (e) {
    // localStorage unavailable or full; ignore silently
  }
}

function qualifiesForTopFive(highScores, candidateScore) {
  if (highScores.scores.length < 5) return true;
  return candidateScore > highScores.scores[highScores.scores.length - 1].score;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function renderHighScoresTable(container, highScores, highlightIndex) {
  const rows = highScores.scores
    .map((entry, i) => `
      <tr class="${i === highlightIndex ? 'highscore-row-new' : ''}">
        <td>${i + 1}</td>
        <td>${escapeHtml(String(entry.name))}</td>
        <td>${entry.score.toLocaleString()}</td>
        <td>${entry.lines}</td>
        <td>${entry.combo}</td>
      </tr>
    `)
    .join('');

  container.innerHTML = `
    <table class="highscores-table">
      <thead>
        <tr><th>#</th><th>Nombre</th><th>Score</th><th>Líneas</th><th>Combo</th></tr>
      </thead>
      <tbody>
        ${rows || '<tr><td colspan="5" class="highscores-empty">Sin récords todavía</td></tr>'}
      </tbody>
    </table>
    <div class="highscores-meta">
      <span>Máx. líneas: ${highScores.maxLines}</span>
      <span>Mejor combo: ${highScores.bestCombo}</span>
    </div>
  `;
}

function resetHighScores() {
  try {
    localStorage.removeItem(HIGHSCORES_KEY);
  } catch (e) {
    // ignore
  }
  const empty = { scores: [], maxLines: 0, bestCombo: 0 };
  renderHighScoresTable(startHighscoresEl, empty, -1);
  renderHighScoresTable(overlayHighscoresEl, empty, -1);
  overlayNameEntry.classList.add('hidden');
  pendingHighScoreEntry = null;
}

function submitHighScoreName() {
  if (!pendingHighScoreEntry) return;
  const raw = overlayNameInput.value.trim();
  const name = (raw || 'Jugador').slice(0, 12);
  const highScores = loadHighScores();
  const entry = {
    name,
    score: pendingHighScoreEntry.score,
    lines: pendingHighScoreEntry.lines,
    combo: pendingHighScoreEntry.combo,
  };
  highScores.scores.push(entry);
  highScores.scores.sort((a, b) => b.score - a.score);
  highScores.scores = highScores.scores.slice(0, 5);
  saveHighScores(highScores);

  const highlightIndex = highScores.scores.indexOf(entry);
  overlayNameEntry.classList.add('hidden');
  renderHighScoresTable(overlayHighscoresEl, highScores, highlightIndex);
  pendingHighScoreEntry = null;
}

function showStartScreen() {
  const highScores = loadHighScores();
  renderHighScoresTable(startHighscoresEl, highScores, -1);
  startScreen.classList.remove('hidden');
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;

  const highScores = loadHighScores();
  if (lines > highScores.maxLines) highScores.maxLines = lines;
  if (bestCombo > highScores.bestCombo) highScores.bestCombo = bestCombo;
  saveHighScores(highScores);

  if (qualifiesForTopFive(highScores, score)) {
    pendingHighScoreEntry = { score, lines, combo: bestCombo };
    overlayNameEntry.classList.remove('hidden');
    overlayHighscoresEl.innerHTML = '';
    overlayNameInput.value = '';
    overlay.classList.remove('hidden');
    overlayNameInput.focus();
  } else {
    pendingHighScoreEntry = null;
    overlayNameEntry.classList.add('hidden');
    renderHighScoresTable(overlayHighscoresEl, highScores, -1);
  }

  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlayNameEntry.classList.add('hidden');
    overlayHighscoresEl.innerHTML = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (gameOver) return;
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  pendingReward = false;
  combo = 0;
  bestCombo = 0;
  pendingHighScoreEntry = null;
  overlayNameEntry.classList.add('hidden');
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  startScreen.classList.add('hidden');
  gameStarted = true;
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (!gameStarted) return;
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

themeSwitch.addEventListener('change', () => {
  document.body.classList.toggle('light-theme', themeSwitch.checked);
  updateGridColor();
});

startBtn.addEventListener('click', init);
startResetBtn.addEventListener('click', resetHighScores);
overlayResetBtn.addEventListener('click', resetHighScores);
overlayNameSubmit.addEventListener('click', submitHighScoreName);
overlayNameInput.addEventListener('keydown', e => {
  if (e.code === 'Enter') submitHighScoreName();
});

updateGridColor();
showStartScreen();
