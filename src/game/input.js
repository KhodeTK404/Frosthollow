// ============================================================================
// INPUT — keyboard, mouse, touch and pointer lock, merged into one set of
// intentions.
//
// Gameplay reads `input.moveX`, `input.attack`, `input.lookX` and never asks
// which device produced them. Swapping the joystick for a controller later is
// a change here and nowhere else.
// ============================================================================

import { registerIcons } from '../icons.js';
import { audio } from './audio.js';

export const hasTouchScreen = () => window.matchMedia('(any-pointer: coarse)').matches;

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyQ', 'KeyR', 'KeyF', 'KeyC', 'KeyM',
  'KeyJ', 'KeyV', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6',
  'Digit7', 'Digit8', 'Digit9',
  'Tab', 'Escape', 'KeyP', 'Enter'
]);

export class Input {
  constructor(canvas, handlers) {
    this.canvas = canvas;
    this.handlers = handlers;      // { onKey(code, event), onLook(dx, dy), onPointerLockChange(locked) }

    this.held = new Set();
    this.lookX = 0;
    this.lookY = 0;

    this.attack = false;
    this.block = false;
    this.jumpQueued = false;
    this.interactQueued = false;
    this.pointerLocked = false;
    this.enabled = true;

    this.mouseDown = { left: false, right: false };

    // Touch state: the joystick and the on-screen buttons.
    this.joystick = { active: false, pointerId: null, x: 0, y: 0 };
    this.touch = hasTouchScreen();
    this.touchState = { attack: false, block: false, moveX: 0, moveZ: 0, sprint: false };

    this.bindKeyboard();
    this.bindMouse();
    this.bindDragLook();
    this.bindPointerLock();

    if (this.touch) this.buildTouchControls();
  }

  // ------------------------------------------------------------- keyboard --
  bindKeyboard() {
    this.onKeyDown = (event) => {
      // Let the browser keep its own shortcuts when a modifier is held.
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      // While a menu is open the browser keeps Space and Enter, so a focused
      // button still activates from the keyboard; Tab is always ours.
      if (GAME_KEYS.has(event.code) && (this.enabled || event.code === 'Tab')) event.preventDefault();
      if (event.repeat) return;

      audio.init();
      // The scene decides what a key means in the current mode (a menu, a
      // dialogue option, a weapon); movement state is only held while playing.
      this.handlers.onKey?.(event.code, event);
      if (!this.enabled) return;

      this.held.add(event.code);
      if (event.code === 'Space') this.jumpQueued = true;
      if (event.code === 'KeyE') this.interactQueued = true;
    };

    this.onKeyUp = (event) => {
      this.held.delete(event.code);
    };

    // A window that loses focus never sees the keyup, and a key held at that
    // moment would stay down for ever.
    this.onBlur = () => {
      this.held.clear();
      this.attack = false;
      this.block = false;
      this.mouseDown.left = false;
      this.mouseDown.right = false;
      this.touchState.attack = false;
      this.touchState.block = false;
    };

    // The pointer leaving the document pauses the game if it is running.
    this.onVisibility = () => {
      if (document.hidden) this.handlers.onHidden?.();
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  // ---------------------------------------------------------------- mouse --
  bindMouse() {
    this.onMouseMove = (event) => {
      if (!this.pointerLocked) return;
      this.lookX += event.movementX || 0;
      this.lookY += event.movementY || 0;
    };

    this.onMouseDown = (event) => {
      if (!this.enabled) return;
      // A touch tap is followed by an emulated mouse press; on a touch screen
      // only a locked pointer (a real mouse) may attack from the canvas.
      if (this.touch && !this.pointerLocked) return;
      if (event.button === 0) {
        this.mouseDown.left = true;
        this.attack = true;
      } else if (event.button === 2) {
        this.mouseDown.right = true;
        this.block = true;
      }
    };

    this.onMouseUp = (event) => {
      if (event.button === 0) {
        this.mouseDown.left = false;
        this.attack = false;
      } else if (event.button === 2) {
        this.mouseDown.right = false;
        this.block = false;
      }
    };

    // Right-click is block, so the browser's context menu has to go.
    this.onContextMenu = (event) => event.preventDefault();

    this.canvas.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);

    // Clicking the canvas while locked should not re-request the lock.
    this.onCanvasClick = () => {
      if (this.enabled && !this.pointerLocked && !this.touch) this.requestLock();
    };
    this.canvas.addEventListener('click', this.onCanvasClick);
  }

  // ------------------------------------------------------- drag to look ----
  /// On a touch screen, and on a desktop where the pointer lock was refused,
  /// dragging the canvas is how the player looks around. Accumulated into the
  /// same lookX/lookY the mouse uses, so gameplay sees one source.
  bindDragLook() {
    this.dragPointer = null;
    this.dragX = 0;
    this.dragY = 0;

    this.onDragDown = (event) => {
      if (this.pointerLocked) return;
      if (!this.enabled) return;
      this.dragPointer = event.pointerId;
      this.dragX = event.clientX;
      this.dragY = event.clientY;
      this.canvas.setPointerCapture?.(event.pointerId);
      audio.init();
    };

    this.onDragMove = (event) => {
      if (this.dragPointer === null || event.pointerId !== this.dragPointer) return;
      // A thumb covers less ground than a mouse, so touch drags turn faster.
      const scale = this.touch ? 1.1 : 1;
      this.lookX += (event.clientX - this.dragX) * scale;
      this.lookY += (event.clientY - this.dragY) * scale;
      this.dragX = event.clientX;
      this.dragY = event.clientY;
    };

    this.onDragUp = (event) => {
      if (event.pointerId !== this.dragPointer) return;
      this.dragPointer = null;
    };

    this.canvas.addEventListener('pointerdown', this.onDragDown);
    this.canvas.addEventListener('pointermove', this.onDragMove);
    this.canvas.addEventListener('pointerup', this.onDragUp);
    this.canvas.addEventListener('pointercancel', this.onDragUp);
  }

  bindPointerLock() {
    this.onLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (!this.pointerLocked) {
        this.mouseDown.left = false;
        this.mouseDown.right = false;
        this.attack = false;
        this.block = false;
      }
      this.handlers.onPointerLockChange?.(this.pointerLocked);
    };
    document.addEventListener('pointerlockchange', this.onLockChange);
    document.addEventListener('pointerlockerror', () => {
      this.handlers.onPointerLockError?.();
    });
  }

