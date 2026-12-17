import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  axis: 'x' | 'y';
  speed: number;
  length: number;
  life: number;
  maxLife: number;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

export function CyberGridBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = 0;
    let height = 0;

    const CELL_SIZE = 40;
    const SPOTLIGHT_RADIUS = 180;

    // Mouse coordinates (interpolated for fluidity)
    const mouse = {
      x: -1000,
      y: -1000,
      targetX: -1000,
      targetY: -1000,
      isInside: false,
    };

    // Active trail of visited cells: key `${col},${row}` -> alpha value
    const cellTrail = new Map<string, number>();

    // Travelling data pulses on grid lines
    const pulses: Particle[] = [];
    const MAX_PULSES = 8;

    // Click ripples
    const ripples: Ripple[] = [];

    // Color spectrum based on the active theme
    let themeRgb = '0, 245, 155';
    let themeHex = '#00f59b';

    const updateThemeValues = () => {
      try {
        const root = document.documentElement;
        const rgb =
          root.style.getPropertyValue('--theme-color-rgb') ||
          getComputedStyle(root).getPropertyValue('--theme-color-rgb');
        const hex =
          root.style.getPropertyValue('--theme-color') ||
          getComputedStyle(root).getPropertyValue('--theme-color');
        if (rgb && rgb.trim()) themeRgb = rgb.trim();
        if (hex && hex.trim()) themeHex = hex.trim();
      } catch {}
    };
    updateThemeValues();
    window.addEventListener('kzzt:theme_changed', updateThemeValues);

    const spawnPulse = () => {
      const isHorizontal = Math.random() > 0.5;
      const numCols = Math.ceil(width / CELL_SIZE);
      const numRows = Math.ceil(height / CELL_SIZE);

      // Each pulse starts from an edge and moves inward, its trail behind it
      const fromStart = Math.random() > 0.5;
      const speed = (Math.random() * 1.5 + 1.2) * (fromStart ? 1 : -1);
      if (isHorizontal) {
        const row = Math.floor(Math.random() * numRows);
        pulses.push({
          x: fromStart ? 0 : width,
          y: row * CELL_SIZE,
          axis: 'x',
          speed,
          length: Math.random() * 40 + 30,
          life: 0,
          maxLife: 240,
        });
      } else {
        const col = Math.floor(Math.random() * numCols);
        pulses.push({
          x: col * CELL_SIZE,
          y: fromStart ? 0 : height,
          axis: 'y',
          speed,
          length: Math.random() * 40 + 30,
          life: 0,
          maxLife: 240,
        });
      }
    };

    const handleResize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.targetX = e.clientX - rect.left;
      mouse.targetY = e.clientY - rect.top;
      mouse.isInside = true;
    };

    const handleMouseLeave = () => {
      mouse.isInside = false;
    };

    const handleClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      ripples.push({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        radius: 0,
        maxRadius: 260,
        alpha: 0.55,
      });
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseleave', handleMouseLeave);
    window.addEventListener('click', handleClick);

    handleResize();

    // Initial pulses
    for (let i = 0; i < MAX_PULSES; i++) {
      spawnPulse();
    }

    let time = 0;

    const render = () => {
      time++;

      // 1. Smooth mouse position interpolation (lerp)
      if (mouse.isInside) {
        mouse.x += (mouse.targetX - mouse.x) * 0.16;
        mouse.y += (mouse.targetY - mouse.y) * 0.16;

        // Record the cell currently under the cursor
        const currentCol = Math.floor(mouse.targetX / CELL_SIZE);
        const currentRow = Math.floor(mouse.targetY / CELL_SIZE);
        if (currentCol >= 0 && currentRow >= 0) {
          cellTrail.set(`${currentCol},${currentRow}`, 1.0);
        }
      } else {
        mouse.x += (-1000 - mouse.x) * 0.1;
        mouse.y += (-1000 - mouse.y) * 0.1;
      }

      // 2. Clear canvas with dark base background
      ctx.fillStyle = '#141722';
      ctx.fillRect(0, 0, width, height);

      const numCols = Math.ceil(width / CELL_SIZE) + 1;
      const numRows = Math.ceil(height / CELL_SIZE) + 1;

      // 3. Subtle ambient breathing wave
      const wavePhase = time * 0.015;

      // 4. Draw base static grid lines (batched for max 60+ FPS performance)
      ctx.beginPath();
      ctx.strokeStyle = `rgba(${themeRgb}, 0.035)`;
      ctx.lineWidth = 1;

      for (let col = 0; col <= numCols; col++) {
        const x = col * CELL_SIZE;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let row = 0; row <= numRows; row++) {
        const y = row * CELL_SIZE;
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // 5. Draw micro-intersections / grid dots
      for (let col = 0; col <= numCols; col += 2) {
        for (let row = 0; row <= numRows; row += 2) {
          const x = col * CELL_SIZE;
          const y = row * CELL_SIZE;

          // Subtle ambient shimmer on some nodes
          const shimmer = Math.sin(wavePhase + col * 0.3 + row * 0.4);
          const dotAlpha = shimmer > 0.6 ? 0.08 + (shimmer - 0.6) * 0.12 : 0.04;

          ctx.fillStyle = `rgba(${themeRgb}, ${dotAlpha})`;
          ctx.fillRect(x - 1, y - 1, 2, 2);
        }
      }

      // 6. Update and render interactive ripples (on click)
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        if (!r) continue;

        r.radius += 3.5;
        r.alpha *= 0.96;

        if (r.radius > r.maxRadius || r.alpha < 0.01) {
          ripples.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${themeRgb}, ${r.alpha * 0.4})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Highlight cells crossing the ripple front
        const minC = Math.max(0, Math.floor((r.x - r.radius) / CELL_SIZE));
        const maxC = Math.min(numCols, Math.ceil((r.x + r.radius) / CELL_SIZE));
        const minR = Math.max(0, Math.floor((r.y - r.radius) / CELL_SIZE));
        const maxR = Math.min(numRows, Math.ceil((r.y + r.radius) / CELL_SIZE));

        for (let c = minC; c < maxC; c++) {
          for (let rowIdx = minR; rowIdx < maxR; rowIdx++) {
            const cx = c * CELL_SIZE + CELL_SIZE / 2;
            const cy = rowIdx * CELL_SIZE + CELL_SIZE / 2;
            const dist = Math.hypot(cx - r.x, cy - r.y);
            if (Math.abs(dist - r.radius) < CELL_SIZE * 0.6) {
              const currentVal = cellTrail.get(`${c},${rowIdx}`) || 0;
              cellTrail.set(`${c},${rowIdx}`, Math.max(currentVal, r.alpha * 0.7));
            }
          }
        }
        ctx.restore();
      }

      // 7. Render dynamic cell trail (squares illuminated by mouse passage)
      cellTrail.forEach((alpha, key) => {
        const parts = key.split(',');
        if (parts.length < 2) return;
        const col = parseInt(parts[0] ?? '0', 10);
        const row = parseInt(parts[1] ?? '0', 10);
        const x = col * CELL_SIZE;
        const y = row * CELL_SIZE;

        // Draw filled square with cyber glow
        ctx.fillStyle = `rgba(${themeRgb}, ${alpha * 0.09})`;
        ctx.fillRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2);

        // Draw glowing border
        ctx.strokeStyle = `rgba(${themeRgb}, ${alpha * 0.35})`;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, CELL_SIZE, CELL_SIZE);

        // Decay alpha smoothly
        const newAlpha = alpha * 0.94;
        if (newAlpha < 0.01) {
          cellTrail.delete(key);
        } else {
          cellTrail.set(key, newAlpha);
        }
      });

      // 8. Proximity spotlight around the mouse cursor
      if (mouse.x > -500 && mouse.y > -500) {
        const minCol = Math.max(0, Math.floor((mouse.x - SPOTLIGHT_RADIUS) / CELL_SIZE));
        const maxCol = Math.min(numCols, Math.ceil((mouse.x + SPOTLIGHT_RADIUS) / CELL_SIZE));
        const minRow = Math.max(0, Math.floor((mouse.y - SPOTLIGHT_RADIUS) / CELL_SIZE));
        const maxRow = Math.min(numRows, Math.ceil((mouse.y + SPOTLIGHT_RADIUS) / CELL_SIZE));

        for (let col = minCol; col <= maxCol; col++) {
          for (let row = minRow; row <= maxRow; row++) {
            const cellCenterX = col * CELL_SIZE + CELL_SIZE / 2;
            const cellCenterY = row * CELL_SIZE + CELL_SIZE / 2;
            const dist = Math.hypot(cellCenterX - mouse.x, cellCenterY - mouse.y);

            if (dist < SPOTLIGHT_RADIUS) {
              const normDist = 1 - dist / SPOTLIGHT_RADIUS;
              // Smooth cubic falloff curve
              const intensity = normDist * normDist * (3 - 2 * normDist);

              const x = col * CELL_SIZE;
              const y = row * CELL_SIZE;

              // Soft square interior illumination
              ctx.fillStyle = `rgba(${themeRgb}, ${intensity * 0.05})`;
              ctx.fillRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2);

              // Illuminated borders near cursor
              ctx.strokeStyle = `rgba(${themeRgb}, ${intensity * 0.22})`;
              ctx.lineWidth = 1;
              ctx.strokeRect(x + 0.5, y + 0.5, CELL_SIZE, CELL_SIZE);
            }
          }
        }

        // 9. Active Hovered Square (Under cursor) with cyber corner brackets
        const activeCol = Math.floor(mouse.x / CELL_SIZE);
        const activeRow = Math.floor(mouse.y / CELL_SIZE);

        if (activeCol >= 0 && activeCol < numCols && activeRow >= 0 && activeRow < numRows) {
          const ax = activeCol * CELL_SIZE;
          const ay = activeRow * CELL_SIZE;

          // Inner fill
          ctx.fillStyle = `rgba(${themeRgb}, 0.12)`;
          ctx.fillRect(ax + 1, ay + 1, CELL_SIZE - 2, CELL_SIZE - 2);

          // Full subtle border
          ctx.strokeStyle = `rgba(${themeRgb}, 0.4)`;
          ctx.lineWidth = 1;
          ctx.strokeRect(ax + 0.5, ay + 0.5, CELL_SIZE, CELL_SIZE);

          // Cyber L-corners (HUD brackets)
          const bracketLen = 6;
          ctx.strokeStyle = themeHex;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          // Top-left
          ctx.moveTo(ax, ay + bracketLen);
          ctx.lineTo(ax, ay);
          ctx.lineTo(ax + bracketLen, ay);
          // Top-right
          ctx.moveTo(ax + CELL_SIZE - bracketLen, ay);
          ctx.lineTo(ax + CELL_SIZE, ay);
          ctx.lineTo(ax + CELL_SIZE, ay + bracketLen);
          // Bottom-left
          ctx.moveTo(ax, ay + CELL_SIZE - bracketLen);
          ctx.lineTo(ax, ay + CELL_SIZE);
          ctx.lineTo(ax + bracketLen, ay + CELL_SIZE);
          // Bottom-right
          ctx.moveTo(ax + CELL_SIZE - bracketLen, ay + CELL_SIZE);
          ctx.lineTo(ax + CELL_SIZE, ay + CELL_SIZE);
          ctx.lineTo(ax + CELL_SIZE, ay + CELL_SIZE - bracketLen);
          ctx.stroke();
        }

        // 10. Mouse radial glowing gradient (subtle soft spotlight)
        const radGlow = ctx.createRadialGradient(
          mouse.x,
          mouse.y,
          0,
          mouse.x,
          mouse.y,
          SPOTLIGHT_RADIUS,
        );
        radGlow.addColorStop(0, `rgba(${themeRgb}, 0.08)`);
        radGlow.addColorStop(0.5, `rgba(${themeRgb}, 0.025)`);
        radGlow.addColorStop(1, `rgba(${themeRgb}, 0)`);

        ctx.fillStyle = radGlow;
        ctx.beginPath();
        ctx.arc(mouse.x, mouse.y, SPOTLIGHT_RADIUS, 0, Math.PI * 2);
        ctx.fill();
      }

      // 11. Subtle data pulses travelling along grid segments
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i];
        if (!p) continue;

        p.life++;

        if (p.axis === 'x') {
          p.x += p.speed;
          if (p.x < -p.length || p.x > width + p.length) {
            pulses.splice(i, 1);
            spawnPulse();
            continue;
          }

          const tailX = p.x - Math.sign(p.speed) * p.length;
          const grad = ctx.createLinearGradient(tailX, p.y, p.x, p.y);
          grad.addColorStop(0, `rgba(${themeRgb}, 0)`);
          grad.addColorStop(1, `rgba(${themeRgb}, 0.35)`);

          ctx.beginPath();
          ctx.moveTo(tailX, p.y);
          ctx.lineTo(p.x, p.y);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Small head dot
          ctx.fillStyle = `rgba(${themeRgb}, 0.7)`;
          ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
        } else {
          p.y += p.speed;
          if (p.y < -p.length || p.y > height + p.length) {
            pulses.splice(i, 1);
            spawnPulse();
            continue;
          }

          const tailY = p.y - Math.sign(p.speed) * p.length;
          const grad = ctx.createLinearGradient(p.x, tailY, p.x, p.y);
          grad.addColorStop(0, `rgba(${themeRgb}, 0)`);
          grad.addColorStop(1, `rgba(${themeRgb}, 0.35)`);

          ctx.beginPath();
          ctx.moveTo(p.x, tailY);
          ctx.lineTo(p.x, p.y);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Small head dot
          ctx.fillStyle = `rgba(${themeRgb}, 0.7)`;
          ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
        }
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('click', handleClick);
      window.removeEventListener('kzzt:theme_changed', updateThemeValues);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 pointer-events-auto z-0"
      style={{ display: 'block' }}
    />
  );
}
