const CHORD_PROGRESSIONS = {
  'ambient-pulse': {
    bpm: 84,
    chords: [
      [146.83, 220.0, 293.66, 349.23], // Dm7
      [116.54, 174.61, 233.08, 293.66], // Bbmaj7
      [130.81, 196.0, 261.63, 329.63], // C6
      [110.0, 164.81, 220.0, 261.63] // Am7
    ],
    wave: 'triangle',
    pulse: true
  },
  'lofi-vinyl': {
    bpm: 76,
    chords: [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [164.81, 196.0, 246.94, 293.66], // Em7
      [146.83, 174.61, 220.0, 261.63], // Dm7
      [130.81, 164.81, 196.0, 246.94] // Cmaj7
    ],
    wave: 'sine',
    pulse: true
  },
  'cinema-drone': {
    bpm: 60,
    chords: [
      [73.42, 146.83, 220.0, 261.63],
      [65.41, 130.81, 196.0, 246.94]
    ],
    wave: 'sawtooth',
    pulse: false
  },
  'upbeat-cut': {
    bpm: 118,
    chords: [
      [164.81, 246.94, 329.63, 392.0],
      [130.81, 196.0, 261.63, 329.63],
      [146.83, 220.0, 293.66, 369.99],
      [196.0, 246.94, 293.66, 392.0]
    ],
    wave: 'triangle',
    pulse: true
  }
};

