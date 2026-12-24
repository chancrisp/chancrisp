// Side-on Perseverance pixel sprite, facing right.
// Drawn on a 104 x 68 cell grid; each cell is half a local unit, so the result
// spans x -26..26 and y -34..0 with (0,0) at the bottom center of the tires.

const W = 104;
const H = 68;
const WHEELS = [15, 51, 88];
const AXLE = 58;
const RADIUS = 9.5;
const SPOKES = 6;
const FRAMES = 4;

const C = {
  ink: '#1c1218', graphite: '#30262d', slate: '#4c4148', steel: '#75686b', alloy: '#a89a94', shine: '#d8ccbf',
  white: '#fff8e6', ivory: '#eee0c6', cream: '#d3bea0', shade: '#a58c77', deep: '#735e58',
  brassLight: '#ffd980', gold: '#e5a63c', brass: '#b0702a', bronze: '#6f411f',
  glass: '#0e1a28', blue: '#4f9fc0', glint: '#c9f4ff', red: '#c8452f',
};

function canvas() {
  const cells = new Array(W * H).fill(null);
  const get = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? null : cells[y * W + x]);
  const set = (x, y, color) => {
    if (x >= 0 && y >= 0 && x < W && y < H) cells[y * W + x] = color;
  };
  const rect = (x, y, w, h, color) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, color);
  };
  // Vertical-section strut: one color per row of thickness, lit edge first.
  const strut = (x0, y0, x1, y1, colors) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / steps);
      const y = Math.round(y0 + ((y1 - y0) * s) / steps);
      colors.forEach((color, k) => (steep ? set(x + k, y, color) : set(x, y + k, color)));
    }
  };
  // Rows of characters mapped through a legend; spaces stay transparent.
  const stamp = (x, y, rows, legend) => rows.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch !== ' ') set(x + i, y + j, legend[ch]);
  }));
  const outline = (color) => {
    const edge = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!get(x, y) && (get(x - 1, y) || get(x + 1, y) || get(x, y - 1) || get(x, y + 1))) edge.push([x, y]);
    }
    edge.forEach(([x, y]) => set(x, y, color));
  };
  return { get, set, rect, strut, stamp, outline };
}

// Merge equal cells into rectangles and emit one path per color.
function toPaths({ get }) {
  const used = new Set();
  const paths = new Map();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const color = get(x, y);
    if (!color || used.has(y * W + x)) continue;
    const free = (i, j) => get(i, j) === color && !used.has(j * W + i);
    let w = 1;
    while (free(x + w, y)) w++;
    let h = 1;
    const rowFree = (j) => { for (let i = x; i < x + w; i++) if (!free(i, j)) return false; return true; };
    while (rowFree(y + h)) h++;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) used.add(j * W + i);
    paths.set(color, `${paths.get(color) ?? ''}M${x} ${y}h${w}v${h}h-${w}z`);
  }
  return [...paths].map(([color, d]) => `<path fill="${color}" d="${d}"/>`).join('');
}

const L = {
  k: C.ink, g: C.graphite, s: C.slate, t: C.steel, a: C.alloy, h: C.shine,
  W: C.white, I: C.ivory, C: C.cream, S: C.shade, D: C.deep,
  y: C.brassLight, G: C.gold, b: C.brass, z: C.bronze,
  n: C.glass, u: C.blue, l: C.glint, r: C.red,
};

