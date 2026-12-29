import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';

export function createSnakeDuel(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const TARGET = 3;
  const W = 420, H = 740;
  const COLS = 20, ROWS = 24;
  const CELL = 19;
  const BX = (W - COLS * CELL) / 2;
  const BY = (H - ROWS * CELL) / 2;

  let redScore = 0, blueScore = 0;
  let finished = false;
  let roundPause = 0;
  let moveTimer = 0;
  const STEP_TIME = 0.135;

  let red, blue, apples;

  const aiErr = { easy: 0.25, normal: 0.08, hard: 0.0 }[difficulty] || 0.08;

  function makeSnake(x, y, dir, len = 4) {
    const body = [];
    for (let i = 0; i < len; i++) {
      body.push({ x: x - dir.x * i, y: y - dir.y * i });
    }
    return { body, dir: { ...dir }, nextDir: { ...dir }, grow: 0, alive: true };
  }

  function spawnApple(golden = false) {
    for (let tries = 0; tries < 80; tries++) {
      const x = Math.floor(Math.random() * COLS);
      const y = Math.floor(Math.random() * ROWS);
      const occ = [...red.body, ...blue.body, ...apples].some((c) => c.x === x && c.y === y);
      if (!occ) {
        apples.push({ x, y, golden });
        return;
      }
    }
  }

  function resetRound() {
    red = makeSnake(14, ROWS - 5, { x: 0, y: -1 }, 4);
    blue = makeSnake(5, 4, { x: 0, y: 1 }, 4);
    apples = [];
    spawnApple(false);
    spawnApple(false);
    spawnApple(true);
    moveTimer = 0.25;
  }

  resetRound();

  function turnLeft(snake) {
    snake.nextDir = { x: snake.dir.y, y: -snake.dir.x };
    audio.tap();
  }

  function turnRight(snake) {
    snake.nextDir = { x: -snake.dir.y, y: snake.dir.x };
    audio.tap();
  }

  function chooseAiDir() {
    const head = blue.body[0];
    const candidates = [
      blue.dir,
      { x: blue.dir.y, y: -blue.dir.x },
      { x: -blue.dir.y, y: blue.dir.x }
    ];
    const isBlocked = (nx, ny) => {
      if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) return true;
      for (const seg of blue.body) if (seg.x === nx && seg.y === ny) return true;
      for (const seg of red.body) if (seg.x === nx && seg.y === ny) return true;
      return false;
    };

    const safe = candidates.filter((d) => !isBlocked(head.x + d.x, head.y + d.y));
    if (safe.length === 0) return;

    if (Math.random() < aiErr) {
      blue.nextDir = safe[Math.floor(Math.random() * safe.length)];
      return;
    }

    const apple = apples.reduce((best, a) => {
      const dist = Math.abs(a.x - head.x) + Math.abs(a.y - head.y);
      return !best || dist < best.d ? { a, d: dist } : best;
    }, null);

    let bestDir = safe[0];
    let bestScore = -1e9;
    for (const d of safe) {
      const nx = head.x + d.x, ny = head.y + d.y;
      let score = 0;
      if (apple) score -= Math.abs(apple.a.x - nx) + Math.abs(apple.a.y - ny);
      // Avoid dead-end corners by counting free neighbors
      for (const nd of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
        if (!isBlocked(nx + nd.x, ny + nd.y)) score += 1.8;
      }
      if (score > bestScore) {
        bestScore = score;
        bestDir = d;
      }
    }
    blue.nextDir = bestDir;
  }

  function finishRound(winner) {
    if (winner === 'red') redScore += 1;
    else if (winner === 'blue') blueScore += 1;
    onScoreChange(redScore, blueScore);
    if (winner === 'draw') {
      host.fx.popText(W / 2, H / 2, '平局!', '#FFD34D', 30);
      audio.wrong();
    } else {
      audio.score();
      host.fx.popText(W / 2, H / 2, `${winner === 'red' ? opts.redName : opts.blueName} 获胜!`, winner === 'red' ? '#FF7582' : '#7CB4FF', 28);
      host.fx.shake(8, 0.2);
    }

    if (redScore >= TARGET || blueScore >= TARGET) {
      finished = true;
      const res = { winner: redScore > blueScore ? 'red' : 'blue', redScore, blueScore };
      setTimeout(() => {
        if (isOnline) netClient.send('fin', res);
        onFinish(res);
      }, 520);
    } else {
      roundPause = 1.05;
    }
  }

  function step() {
    if (mode === 'ai') chooseAiDir();
    red.dir = red.nextDir;
    blue.dir = blue.nextDir;

    const rNext = { x: red.body[0].x + red.dir.x, y: red.body[0].y + red.dir.y };
    const bNext = { x: blue.body[0].x + blue.dir.x, y: blue.body[0].y + blue.dir.y };

    const hitWall = (p) => p.x < 0 || p.x >= COLS || p.y < 0 || p.y >= ROWS;
    const hitBody = (p, snake) => snake.body.slice(0, snake.body.length - 1).some((s) => s.x === p.x && s.y === p.y);

    const headOn = rNext.x === bNext.x && rNext.y === bNext.y;
    const rDead = headOn || hitWall(rNext) || hitBody(rNext, red) || hitBody(rNext, blue);
    const bDead = headOn || hitWall(bNext) || hitBody(bNext, blue) || hitBody(bNext, red);

    if (rDead || bDead) {
      if (rDead) host.fx.burst(BX + rNext.x * CELL + CELL / 2, BY + rNext.y * CELL + CELL / 2, '#FF3B4E', 18, 180);
      if (bDead) host.fx.burst(BX + bNext.x * CELL + CELL / 2, BY + bNext.y * CELL + CELL / 2, '#2575FF', 18, 180);
      finishRound(rDead && bDead ? 'draw' : rDead ? 'blue' : 'red');
      return;
    }

    for (const [snake, next, color] of [[red, rNext, '#FF3B4E'], [blue, bNext, '#2575FF']]) {
      snake.body.unshift(next);
      const aIdx = apples.findIndex((a) => a.x === next.x && a.y === next.y);
      if (aIdx >= 0) {
        const a = apples[aIdx];
        apples.splice(aIdx, 1);
        snake.grow += a.golden ? 3 : 1;
        audio.pop();
        host.fx.burst(BX + next.x * CELL + CELL / 2, BY + next.y * CELL + CELL / 2, a.golden ? '#FFD34D' : color, 10, 130);
        spawnApple(a.golden && Math.random() < 0.7);
      }
      if (snake.grow > 0) snake.grow -= 1;
      else snake.body.pop();
    }
  }

  const host = createCanvasHost(container, {
    net: isOnline ? {
      client: netClient,
      role: localRole,
      flipGuest: true,
      pack: () => [
        red.body.map((c) => [c.x, c.y]), [red.dir.x, red.dir.y],
        blue.body.map((c) => [c.x, c.y]), [blue.dir.x, blue.dir.y],
        apples.map((a) => [a.x, a.y, a.golden ? 1 : 0]),
        redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        red.body = s[0].map(([x, y]) => ({ x, y }));
        red.dir = { x: s[1][0], y: s[1][1] };
        blue.body = s[2].map(([x, y]) => ({ x, y }));
        blue.dir = { x: s[3][0], y: s[3][1] };
        apples = s[4].map(([x, y, g]) => ({ x, y, golden: !!g }));
        if (s[5] !== redScore || s[6] !== blueScore) {
          redScore = s[5]; blueScore = s[6];
          onScoreChange(redScore, blueScore);
          audio.score();
        }
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (ptr.y > H / 2) {
        if (ptr.x < W / 2) turnLeft(red);
        else turnRight(red);
      } else if (mode === '2p') {
        // From Blue's inverted perspective (facing down), left/right map nicely
        if (ptr.x > W / 2) turnLeft(blue);
        else turnRight(blue);
      }
    },
    onKeyDown(code) {
      if (code === 'KeyA') turnLeft(red);
      if (code === 'KeyD') turnRight(red);
      if (mode === '2p') {
        if (code === 'ArrowLeft') turnLeft(blue);
        if (code === 'ArrowRight') turnRight(blue);
      }
    },
    onUpdate(dt) {
      if (finished) return;
      if (roundPause > 0) {
        roundPause -= dt;
        if (roundPause <= 0) resetRound();
        return;
      }
      moveTimer -= dt;
      if (moveTimer <= 0) {
        moveTimer = STEP_TIME;
        step();
      }
    },
    onDraw(ctx) {
      // Bright airy surround (overscan)
      ctx.fillStyle = '#EDF4EC';
      ctx.fillRect(-24, -24, W + 48, H + 48);

      // Soft pastel meadow checkerboard
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#D9F2D0' : '#CBEAC0';
          ctx.fillRect(BX + x * CELL, BY + y * CELL, CELL, CELL);
        }
      }
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(BX - 2, BY - 2, COLS * CELL + 4, ROWS * CELL + 4, 10); ctx.stroke();

      // Glossy shaded apples
      for (const a of apples) {
        const ax = BX + a.x * CELL + CELL / 2;
        const ay = BY + a.y * CELL + CELL / 2;
        ctx.fillStyle = 'rgba(30,36,54,0.18)';
        ctx.beginPath(); ctx.ellipse(ax, ay + CELL * 0.36, CELL * 0.32, CELL * 0.14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = a.golden ? '#FFD34D' : '#FF4757';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(ax, ay, CELL * 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath(); ctx.arc(ax - 2.5, ay - 2.5, 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#22C55E';
        ctx.beginPath(); ctx.ellipse(ax + 3, ay - CELL * 0.38, 4, 2.2, -0.5, 0, Math.PI * 2); ctx.fill();
      }

      // Smooth rounded cartoon snakes
      const drawSnake = (s, color, headColor) => {
        for (let i = s.body.length - 1; i >= 0; i--) {
          const seg = s.body[i];
          const px = BX + seg.x * CELL + 1;
          const py = BY + seg.y * CELL + 1;
          ctx.fillStyle = i === 0 ? headColor : color;
          ctx.strokeStyle = '#1E2436';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(px, py, CELL - 2, CELL - 2, i === 0 ? 7 : 6);
          ctx.fill();
          ctx.stroke();
          if (i === 0) {
            // Orient eyes toward movement direction s.dir
            const cx = px + (CELL - 2) / 2;
            const cy = py + (CELL - 2) / 2;
            const fx = s.dir.x * 3.5;
            const fy = s.dir.y * 3.5;
            const sx = -s.dir.y * 4;
            const sy = s.dir.x * 4;
            for (const side of [-1, 1]) {
              const ex = cx + fx + sx * side;
              const ey = cy + fy + sy * side;
              ctx.fillStyle = '#FFFFFF';
              ctx.beginPath(); ctx.arc(ex, ey, 2.9, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = '#1E2436';
              ctx.beginPath(); ctx.arc(ex + s.dir.x * 0.9, ey + s.dir.y * 0.9, 1.4, 0, Math.PI * 2); ctx.fill();
            }
          }
        }
      };
      drawSnake(blue, '#2575FF', '#5A9BFF');
      drawSnake(red, '#FF3B4E', '#FF6B7B');

      // Chunky tactile turn buttons
      const drawPads = (y, h, color, lip, lLabel, rLabel, rotated = false) => {
        for (const [bx, lbl] of [[22, lLabel], [W / 2 + 8, rLabel]]) {
          const bw = W / 2 - 30;
          ctx.fillStyle = lip;
          ctx.strokeStyle = '#1E2436';
          ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.roundRect(bx, y + 4, bw, h, 18); ctx.fill(); ctx.stroke();
          ctx.fillStyle = color;
          ctx.beginPath(); ctx.roundRect(bx, y, bw, h, 18); ctx.fill(); ctx.stroke();
          ctx.save();
          ctx.translate(bx + bw / 2, y + h / 2);
          if (rotated) ctx.rotate(Math.PI);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '900 18px -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lbl, 0, 0);
          ctx.restore();
        }
      };

      drawPads(BY + ROWS * CELL + 18, 86, '#FF3B4E', '#C81E32', '↺ 左转', '右转 ↻', false);
      if (mode === '2p') {
        drawPads(BY - 108, 86, '#2575FF', '#1652C2', '右转 ↻', '↺ 左转', true);
      } else {
        ctx.fillStyle = '#4B5670';
        ctx.font = '800 14px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('AI 蛇正在觅食 · 别撞墙或对方身体', W / 2, BY - 44);
      }
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
