import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {buildActivity, eventTitle} from './activity.mjs';

const year = (n = 368, end = '2026-12-24') => Array.from({length: n}, (_, i) => ({
  date: new Date(Date.parse(end) - (n-1-i)*86400000).toISOString().slice(0, 10),
  level: i%5, count: (i%5)*3
}));
const sha = n => n.toString(16).padStart(40, '0');
const commit = (repo, n, at, message = 'Add weapon tuning') => ({
  sha: sha(n), html_url: `https://github.com/chancrisp/${repo}/commit/${sha(n)}`,
  author: {login: 'someone'},
  commit: {message, author: {name: 'Private Person', email: 'person@example.com', date: at}}
});
const release = (repo, tag, at, extra = {}) => ({
  tag_name: tag, name: null, draft: false, published_at: at, body: 'Private notes',
  html_url: `https://github.com/chancrisp/${repo}/releases/tag/${tag}`, ...extra
});

// data maps "kiln/commits" and similar to all rows, or to a function that returns a Response.
function stub(t, data = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    calls.push({url, options});
    const rows = data[url.pathname.replace('/repos/chancrisp/', '')] ?? [];
    if (typeof rows === 'function') return rows(url);
    const n = Number(url.searchParams.get('page') ?? 1);
    return Response.json(rows.slice((n-1)*100, n*100));
  });
  return calls;
}

test('returns the exact contract, newest first and inside the window', async t => {
  const calls = stub(t, {
    'kiln/commits': [
      commit('kiln', 1, '2026-12-20T08:00:00Z'), commit('kiln', 2, '2026-12-22T09:00:00Z'),
      commit('kiln', 3, '2026-12-25T00:00:00Z'), commit('kiln', 4, '2020-01-01T00:00:00Z')
    ],
    'kiln/releases': [
      release('kiln', 'v0.2.0', '2026-12-22T10:00:00Z', {name: 'Kiln 0.2.0'}),
      release('kiln', 'v9.9.9', null, {draft: true})
    ]
  });
  const days = year();
  const result = await buildActivity(days.map(day => ({...day, extra: 'dropped'})));
  assert.deepEqual(Object.keys(result), ['version', 'generatedAt', 'days', 'projects']);
  assert.equal(result.version, 1);
  assert.equal(new Date(result.generatedAt).toISOString(), result.generatedAt);
  assert.deepEqual(result.days, days);
  assert.deepEqual(result.projects, {kiln: [
    {date: '2026-12-22', kind: 'release', title: 'Kiln 0.2.0',
      url: 'https://github.com/chancrisp/kiln/releases/tag/v0.2.0'},
    {date: '2026-12-22', kind: 'commit', title: 'Add weapon tuning',
      url: 'https://github.com/chancrisp/kiln/commit/' + sha(2)},
    {date: '2026-12-20', kind: 'commit', title: 'Add weapon tuning',
      url: 'https://github.com/chancrisp/kiln/commit/' + sha(1)}
  ], riftborn: []});
  assert.doesNotMatch(JSON.stringify(result), /Private|example\.com|someone/);
  for (const {url, options} of calls) {
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.redirect, 'error');
  }
});

test('pagination is bounded and repeated commits collapse', async t => {
  const rows = Array.from({length: 900}, (_, i) => commit('riftborn', i, '2026-12-01T00:00:00Z'));
  rows[100] = rows[99];
  const calls = stub(t, {'riftborn/commits': rows});
  const {projects} = await buildActivity(year());
  assert.equal(projects.riftborn.length, 399);
  assert.equal(calls.length, 7);
});

test('any failed or malformed response rejects the whole feed', async t => {
  const good = commit('kiln', 1, '2026-12-20T08:00:00Z');
  const tagged = release('kiln', 'v1.0', '2026-12-20T08:00:00Z');
  const cases = {
    network: ['kiln/commits', () => { throw new TypeError('fetch failed'); }],
    limited: ['riftborn/commits', () => Response.json({message: 'rate limit'}, {status: 403})],
    missing: ['riftborn/releases', () => Response.json({message: 'Not Found'}, {status: 404})],
    text: ['kiln/commits', () => new Response('<html>')],
    object: ['kiln/releases', () => Response.json({})],
    empty: ['kiln/commits', [null]],
    sha: ['kiln/commits', [{...good, sha: 'abc'}]],
    link: ['kiln/commits', [{...good, html_url: 'https://example.com/'}]],
    otherRepo: ['kiln/commits', [commit('secret', 1, '2026-12-20T08:00:00Z')]],
    message: ['kiln/commits', [{...good, commit: {author: good.commit.author}}]],
    date: ['kiln/commits', [commit('kiln', 1, '2026-02-30T08:00:00Z')]],
    releaseDate: ['kiln/releases', [{...tagged, published_at: null}]],
    releaseLink: ['kiln/releases', [{...tagged, html_url: tagged.html_url + '?x'}]],
    draft: ['kiln/releases', [{...tagged, draft: undefined}]]
  };
  for (const [name, [path, rows]] of Object.entries(cases)) {
    await t.test(name, async t => {
      stub(t, {[path]: rows});
      await assert.rejects(buildActivity(year()));
    });
  }
});

