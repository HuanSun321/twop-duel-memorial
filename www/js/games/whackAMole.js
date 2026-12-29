import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';

export function createWhackAMole(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const W = 420, H = 740;
  const DURATION = 30;
  const HOLE_R = 40;

  let redScore = 0, blueScore = 0;
  let timeLeft = DURATION;
  let finished = false;
  let spawnTimer = 0.55;

  const makeHoles = (startY) => {
    const arr = [];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        arr.push({
          x: 84 + c * 126,
          y: startY + r * 122,
          kind: null, // normal | gold | bomb
          timer: 0,
          pop: 0
        });
      }
    }
    return arr;
  };

  const blueHoles = makeHoles(128);
  const redHoles = makeHoles(H - 250);

  const aiCfg = {
    easy: { react: 0.72, hitChance: 0.65, bombAvoid: 0.6 },
    normal: { react: 0.48, hitChance: 0.82, bombAvoid: 0.85 },
    hard: { react: 0.28, hitChance: 0.96, bombAvoid: 0.98 }
  }[difficulty] || { react: 0.48, hitChance: 0.82, bombAvoid: 0.85 };

  function spawnWave() {
    const freeIdx = [];
    for (let i = 0; i < 6; i++) {
      if (!redHoles[i].kind && !blueHoles[i].kind) freeIdx.push(i);
    }
    if (freeIdx.length === 0) return;
    const idx = freeIdx[Math.floor(Math.random() * freeIdx.length)];
    const r = Math.random();
    const kind = r < 0.2 ? 'bomb' : r < 0.36 ? 'gold' : 'normal';
    const life = kind === 'gold' ? 0.95 : 1.25;
    redHoles[idx].kind = kind; redHoles[idx].timer = life; redHoles[idx].pop = 0;
    blueHoles[idx].kind = kind; blueHoles[idx].timer = life; blueHoles[idx].pop = 0;
    blueHoles[idx].aiReact = aiCfg.react * (0.7 + Math.random() * 0.6);
  }

  function whack(holes, idx, side) {
    const h = holes[idx];
    if (!h || !h.kind) return;
    const kind = h.kind;
    h.kind = null;
    h.timer = 0;

    let delta = 1;
    if (kind === 'gold') delta = 3;
    else if (kind === 'bomb') delta = -2;

    if (side === 'red') redScore = Math.max(0, redScore + delta);
    else blueScore = Math.max(0, blueScore + delta);
    onScoreChange(redScore, blueScore);

    if (kind === 'bomb') {
      audio.explosion();
      host.fx.burst(h.x, h.y, '#FF4757', 16, 170);
      host.fx.popText(h.x, h.y - 16, '-2', '#FF7582', 26);
      host.fx.shake(8, 0.18);
    } else if (kind === 'gold') {
      audio.score();
      host.fx.burst(h.x, h.y, '#FFD34D', 18, 180);
      host.fx.popText(h.x, h.y - 16, '+3', '#FFD34D', 28);
    } else {
      audio.pop();
      host.fx.burst(h.x, h.y, '#FFFFFF', 9, 120);
      host.fx.popText(h.x, h.y - 16, '+1', '#18C97E', 24);
    }
  }

  const host = createCanvasHost(container, {
    net: isOnline ? {
      client: netClient,
      role: localRole,
      flipGuest: true,
      pack: () => [
        Number(timeLeft.toFixed(1)),
        redHoles.map((h) => [h.kind, Number(h.pop.toFixed(2))]),
        blueHoles.map((h) => [h.kind, Number(h.pop.toFixed(2))]),
        redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        timeLeft = s[0];
        s[1].forEach(([kind, pop], i) => { redHoles[i].kind = kind; redHoles[i].pop = pop; });
        s[2].forEach(([kind, pop], i) => { blueHoles[i].kind = kind; blueHoles[i].pop = pop; });
        if (s[3] !== redScore || s[4] !== blueScore) {
          redScore = s[3]; blueScore = s[4];
          onScoreChange(redScore, blueScore);
          audio.pop();
        }
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (ptr.y > H / 2) {
        for (let i = 0; i < redHoles.length; i++) {
          const h = redHoles[i];
          if (Math.hypot(ptr.x - h.x, ptr.y - h.y) <= HOLE_R + 14) {
            whack(redHoles, i, 'red');
            return;
          }
        }
      } else if (mode === '2p') {
        for (let i = 0; i < blueHoles.length; i++) {
          const h = blueHoles[i];
          if (Math.hypot(ptr.x - h.x, ptr.y - h.y) <= HOLE_R + 14) {
            whack(blueHoles, i, 'blue');
            return;
          }
        }
      }
    },
    onUpdate(dt) {
      if (finished) return;
      timeLeft -= dt;
      if (timeLeft <= 0) {
        timeLeft = 0;
        finished = true;
        audio.victory();
        const winner = redScore > blueScore ? 'red' : blueScore > redScore ? 'blue' : 'draw';
        const res = { winner, redScore, blueScore };
        setTimeout(() => {
          if (isOnline) netClient.send('fin', res);
          onFinish(res);
        }, 420);
        return;
      }

      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnWave();
        spawnTimer = Math.max(0.36, 0.72 - (DURATION - timeLeft) * 0.012);
      }

      for (let i = 0; i < 6; i++) {
        for (const h of [redHoles[i], blueHoles[i]]) {
          if (h.kind) {
            h.timer -= dt;
            h.pop = Math.min(1, h.pop + dt * 7);
            if (h.timer <= 0) h.kind = null;
          }
        }
        if (mode === 'ai' && blueHoles[i].kind) {
          blueHoles[i].aiReact -= dt;
          if (blueHoles[i].aiReact <= 0) {
            const isBomb = blueHoles[i].kind === 'bomb';
            if ((isBomb && Math.random() > aiCfg.bombAvoid) || (!isBomb && Math.random() < aiCfg.hitChance)) {
              whack(blueHoles, i, 'blue');
            } else {
              blueHoles[i].aiReact = 10; // ignore
            }
          }
        }
      }
    },
    onDraw(ctx) {
      // Bright sunny meadow lawn (overscan)
      ctx.fillStyle = '#53C968';
      ctx.fillRect(-24, -24, W + 48, H + 48);
      ctx.fillStyle = '#3EB055';
      ctx.fillRect(-24, H / 2 - 22, W + 48, 44);

      // Timer badge in center
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.roundRect(W / 2 - 58, H / 2 - 24, 116, 48, 24); ctx.fill(); ctx.stroke();
      ctx.fillStyle = timeLeft <= 5 ? '#E02438' : '#1E2436';
      ctx.font = '900 26px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.ceil(timeLeft)}s`, W / 2, H / 2 + 1);

      // Soft rounded turf frames
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.strokeStyle = '#2575FF';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.roundRect(12, 62, W - 24, 270, 22); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#FF3B4E';
      ctx.beginPath(); ctx.roundRect(12, H - 332, W - 24, 270, 22); ctx.fill(); ctx.stroke();

      const drawHole = (h, rotated = false) => {
        // Raised dirt mound rim
        ctx.fillStyle = '#9C6233';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(h.x, h.y + 15, HOLE_R + 5, HOLE_R * 0.52, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // Dark burrow inside
        ctx.fillStyle = '#4A2511';
        ctx.beginPath(); ctx.ellipse(h.x, h.y + 12, HOLE_R - 2, HOLE_R * 0.42, 0, 0, Math.PI * 2); ctx.fill();

        if (h.kind) {
          const lift = h.pop * 26;
          ctx.save();
          ctx.translate(h.x, h.y + 10 - lift);
          if (rotated) ctx.rotate(Math.PI);
          if (h.kind === 'bomb') {
            ctx.fillStyle = '#2D3748';
            ctx.strokeStyle = '#1E2436';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#FF4757';
            ctx.beginPath(); ctx.arc(-6, -7, 4, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#FFD34D';
            ctx.font = '900 20px sans-serif';
            ctx.fillText('💣', 0, 3);
          } else {
            ctx.fillStyle = h.kind === 'gold' ? '#FFB800' : '#B57649';
            ctx.strokeStyle = '#1E2436';
            ctx.lineWidth = 3.2;
            ctx.beginPath(); ctx.arc(0, 0, 26, Math.PI, Math.PI * 2); ctx.lineTo(26, 20); ctx.lineTo(-26, 20); ctx.closePath(); ctx.fill(); ctx.stroke();
            // Highlight belly sheen
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.beginPath(); ctx.ellipse(-10, -8, 6, 10, 0.3, 0, Math.PI * 2); ctx.fill();
            // Rosy cheeks
            ctx.fillStyle = '#FF99AA';
            ctx.beginPath(); ctx.ellipse(-14, 5, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(14, 5, 5, 3, 0, 0, Math.PI * 2); ctx.fill();
            // Glossy eyes
            ctx.fillStyle = '#1E2436';
            ctx.beginPath(); ctx.arc(-9, -4, 3.8, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(9, -4, 3.8, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath(); ctx.arc(-10, -5, 1.3, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(8, -5, 1.3, 0, Math.PI * 2); ctx.fill();
            // Pink snout
            ctx.fillStyle = '#FF8FA3';
            ctx.strokeStyle = '#1E2436';
            ctx.lineWidth = 2;
            ctx.beginPath(); ctx.ellipse(0, 5, 7.5, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            if (h.kind === 'gold') {
              ctx.fillStyle = '#FFE066';
              ctx.beginPath();
              ctx.moveTo(-14, -22); ctx.lineTo(-6, -34); ctx.lineTo(0, -24); ctx.lineTo(6, -34); ctx.lineTo(14, -22);
              ctx.closePath(); ctx.fill(); ctx.stroke();
            }
          }
          ctx.restore();
        }
      };

      blueHoles.forEach((h) => drawHole(h, mode === '2p'));
      redHoles.forEach((h) => drawHole(h, false));

      ctx.fillStyle = '#1E2436';
      ctx.font = '800 13px -apple-system, sans-serif';
      ctx.fillText('普通 +1 · 皇冠 +3 · 炸弹 -2', W / 2, H - 30);
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
