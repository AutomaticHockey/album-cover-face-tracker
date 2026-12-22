// Finds the beat in whatever is playing in the room. Sound is measured and thrown away, never kept.

/** Turns a stream of bass levels (0..1) into a 0..1 pulse that jumps on each beat and fades. */
export class Beat {
  constructor() { this.average = 0; this.swell = .02; this.pulse = 0; this.lastHit = -1e9; this.lastTime = null; this.before = 0; }
  feed(level, now) {
    const dt = this.lastTime === null ? 16 : Math.min(100, Math.max(1, now - this.lastTime));
    this.lastTime = now;
    const above = level - this.average;
    // A beat is a sudden rise that stands clear of the recent average. Hums and quiet rooms have neither.
    const rise = level - this.before; this.before = level;
    const hit = rise > .012 && above > Math.max(.035, this.swell * 1.35) && now - this.lastHit > 230;
    if (hit) { this.lastHit = now; this.pulse = 1; } else this.pulse *= Math.exp(-dt / 130);
    this.average += above * (1 - Math.exp(-dt / 700));
    this.swell += (Math.abs(above) - this.swell) * (1 - Math.exp(-dt / 1500));
    return this.pulse;
  }
}

/** The microphone, reduced to one number: how strong the bass is right now. */
export class Listener {
  async open() {
    // Phone calls want these filters; they flatten music.
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: false, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.ctx = new AudioContext();
    await this.ctx.resume();
    this.node = this.ctx.createAnalyser(); this.node.fftSize = 2048; this.node.smoothingTimeConstant = .2;
    this.ctx.createMediaStreamSource(this.stream).connect(this.node);
    this.bins = new Uint8Array(this.node.frequencyBinCount);
    const hz = this.ctx.sampleRate / this.node.fftSize;
    this.from = Math.max(1, Math.round(45 / hz)); this.to = Math.round(170 / hz);
  }
  level() {
    this.node.getByteFrequencyData(this.bins);
    let sum = 0;
    for (let i = this.from; i <= this.to; i++) sum += this.bins[i];
    return sum / (this.to - this.from + 1) / 255;
  }
  close() { this.stream?.getTracks().forEach(t => t.stop()); this.ctx?.close().catch(() => {}); }
}
