import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';

export function createKnifeHit(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const TARGET = 10;
  const W = 420, H = 740;
  const CX = W / 2, CY = H / 2;
  const LOG_R = 72;

  let redScore = 0, blueScore = 0;
  let redLives = 3, blueLives = 3;
  let finished = false;
  let logAngle = 0;
  let logSpeed = 1.65;
  let speedTimer = 2.6;
  let knives = []; // stuck: { angle, side }
  let flying = []; // { y, vy, side }
  let redCd = 0, blueCd = 0;

  const aiCdBase = { easy: 1.05, normal: 0.72, hard: 0.45 }[difficulty] || 0.72;
  const aiRisk = { easy: 0.16, normal: 0.06, hard: 0.0 }[difficulty] || 0.06;
  let aiTimer = aiCdBase;

  function endMatch(winner) {
    if (finished) return;
    finished = true;
    audio.score();
    const res = { winner, redScore, blueScore };
    setTimeout(() => {
      if (isOnline) netClient.send('fin', res);
      onFinish(res);
    }, 500);
  }

  function throwKnife(side) {
    if (finished) return;
    if (side === 'red' && redCd > 0) return;
    if (side === 'blue' && blueCd > 0) return;
    if (side === 'red') redCd = 0.22;
    else blueCd = 0.22;

    flying.push({
      y: side === 'red' ? H - 120 : 120,
      vy: side === 'red' ? -980 : 980,
      side
    });
    audio.tap();
  }

  function angleDiff(a, b) {
    return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  }

  const host = createCanvasHost(container, {
    net: isOnline ? {
      client: netClient,
      role: localRole,
      flipGuest: true,
      pack: () => [
        Number(logAngle.toFixed(3)),
        knives.map((k) => [Number(k.angle.toFixed(2)), k.side === 'red' ? 1 : 0]),
        flying.map((k) => [Math.round(k.y), k.side === 'red' ? 1 : 0]),
        redLives, blueLives, redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        logAngle = s[0];
        knives = s[1].map(([angle, r]) => ({ angle, side: r ? 'red' : 'blue' }));
        flying = s[2].map(([y, r]) => ({ y, side: r ? 'red' : 'blue' }));
        if (s[3] < redLives || s[4] < blueLives) audio.clang();
        redLives = s[3]; blueLives = s[4];
        if (s[5] !== redScore || s[6] !== blueScore) {
          redScore = s[5]; blueScore = s[6];
          onScoreChange(redScore, blueScore);
          audio.hit();
        }
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (ptr.y < CY) {
        if (mode === '2p') throwKnife('blue');
      } else {
        throwKnife('red');
      }
    },
    onKeyDown(code) {
      if (code === 'Space') throwKnife('red');
      if (mode === '2p' && code === 'Enter') throwKnife('blue');
    },
    onUpdate(dt) {
      if (finished) return;
      redCd = Math.max(0, redCd - dt);
      blueCd = Math.max(0, blueCd - dt);

      // Variable log speed / reversals
      speedTimer -= dt;
      if (speedTimer <= 0) {
        speedTimer = 2.0 + Math.random() * 2.2;
        const mag = 1.2 + Math.random() * 1.45;
        logSpeed = (Math.random() < 0.45 ? -1 : 1) * mag;
      }
      logAngle += logSpeed * dt;

      // AI throw logic
      if (mode === 'ai') {
        aiTimer -= dt;
        if (aiTimer <= 0) {
          const hitAngle = -Math.PI / 2;
          const relAngle = hitAngle - logAngle;
          const crowded = knives.some((k) => angleDiff(k.angle, relAngle) < 0.34);
          if (!crowded || Math.random() < aiRisk) {
            throwKnife('blue');
            aiTimer = aiCdBase * (0.85 + Math.random() * 0.4);
          } else {
            aiTimer = 0.08;
          }
        }
      }

      // Flying knives
      for (let i = flying.length - 1; i >= 0; i--) {
        const k = flying[i];
        k.y += k.vy * dt;
        const hitRed = k.side === 'red' && k.y <= CY + LOG_R + 6;
        const hitBlue = k.side === 'blue' && k.y >= CY - LOG_R - 6;
        if (hitRed || hitBlue) {
          flying.splice(i, 1);
          const worldAngle = k.side === 'red' ? Math.PI / 2 : -Math.PI / 2;
          const localAngle = worldAngle - logAngle;
          const clash = knives.some((ex) => angleDiff(ex.angle, localAngle) < 0.25);
          if (clash) {
            audio.clang();
            host.fx.burst(CX, k.side === 'red' ? CY + LOG_R : CY - LOG_R, '#FFD34D', 18, 220);
            host.fx.shake(10, 0.22);
            if (k.side === 'red') {
              redLives -= 1;
              host.fx.popText(CX, CY + 125, '撞刀了! -1命', '#FF7582', 22);
              if (redLives <= 0) { endMatch('blue'); return; }
            } else {
              blueLives -= 1;
              host.fx.popText(CX, CY - 125, '撞刀了! -1命', '#7CB4FF', 22);
              if (blueLives <= 0) { endMatch('red'); return; }
            }
          } else {
            knives.push({ angle: localAngle, side: k.side });
            audio.hit();
            host.fx.burst(CX, k.side === 'red' ? CY + LOG_R : CY - LOG_R, '#E2B47A', 8, 120);
            if (k.side === 'red') redScore += 1;
            else blueScore += 1;
            onScoreChange(redScore, blueScore);
            if (redScore >= TARGET) { endMatch('red'); return; }
            if (blueScore >= TARGET) { endMatch('blue'); return; }
          }
        }
      }
    },
    onDraw(ctx) {
      // Bright warm coral-cream studio backdrop (overscan)
      const bg = ctx.createRadialGradient(CX, CY, 30, CX, CY, 440);
      bg.addColorStop(0, '#FFF5E8');
      bg.addColorStop(1, '#F3D4C6');
      ctx.fillStyle = bg;
      ctx.fillRect(-24, -24, W + 48, H + 48);

      // Subtle decorative ring behind target
      ctx.strokeStyle = 'rgba(168, 102, 46, 0.14)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(CX, CY, LOG_R + 58, 0, Math.PI * 2); ctx.stroke();

      // Tactile throwing knife
      const drawKnifeShape = (x, y, angle, color) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        // Handle shadow
        ctx.fillStyle = 'rgba(30,36,54,0.18)';
        ctx.beginPath(); ctx.roundRect(-5, 13, 12, 34, 4); ctx.fill();
        // Handle
        ctx.fillStyle = color;
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.roundRect(-6.5, 10, 13, 34, 4); ctx.fill(); ctx.stroke();
        // Gold guard
        ctx.fillStyle = '#FFD34D';
        ctx.beginPath(); ctx.roundRect(-11, 5, 22, 7, 3); ctx.fill(); ctx.stroke();
        // Metallic blade
        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath(); ctx.moveTo(-6, 5); ctx.lineTo(6, 5); ctx.lineTo(0, -28); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.moveTo(-2, 4); ctx.lineTo(0, -22); ctx.lineTo(2, 4); ctx.closePath(); ctx.fill();
        ctx.restore();
      };

      for (const k of knives) {
        const wa = k.angle + logAngle;
        const kx = CX + Math.cos(wa) * (LOG_R + 14);
        const ky = CY + Math.sin(wa) * (LOG_R + 14);
        drawKnifeShape(kx, ky, wa - Math.PI / 2, k.side === 'red' ? '#FF3B4E' : '#2575FF');
      }

      for (const k of flying) {
        drawKnifeShape(CX, k.y, k.side === 'red' ? 0 : Math.PI, k.side === 'red' ? '#FF3B4E' : '#2575FF');
      }

      // Log drop shadow
      ctx.fillStyle = 'rgba(30,36,54,0.22)';
      ctx.beginPath(); ctx.arc(CX, CY + 10, LOG_R + 5, 0, Math.PI * 2); ctx.fill();

      // Tactile wooden stump target
      ctx.save();
      ctx.translate(CX, CY);
      ctx.rotate(logAngle);
      ctx.fillStyle = '#D99F60';
      ctx.strokeStyle = '#6E3B16';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(0, 0, LOG_R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, LOG_R + 5, 0, Math.PI * 2); ctx.stroke();

      ctx.strokeStyle = 'rgba(130, 74, 30, 0.35)';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(0, 0, LOG_R - 19, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, LOG_R - 38, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#B87B3E';
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      // Ready knives
      drawKnifeShape(CX, H - 96, 0, '#FF3B4E');
      drawKnifeShape(CX, 96, Math.PI, '#2575FF');

      // Lives hearts & goal hint
      ctx.font = '900 18px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FF3B4E';
      ctx.fillText('❤'.repeat(Math.max(0, redLives)), 24, H - 46);
      ctx.fillStyle = '#2575FF';
      ctx.fillText('❤'.repeat(Math.max(0, blueLives)), 24, 52);

      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(30,36,54,0.68)';
      ctx.font = '800 14px -apple-system, sans-serif';
      ctx.fillText(`先插满 ${TARGET} 把飞刀获胜`, W - 22, H - 46);
      if (mode === '2p') {
        ctx.save();
        ctx.translate(W - 22, 52);
        ctx.rotate(Math.PI);
        ctx.textAlign = 'left';
        ctx.fillText(`先插满 ${TARGET} 把飞刀获胜`, 0, 0);
        ctx.restore();
      }
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
