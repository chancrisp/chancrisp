import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as mars from './mars.mjs';

const DAY_MS = 86_400_000;
const UNSAFE_SVG_PATTERN = /NaN|undefined|Infinity|<script|<foreignObject|\bhref=|@import/;

function addDaysUtc(startIso, offsetDays) {
  const [year, month, day] = startIso.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) + offsetDays * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function makeCalendar(startIso, length, daySpec = () => ({ level: 0, count: 0 })) {
  return Array.from({ length }, (_, index) => {
    const date = addDaysUtc(startIso, index);
    const { level = 0, count = 0 } = daySpec(index, date) ?? {};
    return { date, level, count };
  });
}

function zeroCalendar(startIso = '2025-04-20', length = 365) {
  return makeCalendar(startIso, length, () => ({ level: 0, count: 0 }));
}

function assertValidStandaloneSvg(svg, { animated }) {
  assert.equal(typeof svg, 'string');
  const trimmed = svg.trim();
  assert.ok(trimmed.startsWith('<svg'), 'rendered output should start with <svg');
  assert.ok(trimmed.endsWith('</svg>'), 'rendered output should end with </svg>');
  assert.equal(svg.includes('@keyframes'), animated, 'animated flag should control @keyframes');
  assert.doesNotMatch(svg, UNSAFE_SVG_PATTERN);
}

function assertRouteInvariants(stops, cells, days) {
  assert.ok(Array.isArray(stops), 'route should return an array');
  assert.ok(stops.length <= 5, `route should be bounded to at most 5 stops, got ${stops.length}`);

  const cellByDate = new Map(cells.map((cell) => [cell.date, cell]));
  const dayByDate = new Map(days.map((day) => [day.date, day]));
  const seenDates = new Set();

  for (let i = 0; i < stops.length; i += 1) {
    const stop = stops[i];
    const source = cellByDate.get(stop.date);
    const day = dayByDate.get(stop.date);
    assert.ok(source && day, `stop date ${stop.date} must exist in layout cells`);
    assert.equal(seenDates.has(stop.date), false, `duplicate stop date ${stop.date}`);
    seenDates.add(stop.date);

    assert.equal(stop.count, day.count, 'stop must retain count from day/cell');
    assert.ok(Number.isInteger(stop.count) && stop.count > 0 && day.level > 0, 'every stop must be an active day');
    assert.equal(typeof stop.arrival, 'number', 'stop must include numeric arrival');
    assert.ok(Number.isFinite(stop.arrival) && stop.arrival >= 0, 'arrival must be finite and >= 0');

    if (i > 0) {
      const prev = stops[i - 1];
      assert.ok(stop.date > prev.date, 'stops must be strictly chronologically sorted');
      assert.ok(stop.arrival > prev.arrival, 'arrivals must strictly increase along route');
      assert.ok(stop.x >= prev.x, 'stop x coordinates must not move backward in time');
    }
  }

  const activeDays = days.filter((day) => day.count > 0 || day.level > 0);
  if (activeDays.length === 0) {
    assert.deepEqual(stops, []);
  } else {
    const latestActive = activeDays.at(-1);
    assert.ok(stops.length >= 1, 'non-empty activity must yield at least one stop');
    assert.equal(
      stops.at(-1).date,
      latestActive.date,
      'route must always include the latest active day as its final stop'
    );
    assert.equal(stops.at(-1).count, latestActive.count);
  }
}

