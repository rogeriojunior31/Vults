// Helpers the Alphas' clips share.
// A bird with its wings up or down, 7 px across: wings in `c`, body in `c2`. Big enough to read at 1x.
const flap = (x, y, up, c, c2 = c) => pix(x, y, up ? ["cc...cc", ".cc.cc.", "..bbb..", "...b..."] : ["..bbb..", ".ccbcc.", "cc...cc"], { c, b: c2 });
// The first `of` of `n` points round an ellipse, from its left end and round the front.
const ellipse = (cx, cy, rx, ry, n, of) => Array.from({ length: Math.min(of, n) }, (_, i) => {
  const a = Math.PI - (i / n) * Math.PI * 2;
  return [Math.round(cx + Math.cos(a) * rx), Math.round(cy - Math.sin(a) * ry)];
}).flat();

