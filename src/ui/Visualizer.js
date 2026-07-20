/**
 * Tinnitus Lab - High-Resolution Audio Visualizer
 * Renders Oscilloscope (Time Domain) and FFT Spectrum Analyzer with Target Frequency Marker & Notch Cutout.
 */

export class Visualizer {
  constructor(canvasElement, audioEngine) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d');
    this.engine = audioEngine;
    this.animationFrameId = null;

    // View mode: 'spectrum' | 'oscilloscope' | 'split'
    this.mode = 'split';

    // Buffers for Analyser
    this.dataTime = null;
    this.dataFreq = null;

    this.resizeCanvas();
    window.addEventListener('resize', () => this.resizeCanvas());
  }

  resizeCanvas() {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.ctx.scale(dpr, dpr);
    this.width = rect.width;
    this.height = rect.height;
  }

  start() {
    if (this.animationFrameId) return;
    const render = () => {
      this.draw();
      this.animationFrameId = requestAnimationFrame(render);
    };
    render();
  }

  stop() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  draw() {
    const { width, height, ctx } = this;
    ctx.clearRect(0, 0, width, height);

    // Dark Studio Background
    ctx.fillStyle = '#0c0f17';
    ctx.fillRect(0, 0, width, height);

    // Subtle Frequency Grid Lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    const gridCols = 8;
    const gridRows = 4;
    for (let i = 1; i < gridCols; i++) {
      const x = (width / gridCols) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let j = 1; j < gridRows; j++) {
      const y = (height / gridRows) * j;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    if (!this.engine.analyser) return;

    const analyser = this.engine.analyser;
    const bufferLength = analyser.frequencyBinCount;
    if (!this.dataTime || this.dataTime.length !== bufferLength) {
      this.dataTime = new Uint8Array(bufferLength);
      this.dataFreq = new Uint8Array(bufferLength);
    }

    analyser.getByteTimeDomainData(this.dataTime);
    analyser.getByteFrequencyData(this.dataFreq);

    if (this.mode === 'split') {
      const topHeight = height * 0.52;
      this.drawSpectrum(0, 0, width, topHeight, bufferLength);
      this.drawOscilloscope(0, topHeight, width, height - topHeight, bufferLength);
    } else if (this.mode === 'spectrum') {
      this.drawSpectrum(0, 0, width, height, bufferLength);
    } else {
      this.drawOscilloscope(0, 0, width, height, bufferLength);
    }
  }

  drawSpectrum(x, y, w, h, bufferLength) {
    const { ctx, engine } = this;
    const sampleRate = engine.ctx ? engine.ctx.sampleRate : 44100;
    const targetFreq = engine.frequency;

    // Gradient Fill for FFT Waveform
    const gradient = ctx.createLinearGradient(x, y + h, x, y);
    gradient.addColorStop(0, 'rgba(0, 240, 255, 0.1)');
    gradient.addColorStop(0.5, 'rgba(0, 240, 255, 0.35)');
    gradient.addColorStop(1, 'rgba(245, 158, 11, 0.7)');

    ctx.fillStyle = gradient;
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 1.5;

    const minHz = 20;
    const maxHz = 20000;
    const logMin = Math.log10(minHz);
    const logMax = Math.log10(maxHz);

    ctx.beginPath();
    ctx.moveTo(x, y + h);

    for (let i = 0; i < bufferLength; i++) {
      const freqHz = (i * sampleRate) / (bufferLength * 2);
      if (freqHz < minHz || freqHz > maxHz) continue;

      const logPos = (Math.log10(freqHz) - logMin) / (logMax - logMin);
      const px = x + logPos * w;
      const v = this.dataFreq[i] / 255;
      const py = y + h - (v * (h - 15));

      ctx.lineTo(px, py);
    }

    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Target Frequency Cursor & Bandwidth / Notch Zone
    const targetLogPos = (Math.log10(targetFreq) - logMin) / (logMax - logMin);
    const targetX = x + targetLogPos * w;

    // Vertical dashed marker
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(targetX, y);
    ctx.lineTo(targetX, y + h);
    ctx.stroke();
    ctx.setLineDash([]);

    // Highlight notch / bandwidth band
    if (engine.mode === 'notched' && engine.notchEnabled) {
      const q = engine.notchQ;
      const bwHz = targetFreq / q;
      const lowHz = Math.max(minHz, targetFreq - bwHz / 2);
      const highHz = Math.min(maxHz, targetFreq + bwHz / 2);

      const lowX = x + ((Math.log10(lowHz) - logMin) / (logMax - logMin)) * w;
      const highX = x + ((Math.log10(highHz) - logMin) / (logMax - logMin)) * w;

      ctx.fillStyle = 'rgba(245, 158, 11, 0.15)';
      ctx.fillRect(lowX, y, Math.max(3, highX - lowX), h);
    }

    // Badge Pill
    const badgeText = `${Math.round(targetFreq).toLocaleString()} Hz`;
    ctx.font = '600 11px "JetBrains Mono", monospace';
    const textWidth = ctx.measureText(badgeText).width;
    const badgeW = textWidth + 14;
    const badgeH = 18;
    let badgeX = targetX - badgeW / 2;
    badgeX = Math.max(x + 6, Math.min(x + w - badgeW - 6, badgeX));

    ctx.fillStyle = 'rgba(12, 15, 23, 0.9)';
    ctx.beginPath();
    ctx.roundRect(badgeX, y + 6, badgeW, badgeH, 4);
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.fillText(badgeText, badgeX + 7, y + 19);

    // Section Header
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.font = '600 10px Inter, sans-serif';
    ctx.fillText('FFT SPECTRUM ANALYZER', x + 10, y + 16);
  }

  drawOscilloscope(x, y, w, h, bufferLength) {
    const { ctx, engine } = this;

    ctx.strokeStyle = engine.polarityInvert ? '#f43f5e' : '#00f0ff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();

    const sliceWidth = w / bufferLength;
    let px = x;

    for (let i = 0; i < bufferLength; i++) {
      const v = this.dataTime[i] / 128.0;
      const py = y + (v * (h / 2));

      if (i === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
      px += sliceWidth;
    }

    ctx.stroke();

    // Section Label
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.font = '600 10px Inter, sans-serif';
    ctx.fillText('OSCILLOSCOPE WAVEFORM', x + 10, y + 16);

    // Phase telemetry
    if (engine.phaseDegrees > 0 || engine.polarityInvert) {
      const info = `PHASE: ${engine.phaseDegrees}° ${engine.polarityInvert ? '(180° INVERTED)' : ''}`;
      ctx.fillStyle = engine.polarityInvert ? '#f43f5e' : '#00f0ff';
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillText(info, x + w - 180, y + 16);
    }
  }
}
