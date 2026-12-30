// Validate the tile-local drawings and visit only painted pixels. Dots leave the source intact.
export function visitCells(art, p, directions, visit) {
  const { palette, cells } = art;
  if (
    !palette ||
    typeof palette !== 'object' ||
    Array.isArray(palette) ||
    Object.entries(palette).some(
      ([symbol, rgb]) =>
        !/^[a-z0-9]$/i.test(symbol) || typeof rgb !== 'string' || !/^[a-f0-9]{6}$/i.test(rgb),
    )
  )
    throw Error('Invalid drawing palette');
  if (
    !Array.isArray(cells) ||
    !cells.length ||
    Object.keys(art).some((k) => !['base', 'cells', 'palette'].includes(k))
  )
    throw Error('Expected drawing cells');
  const used = new Uint8Array(p.size * p.size * p.frames * directions.length);
  let count = 0,
    budget = 8388608;
  for (const cell of cells) {
    const { view, frame, x, y, rows } = cell ?? {};
    const col = directions.indexOf(view);
    if (
      col < 0 ||
      !Number.isInteger(frame) ||
      frame < 1 ||
      frame > p.frames ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      !Array.isArray(rows) ||
      !rows.length ||
      y + rows.length > p.size ||
      Object.keys(cell).some((k) => !['view', 'frame', 'x', 'y', 'rows'].includes(k))
    )
      throw Error('Invalid drawing cell');
    for (const [j, row] of rows.entries()) {
      if (typeof row !== 'string' || !row.length || x + row.length > p.size)
        throw Error('Invalid cell row');
      budget -= row.length;
      if (budget < 0) throw Error('Drawing cells exceed the 8 megapixel character limit');
      for (let i = 0; i < row.length; i++) {
        const symbol = row[i];
        if (symbol === '.') continue;
        if (!Object.hasOwn(palette, symbol)) throw Error('Unknown palette symbol ' + symbol);
        const sx = col * p.size + x + i,
          sy = (frame - 1) * p.size + y + j;
        const pos = sy * directions.length * p.size + sx;
        if (used[pos]) throw Error('Drawing cells overlap');
        used[pos] = 1;
        count++;
        visit?.(sx, sy, palette[symbol]);
      }
    }
  }
  if (!count) throw Error('Empty drawing cells');
}
