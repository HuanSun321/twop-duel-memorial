import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';

export function createAirHockey(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const TARGET = 5;
  const W = 420, H = 740;
  const GOAL_W = 152;
  const PAD_R = 28;
  const PUCK_R = 17;

  let redScore = 0, blueScore = 0;
  let finished = false;
  let resetTimer = 0.55;

  const red = { x: W / 2, y: H - 110, vx: 0, vy: 0, lastX: W / 2, lastY: H - 110, ptrId: null };
  const blue = { x: W / 2, y: 110, vx: 0, vy: 0, lastX: W / 2, lastY: 110, ptrId: null };
  const puck = { x: W / 2, y: H / 2, vx: 0, vy: 0 };

  const aiCfg = {
    easy: { speed: 230, agg: 0.45 },
    normal: { speed: 340, agg: 0.72 },
    hard: { speed: 460, agg: 0.92 }
  }[difficulty] || { speed: 340, agg: 0.72 };

  function resetPuck(towardSide = null) {
    puck.x = W / 2;
    puck.y = towardSide === 'red' ? H / 2 + 52 : towardSide === 'blue' ? H / 2 - 52 : H / 2;
    puck.vx = 0;
    puck.vy = 0;
    red.x = W / 2; red.y = H - 110;
    blue.x = W / 2; blue.y = 110;
  }

  function clampMallet(p, isRed) {
    p.x = Math.max(PAD_R + 10, Math.min(W - PAD_R - 10, p.x));
    if (isRed) p.y = Math.max(H / 2 + PAD_R + 4, Math.min(H - PAD_R - 10, p.y));
    else p.y = Math.max(PAD_R + 10, Math.min(H / 2 - PAD_R - 4, p.y));
  }

  function resolveHit(p, color) {
    const dx = puck.x - p.x;
    const dy = puck.y - p.y;
    const dist = Math.hypot(dx, dy);
    const minDist = PAD_R + PUCK_R;
    if (dist < minDist && dist > 0.0001) {
      const nx = dx / dist;
      const ny = dy / dist;
      puck.x = p.x + nx * (minDist + 1);
      puck.y = p.y + ny * (minDist + 1);

      const relVx = puck.vx - p.vx * 0.7;
      const relVy = puck.vy - p.vy * 0.7;
      const vn = relVx * nx + relVy * ny;
      if (vn < 0) {
        const bounce = -1.78 * vn;
        puck.vx += nx * bounce + p.vx * 0.25;
        puck.vy += ny * bounce + p.vy * 0.25;
      } else {
        puck.vx += nx * 160 + p.vx * 0.35;
        puck.vy += ny * 160 + p.vy * 0.35;
      }
      const spd = Math.hypot(puck.vx, puck.vy);
      const maxSpd = 840;
      if (spd > maxSpd) {
        puck.vx = (puck.vx / spd) * maxSpd;
        puck.vy = (puck.vy / spd) * maxSpd;
      }
      if (spd < 180) {
        puck.vx += nx * 140;
        puck.vy += ny * 140;
      }
      audio.bounce(Math.min(1.5, 0.8 + spd / 900));
      host.fx.burst(p.x + nx * PAD_R, p.y + ny * PAD_R, color, 10, 170);
      host.fx.ring(puck.x, puck.y, '#FFFFFF', 32);
      if (spd > 520) host.fx.shake(5, 0.12);
    }
  }

  function goal(scorer) {
    if (scorer === 'red') redScore += 1;
    else blueScore += 1;
    onScoreChange(redScore, blueScore);
    audio.score();
    host.fx.burst(W / 2, scorer === 'red' ? 18 : H - 18, scorer === 'red' ? '#FF3B4E' : '#2575FF', 28, 280);
    host.fx.popText(W / 2, H / 2, 'GOAL!', scorer === 'red' ? '#FF7582' : '#6EA8FF', 40);
    host.fx.shake(10, 0.25);

    if (redScore >= TARGET || blueScore >= TARGET) {
      finished = true;
      const res = { winner: redScore > blueScore ? 'red' : 'blue', redScore, blueScore };
      setTimeout(() => {
        if (isOnline) netClient.send('fin', res);
        onFinish(res);
      }, 500);
      return;
    }
    resetPuck(scorer === 'red' ? 'blue' : 'red');
    resetTimer = 0.7;
  }

  const host = createCanvasHost(container, {
    net: isOnline ? {
      client: netClient,
      role: localRole,
      flipGuest: true,
      pack: () => [
        Math.round(red.x), Math.round(red.y),
        Math.round(blue.x), Math.round(blue.y),
        Math.round(puck.x), Math.round(puck.y),
        redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        [red.x, red.y, blue.x, blue.y, puck.x, puck.y] = s;
        if (s[6] !== redScore || s[7] !== blueScore) {
          redScore = s[6]; blueScore = s[7];
          onScoreChange(redScore, blueScore);
          audio.score();
        }
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (mode === '2p' && ptr.y < H / 2 && blue.ptrId === null) {
        blue.ptrId = ptr.id;
        blue.x = ptr.x; blue.y = ptr.y;
        clampMallet(blue, false);
      } else if (red.ptrId === null) {
        red.ptrId = ptr.id;
        red.x = ptr.x; red.y = ptr.y;
        clampMallet(red, true);
      }
    },
    onPointerMove(ptr) {
      if (ptr.id === red.ptrId) {
        red.x = ptr.x; red.y = ptr.y;
        clampMallet(red, true);
      } else if (ptr.id === blue.ptrId) {
        blue.x = ptr.x; blue.y = ptr.y;
        clampMallet(blue, false);
      }
    },
    onPointerUp(ptr) {
      if (ptr.id === red.ptrId) red.ptrId = null;
      if (ptr.id === blue.ptrId) blue.ptrId = null;
    },
    onUpdate(dt) {
      if (finished) return;

      const kSpd = 380;
      if (host.keys.has('KeyA')) red.x -= kSpd * dt;
      if (host.keys.has('KeyD')) red.x += kSpd * dt;
      if (host.keys.has('KeyW')) red.y -= kSpd * dt;
      if (host.keys.has('KeyS')) red.y += kSpd * dt;
      clampMallet(red, true);

      if (mode === '2p') {
        if (host.keys.has('ArrowLeft')) blue.x -= kSpd * dt;
        if (host.keys.has('ArrowRight')) blue.x += kSpd * dt;
        if (host.keys.has('ArrowUp')) blue.y -= kSpd * dt;
        if (host.keys.has('ArrowDown')) blue.y += kSpd * dt;
        clampMallet(blue, false);
      } else {
        // AI for Blue
        let tx = W / 2;
        let ty = 95;
        if (puck.y < H / 2 + 20) {
          if (puck.y > blue.y + 8) {
            tx = puck.x;
            ty = Math.min(H / 2 - PAD_R - 8, puck.y - 12);
          } else {
            tx = puck.x < W / 2 ? Math.min(W - 44, puck.x + 58) : Math.max(44, puck.x - 58);
            ty = Math.max(46, puck.y - 38);
          }
        } else {
          tx = W / 2 + (puck.x - W / 2) * aiCfg.agg * 0.65;
          ty = 96;
        }
        const dx = tx - blue.x;
        const dy = ty - blue.y;
        const d = Math.hypot(dx, dy);
        if (d > 2) {
          const step = Math.min(d, aiCfg.speed * dt);
          blue.x += (dx / d) * step;
          blue.y += (dy / d) * step;
        }
        clampMallet(blue, false);
      }

      red.vx = (red.x - red.lastX) / dt;
      red.vy = (red.y - red.lastY) / dt;
      red.lastX = red.x; red.lastY = red.y;

      blue.vx = (blue.x - blue.lastX) / dt;
      blue.vy = (blue.y - blue.lastY) / dt;
      blue.lastX = blue.x; blue.lastY = blue.y;

      if (resetTimer > 0) {
        resetTimer -= dt;
        return;
      }

      puck.x += puck.vx * dt;
      puck.y += puck.vy * dt;
      const damp = Math.pow(0.86, dt);
      puck.vx *= damp;
      puck.vy *= damp;

      // Side walls
      if (puck.x - PUCK_R < 10) {
        puck.x = 10 + PUCK_R;
        puck.vx = Math.abs(puck.vx) * 0.92;
        audio.bounce(0.65);
      } else if (puck.x + PUCK_R > W - 10) {
        puck.x = W - 10 - PUCK_R;
        puck.vx = -Math.abs(puck.vx) * 0.92;
        audio.bounce(0.65);
      }

      const goalLeft = (W - GOAL_W) / 2;
      const goalRight = (W + GOAL_W) / 2;
      const inGoalX = puck.x > goalLeft + 4 && puck.x < goalRight - 4;

      if (puck.y - PUCK_R < 10) {
        if (inGoalX) {
          if (puck.y < -PUCK_R * 0.4) { goal('red'); return; }
        } else {
          puck.y = 10 + PUCK_R;
          puck.vy = Math.abs(puck.vy) * 0.92;
          audio.bounce(0.65);
        }
      } else if (puck.y + PUCK_R > H - 10) {
        if (inGoalX) {
          if (puck.y > H + PUCK_R * 0.4) { goal('blue'); return; }
        } else {
          puck.y = H - 10 - PUCK_R;
          puck.vy = -Math.abs(puck.vy) * 0.92;
          audio.bounce(0.65);
        }
      }

      resolveHit(red, '#FF7582');
      resolveHit(blue, '#7CB4FF');

      // Anti-stuck push in corners
      if (Math.hypot(puck.vx, puck.vy) < 25) {
        if (puck.x < 40 || puck.x > W - 40) puck.vx += puck.x < W / 2 ? 25 : -25;
      }
    },
    onDraw(ctx) {
      // Glossy ice rink background (overscan for clean shake)
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#F0FAFF');
      grad.addColorStop(0.5, '#D4EEFF');
      grad.addColorStop(1, '#F0FAFF');
      ctx.fillStyle = grad;
      ctx.fillRect(-24, -24, W + 48, H + 48);

      // Diagonal ice gloss sheen
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(0, 120); ctx.lineTo(W, 20); ctx.lineTo(W, 95); ctx.lineTo(0, 195); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 560); ctx.lineTo(W, 460); ctx.lineTo(W, 530); ctx.lineTo(0, 630); ctx.closePath(); ctx.fill();

      // Tactile split rim walls (Blue top half, Red bottom half)
      ctx.strokeStyle = '#2575FF';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(6, H / 2); ctx.lineTo(6, 6); ctx.lineTo(W - 6, 6); ctx.lineTo(W - 6, H / 2);
      ctx.stroke();
      ctx.strokeStyle = '#FF3B4E';
      ctx.beginPath();
      ctx.moveTo(6, H / 2); ctx.lineTo(6, H - 6); ctx.lineTo(W - 6, H - 6); ctx.lineTo(W - 6, H / 2);
      ctx.stroke();
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 3;
      ctx.strokeRect(11, 11, W - 22, H - 22);

      // Center line and circle
      ctx.strokeStyle = 'rgba(255, 59, 78, 0.5)';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(12, H / 2); ctx.lineTo(W - 12, H / 2); ctx.stroke();

      ctx.fillStyle = 'rgba(37, 117, 255, 0.08)';
      ctx.strokeStyle = 'rgba(37, 117, 255, 0.5)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, 62, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Goal creases
      const goalLeft = (W - GOAL_W) / 2;
      ctx.strokeStyle = 'rgba(37, 117, 255, 0.5)';
      ctx.beginPath(); ctx.arc(W / 2, 12, GOAL_W / 2, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 59, 78, 0.5)';
      ctx.beginPath(); ctx.arc(W / 2, H - 12, GOAL_W / 2, Math.PI, Math.PI * 2); ctx.stroke();

      // Recessed goal slots
      ctx.fillStyle = '#1E2436';
      ctx.beginPath(); ctx.roundRect(goalLeft, -2, GOAL_W, 16, [0, 0, 8, 8]); ctx.fill();
      ctx.beginPath(); ctx.roundRect(goalLeft, H - 14, GOAL_W, 16, [8, 8, 0, 0]); ctx.fill();

      // Goal posts
      ctx.fillStyle = '#FFD34D';
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 2.5;
      for (const gx of [goalLeft, goalLeft + GOAL_W]) {
        ctx.beginPath(); ctx.arc(gx, 11, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(gx, H - 11, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      // 3D-layered tactile mallets
      const drawMallet = (p, outer, inner, rim) => {
        ctx.save();
        ctx.fillStyle = 'rgba(30, 36, 54, 0.2)';
        ctx.beginPath(); ctx.arc(p.x, p.y + 6, PAD_R, 0, Math.PI * 2); ctx.fill();

        ctx.fillStyle = rim;
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.arc(p.x, p.y + 2.5, PAD_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        ctx.fillStyle = outer;
        ctx.beginPath(); ctx.arc(p.x, p.y, PAD_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        ctx.fillStyle = inner;
        ctx.beginPath(); ctx.arc(p.x, p.y, PAD_R * 0.56, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, PAD_R * 0.56, Math.PI * 1.1, Math.PI * 1.8); ctx.stroke();

        // Center grip knob
        ctx.fillStyle = outer;
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y - 2, PAD_R * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath(); ctx.ellipse(p.x - 3, p.y - 5, 4, 2.5, -0.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      };
      drawMallet(blue, '#2575FF', '#8CBCFF', '#144DC4');
      drawMallet(red, '#FF3B4E', '#FF99A4', '#C41C30');

      // Metallic-rimmed puck
      ctx.fillStyle = 'rgba(30,36,54,0.22)';
      ctx.beginPath(); ctx.arc(puck.x, puck.y + 5, PUCK_R, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = '#1E2436';
      ctx.strokeStyle = '#FFD34D';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(puck.x, puck.y, PUCK_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.beginPath(); ctx.arc(puck.x, puck.y, PUCK_R * 0.45, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.ellipse(puck.x - 4, puck.y - 5, 5, 2.5, -0.5, 0, Math.PI * 2); ctx.fill();
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
