import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';
import { INK } from '../engine/art.js';

export function createPingPong(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const TARGET = 5;
  const W = 420, H = 740;
  const PADDLE_W = 92, PADDLE_H = 18;
  const BALL_R = 11;

  let redScore = 0, blueScore = 0;
  let finished = false;
  let rally = 0;
  let serveDelay = 0.75;
  let serveDir = Math.random() < 0.5 ? 1 : -1;

  const red = { x: W / 2, y: H - 68, vx: 0, ptrId: null, lastX: W / 2 };
  const blue = { x: W / 2, y: 68, vx: 0, ptrId: null, lastX: W / 2 };
  const ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, trail: [] };

  const aiCfg = {
    easy: { speed: 245, err: 34, react: 0.25 },
    normal: { speed: 340, err: 18, react: 0.1 },
    hard: { speed: 460, err: 6, react: 0.02 }
  }[difficulty] || { speed: 340, err: 18, react: 0.1 };
  let aiTargetX = W / 2;
  let aiTimer = 0;

  function launchBall(dir) {
    ball.x = W / 2;
    ball.y = H / 2;
    ball.trail = [];
    const angle = (Math.random() - 0.5) * 0.9;
    const speed = 365;
    ball.vx = Math.sin(angle) * speed;
    ball.vy = Math.cos(angle) * speed * dir;
    rally = 0;
  }

  function scorePoint(scorer) {
    if (scorer === 'red') redScore += 1;
    else blueScore += 1;
    onScoreChange(redScore, blueScore);
    audio.score();
    host.fx.burst(ball.x, scorer === 'red' ? 30 : H - 30, scorer === 'red' ? '#FF3B4E' : '#2575FF', 22, 240);
    host.fx.popText(W / 2, H / 2, scorer === 'red' ? `${opts.redName} +1` : `${opts.blueName} +1`, scorer === 'red' ? '#FF7582' : '#6EA8FF', 28);
    host.fx.shake(8, 0.2);

    if (redScore >= TARGET || blueScore >= TARGET) {
      finished = true;
      const res = { winner: redScore > blueScore ? 'red' : 'blue', redScore, blueScore };
      setTimeout(() => {
        if (isOnline) netClient.send('fin', res);
        onFinish(res);
      }, 450);
      return;
    }
    serveDir = scorer === 'red' ? -1 : 1;
    serveDelay = 0.85;
    ball.x = W / 2;
    ball.y = H / 2;
    ball.vx = 0;
    ball.vy = 0;
    ball.trail = [];
  }

  function clampPaddleX(x) {
    return Math.max(PADDLE_W / 2 + 12, Math.min(W - PADDLE_W / 2 - 12, x));
  }

  function collidePaddle(p, isRed) {
    const halfW = PADDLE_W / 2 + BALL_R * 0.7;
    const halfH = PADDLE_H / 2 + BALL_R;
    if (Math.abs(ball.x - p.x) <= halfW && Math.abs(ball.y - p.y) <= halfH) {
      const movingToward = isRed ? ball.vy > 0 : ball.vy < 0;
      if (!movingToward) return;
      rally += 1;
      const hitPos = Math.max(-1, Math.min(1, (ball.x - p.x) / (PADDLE_W / 2)));
      const baseSpeed = Math.min(680, 380 + rally * 24);
      const angle = hitPos * 0.95;
      ball.vx = Math.sin(angle) * baseSpeed + p.vx * 0.22;
      ball.vy = (isRed ? -1 : 1) * Math.max(260, Math.cos(angle) * baseSpeed);
      ball.y = isRed ? p.y - halfH - 1 : p.y + halfH + 1;
      audio.bounce(0.95 + Math.min(0.45, rally * 0.04));
      host.fx.burst(ball.x, isRed ? p.y - PADDLE_H / 2 : p.y + PADDLE_H / 2, isRed ? '#FF7582' : '#7CB4FF', 10, 140);
      host.fx.ring(ball.x, ball.y, '#FFFFFF', 28);
      if (Math.abs(p.vx) > 260) {
        host.fx.shake(4, 0.1);
      }
    }
  }

  const host = createCanvasHost(container, {
    net: isOnline ? {
      client: netClient,
      role: localRole,
      flipGuest: true,
      pack: () => [
        Math.round(red.x), Math.round(red.y),
        Math.round(blue.x), Math.round(blue.y),
        Math.round(ball.x), Math.round(ball.y),
        rally, Number(serveDelay.toFixed(2)),
        redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        [red.x, red.y, blue.x, blue.y, ball.x, ball.y, rally, serveDelay] = s;
        if (s[8] !== redScore || s[9] !== blueScore) {
          redScore = s[8]; blueScore = s[9];
          onScoreChange(redScore, blueScore);
          audio.score();
        }
        ball.trail.push({ x: ball.x, y: ball.y });
        if (ball.trail.length > 8) ball.trail.shift();
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (mode === '2p' && ptr.y < H / 2 && blue.ptrId === null) {
        blue.ptrId = ptr.id;
        blue.x = clampPaddleX(ptr.x);
      } else if (ptr.y >= H / 2 && red.ptrId === null) {
        red.ptrId = ptr.id;
        red.x = clampPaddleX(ptr.x);
      } else if (mode === 'ai' && red.ptrId === null) {
        red.ptrId = ptr.id;
        red.x = clampPaddleX(ptr.x);
      }
    },
    onPointerMove(ptr) {
      if (ptr.id === red.ptrId) {
        red.x = clampPaddleX(ptr.x);
        red.y = Math.max(H - 115, Math.min(H - 46, ptr.y));
      } else if (ptr.id === blue.ptrId) {
        blue.x = clampPaddleX(ptr.x);
        blue.y = Math.max(46, Math.min(115, ptr.y));
      }
    },
    onPointerUp(ptr) {
      if (ptr.id === red.ptrId) red.ptrId = null;
      if (ptr.id === blue.ptrId) blue.ptrId = null;
    },
    onUpdate(dt) {
      if (finished) return;

      // Keyboard controls
      const kSpeed = 420;
      if (host.keys.has('KeyA')) red.x = clampPaddleX(red.x - kSpeed * dt);
      if (host.keys.has('KeyD')) red.x = clampPaddleX(red.x + kSpeed * dt);
      if (mode === '2p') {
        if (host.keys.has('ArrowLeft')) blue.x = clampPaddleX(blue.x - kSpeed * dt);
        if (host.keys.has('ArrowRight')) blue.x = clampPaddleX(blue.x + kSpeed * dt);
      } else {
        // AI for Blue
        aiTimer -= dt;
        if (aiTimer <= 0) {
          aiTimer = aiCfg.react;
          if (ball.vy < 0) {
            const t = Math.max(0, (blue.y - ball.y) / ball.vy);
            let predX = ball.x + ball.vx * t;
            const span = W - 28;
            while (predX < 14 || predX > W - 14) {
              if (predX < 14) predX = 28 - predX;
              if (predX > W - 14) predX = 2 * (W - 14) - predX;
            }
            aiTargetX = predX + (Math.random() - 0.5) * 2 * aiCfg.err;
          } else {
            aiTargetX = W / 2 + (Math.random() - 0.5) * 30;
          }
        }
        const diff = aiTargetX - blue.x;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), aiCfg.speed * dt);
        blue.x = clampPaddleX(blue.x + step);
        blue.y += (68 - blue.y) * Math.min(1, dt * 6);
      }

      // Compute paddle velocity for spin
      red.vx = (red.x - red.lastX) / dt;
      red.lastX = red.x;
      blue.vx = (blue.x - blue.lastX) / dt;
      blue.lastX = blue.x;

      if (serveDelay > 0) {
        serveDelay -= dt;
        if (serveDelay <= 0) launchBall(serveDir);
        return;
      }

      // Ball physics
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 10) ball.trail.shift();

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      if (ball.x - BALL_R < 10) {
        ball.x = 10 + BALL_R;
        ball.vx = Math.abs(ball.vx);
        audio.bounce(0.75);
        host.fx.burst(10, ball.y, '#FFFFFF', 5, 80);
      } else if (ball.x + BALL_R > W - 10) {
        ball.x = W - 10 - BALL_R;
        ball.vx = -Math.abs(ball.vx);
        audio.bounce(0.75);
        host.fx.burst(W - 10, ball.y, '#FFFFFF', 5, 80);
      }

      collidePaddle(red, true);
      collidePaddle(blue, false);

      if (ball.y < -BALL_R) scorePoint('red');
      else if (ball.y > H + BALL_R) scorePoint('blue');
    },
    onDraw(ctx) {
      // Warm wooden floor surround (overscan for clean shake)
      ctx.fillStyle = '#D9B88C';
      ctx.fillRect(-24, -24, W + 48, H + 48);

      // Emerald tabletop with crisp bevel frame
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#139A6C');
      grad.addColorStop(0.5, '#1FC289');
      grad.addColorStop(1, '#139A6C');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.roundRect(8, 8, W - 16, H - 16, 18); ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.roundRect(12, 12, W - 24, H - 24, 15); ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(6, 6, W - 12, H - 12, 20); ctx.stroke();

      // Center vertical table line
      ctx.strokeStyle = 'rgba(255,255,255,0.48)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(W / 2, 16);
      ctx.lineTo(W / 2, H - 16);
      ctx.stroke();

      // Tactile raised net + side posts
      ctx.fillStyle = 'rgba(30,36,54,0.22)';
      ctx.fillRect(0, H / 2 - 2, W, 12);
      ctx.fillStyle = INK;
      ctx.fillRect(0, H / 2 - 5, W, 10);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.moveTo(10, H / 2);
      ctx.lineTo(W - 10, H / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // Net posts
      ctx.fillStyle = '#FFD34D';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      for (const px of [8, W - 8]) {
        ctx.beginPath(); ctx.arc(px, H / 2, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      // Rally badge
      if (rally >= 3) {
        ctx.save();
        ctx.font = '900 17px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fillText(`连击 ${rally}`, W / 2, H / 2 - 24);
        ctx.restore();
      }

      // Soft ball trail
      for (let i = 0; i < ball.trail.length; i++) {
        const pt = ball.trail[i];
        const a = (i + 1) / ball.trail.length;
        ctx.fillStyle = `rgba(255, 238, 128, ${a * 0.34})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, BALL_R * (0.4 + a * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      // Tactile wooden-handled paddles
      const drawPaddle = (p, color, hi, isRed) => {
        ctx.save();
        ctx.translate(p.x, p.y);
        const tilt = Math.max(-0.2, Math.min(0.2, p.vx * 0.0005));
        ctx.rotate(tilt);

        // Shadow lip
        ctx.fillStyle = 'rgba(30,36,54,0.24)';
        ctx.beginPath();
        ctx.roundRect(-PADDLE_W / 2, -PADDLE_H / 2 + 6, PADDLE_W, PADDLE_H, 10);
        ctx.fill();

        // Wooden grip handle peeking behind
        const hDir = isRed ? 1 : -1;
        ctx.fillStyle = '#A66A38';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-9, hDir > 0 ? 4 : -28, 18, 24, 6);
        ctx.fill();
        ctx.stroke();

        // Rubber blade
        ctx.fillStyle = color;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.roundRect(-PADDLE_W / 2, -PADDLE_H / 2, PADDLE_W, PADDLE_H, 10);
        ctx.fill();
        ctx.stroke();

        // Glossy top bevel strip
        ctx.fillStyle = hi;
        ctx.beginPath();
        ctx.roundRect(-PADDLE_W / 2 + 12, -PADDLE_H / 2 + 3.5, PADDLE_W - 24, 5.5, 3);
        ctx.fill();
        ctx.restore();
      };
      drawPaddle(blue, '#2575FF', 'rgba(255,255,255,0.45)', false);
      drawPaddle(red, '#FF3B4E', 'rgba(255,255,255,0.42)', true);

      // Glossy yellow ball
      if (serveDelay <= 0 || Math.floor(serveDelay * 8) % 2 === 0) {
        ctx.fillStyle = 'rgba(30,36,54,0.24)';
        ctx.beginPath();
        ctx.arc(ball.x + 2, ball.y + 6, BALL_R, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFD60A';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, BALL_R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(ball.x - 3.5, ball.y - 3.5, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
