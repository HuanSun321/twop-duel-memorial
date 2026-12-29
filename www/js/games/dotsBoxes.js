import { audio } from '../audio.js';

const N = 4; // 4x4 boxes, 5x5 dots

export function createDotsBoxes(container, opts) {
  const { mode, difficulty, onScoreChange, onFinish, redName, blueName, net, localRole = 'red' } = opts;
  const isOnline = mode === 'online' && !!net;
  const myRole = isOnline ? localRole : 'red';
  const hLines = Array.from({ length: N + 1 }, () => Array(N).fill(null));
  const vLines = Array.from({ length: N }, () => Array(N + 1).fill(null));
  const boxes = Array.from({ length: N }, () => Array(N).fill(null));

  let redScore = 0, blueScore = 0;
  let turn = 'red';
  let locked = false;
  let finished = false;
  let paused = false;
  let timers = [];
  let pendingCallbacks = [];

  const root = document.createElement('div');
  root.className = 'dom-game';
  root.innerHTML = `
    <div class="turn-banner is-red" id="db-banner"></div>
    <div class="db-board" id="db-board"></div>
    <div class="sub-rounds">围成方格得 1 分并再走一步 · 共 16 格</div>
  `;
  container.innerHTML = '';
  container.appendChild(root);

  const banner = root.querySelector('#db-banner');
  const boardWrap = root.querySelector('#db-board');

  const SVG_SIZE = 300;
  const PAD = 22;
  const STEP = (SVG_SIZE - PAD * 2) / N;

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

  function boxSidesCount(r, c) {
    let cnt = 0;
    if (hLines[r][c]) cnt++;
    if (hLines[r + 1][c]) cnt++;
    if (vLines[r][c]) cnt++;
    if (vLines[r][c + 1]) cnt++;
    return cnt;
  }

  function getAdjacentBoxes(type, r, c) {
    const res = [];
    if (type === 'h') {
      if (r > 0) res.push([r - 1, c]);
      if (r < N) res.push([r, c]);
    } else {
      if (c > 0) res.push([r, c - 1]);
      if (c < N) res.push([r, c]);
    }
    return res;
  }

  function getAllOpenEdges() {
    const edges = [];
    for (let r = 0; r <= N; r++) for (let c = 0; c < N; c++) if (!hLines[r][c]) edges.push({ type: 'h', r, c });
    for (let r = 0; r < N; r++) for (let c = 0; c <= N; c++) if (!vLines[r][c]) edges.push({ type: 'v', r, c });
    return edges;
  }

  function pickAiEdge() {
    const edges = getAllOpenEdges();
    if (!edges.length) return null;

    // 1. Always claim a completing box on normal/hard
    if (difficulty !== 'easy') {
      const claim = edges.find((e) =>
        getAdjacentBoxes(e.type, e.r, e.c).some(([br, bc]) => boxSidesCount(br, bc) === 3)
      );
      if (claim) return claim;
    }

    // 2. Avoid giving opponent a 3rd-side box on normal/hard
    if (difficulty === 'hard' || (difficulty === 'normal' && Math.random() < 0.78)) {
      const safe = edges.filter((e) =>
        getAdjacentBoxes(e.type, e.r, e.c).every(([br, bc]) => boxSidesCount(br, bc) < 2)
      );
      if (safe.length) return safe[Math.floor(Math.random() * safe.length)];
    }

    return edges[Math.floor(Math.random() * edges.length)];
  }

  function render() {
    banner.textContent = turn === 'red' ? `${redName} 连线回合` : `${blueName} 连线回合`;
    banner.className = `turn-banner ${turn === 'red' ? 'is-red' : 'is-blue'}`;

    let svg = `<svg class="db-svg" viewBox="0 0 ${SVG_SIZE} ${SVG_SIZE}">`;

    // Filled boxes
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (boxes[r][c]) {
          const x = PAD + c * STEP + 4;
          const y = PAD + r * STEP + 4;
          const fill = boxes[r][c] === 'red' ? 'rgba(255,59,78,0.22)' : 'rgba(37,117,255,0.22)';
          const textC = boxes[r][c] === 'red' ? '#E02438' : '#1D5FE6';
          svg += `<rect x="${x}" y="${y}" width="${STEP - 8}" height="${STEP - 8}" rx="8" fill="${fill}" />`;
          svg += `<text x="${PAD + (c + 0.5) * STEP}" y="${PAD + (r + 0.5) * STEP + 5}" text-anchor="middle" font-size="18" font-weight="900" fill="${textC}">${boxes[r][c] === 'red' ? 'R' : 'B'}</text>`;
        }
      }
    }

    // Horizontal lines
    for (let r = 0; r <= N; r++) {
      for (let c = 0; c < N; c++) {
        const x1 = PAD + c * STEP, y1 = PAD + r * STEP, x2 = PAD + (c + 1) * STEP;
        const owner = hLines[r][c];
        const stroke = owner === 'red' ? '#FF3B4E' : owner === 'blue' ? '#2575FF' : '#CBD6EA';
        const sw = owner ? 8 : 5;
        svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y1}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" />`;
        if (!owner) {
          svg += `<line class="db-hit-line" data-type="h" data-r="${r}" data-c="${c}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y1}" stroke="transparent" stroke-width="26" />`;
        }
      }
    }

    // Vertical lines
    for (let r = 0; r < N; r++) {
      for (let c = 0; c <= N; c++) {
        const x1 = PAD + c * STEP, y1 = PAD + r * STEP, y2 = PAD + (r + 1) * STEP;
        const owner = vLines[r][c];
        const stroke = owner === 'red' ? '#FF3B4E' : owner === 'blue' ? '#2575FF' : '#CBD6EA';
        const sw = owner ? 8 : 5;
        svg += `<line x1="${x1}" y1="${y1}" x2="${x1}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" />`;
        if (!owner) {
          svg += `<line class="db-hit-line" data-type="v" data-r="${r}" data-c="${c}" x1="${x1}" y1="${y1}" x2="${x1}" y2="${y2}" stroke="transparent" stroke-width="26" />`;
        }
      }
    }

    // Dots
    for (let r = 0; r <= N; r++) {
      for (let c = 0; c <= N; c++) {
        svg += `<circle cx="${PAD + c * STEP}" cy="${PAD + r * STEP}" r="7" fill="#1E2436" stroke="#FFFFFF" stroke-width="2" />`;
      }
    }
    svg += '</svg>';
    boardWrap.innerHTML = svg;

    boardWrap.querySelectorAll('.db-hit-line').forEach((el) => {
      el.addEventListener('click', () => {
        if (finished || paused || locked) return;
        if (mode === 'ai' && turn === 'blue') return;
        if (isOnline && turn !== myRole) return;
        const type = el.dataset.type, r = Number(el.dataset.r), c = Number(el.dataset.c);
        if (isOnline) net.send('g_act', { type, r, c });
        playEdge(type, r, c);
      });
    });
  }

  function playEdge(type, r, c) {
    const arr = type === 'h' ? hLines : vLines;
    if (arr[r][c]) return;
    arr[r][c] = turn;

    let scored = 0;
    for (const [br, bc] of getAdjacentBoxes(type, r, c)) {
      if (!boxes[br][bc] && boxSidesCount(br, bc) === 4) {
        boxes[br][bc] = turn;
        scored += 1;
        if (turn === 'red') redScore += 1;
        else blueScore += 1;
      }
    }

    if (scored > 0) {
      audio.score();
      onScoreChange(redScore, blueScore);
    } else {
      audio.tap();
      turn = turn === 'red' ? 'blue' : 'red';
    }

    render();

    if (redScore + blueScore >= N * N) {
      locked = true;
      later(() => {
        finished = true;
        const winner = redScore > blueScore ? 'red' : blueScore > redScore ? 'blue' : 'draw';
        onFinish({ winner, redScore, blueScore });
      }, 650);
      return;
    }

    if (mode === 'ai' && turn === 'blue') {
      locked = true;
      later(() => {
        locked = false;
        const e = pickAiEdge();
        if (e) playEdge(e.type, e.r, e.c);
      }, 360);
    }
  }

  const unsubNet = isOnline ? net.onMessage((type, data) => {
    if (type === 'g_act' && data && (data.type === 'h' || data.type === 'v')) {
      playEdge(data.type, data.r, data.c);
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
