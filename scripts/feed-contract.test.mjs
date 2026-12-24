import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildActivity } from './activity.mjs';

const DAY_MS = 86_400_000;
const UTC_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const REPOS = ['kiln', 'riftborn'];

function addDaysUtc(startIso, offsetDays) {
  const [y, m, d] = startIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

function makeDays(startIso = '2025-12-25', length = 365, spec = (i) => {
  const level = i % 5;
  return { level, count: level === 0 ? 0 : level * 3 };
}) {
  return Array.from({ length }, (_, i) => {
    const date = addDaysUtc(startIso, i);
    const { level, count } = spec(i, date);
    return { date, level, count };
  });
}

function shaFrom(seed) {
  return seed.toString(16).padStart(40, 'a').slice(-40);
}

function makeCommit(repo, { sha, date, message, author = 'Chandler Crisp', email = 'private@example.invalid' }) {
  return {
    sha,
    html_url: `https://github.com/chancrisp/${repo}/commit/${sha}`,
    commit: {
      message,
      author: { name: author, email, date },
      committer: { name: author, email, date },
    },
    author: { login: 'chancrisp' },
    parents: [{ sha: shaFrom(0) }],
  };
}

function makeRelease(repo, { id = 1, tag, name, publishedAt, draft = false, prerelease = false }) {
  return {
    id,
    tag_name: tag,
    name,
    draft,
    prerelease,
    created_at: publishedAt,
    published_at: publishedAt,
    html_url: `https://github.com/chancrisp/${repo}/releases/tag/${encodeURIComponent(tag)}`,
    body: 'Internal release notes should never appear in the summary feed.',
  };
}

function isValidCalendarDate(date) {
  if (typeof date !== 'string' || !DATE_RE.test(date)) return false;
  const ms = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
}

function assertFeedContract(feed, expectedDays) {
  assert.equal(typeof feed, 'object');
  assert.ok(feed !== null);
  assert.deepEqual(Object.keys(feed).sort(), ['days', 'generatedAt', 'projects', 'version']);
  assert.equal(feed.version, 1);
  assert.equal(typeof feed.generatedAt, 'string');
  assert.match(feed.generatedAt, UTC_ISO_RE);
  assert.equal(new Date(feed.generatedAt).toISOString(), feed.generatedAt);

  assert.ok(Array.isArray(feed.days));
  assert.deepEqual(feed.days, expectedDays);
  for (let i = 0; i < feed.days.length; i += 1) {
    const day = feed.days[i];
    assert.deepEqual(Object.keys(day).sort(), ['count', 'date', 'level']);
    assert.ok(isValidCalendarDate(day.date), `invalid day date: ${day.date}`);
    assert.ok(Number.isInteger(day.level) && day.level >= 0 && day.level <= 4);
    assert.ok(Number.isSafeInteger(day.count) && day.count >= 0);
    assert.equal(day.count === 0, day.level === 0);
    if (i > 0) {
      assert.equal(Date.parse(day.date) - Date.parse(feed.days[i - 1].date), DAY_MS);
    }
  }

  const firstDate = feed.days[0].date;
  const lastDate = feed.days.at(-1).date;

  assert.equal(typeof feed.projects, 'object');
  assert.ok(feed.projects !== null);
  assert.deepEqual(Object.keys(feed.projects).sort(), REPOS);

  for (const repo of REPOS) {
    const events = feed.projects[repo];
    assert.ok(Array.isArray(events), `projects.${repo} must be an array`);
    const seenUrls = new Set();
    const commitUrlRe = new RegExp(`^https://github\\.com/chancrisp/${repo}/commit/[0-9a-f]{40}$`);
    const releaseUrlRe = new RegExp(`^https://github\\.com/chancrisp/${repo}/releases/tag/[^\\s?#]+$`);

    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      assert.deepEqual(Object.keys(ev).sort(), ['date', 'kind', 'title', 'url']);
      assert.ok(isValidCalendarDate(ev.date), `invalid event date: ${ev.date}`);
      assert.ok(ev.date >= firstDate && ev.date <= lastDate, `event date ${ev.date} outside calendar window`);
      assert.ok(ev.kind === 'commit' || ev.kind === 'release', `unexpected kind: ${ev.kind}`);
      assert.equal(typeof ev.title, 'string');
      assert.ok(ev.title.length > 0 && ev.title === ev.title.trim(), 'title must be non-empty and trimmed');
      assert.doesNotMatch(ev.title, /[\r\n\t\x00-\x1f]/, 'title must be single-line clean text');
      assert.match(ev.url, ev.kind === 'commit' ? commitUrlRe : releaseUrlRe);
      assert.equal(seenUrls.has(ev.url), false, `duplicate event url: ${ev.url}`);
      seenUrls.add(ev.url);
      if (i > 0) {
        assert.ok(events[i - 1].date >= ev.date, `${repo} events must be ordered newest first`);
      }
    }
  }

  const serialized = JSON.stringify(feed);
  assert.deepEqual(JSON.parse(serialized), feed);
  assert.doesNotMatch(serialized, /private@example\.invalid|Internal release notes|file:\/\/\/|[A-Za-z]:\\/);
}

