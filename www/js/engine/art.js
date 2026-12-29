export const INK = '#1E2436';

export function drawBevelRect(ctx, x, y, w, h, r, fill, lipColor, lipH = 5, strokeW = 3) {
  ctx.save();
  // Bottom thickness lip
  ctx.fillStyle = lipColor;
  ctx.beginPath();
  ctx.roundRect(x, y + lipH, w, h, r);
  ctx.fill();
  if (strokeW > 0) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = strokeW;
    ctx.stroke();
  }

  // Top face
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  if (strokeW > 0) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = strokeW;
    ctx.stroke();
  }

  // Subtle top highlight strip
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.roundRect(x + 6, y + 4, Math.max(4, w - 12), Math.min(8, h * 0.28), Math.max(2, r * 0.5));
  ctx.fill();
  ctx.restore();
}

export function drawTactileDisc(ctx, x, y, r, fill, hiColor, strokeW = 3.5, shadowY = 5) {
  ctx.save();
  // Soft contact shadow
  ctx.fillStyle = 'rgba(30, 36, 54, 0.2)';
  ctx.beginPath();
  ctx.arc(x, y + shadowY, r, 0, Math.PI * 2);
  ctx.fill();

  // Main disc body
  ctx.fillStyle = fill;
  ctx.strokeStyle = INK;
  ctx.lineWidth = strokeW;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glossy crescent highlight
  if (hiColor) {
    ctx.fillStyle = hiColor;
    ctx.beginPath();
    ctx.ellipse(x - r * 0.28, y - r * 0.3, r * 0.34, r * 0.18, -0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function drawWoodTable(ctx, w, h, baseColor = '#F3DFC1', grainColor = '#E8CEA6', rimColor = '#C79B67') {
  ctx.save();
  // Overscan fill prevents blank borders during damped shake
  ctx.fillStyle = baseColor;
  ctx.fillRect(-24, -24, w + 48, h + 48);

  // Subtle vertical plank seams
  const plankW = 70;
  for (let x = -24; x < w + 48; x += plankW) {
    ctx.fillStyle = Math.floor((x + 24) / plankW) % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(130, 88, 42, 0.04)';
    ctx.fillRect(x, -24, plankW, h + 48);
    ctx.fillStyle = grainColor;
    ctx.fillRect(x, -24, 2, h + 48);
  }

  // Soft recessed wooden edge rim
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 14;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.restore();
}

export function drawComicStar(ctx, x, y, outerR, innerR, spikes = 10, fill = '#FFD34D', stroke = INK) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (Math.PI * i) / spikes;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws a clean, unified flat-skeuomorphic cartoon hand pointing UP.
 * Local origin (0, 0) sits near the center of the palm.
 */
export function drawOrganicHand(ctx, {
  x = 0,
  y = 0,
  rotated = false,
  sleeveColor = '#FF3B4E',
  sleeveDark = '#C41C30',
  lift = 0,
  redness = 0,
  frozen = false,
  hurtShake = 0
} = {}) {
  ctx.save();
  ctx.translate(x + hurtShake, y);
  if (rotated) ctx.rotate(Math.PI);

  const scale = 1 + lift * 0.085;
  ctx.scale(scale, scale);

  const skinBase = frozen ? '#BEE6FF' : '#FFD3B6';
  const skinShade = frozen ? '#8EC5EA' : '#F3B492';
  const nailColor = frozen ? '#EAF7FF' : '#FFF1E8';

  const shadowOffsetY = 7 + lift * 18;
  const shadowBlur = 8 + lift * 14;
  const shadowAlpha = Math.max(0.14, 0.28 - lift * 0.08);

  // Unified hand silhouette path (thumb on left + 4 rounded fingers + natural palm/wrist)
  const buildHandPath = () => {
    ctx.beginPath();
    // Start at bottom-left wrist
    ctx.moveTo(-40, 82);
    // Curve into left palm side / thumb base
    ctx.bezierCurveTo(-48, 56, -54, 42, -62, 28);
    // Thumb outer curve & rounded tip
    ctx.bezierCurveTo(-76, 8, -76, -12, -61, -18);
    ctx.bezierCurveTo(-49, -22, -41, -8, -40, 6);
    // Dip into thumb web
    ctx.quadraticCurveTo(-40, -10, -42, -26);
    // Index finger
    ctx.lineTo(-42, -74);
    ctx.bezierCurveTo(-42, -88, -21, -88, -21, -74);
    ctx.lineTo(-21, -30);
    // Middle finger (tallest)
    ctx.lineTo(-20, -88);
    ctx.bezierCurveTo(-20, -103, 2, -103, 2, -88);
    ctx.lineTo(2, -30);
    // Ring finger
    ctx.lineTo(3, -78);
    ctx.bezierCurveTo(3, -92, 24, -92, 24, -78);
    ctx.lineTo(24, -26);
    // Pinky finger
    ctx.lineTo(25, -56);
    ctx.bezierCurveTo(25, -69, 44, -69, 44, -56);
    ctx.lineTo(44, 6);
    // Right palm rounded side curving down into wrist
    ctx.bezierCurveTo(46, 36, 44, 58, 38, 82);
    ctx.closePath();
  };

  // --- Soft drop shadow for sleeve + hand ---
  ctx.save();
  ctx.shadowColor = `rgba(30, 36, 54, ${shadowAlpha})`;
  ctx.shadowBlur = shadowBlur;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = shadowOffsetY;
  ctx.fillStyle = skinBase;
  buildHandPath();
  ctx.fill();
  ctx.fillStyle = sleeveColor;
  ctx.beginPath();
  ctx.roundRect(-52, 82, 104, 185, 18);
  ctx.fill();
  ctx.restore();

  // --- Hand fill ---
  ctx.save();
  buildHandPath();
  ctx.fillStyle = skinBase;
  ctx.fill();

  // Clip interior details strictly inside the silhouette
  ctx.clip();

  // Subtle side shading along right palm & wrist for tactile depth
  const sideGrad = ctx.createLinearGradient(-56, 0, 52, 0);
  sideGrad.addColorStop(0, 'rgba(255,255,255,0.28)');
  sideGrad.addColorStop(0.65, 'rgba(255,255,255,0)');
  sideGrad.addColorStop(1, 'rgba(180, 96, 58, 0.2)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(-85, -110, 145, 200);

  // Subtle lower wrist shadow near sleeve cuff
  const cuffShade = ctx.createLinearGradient(0, 56, 0, 86);
  cuffShade.addColorStop(0, 'rgba(180, 96, 58, 0)');
  cuffShade.addColorStop(1, 'rgba(140, 72, 42, 0.22)');
  ctx.fillStyle = cuffShade;
  ctx.fillRect(-60, 54, 120, 36);

  // Progressive red slap-mark blush on back of hand
  if (redness > 0.01 && !frozen) {
    const blush = ctx.createRadialGradient(0, 12, 6, 0, 12, 52);
    blush.addColorStop(0, `rgba(255, 42, 66, ${Math.min(0.72, redness * 0.72)})`);
    blush.addColorStop(0.65, `rgba(255, 76, 94, ${Math.min(0.36, redness * 0.36)})`);
    blush.addColorStop(1, 'rgba(255, 76, 94, 0)');
    ctx.fillStyle = blush;
    ctx.fillRect(-65, -45, 130, 115);
  }

  // Soft palm ridge shading
  ctx.fillStyle = skinShade;
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.ellipse(-2, 22, 24, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // --- Subtle fingernail ovals ---
  ctx.fillStyle = nailColor;
  ctx.strokeStyle = 'rgba(30, 36, 54, 0.25)';
  ctx.lineWidth = 1.6;
  const nails = [
    { x: -31.5, y: -74, rx: 6.8, ry: 7.5 },
    { x: -9, y: -88, rx: 7.2, ry: 8 },
    { x: 13.5, y: -78, rx: 6.8, ry: 7.5 },
    { x: 34.5, y: -56, rx: 5.8, ry: 6.4 },
    { x: -61, y: -8, rx: 6.2, ry: 7.2, rot: -0.45 }
  ];
  for (const n of nails) {
    ctx.save();
    ctx.translate(n.x, n.y);
    if (n.rot) ctx.rotate(n.rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, n.rx, n.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // --- Delicate finger separation lines & knuckle creases ---
  ctx.strokeStyle = 'rgba(30, 36, 54, 0.26)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-21, -30); ctx.lineTo(-21, -18);
  ctx.moveTo(2, -30); ctx.lineTo(2, -16);
  ctx.moveTo(24, -26); ctx.lineTo(24, -15);
  // Subtle knuckle arcs
  ctx.moveTo(-36, -4); ctx.quadraticCurveTo(-30, -8, -24, -4);
  ctx.moveTo(-15, -6); ctx.quadraticCurveTo(-9, -10, -3, -6);
  ctx.moveTo(8, -4); ctx.quadraticCurveTo(14, -8, 20, -4);
  ctx.moveTo(28, 2); ctx.quadraticCurveTo(33, -1, 38, 2);
  ctx.stroke();

  // --- Single crisp outer ink contour ---
  buildHandPath();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.8;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // --- Sleeve cuff + rounded forearm ---
  ctx.save();
  // Sleeve body
  ctx.fillStyle = sleeveColor;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.roundRect(-52, 82, 104, 185, 18);
  ctx.fill();
  ctx.stroke();

  // Side shading stripe on sleeve
  ctx.fillStyle = sleeveDark;
  ctx.beginPath();
  ctx.roundRect(18, 84, 32, 180, [0, 16, 16, 0]);
  ctx.fill();

  // Crisp white cuff band
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(-54, 72, 108, 22, 10);
  ctx.fill();
  ctx.stroke();

  // Soft glossy highlight along left sleeve edge
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.roundRect(-42, 102, 14, 140, 7);
  ctx.fill();
  ctx.restore();

  // Frost badge overlay when penalized
  if (frozen) {
    ctx.save();
    ctx.translate(0, 16);
    if (rotated) ctx.rotate(Math.PI);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-44, -18, 88, 36, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0369A1';
    ctx.font = '900 15px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('❄ 定身', 0, 1);
    ctx.restore();
  }

  ctx.restore();
}