describe('mission(days)', () => {
  it('sums counts and counts active days across a full rolling calendar', () => {
    assert.equal(typeof mars.mission, 'function', 'mars.mjs must export mission(days)');

    const days = makeCalendar('2025-04-20', 365, (i) => {
      if (i === 0) return { level: 1, count: 2 };
      if (i === 120) return { level: 3, count: 14 };
      if (i === 240) return { level: 4, count: 31 };
      if (i === 364) return { level: 2, count: 5 };
      return { level: 0, count: 0 };
    });
    const snapshot = structuredClone(days);

    const summary = mars.mission(days);
    assert.equal(summary.samples, 2 + 14 + 31 + 5);
    assert.equal(summary.activeDays, 4);
    assert.deepEqual(days, snapshot, 'mission(days) must not mutate input');
  });

  it('returns zero samples and zero activeDays for an empty 365-day calendar', () => {
    assert.equal(typeof mars.mission, 'function', 'mars.mjs must export mission(days)');

    const summary = mars.mission(zeroCalendar('2025-04-20', 365));
    assert.equal(summary.samples, 0);
    assert.equal(summary.activeDays, 0);
  });

  it('tracks real count totals even when activity levels are identical', () => {
    assert.equal(typeof mars.mission, 'function', 'mars.mjs must export mission(days)');

    const lowCounts = makeCalendar('2025-04-20', 365, (i) =>
      i % 73 === 0 ? { level: 2, count: 3 } : { level: 0, count: 0 }
    );
    const highCounts = makeCalendar('2025-04-20', 365, (i) =>
      i % 73 === 0 ? { level: 2, count: 11 } : { level: 0, count: 0 }
    );

    const lowSummary = mars.mission(lowCounts);
    const highSummary = mars.mission(highCounts);

    assert.equal(lowSummary.activeDays, 5);
    assert.equal(highSummary.activeDays, 5);
    assert.equal(lowSummary.samples, 15);
    assert.equal(highSummary.samples, 55);
  });

  it('handles full dense calendars, leap-year 366-day windows, and 371-day windows', () => {
    assert.equal(typeof mars.mission, 'function', 'mars.mjs must export mission(days)');

    const denseLeap = makeCalendar('2024-01-01', 366, (i) => ({
      level: (i % 4) + 1,
      count: (i % 10) + 1,
    }));
    const expectedLeapSamples = denseLeap.reduce((sum, day) => sum + day.count, 0);
    const leapSummary = mars.mission(denseLeap);
    assert.equal(leapSummary.samples, expectedLeapSamples);
    assert.equal(leapSummary.activeDays, 366);

    const longWindow = makeCalendar('2025-01-05', 371, (i) =>
      i === 0 || i === 370 ? { level: 4, count: 40 } : { level: 0, count: 0 }
    );
    const longSummary = mars.mission(longWindow);
    assert.equal(longSummary.samples, 80);
    assert.equal(longSummary.activeDays, 2);
  });
});

describe('layout(days)', () => {
  it('retains date, level, and count while assigning distinct calendar x/y coordinates', () => {
    const startDates = [
      '2025-04-20', // Sun
      '2025-04-21', // Mon
      '2025-04-22', // Tue
      '2025-04-23', // Wed
      '2025-04-24', // Thu
      '2025-04-25', // Fri
      '2025-04-26', // Sat
    ];

    for (const startIso of startDates) {
      const days = makeCalendar(startIso, 371, (i) => {
        const level = i % 5;
        return { level, count: level === 0 ? 0 : level * 3 + (i % 4) };
      });
      const snapshot = structuredClone(days);

      const cells = mars.layout(days);
      assert.equal(cells.length, days.length);
      assert.deepEqual(days, snapshot, 'layout(days) must not mutate input');

      const seenCoords = new Set();
      const yByWeekday = new Map();

      for (let i = 0; i < cells.length; i += 1) {
        const cell = cells[i];
        const day = days[i];
        assert.equal(cell.date, day.date);
        assert.equal(cell.level, day.level);
        assert.equal(cell.count, day.count, 'layout(days) must retain day.count');
        assert.equal(typeof cell.x, 'number');
        assert.equal(typeof cell.y, 'number');
        assert.ok(Number.isFinite(cell.x) && Number.isFinite(cell.y));

        const key = `${cell.x},${cell.y}`;
        assert.equal(seenCoords.has(key), false, `duplicate layout coordinate ${key}`);
        seenCoords.add(key);

        const weekday = new Date(cell.date).getUTCDay();
        if (yByWeekday.has(weekday)) {
          assert.equal(cell.y, yByWeekday.get(weekday), 'same weekday should align on y');
        } else {
          yByWeekday.set(weekday, cell.y);
        }

        if (i > 0) {
          assert.ok(cell.x >= cells[i - 1].x, 'x should not decrease as dates advance');
          if (weekday === 0) {
            assert.ok(cell.x > cells[i - 1].x, 'new Sunday week should advance x');
          }
        }
      }

      for (let weekday = 1; weekday < 7; weekday += 1) {
        assert.ok(
          yByWeekday.get(weekday) > yByWeekday.get(weekday - 1),
          'weekdays Sunday through Saturday should increase in y'
        );
      }
    }
  });
});

