/**
 * Wall preview (FR-CL-08): the artwork drawn on a room scene at true scale. Each scene knows how wide its wall
 * area is in centimetres and where the artwork's centre sits, so a 30 cm piece looks small above a sofa and a
 * 90 cm piece looks large. Pure maths so the scale is tested.
 */
export interface WallScene {
  id: 'sofa' | 'bed' | 'console';
  label: string;
  /** real width of the visible wall in cm */
  wallWidthCm: number;
  /** real height of the visible wall in cm */
  wallHeightCm: number;
  /** artwork centre as a fraction of wall width and height from the top-left */
  centre: { x: number; y: number };
}

export const WALL_SCENES: readonly WallScene[] = [
  { id: 'sofa', label: 'Above a sofa', wallWidthCm: 300, wallHeightCm: 240, centre: { x: 0.5, y: 0.36 } },
  { id: 'bed', label: 'Above a bed', wallWidthCm: 320, wallHeightCm: 250, centre: { x: 0.5, y: 0.33 } },
  {
    id: 'console',
    label: 'Above a console',
    wallWidthCm: 200,
    wallHeightCm: 240,
    centre: { x: 0.5, y: 0.4 },
  },
];

export interface PlacedBox {
  /** all as percentages of the scene, ready for CSS */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where to draw the artwork in a scene; null when the real size is unknown or unusable. */
export function placeArtwork(
  scene: WallScene,
  widthCm: number | null,
  heightCm: number | null,
): PlacedBox | null {
  if (!widthCm || !heightCm || widthCm <= 0 || heightCm <= 0) return null;
  const width = (widthCm / scene.wallWidthCm) * 100;
  const height = (heightCm / scene.wallHeightCm) * 100;
  // a piece bigger than the wall would spill out of the picture, so say so instead of drawing it wrongly
  if (width > 95 || height > 70) return null;
  return {
    width,
    height,
    left: scene.centre.x * 100 - width / 2,
    top: scene.centre.y * 100 - height / 2,
  };
}