function drawBody() {
  const c = canvas();

  // Radioisotope power source: finned drum canted off the tail.
  for (let i = 0; i < 18; i++) {
    const x = 4 + i;
    const y = 25 + Math.floor(i / 5);
    const fin = i % 3 === 0;
    c.rect(x, y, 1, 12, fin ? C.slate : C.graphite);
    c.rect(x, y, 1, 2, fin ? C.shine : C.steel);
    c.rect(x, y + 5, 1, 1, fin ? C.alloy : C.slate);
    c.rect(x, y + 11, 1, 1, C.ink);
  }
  c.rect(2, 27, 2, 8, C.steel);
  c.rect(2, 27, 1, 8, C.shine);
  c.strut(19, 39, 27, 39, [C.gold, C.brass]);

  // Low-gain mast and UHF can on the rear deck.
  c.rect(27, 12, 1, 13, C.alloy);
  c.rect(26, 11, 3, 2, C.ivory);
  c.stamp(31, 17, ['WWICS', 'WIICS', 'yGGbb', 'WIICS', 'WIICS', 'WIICS', 'sssgg', ' tss '], L);

  // High-gain antenna: tilted hexagonal plate on a gimbal.
  c.stamp(39, 9, [
    '          hWWW ',
    '       hWWIIIWS',
    '    hWWIIWIIWIS',
    '  hWIIWIIWIICS ',
    ' hIWIIWIIWICS  ',
    'hIIIWIIWICS    ',
    'hIWIIWICSS     ',
    ' hIICCSS       ',
    '  SSSDts       ',
    '      ats      ',
    '      ats      ',
    '     zGbz      ',
    '     tsss      ',
    '    aatssg     ',
    '    aattsg     ',
  ], L);

  // Deck and warm electronics box.
  c.rect(23, 25, 58, 2, C.white);
  c.rect(23, 27, 58, 1, C.cream);
  c.rect(24, 28, 56, 11, C.ivory);
  c.rect(24, 28, 56, 1, C.shade);
  c.rect(24, 36, 56, 3, C.cream);
  c.rect(24, 39, 55, 1, C.shade);
  c.rect(26, 40, 52, 2, C.brass);
  c.rect(26, 40, 52, 1, C.gold);
  for (let x = 28; x < 77; x += 5) { c.set(x, 40, C.brassLight); c.set(x + 2, 41, C.bronze); }
  c.rect(28, 42, 47, 2, C.graphite);

  // Side panels, foil bay, vents and fasteners.
  for (const x of [38, 57, 70]) { c.rect(x, 29, 1, 10, C.shade); c.rect(x + 1, 29, 1, 7, C.white); }
  c.stamp(26, 30, [
    'zzzzzzzzzz',
    'zyGGyGbGbz',
    'zGybGGyGbz',
    'zGGGbyGbbz',
    'zbGyGGbGzz',
    'zzzzzzzzzz',
  ], L);
  for (let y = 30; y < 36; y += 2) c.rect(60, y, 8, 1, C.deep);
  c.rect(41, 31, 3, 2, C.red);
  c.rect(45, 31, 8, 1, C.deep);
  c.rect(45, 33, 5, 1, C.shade);
  for (const x of [25, 36, 55, 68, 78]) c.set(x, 37, C.deep);

  // Deck hardware: calibration target, sample bay lid, cable run.
  c.rect(56, 22, 10, 3, C.slate);
  c.rect(56, 22, 10, 1, C.alloy);
  c.rect(58, 23, 2, 1, C.gold);
  c.rect(62, 23, 2, 1, C.blue);

  // Front face: hazard cameras and arm shoulder.
  c.rect(80, 28, 2, 11, C.shade);
  c.rect(75, 30, 4, 3, C.graphite);
  c.set(76, 31, C.blue);
  c.set(78, 31, C.glint);

  // Remote sensing mast.
  c.rect(70, 23, 8, 2, C.slate);
  c.rect(70, 23, 8, 1, C.alloy);
  c.rect(71, 20, 6, 3, C.gold);
  c.rect(71, 20, 2, 3, C.brassLight);
  c.rect(75, 20, 2, 3, C.brass);
  c.rect(72, 11, 4, 9, C.ivory);
  c.rect(72, 11, 1, 9, C.white);
  c.rect(75, 11, 1, 9, C.shade);
  c.rect(72, 15, 4, 1, C.slate);
  c.stamp(65, 1, [
    '  WWWWWWWWWWWWW  ',
    ' WIIIIIIIIIIIIIC ',
    'hWIIIIIIIIkkkkkkk',
    'hIIGGIIIIIknnuukn',
    'hIIGbIIIIIknulukn',
    'hCIIIIIIIIknnuukn',
    'hCCCCCCCCCkkkkkkk',
    ' SSSSSSSSStgnlgt ',
    '    zGGGGbz      ',
    '     tsssg       ',
  ], L);

  // Stowed arm: shoulder, folded links and the coring turret out front.
  c.strut(82, 34, 87, 21, [C.white, C.ivory, C.cream, C.shade]);
  c.strut(88, 20, 97, 30, [C.white, C.ivory, C.shade]);
  c.stamp(79, 32, [' tsss ', 'tGGbbs', 'tGkkbs', 'tGkkbs', 'tbbbzs', ' sggg '], L);
  c.stamp(86, 19, [' tss ', 'tGbbs', 'tGkbs', 'tbbzs', ' sgg '], L);
  c.stamp(92, 30, [
    '  aaaaaat ',
    ' aWWIIICSt',
    'aWIIIIICSs',
    'aIkkkkICSs',
    'aIknukGGbs',
    'aIkulkGbbs',
    'aCkkkkCCSs',
    ' SSSSSSDs ',
    '  sttsgg  ',
    '   ha gt  ',
    '   ha gt  ',
    '    t     ',
  ], L);

  c.outline(C.ink);
  return c;
}

