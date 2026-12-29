import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';

export function createSpinnerWar(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const TARGET = 3;
  const W = 420, H = 740;
  const CX = W / 2, CY = H / 2;
  const BASE_RING_R = 178;
  const TOP_R = 29;

  let redScore = 0, blueScore = 0;
  let finished = false;
  let roundPause = 0;
  let ringR = BASE_RING_R;

  const red = { x: CX, y: CY + 96, vx: 0, vy: 0, spin: 0, angle: 0, ptrId: null, tx: CX, ty: CY + 96, dashCd: 0 };
  const blue = { x: CX, y: CY - 96, vx: 0, vy: 0, spin: 0, angle: 0, ptrId: null, tx: CX, ty: CY - 96, dashCd: 0 };

  const aiSpd = { easy: 320, normal: 460, hard: 610 }[difficulty] || 460;

  function resetRound() {
    ringR = BASE_RING_R;
    red.x = CX; red.y = CY + 96; red.vx = 0; red.vy = 0; red.tx = red.x; red.ty = red.y; red.dashCd = 0;
    blue.x = CX; blue.y = CY - 96; blue.vx = 0; blue.vy = 0; blue.tx = blue.x; blue.ty = blue.y; blue.dashCd = 0;
  }

  function endRound(winner) {
    if (winner === 'red') redScore += 1;
    else blueScore += 1;
    onScoreChange(redScore, blueScore);
    audio.score();
    const loser = winner === 'red' ? blue : red;
    host.fx.burst(loser.x, loser.y, winner === 'red' ? '#FF3B4E' : '#2575FF', 26, 260);
    host.fx.popText(CX, CY, `${winner === 'red' ? opts.redName : opts.blueName} 击飞!`, winner === 'red' ? '#FF7582' : '#7CB4FF', 28);
    host.fx.shake(11, 0.28);

    if (redScore >= TARGET || blueScore >= TARGET) {
      finished = true;
      const res = { winner: redScore > blueScore ? 'red' : 'blue', redScore, blueScore };
      setTimeout(() => {
        if (isOnline) netClient.send('fin', res);
        onFinish(res);
      }, 550);
    } else {
      roundPause = 1.05;
    }
  }

  const host = createCanvasHost(container, {
    net: isOnline ? {
      client: netClient,
      role: localRole,
      flipGuest: true,
      pack: () => [
        Math.round(red.x), Math.round(red.y), Number(red.angle.toFixed(2)),
        Math.round(blue.x), Math.round(blue.y), Number(blue.angle.toFixed(2)),
        Math.round(ringR), redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        [red.x, red.y, red.angle, blue.x, blue.y, blue.angle, ringR] = s;
        if (s[7] !== redScore || s[8] !== blueScore) {
          redScore = s[7]; blueScore = s[8];
          onScoreChange(redScore, blueScore);
          audio.score();
        }
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (mode === '2p' && ptr.y < H / 2 && blue.ptrId === null) {
        blue.ptrId = ptr.id;
        blue.tx = ptr.x; blue.ty = ptr.y;
      } else if (red.ptrId === null) {
        red.ptrId = ptr.id;
        red.tx = ptr.x; red.ty = ptr.y;
      }
    },
    onPointerMove(ptr) {
      if (ptr.id === red.ptrId) { red.tx = ptr.x; red.ty = ptr.y; }
      if (ptr.id === blue.ptrId) { blue.tx = ptr.x; blue.ty = ptr.y; }
    },
    onPointerUp(ptr) {
      if (ptr.id === red.ptrId) red.ptrId = null;
      if (ptr.id === blue.ptrId) blue.ptrId = null;
    },
    onUpdate(dt) {
      if (finished) return;
      if (roundPause > 0) {
        roundPause -= dt;
        if (roundPause <= 0) resetRound();
        return;
      }

      // Slowly shrink safe arena to keep rounds intense
      ringR = Math.max(108, ringR - 5.5 * dt);

      // Steering forces
      const steer = (t, fx, fy, accel) => {
        t.vx += fx * accel * dt;
        t.vy += fy * accel * dt;
      };

      // Red input
      let rx = 0, ry = 0;
      if (red.ptrId !== null) {
        const dx = red.tx - red.x, dy = red.ty - red.y;
        const d = Math.hypot(dx, dy);
        if (d > 8) { rx = dx / d; ry = dy / d; }
      } else {
        if (host.keys.has('KeyA')) rx -= 1;
        if (host.keys.has('KeyD')) rx += 1;
        if (host.keys.has('KeyW')) ry -= 1;
        if (host.keys.has('KeyS')) ry += 1;
      }
      if (rx || ry) {
        const m = Math.hypot(rx, ry);
        steer(red, rx / m, ry / m, 640);
      }

      // Blue input or AI
      let bx = 0, by = 0;
      if (mode === '2p') {
        if (blue.ptrId !== null) {
          const dx = blue.tx - blue.x, dy = blue.ty - blue.y;
          const d = Math.hypot(dx, dy);
          if (d > 8) { bx = dx / d; by = dy / d; }
        } else {
          if (host.keys.has('ArrowLeft')) bx -= 1;
          if (host.keys.has('ArrowRight')) bx += 1;
          if (host.keys.has('ArrowUp')) by -= 1;
          if (host.keys.has('ArrowDown')) by += 1;
        }
        if (bx || by) {
          const m = Math.hypot(bx, by);
          steer(blue, bx / m, by / m, 640);
        }
      } else {
        const distFromCenter = Math.hypot(blue.x - CX, blue.y - CY);
        if (distFromCenter > ringR * 0.72) {
          const dx = CX - blue.x, dy = CY - blue.y;
          const m = Math.hypot(dx, dy) || 1;
          steer(blue, dx / m, dy / m, aiSpd * 1.25);
        } else {
          const dx = red.x - blue.x, dy = red.y - blue.y;
          const m = Math.hypot(dx, dy) || 1;
          steer(blue, dx / m, dy / m, aiSpd);
        }
      }

      for (const t of [red, blue]) {
        t.x += t.vx * dt;
        t.y += t.vy * dt;
        const damp = Math.pow(0.32, dt);
        t.vx *= damp;
        t.vy *= damp;
        t.angle += (12 + Math.hypot(t.vx, t.vy) * 0.04) * dt;
      }

      // Elastic collision with knockback + sparks
      const dx = red.x - blue.x;
      const dy = red.y - blue.y;
      const d = Math.hypot(dx, dy);
      const minD = TOP_R * 2;
      if (d < minD && d > 0.001) {
        const nx = dx / d;
        const ny = dy / d;
        const overlap = (minD - d) * 0.5;
        red.x += nx * overlap; red.y += ny * overlap;
        blue.x -= nx * overlap; blue.y -= ny * overlap;

        const rSpd = Math.hypot(red.vx, red.vy);
        const bSpd = Math.hypot(blue.vx, blue.vy);
        const push = 260 + (rSpd + bSpd) * 0.48;
        red.vx += nx * (push + bSpd * 0.3);
        red.vy += ny * (push + bSpd * 0.3);
        blue.vx -= nx * (push + rSpd * 0.3);
        blue.vy -= ny * (push + rSpd * 0.3);

        audio.clang();
        host.fx.burst((red.x + blue.x) / 2, (red.y + blue.y) / 2, '#FFD34D', 14, 240);
        host.fx.ring((red.x + blue.x) / 2, (red.y + blue.y) / 2, '#FFFFFF', 40);
        host.fx.shake(7, 0.14);
        host.freeze(0.03);
      }

      // Check ring out
      if (Math.hypot(red.x - CX, red.y - CY) > ringR + 8) endRound('blue');
      else if (Math.hypot(blue.x - CX, blue.y - CY) > ringR + 8) endRound('red');
    },
    onDraw(ctx) {
      // Bright airy stadium studio background (overscan)
      const bg = ctx.createRadialGradient(CX, CY, 40, CX, CY, 440);
      bg.addColorStop(0, '#F5F8FF');
      bg.addColorStop(1, '#CBD8EC');
      ctx.fillStyle = bg;
      ctx.fillRect(-24, -24, W + 48, H + 48);

      // Subtle outer drop-zone ring warning
      ctx.strokeStyle = 'rgba(255, 59, 78, 0.32)';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.arc(CX, CY, BASE_RING_R, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);

      // Bowl shadow
      ctx.fillStyle = 'rgba(30, 36, 54, 0.16)';
      ctx.beginPath(); ctx.arc(CX, CY + 10, ringR + 4, 0, Math.PI * 2); ctx.fill();

      // Tactile stadium bowl
      const bowl = ctx.createRadialGradient(CX, CY - 20, 12, CX, CY, ringR);
      bowl.addColorStop(0, '#FFFFFF');
      bowl.addColorStop(0.7, '#E3ECF8');
      bowl.addColorStop(1, '#B8CBE6');
      ctx.fillStyle = bowl;
      ctx.strokeStyle = '#FFB800';
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.arc(CX, CY, ringR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(CX, CY, ringR + 4.5, 0, Math.PI * 2); ctx.stroke();

      // Concentric arena tracks
      ctx.strokeStyle = 'rgba(37, 117, 255, 0.18)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(CX, CY, ringR * 0.58, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(CX, CY, 24, 0, Math.PI * 2); ctx.stroke();

      // Control hint text
      ctx.fillStyle = 'rgba(30, 36, 54, 0.55)';
      ctx.font = '800 13px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('拖动本方半区控制陀螺撞飞对手', CX, H - 36);
      if (mode === '2p') {
        ctx.save();
        ctx.translate(CX, 36);
        ctx.rotate(Math.PI);
        ctx.fillText('拖动本方半区控制陀螺撞飞对手', 0, 0);
        ctx.restore();
      }

      // Glossy 3D spinning top
      const drawTop = (t, main, light, rim) => {
        ctx.save();
        ctx.translate(t.x, t.y);
        // Subtle spin ring blur
        ctx.strokeStyle = light;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, TOP_R + 7, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.fillStyle = 'rgba(30,36,54,0.22)';
        ctx.beginPath(); ctx.arc(0, 7, TOP_R, 0, Math.PI * 2); ctx.fill();

        ctx.rotate(t.angle);
        ctx.fillStyle = main;
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        const spikes = 8;
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? TOP_R + 4 : TOP_R - 7;
          const a = (Math.PI * i) / spikes;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = rim;
        ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = light;
        ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.arc(-2.5, -2.5, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      };

      drawTop(blue, '#2575FF', '#A8CDFF', '#1D4ED8');
      drawTop(red, '#FF3B4E', '#FFAEB7', '#C81E32');
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
