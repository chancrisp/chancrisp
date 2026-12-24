import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseCalendar, parseActivity, publicCalendar } from './calendar.mjs';

const DAY_MS = 86_400_000;

function parseIsoUtc(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function formatIsoUtc(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function addDaysUtc(isoDate, offsetDays) {
  return formatIsoUtc(parseIsoUtc(isoDate) + offsetDays * DAY_MS);
}

function generateDays(startDate, count, levelForIndex = (i) => i % 5) {
  const days = [];
  for (let i = 0; i < count; i += 1) {
    days.push({
      date: addDaysUtc(startDate, i),
      level: levelForIndex(i),
    });
  }
  return days;
}

function deterministicShuffle(items, seed = 0x5eed1234) {
  const copy = [...items];
  let state = seed >>> 0;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function renderDayCell(day, index, options = {}) {
  const {
    levelBeforeDate = false,
    multiline = false,
    omitLevel = false,
    ariaLegendLevel = day.level,
  } = options;

  const dateAttr = `data-date="${day.date}"`;
  const levelAttr = omitLevel ? null : `data-level="${day.level}"`;
  const attrs = [
    `tabindex="${index === 0 ? 0 : -1}"`,
    `data-ix="${Math.floor(index / 7)}"`,
    'aria-selected="false"',
    `aria-describedby="contribution-graph-legend-level-${ariaLegendLevel}"`,
    'style="width: 10px"',
    ...(levelBeforeDate ? [levelAttr, dateAttr] : [dateAttr, levelAttr]),
    `id="contribution-day-component-${index % 7}-${Math.floor(index / 7)}"`,
    'role="gridcell"',
    'data-view-component="true"',
    'class="ContributionCalendar-day"',
  ].filter(Boolean);

  if (multiline) {
    return `<td\n  ${attrs.join('\n  ')}\n></td>`;
  }
  return `<td ${attrs.join(' ')}></td>`;
}

function buildContributionsHtml(days, options = {}) {
  const {
    order = 'github-rows',
    renderCell = (day, index) => renderDayCell(day, index),
  } = options;

  const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  let rowsHtml;

  if (order === 'github-rows') {
    const buckets = Array.from({ length: 7 }, () => []);
    days.forEach((day, index) => {
      const weekday = /^\d{4}-\d{2}-\d{2}$/.test(day.date)
        ? new Date(parseIsoUtc(day.date)).getUTCDay()
        : index % 7;
      buckets[weekday].push(renderCell(day, index));
    });

    rowsHtml = buckets
      .map(
        (cells, weekday) => `
      <tr style="height: 10px">
        <td class="ContributionCalendar-label" style="position: relative">
          <span>${weekdayLabels[weekday]}</span>
        </td>
        <td></td>
        ${cells.join('\n        ')}
        <td></td>
      </tr>`
      )
      .join('\n');
  } else {
    let ordered = days.map((day, index) => ({ day, index }));
    if (order === 'reverse') {
      ordered.reverse();
    } else if (order === 'shuffled') {
      ordered = deterministicShuffle(ordered);
    }

    rowsHtml = `
      <tr>
        <td class="ContributionCalendar-label"><span>All</span></td>
        ${ordered.map(({ day, index }) => renderCell(day, index)).join('\n        ')}
      </tr>`;
  }

  return `
<div class="js-yearly-contributions">
  <h2 class="f4 text-normal mb-2">Contributions in the last year</h2>
  <table role="grid" class="ContributionCalendar-grid">
    <thead>
      <tr style="height: 13px">
        <td style="width: 28px"></td>
        <td class="ContributionCalendar-label" colspan="4"><span>Apr</span></td>
        <td class="ContributionCalendar-label" colspan="4"><span>May</span></td>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <tool-tip for="contribution-day-component-0-0" popover="manual" data-direction="n">No contributions on sample day.</tool-tip>
  <div class="float-right color-fg-muted d-flex flex-items-center">
    <span>Less</span>
    <div id="contribution-graph-legend-level-0" class="ContributionCalendar-day" data-level="0"></div>
    <div id="contribution-graph-legend-level-1" class="ContributionCalendar-day" data-level="1"></div>
    <div id="contribution-graph-legend-level-2" class="ContributionCalendar-day" data-level="2"></div>
    <div id="contribution-graph-legend-level-3" class="ContributionCalendar-day" data-level="3"></div>
    <div id="contribution-graph-legend-level-4" class="ContributionCalendar-day" data-level="4"></div>
    <span>More</span>
  </div>
</div>`;
}

describe('parseCalendar', () => {
  describe('valid GitHub contribution HTML', () => {
    it('extracts a 365-day weekday-interleaved table into a sorted flat array', () => {
      const expected = generateDays('2025-04-20', 365, (i) => (i * 3) % 5);
      const html = buildContributionsHtml(expected, { order: 'github-rows' });

      const actual = parseCalendar(html);

      assert.equal(actual.length, 365);
      assert.deepEqual(actual, expected);
      for (const entry of actual) {
        assert.equal(typeof entry.date, 'string');
        assert.equal(typeof entry.level, 'number');
        assert.equal(Number.isInteger(entry.level), true);
        assert.ok(entry.level >= 0 && entry.level <= 4);
      }
    });

    it('extracts a 366-day leap-year range including Feb 29 and year boundary', () => {
      const expected = generateDays('2024-02-01', 366, (i) => i % 5);
      const html = buildContributionsHtml(expected, { order: 'github-rows' });

      const actual = parseCalendar(html);

      assert.equal(actual.length, 366);
      assert.deepEqual(actual, expected);
      assert.ok(actual.some((entry) => entry.date === '2024-02-29'));
      assert.ok(actual.some((entry) => entry.date === '2024-12-31'));
      assert.ok(actual.some((entry) => entry.date === '2025-01-01'));
    });

    it('extracts a 371-day (53-week) range', () => {
      const expected = generateDays('2025-01-05', 371, (i) => (i + 2) % 5);
      const html = buildContributionsHtml(expected, { order: 'github-rows' });

      const actual = parseCalendar(html);

      assert.equal(actual.length, 371);
      assert.deepEqual(actual, expected);
    });

    it('sorts arbitrarily shuffled and reversed cells into chronological order', () => {
      const expected = generateDays('2025-03-01', 365, (i) => (i * 7) % 5);
      const shuffledHtml = buildContributionsHtml(expected, { order: 'shuffled' });
      const reversedHtml = buildContributionsHtml(expected, { order: 'reverse' });

      assert.deepEqual(parseCalendar(shuffledHtml), expected);
      assert.deepEqual(parseCalendar(reversedHtml), expected);
    });

    it('handles data-level before data-date, multiline tags, and non-matching aria levels', () => {
      const expected = generateDays('2025-05-01', 365, (i) => i % 5);
      const html = buildContributionsHtml(expected, {
        order: 'shuffled',
        renderCell: (day, index) =>
          renderDayCell(day, index, {
            levelBeforeDate: index % 2 === 0,
            multiline: index % 3 === 0,
            ariaLegendLevel: (day.level + 2) % 5,
          }),
      });

      const actual = parseCalendar(html);

      assert.deepEqual(actual, expected);
    });
  });

  describe('empty and truncated inputs', () => {
    it('throws on empty, whitespace-only, or non-string input', () => {
      assert.throws(() => parseCalendar(''));
      assert.throws(() => parseCalendar('   \n\t  '));
      assert.throws(() => parseCalendar(null));
      assert.throws(() => parseCalendar(undefined));
    });

    it('throws when markup has no contribution day cells', () => {
      const html = buildContributionsHtml([], { order: 'chronological' });
      assert.throws(() => parseCalendar(html));
    });

    it('throws on heavily truncated calendars (e.g., 14 days)', () => {
      const days = generateDays('2025-06-01', 14);
      const html = buildContributionsHtml(days, { order: 'github-rows' });
      assert.throws(() => parseCalendar(html));
    });

    it('throws on truncated calendars just below one year (364 days)', () => {
      const days = generateDays('2025-01-01', 364);
      const html = buildContributionsHtml(days, { order: 'github-rows' });
      assert.throws(() => parseCalendar(html));
    });
  });

  describe('invalid dates', () => {
    const malformedDates = [
      '2025/06/15',
      '2025-6-15',
      '06-15-2025',
      '2025-06-15T00:00:00Z',
      'not-a-date',
      '',
      '2025-13-01',
      '2025-00-15',
      '2025-05-00',
      '2025-05-32',
    ];

    for (const badDate of malformedDates) {
      it(`throws on invalid date "${badDate}"`, () => {
        const days = generateDays('2025-01-01', 365);
        days[180] = { ...days[180], date: badDate };
        const html = buildContributionsHtml(days, { order: 'shuffled' });
        assert.throws(() => parseCalendar(html));
      });
    }

    it('throws on non-leap Feb 29 even when JS Date would roll over to March 1', () => {
      const days = generateDays('2024-03-02', 365);
      assert.equal(days[days.length - 1].date, '2025-03-01');
      days[days.length - 1] = { date: '2025-02-29', level: 2 };
      const html = buildContributionsHtml(days, { order: 'shuffled' });
      assert.throws(() => parseCalendar(html));
    });

    it('throws on April 31 even when JS Date would roll over to May 1', () => {
      const days = generateDays('2024-05-02', 365);
      assert.equal(days[days.length - 1].date, '2025-05-01');
      days[days.length - 1] = { date: '2025-04-31', level: 1 };
      const html = buildContributionsHtml(days, { order: 'shuffled' });
      assert.throws(() => parseCalendar(html));
    });
  });

  describe('duplicate dates', () => {
    it('throws when a date is duplicated with the same level', () => {
      const days = generateDays('2025-01-01', 365);
      days.push({ ...days[100] });
      const html = buildContributionsHtml(days, { order: 'shuffled' });
      assert.throws(() => parseCalendar(html));
    });

    it('throws when a date is duplicated with a different level', () => {
      const days = generateDays('2025-01-01', 365);
      days.push({ date: days[200].date, level: (days[200].level + 1) % 5 });
      const html = buildContributionsHtml(days, { order: 'shuffled' });
      assert.throws(() => parseCalendar(html));
    });
  });

  describe('discontinuous ranges', () => {
    it('throws on a single missing day in the middle of a 365-cell calendar', () => {
      const days = generateDays('2025-01-01', 366);
      days.splice(180, 1);
      assert.equal(days.length, 365);
      const html = buildContributionsHtml(days, { order: 'shuffled' });
      assert.throws(() => parseCalendar(html));
    });

    it('throws on a multi-day gap in a 365-cell calendar', () => {
      const days = generateDays('2025-01-01', 372);
      days.splice(120, 7);
      assert.equal(days.length, 365);
      const html = buildContributionsHtml(days, { order: 'shuffled' });
      assert.throws(() => parseCalendar(html));
    });

    it('throws when leap day 2024-02-29 is missing between Feb 28 and Mar 1', () => {
      const days = generateDays('2024-01-01', 366).filter((d) => d.date !== '2024-02-29');
      assert.equal(days.length, 365);
      const html = buildContributionsHtml(days, { order: 'shuffled' });
      assert.throws(() => parseCalendar(html));
    });

    it('throws when a year-boundary day is missing', () => {
      const days = generateDays('2025-06-01', 366).filter((d) => d.date !== '2025-12-31');
      assert.equal(days.length, 365);
      const html = buildContributionsHtml(days, { order: 'shuffled' });
      assert.throws(() => parseCalendar(html));
    });
  });

  describe('unknown or invalid levels', () => {
    const invalidLevels = ['5', '-1', '', '2.5', '1px', 'high', 'NaN'];

    for (const badLevel of invalidLevels) {
      it(`throws on unknown level ${JSON.stringify(badLevel)}`, () => {
        const days = generateDays('2025-01-01', 365);
        days[90] = { ...days[90], level: badLevel };
        const html = buildContributionsHtml(days, { order: 'shuffled' });
        assert.throws(() => parseCalendar(html));
      });
    }

    it('throws on unknown level at range boundary instead of silently dropping the cell', () => {
      const days = generateDays('2025-01-01', 366);
      days[days.length - 1] = { ...days[days.length - 1], level: '5' };
      const html = buildContributionsHtml(days, { order: 'shuffled' });
      assert.throws(() => parseCalendar(html));
    });

    it('throws when a day cell is missing data-level', () => {
      const days = generateDays('2025-01-01', 365);
      const html = buildContributionsHtml(days, {
        order: 'shuffled',
        renderCell: (day, index) =>
          renderDayCell(day, index, { omitLevel: index === 150 }),
      });
      assert.throws(() => parseCalendar(html));
    });
  });
});

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

function tooltipText({ date, count }) {
  const [, month, day] = date.split('-').map(Number);
  const suffix = day >= 11 && day <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] ?? 'th');
  const amount = count === 0 ? 'No' : count.toLocaleString('en-US');
  return `${amount} contribution${count === 1 ? '' : 's'} on ${MONTHS[month - 1]} ${day}${suffix}.`;
}

const COUNTS = [0, 1, 7, 42, 1234];

function activityDays(startDate = '2025-12-21', count = 369) {
  return generateDays(startDate, count).map((day) => ({ ...day, count: COUNTS[day.level] }));
}

// Mirrors the live fragment: each cell is followed by its own tool-tip.
function activityHtml(days, { from = days[0].date, to = days.at(-1).date, total, cell, tip } = {}) {
  const sum = total ?? days.reduce((acc, day) => acc + day.count, 0).toLocaleString('en-US');
  const body = deterministicShuffle(days.map((day, index) => {
    const id = `contribution-day-component-${index % 7}-${Math.floor(index / 7)}`;
    const text = `<tool-tip id="tooltip-${index}" for="${id}" class="sr-only">${tooltipText(day)}</tool-tip>`;
    return (cell?.(renderDayCell(day, index), index) ?? renderDayCell(day, index)) +
      (tip?.(text, index) ?? text);
  })).join('\n');
  return `<h2>\n ${sum}\n contributions\n in the last year</h2>
    <div data-from="${from} 00:00:00 UTC" data-to="${to} 23:59:59 UTC"><table>${body}</table></div>`;
}

describe('parseActivity', () => {
  const days = activityDays();
  const at = (target, change) => (text, index) => (index === target ? change(text) : text);

  it('returns chronological exact counts, including none, one and thousands', () => {
    assert.deepEqual(parseActivity(activityHtml(days)), days);
    assert.deepEqual([...new Set(days.map((day) => day.count))], COUNTS);
  });

  it('leaves parseCalendar level-only for the same markup', () => {
    assert.deepEqual(parseCalendar(activityHtml(days)), days.map(({ date, level }) => ({ date, level })));
  });

  it('accepts a tool-tip whose for attribute comes first', () => {
    const html = activityHtml(days).replace(/<tool-tip (id="[^"]*") (for="[^"]*")/g, '<tool-tip $2 $1');
    assert.deepEqual(parseActivity(html), days);
  });

  const brokenTips = {
    'missing tool-tip': () => '',
    'duplicate tool-tip': (text) => text + text,
    'tool-tip for an unknown day': (text) => text + text.replace(/for="[^"]*"/, 'for="contribution-day-component-9-99"'),
    'unclosed tool-tip': (text) => text.replace('</tool-tip>', ''),
    'empty text': (text) => text.replace(/>[^<]*</, '><'),
    'date of another day': (text) => text.replace(/ on .*?\./, ' on July 4th.'),
    'non-English text': (text) => text.replace(/>[^<]*</, '>7 Beiträge am 23. Dezember.<'),
  };
  for (const [name, change] of Object.entries(brokenTips)) {
    it(`throws on ${name}`, () => {
      assert.throws(() => parseActivity(activityHtml(days, { tip: at(2, change) })), /tool-tip/);
    });
  }

  for (const amount of ['0', '-7', '7.5', '07', '1,23', '12,34', '1,2345', 'Some', '']) {
    it(`throws on malformed count ${JSON.stringify(amount)}`, () => {
      const tip = at(2, (text) => text.replace('>7 ', `>${amount} `));
      assert.throws(() => parseActivity(activityHtml(days, { tip })), /tool-tip/);
    });
  }

  it('throws on wrong plurals', () => {
    for (const [index, from, to] of [[1, 'contribution ', 'contributions '], [2, 'contributions ', 'contribution ']]) {
      const tip = at(index, (text) => text.replace(from, to));
      assert.throws(() => parseActivity(activityHtml(days, { tip })), /tool-tip/);
    }
  });

  it('throws when the count and level disagree about activity', () => {
    for (const [index, count] of [[0, 3], [4, 0]]) {
      const changed = days.map((day, i) => (i === index ? { ...day, count } : day));
      assert.throws(() => parseActivity(activityHtml(changed)), /level/);
    }
  });

  it('throws on missing or duplicate cell ids', () => {
    for (const id of ['', 'id="contribution-day-component-0-0"']) {
      const cell = at(8, (text) => text.replace(/\bid="[^"]*"/, id));
      assert.throws(() => parseActivity(activityHtml(days, { cell })), /id/);
    }
  });

  it('throws on a missing day', () => {
    assert.throws(() => parseActivity(activityHtml(days.toSpliced(100, 1))), /Missing or duplicate/);
  });
});

describe('publicCalendar', () => {
  const days = activityDays();
  const load = (t, html, { now = '2026-12-24T17:00:00Z', status = 200 } = {}) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(now) });
    const fetched = t.mock.method(globalThis, 'fetch', async () => new Response(html, { status }));
    return { fetched, result: publicCalendar() };
  };

  it('requests the public English page without credentials and returns counts', async (t) => {
    const { fetched, result } = load(t, activityHtml(days));
    assert.deepEqual(await result, days);
    const [url, options] = fetched.mock.calls[0].arguments;
    assert.equal(url, 'https://github.com/users/chancrisp/contributions');
    assert.match(options.headers['Accept-Language'], /^en/);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    assert.ok(!Object.keys(options.headers).some((name) => /^(authorization|cookie)$/i.test(name)));
  });

  for (const n of [0,1]) {
    it(`accepts a formatted calendar with a yearly total of ${n}`, async t => {
      const input = days.map(({date},i)=>({date,level:i===0?n:0,count:i===0?n:0}));
      const html = activityHtml(input)
        .replaceAll('"', "'").replaceAll(' on ', '\n on  ')
        .replace('contributions\n in', n===1 ? 'contribution\n in' : 'contributions\n in');
      assert.deepEqual(await load(t,html).result,input);
    });
  }

  it('accepts a page generated just before UTC midnight', async (t) => {
    assert.equal((await load(t, activityHtml(days), { now: '2026-12-25T00:05:00Z' }).result).length, 369);
  });

  const rejected = {
    'a missing leading day': [activityHtml(days.slice(1), { from: days[0].date }), /range/],
    'a missing trailing day': [activityHtml(days.slice(0, -1), { to: days.at(-1).date }), /range/],
    'no declared range': [activityHtml(days).replace(/data-(from|to)="[^"]*"/g, ''), /range/],
    'a total that differs from the days': [activityHtml(days, { total: '1,813' }), /total/],
    'no yearly total': [activityHtml(days).replace(/<h2>[^]*<\/h2>/, ''), /total/],
  };
  for (const [name, [html, error]] of Object.entries(rejected)) {
    it(`rejects ${name}`, (t) => assert.rejects(load(t, html).result, error));
  }

  it('rejects stale and future pages', async (t) => {
    await assert.rejects(load(t, activityHtml(days), { now: '2026-12-26T00:00:00Z' }).result, /stale/);
    t.mock.timers.reset();
    await assert.rejects(load(t, activityHtml(days), { now: '2026-12-22T23:00:00Z' }).result, /stale/);
  });

  it('rejects HTTP errors', (t) => assert.rejects(load(t, 'busy', { status: 429 }).result, /HTTP 429/));
});
