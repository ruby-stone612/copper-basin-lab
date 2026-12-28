// Keyboard, mouse and pointer lock. Holds no game state beyond what is pressed right now.
import { KEYS } from './config.js';

export class Input {
  constructor(element) {
    this.el = element;
    this.held = {}; this.edge = {}; this.dx = 0; this.dy = 0; this.wheel = 0;
    this.mouse = [false, false, false]; this.mouseEdge = [false, false, false];
    this.locked = false; this.free = false; this.onLock = null; this.onLockLost = null; this.onBlur = null; this.lastDevice = 0;
    this.codes = {};
    for (const action of Object.keys(KEYS)) for (const c of KEYS[action]) (this.codes[c] = this.codes[c] || []).push(action);

    addEventListener('keydown', (e) => {
      if (e.code === 'F3' || e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab') e.preventDefault();
      if (e.repeat) return;
      for (const a of this.codes[e.code] || []) { this.held[a] = true; this.edge[a] = true; }
    });
    addEventListener('keyup', (e) => { for (const a of this.codes[e.code] || []) this.held[a] = KEYS[a].some((c) => c !== e.code && this.raw && this.raw[c]); });
    this.raw = {};
    addEventListener('keydown', (e) => { this.raw[e.code] = true; }, true);
    addEventListener('keyup', (e) => { this.raw[e.code] = false; }, true);
    element.addEventListener('mousedown', (e) => { if (this.locked && e.button < 3) { this.mouse[e.button] = true; this.mouseEdge[e.button] = true; } });
    addEventListener('mouseup', (e) => { if (e.button < 3) this.mouse[e.button] = false; });
    addEventListener('mousemove', (e) => { if (this.locked) { this.dx += e.movementX || 0; this.dy += e.movementY || 0; } });
    addEventListener('wheel', (e) => { if (this.locked) this.wheel += e.deltaY; }, { passive: true });
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === element; if (this.locked) this.free = false;
      if (!was && this.locked && this.onLock) this.onLock();
      if (was && !this.locked) { this.clear(); if (this.onLockLost) this.onLockLost(); }
    });
    document.addEventListener('pointerlockerror', () => { if (this.onLockLost) this.onLockLost(); });
    addEventListener('blur', () => { this.clear(); if (this.onBlur) this.onBlur(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.clear(); if (this.onBlur) this.onBlur(); } });
  }

  lock() {
    if (this.locked) return;
    if (!this.el.requestPointerLock) { if (this.onLockLost) this.onLockLost(); return; }
    const p = this.el.requestPointerLock();
    if (p && p.catch) p.catch(() => { if (this.onLockLost) this.onLockLost(); });
  }

  unlock() { if (this.free) this.locked = this.free = false; if (document.pointerLockElement) document.exitPointerLock(); }

  clear() {
    this.held = {}; this.edge = {}; this.raw = {}; this.dx = this.dy = this.wheel = 0;
    this.mouse = [false, false, false]; this.mouseEdge = [false, false, false];
  }

  down(action) { return !!this.held[action]; }
  hit(action) { return !!this.edge[action]; }
  eat(action) { const v = !!this.edge[action]; this.edge[action] = false; return v; }
  axis(neg, pos) { return (this.down(pos) ? 1 : 0) - (this.down(neg) ? 1 : 0); }

  endFrame() { this.edge = {}; this.mouseEdge = [false, false, false]; this.dx = this.dy = this.wheel = 0; }
}
