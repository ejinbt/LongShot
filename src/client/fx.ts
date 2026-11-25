// Lightweight 60fps Pixel Physics & Micro-Interaction FX Engine
// Handles carrot crunch bursts, bell ring ripples, victory silk confetti, and score roll-ups.

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  rot: number;
  vrot: number;
}

/**
 * Spawns a crisp pixel burst anchored to a DOM element (e.g., Carrot crunch or Bell sparkles).
 */
export function spawnElementPixelBurst(
  anchor: HTMLElement,
  colors: string[],
  count = 10
): void {
  if (prefersReducedMotion()) return;

  const rect = anchor.getBoundingClientRect();
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;

  const canvas = document.createElement('canvas');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.style.cssText =
    'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:999;image-rendering:pixelated;';
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }

  const particles: FxParticle[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
    const speed = 2.2 + Math.random() * 3.4;
    particles.push({
      x: cx + (Math.random() - 0.5) * 18,
      y: cy + (Math.random() - 0.5) * 8,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 1.8,
      size: Math.random() > 0.4 ? 5 : 3,
      color: colors[i % colors.length],
      alpha: 1,
      life: 0,
      maxLife: 24 + Math.floor(Math.random() * 14),
      gravity: 0.22,
      drag: 0.94,
      rot: 0,
      vrot: 0,
    });
  }

  const tick = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = 0;
    for (const p of particles) {
      p.life++;
      if (p.life >= p.maxLife) continue;
      alive++;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.alpha = 1 - p.life / p.maxLife;

      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    if (alive > 0) {
      requestAnimationFrame(tick);
    } else {
      canvas.remove();
    }
  };

  requestAnimationFrame(tick);
}

/**
 * Launches celebratory square pixel confetti in the winning horse's jockey silk colors
 * with gravity, air drag, and gentle horizontal flutter.
 */
export function launchVictoryConfetti(
  container: HTMLElement,
  silkColors: string[]
): void {
  if (prefersReducedMotion()) return;

  const rect = container.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(300, Math.round(rect.width));
  canvas.height = Math.max(300, Math.round(rect.height));
  canvas.style.cssText =
    'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:30;image-rendering:pixelated;';
  container.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }

  const palette = [...silkColors, '#DFB04C', '#FAF6EC'];
  const particles: FxParticle[] = [];
  const total = 44;

  for (let i = 0; i < total; i++) {
    const fromLeft = i % 2 === 0;
    particles.push({
      x: fromLeft ? canvas.width * (0.1 + Math.random() * 0.35) : canvas.width * (0.55 + Math.random() * 0.35),
      y: -8 - Math.random() * 24,
      vx: (Math.random() - 0.5) * 4.5,
      vy: 1.5 + Math.random() * 3.2,
      size: Math.random() > 0.45 ? 6 : 4,
      color: palette[i % palette.length],
      alpha: 1,
      life: 0,
      maxLife: 85 + Math.floor(Math.random() * 45),
      gravity: 0.09,
      drag: 0.985,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.22,
    });
  }

  const tick = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = 0;
    for (const p of particles) {
      p.life++;
      if (p.life >= p.maxLife || p.y > canvas.height + 12) continue;
      alive++;
      p.vx = p.vx * p.drag + Math.sin(p.life * 0.16 + p.rot) * 0.08;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;

      const fadeStart = p.maxLife * 0.7;
      p.alpha = p.life > fadeStart ? 1 - (p.life - fadeStart) / (p.maxLife - fadeStart) : 1;

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(Math.round(p.x), Math.round(p.y));
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
      ctx.restore();
    }

    if (alive > 0) {
      requestAnimationFrame(tick);
    } else {
      canvas.remove();
    }
  };

  requestAnimationFrame(tick);
}

/**
 * Smooth ease-out integer counter roll-up (e.g., +0 -> +82 pts).
 */
export function animateCounter(
  el: HTMLElement,
  from: number,
  to: number,
  durationMs: number,
  formatter: (value: number) => string
): void {
  if (prefersReducedMotion() || durationMs <= 0) {
    el.textContent = formatter(to);
    return;
  }

  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3); // cubic ease-out
    const current = Math.round(from + (to - from) * eased);
    el.textContent = formatter(current);
    if (t < 1) {
      requestAnimationFrame(step);
    }
  };
  requestAnimationFrame(step);
}