  requestLock() {
    if (this.touch) return;
    const promise = this.canvas.requestPointerLock?.();
    // Chrome returns a promise that rejects if the gesture was too indirect.
    if (promise && promise.catch) promise.catch(() => {});
  }

  exitLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // ---------------------------------------------------------------- touch --
  /// A joystick on the left and action buttons on the right. Every one of
  /// them is a DOM element, so hit-testing is free and layout is CSS.
  buildTouchControls() {
    const hud = document.getElementById('hud');
    registerIcons(['sword', 'shield', 'arrow-up', 'hand', 'book-open', 'pause']);

    this.stickBase = document.createElement('div');
    this.stickBase.id = 'stick';
    const knob = document.createElement('div');
    knob.className = 'knob';
    this.stickBase.appendChild(knob);
    this.stickKnob = knob;
    hud.appendChild(this.stickBase);

    const attackButton = this.makeTouchButton(null, 'sword', 'attack', () => { this.attack = true; }, () => { this.attack = false; });
    attackButton.id = 'btnAttack';
    hud.appendChild(attackButton);

    const blockButton = this.makeTouchButton(null, 'shield', 'block', () => { this.block = true; }, () => { this.block = false; });
    blockButton.id = 'btnBlock';
    hud.appendChild(blockButton);

    const jumpButton = this.makeTouchButton(null, 'arrow-up', 'jump', () => { this.jumpQueued = true; }, null);
    jumpButton.id = 'btnJump';
    hud.appendChild(jumpButton);

    const useButton = this.makeTouchButton(null, 'hand', 'interact', () => { this.interactQueued = true; }, null);
    useButton.id = 'btnUse';
    hud.appendChild(useButton);

    // Small buttons along the top-right: inventory, pause.
    const top = document.createElement('div');
    top.id = 'touchTop';
    hud.appendChild(top);
    const inv = this.makeTouchButton(null, 'book-open', 'inventory', () => this.handlers.onKey?.('Tab', { code: 'Tab' }), null);
    const pause = this.makeTouchButton(null, 'pause', 'pause', () => this.handlers.onKey?.('Escape', { code: 'Escape' }), null);
    top.appendChild(inv);
    top.appendChild(pause);
    this.topBar = top;

    this.bindStick();
  }

