/** Public Nostr relays. They store small signed messages for anyone, with no account. One is enough; four cover for each other. */
export const RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net', 'wss://relay.snort.social'];

function talk(url, timeout, begin, hear) {
  return new Promise((resolve) => {
    let socket;
    const finish = (value) => {
      clearTimeout(timer);
      try {
        socket?.close();
      } catch {
        // Already closed.
      }
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeout);
    try {
      socket = new WebSocket(url);
    } catch {
      finish(null);
      return;
    }
    socket.onerror = () => finish(null);
    socket.onclose = () => finish(null);
    socket.onopen = () => socket.send(JSON.stringify(begin));
    socket.onmessage = ({ data }) => {
      try {
        const answer = hear(JSON.parse(data));
        if (answer !== undefined) finish(answer);
      } catch {
        // A relay may say things we do not understand.
      }
    };
  });
}

/** Sends a signed event to every relay. Resolves to true as soon as one keeps it. */
export function publish(event, timeout = 8000) {
  const answers = RELAYS.map((url) => talk(url, timeout, ['EVENT', event], (message) => {
    return message[0] === 'OK' && message[1] === event.id ? message[2] === true : undefined;
  }));
  return Promise.any(answers.map((answer) => answer.then((kept) => kept || Promise.reject(new Error('Not kept'))))).catch(() => false);
}

/** Every stored event that matches, without duplicates. null when no relay answered. */
export async function collect(filters, timeout = 5000) {
  const found = new Map();
  const answers = await Promise.all(RELAYS.map((url) => talk(url, timeout, ['REQ', 'scores', ...filters], (message) => {
    if (message[0] === 'EVENT') found.set(message[2].id, message[2]);
    return message[0] === 'EOSE' ? true : undefined;
  })));
  return answers.some(Boolean) ? [...found.values()] : null;
}