export class StudioAudioEngine {
  constructor() {
    this.ctx = null;
    this.mixGain = null;
    this.monitorGain = null;
    this.filterNode = null;
    this.streamDest = null;
    this.muted = false;
    this.exportSilent = false;
    this.volume = 0.72;
    this.isPlaying = false;
    this.stepTimer = null;
    this.stepIndex = 0;
    this.activeTrack = 'ambient-pulse';
    this.activeNodes = new Set();
    this.bufferCache = new Map();
    this._playToken = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.mixGain = this.ctx.createGain();
      this.mixGain.gain.value = this.volume;

      this.monitorGain = this.ctx.createGain();
      this.monitorGain.gain.value = this.muted || this.exportSilent ? 0 : 1;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1850;

      this.filterNode = filter;
      this.filterNode.connect(this.mixGain);
      this.mixGain.connect(this.monitorGain);
      this.monitorGain.connect(this.ctx.destination);

      if (typeof this.ctx.createMediaStreamDestination === 'function') {
        this.streamDest = this.ctx.createMediaStreamDestination();
        this.mixGain.connect(this.streamDest);
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _updateMonitorGain() {
    if (!this.monitorGain || !this.ctx) return;
    const target = this.muted || this.exportSilent ? 0 : 1;
    this.monitorGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  setVolume(val) {
    const n = Number(val);
    this.volume = Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
    if (this.mixGain && this.ctx) {
      this.mixGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this._updateMonitorGain();
  }

  setExportSilent(silent) {
    this.exportSilent = Boolean(silent);
    this._updateMonitorGain();
  }

  getAudioStreamTrack() {
    this.ensureContext();
    return this.streamDest?.stream?.getAudioTracks()?.[0] || null;
  }

  async preloadCustomAudio(url) {
    if (!url) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;
    if (this.bufferCache.has(url)) {
      return this.bufferCache.get(url);
    }
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to load audio (${res.status})`);
    }
    const arrayBuffer = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.bufferCache.set(url, decoded);
    return decoded;
  }

  evictCustomAudio(url) {
    if (url) this.bufferCache.delete(url);
  }

  start(trackName, currentTimeSec = 0, { customUrl = null } = {}) {
    this.stop();
    const token = ++this._playToken;
    this.activeTrack = trackName || 'none';
    if (this.activeTrack === 'none') return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    this.mixGain.gain.cancelScheduledValues(now);
    this.mixGain.gain.setValueAtTime(this.volume, now);
    this._updateMonitorGain();

    this.isPlaying = true;

    if (this.activeTrack === 'custom') {
      if (!customUrl) {
        this.isPlaying = false;
        return;
      }
      this._startCustomAudio(customUrl, currentTimeSec, token);
      return;
    }

    const cfg = CHORD_PROGRESSIONS[this.activeTrack] || CHORD_PROGRESSIONS['ambient-pulse'];
    const beatMs = (60 / cfg.bpm) * 1000;
    this.stepIndex = Math.max(0, Math.floor((currentTimeSec * 1000) / beatMs));
    let isFirstStep = true;

    const triggerStep = () => {
      if (!this.isPlaying || !this.ctx || token !== this._playToken) return;
      if (this.ctx.state !== 'running') {
        this.ctx.resume().catch(() => {});
        return;
      }

      const t = this.ctx.currentTime;
      const barIdx = Math.floor(this.stepIndex / 4) % cfg.chords.length;
      const beatInBar = this.stepIndex % 4;
      const chord = cfg.chords[barIdx];

      // Warm chord pad on beat 0, or immediately on first step when starting mid-bar
      if (beatInBar === 0 || isFirstStep) {
        const remainingBeats = beatInBar === 0 ? 4 : 4 - beatInBar;
        const dur = (beatMs * remainingBeats) / 1000;
        const attack = Math.min(0.25, dur * 0.35);
        chord.forEach((freq, i) => {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = cfg.wave;
          osc.frequency.setValueAtTime(freq, t);
          osc.detune.setValueAtTime((i - 1.5) * 4, t);

          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.linearRampToValueAtTime(0.065 / chord.length + 0.015, t + attack);
          gain.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.35);

          osc.connect(gain);
          gain.connect(this.filterNode);
          osc.start(t);
          osc.stop(t + dur + 0.4);
          this.activeNodes.add(osc);
          osc.onended = () => {
            this.activeNodes.delete(osc);
            try {
              osc.disconnect();
              gain.disconnect();
            } catch {
              // ignore
            }
          };
        });
      }

      // Soft rhythmic pulse / kick / arpeggio
      if (cfg.pulse) {
        if (beatInBar === 0 || beatInBar === 2) {
          const kick = this.ctx.createOscillator();
          const kickGain = this.ctx.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(115, t);
          kick.frequency.exponentialRampToValueAtTime(38, t + 0.12);
          kickGain.gain.setValueAtTime(0.18, t);
          kickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
          kick.connect(kickGain);
          kickGain.connect(this.mixGain);
          kick.start(t);
          kick.stop(t + 0.18);
          this.activeNodes.add(kick);
          kick.onended = () => {
            this.activeNodes.delete(kick);
            try {
              kick.disconnect();
              kickGain.disconnect();
            } catch {
              // ignore
            }
          };
        }

        const arpFreq = chord[this.stepIndex % chord.length] * 2;
        const pluck = this.ctx.createOscillator();
        const pluckGain = this.ctx.createGain();
        pluck.type = 'sine';
        pluck.frequency.setValueAtTime(arpFreq, t);
        pluckGain.gain.setValueAtTime(0.0001, t);
        pluckGain.gain.linearRampToValueAtTime(0.035, t + 0.02);
        pluckGain.gain.exponentialRampToValueAtTime(0.0006, t + 0.28);
        pluck.connect(pluckGain);
        pluckGain.connect(this.filterNode);
        pluck.start(t);
        pluck.stop(t + 0.3);
        this.activeNodes.add(pluck);
        pluck.onended = () => {
          this.activeNodes.delete(pluck);
          try {
            pluck.disconnect();
            pluckGain.disconnect();
          } catch {
            // ignore
          }
        };
      }

      isFirstStep = false;
      this.stepIndex += 1;
    };

    triggerStep();
    this.stepTimer = setInterval(triggerStep, beatMs);
  }

  _startCustomAudio(url, currentTimeSec, token) {
    const startFromBuffer = (buffer) => {
      if (!this.isPlaying || !this.ctx || token !== this._playToken || !buffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(this.mixGain);
      const offset = buffer.duration > 0 ? Math.max(0, currentTimeSec % buffer.duration) : 0;
      src.start(0, offset);
      this.activeNodes.add(src);
      src.onended = () => {
        this.activeNodes.delete(src);
        try {
          src.disconnect();
        } catch {
          // ignore
        }
      };
    };

    if (this.bufferCache.has(url)) {
      startFromBuffer(this.bufferCache.get(url));
      return;
    }

    this.preloadCustomAudio(url)
      .then((buffer) => startFromBuffer(buffer))
      .catch(() => {
        // Ignore decode failure gracefully
      });
  }

  applyPlaybackEnvelope(currentTime, totalDuration, fadeOutSec = 1.2) {
    if (!this.mixGain || !this.ctx) return;
    const remaining = Math.max(0, totalDuration - currentTime);
    const fadeFactor = fadeOutSec > 0 && remaining < fadeOutSec ? remaining / fadeOutSec : 1;
    this.mixGain.gain.setTargetAtTime(this.volume * Math.max(0, fadeFactor), this.ctx.currentTime, 0.04);
  }

  stop() {
    this._playToken += 1;
    this.isPlaying = false;
    if (this.stepTimer) {
      clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
    this.activeNodes.forEach((node) => {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // already stopped
      }
    });
    this.activeNodes.clear();
  }
}
