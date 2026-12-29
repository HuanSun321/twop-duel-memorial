import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';

export function createTankBattle(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const TARGET = 5;
  const W = 420, H = 740;
  const ARENA_TOP = 112, ARENA_BOT = H - 112;
  const ARENA_L = 14, ARENA_R = W - 14;
  const TANK_R = 17;

  const walls = [
    { x: 150, y: 246, w: 120, h: 18 },
    { x: 150, y: H - 264, w: 120, h: 18 },
    { x: 64, y: 344, w: 18, h: 52 },
    { x: W - 82, y: 344, w: 18, h: 52 },
    { x: 176, y: H / 2 - 12, w: 68, h: 24 }
  ];

  // Control pad centers
  const redJoy = { cx: 88, cy: H - 56, r: 44, dx: 0, dy: 0, ptrId: null };
  const redFire = { cx: W - 76, cy: H - 56, r: 38 };
  const blueJoy = { cx: W - 88, cy: 56, r: 44, dx: 0, dy: 0, ptrId: null };
  const blueFire = { cx: 76, cy: 56, r: 38 };

  let redScore = 0, blueScore = 0;
  let finished = false;
  let bullets = [];
  let powerUp = null;
  let pwrTimer = 7;

  const red = { x: W / 2, y: ARENA_BOT - 38, angle: -Math.PI / 2, cd: 0, shield: 0, rapid: 0 };
  const blue = { x: W / 2, y: ARENA_TOP + 38, angle: Math.PI / 2, cd: 0, shield: 0, rapid: 0 };

  const aiCfg = {
    easy: { speed: 105, fireCd: 1.4, aimErr: 0.35 },
    normal: { speed: 138, fireCd: 0.9, aimErr: 0.16 },
    hard: { speed: 168, fireCd: 0.58, aimErr: 0.05 }
  }[difficulty] || { speed: 138, fireCd: 0.9, aimErr: 0.16 };
  let aiStrafe = 1;
  let aiStrafeTimer = 1.4;

  function circleRectResolve(c, r, rect) {
    const cx = Math.max(rect.x, Math.min(rect.x + rect.w, c.x));
    const cy = Math.max(rect.y, Math.min(rect.y + rect.h, c.y));
    const dx = c.x - cx;
    const dy = c.y - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < r) {
      if (dist > 0.001) {
        c.x += (dx / dist) * (r - dist);
        c.y += (dy / dist) * (r - dist);
      } else {
        c.y += r;
      }
      return true;
    }
    return false;
  }

  function fireBullet(owner, side) {
    if (owner.cd > 0) return;
    owner.cd = owner.rapid > 0 ? 0.25 : 0.52;
    const speed = 340;
    bullets.push({
      x: owner.x + Math.cos(owner.angle) * (TANK_R + 9),
      y: owner.y + Math.sin(owner.angle) * (TANK_R + 9),
      vx: Math.cos(owner.angle) * speed,
      vy: Math.sin(owner.angle) * speed,
      owner: side,
      bounces: 2
    });
    audio.hit();
    host.fx.burst(owner.x + Math.cos(owner.angle) * 20, owner.y + Math.sin(owner.angle) * 20, '#FFD34D', 5, 90);
  }

  function resetPositions() {
    bullets = [];
    red.x = W / 2; red.y = ARENA_BOT - 38; red.angle = -Math.PI / 2; red.cd = 0.2; red.shield = 0;
    blue.x = W / 2; blue.y = ARENA_TOP + 38; blue.angle = Math.PI / 2; blue.cd = 0.2; blue.shield = 0;
  }

  function registerKill(killer) {
    if (killer === 'red') redScore += 1;
    else blueScore += 1;
    onScoreChange(redScore, blueScore);
    const victim = killer === 'red' ? blue : red;
    audio.explosion();
    host.fx.burst(victim.x, victim.y, '#FF8C00', 26, 260);
    host.fx.burst(victim.x, victim.y, killer === 'red' ? '#2575FF' : '#FF3B4E', 18, 220);
    host.fx.popText(victim.x, victim.y, 'BOOM!', '#FFD34D', 26);
    host.fx.shake(12, 0.28);

    if (redScore >= TARGET || blueScore >= TARGET) {
      finished = true;
      const res = { winner: redScore > blueScore ? 'red' : 'blue', redScore, blueScore };
      setTimeout(() => {
        if (isOnline) netClient.send('fin', res);
        onFinish(res);
      }, 520);
    } else {
      resetPositions();
    }
  }

  function updateJoy(joy, px, py) {
    const dx = px - joy.cx;
    const dy = py - joy.cy;
    const d = Math.hypot(dx, dy);
    const maxR = joy.r * 0.72;
    if (d > maxR) {
      joy.dx = dx / d;
      joy.dy = dy / d;
    } else if (d > 6) {
      joy.dx = dx / maxR;
      joy.dy = dy / maxR;
    } else {
      joy.dx = 0; joy.dy = 0;
    }
  }

  const host = createCanvasHost(container, {
    net: isOnline ? {
      client: netClient,
      role: localRole,
      flipGuest: true,
      pack: () => [
        [Math.round(red.x), Math.round(red.y), Number(red.angle.toFixed(2)), red.shield > 0 ? 1 : 0],
        [Math.round(blue.x), Math.round(blue.y), Number(blue.angle.toFixed(2)), blue.shield > 0 ? 1 : 0],
        bullets.map((b) => [Math.round(b.x), Math.round(b.y)]),
        powerUp ? [Math.round(powerUp.x), Math.round(powerUp.y), powerUp.kind] : null,
        redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        [red.x, red.y, red.angle, red.shield] = s[0];
        [blue.x, blue.y, blue.angle, blue.shield] = s[1];
        bullets = (s[2] || []).map(([x, y]) => ({ x, y }));
        powerUp = s[3] ? { x: s[3][0], y: s[3][1], kind: s[3][2] } : null;
        if (s[4] !== redScore || s[5] !== blueScore) {
          redScore = s[4]; blueScore = s[5];
          onScoreChange(redScore, blueScore);
          audio.explosion();
        }
      },
      onRemoteFinish: (res) => { finished = true; onFinish(res); }
    } : null,
    onPointerDown(ptr) {
      if (Math.hypot(ptr.x - redFire.cx, ptr.y - redFire.cy) <= redFire.r + 16) {
        fireBullet(red, 'red');
        return;
      }
      if (ptr.y > ARENA_BOT - 10 && redJoy.ptrId === null) {
        redJoy.ptrId = ptr.id;
        updateJoy(redJoy, ptr.x, ptr.y);
        return;
      }
      if (mode === '2p') {
        if (Math.hypot(ptr.x - blueFire.cx, ptr.y - blueFire.cy) <= blueFire.r + 16) {
          fireBullet(blue, 'blue');
          return;
        }
        if (ptr.y < ARENA_TOP + 10 && blueJoy.ptrId === null) {
          blueJoy.ptrId = ptr.id;
          updateJoy(blueJoy, ptr.x, ptr.y);
        }
      }
    },
    onPointerMove(ptr) {
      if (ptr.id === redJoy.ptrId) updateJoy(redJoy, ptr.x, ptr.y);
      if (ptr.id === blueJoy.ptrId) updateJoy(blueJoy, ptr.x, ptr.y);
    },
    onPointerUp(ptr) {
      if (ptr.id === redJoy.ptrId) { redJoy.ptrId = null; redJoy.dx = 0; redJoy.dy = 0; }
      if (ptr.id === blueJoy.ptrId) { blueJoy.ptrId = null; blueJoy.dx = 0; blueJoy.dy = 0; }
    },
    onKeyDown(code) {
      if (code === 'Space') fireBullet(red, 'red');
      if (mode === '2p' && code === 'Enter') fireBullet(blue, 'blue');
    },
    onUpdate(dt) {
      if (finished) return;
      red.cd = Math.max(0, red.cd - dt);
      blue.cd = Math.max(0, blue.cd - dt);
      red.shield = Math.max(0, red.shield - dt);
      blue.shield = Math.max(0, blue.shield - dt);
      red.rapid = Math.max(0, red.rapid - dt);
      blue.rapid = Math.max(0, blue.rapid - dt);

      // Power-up spawn
      pwrTimer -= dt;
      if (!powerUp && pwrTimer <= 0) {
        powerUp = {
          x: Math.random() < 0.5 ? 115 : W - 115,
          y: H / 2,
          kind: Math.random() < 0.5 ? 'shield' : 'rapid'
        };
        pwrTimer = 11;
      }

      // Move Red
      let rmx = redJoy.dx, rmy = redJoy.dy;
      if (host.keys.has('KeyA')) rmx -= 1;
      if (host.keys.has('KeyD')) rmx += 1;
      if (host.keys.has('KeyW')) rmy -= 1;
      if (host.keys.has('KeyS')) rmy += 1;
      const rMag = Math.hypot(rmx, rmy);
      if (rMag > 0.1) {
        const nx = rmx / Math.max(1, rMag), ny = rmy / Math.max(1, rMag);
        red.x += nx * 165 * dt;
        red.y += ny * 165 * dt;
        red.angle = Math.atan2(ny, nx);
      }

      // Move Blue / AI
      if (mode === '2p') {
        let bmx = blueJoy.dx, bmy = blueJoy.dy;
        if (host.keys.has('ArrowLeft')) bmx -= 1;
        if (host.keys.has('ArrowRight')) bmx += 1;
        if (host.keys.has('ArrowUp')) bmy -= 1;
        if (host.keys.has('ArrowDown')) bmy += 1;
        const bMag = Math.hypot(bmx, bmy);
        if (bMag > 0.1) {
          const nx = bmx / Math.max(1, bMag), ny = bmy / Math.max(1, bMag);
          blue.x += nx * 165 * dt;
          blue.y += ny * 165 * dt;
          blue.angle = Math.atan2(ny, nx);
        }
      } else {
        aiStrafeTimer -= dt;
        if (aiStrafeTimer <= 0) {
          aiStrafeTimer = 0.9 + Math.random() * 1.1;
          aiStrafe = -aiStrafe;
        }
        const dx = red.x - blue.x;
        const dy = red.y - blue.y;
        const targetAngle = Math.atan2(dy, dx);
        const dist = Math.hypot(dx, dy);
        let mx = 0, my = 0;
        if (dist > 190) { mx += Math.cos(targetAngle); my += Math.sin(targetAngle); }
        else if (dist < 110) { mx -= Math.cos(targetAngle); my -= Math.sin(targetAngle); }
        mx += Math.cos(targetAngle + Math.PI / 2 * aiStrafe) * 0.7;
        my += Math.sin(targetAngle + Math.PI / 2 * aiStrafe) * 0.7;
        const mm = Math.hypot(mx, my) || 1;
        blue.x += (mx / mm) * aiCfg.speed * dt;
        blue.y += (my / mm) * aiCfg.speed * dt;
        blue.angle = targetAngle + (Math.random() - 0.5) * aiCfg.aimErr * 0.4;
        if (blue.cd <= 0) {
          blue.angle = targetAngle + (Math.random() - 0.5) * aiCfg.aimErr;
          fireBullet(blue, 'blue');
          blue.cd = Math.max(blue.cd, aiCfg.fireCd);
        }
      }

      // Clamp & wall collisions
      for (const [t, side] of [[red, 'red'], [blue, 'blue']]) {
        t.x = Math.max(ARENA_L + TANK_R, Math.min(ARENA_R - TANK_R, t.x));
        t.y = Math.max(ARENA_TOP + TANK_R, Math.min(ARENA_BOT - TANK_R, t.y));
        for (const w of walls) circleRectResolve(t, TANK_R, w);
        if (powerUp && Math.hypot(t.x - powerUp.x, t.y - powerUp.y) < TANK_R + 15) {
          if (powerUp.kind === 'shield') t.shield = 5;
          else t.rapid = 5;
          audio.pop();
          host.fx.popText(powerUp.x, powerUp.y, powerUp.kind === 'shield' ? '护盾!' : '连射!', '#FFD34D', 20);
          powerUp = null;
        }
      }

      // Bullets
      for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        let bounced = false;
        if (b.x < ARENA_L + 5) { b.x = ARENA_L + 5; b.vx = Math.abs(b.vx); bounced = true; }
        if (b.x > ARENA_R - 5) { b.x = ARENA_R - 5; b.vx = -Math.abs(b.vx); bounced = true; }
        if (b.y < ARENA_TOP + 5) { b.y = ARENA_TOP + 5; b.vy = Math.abs(b.vy); bounced = true; }
        if (b.y > ARENA_BOT - 5) { b.y = ARENA_BOT - 5; b.vy = -Math.abs(b.vy); bounced = true; }

        for (const w of walls) {
          if (b.x > w.x - 4 && b.x < w.x + w.w + 4 && b.y > w.y - 4 && b.y < w.y + w.h + 4) {
            const left = Math.abs(b.x - w.x);
            const right = Math.abs(w.x + w.w - b.x);
            const top = Math.abs(b.y - w.y);
            const bot = Math.abs(w.y + w.h - b.y);
            const min = Math.min(left, right, top, bot);
            if (min === left || min === right) b.vx = -b.vx;
            else b.vy = -b.vy;
            b.x += b.vx * 0.02;
            b.y += b.vy * 0.02;
            bounced = true;
            break;
          }
        }

        if (bounced) {
          b.bounces -= 1;
          if (b.bounces < 0) {
            host.fx.burst(b.x, b.y, '#FFFFFF', 5, 80);
            bullets.splice(i, 1);
            continue;
          }
          audio.bounce(0.8);
        }

        // Hit checks (skip immediate self-hit on spawn)
        const targetSide = b.owner === 'red' ? 'blue' : 'red';
        const target = targetSide === 'red' ? red : blue;
        if (Math.hypot(b.x - target.x, b.y - target.y) < TANK_R + 5) {
          bullets.splice(i, 1);
          if (target.shield > 0) {
            target.shield = 0;
            audio.clang();
            host.fx.ring(target.x, target.y, '#38BDF8', 36);
          } else {
            registerKill(b.owner);
            return;
          }
        }
      }
    },
    onDraw(ctx) {
      // Bright control decks (overscan)
      ctx.fillStyle = '#E8EFFA';
      ctx.fillRect(-24, -24, W + 48, H + 48);

      // Sunlit sandy battle courtyard
      ctx.fillStyle = '#EED9B3';
      ctx.fillRect(ARENA_L, ARENA_TOP, ARENA_R - ARENA_L, ARENA_BOT - ARENA_TOP);
      ctx.strokeStyle = 'rgba(180, 130, 70, 0.14)';
      ctx.lineWidth = 2;
      for (let x = ARENA_L; x <= ARENA_R; x += 38) {
        ctx.beginPath(); ctx.moveTo(x, ARENA_TOP); ctx.lineTo(x, ARENA_BOT); ctx.stroke();
      }
      ctx.strokeStyle = '#1E2436';
      ctx.lineWidth = 5;
      ctx.strokeRect(ARENA_L, ARENA_TOP, ARENA_R - ARENA_L, ARENA_BOT - ARENA_TOP);

      // 3D-extruded stone brick walls
      for (const w of walls) {
        ctx.fillStyle = 'rgba(30,36,54,0.22)';
        ctx.beginPath(); ctx.roundRect(w.x, w.y + 6, w.w, w.h, 5); ctx.fill();
        ctx.fillStyle = '#7E8D7B';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect(w.x, w.y, w.w, w.h, 5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.26)';
        ctx.beginPath(); ctx.roundRect(w.x + 3, w.y + 3, w.w - 6, Math.min(7, w.h * 0.35), 3); ctx.fill();
      }

      // Power-up coin
      if (powerUp) {
        ctx.save();
        ctx.fillStyle = 'rgba(30,36,54,0.2)';
        ctx.beginPath(); ctx.arc(powerUp.x, powerUp.y + 4, 15, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = powerUp.kind === 'shield' ? '#38BDF8' : '#FACC15';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(powerUp.x, powerUp.y, 15, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#1E2436';
        ctx.font = '900 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(powerUp.kind === 'shield' ? '盾' : '快', powerUp.x, powerUp.y + 1);
        ctx.restore();
      }

      // Cute beveled tanks
      const drawTank = (t, main, dark) => {
        ctx.save();
        ctx.translate(t.x, t.y);
        if (t.shield > 0) {
          ctx.fillStyle = 'rgba(56,189,248,0.18)';
          ctx.strokeStyle = '#0284C7';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, TANK_R + 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(30,36,54,0.22)';
        ctx.beginPath(); ctx.arc(0, 4, TANK_R, 0, Math.PI * 2); ctx.fill();

        ctx.rotate(t.angle);
        ctx.fillStyle = '#2B3448';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(-16, -15, 32, 6.5, 3); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.roundRect(-16, 8.5, 32, 6.5, 3); ctx.fill(); ctx.stroke();

        ctx.fillStyle = main;
        ctx.lineWidth = 2.8;
        ctx.beginPath(); ctx.roundRect(-14, -11.5, 28, 23, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = dark;
        ctx.beginPath(); ctx.roundRect(2, -4, 21, 8, 3); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.beginPath(); ctx.arc(-2.5, -2.5, 2.8, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      };
      drawTank(blue, '#2575FF', '#1652C2');
      drawTank(red, '#FF3B4E', '#C81E32');

      // Bullets
      for (const b of bullets) {
        ctx.fillStyle = '#FFD60A';
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(b.x, b.y, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      // Light tactile control pads
      const drawControls = (joy, fire, color, lip) => {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#CBD6EA';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(joy.cx, joy.cy, joy.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        ctx.fillStyle = color;
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(joy.cx + joy.dx * 22, joy.cy + joy.dy * 22, 18, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();

        ctx.fillStyle = lip;
        ctx.beginPath(); ctx.arc(fire.cx, fire.cy + 4, fire.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(fire.cx, fire.cy, fire.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 15px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('开火', fire.cx, fire.cy + 1);
      };

      drawControls(redJoy, redFire, '#FF3B4E', '#C81E32');
      if (mode === '2p') drawControls(blueJoy, blueFire, '#2575FF', '#1652C2');
      else {
        ctx.fillStyle = '#4B5670';
        ctx.font = '800 14px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('AI 坦克已就绪 · 左边移动 / 右边开火', W / 2, 58);
      }
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
