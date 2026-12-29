import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';

export function createPenaltyKicks(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const W = 420, H = 740;
  const GOAL_L = 56, GOAL_R = W - 56, GOAL_Y = 128, GOAL_H = 126;
  const BALL_START = { x: W / 2, y: 558 };

  let redScore = 0, blueScore = 0;
  let redPips = [], bluePips = [];
  let finished = false;
  let kicker = 'red'; // alternates each kick
  let phase = 'aim'; // aim | fly | result
  let aimAngle = 0;
  let aimDir = 1;
  let keeperX = W / 2;
  let keeperTargetX = W / 2;
  let keeperPtrId = null;
  let ball = { x: BALL_START.x, y: BALL_START.y, tx: W / 2, ty: GOAL_Y + 60, t: 0, saved: false };
  let phaseTimer = 0;

  const aiSaveChance = { easy: 0.25, normal: 0.45, hard: 0.68 }[difficulty] || 0.45;
  let aiKickTimer = 0;

  function checkMatchEnd() {
    if (redPips.length >= 5 && bluePips.length >= 5 && redPips.length === bluePips.length) {
      if (redScore !== blueScore) {
        finished = true;
        const res = { winner: redScore > blueScore ? 'red' : 'blue', redScore, blueScore };
        setTimeout(() => {
          if (isOnline) netClient.send('fin', res);
          onFinish(res);
        }, 550);
        return true;
      }
    }
    return false;
  }

  function shoot(targetX) {
    if (phase !== 'aim' || finished) return;
    phase = 'fly';
    const clampedX = Math.max(GOAL_L + 18, Math.min(GOAL_R - 18, targetX));
    ball = {
      x: BALL_START.x,
      y: BALL_START.y,
      tx: clampedX,
      ty: GOAL_Y + 68,
      t: 0,
      saved: false
    };
    audio.hit();

    if (mode === 'ai' && kicker === 'red') {
      if (Math.random() < aiSaveChance) {
        keeperTargetX = clampedX + (Math.random() - 0.5) * 28;
      } else {
        const missSide = clampedX < W / 2 ? 1 : -1;
        keeperTargetX = W / 2 + missSide * (65 + Math.random() * 55);
      }
    }
  }

  const host = createCanvasHost(container, {
    net: isOnline ? {
      client: netClient,
      role: localRole,
      flipGuest: false,
      pack: () => [
        kicker, phase, Number(aimAngle.toFixed(2)),
        Math.round(keeperX), Math.round(keeperTargetX),
        [Math.round(ball.x), Math.round(ball.y), Number((ball.t || 0).toFixed(2))],
        redPips, bluePips, redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        kicker = s[0]; phase = s[1]; aimAngle = s[2];
        keeperX = s[3]; keeperTargetX = s[4];
        ball.x = s[5][0]; ball.y = s[5][1]; ball.t = s[5][2];
        redPips = s[6]; bluePips = s[7];
        if (s[8] !== redScore || s[9] !== blueScore) {
          redScore = s[8]; blueScore = s[9];
          onScoreChange(redScore, blueScore);
          audio.score();
        }
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (phase !== 'aim' && phase !== 'fly') return;
      if (isOnline) {
        const actor = ptr.remote ? 'blue' : 'red';
        if (kicker === actor && phase === 'aim') {
          shoot(BALL_START.x + Math.sin(aimAngle) * 165);
        } else if (kicker !== actor) {
          keeperPtrId = ptr.id;
          keeperTargetX = Math.max(GOAL_L + 26, Math.min(GOAL_R - 26, ptr.x));
        }
        return;
      }
      if (mode === '2p') {
        if (ptr.y < H * 0.48) {
          keeperPtrId = ptr.id;
          keeperTargetX = Math.max(GOAL_L + 26, Math.min(GOAL_R - 26, ptr.x));
        } else if (phase === 'aim') {
          shoot(BALL_START.x + Math.sin(aimAngle) * 165);
        }
      } else {
        if (kicker === 'red' && phase === 'aim') shoot(BALL_START.x + Math.sin(aimAngle) * 165);
        else if (kicker === 'blue') {
          keeperPtrId = ptr.id;
          keeperTargetX = Math.max(GOAL_L + 26, Math.min(GOAL_R - 26, ptr.x));
        }
      }
    },
    onPointerMove(ptr) {
      if (ptr.id === keeperPtrId) {
        keeperTargetX = Math.max(GOAL_L + 26, Math.min(GOAL_R - 26, ptr.x));
      }
    },
    onPointerUp(ptr) {
      if (ptr.id === keeperPtrId) keeperPtrId = null;
    },
    onKeyDown(code) {
      if (phase === 'aim' && (code === 'Space' || code === 'Enter')) {
        if (mode === '2p' || kicker === 'red') {
          shoot(BALL_START.x + Math.sin(aimAngle) * 165);
        }
      }
    },
    onUpdate(dt) {
      if (finished) return;

      // Keyboard goalkeeper control during aim/fly
      if (phase === 'aim' || phase === 'fly') {
        const kMove = 320;
        const canKeyDefend = mode === '2p' || kicker === 'blue';
        if (canKeyDefend) {
          if (host.keys.has('ArrowLeft') || (mode === 'ai' && host.keys.has('KeyA'))) {
            keeperTargetX = Math.max(GOAL_L + 26, keeperTargetX - kMove * dt);
          }
          if (host.keys.has('ArrowRight') || (mode === 'ai' && host.keys.has('KeyD'))) {
            keeperTargetX = Math.min(GOAL_R - 26, keeperTargetX + kMove * dt);
          }
        }
      }

      // Keeper smooth movement
      keeperX += (keeperTargetX - keeperX) * Math.min(1, dt * 11);

      if (phase === 'aim') {
        aimAngle += aimDir * 1.95 * dt;
        if (aimAngle > 0.92) { aimAngle = 0.92; aimDir = -1; }
        if (aimAngle < -0.92) { aimAngle = -0.92; aimDir = 1; }

        if (mode === 'ai' && kicker === 'blue') {
          aiKickTimer -= dt;
          if (aiKickTimer <= 0) {
            shoot(GOAL_L + 36 + Math.random() * (GOAL_R - GOAL_L - 72));
          }
        }
      } else if (phase === 'fly') {
        ball.t += dt * 2.15;
        const p = Math.min(1, ball.t);
        ball.x = BALL_START.x + (ball.tx - BALL_START.x) * p;
        ball.y = BALL_START.y + (ball.ty - BALL_START.y) * p - Math.sin(p * Math.PI) * 54;
        if (p >= 1) {
          phase = 'result';
          phaseTimer = 1.05;
          const saved = Math.abs(ball.x - keeperX) < 42;
          ball.saved = saved;
          if (saved) {
            audio.wrong();
            host.fx.burst(ball.x, ball.y, '#FFFFFF', 14, 150);
            host.fx.popText(W / 2, 320, '扑出了!', '#FFD34D', 32);
            if (kicker === 'red') redPips.push(false);
            else bluePips.push(false);
          } else {
            audio.score();
            host.fx.burst(ball.x, ball.y, kicker === 'red' ? '#FF3B4E' : '#2575FF', 26, 240);
            host.fx.popText(W / 2, 320, '球进了!', '#18C97E', 34);
            host.fx.shake(8, 0.22);
            if (kicker === 'red') { redScore += 1; redPips.push(true); }
            else { blueScore += 1; bluePips.push(true); }
            onScoreChange(redScore, blueScore);
          }
        }
      } else if (phase === 'result') {
        phaseTimer -= dt;
        if (phaseTimer <= 0) {
          if (checkMatchEnd()) return;
          kicker = kicker === 'red' ? 'blue' : 'red';
          phase = 'aim';
          ball = { x: BALL_START.x, y: BALL_START.y, tx: W / 2, ty: GOAL_Y + 60, t: 0, saved: false };
          keeperTargetX = W / 2;
          aiKickTimer = 1.15;
        }
      }
    },
    onDraw(ctx) {
      // Grass stripes (overscan)
      for (let i = -1; i < 13; i++) {
        ctx.fillStyle = Math.abs(i) % 2 === 0 ? '#27B05F' : '#209E53';
        ctx.fillRect(-24, (H / 12) * i, W + 48, H / 12 + 2);
      }

      // Penalty box lines
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 4;
      ctx.strokeRect(26, GOAL_Y + 4, W - 52, 290);
      ctx.beginPath(); ctx.arc(W / 2, 418, 56, 0, Math.PI); ctx.stroke();

      // Goal frame & net
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(GOAL_L, GOAL_Y, GOAL_R - GOAL_L, GOAL_H);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      for (let x = GOAL_L; x <= GOAL_R; x += 22) {
        ctx.beginPath(); ctx.moveTo(x, GOAL_Y); ctx.lineTo(x, GOAL_Y + GOAL_H); ctx.stroke();
      }
      for (let y = GOAL_Y; y <= GOAL_Y + GOAL_H; y += 22) {
        ctx.beginPath(); ctx.moveTo(GOAL_L, y); ctx.lineTo(GOAL_R, y); ctx.stroke();
      }
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(GOAL_L, GOAL_Y + GOAL_H);
      ctx.lineTo(GOAL_L, GOAL_Y);
      ctx.lineTo(GOAL_R, GOAL_Y);
      ctx.lineTo(GOAL_R, GOAL_Y + GOAL_H);
      ctx.stroke();

      // Round pips with high-contrast pill backing
      ctx.fillStyle = 'rgba(30, 36, 54, 0.56)';
      ctx.beginPath();
      ctx.roundRect(14, 28, 206, 62, 16);
      ctx.fill();
      const drawPips = (pips, y, label, color) => {
        ctx.fillStyle = color;
        ctx.font = '900 12px -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, 24, y + 4);
        for (let i = 0; i < Math.max(5, pips.length); i++) {
          const px = 86 + i * 24;
          ctx.fillStyle = i >= pips.length ? 'rgba(255,255,255,0.22)' : pips[i] ? '#18C97E' : '#FF4757';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(px, y, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      };
      drawPips(bluePips, 46, opts.blueName.slice(0, 3), '#A7CCFF');
      drawPips(redPips, 74, opts.redName.slice(0, 3), '#FFB4BC');

      // Cute flat-skeuomorphic goalkeeper with dive lean
      const keeperColor = kicker === 'red' ? '#2575FF' : '#FF3B4E';
      const diveLean = Math.max(-0.35, Math.min(0.35, (keeperTargetX - keeperX) * 0.012));
      ctx.save();
      ctx.translate(keeperX, GOAL_Y + 68);
      ctx.rotate(diveLean);
      // Soft ground shadow
      ctx.fillStyle = 'rgba(30,36,54,0.22)';
      ctx.beginPath(); ctx.ellipse(0, 26, 32, 9, 0, 0, Math.PI * 2); ctx.fill();
      // Jersey body
      ctx.fillStyle = keeperColor;
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.roundRect(-24, -18, 48, 40, 14); ctx.fill(); ctx.stroke();
      // Head & hair
      ctx.fillStyle = '#FFD3B6';
      ctx.beginPath(); ctx.arc(0, -24, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1E2436';
      ctx.beginPath(); ctx.arc(0, -27, 14.5, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill();
      // Padded keeper gloves
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(-28, -4, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(28, -4, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = keeperColor;
      ctx.beginPath(); ctx.arc(-28, -4, 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(28, -4, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      // Aim arrow
      if (phase === 'aim' && (mode === '2p' || kicker === 'red')) {
        const ax = BALL_START.x + Math.sin(aimAngle) * 145;
        const ay = BALL_START.y - Math.cos(aimAngle) * 145;
        ctx.strokeStyle = kicker === 'red' ? '#FF3B4E' : '#2575FF';
        ctx.lineWidth = 6;
        ctx.setLineDash([10, 8]);
        ctx.beginPath(); ctx.moveTo(BALL_START.x, BALL_START.y); ctx.lineTo(ax, ay); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#FFD34D';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(ax, ay, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      // Classic soccer ball
      const bScale = phase === 'fly' ? 1 - Math.min(0.45, ball.t * 0.42) : 1;
      const br = 22 * bScale;
      ctx.fillStyle = 'rgba(30,36,54,0.28)';
      ctx.beginPath(); ctx.ellipse(ball.x, ball.y + br * 0.9, br * 0.85, br * 0.35, 0, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(ball.x, ball.y, br, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Center pentagon
      ctx.fillStyle = '#1E2436';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (Math.PI * 2 * i) / 5;
        const px = ball.x + Math.cos(a) * br * 0.38;
        const py = ball.y + Math.sin(a) * br * 0.38;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.arc(ball.x - br * 0.32, ball.y - br * 0.32, br * 0.14, 0, Math.PI * 2); ctx.fill();

      // Role banner
      ctx.fillStyle = 'rgba(15, 19, 36, 0.72)';
      ctx.beginPath(); ctx.roundRect(40, H - 86, W - 80, 48, 16); ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 15px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        kicker === 'red' ? `${opts.redName} 点球 · 点击下半场射门` : (mode === '2p' ? `${opts.blueName} 点球 · 点击下半场射门` : `轮到你扑救！拖动球门前挡球`),
        W / 2, H - 57
      );
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
