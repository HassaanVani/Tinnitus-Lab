/**
 * Tinnitus Lab - Application Entry Point & UI Event Controller
 */

import { AudioEngine } from './dsp/AudioEngine.js';
import { Visualizer } from './ui/Visualizer.js';

document.addEventListener('DOMContentLoaded', () => {
  const engine = new AudioEngine();
  const canvas = document.getElementById('visualizer-canvas');
  const visualizer = new Visualizer(canvas, engine);
  visualizer.start();

  // DOM Elements
  const btnMasterPlay = document.getElementById('btn-master-play');
  const statusDot = document.getElementById('status-dot');

  const masterVolInput = document.getElementById('master-volume');
  const masterVolBadge = document.getElementById('master-vol-badge');

  const freqDisplayVal = document.getElementById('freq-display-val');
  const sliderFreqVal = document.getElementById('slider-freq-val');
  const freqSlider = document.getElementById('freq-slider');
  const microStepBtns = document.querySelectorAll('.btn-step[data-step]');

  const dspModeTiles = document.querySelectorAll('.mode-tile');

  const toneControls = document.getElementById('tone-controls');
  const noiseControls = document.getElementById('noise-controls');
  const notchedControls = document.getElementById('notched-controls');

  const waveformBtns = document.querySelectorAll('.waveform-btn');
  const noiseColorBtns = document.querySelectorAll('.noise-color-btn');

  const qSlider = document.getElementById('q-slider');
  const qVal = document.getElementById('q-val');

  const notchToggle = document.getElementById('notch-toggle');
  const notchQSlider = document.getElementById('notch-q-slider');
  const notchQVal = document.getElementById('notch-q-val');
  const presetBtns = document.querySelectorAll('.preset-btn');
  const audioFileInput = document.getElementById('audio-file-input');

  const phaseSlider = document.getElementById('phase-slider');
  const phaseDegVal = document.getElementById('phase-deg-val');
  const polarityToggle = document.getElementById('polarity-toggle');

  const spatialDelaySlider = document.getElementById('spatial-delay-slider');
  const spatialDelayVal = document.getElementById('spatial-delay-val');

  const balanceSlider = document.getElementById('balance-slider');
  const balanceVal = document.getElementById('balance-val');

  const vizPillBtns = document.querySelectorAll('.pill-btn[data-viz]');

  // Residual Inhibition Protocol Elements
  const btnStartProtocol = document.getElementById('btn-start-protocol');
  const protocolTimerDigits = document.getElementById('protocol-timer-digits');
  const protocolStatus = document.getElementById('protocol-status');
  let protocolInterval = null;

  // Session Logging
  const btnSaveSession = document.getElementById('btn-save-session');
  const logList = document.getElementById('log-list');

  // --- Audio Master Play / Pause ---
  btnMasterPlay.addEventListener('click', async () => {
    if (engine.isPlaying) {
      engine.stop();
      btnMasterPlay.classList.remove('active');
      statusDot.classList.remove('active');
      btnMasterPlay.querySelector('span').textContent = 'Start Signal Generator';
      btnMasterPlay.querySelector('svg').innerHTML = '<polygon points="5 3 19 12 5 21 5 3"/>';
    } else {
      await engine.start();
      btnMasterPlay.classList.add('active');
      statusDot.classList.add('active');
      btnMasterPlay.querySelector('span').textContent = 'Stop Signal Generator';
      btnMasterPlay.querySelector('svg').innerHTML = '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>';
    }
  });

  // --- Master Volume ---
  masterVolInput.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    engine.setMasterVolume(val);
    masterVolBadge.textContent = `${Math.round((val / 0.8) * 100)}%`;
  });

  // --- Frequency Updates ---
  function updateFrequencyUI(freq) {
    freq = Math.max(500, Math.min(20000, freq));
    freqSlider.value = freq;
    freqDisplayVal.textContent = freq.toLocaleString();
    sliderFreqVal.textContent = `${freq.toLocaleString()} Hz`;
    engine.setFrequency(freq);
  }

  freqSlider.addEventListener('input', (e) => {
    updateFrequencyUI(parseInt(e.target.value, 10));
  });

  microStepBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const step = parseInt(btn.getAttribute('data-step'), 10);
      updateFrequencyUI(engine.frequency + step);
    });
  });

  // --- DSP Mode Switching ---
  dspModeTiles.forEach(tile => {
    tile.addEventListener('click', () => {
      dspModeTiles.forEach(b => b.classList.remove('active'));
      tile.classList.add('active');
      const mode = tile.getAttribute('data-mode');

      toneControls.style.display = mode === 'tone' ? 'flex' : 'none';
      noiseControls.style.display = mode === 'noise' ? 'flex' : 'none';
      notchedControls.style.display = mode === 'notched' ? 'flex' : 'none';

      engine.setMode(mode);
    });
  });

  // --- Waveform Selector ---
  waveformBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      waveformBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      engine.setWaveform(btn.getAttribute('data-wave'));
    });
  });

  // --- Noise Controls ---
  qSlider.addEventListener('input', (e) => {
    const q = parseFloat(e.target.value);
    qVal.textContent = q.toFixed(1);
    engine.setBandwidthQ(q);
  });

  noiseColorBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      noiseColorBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      engine.setNoiseType(btn.getAttribute('data-noise'));
    });
  });

  // --- Notched Controls ---
  notchToggle.addEventListener('change', (e) => {
    engine.setNotchEnabled(e.target.checked);
  });

  notchQSlider.addEventListener('input', (e) => {
    const q = parseInt(e.target.value, 10);
    notchQVal.textContent = q;
    engine.setNotchQ(q);
  });

  presetBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      presetBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      engine.setPresetType(btn.getAttribute('data-preset'));
    });
  });

  audioFileInput.addEventListener('change', async (e) => {
    if (e.target.files && e.target.files[0]) {
      presetBtns.forEach(b => b.classList.remove('active'));
      await engine.setUploadedFile(e.target.files[0]);
    }
  });

  // --- Phase & Spatial Stereo ---
  phaseSlider.addEventListener('input', (e) => {
    const deg = parseInt(e.target.value, 10);
    phaseDegVal.textContent = `${deg}°`;
    engine.setPhaseDegrees(deg);
  });

  polarityToggle.addEventListener('change', (e) => {
    engine.setPolarityInvert(e.target.checked);
  });

  spatialDelaySlider.addEventListener('input', (e) => {
    const ms = parseFloat(e.target.value);
    spatialDelayVal.textContent = `${ms.toFixed(1)} ms`;
    engine.setSpatialDelayMs(ms);
  });

  balanceSlider.addEventListener('input', (e) => {
    const bal = parseFloat(e.target.value);
    let text = 'Center (0)';
    if (bal < 0) text = `Left (${Math.abs(Math.round(bal * 100))}%)`;
    if (bal > 0) text = `Right (${Math.round(bal * 100)}%)`;
    balanceVal.textContent = text;
    engine.setBalance(bal);
  });

  // --- Visualizer Mode ---
  vizPillBtns.forEach(pill => {
    pill.addEventListener('click', () => {
      vizPillBtns.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      visualizer.mode = pill.getAttribute('data-viz');
    });
  });

  // --- Residual Inhibition Protocol ---
  btnStartProtocol.addEventListener('click', async () => {
    if (protocolInterval) {
      clearInterval(protocolInterval);
      protocolInterval = null;
    }

    if (!engine.isPlaying) {
      await engine.start();
      btnMasterPlay.classList.add('active');
      statusDot.classList.add('active');
      btnMasterPlay.querySelector('span').textContent = 'Stop Signal Generator';
    }

    let timeLeft = 60;
    protocolStatus.textContent = 'Status: Stimulus Active';
    protocolStatus.style.color = 'var(--accent-amber)';
    btnStartProtocol.disabled = true;

    protocolInterval = setInterval(() => {
      timeLeft--;
      const mins = String(Math.floor(timeLeft / 60)).padStart(2, '0');
      const secs = String(timeLeft % 60).padStart(2, '0');
      protocolTimerDigits.textContent = `${mins}:${secs}`;

      if (timeLeft <= 0) {
        clearInterval(protocolInterval);
        protocolInterval = null;

        // Stop Audio for Silence Evaluation Phase
        engine.stop();
        btnMasterPlay.classList.remove('active');
        statusDot.classList.remove('active');
        btnMasterPlay.querySelector('span').textContent = 'Start Signal Generator';

        protocolStatus.textContent = 'Status: Evaluate Quieting';
        protocolStatus.style.color = 'var(--accent-emerald)';
        btnStartProtocol.disabled = false;
        protocolTimerDigits.textContent = '00:00';
      }
    }, 1000);
  });

  // --- Match Session Storage ---
  function loadSavedSessions() {
    const saved = localStorage.getItem('tinnitus_lab_sessions');
    if (!saved) return;
    const sessions = JSON.parse(saved);
    if (sessions.length === 0) return;

    logList.innerHTML = '';
    sessions.forEach((s) => {
      const item = document.createElement('div');
      item.className = 'log-item';
      item.innerHTML = `
        <div>
          <div class="log-freq">${s.freq.toLocaleString()} Hz</div>
          <div class="log-details">${s.mode.toUpperCase()} • Phase: ${s.phase}° ${s.polarity ? '(180° Inv)' : ''}</div>
        </div>
        <div style="font-size:0.72rem; color:var(--text-dim);">${s.time}</div>
      `;
      logList.appendChild(item);
    });
  }

  btnSaveSession.addEventListener('click', () => {
    const saved = JSON.parse(localStorage.getItem('tinnitus_lab_sessions') || '[]');
    const newSession = {
      freq: engine.frequency,
      mode: engine.mode,
      phase: engine.phaseDegrees,
      polarity: engine.polarityInvert,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    saved.unshift(newSession);
    if (saved.length > 10) saved.pop();
    localStorage.setItem('tinnitus_lab_sessions', JSON.stringify(saved));
    loadSavedSessions();
  });

  loadSavedSessions();
});
