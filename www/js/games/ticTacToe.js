import { audio } from '../audio.js';

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

export function createTicTacToe(container, opts) {
  const { mode, difficulty, onScoreChange, onFinish, redName, blueName, net, localRole = 'red' } = opts;
  const isOnline = mode === 'online' && !!net;
  const myRole = isOnline ? localRole : 'red';
  let redWins = 0, blueWins = 0;
  let roundNum = 1;
  let board = Array(9).fill(null);
  let turn = 'red';
  let starter = 'red';
  let locked = false;
  let finished = false;
  let paused = false;
  let timers = [];
  let winLine = [];
  let pendingCallbacks = [];

  const root = document.createElement('div');
  root.className = 'dom-game';
  root.innerHTML = `
    <div class="turn-banner is-red" id="ttt-banner"></div>
    <div class="ttt-board" id="ttt-board"></div>
    <div class="sub-rounds" id="ttt-sub">第 1 局 · 先赢 2 局者胜</div>
  `;
  container.innerHTML = '';
  container.appendChild(root);

  const banner = root.querySelector('#ttt-banner');
  const boardEl = root.querySelector('#ttt-board');
  const subEl = root.querySelector('#ttt-sub');

  const cells = [];
  for (let i = 0; i < 9; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ttt-cell';
    btn.addEventListener('click', () => handleMove(i, turn));
    boardEl.appendChild(btn);
    cells.push(btn);
  }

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

  function checkWinner(b) {
    for (const line of LINES) {
      const [a, c, d] = line;
      if (b[a] && b[a] === b[c] && b[a] === b[d]) return { winner: b[a], line };
    }
    if (b.every(Boolean)) return { winner: 'draw', line: [] };
    return null;
  }

  function minimax(b, isMax) {
    const res = checkWinner(b);
    if (res) return res.winner === 'blue' ? 10 : res.winner === 'red' ? -10 : 0;
    let best = isMax ? -100 : 100;
    for (let i = 0; i < 9; i++) {
      if (!b[i]) {
        b[i] = isMax ? 'blue' : 'red';
        const score = minimax(b, !isMax);
        b[i] = null;
        best = isMax ? Math.max(best, score) : Math.min(best, score);
      }
    }
    return best;
  }

  function aiPick() {
    const empty = [];
    for (let i = 0; i < 9; i++) if (!board[i]) empty.push(i);
    if (empty.length === 0) return -1;

    if (difficulty === 'easy') {
      return empty[Math.floor(Math.random() * empty.length)];
    }
    if (difficulty === 'normal' && Math.random() < 0.38) {
      return empty[Math.floor(Math.random() * empty.length)];
    }
    let bestScore = -100;
    let bestMoves = [];
    for (const i of empty) {
      board[i] = 'blue';
      const s = minimax(board, false);
      board[i] = null;
      if (s > bestScore) { bestScore = s; bestMoves = [i]; }
      else if (s === bestScore) bestMoves.push(i);
    }
    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

  const MARK_RED = '<svg class="ttt-mark" viewBox="0 0 64 64" aria-hidden="true"><path d="M16 16 L48 48 M48 16 L16 48" stroke="currentColor" stroke-width="11" stroke-linecap="round"/></svg>';
  const MARK_BLUE = '<svg class="ttt-mark" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="19" fill="none" stroke="currentColor" stroke-width="10"/></svg>';

  function render() {
    banner.textContent = turn === 'red' ? `${redName} (✕) 回合` : `${blueName} (◯) 回合`;
    banner.className = `turn-banner ${turn === 'red' ? 'is-red' : 'is-blue'}`;
    subEl.textContent = `第 ${roundNum} 局 · 先赢 2 局者胜`;
    for (let i = 0; i < 9; i++) {
      const c = cells[i];
      const v = board[i];
      c.innerHTML = v === 'red' ? MARK_RED : v === 'blue' ? MARK_BLUE : '';
      c.className = 'ttt-cell';
      if (v === 'red') c.classList.add('is-red');
      if (v === 'blue') c.classList.add('is-blue');
      if (winLine.includes(i)) c.classList.add('is-win');
    }
  }

  function handleMove(idx, side, fromRemote = false) {
    if (finished || paused || locked || board[idx]) return;
    if (isOnline && !fromRemote) {
      if (turn !== myRole) return;
      side = myRole;
      net.send('g_act', { idx });
    }
    if (mode === 'ai' && side === 'blue' && turn !== 'blue') return;
    if (mode === 'ai' && turn === 'blue' && side !== 'blue') return;

    board[idx] = side;
    audio.pop();
    const res = checkWinner(board);
    if (res) {
      winLine = res.line;
      locked = true;
      render();
      if (res.winner === 'red') redWins += 1;
      else if (res.winner === 'blue') blueWins += 1;
      onScoreChange(redWins, blueWins);

      if (res.winner === 'draw') {
        banner.textContent = '本局平局！继续下一局';
        audio.wrong();
      } else {
        banner.textContent = `${res.winner === 'red' ? redName : blueName} 拿下本局！`;
        audio.score();
      }

      later(() => {
        if (redWins >= 2 || blueWins >= 2) {
          finished = true;
          onFinish({ winner: redWins > blueWins ? 'red' : 'blue', redScore: redWins, blueScore: blueWins });
          return;
        }
        roundNum += 1;
        starter = starter === 'red' ? 'blue' : 'red';
        turn = starter;
        board = Array(9).fill(null);
        winLine = [];
        locked = false;
        render();
        if (mode === 'ai' && turn === 'blue') {
          locked = true;
          later(() => {
            locked = false;
            const mv = aiPick();
            if (mv >= 0) handleMove(mv, 'blue');
          }, 420);
        }
      }, 950);
      return;
    }

    turn = turn === 'red' ? 'blue' : 'red';
    render();

    if (mode === 'ai' && turn === 'blue') {
      locked = true;
      later(() => {
        locked = false;
        const mv = aiPick();
        if (mv >= 0) handleMove(mv, 'blue');
      }, 380);
    }
  }

  const unsubNet = isOnline ? net.onMessage((type, data) => {
    if (type === 'g_act' && data && typeof data.idx === 'number') {
      const oppRole = myRole === 'red' ? 'blue' : 'red';
      handleMove(data.idx, oppRole, true);
    }
  }) : null;

  render();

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
