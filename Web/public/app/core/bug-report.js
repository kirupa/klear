// File a Bug (WF-*): what a report must contain, and the GitHub issue it
// becomes.
//
// Shared by the dialog (app/ui/bug-report.js) and the Vercel Function that
// files it (Web/api/file-bug.mjs), so the limits a person is told about in the
// browser are the limits the server enforces. Pure: no DOM, no network.

export const BUG_REPO = 'kirupa/klear';

export const LIMITS = Object.freeze({
  titleMin: 4,
  titleMax: 120,
  descriptionMin: 10,
  descriptionMax: 5000,
});

/** Where a report goes when there is no function to file it (the PHP install). */
export function newIssueUrl(title, body, repo = BUG_REPO) {
  const query = new URLSearchParams({ title, body });
  return `https://github.com/${repo}/issues/new?${query}`;
}

/**
 * Checks a report and returns it tidied, or the one thing wrong with it.
 *
 * The title is one line, because GitHub shows it as one; the description keeps
 * its line breaks, because "steps to reproduce" is usually a list.
 */
export function cleanReport(input) {
  const title = String(input?.title ?? '').replace(/\s+/g, ' ').trim();
  const description = String(input?.description ?? '').replace(/\r\n?/g, '\n').trim();
  if (title.length < LIMITS.titleMin) return { ok: false, field: 'title', error: 'Give the bug a short title.' };
  if (title.length > LIMITS.titleMax) {
    return { ok: false, field: 'title', error: `Keep the title under ${LIMITS.titleMax} characters.` };
  }
  if (description.length < LIMITS.descriptionMin) {
    return { ok: false, field: 'description', error: 'Say a little about what happened.' };
  }
  if (description.length > LIMITS.descriptionMax) {
    return { ok: false, field: 'description', error: `Keep the description under ${LIMITS.descriptionMax} characters.` };
  }
  return { ok: true, title, description };
}

/**
 * Stops a report from pinging people. A report is filed by Klear's own GitHub
 * account on behalf of someone who isn't signed in, so an `@name` in it would
 * notify that person as though Klear's owner had written it.
 */
export function quietMentions(text) {
  return text.replace(/@(?=[A-Za-z0-9])/g, '@\u200b');
}

/** Where the report came from, without anything private about the document. */
export function reportContext({ mode, readName, viewport, userAgent } = {}) {
  const where = mode === 'read' && readName ? `while reading ?read=${readName}` : 'in the editor';
  const lines = [`Filed from Klear's File a Bug button ${where}. The person who filed it wasn't signed in.`];
  if (viewport) lines.push(`Window: ${viewport}`);
  if (userAgent) lines.push(`Browser: ${String(userAgent).slice(0, 200)}`);
  return lines;
}

/** The issue's body: the person's words, then where it came from. */
export function issueBody(description, context = [], build = '') {
  const lines = [...context];
  if (build) lines.push(`Klear build: ${build}`);
  return `${quietMentions(description)}\n\n---\n\n${lines.map((line) => `<sub>${quietMentions(line)}</sub>`).join('<br>\n')}`;
}

/**
 * Counts reports per address and overall within a window. The function keeps
 * this in memory, so it only holds back someone hammering one instance; it is
 * a speed bump in front of GitHub's own limits, not the only one.
 */
export function createRateLimiter({ perAddress = 5, overall = 60, windowMs = 60 * 60 * 1000 } = {}) {
  const hits = new Map();
  let all = [];
  return function allow(address, now = Date.now()) {
    const since = now - windowMs;
    all = all.filter((at) => at > since);
    const mine = (hits.get(address) ?? []).filter((at) => at > since);
    if (mine.length >= perAddress || all.length >= overall) {
      hits.set(address, mine);
      return false;
    }
    mine.push(now);
    all.push(now);
    hits.set(address, mine);
    if (hits.size > 5000) hits.clear();
    return true;
  };
}
