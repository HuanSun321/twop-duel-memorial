import { audio } from '../audio.js';
import { Effects } from './particles.js';

export const LOGICAL_W = 420;
export const LOGICAL_H = 740;

export function createCanvasHost(container, callbacks = {}) {
  const {
    onUpdate = () => {},
    onDraw = () => {},
    onPointerDown = null,
    onPointerMove = null,
    onPointerUp = null,
    onKeyDown = null,
    onKeyUp = null,
    countdown = true
  } = callbacks;

  const canvas = document.createElement('canvas');
  canvas.style.touchAction = 'none';
  canvas.style.userSelect = 'none';
  container.innerHTML = '';
  container.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  const fx = new Effects();
  const pointers = new Map();
  const keys = new Set();

  let rafId = 0;
  let lastTime = 0;
  let destroyed = false;
  let paused = false;
  let hitstop = 0;
  let countdownTime = countdown ? 2.4 : 0;
  let lastTickInt = 3;
  let goShown = 0;
  let cssW = LOGICAL_W;
  let cssH = LOGICAL_H;

  function resize() {
    if (destroyed) return;
    const rect = container.getBoundingClientRect();
    const cw = Math.max(100, rect.width);
    const ch = Math.max(100, rect.height);
    const scale = Math.min(cw / LOGICAL_W, ch / LOGICAL_H);
    cssW = Math.floor(LOGICAL_W * scale);
    cssH = Math.floor(LOGICAL_H * scale);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H
    };
  }

  function handlePointerDown(e) {
    if (destroyed || paused) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    const pos = toLogical(e.clientX, e.clientY);
    const ptr = {
      id: e.pointerId,
      x: pos.x,
      y: pos.y,
      startX: pos.x,
      startY: pos.y,
      lastX: pos.x,
      lastY: pos.y,
      vx: 0,
      vy: 0,
      downTime: performance.now(),
      lastTime: performance.now()
    };
    pointers.set(e.pointerId, ptr);
    if (countdownTime <= 0 && onPointerDown) onPointerDown(ptr);
  }

  function handlePointerMove(e) {
    if (destroyed) return;
    const ptr = pointers.get(e.pointerId);
    if (!ptr) return;
    e.preventDefault();
    const now = performance.now();
    const dt = Math.max(0.004, (now - ptr.lastTime) / 1000);
    const pos = toLogical(e.clientX, e.clientY);
    ptr.vx = (pos.x - ptr.x) / dt;
    ptr.vy = (pos.y - ptr.y) / dt;
    ptr.lastX = ptr.x;
    ptr.lastY = ptr.y;
    ptr.x = pos.x;
    ptr.y = pos.y;
    ptr.lastTime = now;
    if (!paused && countdownTime <= 0 && onPointerMove) onPointerMove(ptr);
  }

  function handlePointerUp(e) {
    const ptr = pointers.get(e.pointerId);
    if (!ptr) return;
    const pos = toLogical(e.clientX, e.clientY);
    ptr.x = pos.x;
    ptr.y = pos.y;
    pointers.delete(e.pointerId);
    if (!destroyed && !paused && countdownTime <= 0 && onPointerUp) onPointerUp(ptr);
  }

  function handleKeyDown(e) {
    if (destroyed) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    const isNew = !keys.has(e.code);
    keys.add(e.code);
    if (isNew && !paused && countdownTime <= 0 && onKeyDown) onKeyDown(e.code, e);
  }

  function handleKeyUp(e) {
    keys.delete(e.code);
    if (!destroyed && onKeyUp) onKeyUp(e.code, e);
  }

  function drawCountdownOverlay() {
    if (countdownTime > 0) {
      const num = Math.ceil(countdownTime / 0.8);
      const frac = (countdownTime % 0.8) / 0.8;
      const scale = 0.85 + (1 - frac) * 0.45;
      ctx.save();
      ctx.fillStyle = 'rgba(10, 14, 28, 0.36)';
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
      ctx.translate(LOGICAL_W / 2, LOGICAL_H / 2);
      ctx.scale(scale, scale);
      ctx.font = '900 108px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#14182B';
      ctx.strokeText(String(num), 0, 0);
      ctx.fillStyle = num === 1 ? '#FFD34D' : '#FFFFFF';
      ctx.fillText(String(num), 0, 0);
      ctx.restore();
    } else if (goShown > 0) {
      const alpha = Math.min(1, goShown / 0.3);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(LOGICAL_W / 2, LOGICAL_H / 2);
      ctx.scale(1.1, 1.1);
      ctx.font = '900 76px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#14182B';
      ctx.strokeText('GO!', 0, 0);
      ctx.fillStyle = '#18C97E';
      ctx.fillText('GO!', 0, 0);
      ctx.restore();
    }
  }

  function frame(now) {
    if (destroyed) return;
    if (!lastTime) lastTime = now;
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (!paused) {
      if (countdownTime > 0) {
        const curInt = Math.ceil(countdownTime / 0.8);
        if (curInt !== lastTickInt && curInt > 0) {
          lastTickInt = curInt;
          audio.tick();
        }
        countdownTime -= dt;
        if (countdownTime <= 0) {
          countdownTime = 0;
          goShown = 0.55;
          audio.go();
        }
      } else {
        if (goShown > 0) goShown = Math.max(0, goShown - dt);
        if (hitstop > 0) {
          hitstop = Math.max(0, hitstop - dt);
        } else {
          onUpdate(dt);
        }
      }
      fx.update(dt);
    }

    const scaleX = canvas.width / LOGICAL_W;
    const scaleY = canvas.height / LOGICAL_H;
    ctx.save();
    // Always reset transform and clear the entire physical backing store first
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    fx.applyShake(ctx);
    onDraw(ctx);
    fx.draw(ctx);
    drawCountdownOverlay();
    ctx.restore();

    rafId = requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener('resize', resize);
  canvas.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointermove', handlePointerMove, { passive: false });
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerUp);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);

  if (countdown) {
    lastTickInt = 3;
    audio.tick();
  }
  rafId = requestAnimationFrame(frame);

  return {
    W: LOGICAL_W,
    H: LOGICAL_H,
    canvas,
    ctx,
    fx,
    pointers,
    keys,
    setPaused(p) {
      paused = !!p;
      if (!paused) lastTime = performance.now();
    },
    freeze(sec = 0.06) {
      hitstop = Math.max(hitstop, sec);
    },
    isCountingDown() {
      return countdownTime > 0;
    },
    resetCountdown() {
      countdownTime = 2.4;
      lastTickInt = 3;
      goShown = 0;
      audio.tick();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      pointers.clear();
      keys.clear();
      fx.clear();
    }
  };
}
