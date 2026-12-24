// Use exactly the activity visible to signed-out visitors. No tokens or repository names.
export function parseCalendar(html) {
  const days = [];
  for (const [cell] of html.matchAll(/<td\b[^>]*>/gi)) {
    if (!/\bdata-date\s*=/i.test(cell)) continue;
    const date = /\bdata-date\s*=\s*["'](\d{4}-\d\d-\d\d)["']/i.exec(cell)?.[1];
    const value = /\bdata-level\s*=\s*["']([0-4])["']/i.exec(cell)?.[1];
    if (!date || !value || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date) {
      throw new Error('Invalid day in the public contribution calendar');
    }
    days.push({date, level: Number(value)});
  }
  if (days.length < 365 || days.length > 371) {
    throw new Error('Expected a full year of contributions');
  }
  days.sort((a,b) => a.date.localeCompare(b.date));
  for (let i = 1; i < days.length; i++) {
    if (Date.parse(days[i].date) - Date.parse(days[i-1].date) !== 86400000) {
      throw new Error('Missing or duplicate calendar day');
    }
  }
  return days;
}

const attribute = (tag, name) =>
  new RegExp('\\s' + name + '\\s*=\\s*["\']([^"\']*)["\']', 'i').exec(tag)?.[1];

const readCount = text => text === 'No' ? 0 : Number(text.replaceAll(',', ''));

// Each day's count is published only as the text of the tool-tip that points at its cell.
export function parseActivity(html) {
  const days = parseCalendar(html);
  const ids = new Map();
  for (const [cell] of html.matchAll(/<td\b[^>]*>/gi)) {
    const date = attribute(cell, 'data-date');
    if (!date) continue;
    const id = attribute(cell, 'id');
    if (!id || ids.has(id)) throw new Error('Missing or duplicate calendar day id');
    ids.set(id, date);
  }

  const counts = new Map();
  for (const [, tag, text] of html.matchAll(/<tool-tip\b([^>]*)>([^<]*)<\/tool-tip>/gi)) {
    const id = attribute(tag, 'for');
    if (!ids.has(id)) {
      if (id?.startsWith('contribution-day-')) throw new Error('Contribution tool-tip without a day');
      continue;
    }
    const date = ids.get(id);
    const normalized = text.trim().replace(/\s+/g, ' ');
    const match = /^(?:(No|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+) contributions|(1) contribution) on ([A-Z][a-z]+ \d{1,2})(?:st|nd|rd|th)\.$/.exec(normalized);
    const label = new Date(date).toLocaleDateString('en-US', {month: 'long', day: 'numeric', timeZone: 'UTC'});
    if (!match || match[1] === '1' || match[3] !== label || counts.has(date)) {
      throw new Error('Malformed, mismatched or duplicate tool-tip for ' + date);
    }
    counts.set(date, readCount(match[1] ?? match[2]));
  }

  return days.map(({date, level}) => {
    const count = counts.get(date);
    if (count === undefined) throw new Error('Missing tool-tip for ' + date);
    if ((count === 0) !== (level === 0)) throw new Error('Count and level disagree for ' + date);
    return {date, level, count};
  });
}

export async function publicCalendar() {
  const response = await fetch('https://github.com/users/chancrisp/contributions', {
    signal: AbortSignal.timeout(15000),
    credentials: 'omit',
    redirect: 'error',
    headers: {'User-Agent': 'chancrisp-profile-calendar', 'Accept-Language': 'en-US,en'}
  });
  if (!response.ok) throw new Error('GitHub calendar returned HTTP ' + response.status);
  const html = await response.text();
  const days = parseActivity(html);

  // The page states its own range and total, which expose days lost from either end.
  const from = attribute(html, 'data-from')?.split(' ')[0];
  const to = attribute(html, 'data-to')?.split(' ')[0];
  if (days[0].date !== from || days.at(-1).date !== to) {
    throw new Error('Calendar days do not match the published range');
  }
  // One day of slack covers a request that crosses midnight UTC.
  const today = new Date().toISOString().slice(0, 10);
  if (Math.abs(Date.parse(today) - Date.parse(to)) > 86400000) {
    throw new Error('Calendar is stale: it ends on ' + to);
  }
  const total = /\b(No|\d[\d,]*)\s+contributions?\s+in the last year/.exec(html)?.[1];
  if (!total || readCount(total) !== days.reduce((sum, day) => sum + day.count, 0)) {
    throw new Error('Daily counts do not match the published total');
  }
  return days;
}
