// Public commits and releases for the calendar window. Signed-out requests only: no tokens,
// and no author names, emails or commit bodies in the output.
const projects = {kiln: 'Kiln', riftborn: 'Riftborn'};
const pageSize = 100, maxPages = 4, maxTitle = 80;
const fallback = 'Project update';

// Subjects about tooling, hosting, accounts or security become the fallback title.
const withheld = new RegExp([
  String.raw`[@\\/<>{}\[\]=_\x60$|~]|https?:|\.(?:com|us|io|dev|js|mjs|ts|py|json|ya?ml|sh|exe|dll)\b`,
  String.raw`\b(?=[a-f]*\d)[0-9a-f]{7,}\b`, // Hashes and build numbers
  String.raw`\b(?:codex|chatgpt|gpt|openai|anthropic|claude|fable|opus|sonnet|haiku|gemini|copilot|cursor ai|ai|llm)\b`,
  String.raw`\b(?:co-authored|generated (?:with|by)|assisted by|agents?)\b`,
  String.raw`\b(?:secur\w*|vulnerab\w*|exploit\w*|secrets?|tokens?|passwords?|credentials?|auth\w*|oauth|sessions?|admin|keys?|signing|unsigned|private|privacy|accounts?|sign-(?:in|up)s?|owner)\b`,
  String.raw`\b(?:api|csp|hsts|dns|domains?|ci|runners?|workers?|workflow files?|workflows|webhooks?|servers?|sockets?|websocket|relay|cloudflare|wrangler|d1|drizzle|database|migrations?|tables?|hosting|deploy\w*|beacon|yaml|ops|tooling|launched)\b`,
  String.raw`\b(?:tests?:|test isolation|regression|read\s?me|docs?|document(?:ed|s)?|discord|inbox|stats page|statistics|analytics|visit-counter|hand-?off|cutover|go-live|site source|protocol|prototype|parser|csv|preloads?|geometry|process id|automation|stress|linguist|size budget|notices|source zip|checkout|restaged|comment|(?:dev|developer) (?:menu|mode)|debug|run log|ui review|lgpl|links?)(?!\w)`,
  String.raw`\bv\d+(?:-\w+)+|\bF\d+\b|\bcooproom\b`, // Preview names and review codes
  String.raw`\b(?:merge|branch|cherry-pick|rebase|fixup|squash|revert|wip|chore)\b`
].join('|'), 'i');

function clean(text) {
  return text.normalize('NFKC').split(/[\r\n]/)[0]
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function eventTitle(text, blank = fallback) {
  let title = clean(text)
    .replace(/^(?:(?:live|dev|update|previews?(?: v[\w-]+)?)\s*:\s*)+/i, '')
    .replace(/\s*\([^()]*\)/g, '')      // Build numbers, branches and other asides
    .split(/;|\.\s/)[0]
    .replace(/,? (?:the release candidate tested on dev|(?:and|with) its discord\b).*$/i, '')
    .replace(/[\s.,:-]+$/, '').trim();
  // An unmatched bracket means the aside was cut off in the subject itself.
  if (!/[a-z]{3}/i.test(title) || /[()]/.test(title) || withheld.test(title)) return blank;
  if (title.length > maxTitle) {
    // Keep whole clauses. A sentence cut in the middle can change its meaning.
    const end = title.lastIndexOf(',', maxTitle);
    if (end < 20) return blank;
    title = title.slice(0, end);
  }
  return title[0].toUpperCase() + title.slice(1);
}

function timestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value) ||
      !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 19) !== value.slice(0, 19)) {
    throw new Error('Invalid timestamp in the public activity response');
  }
  return value;
}

