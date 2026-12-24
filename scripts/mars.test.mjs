import test from 'node:test';
import assert from 'node:assert/strict';
import {layout, route, render} from './mars.mjs';
import {valley} from './valley.mjs';

function year(n, start, level) {
  return Array.from({length:n}, (_,i) => ({
    date:new Date(Date.UTC(2026,0,start+i)).toISOString().slice(0,10),
    level:level(i),count:level(i)*5
  }));
}

test('grid aligns to Sundays and fits partial weeks', () => {
  for (let start=1;start<=7;start++) {
    const days = year(371,start,i=>i%5);
    const cells = layout(days);
    assert.equal(new Set(cells.map(c=>[c.x,c.y].join(','))).size,days.length);
    for (const {x,y,date} of cells) {
      assert.ok(x>=18 && x<=1062);
      assert.equal(y,211+20*new Date(date).getUTCDay());
    }
  }
});

test('stops always align to active days, including sparse calendars', () => {
  const days = year(365,4,i=>i%100===0?4:0);
  const stops = route(layout(days));
  assert.deepEqual(stops.map(c=>c.date),[0,100,200,300].map(i=>days[i].date));
  assert.ok(stops.every((s,i)=>!i || s.arrival>stops[i-1].arrival+2.4));
  assert.deepEqual(route(layout(year(365,4,()=>0))),[]);
});

test('a busy calendar gives a bounded route with distinct sites', () => {
  const stops=route(layout(year(368,4,()=>4)));
  assert.equal(stops.length,5);
  assert.ok(stops.every((s,i)=>!i || s.x-stops[i-1].x>=80));
});

test('renders deterministic, standalone SVGs with a real still fallback', () => {
  const days = year(369,4,i=>i%5);
  for (const animated of [true,false]) {
    const svg=render(days,animated);
    assert.equal(render(days,animated),svg);
    assert.equal(svg.includes('@keyframes'),animated);
    assert.doesNotMatch(svg,/NaN|undefined|<script|<foreignObject|href=|@import/);
    assert.equal(svg.split('<g id="calendar">')[1].split('</g>')[0].match(/<rect /g).length,days.length);
  }
});

test('terrain reflects weekly totals, independent of the day within the week', () => {
  const days=year(365,4,()=>0);
  const ridge=()=>valley(layout(days));
  const empty=ridge();
  days[140].count=64;
  const peak=ridge();
  assert.notEqual(peak,empty);
  days[140].count=32;
  days[141].count=32;
  assert.equal(ridge(),peak);
  days[141].count=0;
  days[148].count=32;
  assert.notEqual(ridge(),peak);
});

test('no synthetic counts or dates for a calendar with no activity', () => {
  const days=year(365,4,()=>0);
  assert.match(render(days),/>0 SAMPLES</);
  assert.doesNotMatch(render(days),/class="latest"|class="sample\d+"/);
  delete days[0].count;
  assert.throws(()=>render(days),/count/);
});

test('single sample description uses the singular form', () => {
  const days = year(365,4,()=>0);
  days[0] = {...days[0],level:1,count:1};
  assert.match(render(days,false),/>1 sample across 1 active day,/);
});