describe('route(layout(days))', () => {
  it('returns an empty route for 365 zero-activity days', () => {
    const empty = zeroCalendar('2025-04-20', 365);
    const cells = mars.layout(empty);
    const stops = mars.route(cells);
    assertRouteInvariants(stops, cells, empty);
    assert.deepEqual(stops, []);
  });

  it('always includes the latest active day in a dense calendar and bounds stops to <= 5', () => {
    const uniformDense = makeCalendar('2025-04-20', 365, () => ({ level: 4, count: 12 }));
    const uniformCells = mars.layout(uniformDense);
    const cellsSnapshot = structuredClone(uniformCells);
    const uniformStops = mars.route(uniformCells);
    assert.deepEqual(uniformCells, cellsSnapshot, 'route(cells) must not mutate input cells');
    assertRouteInvariants(uniformStops, uniformCells, uniformDense);
    assert.ok(uniformStops.length >= 2 && uniformStops.length <= 5);

    const trailingLowLatest = makeCalendar('2025-04-20', 365, (i) => {
      if (i === 364) return { level: 1, count: 1 };
      return { level: 4, count: 25 };
    });
    const trailingCells = mars.layout(trailingLowLatest);
    const trailingStops = mars.route(trailingCells);
    assertRouteInvariants(trailingStops, trailingCells, trailingLowLatest);
    assert.equal(trailingStops.at(-1).date, trailingLowLatest.at(-1).date);
    assert.equal(trailingStops.at(-1).count, 1);
  });

  it('keeps the latest active day even when a nearby earlier peak has higher level and count', () => {
    const days = makeCalendar('2025-04-20', 365, (i) => {
      if (i === 60 || i === 150 || i === 240) return { level: 4, count: 30 };
      if (i === 345) return { level: 4, count: 50 };
      if (i === 350) return { level: 1, count: 1 }; // latest active day, close to day 345
      return { level: 0, count: 0 };
    });
    const cells = mars.layout(days);
    const stops = mars.route(cells);
    assertRouteInvariants(stops, cells, days);
    assert.equal(stops.at(-1).date, days[350].date);
    assert.equal(stops.at(-1).count, 1);
  });

  it('includes the only active day even when it sits at the leftmost edge of the calendar', () => {
    const days = makeCalendar('2025-04-20', 365, (i) =>
      i === 0 ? { level: 1, count: 2 } : { level: 0, count: 0 }
    );
    const cells = mars.layout(days);
    const stops = mars.route(cells);
    assertRouteInvariants(stops, cells, days);
    assert.equal(stops.length, 1);
    assert.equal(stops[0].date, days[0].date);
    assert.equal(stops[0].count, 2);
  });

  it('includes the latest active day when all activity is clustered at the left edge', () => {
    const days = makeCalendar('2025-04-20', 365, (i) => {
      if (i === 1) return { level: 4, count: 20 };
      if (i === 5) return { level: 1, count: 1 };
      return { level: 0, count: 0 };
    });
    const cells = mars.layout(days);
    const stops = mars.route(cells);
    assertRouteInvariants(stops, cells, days);
    assert.equal(stops.at(-1).date, days[5].date);
    assert.equal(stops.at(-1).count, 1);
  });

  it('handles a single active day at the right edge and a right-edge cluster', () => {
    const singleRight = makeCalendar('2025-04-20', 365, (i) =>
      i === 364 ? { level: 2, count: 4 } : { level: 0, count: 0 }
    );
    const singleCells = mars.layout(singleRight);
    const singleStops = mars.route(singleCells);
    assertRouteInvariants(singleStops, singleCells, singleRight);
    assert.equal(singleStops.length, 1);
    assert.equal(singleStops[0].date, singleRight[364].date);
    assert.equal(singleStops[0].count, 4);

    const clusterRight = makeCalendar('2025-04-20', 365, (i) =>
      i >= 360 ? { level: 3, count: 6 + (i - 360) } : { level: 0, count: 0 }
    );
    const clusterCells = mars.layout(clusterRight);
    const clusterStops = mars.route(clusterCells);
    assertRouteInvariants(clusterStops, clusterCells, clusterRight);
    assert.equal(clusterStops.at(-1).date, clusterRight[364].date);
    assert.equal(clusterStops.at(-1).count, 10);
  });

  it('bounds well-separated multi-peak calendars to at most 5 stops in chronological order', () => {
    const days = makeCalendar('2025-04-20', 371, (i) =>
      i % 30 === 10 ? { level: 4, count: 8 + (i % 13) } : { level: 0, count: 0 }
    );
    const cells = mars.layout(days);
    const stops = mars.route(cells);
    assertRouteInvariants(stops, cells, days);
    assert.ok(stops.length >= 2 && stops.length <= 5);
  });
});

