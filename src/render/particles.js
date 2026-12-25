const LIMIT = 420;
const BURSTS = {
  lumen: { count: 10, kind: 'cyan', speed: 70 },
  echoLumen: { count: 10, kind: 'red', speed: 70 },
  wallBurn: { count: 5, kind: 'gold', speed: 90 },
  echoWallBurn: { count: 5, kind: 'gold', speed: 90 },
  merge: { count: 48, kind: 'gold', speed: 190 },
  win: { count: 48, kind: 'cyan', speed: 190 },
  out: { count: 48, kind: 'cyan', speed: 190 },
  rivalWallBurn: { count: 3, kind: 'gold', speed: 70 },
  rockfall: { count: 16, kind: 'dust', speed: 120 },
  hurdleHit: { count: 26, kind: 'gold', speed: 210 },
  mineBlast: { count: 40, kind: 'gold', speed: 260 },
  otherHit: { count: 8, kind: 'red', speed: 120 },
  rockHit: { count: 14, kind: 'gold', speed: 160 },
  steal: { count: 22, kind: 'gold', speed: 170 },
  robbed: { count: 22, kind: 'red', speed: 170 },
  shielded: { count: 26, kind: 'cyan', speed: 150 },
  secondWind: { count: 48, kind: 'gold', speed: 200 },
  rivalOut: { count: 30, kind: 'red', speed: 150 },
  devourerWake: { count: 12, kind: 'red', speed: 85 }
};

/** Turn simulation events into sparks. Purely visual: the simulation never reads particles. */
export function spawnParticles(events, particles) {
  for (const event of events) {
    const burst = BURSTS[event.type];
    if (!burst) continue;
    for (let index = 0; index < burst.count; index += 1) {
      const angle = (index * 2.399963 + event.x * 0.01 + event.y * 0.01) % (Math.PI * 2);
      const speed = burst.speed * (0.55 + (index * 0.618 % 1) * 0.7);
      particles.push({ x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, kind: burst.kind });
    }
  }
  if (particles.length > LIMIT) particles.splice(0, particles.length - LIMIT);
}

export function updateParticles(particles, dt) {
  const drag = Math.max(0, 1 - dt * 1.5);
  for (let index = particles.length - 1; index >= 0; index -= 1) {
    const particle = particles[index];
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vx *= drag;
    particle.vy *= drag;
    particle.life -= dt * 1.5;
    if (particle.life <= 0) particles.splice(index, 1);
  }
}
