import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {publicCalendar} from './calendar.mjs';
import {valley} from './valley.mjs';
import {rover} from './rover.mjs';

const colors = ['#482a2b','#ad4632','#ed6535','#ffac51','#ffe59b'];
const start = -74, finish = 1220, speed = 76, dwell = 2.4;
const drill = 56; // Horizontal offset of the sampling turret from the rover center.

export function layout(days) {
  const offset = new Date(days[0].date).getUTCDay();
  const pitch = Math.min(20, 1060 / Math.ceil((days.length+offset)/7));
  return days.map(({date, level},i) => ({
    date, level, x: Math.round(10 + (Math.floor((i+offset)/7)+.5)*pitch),
    y: 211 + 20*((i+offset)%7)
  }));
}

// Choose bright, well-separated days. Keep the rover on screen while sampling.
export function route(cells) {
  const chosen = [];
  for (const cell of cells.filter(c=>c.level && c.x>=124).sort((a,b)=>b.level-a.level || b.y-a.y)) {
    if (chosen.every(c=>Math.abs(c.x-cell.x)>=128)) chosen.push(cell);
    if (chosen.length===3) break;
  }
  return chosen.sort((a,b)=>a.x-b.x).map((c,i)=>({
    ...c, arrival: (c.x-drill-start)/speed+i*dwell
  }));
}

function choreography(stops) {
  const duration = (finish-start)/speed+stops.length*dwell;
  // Open in the middle of a traverse. The loop boundary is beyond both edges.
  const focus = stops.find(c=>c.x>660) || stops.at(-1);
  const offset = focus ? Math.max(0,focus.arrival-1.35) : 9;
  const timing = duration.toFixed(3)+'s linear -'+offset.toFixed(3)+'s infinite';
  const pct = t => (100*t/duration).toFixed(3)+'%';
  const positions = [[0,start]];
  let travel = '0%{opacity:1}';
  let css = '', samples = '';
  for (const {x,y,arrival:t} of stops) {
    const name='sample'+x;
    positions.push([t,x-drill],[t+dwell,x-drill]);
    travel += pct(t)+'{opacity:0}'+pct(t+dwell)+'{opacity:1}';
    const at = fraction => pct(t+fraction*dwell);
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
  return {css,samples};
}

export function render(days, animated = true) {
  const cells = layout(days);
  const {css,samples} = animated ? choreography(route(cells)) : {css:'',samples:''};
  const grid = cells.map(({x,y,level}) =>
    `<rect x="${x-8}" y="${y-8}" width="16" height="16" rx="3" fill="${colors[level]}"/>`
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="352" viewBox="0 0 1080 352" role="img" aria-labelledby="title desc">
  <title id="title">MARS · Martian Atlas &amp; Rover Simulator</title>
  <desc id="desc">Perseverance collects samples from Chandler’s public GitHub contribution calendar, ${days[0].date} through ${days.at(-1).date}. Brighter squares mark more activity.</desc>
  <style>
    .drive {transform:translateX(678px)}
    .turn,.dust {opacity:0}
    ${animated ? '@media (prefers-reduced-motion:no-preference) {'+css+'}' : ''}
  </style>
  <defs>
    <clipPath id="frame"><rect width="1080" height="352" rx="12"/></clipPath>
    <pattern id="tread" patternUnits="userSpaceOnUse" width="10" height="10" y="189">
      <path d="M0 1h5M0 5h5" stroke="#f18b50" stroke-width="2"/>
    </pattern>
  </defs>
  <g clip-path="url(#frame)">
    ${valley()}
    ${animated ? `<g opacity="0" class="meteor">
      <path stroke="#ffcca0" stroke-width="2" opacity=".5" d="M786 23l42 -15"/>
      <path stroke="#fff5ca" stroke-width="3" d="M786 23l12 -4"/>
    </g>` : ''}
    <rect class="trail" x="${start-45}" y="189" width="${678-start}" height="6" fill="url(#tread)" opacity=".85"/>
    <g id="calendar">${grid}</g>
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
  const days = await publicCalendar();
  await writeFile(new URL('../mars.svg',import.meta.url), render(days));
  await writeFile(new URL('../mars-still.svg',import.meta.url), render(days,false));
  console.log('Rendered',days.length,'days through',days.at(-1).date);
}