function checkDays(days) {
  if (!Array.isArray(days) || days.length < 365 || days.length > 371) {
    throw new Error('Expected a full year of calendar days');
  }
  return days.map((day, i) => {
    const {date, level, count} = day ?? {};
    if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date) ||
        timestamp(date + 'T00:00:00Z').slice(0, 10) !== date ||
        (i && Date.parse(date) - Date.parse(days[i-1].date) !== 86400000) ||
        !Number.isInteger(level) || level < 0 || level > 4 ||
        !Number.isSafeInteger(count) || count < 0 || (count === 0) !== (level === 0)) {
      throw new Error('Invalid calendar day');
    }
    return {date, level, count};
  });
}

export class ActivityUnavailable extends Error {}

async function page(repo, path) {
  const response = await fetch(`https://api.github.com/repos/chancrisp/${repo}/${path}`, {
    signal: AbortSignal.timeout(15000),
    credentials: 'omit',
    redirect: 'error',
    headers: {
      'User-Agent': 'chancrisp-profile-calendar',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }
  }).catch(() => { throw new ActivityUnavailable('Cannot reach the public activity API'); });
  if ([403, 429].includes(response.status) || response.status >= 500)
    throw new ActivityUnavailable(`GitHub ${repo} activity returned HTTP ${response.status}`);
  if (!response.ok) throw new Error(`GitHub ${repo} activity returned HTTP ${response.status}`);
  const items = await response.json();
  if (!Array.isArray(items) || items.length > pageSize) {
    throw new Error(`Malformed ${repo} activity response`);
  }
  return items;
}

function commit(repo, item) {
  const url = `https://github.com/chancrisp/${repo}/commit/${item?.sha}`;
  const message = item?.commit?.message;
  if (!/^[0-9a-f]{40}$/.test(item?.sha) || item.html_url !== url || typeof message !== 'string') {
    throw new Error(`Malformed ${repo} commit`);
  }
  return {at: timestamp(item.commit.author?.date), kind: 'commit', title: eventTitle(message), url};
}

function release(repo, item) {
  if (typeof item?.draft !== 'boolean') throw new Error(`Malformed ${repo} release`);
  if (item.draft) return null;
  const {tag_name: tag, name, html_url: url} = item;
  const base = `https://github.com/chancrisp/${repo}/releases/tag/`;
  if (typeof tag !== 'string' || !tag || (name != null && typeof name !== 'string') ||
      typeof url !== 'string' || !url.startsWith(base) ||
      decodeURIComponent(url.slice(base.length)) !== tag || /[\s?#\\]/.test(url) || new URL(url).href !== url) {
    throw new Error(`Malformed ${repo} release`);
  }
  const version = /^v?(\d+(?:\.\d+)+)$/.exec(tag)?.[1];
  const blank = projects[repo] + (version ? ' ' + version : ' release');
  return {at: timestamp(item.published_at), kind: 'release', title: eventTitle(name || '', blank), url};
}

async function projectEvents(repo, first, last) {
  const commits = [];
  for (let n = 1; n <= maxPages; n++) {
    // The commits endpoint reads the default branch unless another is named.
    const items = await page(repo, `commits?since=${first}T00:00:00Z&per_page=${pageSize}&page=${n}`);
    commits.push(...items.map(item => commit(repo, item)));
    if (items.length < pageSize) break;
  }
  const releases = (await page(repo, `releases?per_page=${pageSize}`)).map(item => release(repo, item));
  // A push between two page requests can repeat a commit.
  const unique = new Map([...releases, ...commits].filter(Boolean).map(event => [event.url, event]));
  return [...unique.values()]
    .map(event => ({date: event.at.slice(0, 10), ...event}))
    .filter(({date}) => date >= first && date <= last)
    .sort((a,b) => b.at.localeCompare(a.at))
    .map(({date, kind, title, url}) => ({date, kind, title, url}));
}

export async function buildActivity(days) {
  const calendar = checkDays(days);
  const result = {};
  for (const repo of Object.keys(projects)) {
    result[repo] = await projectEvents(repo, calendar[0].date, calendar.at(-1).date);
  }
  return {version: 1, generatedAt: new Date().toISOString(), days: calendar, projects: result};
}
