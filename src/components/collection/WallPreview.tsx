import { useState } from 'preact/hooks';
import { WALL_SCENES, placeArtwork, type WallScene } from '@/lib/wall-preview';

interface Props {
  src: string;
  alt: string;
  widthCm: number | null;
  heightCm: number | null;
  framed: boolean;
}

/** Simple drawn rooms, so nothing extra to download and the scale is exact. */
function Room({ scene }: { scene: WallScene }) {
  const w = 300;
  const h = 240;
  const px = (cm: number) => (cm / scene.wallWidthCm) * w;
  const floor = h * 0.86;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      class="absolute inset-0 h-full w-full"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <rect width={w} height={h} fill="#efe8dc" />
      <rect y={floor} width={w} height={h - floor} fill="#c9b79c" />
      {scene.id === 'sofa' && (
        <g fill="#8c8478">
          <rect x={w / 2 - px(110)} y={floor - px(40)} width={px(220)} height={px(40)} rx="6" />
          <rect x={w / 2 - px(120)} y={floor - px(30)} width={px(20)} height={px(30)} rx="4" />
          <rect x={w / 2 + px(100)} y={floor - px(30)} width={px(20)} height={px(30)} rx="4" />
        </g>
      )}
      {scene.id === 'bed' && (
        <g>
          <rect x={w / 2 - px(95)} y={floor - px(95)} width={px(190)} height={px(95)} rx="4" fill="#9b8f80" />
          <rect x={w / 2 - px(90)} y={floor - px(55)} width={px(180)} height={px(55)} fill="#e9e4dc" />
        </g>
      )}
      {scene.id === 'console' && (
        <g fill="#7a6a55">
          <rect x={w / 2 - px(60)} y={floor - px(80)} width={px(120)} height={px(8)} />
          <rect x={w / 2 - px(56)} y={floor - px(72)} width={px(6)} height={px(72)} />
          <rect x={w / 2 + px(50)} y={floor - px(72)} width={px(6)} height={px(72)} />
        </g>
      )}
    </svg>
  );
}

export default function WallPreview({ src, alt, widthCm, heightCm, framed }: Props) {
  const [id, setId] = useState<WallScene['id']>('sofa');
  const scene = WALL_SCENES.find((s) => s.id === id) ?? (WALL_SCENES[0] as WallScene);
  const box = placeArtwork(scene, widthCm, heightCm);
  return (
    <div>
      <div role="tablist" aria-label="Room" class="flex flex-wrap gap-2">
        {WALL_SCENES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={s.id === id}
            onClick={() => setId(s.id)}
            class={`min-h-11 rounded-full border px-4 text-sm ${s.id === id ? 'text-canvas border-ink bg-ink' : 'border-hairline'}`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div class="relative mt-4 w-full overflow-hidden rounded-image" style={{ aspectRatio: '300 / 240' }}>
        <Room scene={scene} />
        {box && (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            decoding="async"
            class={`absolute object-cover shadow-lg ${framed ? 'border-4 border-[#2b2622]' : ''}`}
            style={{
              left: `${box.left}%`,
              top: `${box.top}%`,
              width: `${box.width}%`,
              height: `${box.height}%`,
            }}
          />
        )}
      </div>
      <p class="mt-2 text-sm text-muted" role="status">
        {box
          ? `Drawn to scale: ${widthCm} × ${heightCm} cm on a wall about ${scene.wallWidthCm / 100} m wide. Rooms are illustrations.`
          : 'This piece is too large, or its size is not recorded, for a true-scale preview.'}
      </p>
    </div>
  );
}
