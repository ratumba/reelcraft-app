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
    this.masterGain = null;
    this.streamDest = null;
    this.muted = false;
    this.volume = 0.72;
    this.isPlaying = false;
    this.stepTimer = null;
    this.stepIndex = 0;
    this.activeTrack = 'ambient-pulse';
    this.activeNodes = new Set();
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1850;

      this.filterNode = filter;
      this.filterNode.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      if (typeof this.ctx.createMediaStreamDestination === 'function') {
        this.streamDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.streamDest);
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val) || 0));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  getAudioStreamTrack() {
    this.ensureContext();
    return this.streamDest?.stream?.getAudioTracks()?.[0] || null;
  }

  start(trackName, currentTimeSec = 0) {
    this.stop();
    this.activeTrack = trackName || 'none';
    if (this.activeTrack === 'none') return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const cfg = CHORD_PROGRESSIONS[this.activeTrack] || CHORD_PROGRESSIONS['ambient-pulse'];
    this.isPlaying = true;
    const beatMs = (60 / cfg.bpm) * 1000;
    this.stepIndex = Math.floor((currentTimeSec * 1000) / beatMs);

    const triggerStep = () => {
      if (!this.isPlaying || !this.ctx) return;
      const now = this.ctx.currentTime;
      const barIdx = Math.floor(this.stepIndex / 4) % cfg.chords.length;
      const beatInBar = this.stepIndex % 4;
      const chord = cfg.chords[barIdx];

      // Warm chord pad on beat 0
      if (beatInBar === 0) {
        const dur = (beatMs * 4) / 1000;
        chord.forEach((freq, i) => {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = cfg.wave;
          osc.frequency.setValueAtTime(freq, now);
          osc.detune.setValueAtTime((i - 1.5) * 4, now);

          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(0.065 / chord.length + 0.015, now + 0.25);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.35);

          osc.connect(gain);
          gain.connect(this.filterNode);
          osc.start(now);
          osc.stop(now + dur + 0.4);
          this.activeNodes.add(osc);
          osc.onended = () => this.activeNodes.delete(osc);
        });
      }

      // Soft rhythmic pulse / kick / arpeggio
      if (cfg.pulse) {
        if (beatInBar === 0 || beatInBar === 2) {
          const kick = this.ctx.createOscillator();
          const kickGain = this.ctx.createGain();
          kick.type = 'sine';
          kick.frequency.setValueAtTime(115, now);
          kick.frequency.exponentialRampToValueAtTime(38, now + 0.12);
          kickGain.gain.setValueAtTime(0.18, now);
          kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          kick.connect(kickGain);
          kickGain.connect(this.masterGain);
          kick.start(now);
          kick.stop(now + 0.18);
          this.activeNodes.add(kick);
          kick.onended = () => this.activeNodes.delete(kick);
        }

        const arpFreq = chord[this.stepIndex % chord.length] * 2;
        const pluck = this.ctx.createOscillator();
        const pluckGain = this.ctx.createGain();
        pluck.type = 'sine';
        pluck.frequency.setValueAtTime(arpFreq, now);
        pluckGain.gain.setValueAtTime(0.0001, now);
        pluckGain.gain.linearRampToValueAtTime(0.035, now + 0.02);
        pluckGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.28);
        pluck.connect(pluckGain);
        pluckGain.connect(this.filterNode);
        pluck.start(now);
        pluck.stop(now + 0.3);
        this.activeNodes.add(pluck);
        pluck.onended = () => this.activeNodes.delete(pluck);
      }

      this.stepIndex += 1;
    };

    triggerStep();
    this.stepTimer = setInterval(triggerStep, beatMs);
  }

  applyPlaybackEnvelope(currentTime, totalDuration, fadeOutSec = 1.2) {
    if (!this.masterGain || !this.ctx || this.muted) return;
    const remaining = Math.max(0, totalDuration - currentTime);
    const fadeFactor = fadeOutSec > 0 && remaining < fadeOutSec ? remaining / fadeOutSec : 1;
    this.masterGain.gain.setTargetAtTime(this.volume * Math.max(0, fadeFactor), this.ctx.currentTime, 0.04);
  }

  stop() {
    this.isPlaying = false;
    if (this.stepTimer) {
      clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
    this.activeNodes.forEach((node) => {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    });
    this.activeNodes.clear();
  }
}
