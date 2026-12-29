import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';

export function createSumo(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const TARGET = 3;
  const W = 420, H = 740;
  const CX = W / 2, CY = H / 2;
  const RING_R = 166;
  const R = 32;

  let redScore = 0, blueScore = 0;
  let finished = false;
  let roundPause = 0;

  const red = { x: CX, y: CY + 78, vx: 0, vy: 0, angle: -Math.PI / 2, spinDir: 1, holding: false, ptrId: null };
  const blue = { x: CX, y: CY - 78, vx: 0, vy: 0, angle: Math.PI / 2, spinDir: -1, holding: false, ptrId: null };

  const aiTol = { easy: 0.68, normal: 0.42, hard: 0.24 }[difficulty] || 0.42;

  function resetRound() {
    red.x = CX; red.y = CY + 78; red.vx = 0; red.vy = 0; red.angle = -Math.PI / 2; red.holding = false; red.ptrId = null;
    blue.x = CX; blue.y = CY - 78; blue.vx = 0; blue.vy = 0; blue.angle = Math.PI / 2; blue.holding = false; blue.ptrId = null;
  }

  function scoreRound(winner) {
    if (winner === 'red') redScore += 1;
    else blueScore += 1;
    onScoreChange(redScore, blueScore);
    audio.score();
    const loser = winner === 'red' ? blue : red;
    host.fx.burst(loser.x, loser.y, '#FFD34D', 24, 240);
    host.fx.popText(CX, CY, `${winner === 'red' ? opts.redName : opts.blueName} 胜!`, winner === 'red' ? '#FF7582' : '#7CB4FF', 30);
    host.fx.shake(10, 0.25);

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
        Math.round(red.x), Math.round(red.y), Number(red.angle.toFixed(2)), red.holding ? 1 : 0,
        Math.round(blue.x), Math.round(blue.y), Number(blue.angle.toFixed(2)), blue.holding ? 1 : 0,
        redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        red.x = s[0]; red.y = s[1]; red.angle = s[2]; red.holding = !!s[3];
        blue.x = s[4]; blue.y = s[5]; blue.angle = s[6]; blue.holding = !!s[7];
        if (s[8] !== redScore || s[9] !== blueScore) {
          redScore = s[8]; blueScore = s[9];
          onScoreChange(redScore, blueScore);
          audio.score();
        }
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (mode === '2p' && ptr.y < H / 2) {
        blue.ptrId = ptr.id;
        blue.holding = true;
      } else {
        red.ptrId = ptr.id;
        red.holding = true;
      }
    },
    onPointerUp(ptr) {
      if (ptr.id === red.ptrId) { red.ptrId = null; red.holding = false; red.spinDir *= -1; }
      if (ptr.id === blue.ptrId) { blue.ptrId = null; blue.holding = false; blue.spinDir *= -1; }
    },
    onKeyDown(code) {
      if (code === 'Space') red.holding = true;
      if (mode === '2p' && code === 'Enter') blue.holding = true;
    },
    onKeyUp(code) {
      if (code === 'Space') { red.holding = false; red.spinDir *= -1; }
      if (mode === '2p' && code === 'Enter') { blue.holding = false; blue.spinDir *= -1; }
    },
    onUpdate(dt) {
      if (finished) return;
      if (roundPause > 0) {
        roundPause -= dt;
        if (roundPause <= 0) resetRound();
        return;
      }

      if (mode === 'ai') {
        const toRedAngle = Math.atan2(red.y - blue.y, red.x - blue.x);
        const diff = Math.abs(Math.atan2(Math.sin(blue.angle - toRedAngle), Math.cos(blue.angle - toRedAngle)));
        const nearEdge = Math.hypot(blue.x - CX, blue.y - CY) > RING_R * 0.78;
        const toCenter = Math.atan2(CY - blue.y, CX - blue.x);
        const cDiff = Math.abs(Math.atan2(Math.sin(blue.angle - toCenter), Math.cos(blue.angle - toCenter)));
        blue.holding = nearEdge ? cDiff < 0.75 : diff < aiTol;
      }

      for (const p of [red, blue]) {
        if (p.holding) {
          p.vx += Math.cos(p.angle) * 560 * dt;
          p.vy += Math.sin(p.angle) * 560 * dt;
        } else {
          p.angle += p.spinDir * 3.1 * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const damp = Math.pow(0.18, dt);
        p.vx *= damp;
        p.vy *= damp;
      }

      const dx = red.x - blue.x;
      const dy = red.y - blue.y;
      const d = Math.hypot(dx, dy);
      if (d < R * 2 && d > 0.001) {
        const nx = dx / d;
        const ny = dy / d;
        const overlap = (R * 2 - d) * 0.5;
        red.x += nx * overlap; red.y += ny * overlap;
        blue.x -= nx * overlap; blue.y -= ny * overlap;

        const rForce = red.holding ? 280 : 120;
        const bForce = blue.holding ? 280 : 120;
        red.vx += nx * bForce; red.vy += ny * bForce;
        blue.vx -= nx * rForce; blue.vy -= ny * rForce;
        audio.hit();
        host.fx.burst((red.x + blue.x) / 2, (red.y + blue.y) / 2, '#FFFFFF', 10, 170);
        host.fx.shake(6, 0.12);
      }

      if (Math.hypot(red.x - CX, red.y - CY) > RING_R + 6) scoreRound('blue');
      else if (Math.hypot(blue.x - CX, blue.y - CY) > RING_R + 6) scoreRound('red');
    },
    onDraw(ctx) {
      // Bright tatami wooden surround (overscan)
      ctx.fillStyle = '#D6A468';
      ctx.fillRect(-24, -24, W + 48, H + 48);
      ctx.fillStyle = 'rgba(110,59,22,0.08)';
      for (let y = -24; y < H + 48; y += 30) ctx.fillRect(-24, y, W + 48, 2);

      // Ring shadow
      ctx.fillStyle = 'rgba(60, 34, 12, 0.22)';
      ctx.beginPath(); ctx.arc(CX, CY + 8, RING_R + 10, 0, Math.PI * 2); ctx.fill();

      // Sand Dohyo clay ring
      const clay = ctx.createRadialGradient(CX, CY - 15, 20, CX, CY, RING_R);
      clay.addColorStop(0, '#FCE5B9');
      clay.addColorStop(1, '#E9BE78');
      ctx.fillStyle = clay;
      ctx.beginPath(); ctx.arc(CX, CY, RING_R, 0, Math.PI * 2); ctx.fill();

      // Braided straw rope border
      ctx.strokeStyle = '#9C6226';
      ctx.lineWidth = 16;
      ctx.beginPath(); ctx.arc(CX, CY, RING_R, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#C98A42';
      ctx.lineWidth = 10;
      ctx.setLineDash([12, 10]);
      ctx.beginPath(); ctx.arc(CX, CY, RING_R, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(CX, CY, RING_R + 8, 0, Math.PI * 2); ctx.stroke();

      // Shikiri starting lines
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(CX - 34, CY - 16); ctx.lineTo(CX - 34, CY + 16); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(CX + 34, CY - 16); ctx.lineTo(CX + 34, CY + 16); ctx.stroke();

      // Hold prompts
      ctx.font = '900 15px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = red.holding ? '#C81E32' : 'rgba(30, 36, 54, 0.72)';
      ctx.fillText('按住本方区域向前猛冲！', CX, H - 56);
      if (mode === '2p') {
        ctx.save();
        ctx.translate(CX, 56);
        ctx.rotate(Math.PI);
        ctx.fillStyle = blue.holding ? '#1652C2' : 'rgba(30, 36, 54, 0.72)';
        ctx.fillText('按住本方区域向前猛冲！', 0, 0);
        ctx.restore();
      }

      // Cute top-down illustrated Sumo wrestler
      const drawWrestler = (p, beltColor) => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);

        // Direction arrow
        ctx.fillStyle = p.holding ? '#FFD34D' : 'rgba(30,36,54,0.45)';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(R + 22, 0); ctx.lineTo(R + 4, -10); ctx.lineTo(R + 4, 10); ctx.closePath();
        ctx.fill(); ctx.stroke();

        // Shadow
        ctx.fillStyle = 'rgba(30,36,54,0.22)';
        ctx.beginPath(); ctx.arc(0, 6, R, 0, Math.PI * 2); ctx.fill();

        // Rounded pushing hands
        const punch = p.holding ? 7 : 0;
        ctx.fillStyle = '#FFD3B6';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(R * 0.78 + punch, -16, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(R * 0.78 + punch, 16, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        // Round body
        ctx.fillStyle = '#FFD3B6';
        ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        // Mawashi belt sash
        ctx.fillStyle = beltColor;
        ctx.beginPath(); ctx.arc(0, 0, R - 2, Math.PI * 0.42, Math.PI * 1.58); ctx.closePath(); ctx.fill(); ctx.stroke();

        // Head
        ctx.fillStyle = '#FFE0C9';
        ctx.beginPath(); ctx.arc(7, 0, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        // Hair cap & topknot
        ctx.fillStyle = '#1E2436';
        ctx.beginPath(); ctx.arc(2, 0, 13, Math.PI * 0.45, Math.PI * 1.55); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(-4, 0, 7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = beltColor;
        ctx.beginPath(); ctx.arc(-2, 0, 3, 0, Math.PI * 2); ctx.fill();

        // Expressive eyes
        ctx.fillStyle = '#1E2436';
        ctx.beginPath(); ctx.arc(15, -5.5, 2.3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(15, 5.5, 2.3, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      };

      drawWrestler(blue, '#2575FF');
      drawWrestler(red, '#FF3B4E');
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
