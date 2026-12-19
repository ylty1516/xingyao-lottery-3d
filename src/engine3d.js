/**
 * 星耀年会 3D - 60fps 4K 硬件加速 3D 粒子名片球 / 星河漩涡 / 礼炮烟花引擎
 * 零外部 CDN，纯原生 Canvas 3D 透视投影，支持：
 * - 斐波那契 3D 球体 (sphere) / 时空双螺旋 (helix) / 星河漩涡 (galaxy) 平滑变形
 * - 三大盛典配色主题（红金盛典 / 星河璀璨 / 黑金奢华）实时无缝切换
 * - 抽奖高速漩涡加速 + 中心能量光束 + 震撼开奖冲击波 + 多波次烟花 & 3D 翻滚彩带
 */
(function (global) {
  'use strict';

  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  const FONT_STACK = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "SimHei", sans-serif';

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  class Lottery3DEngine {
    constructor(canvas, fxCanvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.fxCanvas = fxCanvas || null;
      this.fxCtx = this.fxCanvas ? this.fxCanvas.getContext('2d', { alpha: true }) : null;
      this.width = 1280;
      this.height = 720;
      this.dpr = 1;

      this.theme = (global.XY_SAMPLE && global.XY_SAMPLE.THEMES['red-gold']) || {
        id: 'red-gold',
        accent: '#f8d57e',
        bgTop: '#2b0509',
        bgMid: '#4f0a13',
        bgBot: '#120205',
        cardFill: 'rgba(92, 14, 24, 0.78)',
        cardStroke: 'rgba(248, 213, 126, 0.72)',
        cardGlow: '#ffbe4f',
        textMain: '#fff7e6',
        textSub: '#f2c879',
        particleColors: ['#ffd875', '#ff9d3b', '#ff5757', '#fff2c2'],
        confettiColors: ['#ffd700', '#ff4d4f', '#ff9f1c', '#fff3b0'],
        ringColor: 'rgba(255, 208, 102, 0.34)',
        beamColor: 'rgba(255, 198, 88, 0.20)'
      };

      this.layout = 'sphere'; // 'sphere' | 'helix' | 'galaxy'
      this.mode = 'idle';     // 'idle' | 'spinning' | 'celebrating'

      this.rotY = 0;
      this.rotX = 0.12;
      this.targetTiltX = 0.12;
      this.targetTiltY = 0;
      this.spinVelocity = 0.24;
      this.targetVelocity = 0.24;
      this.vortexEnergy = 0; // 0..1
      this.celebrateTimer = 0;
      this.time = 0;
      this.lastFrame = 0;
      this.rafId = null;

      this.roster = [];
      this.cards = [];
      this.bgStars = [];
      this.orbitParticles = [];
      this.shockwaves = [];
      this.confetti = [];
      this.fireworkSparks = [];
      this.fireworkRockets = [];
      this.fireworkCooldown = 0;

      this._initAmbientParticles();
      this.resize();
      this._bindPointer();
    }

    _bindPointer() {
      if (typeof window === 'undefined') return;
      this._onPointerMove = (e) => {
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
        this.targetTiltX = 0.12 + ny * 0.26;
        this.targetTiltY = nx * 0.22;
      };
      this._onResize = () => this.resize();
      window.addEventListener('pointermove', this._onPointerMove, { passive: true });
      window.addEventListener('resize', this._onResize, { passive: true });
    }

    destroy() {
      if (this.rafId) cancelAnimationFrame(this.rafId);
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointermove', this._onPointerMove);
        window.removeEventListener('resize', this._onResize);
      }
    }

    resize() {
      const parent = this.canvas.parentElement;
      const w = (parent && parent.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth : 1280);
      const h = (parent && parent.clientHeight) || (typeof window !== 'undefined' ? window.innerHeight : 720);
      this.dpr = Math.min(typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1, 2);
      this.width = Math.max(320, w);
      this.height = Math.max(320, h);
      this.canvas.width = Math.floor(this.width * this.dpr);
      this.canvas.height = Math.floor(this.height * this.dpr);
      this.canvas.style.width = this.width + 'px';
      this.canvas.style.height = this.height + 'px';
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (this.fxCanvas && this.fxCtx) {
        this.fxCanvas.width = this.canvas.width;
        this.fxCanvas.height = this.canvas.height;
        this.fxCanvas.style.width = this.width + 'px';
        this.fxCanvas.style.height = this.height + 'px';
        this.fxCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      }
      this._computeCardTargets();
    }

    _initAmbientParticles() {
      // 180 background twinkling stars & bokeh dust
      this.bgStars = [];
      for (let i = 0; i < 180; i++) {
        this.bgStars.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.7 + Math.random() * 2.4,
          phase: Math.random() * Math.PI * 2,
          speed: 0.5 + Math.random() * 1.8,
          driftY: -0.004 - Math.random() * 0.012,
          colorIdx: i % 5,
          bokeh: i % 9 === 0
        });
      }

      // 420 3D orbiting galaxy dust particles around the sphere
      this.orbitParticles = [];
      for (let i = 0; i < 420; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const radiusScale = 1.06 + Math.random() * 0.58;
        this.orbitParticles.push({
          baseX: Math.sin(phi) * Math.cos(theta) * radiusScale,
          baseY: Math.cos(phi) * radiusScale * 0.85,
          baseZ: Math.sin(phi) * Math.sin(theta) * radiusScale,
          size: 1.0 + Math.random() * 2.4,
          orbitSpeed: (0.25 + Math.random() * 0.65) * (i % 2 === 0 ? 1 : -1),
          angle: Math.random() * Math.PI * 2,
          colorIdx: i % 5,
          twinkle: Math.random() * Math.PI * 2
        });
      }
    }

    setTheme(themeId) {
      if (global.XY_SAMPLE && global.XY_SAMPLE.THEMES[themeId]) {
        this.theme = global.XY_SAMPLE.THEMES[themeId];
      }
    }

    setLayout(layout) {
      if (layout === 'sphere' || layout === 'helix' || layout === 'galaxy') {
        this.layout = layout;
        this._computeCardTargets();
      }
    }

    setRoster(participants) {
      const list = Array.isArray(participants) && participants.length
        ? participants
        : [{ id: 'placeholder', name: '等待导入名单', dept: '星耀年会 3D', empNo: 'QZ-001' }];
      this.roster = list;

      // Always render between 64 and 112 cards for rich 3D visual density at 60fps
      const targetCount = clamp(list.length < 48 ? 64 : list.length, 64, 108);
      const nextCards = [];
      for (let i = 0; i < targetCount; i++) {
        const person = list[i % list.length];
        const prev = this.cards[i];
        nextCards.push({
          index: i,
          person: person,
          x: prev ? prev.x : (Math.random() - 0.5) * 600,
          y: prev ? prev.y : (Math.random() - 0.5) * 600,
          z: prev ? prev.z : (Math.random() - 0.5) * 600,
          tx: 0,
          ty: 0,
          tz: 0,
          px: 0,
          py: 0,
          pz: 0,
          scale: 1,
          shimmer: Math.random() * Math.PI * 2
        });
      }
      this.cards = nextCards;
      this._computeCardTargets();
    }

    _getSphereRadius() {
      if (this.width < 640) {
        return Math.min(this.width * 0.30, this.height * 0.145, 112);
      }
      return Math.min(this.width * 0.23, this.height * 0.25, 250);
    }

    _computeCardTargets() {
      const n = this.cards.length;
      if (!n) return;
      const R = this._getSphereRadius();

      for (let i = 0; i < n; i++) {
        const card = this.cards[i];
        if (this.layout === 'sphere') {
          const yNorm = 1 - (i / Math.max(1, n - 1)) * 2;
          const rAtY = Math.sqrt(Math.max(0, 1 - yNorm * yNorm));
          const theta = GOLDEN_ANGLE * i;
          card.tx = Math.cos(theta) * rAtY * R;
          card.ty = yNorm * R * 0.90;
          card.tz = Math.sin(theta) * rAtY * R;
        } else if (this.layout === 'helix') {
          const strand = i % 2;
          const t = i / Math.max(1, n - 1);
          const angle = t * Math.PI * 7.2 + strand * Math.PI;
          const radius = R * 0.92;
          card.tx = Math.cos(angle) * radius;
          card.ty = (t - 0.5) * R * 1.48;
          card.tz = Math.sin(angle) * radius;
        } else {
          // Logarithmic 4-arm 3D galaxy vortex
          const arm = i % 4;
          const frac = (i + 3) / (n + 3);
          const radius = Math.pow(frac, 0.72) * R * 1.38;
          const angle = frac * Math.PI * 5.2 + arm * (Math.PI * 0.5);
          card.tx = Math.cos(angle) * radius;
          card.ty = (Math.sin(frac * Math.PI * 3 + arm) * 0.24) * R;
          card.tz = Math.sin(angle) * radius;
        }
      }
    }

    startSpin() {
      this.mode = 'spinning';
      this.targetVelocity = 5.4;
      this.shockwaves.push({ r: 24, maxR: this._getSphereRadius() * 1.75, alpha: 0.78, width: 3.5 });
    }

    stopSpin() {
      this.mode = 'idle';
      this.targetVelocity = 0.24;
    }

    triggerWinBurst() {
      this.mode = 'celebrating';
      this.targetVelocity = 0.42;
      this.celebrateTimer = 9.0;
      this.fireworkCooldown = 0.12;

      const R = this._getSphereRadius();
      // Triple golden shockwave rings
      this.shockwaves.push({ r: 10, maxR: R * 2.5, alpha: 0.98, width: 6 });
      this.shockwaves.push({ r: 0, maxR: R * 1.9, alpha: 0.85, width: 3.5 });

      // Side cannons + sky burst confetti (260 ribbons)
      this._spawnConfettiBurst(this.width * 0.08, this.height * 0.82, 85, -Math.PI * 0.30, 0.62);
      this._spawnConfettiBurst(this.width * 0.92, this.height * 0.82, 85, -Math.PI * 0.70, 0.62);
      this._spawnConfettiBurst(this.width * 0.5, this.height * 0.22, 90, Math.PI * 0.5, Math.PI * 1.6);

      // Immediate celebratory aerial fireworks framing the Winner Spotlight Stage
      this._detonateFirework(this.width * 0.14, this.height * 0.22);
      this._detonateFirework(this.width * 0.86, this.height * 0.20);
      this._detonateFirework(this.width * 0.22, this.height * 0.68);
      this._detonateFirework(this.width * 0.78, this.height * 0.68);
    }

    endCelebration() {
      this.mode = 'idle';
      this.targetVelocity = 0.24;
      this.celebrateTimer = 0;
    }

    _spawnConfettiBurst(ox, oy, count, baseAngle, spread) {
      const colors = this.theme.confettiColors;
      for (let i = 0; i < count; i++) {
        const angle = baseAngle + (Math.random() - 0.5) * spread;
        const speed = 340 + Math.random() * 680;
        this.confetti.push({
          x: ox,
          y: oy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (Math.random() * 140),
          w: 7 + Math.random() * 7,
          h: 4 + Math.random() * 4.5,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 11,
          tilt: Math.random() * Math.PI * 2,
          vTilt: 5 + Math.random() * 9,
          color: colors[i % colors.length],
          life: 2.8 + Math.random() * 2.2,
          maxLife: 5.0
        });
      }
      if (this.confetti.length > 420) {
        this.confetti.splice(0, this.confetti.length - 420);
      }
    }

    _detonateFirework(cx, cy) {
      const colors = this.theme.confettiColors;
      const mainColor = colors[Math.floor(Math.random() * colors.length)];
      const secondaryColor = colors[Math.floor(Math.random() * colors.length)];
      const count = 64;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
        const speed = (i % 2 === 0 ? 180 : 105) + Math.random() * 190;
        this.fireworkSparks.push({
          x: cx,
          y: cy,
          px: cx,
          py: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: i % 3 === 0 ? secondaryColor : mainColor,
          size: 1.8 + Math.random() * 2.2,
          life: 1.0 + Math.random() * 0.85,
          maxLife: 1.85
        });
      }
      if (this.fireworkSparks.length > 520) {
        this.fireworkSparks.splice(0, this.fireworkSparks.length - 520);
      }
    }

    start() {
      if (this.rafId) return;
      this.lastFrame = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
        this.lastFrame = now;
        this.update(dt);
        this.render();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    renderOnce() {
      this.update(0.016);
      this.render();
    }

    update(dt) {
      this.time += dt;

      // Velocity & energy transitions
      const accelRate = this.mode === 'spinning' ? 2.4 : 3.2;
      this.spinVelocity = lerp(this.spinVelocity, this.targetVelocity, Math.min(1, dt * accelRate));
      const desiredEnergy = this.mode === 'spinning' ? 1 : (this.mode === 'celebrating' ? 0.35 : 0);
      this.vortexEnergy = lerp(this.vortexEnergy, desiredEnergy, Math.min(1, dt * 3.0));

      this.rotY += this.spinVelocity * dt;
      const desiredX = this.mode === 'spinning' ? 0.24 + Math.sin(this.time * 2.4) * 0.18 : this.targetTiltX;
      this.rotX = lerp(this.rotX, desiredX, Math.min(1, dt * 3.5));

      // Rotate employee name assignments rapidly during spin when roster > card count
      if (this.mode === 'spinning' && this.roster.length > this.cards.length && Math.random() < 0.65) {
        for (let k = 0; k < 6; k++) {
          const ci = Math.floor(Math.random() * this.cards.length);
          const ri = Math.floor(Math.random() * this.roster.length);
          this.cards[ci].person = this.roster[ri];
        }
      }

      // Morph cards smoothly to target positions
      const morphLerp = Math.min(1, dt * 4.8);
      for (let i = 0; i < this.cards.length; i++) {
        const c = this.cards[i];
        c.x = lerp(c.x, c.tx, morphLerp);
        c.y = lerp(c.y, c.ty, morphLerp);
        c.z = lerp(c.z, c.tz, morphLerp);
      }

      // Background stars gentle drift
      for (let i = 0; i < this.bgStars.length; i++) {
        const s = this.bgStars[i];
        s.y += s.driftY * dt * (1 + this.vortexEnergy * 2.5);
        if (s.y < -0.04) {
          s.y = 1.04;
          s.x = Math.random();
        }
      }

      // Shockwaves
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.r += dt * 780;
        sw.alpha -= dt * 1.15;
        if (sw.alpha <= 0 || sw.r >= sw.maxR) {
          this.shockwaves.splice(i, 1);
        }
      }

      // Confetti physics
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const cf = this.confetti[i];
        cf.vx *= (1 - dt * 1.15);
        cf.vy += 420 * dt;
        cf.vy *= (1 - dt * 0.45);
        cf.x += cf.vx * dt;
        cf.y += cf.vy * dt;
        cf.rot += cf.vRot * dt;
        cf.tilt += cf.vTilt * dt;
        cf.life -= dt;
        if (cf.life <= 0 || cf.y > this.height + 60) {
          this.confetti.splice(i, 1);
        }
      }

      // Firework sparks physics
      for (let i = this.fireworkSparks.length - 1; i >= 0; i--) {
        const sp = this.fireworkSparks[i];
        sp.px = sp.x;
        sp.py = sp.y;
        sp.vx *= (1 - dt * 1.9);
        sp.vy = sp.vy * (1 - dt * 1.9) + 150 * dt;
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt;
        if (sp.life <= 0) {
          this.fireworkSparks.splice(i, 1);
        }
      }

      // Ongoing celebration fireworks
      if (this.celebrateTimer > 0) {
        this.celebrateTimer -= dt;
        this.fireworkCooldown -= dt;
        if (this.fireworkCooldown <= 0) {
          this.fireworkCooldown = 0.65 + Math.random() * 0.7;
          this._detonateFirework(
            this.width * (0.16 + Math.random() * 0.68),
            this.height * (0.14 + Math.random() * 0.34)
          );
        }
      }
    }

    render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const cx = w * 0.5;
      const cy = w < 640 ? h * 0.50 : h * 0.53;
      const R = this._getSphereRadius();
      const th = this.theme;

      // 1. Rich Multi-Layer Cosmic Gradient Background
      const bgGrad = ctx.createRadialGradient(cx, cy * 0.92, R * 0.08, cx, cy, Math.max(w, h) * 0.78);
      bgGrad.addColorStop(0, th.bgMid);
      bgGrad.addColorStop(0.56, th.bgTop);
      bgGrad.addColorStop(1, th.bgBot);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // 2. Volumetric Rotating God-Ray Beams
      ctx.save();
      ctx.translate(cx, cy);
      const beamCount = 10;
      const beamAlpha = 0.55 + this.vortexEnergy * 0.75;
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < beamCount; i++) {
        const ang = (Math.PI * 2 * i) / beamCount + this.time * (0.08 + this.vortexEnergy * 0.42);
        ctx.save();
        ctx.rotate(ang);
        const rayLen = Math.max(w, h) * 0.75;
        const rayGrad = ctx.createLinearGradient(0, 0, rayLen, 0);
        rayGrad.addColorStop(0, th.beamColor);
        rayGrad.addColorStop(0.6, 'rgba(255,255,255,0)');
        ctx.globalAlpha = beamAlpha * (0.45 + 0.35 * Math.sin(this.time * 1.4 + i));
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(rayLen, -rayLen * 0.085);
        ctx.lineTo(rayLen, rayLen * 0.085);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();

      // 3. Background Stars & Floating Warm Bokeh
      for (let i = 0; i < this.bgStars.length; i++) {
        const s = this.bgStars[i];
        const alpha = 0.22 + 0.58 * (0.5 + 0.5 * Math.sin(this.time * s.speed + s.phase));
        const sx = s.x * w;
        const sy = s.y * h;
        ctx.fillStyle = th.particleColors[s.colorIdx % th.particleColors.length];
        if (s.bokeh) {
          ctx.globalAlpha = alpha * 0.22;
          ctx.beginPath();
          ctx.arc(sx, sy, s.r * 5.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = alpha * 0.85;
          ctx.beginPath();
          ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // 4. Dual Tilted Orbital Halo Rings around the 3D Sphere
      this._renderOrbitalRings(ctx, cx, cy, R);

      // 5. Central Core Energy Aura (glows stronger during spin)
      const coreRadius = R * (0.58 + this.vortexEnergy * 0.36 + 0.04 * Math.sin(this.time * 3));
      const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, coreRadius);
      coreGrad.addColorStop(0, th.accent + (this.vortexEnergy > 0.3 ? '55' : '24'));
      coreGrad.addColorStop(0.45, th.cardGlow + '14');
      coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 6. 3D Perspective Projection (scale = 1.0 at z = 0 for ALL viewports from 390px to 4K!)
      const fov = R * 3.25;
      const camZ = R * 3.25;
      const cosY = Math.cos(this.rotY + this.targetTiltY);
      const sinY = Math.sin(this.rotY + this.targetTiltY);
      const cosX = Math.cos(this.rotX);
      const sinX = Math.sin(this.rotX);

      // Render back-half orbiting stardust first
      const frontParticles = [];
      for (let i = 0; i < this.orbitParticles.length; i++) {
        const p = this.orbitParticles[i];
        const a = p.angle + this.time * p.orbitSpeed * (1 + this.vortexEnergy * 3.8);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ox = (p.baseX * ca - p.baseZ * sa) * R;
        const oy = p.baseY * R;
        const oz = (p.baseX * sa + p.baseZ * ca) * R;

        const rx = ox * cosY - oz * sinY;
        const rz1 = ox * sinY + oz * cosY;
        const ry = oy * cosX - rz1 * sinX;
        const rz = oy * sinX + rz1 * cosX;

        const depth = camZ - rz;
        if (depth <= 40) continue;
        const scale = fov / depth;
        const sx = cx + rx * scale;
        const sy = cy + ry * scale;
        const twinkle = 0.45 + 0.55 * Math.sin(this.time * 3.2 + p.twinkle);
        const alpha = clamp((rz + R * 1.4) / (R * 2.8), 0.14, 0.95) * twinkle;

        if (rz > 0) {
          frontParticles.push({ sx, sy, r: p.size * scale, alpha, colorIdx: p.colorIdx });
        } else {
          ctx.globalAlpha = alpha * 0.7;
          ctx.fillStyle = th.particleColors[p.colorIdx % th.particleColors.length];
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(0.7, p.size * scale), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Project & depth-sort 3D Name Cards
      const projected = [];
      const swirlTwist = this.vortexEnergy * 0.95;

      for (let i = 0; i < this.cards.length; i++) {
        const c = this.cards[i];
        let lx = c.x;
        let ly = c.y;
        let lz = c.z;

        // Subtle galaxy swirl twist during high-speed spin
        if (swirlTwist > 0.01) {
          const twistAng = (ly / Math.max(1, R)) * swirlTwist * 1.4;
          const ct = Math.cos(twistAng);
          const st = Math.sin(twistAng);
          const nx = lx * ct - lz * st;
          const nz = lx * st + lz * ct;
          lx = nx * (1 + this.vortexEnergy * 0.12);
          lz = nz * (1 + this.vortexEnergy * 0.12);
        }

        const rx = lx * cosY - lz * sinY;
        const rz1 = lx * sinY + lz * cosY;
        const ry = ly * cosX - rz1 * sinX;
        const rz = ly * sinX + rz1 * cosX;

        const depth = camZ - rz;
        if (depth <= 60) continue;
        const scale = fov / depth;
        c.px = cx + rx * scale;
        c.py = cy + ry * scale;
        c.pz = rz;
        c.scale = scale;
        projected.push(c);
      }

      // Painter's algorithm: farthest first
      projected.sort(function (a, b) { return a.pz - b.pz; });

      // Base card size responsive to screen resolution (compact on mobile viewports)
      const isMobile = w < 640;
      const baseCardW = isMobile ? clamp(R * 0.56, 56, 68) : clamp(R * 0.42, 92, 114);
      const baseCardH = isMobile ? clamp(baseCardW * 0.48, 28, 34) : clamp(baseCardW * 0.44, 42, 50);

      for (let i = 0; i < projected.length; i++) {
        const c = projected[i];
        const depthNorm = clamp((c.pz + R) / (2 * R), 0, 1);
        const alpha = lerp(0.16, 0.98, Math.pow(depthNorm, 1.35));
        const cw = baseCardW * c.scale;
        const ch = baseCardH * c.scale;
        const x = c.px - cw * 0.5;
        const y = c.py - ch * 0.5;

        ctx.save();
        ctx.globalAlpha = alpha;

        // Subtle motion stretch during fast spin
        if (this.vortexEnergy > 0.25 && depthNorm > 0.5) {
          ctx.shadowColor = th.cardGlow;
          ctx.shadowBlur = 14 * this.vortexEnergy;
        } else if (depthNorm > 0.72) {
          ctx.shadowColor = th.cardGlow;
          ctx.shadowBlur = 10 * (depthNorm - 0.5);
        }

        // Frosted Metallic Card Panel
        roundRectPath(ctx, x, y, cw, ch, Math.max(4, 9 * c.scale));
        ctx.fillStyle = th.cardFill;
        ctx.fill();

        ctx.lineWidth = Math.max(0.8, (depthNorm > 0.65 ? 1.5 : 1.0) * c.scale);
        ctx.strokeStyle = th.cardStroke;
        ctx.stroke();

        // Subtle top metallic specular highlight strip
        if (depthNorm > 0.42) {
          ctx.shadowBlur = 0;
          ctx.fillStyle = th.accent;
          ctx.globalAlpha = alpha * 0.24;
          ctx.fillRect(x + cw * 0.14, y + 1.5 * c.scale, cw * 0.72, Math.max(1, 1.8 * c.scale));
          ctx.globalAlpha = alpha;
        }

        // Crisp Employee Name & Department Text (visual-width aware for both CJK and Latin)
        ctx.shadowBlur = 0;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const isLatin = /^[A-Za-z0-9 .,'-]+$/.test(c.person.name);
        const nameSize = Math.max(
          isMobile ? 8 : 9,
          Math.round((isMobile ? (isLatin ? 9.5 : 11) : (isLatin ? 12.8 : 15)) * c.scale)
        );
        ctx.font = '700 ' + nameSize + 'px ' + FONT_STACK;
        ctx.fillStyle = th.textMain;
        const maxNameChars = isLatin ? (isMobile ? 11 : 15) : (isMobile ? 4 : 6);
        const displayName = c.person.name.length > maxNameChars ? c.person.name.slice(0, maxNameChars - 1) + '…' : c.person.name;
        ctx.fillText(displayName, c.px, c.py - ch * (isMobile ? 0.11 : 0.13));

        if (ch >= (isMobile ? 22 : 28) && c.person.dept) {
          const isDeptLatin = /^[A-Za-z0-9 &.,'-]+$/.test(c.person.dept);
          const deptSize = Math.max(7, Math.round((isMobile ? 7.2 : (isDeptLatin ? 9.2 : 9.8)) * c.scale));
          ctx.font = '400 ' + deptSize + 'px ' + FONT_STACK;
          ctx.fillStyle = th.textSub;
          const maxDept = isDeptLatin ? (isMobile ? 12 : 16) : (isMobile ? 6 : 8);
          const displayDept = c.person.dept.length > maxDept ? c.person.dept.slice(0, maxDept - 1) + '…' : c.person.dept;
          ctx.fillText(displayDept, c.px, c.py + ch * 0.24);
        }

        ctx.restore();
      }

      // Render foreground orbiting stardust in front of sphere
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < frontParticles.length; i++) {
        const fp = frontParticles[i];
        ctx.globalAlpha = fp.alpha;
        ctx.fillStyle = th.particleColors[fp.colorIdx % th.particleColors.length];
        ctx.beginPath();
        ctx.arc(fp.sx, fp.sy, Math.max(0.8, fp.r), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 7. Shockwaves + Fireworks + 3D Confetti (rendered on crisp foreground FX canvas above modal!)
      const fx = this.fxCtx || ctx;
      if (this.fxCtx) {
        this.fxCtx.clearRect(0, 0, w, h);
      }

      for (let i = 0; i < this.shockwaves.length; i++) {
        const sw = this.shockwaves[i];
        fx.save();
        fx.globalCompositeOperation = 'screen';
        fx.globalAlpha = Math.max(0, sw.alpha);
        fx.strokeStyle = th.accent;
        fx.lineWidth = sw.width;
        fx.beginPath();
        fx.arc(cx, cy, sw.r, 0, Math.PI * 2);
        fx.stroke();
        fx.restore();
      }

      if (this.fireworkSparks.length) {
        fx.save();
        fx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < this.fireworkSparks.length; i++) {
          const sp = this.fireworkSparks[i];
          const a = clamp(sp.life / sp.maxLife, 0, 1);
          fx.globalAlpha = a;
          fx.strokeStyle = sp.color;
          fx.lineWidth = sp.size * 1.15;
          fx.lineCap = 'round';
          fx.beginPath();
          fx.moveTo(sp.px, sp.py);
          fx.lineTo(sp.x, sp.y);
          fx.stroke();
        }
        fx.restore();
      }

      if (this.confetti.length) {
        fx.save();
        for (let i = 0; i < this.confetti.length; i++) {
          const cf = this.confetti[i];
          const alpha = clamp(cf.life / 0.8, 0, 1);
          fx.save();
          fx.globalAlpha = alpha;
          fx.translate(cf.x, cf.y);
          fx.rotate(cf.rot);
          fx.scale(1, Math.cos(cf.tilt));
          fx.fillStyle = cf.color;
          fx.fillRect(-cf.w * 0.5, -cf.h * 0.5, cf.w, cf.h);
          fx.restore();
        }
        fx.restore();
      }

      ctx.globalAlpha = 1;
      if (this.fxCtx) this.fxCtx.globalAlpha = 1;
    }

    _renderOrbitalRings(ctx, cx, cy, R) {
      const th = this.theme;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.globalCompositeOperation = 'screen';

      const rings = [
        { rx: R * 1.38, ry: R * 0.34, tilt: -0.22, speed: 0.45, dash: [8, 12] },
        { rx: R * 1.54, ry: R * 0.42, tilt: 0.28, speed: -0.32, dash: [2, 10] }
      ];

      for (let i = 0; i < rings.length; i++) {
        const rg = rings[i];
        ctx.save();
        ctx.rotate(rg.tilt + Math.sin(this.time * 0.3 + i) * 0.04);
        ctx.strokeStyle = th.ringColor;
        ctx.lineWidth = 1.4;
        ctx.setLineDash(rg.dash);
        ctx.lineDashOffset = -this.time * 28 * (i === 0 ? 1 : -1) * (1 + this.vortexEnergy * 4);
        ctx.beginPath();
        ctx.ellipse(0, 0, rg.rx, rg.ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Bright traveling star comet on each orbital ring
        const nodeAng = this.time * rg.speed * (1 + this.vortexEnergy * 4.5) + i * 2.1;
        const nx = Math.cos(nodeAng) * rg.rx;
        const ny = Math.sin(nodeAng) * rg.ry;
        const glow = ctx.createRadialGradient(nx, ny, 0, nx, ny, 14);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(0.35, th.accent);
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(nx, ny, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }
  }

  global.XY_ENGINE3D_CLASS = Lottery3DEngine;
})(typeof window !== 'undefined' ? window : globalThis);