function mockGitHubRest(t, handler, { now = '2026-12-24T18:00:00.000Z' } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date'], now: new Date(now) });
  t.mock.restoreAll();
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, init = {}) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(rawUrl);
    assert.equal(url.origin, 'https://api.github.com', `unexpected fetch origin: ${url.origin}`);
    const match = /^\/repos\/chancrisp\/(kiln|riftborn)\/(commits|releases)$/.exec(url.pathname);
    assert.ok(match, `unexpected GitHub REST endpoint: ${url.pathname}`);

    const headers = new Headers(init.headers);
    assert.equal(headers.has('authorization'), false, 'must not send Authorization header');
    assert.equal(headers.has('cookie'), false, 'must not send Cookie header');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal instanceof AbortSignal);

    const req = {
      repo: match[1],
      resource: match[2],
      page: Number(url.searchParams.get('page') || 1),
      url,
      init,
    };
    calls.push(req);

    const reply = await handler(req);
    const status = reply?.status ?? 200;
    const body = reply?.body ?? reply ?? [];
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  });
  return calls;
}

describe('buildActivity(days) feed contract', () => {
  it('produces a valid v1 feed with newest-first canonical events and preserves input days', async (t) => {
    const days = makeDays('2025-12-25', 365);
    const snapshot = structuredClone(days);

    const kilnCommitOld = makeCommit('kiln', {
      sha: shaFrom(1),
      date: '2026-06-10T14:20:00Z',
      message: 'Preserve color profile when resizing\n\nSecond paragraph body with private@example.invalid',
    });
    const kilnReleaseMid = makeRelease('kiln', {
      id: 10,
      tag: 'v2.1.0',
      name: 'Kiln 2.1.0',
      publishedAt: '2026-09-15T12:00:00Z',
    });
    const kilnCommitNew = makeCommit('kiln', {
      sha: shaFrom(2),
      date: '2026-12-20T09:05:00Z',
      message: 'Keep source photo intact when trimming borders',
    });
    const kilnDraft = makeRelease('kiln', {
      id: 11,
      tag: 'v2.2.0-draft',
      name: 'Unpublished draft',
      publishedAt: '2026-12-23T00:00:00Z',
      draft: true,
    });
    const kilnTooOld = makeRelease('kiln', {
      id: 12,
      tag: 'v1.0.0',
      name: 'Kiln 1.0.0',
      publishedAt: '2025-12-24T23:59:59Z',
    });

    const riftbornCommit = makeCommit('riftborn', {
      sha: shaFrom(3),
      date: '2026-11-02T20:15:00Z',
      message: 'Match enemy pathfinding to shared height grid',
    });
    const riftbornRelease = makeRelease('riftborn', {
      id: 20,
      tag: 'v3.0.0',
      name: 'Riftborn 3.0',
      publishedAt: '2026-12-01T16:00:00Z',
    });

    const calls = mockGitHubRest(t, ({ repo, resource }) => {
      if (repo === 'kiln' && resource === 'commits') return [kilnCommitOld, kilnCommitNew];
      if (repo === 'kiln' && resource === 'releases') return [kilnTooOld, kilnDraft, kilnReleaseMid];
      if (repo === 'riftborn' && resource === 'commits') return [riftbornCommit];
      if (repo === 'riftborn' && resource === 'releases') return [riftbornRelease];
      return [];
    }, { now: '2026-12-24T18:30:00.000Z' });

    const feed = await buildActivity(days);

    assert.deepEqual(days, snapshot, 'buildActivity must not mutate input days');
    assert.equal(feed.generatedAt, '2026-12-24T18:30:00.000Z');
    assertFeedContract(feed, days);

    assert.deepEqual(
      feed.projects.kiln.map(({ date, kind, url }) => ({ date, kind, url })),
      [
        { date: '2026-12-20', kind: 'commit', url: kilnCommitNew.html_url },
        { date: '2026-09-15', kind: 'release', url: kilnReleaseMid.html_url },
        { date: '2026-06-10', kind: 'commit', url: kilnCommitOld.html_url },
      ],
    );
    assert.deepEqual(
      feed.projects.riftborn.map(({ date, kind, url }) => ({ date, kind, url })),
      [
        { date: '2026-12-01', kind: 'release', url: riftbornRelease.html_url },
        { date: '2026-11-02', kind: 'commit', url: riftbornCommit.html_url },
      ],
    );
    assert.equal(calls.length, 4);
  });

  it('paginates commits, deduplicates overlapping pages, and orders same-day events newest first', async (t) => {
    const days = makeDays('2025-12-25', 365);
    const page1 = Array.from({ length: 100 }, (_, i) => makeCommit('kiln', {
      sha: shaFrom(1000 + i),
      date: `2026-10-01T${String(Math.floor((99 - i) / 60)).padStart(2, '0')}:${String((99 - i) % 60).padStart(2, '0')}:00Z`,
      message: `Refine encoder preset ${i + 1}`,
    }));
    const duplicate = page1[99];
    const earlier = makeCommit('kiln', {
      sha: shaFrom(2000),
      date: '2026-09-30T23:00:00Z',
      message: 'Add radial menu cancel zone',
    });
    const sameDayRelease = makeRelease('kiln', {
      id: 30,
      tag: 'v2.3.0',
      name: 'Kiln 2.3.0',
      publishedAt: '2026-10-01T12:00:00Z',
    });

    const calls = mockGitHubRest(t, ({ repo, resource, page }) => {
      if (repo === 'kiln' && resource === 'commits') return page === 1 ? page1 : [duplicate, earlier];
      if (repo === 'kiln' && resource === 'releases') return [sameDayRelease];
      return [];
    });

    const feed = await buildActivity(days);
    assertFeedContract(feed, days);
    assert.equal(feed.projects.kiln.length, 102);
    assert.equal(feed.projects.kiln[0].kind, 'release');
    assert.equal(feed.projects.kiln[0].url, sameDayRelease.html_url);
    assert.equal(feed.projects.kiln.at(-1).url, earlier.html_url);
    assert.equal(calls.filter((c) => c.repo === 'kiln' && c.resource === 'commits').length, 2);
  });

  it('handles empty project feeds and a zero-activity 366-day leap-year calendar', async (t) => {
    const leapDays = makeDays('2024-01-01', 366, () => ({ level: 0, count: 0 }));
    mockGitHubRest(t, () => []);

    const feed = await buildActivity(leapDays);
    assertFeedContract(feed, leapDays);
    assert.deepEqual(feed.projects, { kiln: [], riftborn: [] });
  });

  it('rejects non-canonical or cross-repo commit and release URLs', async (t) => {
    const days = makeDays('2025-12-25', 365);
    const badCommitUrls = [
      `http://github.com/chancrisp/kiln/commit/${shaFrom(5)}`,
      `https://api.github.com/repos/chancrisp/kiln/commits/${shaFrom(5)}`,
      `https://github.com/chancrisp/riftborn/commit/${shaFrom(5)}`,
      'javascript:alert(1)',
    ];

    for (const badUrl of badCommitUrls) {
      mockGitHubRest(t, ({ repo, resource }) => {
        if (repo === 'kiln' && resource === 'commits') {
          return [{ ...makeCommit('kiln', { sha: shaFrom(5), date: '2026-08-01T10:00:00Z', message: 'Fix layout' }), html_url: badUrl }];
        }
        return [];
      });
      await assert.rejects(() => buildActivity(days), /Malformed kiln commit/);
    }

    const badReleaseUrls = [
      'https://github.com/chancrisp/kiln/releases/tag/v2.0.0?ref=bad',
      'https://github.com/chancrisp/kiln/releases/tag/v9.9.9',
      'https://evil.example/chancrisp/kiln/releases/tag/v2.0.0',
    ];

    for (const badUrl of badReleaseUrls) {
      mockGitHubRest(t, ({ repo, resource }) => {
        if (repo === 'kiln' && resource === 'releases') {
          return [{ ...makeRelease('kiln', { tag: 'v2.0.0', name: 'Kiln 2.0.0', publishedAt: '2026-08-01T10:00:00Z' }), html_url: badUrl }];
        }
        return [];
      });
      await assert.rejects(() => buildActivity(days), /Malformed kiln release/);
    }
  });

  it('rejects invalid calendar inputs and upstream HTTP or payload failures', async (t) => {
    const days = makeDays('2025-12-25', 365);

    mockGitHubRest(t, () => []);
    await assert.rejects(() => buildActivity(days.slice(0, 364)), /full year/);
    await assert.rejects(() => buildActivity(days.with(10, { ...days[10], level: 5 })), /Invalid calendar day/);
    await assert.rejects(() => buildActivity(days.with(10, { date: days[10].date, level: 0, count: 3 })), /Invalid calendar day/);

    mockGitHubRest(t, ({ repo, resource }) => (
      repo === 'riftborn' && resource === 'releases'
        ? { status: 403, body: { message: 'API rate limit exceeded' } }
        : []
    ));
    await assert.rejects(() => buildActivity(days), /HTTP 403/);

    mockGitHubRest(t, ({ repo, resource }) => (
      repo === 'kiln' && resource === 'commits'
        ? { status: 200, body: { unexpected: true } }
        : []
    ));
    await assert.rejects(() => buildActivity(days), /Malformed kiln activity response/);
  });
});
