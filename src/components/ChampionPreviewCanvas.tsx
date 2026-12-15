import { useEffect, useRef } from 'react';
import { renderChampionPreview } from '../render/characters';

export interface ChampionPreviewCanvasProps {
  width?: number;
  height?: number;
  className?: string;
}

/** Live animated Vaelor preview (walking on a stone pedestal), drawn by the render layer. */
export function ChampionPreviewCanvas({ width = 240, height = 260, className }: ChampionPreviewCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    let raf = 0;
    const start = performance.now();
    const frame = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      renderChampionPreview(ctx, width, height, (now - start) / 1000);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [width, height]);

  return (
    <canvas
      ref={ref}
      className={className}
      data-testid="champion-preview"
      style={{ width, height, display: 'block' }}
      aria-label="Vaelor live preview"
    />
  );
}

export default ChampionPreviewCanvas;
