type HierarchyPoint = {
  x: number;
  y: number;
  side: -1 | 1;
  office: { id: string };
};
type LabelSize = { width: number; height: number };
type Column = {
  x: number;
  left: number;
  right: number;
  rows: { y: number; top: number; bottom: number }[];
};

export function measureColumns(
  points: HierarchyPoint[],
  sizes: ReadonlyMap<string, LabelSize>,
) {
  const columns = new Map<number, Column>();
  for (const { x, y, office } of points) {
    const size = sizes.get(office.id);
    if (!size) continue;
    let column = columns.get(x);
    if (!column) {
      column = { x, left: x, right: x, rows: [] };
      columns.set(x, column);
    }
    column.left = Math.min(column.left, x - size.width / 2);
    column.right = Math.max(column.right, x + size.width / 2);
    column.rows.push({
      y,
      top: y - size.height / 2,
      bottom: y + size.height / 2,
    });
  }
  for (const column of columns.values()) column.rows.sort((a, b) => a.y - b.y);
  return [...columns.values()].sort((a, b) => a.x - b.x);
}

const clearance = 4;

function clearRow(column: Column, y: number) {
  const { rows } = column;
  const next = rows.findIndex((row) => row.y >= y);
  if (next === -1) return Math.max(y, rows[rows.length - 1].bottom + clearance);
  if (next === 0) return Math.min(y, rows[0].top - clearance);
  const above = rows[next - 1];
  const below = rows[next];
  const fraction = (y - above.y) / (below.y - above.y);
  const top = above.bottom + clearance;
  return top + fraction * (below.top - clearance - top);
}

export function hierarchyEdgePath(
  columns: Column[],
  from: HierarchyPoint,
  to: HierarchyPoint,
  fromWidth: number,
  toWidth: number,
) {
  const sameColumn = from.x === to.x;
  const side = sameColumn ? from.side : Math.sign(to.x - from.x);
  const crossed = columns.filter(
    ({ x }) => (x - from.x) * side >= 0 && (to.x - x) * side >= 0,
  );
  if (side < 0) crossed.reverse();
  const outer = (column: Column) =>
    side > 0 ? column.right + clearance : column.left - clearance;
  const start = from.x + (side * fromWidth) / 2;
  let x = outer(crossed[0]);
  let y = from.y;
  let path = `M ${start} ${y} H ${x}`;
  if (sameColumn) {
    const bend = x + side * 24;
    return `${path} C ${bend} ${y} ${bend} ${to.y} ${x} ${to.y} H ${to.x + (side * toWidth) / 2}`;
  }

  // Change rows in the gutters. Cross each intervening column in a gap between labels.
  for (const column of crossed.slice(1)) {
    const last = column.x === to.x;
    const progress = (column.x - from.x) / (to.x - from.x);
    const nextY = last
      ? to.y
      : clearRow(column, from.y + (to.y - from.y) * progress);
    const inner = side > 0 ? column.left - clearance : column.right + clearance;
    // Longer connections turn earlier so a fan of curves uses the width of the gutter.
    const rows = column.rows;
    const farY = nextY < y ? rows[0].y : rows[rows.length - 1].y;
    const travel = Math.min(
      1,
      Math.abs(nextY - y) / Math.max(1, Math.abs(farY - y)),
    );
    const bend = x + (inner - x) * (0.8 - 0.6 * travel);
    x = last ? to.x - (side * toWidth) / 2 : outer(column);
    path += ` C ${bend} ${y} ${bend} ${nextY} ${inner} ${nextY} H ${x}`;
    y = nextY;
  }
  return path;
}
