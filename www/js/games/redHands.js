import { createCanvasHost } from '../engine/canvasHost.js';
import { audio } from '../audio.js';
import { INK, drawWoodTable, drawOrganicHand } from '../engine/art.js';

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function createRedHands(container, opts) {
  const { mode: rawMode, difficulty, onScoreChange, onFinish, redName, blueName, net: netClient, localRole } = opts;
  const isOnline = rawMode === 'online' && !!netClient;
  const mode = isOnline ? '2p' : rawMode;
  const TARGET = 5;
  const W = 420, H = 740;
  const CX = W / 2, CY = H / 2;

  let redScore = 0, blueScore = 0;
  let finished = false;
  let attacker = Math.random() < 0.5 ? 'red' : 'blue';
  let pendingSwap = false;
  let statusMsg = '';
  let statusTimer = 0;

  function makeHandState(side) {
    return {
      side,
      // idle | windup | lunge | slapHold | retract | dodgeOut | dodgeHold | dodgeIn
      state: 'idle',
      t: 0,
      offset: 0,      // + moves forward toward opponent, - pulls back away
      lift: 0,        // 0 resting on table, 1 raised high in air
      redness: 0,     // 0..1 slap-mark redness on back of hand
      flinch: 0,      // 0..3 consecutive unnecessary dodges
      freeze: 0,      // >0 frozen penalty seconds
      hurtTimer: 0    // brief recoil wobble after getting slapped
    };
  }

  const red = makeHandState('red');
  const blue = makeHandState('blue');

  const aiCfg = {
    easy: { minAtk: 1.0, maxAtk: 2.3, dodgeDelay: 0.145, dodgeAcc: 0.42 },
    normal: { minAtk: 0.65, maxAtk: 1.7, dodgeDelay: 0.105, dodgeAcc: 0.68 },
    hard: { minAtk: 0.45, maxAtk: 1.25, dodgeDelay: 0.072, dodgeAcc: 0.88 }
  }[difficulty] || { minAtk: 0.65, maxAtk: 1.7, dodgeDelay: 0.105, dodgeAcc: 0.68 };

  let aiAtkTimer = aiCfg.minAtk + Math.random() * (aiCfg.maxAtk - aiCfg.minAtk);
  let aiDodgeArmed = false;
  let aiDodgeTimer = 0;

  function getHand(side) {
    return side === 'red' ? red : blue;
  }

  function showMsg(text, dur = 0.85) {
    statusMsg = text;
    statusTimer = dur;
  }

  function isDefenderRetracted(def) {
    return def.offset < -52;
  }

  function startAttack(side) {
    const h = getHand(side);
    if (h.state !== 'idle' || h.freeze > 0 || pendingSwap) return;
    h.state = 'windup';
    h.t = 0;
    audio.tap();

    // Arm AI defender reaction when player starts a visible lunge
    if (mode === 'ai' && side === 'red' && blue.freeze <= 0 && blue.state === 'idle') {
      if (Math.random() < aiCfg.dodgeAcc) {
        aiDodgeArmed = true;
        aiDodgeTimer = aiCfg.dodgeDelay;
      } else {
        aiDodgeArmed = false;
      }
    }
  }

  function startDodge(side) {
    const h = getHand(side);
    const opp = getHand(side === 'red' ? 'blue' : 'red');
    if (h.state !== 'idle' || h.freeze > 0) return;

    h.state = 'dodgeOut';
    h.t = 0;
    audio.tap();

    // Count unnecessary panic-dodge if opponent is not currently lunging/winding up
    const underAttack = opp.state === 'windup' || opp.state === 'lunge';
    if (!underAttack) {
      h.flinch += 1;
      if (h.flinch >= 3) {
        h.flinch = 0;
        h.freeze = 1.25;
        audio.wrong();
        host.fx.popText(CX, side === 'red' ? CY + 165 : CY - 165, '假动作x3 定身!', '#FF5566', 20);
      }
    }
  }

  function triggerTap(side) {
    if (finished) return;
    if (side === attacker) startAttack(side);
    else startDodge(side);
  }

  function resolveImpact(atkSide) {
    const atk = getHand(atkSide);
    const defSide = atkSide === 'red' ? 'blue' : 'red';
    const def = getHand(defSide);

    if (isDefenderRetracted(def)) {
      // Missed — defender dodged in time!
      audio.bounce(0.7);
      host.fx.ring(CX, defSide === 'red' ? CY + 82 : CY - 82, '#C79B67', 42);
      host.fx.popText(CX, CY, '躲开了!', '#18C97E', 28);
      pendingSwap = true;
      def.flinch = 0;
      showMsg('攻守互换！', 0.8);
    } else {
      // Solid slap hit!
      if (atkSide === 'red') redScore += 1;
      else blueScore += 1;
      onScoreChange(redScore, blueScore);

      def.redness = Math.min(1, def.redness + 0.22);
      def.flinch = 0;
      def.hurtTimer = 0.24;
      atk.flinch = 0;

      const hitY = defSide === 'red' ? CY + 54 : CY - 54;
      audio.hit();
      host.fx.comicBurst(CX, hitY, atkSide === 'red' ? '#FFE066' : '#90C2FF', 56);
      host.fx.burst(CX, hitY, atkSide === 'red' ? '#FF3B4E' : '#2575FF', 16, 175);
      host.fx.popText(CX, hitY, '啪！+1', '#FFFFFF', 30);
      host.fx.shake(4.2, 0.14);
      showMsg('打中啦！继续进攻', 0.75);

      if (redScore >= TARGET || blueScore >= TARGET) {
        finished = true;
        const res = { winner: redScore > blueScore ? 'red' : 'blue', redScore, blueScore };
        setTimeout(() => {
          if (isOnline) netClient.send('fin', res);
          onFinish(res);
        }, 560);
      }
    }
  }

  function updateHand(h, dt) {
    if (h.freeze > 0) h.freeze = Math.max(0, h.freeze - dt);
    if (h.hurtTimer > 0) h.hurtTimer = Math.max(0, h.hurtTimer - dt);

    switch (h.state) {
      case 'idle': {
        h.offset *= Math.pow(0.001, dt);
        h.lift *= Math.pow(0.001, dt);
        if (Math.abs(h.offset) < 0.2) h.offset = 0;
        if (h.lift < 0.01) h.lift = 0;
        break;
      }
      case 'windup': {
        const dur = 0.055;
        h.t += dt / dur;
        const p = Math.min(1, h.t);
        h.offset = -14 * easeOutCubic(p);
        h.lift = 0.92 * easeOutCubic(p);
        if (h.t >= 1) {
          h.state = 'lunge';
          h.t = 0;
        }
        break;
      }
      case 'lunge': {
        const dur = 0.145;
        h.t += dt / dur;
        const p = Math.min(1, h.t);
        h.offset = -14 + (116) * easeInOutQuad(p);
        h.lift = 0.92 - 0.82 * easeInOutQuad(p);
        if (h.t >= 1) {
          h.state = 'slapHold';
          h.t = 0;
          resolveImpact(h.side);
        }
        break;
      }
      case 'slapHold': {
        const dur = 0.13;
        h.t += dt / dur;
        h.offset = 102;
        h.lift = 0.04;
        if (h.t >= 1) {
          h.state = 'retract';
          h.t = 0;
        }
        break;
      }
      case 'retract': {
        const dur = 0.21;
        h.t += dt / dur;
        const p = Math.min(1, h.t);
        h.offset = 102 * (1 - easeOutCubic(p));
        h.lift = 0.04 + Math.sin(p * Math.PI) * 0.45;
        if (h.t >= 1) {
          h.state = 'idle';
          h.t = 0;
          h.offset = 0;
          h.lift = 0;
          if (pendingSwap) {
            pendingSwap = false;
            attacker = attacker === 'red' ? 'blue' : 'red';
            aiAtkTimer = aiCfg.minAtk + Math.random() * (aiCfg.maxAtk - aiCfg.minAtk);
          }
        }
        break;
      }
      case 'dodgeOut': {
        const dur = 0.085;
        h.t += dt / dur;
        const p = Math.min(1, h.t);
        h.offset = -114 * easeOutCubic(p);
        h.lift = 0.35 * easeOutCubic(p);
        if (h.t >= 1) {
          h.state = 'dodgeHold';
          h.t = 0;
        }
        break;
      }
      case 'dodgeHold': {
        const dur = 0.22;
        h.t += dt / dur;
        h.offset = -114;
        h.lift = 0.2;
        if (h.t >= 1) {
          h.state = 'dodgeIn';
          h.t = 0;
        }
        break;
      }
      case 'dodgeIn': {
        const dur = 0.19;
        h.t += dt / dur;
        const p = Math.min(1, h.t);
        h.offset = -114 * (1 - easeOutCubic(p));
        h.lift = 0.2 * (1 - p);
        if (h.t >= 1) {
          h.state = 'idle';
          h.t = 0;
          h.offset = 0;
          h.lift = 0;
        }
        break;
      }
    }
  }

  function drawRolePill(ctx, cx, y, text, color, rotated = false) {
    ctx.save();
    ctx.translate(cx, y);
    if (rotated) ctx.rotate(Math.PI);

    ctx.font = '900 14px -apple-system, "PingFang SC", sans-serif';
    const tw = ctx.measureText(text).width;
    const pw = tw + 30;
    const ph = 32;

    // Shadow lip
    ctx.fillStyle = 'rgba(30, 36, 54, 0.18)';
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2 + 3, pw, ph, 16);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 1);
    ctx.restore();
  }

  function drawFlinchPips(ctx, x, y, count, color) {
    for (let i = 0; i < 3; i++) {
      const px = x + (i - 1) * 18;
      ctx.fillStyle = i < count ? '#FF3B4E' : 'rgba(255,255,255,0.65)';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.save();
    ctx.fillStyle = 'rgba(30,36,54,0.55)';
    ctx.font = '800 10px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('假动作', x, y + 15);
    ctx.restore();
  }

  const host = createCanvasHost(container, {
    net: isOnline ? {
      client: netClient,
      role: localRole,
      flipGuest: true,
      pack: () => [
        attacker,
        [Math.round(red.offset), Number(red.lift.toFixed(2)), Number(red.redness.toFixed(2)), red.flinch, Number(red.freeze.toFixed(2)), Number(red.hurtTimer.toFixed(2))],
        [Math.round(blue.offset), Number(blue.lift.toFixed(2)), Number(blue.redness.toFixed(2)), blue.flinch, Number(blue.freeze.toFixed(2)), Number(blue.hurtTimer.toFixed(2))],
        statusMsg, Number(statusTimer.toFixed(2)),
        redScore, blueScore
      ],
      unpack: (s) => {
        if (!Array.isArray(s)) return;
        attacker = s[0];
        [red.offset, red.lift, red.redness, red.flinch, red.freeze, red.hurtTimer] = s[1];
        [blue.offset, blue.lift, blue.redness, blue.flinch, blue.freeze, blue.hurtTimer] = s[2];
        statusMsg = s[3]; statusTimer = s[4];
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
        if (mode === '2p') triggerTap('blue');
      } else {
        triggerTap('red');
      }
    },
    onKeyDown(code) {
      if (code === 'Space') triggerTap('red');
      if (mode === '2p' && code === 'Enter') triggerTap('blue');
    },
    onUpdate(dt) {
      if (finished) {
        updateHand(red, dt);
        updateHand(blue, dt);
        return;
      }

      if (statusTimer > 0) statusTimer = Math.max(0, statusTimer - dt);

      updateHand(red, dt);
      updateHand(blue, dt);

      if (mode === 'ai') {
        // AI defender delayed reflex during player's actual lunge
        if (aiDodgeArmed) {
          aiDodgeTimer -= dt;
          if (aiDodgeTimer <= 0) {
            aiDodgeArmed = false;
            if (attacker === 'red' && (red.state === 'windup' || red.state === 'lunge')) {
              startDodge('blue');
            }
          }
        }
        // AI attacker chooses varied feint delays
        if (attacker === 'blue' && !pendingSwap && blue.state === 'idle' && blue.freeze <= 0) {
          aiAtkTimer -= dt;
          if (aiAtkTimer <= 0) {
            startAttack('blue');
            aiAtkTimer = aiCfg.minAtk + Math.random() * (aiCfg.maxAtk - aiCfg.minAtk);
          }
        }
      }
    },
    onDraw(ctx) {
      // Bright warm light-oak wooden tabletop (overscan filled inside drawWoodTable)
      drawWoodTable(ctx, W, H, '#F4DFC0', '#E5C69A', '#C3935D');

      // Soft central tactile mat
      ctx.save();
      ctx.fillStyle = '#FFF6E8';
      ctx.strokeStyle = '#DFC49C';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(CX, CY, 152, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle glowing attacker border ring on mat
      const atkColor = attacker === 'red' ? '#FF3B4E' : '#2575FF';
      ctx.strokeStyle = atkColor;
      ctx.lineWidth = 5;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(CX, CY, 140, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Soft center divide rule
      ctx.strokeStyle = 'rgba(195, 147, 93, 0.4)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(28, CY);
      ctx.lineTo(W - 28, CY);
      ctx.stroke();
      ctx.restore();

      // Flinch pips (only shown for active defender)
      if (attacker === 'blue') drawFlinchPips(ctx, 56, CY + 165, red.flinch, '#FF3B4E');
      if (attacker === 'red') drawFlinchPips(ctx, W - 56, CY - 165, blue.flinch, '#2575FF');

      // Render defender FIRST, attacker ON TOP so slapping hand cleanly passes over
      const drawOne = (h, isRed) => {
        const baseY = isRed ? CY + 162 : CY - 162;
        const dir = isRed ? -1 : 1;
        const y = baseY + dir * h.offset;
        const hurtShake = h.hurtTimer > 0 ? Math.sin(h.hurtTimer * 85) * 6 * (h.hurtTimer / 0.24) : 0;
        drawOrganicHand(ctx, {
          x: CX,
          y,
          rotated: !isRed,
          sleeveColor: isRed ? '#FF3B4E' : '#2575FF',
          sleeveDark: isRed ? '#C81E32' : '#1652C2',
          lift: h.lift,
          redness: h.redness,
          frozen: h.freeze > 0,
          hurtShake
        });
      };

      if (attacker === 'red') {
        drawOne(blue, false);
        drawOne(red, true);
      } else {
        drawOne(red, true);
        drawOne(blue, false);
      }

      // Crisp role indicator pills
      drawRolePill(
        ctx,
        CX,
        H - 46,
        attacker === 'red' ? `⚔ ${redName} 进攻：点击拍打` : `🛡 ${redName} 防守：点击闪避`,
        attacker === 'red' ? '#FF3B4E' : '#3B486B',
        false
      );

      if (mode === '2p') {
        drawRolePill(
          ctx,
          CX,
          46,
          attacker === 'blue' ? `⚔ ${blueName} 进攻：点击拍打` : `🛡 ${blueName} 防守：点击闪避`,
          attacker === 'blue' ? '#2575FF' : '#3B486B',
          true
        );
      } else {
        drawRolePill(
          ctx,
          CX,
          46,
          attacker === 'blue' ? '🤖 AI 准备出手…' : '🤖 AI 正在防守',
          attacker === 'blue' ? '#2575FF' : '#4A5878',
          false
        );
      }

      // Center status pill
      if (statusTimer > 0 && statusMsg) {
        ctx.save();
        ctx.font = '900 14px -apple-system, "PingFang SC", sans-serif';
        const tw = ctx.measureText(statusMsg).width;
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.roundRect(CX - tw / 2 - 16, CY - 16, tw + 32, 32, 16);
        ctx.fill();
        ctx.fillStyle = '#FFD34D';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(statusMsg, CX, CY + 1);
        ctx.restore();
      }
    }
  });

  return {
    setPaused: (p) => host.setPaused(p),
    destroy: () => host.destroy()
  };
}