  /// Builds one on-screen control and returns it; the caller places it, so
  /// an id can be assigned before it ever reaches the document.
  makeTouchButton(id, icon, label, onPress, onRelease) {
    const button = document.createElement('button');
    button.className = 'touch-btn';
    button.type = 'button';
    if (id) button.id = id;
    button.style.backgroundImage = `var(--icon-${icon})`;
    button.setAttribute('aria-label', label);

    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      event.stopPropagation();
      audio.init();
      button.setPointerCapture(event.pointerId);
      onPress();
    });

    const release = (event) => {
      event.preventDefault();
      onRelease?.();
    };
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    return button;
  }

  bindStick() {
    const maxDistance = 44;
    const base = this.stickBase;

    this.onStickDown = (event) => {
      event.preventDefault();
      audio.init();
      this.joystick.active = true;
      this.joystick.pointerId = event.pointerId;
      base.setPointerCapture(event.pointerId);
      this.onStickMove(event);
    };

    this.onStickMove = (event) => {
      if (!this.joystick.active || event.pointerId !== this.joystick.pointerId) return;
      const rect = base.getBoundingClientRect();
      let dx = event.clientX - (rect.left + rect.width / 2);
      let dy = event.clientY - (rect.top + rect.height / 2);
      const distance = Math.hypot(dx, dy);
      if (distance > maxDistance) {
        dx = (dx / distance) * maxDistance;
        dy = (dy / distance) * maxDistance;
      }
      // Clamped to a circle, or diagonals travel faster than axes.
      this.stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.touchState.moveX = dx / maxDistance;
      this.touchState.moveZ = dy / maxDistance;
      // Pushing the stick to its rim is a sprint.
      this.touchState.sprint = distance / maxDistance > 0.94;
    };

    this.onStickUp = (event) => {
      if (event.pointerId !== this.joystick.pointerId) return;
      this.joystick.active = false;
      this.joystick.pointerId = null;
      this.stickKnob.style.transform = 'translate(0px, 0px)';
      this.touchState.moveX = 0;
      this.touchState.moveZ = 0;
      this.touchState.sprint = false;
    };

    base.addEventListener('pointerdown', this.onStickDown);
    base.addEventListener('pointermove', this.onStickMove);
    base.addEventListener('pointerup', this.onStickUp);
    base.addEventListener('pointercancel', this.onStickUp);
  }

  /// Lets the menus hide the on-screen controls while they are open.
  setTouchVisible(visible) {
    if (!this.touch) return;
    const display = visible ? '' : 'none';
    this.stickBase.style.display = display;
    for (const id of ['btnAttack', 'btnBlock', 'btnJump', 'btnUse']) {
      const element = document.getElementById(id);
      if (element) element.style.display = display;
    }
    // Every on-screen control hides with the rest while a menu is open; each
    // menu has its own close button, so a touch player is never stranded.
    if (this.topBar) this.topBar.style.display = display;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) {
      this.held.clear();
      this.attack = false;
      this.block = false;
      this.touchState.attack = false;
      this.touchState.block = false;
      this.touchState.moveX = 0;
      this.touchState.moveZ = 0;
      this.jumpQueued = false;
      this.interactQueued = false;
    }
  }

  // --------------------------------------------------------- intentions ----
  axis(...codes) {
    return codes.some((code) => this.held.has(code)) ? 1 : 0;
  }

  get moveX() {
    const key = this.axis('ArrowRight', 'KeyD') - this.axis('ArrowLeft', 'KeyA');
    return key !== 0 ? key : this.touchState.moveX;
  }

  get moveY() {
    const key = this.axis('ArrowUp', 'KeyW') - this.axis('ArrowDown', 'KeyS');
    return key !== 0 ? key : -this.touchState.moveZ;
  }

  get sprint() {
    return this.held.has('ShiftLeft') || this.held.has('ShiftRight') || this.touchState.sprint;
  }

  get sneaking() {
    return this.held.has('KeyC');
  }

  /// Consumes the queued jump so one press is one jump.
  consumeJump() {
    const queued = this.jumpQueued;
    this.jumpQueued = false;
    return queued;
  }

  consumeInteract() {
    const queued = this.interactQueued;
    this.interactQueued = false;
    return queued;
  }

  /// Look delta accumulated since the last frame, in radians.
  consumeLook(sensitivity = 0.0022) {
    const x = this.lookX * sensitivity;
    const y = this.lookY * sensitivity;
    this.lookX = 0;
    this.lookY = 0;
    return { x, y };
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.canvas.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('click', this.onCanvasClick);
    this.canvas.removeEventListener('pointerdown', this.onDragDown);
    this.canvas.removeEventListener('pointermove', this.onDragMove);
    this.canvas.removeEventListener('pointerup', this.onDragUp);
    this.canvas.removeEventListener('pointercancel', this.onDragUp);
    document.removeEventListener('pointerlockchange', this.onLockChange);

    if (this.touch) {
      this.stickBase.remove();
      for (const id of ['btnAttack', 'btnBlock', 'btnJump', 'btnUse', 'touchTop']) {
        document.getElementById(id)?.remove();
      }
    }
  }
}
