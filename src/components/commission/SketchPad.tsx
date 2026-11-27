/** Symmetry sketch pad (FR-CM-02): draw on a canvas mirrored 4 to 24 ways, export a PNG. Loaded only on /commissions. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { MAX_FOLDS, MIN_FOLDS, clampFolds, symmetricPoints, type Pt } from '@/lib/symmetry';

const SIZE = 600;

interface Props {
  /** called with the PNG blob when the person taps "Use this sketch" */
  onUse: (png: Blob) => void;
}

export default function SketchPad({ onUse }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<Pt | null>(null);
  const [folds, setFolds] = useState(12);
  const [mirror, setMirror] = useState(true);
  const [used, setUsed] = useState(false);

  const ctx = () => canvas.current?.getContext('2d') ?? null;

  const clear = () => {
    const c = ctx();
    if (!c) return;
    c.fillStyle = '#faf7f2';
    c.fillRect(0, 0, SIZE, SIZE);
    c.strokeStyle = '#e6dfd3';
    c.beginPath();
    c.arc(SIZE / 2, SIZE / 2, 3, 0, Math.PI * 2);
    c.stroke();
    setUsed(false);
  };
  useEffect(clear, []);

  const at = (e: PointerEvent): Pt => {
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * SIZE, y: ((e.clientY - r.top) / r.height) * SIZE };
  };

  const draw = (from: Pt, to: Pt) => {
    const c = ctx();
    if (!c) return;
    const centre = { x: SIZE / 2, y: SIZE / 2 };
    const a = symmetricPoints(from, centre, folds, mirror);
    const b = symmetricPoints(to, centre, folds, mirror);
    c.strokeStyle = '#2b2622';
    c.lineWidth = 1.6;
    c.lineCap = 'round';
    c.beginPath();
    a.forEach((p, i) => {
      const q = b[i];
      if (!q) return;
      c.moveTo(p.x, p.y);
      c.lineTo(q.x, q.y);
    });
    c.stroke();
  };

  return (
    <div class="grid gap-3">
      <canvas
        ref={canvas}
        width={SIZE}
        height={SIZE}
        aria-label="Drawing area. Whatever you draw is repeated around the centre."
        class="aspect-square w-full max-w-lg touch-none rounded-image border border-hairline"
        onPointerDown={(e) => {
          (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
          last.current = at(e);
        }}
        onPointerMove={(e) => {
          if (!last.current) return;
          const p = at(e);
          draw(last.current, p);
          last.current = p;
        }}
        onPointerUp={() => (last.current = null)}
        onPointerCancel={() => (last.current = null)}
      />
      <div class="flex flex-wrap items-center gap-4">
        <label class="flex items-center gap-2 text-sm">
          Folds: {folds}
          <input
            type="range"
            min={MIN_FOLDS}
            max={MAX_FOLDS}
            value={folds}
            onInput={(e) => setFolds(clampFolds(Number((e.currentTarget as HTMLInputElement).value)))}
          />
        </label>
        <label class="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={mirror}
            onChange={(e) => setMirror((e.currentTarget as HTMLInputElement).checked)}
            class="size-5"
          />{' '}
          Mirror
        </label>
        <button type="button" class="btn btn-ghost" onClick={clear}>
          Clear
        </button>
        <button
          type="button"
          class="btn btn-primary"
          onClick={() =>
            canvas.current?.toBlob((b) => {
              if (b) {
                onUse(b);
                setUsed(true);
              }
            }, 'image/png')
          }
        >
          Use this sketch
        </button>
        {used && (
          <span class="text-sm" role="status">
            Sketch added to your request.
          </span>
        )}
      </div>
    </div>
  );
}
