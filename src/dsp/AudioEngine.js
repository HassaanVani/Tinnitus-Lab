/**
 * Tinnitus Lab - Web Audio API DSP Engine
 * Handles precision tone generation, narrowband noise synthesis, dual-channel phase & spatial stereo shifts,
 * notched sound therapy filters, and audio analysis.
 */

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.limiter = null;
    this.analyser = null;

    // Mode: 'tone' | 'noise' | 'notched'
    this.mode = 'tone';
    this.isPlaying = false;

    // Parameters
    this.frequency = 6000; // default 6 kHz center frequency
    this.waveform = 'sine'; // sine, triangle, sawtooth, square
    this.noiseType = 'white'; // white, pink
    this.bandwidthQ = 15; // Q factor for narrowband noise (higher = narrower)

    // Phase & Stereo Spatial
    this.phaseDegrees = 0; // 0 to 360 degrees
    this.polarityInvert = false; // 180 deg inversion toggle
    this.spatialDelayMs = 0; // 0 to 10ms interaural delay
    this.balance = 0; // -1 (Left) to +1 (Right)

    // Notched Therapy
    this.notchEnabled = true;
    this.notchQ = 20; // Sharpness of notch cut out
    this.presetType = 'rain'; // rain, ocean, pink
    this.uploadedAudioBuffer = null;

    // Audio Nodes
    this.oscillator = null;
    this.noiseSourceNode = null;
    this.noiseBandpass = null;

    this.splitter = null;
    this.merger = null;
    this.leftGain = null;
    this.rightGain = null;
    this.rightPhaseDelayNode = null;
    this.rightPolarityGain = null;

    // Notched Ambient Nodes
    this.ambientSourceNode = null;
    this.ambientNotchFilter = null;
    this.ambientGain = null;
    this.lfoOsc = null;
    this.lfoGain = null;

    // Noise Buffers cache
    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
  }

  /**
   * Initialize AudioContext and core routing
   */
  async init() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioCtx();

    // Master Limiter to prevent clipping
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.setValueAtTime(-1.0, this.ctx.currentTime);
    this.limiter.knee.setValueAtTime(0, this.ctx.currentTime);
    this.limiter.ratio.setValueAtTime(20, this.ctx.currentTime);
    this.limiter.attack.setValueAtTime(0.003, this.ctx.currentTime);
    this.limiter.release.setValueAtTime(0.1, this.ctx.currentTime);

    // Master Gain (Default safe volume 0.3)
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.3, this.ctx.currentTime);

    // Analyser Node for Visualizers
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.85;

    // Signal Bus for mono/stereo input sources
    this.signalBus = this.ctx.createGain();

    // Channel Merger for Dual-Channel Phase/Spatial controls
    this.merger = this.ctx.createChannelMerger(2);

    this.leftGain = this.ctx.createGain();
    this.rightGain = this.ctx.createGain();

    this.rightPhaseDelayNode = this.ctx.createDelay(1.0); // max 1 second delay
    this.rightPolarityGain = this.ctx.createGain();

    // Pre-generate noise buffers
    this.generateNoiseBuffers();

    // Connect Routing Chain:
    // Signal Bus -> Left Gain -> Merger L (0)
    // Signal Bus -> Right Delay -> Invert -> Right Gain -> Merger R (1)
    this.signalBus.connect(this.leftGain);

    this.signalBus.connect(this.rightPhaseDelayNode);
    this.rightPhaseDelayNode.connect(this.rightPolarityGain);
    this.rightPolarityGain.connect(this.rightGain);

    this.leftGain.connect(this.merger, 0, 0);
    this.rightGain.connect(this.merger, 0, 1);

    this.merger.connect(this.limiter);
    this.limiter.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);

    this.updateSpatialNodes();
  }

  async ensureContext() {
    if (!this.ctx) {
      await this.init();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  /**
   * Synthesize White & Pink noise buffers
   */
  generateNoiseBuffers() {
    const bufferSize = this.ctx.sampleRate * 3; // 3 seconds loop
    this.whiteNoiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const wData = this.whiteNoiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      wData[i] = Math.random() * 2 - 1;
    }

    // Paul Kellet's Pink Noise algorithm
    this.pinkNoiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const pData = this.pinkNoiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pData[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      pData[i] *= 0.11; // scale volume
      b6 = white * 0.115926;
    }
  }

  /**
   * Start Audio playback based on current mode
   */
  async start() {
    await this.ensureContext();
    this.stopNodes();

    const now = this.ctx.currentTime;

    if (this.mode === 'tone') {
      // Precision Tone Generator
      this.oscillator = this.ctx.createOscillator();
      this.oscillator.type = this.waveform;
      this.oscillator.frequency.setValueAtTime(this.frequency, now);

      const toneGain = this.ctx.createGain();
      toneGain.gain.setValueAtTime(0.01, now);
      toneGain.gain.exponentialRampToValueAtTime(0.3, now + 0.05);

      this.oscillator.connect(toneGain);
      toneGain.connect(this.signalBus);
      this.oscillator.start(now);
    } else if (this.mode === 'noise') {
      // Narrowband Noise Generator
      const source = this.ctx.createBufferSource();
      source.buffer = this.noiseType === 'pink' ? this.pinkNoiseBuffer : this.whiteNoiseBuffer;
      source.loop = true;

      this.noiseBandpass = this.ctx.createBiquadFilter();
      this.noiseBandpass.type = 'bandpass';
      this.noiseBandpass.frequency.setValueAtTime(this.frequency, now);
      this.noiseBandpass.Q.setValueAtTime(this.bandwidthQ, now);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.01, now);
      noiseGain.gain.linearRampToValueAtTime(0.4, now + 0.05);

      source.connect(this.noiseBandpass);
      this.noiseBandpass.connect(noiseGain);
      noiseGain.connect(this.signalBus);

      source.start(now);
      this.noiseSourceNode = source;
    } else if (this.mode === 'notched') {
      // Notched Sound Therapy
      await this.startNotchedSound(now);
    }

    this.isPlaying = true;
  }

  /**
   * Stop active synthesis nodes smoothly
   */
  stop() {
    if (!this.ctx) return;
    this.stopNodes();
    this.isPlaying = false;
  }

  stopNodes() {
    const now = this.ctx ? this.ctx.currentTime : 0;
    if (this.oscillator) {
      try { this.oscillator.stop(now); } catch (_) {}
      this.oscillator.disconnect();
      this.oscillator = null;
    }
    if (this.noiseSourceNode) {
      try { this.noiseSourceNode.stop(now); } catch (_) {}
      this.noiseSourceNode.disconnect();
      this.noiseSourceNode = null;
    }
    if (this.ambientSourceNode) {
      try { this.ambientSourceNode.stop(now); } catch (_) {}
      this.ambientSourceNode.disconnect();
      this.ambientSourceNode = null;
    }
    if (this.lfoOsc) {
      try { this.lfoOsc.stop(now); } catch (_) {}
      this.lfoOsc.disconnect();
      this.lfoOsc = null;
    }
  }

  /**
   * Notched Sound Therapy generator & player
   */
  async startNotchedSound(now) {
    this.ambientNotchFilter = this.ctx.createBiquadFilter();
    this.ambientNotchFilter.type = this.notchEnabled ? 'notch' : 'allpass';
    this.ambientNotchFilter.frequency.setValueAtTime(this.frequency, now);
    this.ambientNotchFilter.Q.setValueAtTime(this.notchQ, now);

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.setValueAtTime(0.3, now);

    if (this.uploadedAudioBuffer) {
      // Play user uploaded custom track
      const source = this.ctx.createBufferSource();
      source.buffer = this.uploadedAudioBuffer;
      source.loop = true;
      source.connect(this.ambientNotchFilter);
      this.ambientSourceNode = source;
      source.start(now);
    } else {
      // Synthesize high quality ambient preset (Rain / Ocean Waves / Pink Noise)
      if (this.presetType === 'rain') {
        const source = this.ctx.createBufferSource();
        source.buffer = this.pinkNoiseBuffer;
        source.loop = true;

        const rainFilter = this.ctx.createBiquadFilter();
        rainFilter.type = 'lowpass';
        rainFilter.frequency.setValueAtTime(3200, now);

        source.connect(rainFilter);
        rainFilter.connect(this.ambientNotchFilter);
        this.ambientSourceNode = source;
        source.start(now);
      } else if (this.presetType === 'ocean') {
        const source = this.ctx.createBufferSource();
        source.buffer = this.pinkNoiseBuffer;
        source.loop = true;

        const oceanFilter = this.ctx.createBiquadFilter();
        oceanFilter.type = 'lowpass';
        oceanFilter.frequency.setValueAtTime(1200, now);

        // LFO for wave modulation
        this.lfoOsc = this.ctx.createOscillator();
        this.lfoOsc.frequency.setValueAtTime(0.12, now); // ~8 sec ocean swell
        this.lfoGain = this.ctx.createGain();
        this.lfoGain.gain.setValueAtTime(0.15, now);

        const modGain = this.ctx.createGain();
        modGain.gain.setValueAtTime(0.2, now);
        this.lfoOsc.connect(this.lfoGain);
        this.lfoGain.connect(modGain.gain);

        source.connect(oceanFilter);
        oceanFilter.connect(modGain);
        modGain.connect(this.ambientNotchFilter);

        this.lfoOsc.start(now);
        this.ambientSourceNode = source;
        source.start(now);
      } else {
        // Flat Pink Noise preset
        const source = this.ctx.createBufferSource();
        source.buffer = this.pinkNoiseBuffer;
        source.loop = true;
        source.connect(this.ambientNotchFilter);
        this.ambientSourceNode = source;
        source.start(now);
      }
    }

    this.ambientNotchFilter.connect(this.ambientGain);
    this.ambientGain.connect(this.signalBus);
  }

  /**
   * Set Center Frequency (500 Hz - 20,000 Hz)
   */
  setFrequency(freq) {
    this.frequency = Math.max(500, Math.min(20000, freq));
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.oscillator) {
      this.oscillator.frequency.setTargetAtTime(this.frequency, now, 0.01);
    }
    if (this.noiseBandpass) {
      this.noiseBandpass.frequency.setTargetAtTime(this.frequency, now, 0.01);
    }
    if (this.ambientNotchFilter) {
      this.ambientNotchFilter.frequency.setTargetAtTime(this.frequency, now, 0.01);
    }
    this.updateSpatialNodes();
  }

  /**
   * Set Waveform for tone generator
   */
  setWaveform(type) {
    this.waveform = type;
    if (this.oscillator) {
      this.oscillator.type = type;
    }
  }

  /**
   * Set Noise Type (white or pink)
   */
  setNoiseType(type) {
    this.noiseType = type;
    if (this.isPlaying && this.mode === 'noise') {
      this.start();
    }
  }

  /**
   * Set Bandwidth Q Factor
   */
  setBandwidthQ(q) {
    this.bandwidthQ = Math.max(0.5, Math.min(50, q));
    if (this.noiseBandpass && this.ctx) {
      this.noiseBandpass.Q.setTargetAtTime(this.bandwidthQ, this.ctx.currentTime, 0.01);
    }
  }

  /**
   * Phase & Spatial Stereo Control Updates
   */
  setPhaseDegrees(deg) {
    this.phaseDegrees = ((deg % 360) + 360) % 360;
    this.updateSpatialNodes();
  }

  setPolarityInvert(invert) {
    this.polarityInvert = !!invert;
    this.updateSpatialNodes();
  }

  setSpatialDelayMs(ms) {
    this.spatialDelayMs = Math.max(0, Math.min(10, ms));
    this.updateSpatialNodes();
  }

  setBalance(bal) {
    this.balance = Math.max(-1, Math.min(1, bal));
    this.updateSpatialNodes();
  }

  updateSpatialNodes() {
    if (!this.ctx || !this.rightPhaseDelayNode) return;
    const now = this.ctx.currentTime;

    // Calculate phase delay in seconds: delay = (phase / 360) * (1 / frequency)
    const periodSec = 1 / this.frequency;
    const phaseDelaySec = (this.phaseDegrees / 360) * periodSec;
    const spatialDelaySec = this.spatialDelayMs / 1000;
    const totalRightDelaySec = phaseDelaySec + spatialDelaySec;

    this.rightPhaseDelayNode.delayTime.setTargetAtTime(totalRightDelaySec, now, 0.01);

    // Polarity inversion (-1 gain multiplier)
    const polarityMultiplier = this.polarityInvert ? -1 : 1;
    this.rightPolarityGain.gain.setTargetAtTime(polarityMultiplier, now, 0.01);

    // Balance calculation (Equal power panning)
    const pan = this.balance; // -1 to 1
    const leftVol = Math.cos((pan + 1) * Math.PI / 4);
    const rightVol = Math.sin((pan + 1) * Math.PI / 4);

    this.leftGain.gain.setTargetAtTime(leftVol, now, 0.01);
    this.rightGain.gain.setTargetAtTime(rightVol, now, 0.01);
  }

  /**
   * Notch Filter Controls
   */
  setNotchEnabled(enabled) {
    this.notchEnabled = !!enabled;
    if (this.ambientNotchFilter && this.ctx) {
      this.ambientNotchFilter.type = this.notchEnabled ? 'notch' : 'allpass';
    }
  }

  setNotchQ(q) {
    this.notchQ = Math.max(1, Math.min(50, q));
    if (this.ambientNotchFilter && this.ctx) {
      this.ambientNotchFilter.Q.setTargetAtTime(this.notchQ, this.ctx.currentTime, 0.01);
    }
  }

  setPresetType(preset) {
    this.presetType = preset;
    this.uploadedAudioBuffer = null;
    if (this.isPlaying && this.mode === 'notched') {
      this.start();
    }
  }

  async setUploadedFile(file) {
    await this.ensureContext();
    const arrayBuffer = await file.arrayBuffer();
    this.uploadedAudioBuffer = await this.ctx.decodeAudioData(arrayBuffer);
    this.presetType = 'custom';
    if (this.isPlaying && this.mode === 'notched') {
      this.start();
    }
  }

  /**
   * Master Volume
   */
  setMasterVolume(vol) {
    if (!this.masterGain || !this.ctx) return;
    const clampedVol = Math.max(0, Math.min(0.8, vol)); // Soft ceiling cap 0.8
    this.masterGain.gain.setTargetAtTime(clampedVol, this.ctx.currentTime, 0.02);
  }

  setMode(newMode) {
    if (this.mode === newMode) return;
    this.mode = newMode;
    if (this.isPlaying) {
      this.start();
    }
  }
}
