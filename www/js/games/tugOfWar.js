import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';

export function createTugOfWar(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const TARGET = 2; // Best of 3
  const W = 420, H = 740;
  const CX = W / 2, CY = H / 2;
  const WIN_DIST = 155;

  let redScore = 0, blueScore = 0;
  let finished = false;
  let roundPause = 0;
  let ropeY = 0; // + toward red win, - toward blue win
  let surgeTimer = 4.5;
  let surgeActive = 0;
  let aiTapTimer = 0;

  const aiRate = { easy: 4.1, normal: 6.2, hard: 8.6 }[difficulty] || 6.2;

  function pull(side) {
    if (finished || roundPause > 0) return;
    const power = surgeActive > 0 ? 22 : 12.5;
    if (side === 'red') {
      ropeY += power;
      host.fx.burst(CX, CY + ropeY + 26, '#FF7582', 4, 80);
    } else {
      ropeY -= power;
      host.fx.burst(CX, CY + ropeY - 26, '#7CB4FF', 4, 80);
    }
    audio.tap();

    if (ropeY >= WIN_DIST) endRound('red');
    else if (ropeY <= -WIN_DIST) endRound('blue');
  }

  function endRound(winner) {
    if (winner === 'red') redScore += 1;
    else blueScore += 1;
    onScoreChange(redScore, blueScore);
    audio.score();
    host.fx.burst(CX, CY, winner === 'red' ? '#FF3B4E' : '#2575FF', 28, 250);
    host.fx.popText(CX, CY, `${winner === 'red' ? opts.redName : opts.blueName} 拉赢!`, winner === 'red' ? '#FF7582' : '#7CB4FF', 30);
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
      pack: () => [Math.round(ropeY), Number(surgeActive.toFixed(2)), redScore, blueScore],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        ropeY = s[0]; surgeActive = s[1];
        if (s[2] !== redScore || s[3] !== blueScore) {
          redScore = s[2]; blueScore = s[3];
          onScoreChange(redScore, blueScore);
          audio.score();
        }
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (ptr.y < CY) {
        if (mode === '2p') pull('blue');
      } else {
        pull('red');
      }
    },
    onKeyDown(code) {
      if (code === 'Space') pull('red');
      if (mode === '2p' && code === 'Enter') pull('blue');
    },
    onUpdate(dt) {
      if (finished) return;
      if (roundPause > 0) {
        roundPause -= dt;
        if (roundPause <= 0) {
          ropeY = 0;
          surgeTimer = 4;
          surgeActive = 0;
        }
        return;
      }

      if (surgeActive > 0) {
        surgeActive -= dt;
      } else {
        surgeTimer -= dt;
        if (surgeTimer <= 0) {
          surgeActive = 2.0;
          surgeTimer = 5.0 + Math.random() * 2;
          audio.whistle();
          host.fx.popText(CX, CY, '双倍拉力 2×!', '#FFD34D', 26);
        }
      }

      if (mode === 'ai') {
        aiTapTimer -= dt;
        if (aiTapTimer <= 0) {
          const boost = surgeActive > 0 ? 1.2 : 1.0;
          aiTapTimer = (1 / (aiRate * boost)) * (0.75 + Math.random() * 0.5);
          pull('blue');
        }
      }
    },
    onDraw(ctx) {
      // Bright split meadow / turf arena (overscan)
      ctx.fillStyle = '#E1EEFF';
      ctx.fillRect(-24, -24, W + 48, CY + 24);
      ctx.fillStyle = '#FFE5E8';
      ctx.fillRect(-24, CY, W + 48, CY + 24);

      // Subtle grass lane stripes
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(CX - 76, -24, 152, H + 48);

      // Win threshold lines
      ctx.strokeStyle = 'rgba(37,117,255,0.5)';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.moveTo(0, CY - WIN_DIST); ctx.lineTo(W, CY - WIN_DIST); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,59,78,0.5)';
      ctx.beginPath(); ctx.moveTo(0, CY + WIN_DIST); ctx.lineTo(W, CY + WIN_DIST); ctx.stroke();
      ctx.setLineDash([]);

      // Center line
      ctx.strokeStyle = surgeActive > 0 ? '#FFB800' : '#1E2436';
      ctx.lineWidth = surgeActive > 0 ? 7 : 4;
      ctx.beginPath(); ctx.moveTo(0, CY); ctx.lineTo(W, CY); ctx.stroke();

      // Tactile braided rope shadow + strands
      const ropeTop = CY + ropeY - 220;
      const ropeBot = CY + ropeY + 220;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(30,36,54,0.18)';
      ctx.lineWidth = 18;
      ctx.beginPath(); ctx.moveTo(CX + 2, ropeTop + 4); ctx.lineTo(CX + 2, ropeBot + 4); ctx.stroke();
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 19;
      ctx.beginPath(); ctx.moveTo(CX, ropeTop); ctx.lineTo(CX, ropeBot); ctx.stroke();
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 12;
      ctx.setLineDash([14, 12]);
      ctx.beginPath(); ctx.moveTo(CX, ropeTop); ctx.lineTo(CX, ropeBot); ctx.stroke();
      ctx.setLineDash([]);

      // Ribbon flag on rope center
      ctx.fillStyle = '#FFD34D';
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(CX, CY + ropeY - 12); ctx.lineTo(CX + 42, CY + ropeY); ctx.lineTo(CX, CY + ropeY + 12);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      // Cute illustrated puller characters
      const drawPuller = (y, color, isRed) => {
        ctx.save();
        ctx.translate(CX, y);
        if (!isRed) ctx.rotate(Math.PI);
        // Shadow
        ctx.fillStyle = 'rgba(30,36,54,0.18)';
        ctx.beginPath(); ctx.ellipse(0, 12, 34, 24, 0, 0, Math.PI * 2); ctx.fill();
        // Arms gripping rope
        ctx.fillStyle = '#FFD3B6';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(-14, -22, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(14, -22, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // Shoulders/jersey
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.roundRect(-34, -14, 68, 34, 17); ctx.fill(); ctx.stroke();
        // Head
        ctx.fillStyle = '#FFD3B6';
        ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // Headband
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(0, 0, 19, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      };
      drawPuller(ropeTop + 18, '#2575FF', false);
      drawPuller(ropeBot - 18, '#FF3B4E', true);

      // Pill labels
      const drawBadge = (y, text, bg, rot = false) => {
        ctx.save();
        ctx.translate(CX, y);
        if (rot) ctx.rotate(Math.PI);
        ctx.font = '900 15px -apple-system, sans-serif';
        const tw = ctx.measureText(text).width + 28;
        ctx.fillStyle = bg;
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.roundRect(-tw / 2, -16, tw, 32, 16); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(text, 0, 1);
        ctx.restore();
      };

      drawBadge(H - 52, surgeActive > 0 ? '⚡ 双倍拉力！疯狂连点！' : '疯狂连点拉绳！', surgeActive > 0 ? '#D98200' : '#FF3B4E');
      if (mode === '2p') {
        drawBadge(52, surgeActive > 0 ? '⚡ 双倍拉力！疯狂连点！' : '疯狂连点拉绳！', surgeActive > 0 ? '#D98200' : '#2575FF', true);
      } else {
        drawBadge(52, '🤖 AI 正在全力拔河', '#2575FF');
      }
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