test('invalid calendars are rejected before any request', async t => {
  const calls = stub(t);
  const broken = edit => { const days = year(); edit(days); return days; };
  for (const days of [undefined, [], year(364), year(372), broken(d => d.splice(5, 1)),
    broken(d => { d[3].level = 5; }), broken(d => { d[3].count = -1; }),
    broken(d => { d[3].count = 0; }), broken(d => { d[3] = null; })]) {
    await assert.rejects(buildActivity(days));
  }
  assert.equal(calls.length, 0);
});

test('titles are short, plain and withhold technical or attribution text', () => {
  assert.equal(eventTitle('Live: Riftborn 2.6.0 The Armory (build 0d27a4d246); Discord posts'),
    'Riftborn 2.6.0 The Armory');
  assert.equal(eventTitle('Preview v2-4-0-cards:   luck tag\tfrom run start\n\nBody'), 'Luck tag from run start');
  for (const text of ['', 'Merge branch \'main\'', 'Rotate the API token', 'Ops: attach a domain',
    'Mail person@example.com', 'Restore build 0d27a4d246', 'Review fixes from Claude', 'Fix scripts/a.mjs',
    'Cut off (branch v3']) {
    assert.equal(eventTitle(text), 'Project update', text);
  }
  assert.equal(eventTitle('Live: Riftborn 2.5.3 Small Fixes, the release candidate tested on dev (build f4e37ffb70), byte for byte'),
    'Riftborn 2.5.3 Small Fixes');
  assert.equal(eventTitle('Add wide terrain '.repeat(20)), 'Project update');
  assert.equal(eventTitle('Add wide terrain and hills, ' + 'more hills '.repeat(20)), 'Add wide terrain and hills');
});

// Runs the real command with a stubbed network, in a scratch directory.
async function command(directory, failing = false) {
  const today = new Date().toISOString().slice(0, 10);
  const days = year(368, today);
  const label = date => new Date(date).toLocaleDateString('en-US', {month: 'long', day: 'numeric', timeZone: 'UTC'});
  const html = `<div data-from="${days[0].date} 00:00:00 UTC" data-to="${today} 23:59:59 UTC">` +
    `${days.reduce((sum, day) => sum + day.count, 0)} contributions in the last year` +
    days.map(({date, level, count}, i) => `<td data-date="${date}" id="contribution-day-${i}" data-level="${level}"></td>` +
      `<tool-tip for="contribution-day-${i}">${count || 'No'} contributions on ${label(date)}th.</tool-tip>`).join('');
  const preload = `globalThis.fetch = async url => String(url).startsWith('https://github.com/')
    ? new Response(${JSON.stringify(html)}) : Response.json([], {status: ${failing ? 403 : 200}});`;
  const file = join(directory, 'preload.mjs');
  await writeFile(file, preload);
  return spawnSync(process.execPath, ['--import', pathToFileURL(file).href, fileURLToPath(new URL('mars.mjs', import.meta.url)), '--pages'],
  {cwd: directory, encoding: 'utf8'});
}

test('--pages keeps the calendar available when GitHub rate limits public activity', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mars-offline-'));
  const output = join(directory, 'public');
  await mkdir(output);
  const limited = await command(directory, true);
  assert.equal(limited.status, 0, limited.stderr);
  assert.match(limited.stderr, /calendar only/);
  const feed = JSON.parse(await readFile(join(output, 'activity.json'), 'utf8'));
  assert.equal(feed.calendarOnly, true);
  assert.deepEqual(feed.projects, {kiln:[],riftborn:[]});
  assert.ok(feed.days.length >= 365);
  assert.deepEqual((await readdir(output)).sort(), ['activity.json', 'mars-still.svg', 'mars.svg']);
});

test('--pages writes all three files to an empty directory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mars-pages-'));
  const output = join(directory, 'public');
  assert.equal((await command(directory)).status, 1, 'public must already exist');
  await mkdir(output);
  const run = await command(directory);
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual((await readdir(output)).sort(), ['activity.json', 'mars-still.svg', 'mars.svg']);
  const text = await readFile(join(output, 'activity.json'), 'utf8');
  const feed = JSON.parse(text);
  const svg = await readFile(join(output, 'mars.svg'), 'utf8');
  assert.ok(svg.includes(`${feed.days[0].date} through ${feed.days.at(-1).date}`));
  assert.equal((await command(directory)).status, 1);
  assert.equal(await readFile(join(output, 'activity.json'), 'utf8'), text);
});

test('--pages refuses a directory that holds anything else', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mars-pages-'));
  await mkdir(join(directory, 'public'));
  await writeFile(join(directory, 'public', 'other.txt'), 'keep');
  const run = await command(directory);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /must be empty/);
  assert.deepEqual(await readdir(join(directory, 'public')), ['other.txt']);
});
