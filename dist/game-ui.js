(function (root) {
  'use strict';

  const soundKey = 'blockquest:game-sound:v1';
  const effects = {
    pickup: [[380, 0, .055, 'triangle'], [535, .045, .045, 'triangle']],
    snap: [[250, 0, .06, 'triangle'], [525, .012, .075, 'sine']],
    spark: [[315, 0, .038, 'triangle'], [190, .044, .07, 'triangle']],
    complete: [[250, 0, .06, 'triangle'], [523, .075, .10, 'triangle'],
      [659, .165, .11, 'triangle'], [784, .245, .14, 'sine']],
  };
  let context;
  let soundEnabled = false;
  try {
    soundEnabled = root.localStorage?.getItem(soundKey) === 'on';
  } catch {
    // Sound remains muted when browser preferences are unavailable.
  }

  function createHud(stage, imageSource) {
    const doc = stage.ownerDocument;
    const element = (tag, className) => {
      const node = doc.createElement(tag);
      node.className = className;
      return node;
    };
    const hud = element('div', 'quest-hud');
    const bar = element('div', 'quest-hud-bar');
    const count = element('span', 'quest-step-count');
    const mute = element('button', 'quest-sound');
    mute.type = 'button';
    if (root.BQI18n) root.BQI18n.label(mute, 'Game sounds');
    else mute.setAttribute('aria-label', 'Game sounds');
    const Audio = root.AudioContext || root.webkitAudioContext;
    mute.disabled = !Audio;
    const scene = element('div', 'quest-route-scene');
    scene.setAttribute('aria-hidden', 'true');
    const image = element('img', 'quest-route-image');
    image.src = imageSource;
    image.alt = '';
    image.draggable = false;
    const route = element('div', 'quest-route');
    const avatar = element('div', 'route-avatar');
    const explorer = element('div', 'route-explorer');
    explorer.append(element('i', 'route-boots'));
    avatar.append(explorer);
    route.append(element('span', 'quest-route-track'), element('span', 'quest-route-goal'), avatar);
    scene.append(image, route);
    bar.append(count, mute);
    hud.append(bar, scene);
    stage.classList.add('has-quest-hud');
    stage.append(hud);

    let active = true;
    let gain;
    let lastStep;
    let resume;
    let soundVersion = 0;
    const voices = new Set();

    function reflectSound() {
      const label = Audio ? (soundEnabled ? 'Game sounds: on' : 'Game sounds: off') : 'Sound unavailable';
      if (root.BQI18n) root.BQI18n.set(mute, label);
      else mute.textContent = label;
      mute.setAttribute('aria-pressed', String(soundEnabled));
    }

    function unlock() {
      if (!active || !soundEnabled || !Audio) return;
      try {
        context ||= new Audio();
        if (context.state === 'running') return;
        resume ||= Promise.resolve(context.resume()).catch(() => {}).finally(() => { resume = null; });
      } catch {
        // Gameplay works when audio is unavailable.
      }
    }

    function silence() {
      soundVersion++;
      for (const oscillator of voices) {
        try { oscillator.stop(); } catch {}
      }
    }

    function play(effect) {
      if (!active || !soundEnabled || !Audio) return;
      unlock();
      const version = soundVersion;
      const start = () => {
        if (!active || !soundEnabled || version !== soundVersion || context?.state !== 'running') return;
        try {
          if (!gain) {
            gain = context.createGain();
            gain.gain.value = .18;
            gain.connect(context.destination);
          }
          for (const [frequency, offset, duration, waveform] of effects[effect]) {
            if (voices.size >= 12) break;
            const oscillator = context.createOscillator();
            const envelope = context.createGain();
            const time = context.currentTime + offset;
            oscillator.type = waveform;
            oscillator.frequency.setValueAtTime(frequency, time);
            envelope.gain.setValueAtTime(.001, time);
            envelope.gain.linearRampToValueAtTime(.24, time + .009);
            envelope.gain.exponentialRampToValueAtTime(.001, time + duration);
            oscillator.connect(envelope);
            envelope.connect(gain);
            oscillator.onended = () => {
              oscillator.disconnect();
              envelope.disconnect();
              voices.delete(oscillator);
            };
            voices.add(oscillator);
            oscillator.start(time);
            oscillator.stop(time + duration);
          }
        } catch {
          // A device may suspend or close its audio output while the game is open.
        }
      };
      if (resume) resume.then(start);
      else start();
    }

    mute.onclick = () => {
      soundEnabled = !soundEnabled;
      try { root.localStorage?.setItem(soundKey, soundEnabled ? 'on' : 'off'); } catch {}
      reflectSound();
      if (soundEnabled) play('pickup');
      else silence();
    };
    reflectSound();

    return {
      play, unlock,
      update(solved, total) {
        if (root.BQI18n) root.BQI18n.set(count, '{solved} of {total} steps solved', {solved, total});
        else count.textContent = `${solved} of ${total} steps solved`;
        const advanced = lastStep !== undefined && solved > lastStep;
        route.style.setProperty('--route-progress', String(solved / total));
        route.classList.toggle('route-complete', solved === total);
        if (advanced) {
          explorer.classList.remove('route-walking');
          void explorer.offsetWidth;
          explorer.classList.add('route-walking');
        }
        lastStep = solved;
      },
      stop() {
        active = false;
        silence();
        gain?.disconnect();
      },
    };
  }

  function createDrag(stage, selector, {onSelect, onLift, onMove, onEnd, onDrop, onMiss, onGesture}) {
    const doc = stage.ownerDocument;
    const win = doc.defaultView;
    let pointer;
    let frame = 0;
    let hovered;

    function hit(x, y) {
      const target = doc.elementFromPoint(x, y)?.closest(selector);
      return target && stage.contains(target) ? target : null;
    }

    function paint() {
      frame = 0;
      if (!pointer?.moved) return;
      const scroller = doc.scrollingElement;
      const bar = doc.getElementById('readAloudBar');
      const barRect = bar?.getBoundingClientRect();
      const topEdge = barRect && barRect.top >= 0 && barRect.top <= 10 ? barRect.bottom : 0;
      const bottomEdge = win.innerHeight;
      const range = 60;
      const up = Math.min(1, (topEdge + range - pointer.y) / range);
      const down = Math.min(1, (pointer.y - bottomEdge + range) / range);
      let scrolling = false;
      if (scroller) {
        const before = scroller.scrollTop;
        if (up > 0) scroller.scrollTop -= Math.ceil(12 * up);
        else if (down > 0) scroller.scrollTop += Math.ceil(12 * down);
        scrolling = scroller.scrollTop !== before;
      }
      const target = hit(pointer.x, pointer.y);
      if (hovered !== target) {
        hovered?.classList.remove('drop-hover');
        target?.classList.add('drop-hover');
        hovered = target;
      }
      onMove(pointer);
      if (scrolling) frame = win.requestAnimationFrame(paint);
    }

    function clear() {
      if (!pointer) return;
      const previous = pointer;
      pointer = null;
      if (frame) win.cancelAnimationFrame(frame);
      frame = 0;
      hovered?.classList.remove('drop-hover');
      hovered = null;
      previous.button.classList.remove('drag-source');
      if (previous.button.hasPointerCapture?.(previous.pointerId)) {
        previous.button.releasePointerCapture(previous.pointerId);
      }
      if (previous.moved) onEnd();
    }

    return {
      bind(button, id) {
        let skipPointerClick = false;
        button.onclick = event => {
          if (skipPointerClick && event.detail > 0) {
            skipPointerClick = false;
            return;
          }
          onSelect(id);
        };
        button.onpointerdown = event => {
          if (pointer || button.disabled || !event.isPrimary || event.button !== 0 ||
              typeof button.setPointerCapture !== 'function') return;
          skipPointerClick = false;
          pointer = {button, id, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
            startX: event.clientX, startY: event.clientY, moved: false,
            threshold: event.pointerType === 'touch' ? 10 : 5};
          try {
            button.setPointerCapture(event.pointerId);
          } catch {
            pointer = null;
            return;
          }
          onGesture();
        };
        const ownsPointer = event => pointer?.button === button && pointer.pointerId === event.pointerId;
        button.onpointermove = event => {
          if (!ownsPointer(event)) return;
          pointer.x = event.clientX;
          pointer.y = event.clientY;
          if (!pointer.moved && Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) >= pointer.threshold) {
            pointer.moved = true;
            button.classList.add('drag-source');
            onLift(pointer);
          }
          if (pointer.moved && !frame) frame = win.requestAnimationFrame(paint);
        };
        button.onpointerup = event => {
          if (!ownsPointer(event)) return;
          const moved = pointer.moved;
          const destination = moved && hit(event.clientX, event.clientY);
          clear();
          if (!moved) return;
          skipPointerClick = true;
          event.preventDefault();
          onGesture();
          if (destination) onDrop(destination, id);
          else onMiss(button);
        };
        button.onpointercancel = button.onlostpointercapture = event => {
          if (ownsPointer(event)) clear();
        };
        button.oncontextmenu = event => {
          if (pointer?.button === button) event.preventDefault();
        };
      },
      stop: clear,
    };
  }

  const api = {createDrag, createHud};
  root.BQGameUI = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
