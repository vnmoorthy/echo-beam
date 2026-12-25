import { createTilt } from '../input/tilt.js';

const TILT_KEY = 'echo-beam-tilt';
const PULSES = {
  wallBurn: 25, dash: 12, merge: [30, 40, 30], robbed: 60, rockHit: 80, hurdleHit: 80, devourer: 80, steal: [15, 30, 15], cavern: [30, 50, 60], lastChance: [60, 60, 60]
};

/** Everything only a phone needs: tilt switch, on-screen buttons, thumb stick, vibration and wake lock. */
export function createTouchControls({ onPause, onDash }) {
  const find = (selector) => document.querySelector(selector);
  const elements = {
    toggle: find('#tilt'), recentre: find('#recentre'), notice: find('#notice'),
    pause: find('#pause'), dash: find('#dash'), stick: find('#stick'), knob: find('#stick span')
  };
  const available = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const quiet = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tilt = createTilt(window, {
    onUnavailable(message) {
      // Not saved: the next visit asks the phone again.
      wanted = false;
      showChoice();
      if (available) say(message);
    }
  });
  let wanted = available && tilt.supported && read() !== 'off';
  let noticeTimer = 0;
  let wakeLock = null;
  let playing = false;

  document.body.classList.toggle('touch', available);
  elements.toggle.hidden = !(available && tilt.supported);
  showChoice();

  elements.toggle.addEventListener('click', () => {
    if (wanted) {
      tilt.disable();
      choose(false);
    } else {
      choose(true);
      tilt.enable();
    }
  });
  elements.recentre.addEventListener('click', () => {
    tilt.recentre();
    say('Tilt re-centred.');
  });
  elements.pause.addEventListener('click', onPause);
  elements.dash.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    onDash(true);
  });
  for (const name of ['pointerup', 'pointercancel', 'pointerleave']) elements.dash.addEventListener(name, () => onDash(false));

  function choose(on) {
    wanted = on;
    try {
      localStorage.setItem(TILT_KEY, on ? 'on' : 'off');
    } catch {
      // Private browsing: the choice simply lasts until the page closes.
    }
    showChoice();
  }

  function showChoice() {
    elements.toggle.setAttribute('aria-checked', String(wanted));
    elements.recentre.hidden = !wanted;
  }

  function say(message) {
    elements.notice.textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      elements.notice.textContent = '';
    }, 3500);
  }

  async function keepAwake() {
    if (!available || !playing || wakeLock || document.hidden) return;
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (!lock) return;
      if (!playing) {
        lock.release();
        return;
      }
      wakeLock = lock;
      lock.addEventListener('release', () => {
        wakeLock = null;
      });
    } catch {
      // Refused, for example in low-power mode. The game works without it.
    }
  }

  return {
    available,
    tilt,
    say,
    /** Call from the tap that starts or resumes play. */
    begin() {
      if (wanted) tilt.enable();
      tilt.recentre();
    },
    setPlaying(value) {
      if (playing === value) return;
      playing = value;
      if (playing) keepAwake();
      else wakeLock?.release();
    },
    keepAwake,
    hint() {
      if (!available) return 'Steer';
      return wanted ? 'Tilt to steer' : 'Drag to steer';
    },
    drawStick(stick) {
      elements.stick.classList.toggle('visible', Boolean(stick));
      if (!stick) return;
      elements.stick.style.transform = `translate(${stick.originX}px, ${stick.originY}px)`;
      elements.knob.style.transform = `translate(${stick.x - stick.originX}px, ${stick.y - stick.originY}px)`;
    },
    vibrate(events) {
      if (!available || quiet || !navigator.vibrate) return;
      const event = events.find((item) => PULSES[item.type]);
      if (event) navigator.vibrate(PULSES[event.type]);
    }
  };
}

function read() {
  try {
    return localStorage.getItem(TILT_KEY);
  } catch {
    return null;
  }
}
