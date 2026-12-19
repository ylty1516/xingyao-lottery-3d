/**
 * 星耀年会 3D - 纯 Web Audio API 现场音效合成器
 * 零外部 MP3/WAV 依赖，实时合成鼓点滚动、悬念加速、开奖号角、烟花礼炮与玻璃交互音效
 */
(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.muted = false;
      this.volume = 0.72;
      this.spinTimer = null;
      this.spinStep = 0;
      this.noiseBuffer = null;
    }

    ensureContext() {
      if (typeof window === 'undefined') return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.volume;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this._createNoiseBuffer(this.ctx, 1.5);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
      return this.ctx;
    }

    _createNoiseBuffer(ctx, durationSec) {
      const sampleRate = ctx.sampleRate;
      const length = Math.floor(sampleRate * durationSec);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
      }
    }

    setVolume(vol) {
      this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
      if (this.masterGain && this.ctx && !this.muted) {
        this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
      }
    }

    playClick() {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.045);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.055);
    }

    _playDrumTick(accent, pitchScale) {
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // 1. 低频定音鼓身 (Timpani / Tom punch)
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = (accent ? 150 : 118) * pitchScale;
      osc.frequency.setValueAtTime(baseFreq * 1.35, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.65, now + 0.09);
      oscGain.gain.setValueAtTime(accent ? 0.28 : 0.16, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(oscGain);
      oscGain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.12);

      // 2. 军鼓沙锤高频颗粒 (Snare transient)
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = accent ? 2600 : 1900;
        filter.Q.value = 1.4;
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(accent ? 0.13 : 0.06, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.masterGain);
        src.start(now, Math.random() * 0.5, 0.06);
      }

      // 3. 闪烁星光琶音点缀
      if (accent) {
        const notes = [523.25, 659.25, 783.99, 1046.5, 1174.66, 1318.51];
        const noteFreq = notes[this.spinStep % notes.length];
        const chime = ctx.createOscillator();
        const cGain = ctx.createGain();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(noteFreq, now);
        cGain.gain.setValueAtTime(0.075, now);
        cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        chime.connect(cGain);
        cGain.connect(this.masterGain);
        chime.start(now);
        chime.stop(now + 0.15);
      }
    }

    startSpinLoop() {
      this.stopSpinLoop();
      this.ensureContext();
      this.spinStep = 0;

      const scheduleNext = () => {
        if (!this.spinTimer) return;
        const step = this.spinStep++;
        const accent = step % 4 === 0;
        const pitchScale = 1 + Math.min(0.45, step * 0.012);
        this._playDrumTick(accent, pitchScale);
        // 节奏由稳健渐速到紧张高频
        const interval = Math.max(68, 138 - Math.min(70, step * 2.2));
        this.spinTimer = setTimeout(scheduleNext, interval);
      };

      this.spinTimer = setTimeout(scheduleNext, 10);
    }

    stopSpinLoop() {
      if (this.spinTimer) {
        clearTimeout(this.spinTimer);
        this.spinTimer = null;
      }
    }

    playWinFanfare() {
      this.stopSpinLoop();
      if (this.muted) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // 1. 电影感重低音冲击波 (Sub Impact Boom)
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(130, now);
      sub.frequency.exponentialRampToValueAtTime(38, now + 0.55);
      subGain.gain.setValueAtTime(0.48, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      sub.connect(subGain);
      subGain.connect(this.masterGain);
      sub.start(now);
      sub.stop(now + 0.68);

      // 2. 盛典凯旋铜管和弦 (Grand C Major 9 Fanfare)
      const fanfareEvents = [
        { t: 0.00, notes: [523.25, 659.25, 783.99], dur: 0.22, vol: 0.14 },
        { t: 0.16, notes: [587.33, 783.99, 987.77], dur: 0.22, vol: 0.14 },
        { t: 0.32, notes: [523.25, 659.25, 783.99, 1046.5, 1174.66], dur: 1.35, vol: 0.15 }
      ];

      fanfareEvents.forEach((ev) => {
        ev.notes.forEach((freq) => {
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();

          osc1.type = 'sawtooth';
          osc2.type = 'triangle';
          osc1.frequency.setValueAtTime(freq, now + ev.t);
          osc2.frequency.setValueAtTime(freq * 1.003, now + ev.t); // 轻微失谐营造宏大合唱感

          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(2800, now + ev.t);
          filter.frequency.exponentialRampToValueAtTime(1100, now + ev.t + ev.dur);

          gain.gain.setValueAtTime(0.001, now + ev.t);
          gain.gain.linearRampToValueAtTime(ev.vol / ev.notes.length * 1.8, now + ev.t + 0.035);
          gain.gain.exponentialRampToValueAtTime(0.001, now + ev.t + ev.dur);

          osc1.connect(filter);
          osc2.connect(filter);
          filter.connect(gain);
          gain.connect(this.masterGain);

          osc1.start(now + ev.t);
          osc2.start(now + ev.t);
          osc1.stop(now + ev.t + ev.dur + 0.04);
          osc2.stop(now + ev.t + ev.dur + 0.04);
        });
      });

      // 3. 星光钟琴上行扫弦 (Sparkle Shimmer)
      const sparkle = [1046.5, 1318.51, 1567.98, 1975.53, 2093.0, 2637.02];
      sparkle.forEach((freq, i) => {
        const start = now + 0.34 + i * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.09, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(start);
        osc.stop(start + 0.7);
      });

      // 4. 礼炮烟花爆裂声 (Firework Crackle Bursts)
      if (this.noiseBuffer) {
        [0.05, 0.42, 0.85].forEach((delay) => {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1200 + Math.random() * 900, now + delay);
          filter.Q.value = 0.9;
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.22, now + delay);
          gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.32);
          src.connect(filter);
          filter.connect(gain);
          gain.connect(this.masterGain);
          src.start(now + delay, Math.random() * 0.4, 0.34);
        });
      }
    }
  }

  global.XY_AUDIO = new SoundEngine();
})(typeof window !== 'undefined' ? window : globalThis);
