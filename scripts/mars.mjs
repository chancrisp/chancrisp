import {readdir, writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {publicCalendar} from './calendar.mjs';
import {ActivityUnavailable, buildActivity} from './activity.mjs';
import {valley} from './valley.mjs';
import {rover} from './rover.mjs';

const colors = ['#482a2b','#ad4632','#ed6535','#ffac51','#ffe59b'];
const start = -74, finish = 1220, speed = 76, dwell = 2.4;
const drill = 56; // Horizontal offset of the sampling turret from the rover center.

export function mission(days) {
  let samples = 0, activeDays = 0;
  for (const {count} of days) {
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid sample count');
    samples += count;
    if (count) activeDays++;
  }
  return {samples,activeDays};
}

export function layout(days) {
  const offset = new Date(days[0].date).getUTCDay();
  const pitch = Math.min(20, 1060 / Math.ceil((days.length+offset)/7));
  return days.map(({date, level, count},i) => ({
    date, level, count, x: Math.round(10 + (Math.floor((i+offset)/7)+.5)*pitch),
    y: 211 + 20*((i+offset)%7)
  }));
}

// Always visit the latest deposit. Prioritize rich sites in different weeks.
export function route(cells) {
  const deposits = cells.filter(c=>c.count>0);
  if (!deposits.length) return [];
  const chosen = [deposits.pop()];
  for (const cell of deposits.reverse().sort((a,b)=>b.count-a.count)) {
    if (chosen.every(c=>Math.abs(c.x-cell.x)>=80)) chosen.push(cell);
    if (chosen.length===5) break;
  }
  return chosen.sort((a,b)=>a.x-b.x).map((c,i)=>{
    const position = c.x-drill;
    return {...c, position, arrival:(position-start)/speed+i*dwell};
  });
}

const number = n => n.toLocaleString('en-US');
const dateLabel = date => new Date(date).toLocaleDateString('en-US',
  {month:'short',day:'numeric',timeZone:'UTC'}).toUpperCase();

function reading({date,count},cssClass='') {
  return `<text class="${cssClass}" x="1056" y="37" text-anchor="end">${dateLabel(date)}<tspan fill="#ffbc6c"> +${number(count)}</tspan></text>`;
}

function choreography(stops) {
  const duration = (finish-start)/speed+stops.length*dwell;
  // Open in the middle of a traverse. The loop boundary is beyond both edges.
  const focus = stops.at(-1);
  const offset = focus && focus.x>235 ? focus.arrival-1.65 : 9;
  const timing = duration.toFixed(3)+'s linear -'+offset.toFixed(3)+'s infinite';
  const pct = t => (100*t/duration).toFixed(3)+'%';
  const positions = [[0,start]];
  let travel = '0%{opacity:1}';
  let css = '', samples = '', readings = '';
  let latest = '0%{opacity:1}';
  for (const stop of stops) {
    const {x,y,arrival:t,position} = stop;
    const name='sample'+x;
    positions.push([t,position],[t+dwell,position]);
    travel += pct(t)+'{opacity:0}'+pct(t+dwell)+'{opacity:1}';
    const at = fraction => pct(t+fraction*dwell);
    if (stop!==focus) {
      latest += at(0)+'{opacity:0}'+at(1)+'{opacity:1}';
      readings += reading(stop,'site'+x);
      css += `
    @keyframes site${x} {0%,${at(1)},100% {opacity:0} ${at(0)} {opacity:1}}
    .site${x} {animation:site${x} ${timing};animation-timing-function:step-end}`;
    }
    css += `
    @keyframes ${name} {
      0%,${at(0)} {opacity:0;transform:scaleY(0)}
      ${at(.24)},${at(.65)} {opacity:1;transform:scaleY(1)}
      ${at(.9)},100% {opacity:0;transform:scaleY(0)}
    }
    @keyframes lift${x} {
      0%,${at(.27)} {opacity:0;transform:translateY(0)}
      ${at(.35)} {opacity:1;transform:translateY(0)}
      ${at(.73)} {opacity:1;transform:translateY(${150-y}px)}
      ${at(.81)},100% {opacity:0;transform:translateY(${150-y}px)}
    }
    .${name} {animation:${name} ${timing}}
    .lift${x} {animation:lift${x} ${timing}}`;
    samples += `<g transform="translate(${x} 152)">
      <g opacity="0" class="${name}">
        <path fill="#ffcd5c" opacity=".24" d="M-2 0H2L12 ${y-152}H-12Z"/>
        <path stroke="#fff1a1" stroke-width="2" stroke-dasharray="5 5" d="M0 0V${y-152}"/>
        <rect x="-9" y="${y-161}" width="18" height="18" rx="3" fill="none" stroke="#fff5b1" stroke-width="2"/>
      </g>
      <rect opacity="0" class="lift${x}" x="-5" y="${y-157}" width="10" height="10" fill="#fff5b1"/>
    </g>`;
  }
  positions.push([duration,finish]);
  const keyframes = rule => positions.map(([time,x])=>pct(time)+'{'+rule(x)+'}').join('');
  // The tread pattern stays fixed while the rear axle uncovers it. Fade before wrap.
  css += `
    @keyframes latest {${latest}100%{opacity:1}}
    .latest {animation:latest ${timing};animation-timing-function:step-end}
    @keyframes traverse {${keyframes(x=>'transform:translateX('+x+'px)')}}
    @keyframes imprint {${keyframes(x=>'width:'+(x-start)+'px')}}
    @keyframes erase {0%,${pct(duration-1.35)}{opacity:.85}100%{opacity:0}}
    @keyframes meteor {
      0%,5%,100% {opacity:0;transform:translate(0,0)}
      6% {opacity:1}
      9%,99% {opacity:0;transform:translate(-166px,60px)}
    }
    .meteor {animation:meteor ${timing}}
    .trail {animation:imprint ${timing},erase ${timing}}
    @keyframes moving {${travel}100%{opacity:1}}
    .drive {animation:traverse ${timing}}
    .dust,.turn {animation:moving ${timing};animation-timing-function:step-end}
    @keyframes puff {
      0% {transform:translate(0,0);opacity:.95}
      100% {transform:translate(-62px,-16px);opacity:0}
    }
    .dust path {animation:puff .75s linear infinite}
    .dust path+path {animation-delay:-.37s}
    @keyframes roll {0%{opacity:1}25%,100%{opacity:0}}
    .turn .tire {animation:roll .16s step-end infinite}
    .turn .pose2 {animation-delay:-.12s}
    .turn .pose3 {animation-delay:-.08s}`;
  return {css,samples,readings};
}

export function render(days, animated = true) {
  const cells = layout(days);
  const {samples:total,activeDays} = mission(days);
  const stops = route(cells);
  const latest = stops.at(-1);
  const parked = Math.max(68, latest?.position ?? 678);
  const {css,samples,readings} = animated ? choreography(stops) : {css:'',samples:'',readings:''};
  const grid = cells.map(({x,y,level,count}) =>
    `<rect x="${x-8}" y="${y-8}" width="16" height="16" rx="3" fill="${colors[level]}"${count ? ' data-count="'+count+'"' : ''}/>`
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="352" viewBox="0 0 1080 352" role="img" aria-labelledby="title desc">
  <title id="title">MARS · Martian Atlas &amp; Rover Simulator</title>
  <desc id="desc">${number(total)} ${total===1?'sample':'samples'} across ${activeDays} active ${activeDays===1?'day':'days'}, ${days[0].date} through ${days.at(-1).date}. Each sample is one contribution on Chandler’s public GitHub calendar. Brighter squares mark richer deposits.</desc>
  <style>
    .drive {transform:translateX(${parked}px)}
    .turn,.dust,.readout text[class^="site"] {opacity:0}
    .readout {font:bold 25px ui-monospace,Consolas,monospace;fill:#fff2d5;letter-spacing:.5px}
    ${animated ? '@media (prefers-reduced-motion:no-preference) {'+css+'}' : ''}
  </style>
  <defs>
    <clipPath id="frame"><rect width="1080" height="352" rx="12"/></clipPath>
    <pattern id="tread" patternUnits="userSpaceOnUse" width="10" height="10" y="189">
      <path d="M0 1h5M0 5h5" stroke="#f18b50" stroke-width="2"/>
    </pattern>
  </defs>
  <g clip-path="url(#frame)">
    ${valley(cells)}
    ${animated ? `<g opacity="0" class="meteor">
      <path stroke="#ffcca0" stroke-width="2" opacity=".5" d="M786 23l42 -15"/>
      <path stroke="#fff5ca" stroke-width="3" d="M786 23l12 -4"/>
    </g>` : ''}
    <rect class="trail" x="${start-45}" y="189" width="${parked-start}" height="6" fill="url(#tread)" opacity=".85"/>
    <g id="calendar">${grid}</g>
    ${latest ? `<rect x="${latest.x-9}" y="${latest.y-9}" width="18" height="18" rx="4" stroke="#ffd08b" stroke-width="2" fill="none"/>` : ''}
    <g class="readout">
      <path fill="#ffb35f" d="M24 19h16v4h4v10h-4v4H24v-4h-4V23h4z"/>
      <path fill="#ffe5a5" d="M24 19h12v4h-8v6h-8v-6h4z"/>
      <text x="56" y="37">${number(total)} ${total===1?'SAMPLE':'SAMPLES'}<tspan fill="#dfb5a6"> / 1 YR</tspan></text>
      ${latest ? reading(latest,'latest') : ''}${readings}
    </g>
    ${samples}
    <g class="drive">
      <g transform="translate(0 188)">
        <path fill="#28151c" d="M-69 0H74V4H-69Z"/>
        ${animated ? `<g class="dust" fill="#ffb05b">
          <path d="M-56 -5h12v4h-12zM-64 -10h5v4h-5zM-31 -3h5v3h-5z"/>
          <path d="M-60 -6h8v4h-8zM-72 -5h4v3h-4zM-47 -12h6v4h-6z"/>
        </g>` : ''}
        <g transform="scale(2.5)">${rover(animated)}</g>
      </g>
    </g>
  </g>
  <rect x=".75" y=".75" width="1078.5" height="350.5" rx="11.25" fill="none" stroke="#fff" stroke-opacity=".13" stroke-width="1.5"/>
</svg>\n`.replace(/^[ \t]+\n/gm, '');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pages = process.argv[2] === '--pages';
  const output = pages ? pathToFileURL(process.cwd() + '/public/') : new URL('../',import.meta.url);
  // The workflow creates an empty directory. Never overwrite prior Pages output.
  if (pages && (await readdir(output)).length) throw new Error('The public directory must be empty');
  const options = {flag:pages ? 'wx' : 'w'};
  const days = await publicCalendar();
  // Never publish malformed data. During REST outages the independent public
  // calendar still drives both images and the site can use its dated event copy.
  const files = {'mars.svg':render(days), 'mars-still.svg':render(days,false)};
  if (pages) {
    const feed = await buildActivity(days).catch(error => {
      if (!(error instanceof ActivityUnavailable)) throw error;
      console.warn('::warning::Public project activity unavailable. Publishing calendar only.');
      return {version:1, generatedAt:new Date().toISOString(), days,
        projects:{kiln:[],riftborn:[]}, calendarOnly:true};
    });
    files['activity.json'] = JSON.stringify(feed)+'\n';
  }
  for (const [name,content] of Object.entries(files)) {
    await writeFile(new URL(name,output),content,options);
  }
  console.log('Rendered',days.length,'days through',days.at(-1).date);
}
