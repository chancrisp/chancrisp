// Valles Marineris at sunset. Draw the landscape at half resolution.
export function valley(cells) {
  let seed = 416;
  const roll = n => {
    seed = Math.imul(1664525,seed) + 1013904223 >>> 0;
    return Math.floor(seed / 4294967296 * n);
  };
  const layers = [];
  let paint = new Map();
  function box(x,y,w,h,c) {
    if (w > 0 && h > 0)
      paint.set(c, (paint.get(c) || '') + 'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'z');
  }
  function flush() {
    for (const [color,path] of paint)
      layers.push('<path fill="#'+color+'" d="'+path+'"/>');
    paint = new Map();
  }
  layers.push(`<defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#171523"/><stop offset=".28" stop-color="#542637"/>
      <stop offset=".57" stop-color="#b94c3d"/><stop offset=".81" stop-color="#f58a50"/>
      <stop offset="1" stop-color="#ffc16f"/>
    </linearGradient>
    <radialGradient id="haze">
      <stop stop-color="#ffed9d"/><stop offset=".26" stop-color="#ffb350" stop-opacity=".94"/>
      <stop offset=".62" stop-color="#ff7e36" stop-opacity=".41"/>
      <stop offset="1" stop-color="#ff6226" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="soil" x2="0" y2="1"><stop stop-color="#331c23"/><stop offset="1" stop-color="#17141f"/></linearGradient>
  </defs>
  <rect width="540" height="84" fill="url(#sky)"/>
  <ellipse cx="153" cy="63" rx="183" ry="96" fill="url(#haze)"/>`);
  for(let i=0;i<93;i++) {
    const x=roll(540),y=roll(43);
    if(Math.abs(x-153)<77 && y>18) continue;
    const color=['9e7576','83515d','da9981','fff4c7'][roll(4)];
    if(y>22 || (x>195 && x<420)) box(x,y,1,1,color);
  }
  for (const [x,y] of [[68,27],[265,24],[412,10],[338,34]]) {
    box(x-1,y,3,1,'ce8982'); box(x,y-1,1,3,'ce8982'); box(x,y,1,1,'fff7d6');
  }
  // The pale sun, with thin bands of airborne dust.
  for(let j=-26;j<=26;j++) {
    const r=Math.round(Math.sqrt(26.4**2-j*j));
    box(153-r,58+j,r*2,1,j<0?'fff6c1':j<9?'ffe69b':'ffcf78');
  }
  flush();
  layers.push('<g opacity=".42">');
  for (const [x,y,w] of [[62,41,46],[101,48,49],[130,51,18],[165,56,77],[172,58,47],[93,61,64],[346,35,49],[257,48,57],[286,46,41],[32,33,24],[421,42,59]]) {
    box(x,y,w,1,'f88a50'); box(x+roll(w),y-1,roll(w),1,'ec7349');
  }
  flush(); layers.push('</g>');

  // Piecewise ridges with irregular erosion along the cliff edges.
  function ridge(points,base,highlight,shadow,roughness=2) {
    let j=1, noise=0;
    for(let x=0;x<540;x++) {
      if (x>points[j][0]) j++;
      const [a,l]=points[j-1], [b,r]=points[j];
      if (!roll(3)) noise=roll(roughness);
      const y=Math.round(l+(r-l)*(x-a)/(b-a))+noise;
      box(x,y,1,88-y,base);
      if(highlight && ((x<153 && r>l) || (x>153 && l>r))) {
        box(x,y,1,Math.min(86-y,2+roll(3)+Math.round(Math.abs(l-r)*.32)),highlight);
      }
      if (shadow && !roll(5)) box(x,y+2,1+roll(4),roll(Math.max(2,84-y)),shadow);
    }
    flush();
  }
  ridge([[0,55],[84,65],[110,62],[120,67],[143,70],[166,68],[192,59],[211,61],[226,56],[242,57],[268,64],[298,53],[332,58],[353,50],[379,50],[402,56],[452,48],[540,51]],'dc6943','f49252',null);
  ridge([[0,45],[67,56],[85,61],[96,70],[122,71],[149,77],[170,74],[199,71],[218,64],[237,65],[249,57],[253,45],[270,45],[272,54],[278,55],[282,43],[285,44],[288,54],[310,62],[340,66],[366,59],[392,63],[426,54],[540,40]],'af4534','e7713d','973632');
  ridge([[0,33],[30,37],[36,41],[48,44],[54,57],[66,64],[84,72],[99,74],[121,79],[183,80],[210,76],[217,70],[224,70],[227,66],[230,70],[239,73],[275,77],[300,71],[309,66],[318,66],[323,63],[347,63],[365,71],[408,68],[435,62],[446,53],[451,52],[453,36],[463,36],[464,47],[474,48],[479,30],[506,30],[508,43],[540,35]],'7d2d2b','be4a2b','652632');
  ridge([[0,25],[17,26],[20,37],[25,37],[28,50],[37,54],[40,61],[66,76],[106,82],[196,83],[230,80],[254,78],[299,82],[352,77],[395,79],[419,76],[452,68],[472,61],[480,56],[491,54],[496,42],[513,40],[517,17],[540,16]],'431d28','943128','311925',3);
  // A foreground ridge follows weekly activity. Log scaling keeps small weeks visible.
  const weeks = new Map();
  for (const {x,count} of cells) weeks.set(x,(weeks.get(x)||0)+count);
  const peaks = Array.from(weeks, ([x,n])=>[Math.round(x/2),82-Math.round(Math.log2(1+n)*3)]);
  ridge([[0,82],...peaks,[540,82]],'6f2725','d3542b','4c1c24');
  // Floor of the valley, winding sand banks, foreground basalt.
  box(0,83,540,12,'9c392a');
  box(46,83,331,1,'f88343'); box(82,84,194,1,'cf542b');
  box(0,87,540,8,'64232a'); box(0,90,540,5,'bc4228');
  for(let i=0;i<134;i++) {
    const x=roll(540), y=83+roll(10);
    box(x,y,roll(17)+1,1,['ee6b34','b94426','70242a','d8552d'][roll(4)]);
  }
  flush();
  for(let i=0;i<90;i++) {
    const x=roll(540), y=85+roll(8), size=(x<50||x>473)?roll(7)+1:roll(3)+1;
    box(x,y-size+1,size*2+1,size,'4b1d25'); box(x+1,y-size,size,1,'ed6b38');
    box(x+size,y-size+1,size,size,'281824'); box(x+size,y,size*3,1,'341b23');
  }
  flush();
  layers.push('<rect y="94" width="540" height="82" fill="url(#soil)"/>');
  box(0,93,540,1,'fd8742'); box(0,94,540,1,'973729');
  for(let i=0;i<175;i++) {
    const x=roll(540), y=94+roll(5);
    box(x,y,roll(7)+1,1,['8b3027','612328','b13f23','4f2527'][roll(4)]);
  }
  flush();
  return '<g transform="scale(2)" shape-rendering="crispEdges">'+layers.join('')+'</g>';
}