function drawSuspension() {
  const c = canvas();
  const tube = [C.white, C.shine, C.alloy, C.slate];
  // Rocker: body pivot down to the front wheel, back to the bogie pivot.
  c.strut(57, 37, 80, 43, tube);
  c.strut(80, 43, 88, 48, tube);
  c.strut(57, 37, 34, 45, tube);
  // Bogie: links the middle and rear wheels.
  c.strut(34, 45, 18, 47, tube);
  c.strut(34, 45, 48, 48, tube);
  // Steering actuators and forks reaching each hub.
  for (const x of WHEELS) {
    c.rect(x - 3, 45, 6, 4, C.gold);
    c.rect(x - 3, 45, 6, 1, C.brassLight);
    c.rect(x + 1, 46, 2, 3, C.brass);
    c.rect(x - 2, 49, 4, 8, C.alloy);
    c.rect(x - 2, 49, 1, 8, C.white);
    c.rect(x + 1, 49, 1, 8, C.slate);
  }
  const pivot = ['  hhhh  ', ' hGGGGt ', 'hGyGGGbt', 'hGGkkGbt', 'hGGkkbbt', 'hGbbbbzt', ' tbbzzs ', '  tsss  '];
  c.stamp(53, 35, pivot, L);
  c.stamp(31, 43, [' hhhh ', 'hGGGbt', 'hGkkbt', 'hGkkbt', 'tbbbzs', ' tsss '], L);
  c.outline(C.ink);
  return c;
}

// One pixel-aligned pose of all three wheels; clockwise as phase rises 0..1.
function drawWheels(phase) {
  const c = canvas();
  const pitch = (Math.PI * 2) / SPOKES;
  const turn = phase * pitch;
  for (const cx of WHEELS) for (let y = AXLE - 10; y < AXLE + 10; y++) for (let x = cx - 10; x < cx + 10; x++) {
    const dx = x + 0.5 - cx;
    const dy = y + 0.5 - AXLE;
    const r = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx) - turn;
    const lit = -dy - dx * 0.5;
    // Three cleats per spoke gap, so tread and spokes repeat together.
    const cleat = Math.cos(angle * SPOKES * 3) > 0;
    if (r > RADIUS + 0.4) continue;
    let color;
    if (r > 8.3) color = cleat ? (lit > 2 ? C.shine : lit > -5 ? C.alloy : C.steel) : (lit > 2 ? C.steel : C.slate);
    else if (r > 6.6) color = lit > 0 ? C.slate : C.graphite;
    else if (r > 5.7) color = lit > 0 ? C.steel : C.alloy;
    else {
      const offset = angle - Math.round(angle / pitch) * pitch;
      color = Math.abs(Math.sin(offset) * r) < 0.75 ? (lit > 0 ? C.shine : C.alloy) : C.ink;
    }
    c.set(x, y, color);
  }
  return c;
}

function drawHubs() {
  const c = canvas();
  for (const x of WHEELS) c.stamp(x - 3, AXLE - 3, [' yGGb ', 'yGGGbz', 'GGkkbz', 'GGkkbz', 'bbbbzz', ' zzzz '], L);
  return c;
}

// CSS switches poses only in transit. The first stays visible without animation.
export function rover(animated = true) {
  const poses = Array.from({ length: animated ? FRAMES - 1 : 0 }, (_, i) =>
    `<g class="tire pose${i+1}">${toPaths(drawWheels((i+1) / FRAMES))}</g>`
  ).join('');
  const wheels = poses ? '<g class="turn">'+poses+'</g>' : '';
  return `<g shape-rendering="crispEdges" transform="translate(-26 -34) scale(.5)">${toPaths(drawBody())}${toPaths(drawWheels(0))}${wheels}${toPaths(drawSuspension())}${toPaths(drawHubs())}</g>`;
}
