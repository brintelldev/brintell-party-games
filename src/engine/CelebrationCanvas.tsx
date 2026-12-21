import { useEffect, useRef } from 'react';
import { Application, Graphics } from 'pixi.js';

interface CelebrationCanvasProps {
  active: boolean;
}

interface Particle {
  gfx: Graphics;
  vx: number;
  vy: number;
  vr: number;
  life: number;
}

/**
 * Lightweight 2D WebGL celebration layer powered by PixiJS (s-tier-web-stack).
 * Respects prefers-reduced-motion, pauses when document.hidden, and destroys cleanly on unmount.
 */
export function CelebrationCanvas({ active }: CelebrationCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active || !hostRef.current) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const container = hostRef.current;
    let cancelled = false;
    let app: Application | null = null;
    const particles: Particle[] = [];

    const boot = async () => {
      try {
        const instance = new Application();
        await instance.init({
          resizeTo: container,
          backgroundAlpha: 0,
          antialias: true,
          powerPreference: 'high-performance',
        });
        if (cancelled) {
          instance.destroy(true);
          return;
        }
        app = instance;
        container.appendChild(instance.canvas);

        const colors = [0x2e6bff, 0xe5a93b, 0x34d399, 0x38bdf8, 0xf4f5f7];
        const w = Math.max(container.clientWidth, 400);
        const h = Math.max(container.clientHeight, 300);

        for (let i = 0; i < 85; i++) {
          const gfx = new Graphics();
          gfx.rect(-5, -3, 10, 6).fill({ color: colors[i % colors.length] });
          gfx.x = w * (0.2 + Math.random() * 0.6);
          gfx.y = h * 0.35 + (Math.random() - 0.5) * 80;
          instance.stage.addChild(gfx);

          const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
          const speed = 3 + Math.random() * 7;
          particles.push({
            gfx,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 2,
            vr: (Math.random() - 0.5) * 0.25,
            life: 240 + Math.random() * 140,
          });
        }

        instance.ticker.add((ticker) => {
          if (document.hidden) return;
          const dt = Math.min(ticker.deltaTime, 2);
          for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life -= dt;
            p.vy += 0.16 * dt;
            p.gfx.x += p.vx * dt;
            p.gfx.y += p.vy * dt;
            p.gfx.rotation += p.vr * dt;
            p.gfx.alpha = Math.max(0, Math.min(1, p.life / 90));
            if (p.life <= 0) {
              instance.stage.removeChild(p.gfx);
              p.gfx.destroy();
              particles.splice(i, 1);
            }
          }
        });
      } catch {
        // Graceful no-op when WebGL is unavailable in headless/constrained browsers
      }
    };

    void boot();

    return () => {
      cancelled = true;
      for (const p of particles) {
        p.gfx.destroy();
      }
      particles.length = 0;
      if (app) {
        app.destroy(true, { children: true });
        app = null;
      }
    };
  }, [active]);

  if (!active) return null;

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
    />
  );
}
