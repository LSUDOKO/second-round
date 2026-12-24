import { type Shard, shatter } from "./shards";

export const SHARDS = shatter();

/** The canvas is this many coins wide, so that pieces can fly past the rim. */
export const SPAN = 2.4;
/** Drawn at one size and scaled by the page. It is sharp enough for the largest coin shown. */
const PIXELS = 1600;
/** How far away the eye is, in coin widths. */
const EYE = 2.1;

/** Where a piece is. Lengths are in coin widths, angles in degrees. */
export type Pose = {
  x: number;
  y: number;
  z: number;
  rotationX: number;
  rotationY: number;
  rotation: number;
  scale: number;
  opacity: number;
};
export const HOME: Pose = {
  x: 0,
  y: 0,
  z: 0,
  rotationX: 0,
  rotationY: 0,
  rotation: 0,
  scale: 1,
  opacity: 1,
};

/** Everything the scroll changes. `cracks` is how visible the cracks of each part are. */
export type Coin = { pieces: Pose[]; cracks: [number, number, number]; outline: number };

/** The cracks between pieces that are both back. A crack closes when the later one arrives. */
function seams(part: number) {
  return SHARDS.flatMap((shard, own) =>
    shard.corners.flatMap(({ at, beyond }, i) => {
      const other = SHARDS[beyond];
      const to = shard.corners[(i + 1) % shard.corners.length]?.at;
      if (!other || !to || beyond < own || Math.max(shard.part, other.part) !== part) return [];
      return [`M${at.map((v) => (v * 100).toFixed(2))}L${to.map((v) => (v * 100).toFixed(2))}`];
    }),
  ).join("");
}

const outlineOf = ({ corners }: Shard) =>
  new Path2D(`M${corners.map(({ at }) => at.join()).join("L")}Z`);

/**
 * Returns a function that draws the coin. One canvas, because a layer for every piece made the
 * page drop to about 15 frames a second.
 */
export function painter(canvas: HTMLCanvasElement, picture: HTMLImageElement) {
  canvas.width = PIXELS;
  canvas.height = PIXELS;
  const context = canvas.getContext("2d");
  const unit = PIXELS / SPAN;
  const shapes = SHARDS.map(outlineOf);
  // Seams use hundredths of a coin, which keeps their widths readable.
  const seamPaths = [0, 1, 2].map((part) => new Path2D(seams(part)));
  const rim = new Path2D();
  rim.arc(50, 50, 49.6, 0, 2 * Math.PI);

  return ({ pieces, cracks, outline }: Coin) => {
    if (!context || !picture.complete) return;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, PIXELS, PIXELS);

    pieces.forEach((pose, index) => {
      const shard = SHARDS[index];
      const shape = shapes[index];
      if (!shard || !shape) return;
      const [cx, cy] = shard.centre;
      const near = EYE / (EYE - pose.z);
      const size = unit * near * pose.scale;
      const [x, y, turn] = [pose.rotationX, pose.rotationY, pose.rotation].map(
        (degrees) => (degrees * Math.PI) / 180,
      ) as [number, number, number];
      context.save();
      // The flat shadow of a turned piece: tilt it, spin it, then put its centre in place.
      context.setTransform(
        unit * near,
        0,
        0,
        unit * near,
        PIXELS / 2 + (cx - 0.5 + pose.x) * unit * near,
        PIXELS / 2 + (cy - 0.5 + pose.y) * unit * near,
      );
      context.rotate(turn);
      context.transform(Math.cos(y), 0, Math.sin(x) * Math.sin(y), Math.cos(x), 0, 0);
      context.scale(size / (unit * near), size / (unit * near));
      context.translate(-cx, -cy);
      context.globalAlpha = pose.opacity;
      context.clip(shape);
      context.drawImage(picture, 0, 0, 1, 1);
      context.restore();
    });

    context.save();
    const corner = PIXELS / 2 - unit / 2;
    context.setTransform(unit / 100, 0, 0, unit / 100, corner, corner);
    context.globalAlpha = outline;
    context.setLineDash([1.4, 1.4]);
    context.lineWidth = 0.3;
    context.strokeStyle = "rgb(255 255 255 / 0.4)";
    context.stroke(rim);
    context.setLineDash([]);
    context.clip(rim);
    context.lineCap = "round";
    seamPaths.forEach((path, part) => {
      const strength = cracks[part] ?? 0;
      if (!strength) return;
      context.strokeStyle = part ? "#ffb52e" : "#eef1f4";
      // Wide and faint, then narrow and bright: a glow without the cost of a blur.
      for (const [width, alpha] of [
        [3, 0.1],
        [1.7, 0.18],
        [0.9, 0.35],
        [0.42, 1],
      ] as const) {
        context.lineWidth = width;
        context.globalAlpha = strength * alpha;
        context.stroke(path);
      }
    });
    context.restore();
  };
}
