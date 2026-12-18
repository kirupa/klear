// POST /api/file-bug: files a bug report from Klear as a GitHub issue.
//
// Anyone using Klear can file one without signing in, so this is the one place
// a stranger's words reach GitHub under Klear's account. It holds the token
// (KLEAR_GITHUB_TOKEN, a Vercel environment variable the browser never sees),
// files to one fixed repo, and refuses anything that isn't a same-site JSON
// post of a sensible size. The rules a report must meet are shared with the
// dialog, in public/app/core/bug-report.js.

import { BUG_REPO, cleanReport, createRateLimiter, issueBody, reportContext } from '../public/app/core/bug-report.js';

const allow = createRateLimiter();
const LABEL = 'from-klear';

function reply(status, body) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  let sameSite = false;
  try {
    sameSite = Boolean(origin) && new URL(origin).host === host;
  } catch {
    sameSite = false;
  }
  if (!sameSite) return reply(403, { ok: false, error: 'Bug reports can only be filed from Klear itself.' });
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) {
    return reply(415, { ok: false, error: 'Send the report as JSON.' });
  }

  const text = await request.text();
  if (text.length > 20_000) return reply(413, { ok: false, error: 'That report is too long.' });
  let input;
  try {
    input = JSON.parse(text);
  } catch {
    return reply(400, { ok: false, error: "That report couldn't be read." });
  }

  // A field people can't see. Something that fills it in is a bot, and it
  // gets a cheerful answer so it has no reason to try again.
  if (String(input?.website ?? '').trim()) return reply(200, { ok: true });

  const report = cleanReport(input);
  if (!report.ok) return reply(400, report);

  const address = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
  if (!allow(address)) {
    return reply(429, { ok: false, error: "That's a lot of reports in a short time. Try again in an hour, or file it on GitHub.", fallback: true });
  }

  const token = process.env.KLEAR_GITHUB_TOKEN;
  if (!token) return reply(424, { ok: false, error: "Klear isn't set up to file bugs here yet.", fallback: true });

  const context = reportContext({
    mode: input?.context?.mode,
    readName: /^[a-z0-9-]{1,60}$/.test(String(input?.context?.readName ?? '')) ? input.context.readName : '',
    viewport: /^\d{2,5}×\d{2,5}$/.test(String(input?.context?.viewport ?? '')) ? input.context.viewport : '',
    userAgent: request.headers.get('user-agent') ?? '',
  });
  const build = (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7);
  const repo = process.env.KLEAR_BUG_REPO || BUG_REPO;

  // 424 rather than a 5xx: a proxy in front of the site may swap a 5xx body
  // for its own page, and this body is the explanation (Web PRD WA-13).
  let response;
  try {
    response = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'klear-file-a-bug',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ title: report.title, body: issueBody(report.description, context, build), labels: [LABEL] }),
    });
  } catch {
    return reply(424, { ok: false, error: "Klear couldn't reach GitHub.", fallback: true });
  }
  if (!response.ok) {
    console.error('file-bug: GitHub answered', response.status, (await response.text()).slice(0, 300));
    return reply(424, { ok: false, error: `GitHub didn't accept the report (${response.status}).`, fallback: true });
  }
  const issue = await response.json();
  return reply(201, { ok: true, number: issue.number, url: issue.html_url });
}
