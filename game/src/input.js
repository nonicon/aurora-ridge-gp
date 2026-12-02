// Keyboard and mouse input. Arrows or WASD drive; Space is the handbrake
// for drifting; P pauses; M mutes; Enter starts the race or races again.
export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseClicked = false;
    this.onKeyDown = (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
        event.preventDefault();
      }
      if (!event.repeat) this.pressed.add(event.key.toLowerCase());
      this.keys.add(event.key.toLowerCase());
    };
    this.onKeyUp = (event) => {
      this.keys.delete(event.key.toLowerCase());
    };
    this.onMouseDown = () => {
      this.mouseClicked = true;
    };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
  }

  held(...names) {
    return names.some((name) => this.keys.has(name));
  }

  // True once for a key pressed since the last frame; cleared each frame.
  wasPressed(...names) {
    return names.some((name) => this.pressed.has(name));
  }

  clicked() {
    return this.mouseClicked;
  }

  endFrame() {
    this.pressed.clear();
    this.mouseClicked = false;
  }

  // The driving input for this frame: throttle, brake, steer, handbrake.
  driving() {
    const throttle = this.held('arrowup', 'w') ? 1 : 0;
    const brake = this.held('arrowdown', 's') ? 1 : 0;
    let steer = 0;
    if (this.held('arrowleft', 'a')) steer -= 1;
    if (this.held('arrowright', 'd')) steer += 1;
    return { throttle, brake, steer, handbrake: this.held(' ') };
  }
}
