import { audio } from '../audio.js';

const COLS = 7;
const ROWS = 6;

export function createConnect4(container, opts) {
  const { mode, difficulty, onScoreChange, onFinish, redName, blueName, net, localRole = 'red' } = opts;
  const isOnline = mode === 'online' && !!net;
  const myRole = isOnline ? localRole : 'red';
  let grid = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  let turn = 'red';
  let locked = false;
  let finished = false;
  let paused = false;
  let winCells = [];
  let timers = [];
  let pendingCallbacks = [];

  const root = document.createElement('div');
  root.className = 'dom-game';
  root.innerHTML = `
    <div class="turn-banner is-red" id="c4-banner"></div>
    <div class="c4-board-wrap">
      <div class="c4-col-hints">${Array.from({ length: COLS }, () => `<div class="c4-hint">▼</div>`).join('')}</div>
      <div class="c4-grid" id="c4-grid"></div>
    </div>
    <div class="sub-rounds">点击任意一列投掷棋子 · 先连成 4 子获胜</div>
  `;
  container.innerHTML = '';
  container.appendChild(root);

  const banner = root.querySelector('#c4-banner');
  const gridEl = root.querySelector('#c4-grid');

  function later(fn, ms) {
    const id = setTimeout(() => {
      if (finished) return;
      if (paused) {
        pendingCallbacks.push(fn);
        return;
      }
      fn();
    }, ms);
    timers.push(id);
  }

  function findDropRow(g, col) {
    for (let r = ROWS - 1; r >= 0; r--) {
      if (!g[r][col]) return r;
    }
    return -1;
  }

  function checkWin(g) {
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = g[r][c];
        if (!p) continue;
        for (const [dr, dc] of dirs) {
          const cells = [[r, c]];
          for (let k = 1; k < 4; k++) {
            const nr = r + dr * k, nc = c + dc * k;
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || g[nr][nc] !== p) break;
            cells.push([nr, nc]);
          }
          if (cells.length === 4) return { winner: p, cells };
        }
      }
    }
    if (g[0].every(Boolean)) return { winner: 'draw', cells: [] };
    return null;
  }

  function evalWindow(win, p) {
    const opp = p === 'blue' ? 'red' : 'blue';
    let pc = 0, oc = 0, ec = 0;
    for (const v of win) {
      if (v === p) pc++;
      else if (v === opp) oc++;
      else ec++;
    }
    if (pc === 4) return 10000;
    if (oc === 4) return -10000;
    if (pc === 3 && ec === 1) return 22;
    if (pc === 2 && ec === 2) return 5;
    if (oc === 3 && ec === 1) return -28;
    return 0;
  }

  function scoreBoard(g) {
    let score = 0;
    for (let r = 0; r < ROWS; r++) {
      if (g[r][3] === 'blue') score += 6;
    }
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        for (const [dr, dc] of dirs) {
          if (r + dr * 3 >= 0 && r + dr * 3 < ROWS && c + dc * 3 >= 0 && c + dc * 3 < COLS) {
            const w = [g[r][c], g[r + dr][c + dc], g[r + dr * 2][c + dc * 2], g[r + dr * 3][c + dc * 3]];
            score += evalWindow(w, 'blue');
          }
        }
      }
    }
    return score;
  }

  function alphabeta(g, depth, alpha, beta, isMax) {
    const res = checkWin(g);
    if (res) {
      if (res.winner === 'blue') return 100000 + depth;
      if (res.winner === 'red') return -100000 - depth;
      return 0;
    }
    if (depth === 0) return scoreBoard(g);

    const order = [3, 2, 4, 1, 5, 0, 6];
    if (isMax) {
      let best = -1e9;
      for (const col of order) {
        const row = findDropRow(g, col);
        if (row < 0) continue;
        g[row][col] = 'blue';
        const val = alphabeta(g, depth - 1, alpha, beta, false);
        g[row][col] = null;
        best = Math.max(best, val);
        alpha = Math.max(alpha, val);
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = 1e9;
      for (const col of order) {
        const row = findDropRow(g, col);
        if (row < 0) continue;
        g[row][col] = 'red';
        const val = alphabeta(g, depth - 1, alpha, beta, true);
        g[row][col] = null;
        best = Math.min(best, val);
        beta = Math.min(beta, val);
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  function aiPickCol() {
    const depth = { easy: 1, normal: 3, hard: 4 }[difficulty] || 3;
    const valid = [];
    for (let c = 0; c < COLS; c++) if (findDropRow(grid, c) >= 0) valid.push(c);
    if (valid.length === 0) return -1;
    if (difficulty === 'easy' && Math.random() < 0.45) {
      return valid[Math.floor(Math.random() * valid.length)];
    }

    let bestScore = -1e9;
    let bestCols = [];
    for (const c of [3, 2, 4, 1, 5, 0, 6]) {
      const r = findDropRow(grid, c);
      if (r < 0) continue;
      grid[r][c] = 'blue';
      const val = alphabeta(grid, depth - 1, -1e9, 1e9, false);
      grid[r][c] = null;
      if (val > bestScore) { bestScore = val; bestCols = [c]; }
      else if (val === bestScore) bestCols.push(c);
    }
    return bestCols[Math.floor(Math.random() * bestCols.length)];
  }

  const slotEls = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  for (let c = 0; c < COLS; c++) {
    const colBtn = document.createElement('button');
    colBtn.type = 'button';
    colBtn.className = 'c4-col-btn';
    colBtn.setAttribute('aria-label', `第 ${c + 1} 列`);
    colBtn.addEventListener('click', () => handleDrop(c));
    for (let r = 0; r < ROWS; r++) {
      const slot = document.createElement('div');
      slot.className = 'c4-slot';
      colBtn.appendChild(slot);
      slotEls[r][c] = slot;
    }
    gridEl.appendChild(colBtn);
  }

  function updateBanner() {
    banner.textContent = turn === 'red' ? `${redName} (红子) 回合` : `${blueName} (蓝子) 回合`;
    banner.className = `turn-banner ${turn === 'red' ? 'is-red' : 'is-blue'}`;
  }

  function placeDisc(r, c, side) {
    grid[r][c] = side;
    const disc = document.createElement('div');
    disc.className = `c4-disc ${side === 'red' ? 'is-red' : 'is-blue'}`;
    slotEls[r][c].appendChild(disc);
    audio.bounce(side === 'red' ? 0.9 : 1.1);
  }

  function handleDrop(col) {
    if (finished || paused || locked) return;
    if (mode === 'ai' && turn === 'blue') return;
    if (isOnline) {
      if (turn !== myRole) return;
      net.send('g_act', { col });
    }
    executeMove(col, turn);
  }

  function executeMove(col, side) {
    const row = findDropRow(grid, col);
    if (row < 0) return;
    placeDisc(row, col, side);

    const res = checkWin(grid);
    if (res) {
      locked = true;
      winCells = res.cells;
      for (const [r, c] of winCells) slotEls[r][c].classList.add('is-win');
      if (res.winner === 'draw') {
        banner.textContent = '棋盘满了，平局！';
        audio.wrong();
        later(() => {
          finished = true;
          onFinish({ winner: 'draw', redScore: 0, blueScore: 0 });
        }, 900);
      } else {
        const rs = res.winner === 'red' ? 1 : 0;
        const bs = res.winner === 'blue' ? 1 : 0;
        onScoreChange(rs, bs);
        banner.textContent = `${res.winner === 'red' ? redName : blueName} 四子连线获胜！`;
        audio.score();
        later(() => {
          finished = true;
          onFinish({ winner: res.winner, redScore: rs, blueScore: bs });
        }, 950);
      }
      return;
    }

    turn = turn === 'red' ? 'blue' : 'red';
    updateBanner();

    if (mode === 'ai' && turn === 'blue') {
      locked = true;
      later(() => {
        const c = aiPickCol();
        locked = false;
        if (c >= 0) executeMove(c, 'blue');
      }, 380);
    }
  }

  const unsubNet = isOnline ? net.onMessage((type, data) => {
    if (type === 'g_act' && data && typeof data.col === 'number') {
      const oppRole = myRole === 'red' ? 'blue' : 'red';
      executeMove(data.col, oppRole);
    }
  }) : null;

  updateBanner();

  return {
    setPaused(p) {
      paused = !!p;
      if (!paused && pendingCallbacks.length) {
        const queue = pendingCallbacks.splice(0);
        queue.forEach((fn) => { if (!finished) fn(); });
      }
    },
    destroy() {
      finished = true;
      if (unsubNet) unsubNet();
      pendingCallbacks = [];
      timers.forEach(clearTimeout);
    }
  };
}
