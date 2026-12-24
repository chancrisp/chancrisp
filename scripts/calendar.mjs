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

export async function publicCalendar() {
  const response = await fetch('https://github.com/users/chancrisp/contributions', {
    signal: AbortSignal.timeout(15000),
    headers: {'User-Agent': 'chancrisp-profile-calendar'}
  });
  if (!response.ok) throw new Error('GitHub calendar returned HTTP ' + response.status);
  return parseCalendar(await response.text());
}
