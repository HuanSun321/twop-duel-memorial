export class Effects {
  constructor() {
    this.particles = [];
    this.texts = [];
    this.shakeTime = 0;
    this.shakeAmp = 0;
    this.shakeDuration = 0.001;
    this.shakePhase = 0;
  }

  burst(x, y, color = '#FFD34D', count = 14, speed = 180) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const spd = speed * (0.45 + Math.random() * 0.7);
      const life = 0.28 + Math.random() * 0.26;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 2.5 + Math.random() * 3.5,
        color,
        life,
        maxLife: life,
        drag: 0.91
      });
    }
  }

  ring(x, y, color = '#FFFFFF', radius = 42) {
    this.particles.push({
      kind: 'ring',
      x, y,
      r: 8,
      maxR: radius,
      color,
      life: 0.26,
      maxLife: 0.26
    });
  }

  comicBurst(x, y, color = '#FFD34D', radius = 56) {
    this.particles.push({
      kind: 'star',
      x, y,
      r: radius,
      color,
      rot: (Math.random() - 0.5) * 0.5,
      life: 0.24,
      maxLife: 0.24
    });
  }

  popText(x, y, text, color = '#FFFFFF', size = 22) {
    this.texts.push({
      x, y,
      vy: -52,
      text,
      color,
      size,
      life: 0.72,
      maxLife: 0.72
    });
  }

  shake(amp = 4, duration = 0.16) {
    const capped = Math.min(5.5, amp);
    if (capped >= this.shakeAmp || this.shakeTime <= 0) {
      this.shakeAmp = capped;
      this.shakeDuration = Math.max(0.08, duration);
      this.shakePhase = 0;
    }
    this.shakeTime = Math.max(this.shakeTime, Math.min(0.24, duration));
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.kind === 'ring') {
        const t = 1 - p.life / p.maxLife;
        p.r = 8 + (p.maxR - 8) * (1 - Math.pow(1 - t, 3));
      } else if (p.kind !== 'star') {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= p.drag;
        p.vy *= p.drag;
      }
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.93;
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.shakePhase += dt;
      if (this.shakeTime === 0) this.shakeAmp = 0;
    }
  }

  // Smooth damped sinusoidal shake — punchy without random double-image ghosting
  applyShake(ctx) {
    if (this.shakeTime <= 0) return;
    const decay = this.shakeTime / this.shakeDuration;
    const env = decay * decay;
    const ox = Math.sin(this.shakePhase * 52) * this.shakeAmp * env;
    const oy = Math.cos(this.shakePhase * 38) * this.shakeAmp * 0.65 * env;
    ctx.translate(ox, oy);
  }

  draw(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3 * alpha + 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'star') {
        const t = 1 - alpha;
        const scale = 0.55 + t * 0.6;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(scale, scale);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#1E2436';
        ctx.lineWidth = 3.5;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        const spikes = 10;
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? p.r : p.r * 0.56;
          const a = (Math.PI * i) / spikes;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const t of this.texts) {
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.5);
      const scale = 0.88 + 0.2 * (1 - t.life / t.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(t.x, t.y);
      ctx.scale(scale, scale);
      ctx.font = `900 ${t.size}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1E2436';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
  }

  clear() {
    this.particles.length = 0;
    this.texts.length = 0;
    this.shakeTime = 0;
    this.shakeAmp = 0;
    this.shakePhase = 0;
  }
}