describe('render(days, animated)', () => {
  it('updates both animated and still SVGs when counts change at the exact same levels', () => {
    const base = makeCalendar('2025-04-20', 365, (i) => {
      if (i === 50) return { level: 2, count: 3 };
      if (i === 180) return { level: 2, count: 4 };
      if (i === 350) return { level: 2, count: 5 };
      return { level: 0, count: 0 };
    });
    const higherCountsSameLevels = makeCalendar('2025-04-20', 365, (i) => {
      if (i === 50) return { level: 2, count: 6 };
      if (i === 180) return { level: 2, count: 7 };
      if (i === 350) return { level: 2, count: 9 };
      return { level: 0, count: 0 };
    });
    const singleLatestCountChange = base.map((day, i) =>
      i === 350 ? { ...day, count: 8 } : { ...day }
    );
    const singleEarlierCountChange = base.map((day, i) =>
      i === 50 ? { ...day, count: 7 } : { ...day }
    );

    for (const animated of [true, false]) {
      const svgBase = mars.render(base, animated);
      const svgHigher = mars.render(higherCountsSameLevels, animated);
      const svgLatest = mars.render(singleLatestCountChange, animated);
      const svgEarlier = mars.render(singleEarlierCountChange, animated);

      assertValidStandaloneSvg(svgBase, { animated });
      assertValidStandaloneSvg(svgHigher, { animated });
      assertValidStandaloneSvg(svgLatest, { animated });
      assertValidStandaloneSvg(svgEarlier, { animated });

      assert.ok(
        svgHigher !== svgBase,
        `same-level count changes must update rendered SVG (animated=${animated})`
      );
      assert.ok(
        svgLatest !== svgBase,
        `latest-day same-level count change must update rendered SVG (animated=${animated})`
      );
      assert.ok(
        svgEarlier !== svgBase,
        `earlier-day same-level count change must update rendered SVG (animated=${animated})`
      );
    }
  });

  it('renders clean deterministic SVGs for empty 365-day zero activity data', () => {
    const empty = zeroCalendar('2025-04-20', 365);
    assert.equal(mars.render(empty), mars.render(empty, true));

    for (const animated of [true, false]) {
      const svg = mars.render(empty, animated);
      assertValidStandaloneSvg(svg, { animated });
      assert.equal(mars.render(empty, animated), svg);
    }
  });

  it('renders clean SVGs for left-edge-only, right-edge-only, dense, and leap-year calendars', () => {
    const leftEdgeOnly = makeCalendar('2025-04-20', 365, (i) =>
      i === 0 ? { level: 1, count: 1 } : { level: 0, count: 0 }
    );
    const rightEdgeOnly = makeCalendar('2025-04-20', 365, (i) =>
      i === 364 ? { level: 1, count: 1 } : { level: 0, count: 0 }
    );
    const denseLeap = makeCalendar('2024-01-01', 366, (i) => ({
      level: (i % 4) + 1,
      count: (i % 9) + 1,
    }));

    for (const calendar of [leftEdgeOnly, rightEdgeOnly, denseLeap]) {
      for (const animated of [true, false]) {
        const svg = mars.render(calendar, animated);
        assertValidStandaloneSvg(svg, { animated });
        assert.equal(mars.render(calendar, animated), svg);
      }
    }

    assert.ok(mars.render(leftEdgeOnly, true) !== mars.render(rightEdgeOnly, true));
    assert.ok(mars.render(leftEdgeOnly, false) !== mars.render(rightEdgeOnly, false));
  });
});
