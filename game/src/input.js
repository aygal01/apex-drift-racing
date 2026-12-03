// Keyboard (and click) input for Apex Drift Racing. Arrow keys and WASD
// drive; Shift drifts; Space fires nitro; P pauses; M mutes. Edge-triggered
// keys (pause, mute) are consumed once per press.

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.onFirstGesture = null;
    this._down = (e) => {
      const gameKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
      if (gameKeys.includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.pressed.add(e.code);
        if (this.onFirstGesture) {
          const cb = this.onFirstGesture;
          this.onFirstGesture = null;
          cb();
        }
      }
      this.keys.add(e.code);
    };
    this._up = (e) => {
      this.keys.delete(e.code);
    };
    this._blur = () => {
      this.keys.clear();
    };
    window.addEventListener('keydown', this._down);
    window.addEventListener('keyup', this._up);
    window.addEventListener('blur', this._blur);
  }

  down(code) {
    return this.keys.has(code);
  }

  wasPressed(code) {
    if (this.pressed.has(code)) {
      this.pressed.delete(code);
      return true;
    }
    return false;
  }

  endFrame() {
    this.pressed.clear();
  }

  clear() {
    this.keys.clear();
    this.pressed.clear();
  }

  // Driving state for this frame, merged from arrows and WASD.
  drive() {
    const up = this.down('ArrowUp') || this.down('KeyW');
    const dn = this.down('ArrowDown') || this.down('KeyS');
    const lf = this.down('ArrowLeft') || this.down('KeyA');
    const rt = this.down('ArrowRight') || this.down('KeyD');
    return {
      throttle: up ? 1 : 0,
      brake: dn ? 1 : 0,
      steer: (lf ? -1 : 0) + (rt ? 1 : 0),
      handbrake: this.down('ShiftLeft') || this.down('ShiftRight'),
      boost: this.down('Space'),
    };
  }
}
