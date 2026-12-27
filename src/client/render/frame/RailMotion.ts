/** Sample the actual rail tiles, including bends, without changing simulation positions. */
export function writeRailPosition(
  target: Float32Array,
  offset: number,
  path: readonly number[],
  mapWidth: number,
  progress: number,
): void {
  if (path.length === 0) return;
  const cursor = Math.max(0, Math.min(1, progress)) * (path.length - 1);
  const index = Math.floor(cursor);
  const from = path[index];
  const to = path[Math.min(path.length - 1, index + 1)];
  const alpha = cursor - index;
  const fromX = from % mapWidth;
  const toX = to % mapWidth;
  target[offset] = fromX + (toX - fromX) * alpha;
  target[offset + 1] =
    (from - fromX) / mapWidth +
    ((to - toX) / mapWidth - (from - fromX) / mapWidth) * alpha;
}
