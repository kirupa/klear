// File a Bug's rules (core/bug-report.js), which the dialog and the Vercel
// Function both use: what a report must contain, that it can't ping people on
// GitHub, that nothing private about a document rides along, and the speed
// bump in front of GitHub.

import { suite, test, expect, expectEqual } from './harness.js';
import { LIMITS, cleanReport, createRateLimiter, issueBody, newIssueUrl, quietMentions, reportContext } from '../app/core/bug-report.js';

suite('File a Bug', () => {
  test('a report needs a short title and a few words about what happened', () => {
    expectEqual(cleanReport({ title: '', description: 'The menu runs off the screen.' }).field, 'title');
    expectEqual(cleanReport({ title: 'Menu', description: 'short' }).field, 'description');
    expectEqual(cleanReport({ title: 'x'.repeat(LIMITS.titleMax + 1), description: 'The menu runs off the screen.' }).field, 'title');
    expectEqual(cleanReport({ title: 'Menu', description: 'x'.repeat(LIMITS.descriptionMax + 1) }).field, 'description');
    expect(cleanReport({ title: 'Menu', description: 'The menu runs off the screen.' }).ok);
  });

  test('the title becomes one line, and the description keeps its line breaks', () => {
    const report = cleanReport({ title: '  Format\n menu   cut off ', description: '1. Open Format\r\n2. Look down\r\n' });
    expectEqual(report.title, 'Format menu cut off');
    expectEqual(report.description, '1. Open Format\n2. Look down');
  });

  test("an @name in a report can't notify anyone", () => {
    expectEqual(quietMentions('cc @octocat and @team/name'), 'cc @\u200boctocat and @\u200bteam/name');
    expectEqual(quietMentions('mail me at a@b.com'), 'mail me at a@\u200bb.com');
    expect(!issueBody('ping @octocat', ['Browser: @evil']).includes('@octocat'));
    expect(!issueBody('ping @octocat', ['Browser: @evil']).includes('@evil'));
  });

  test('the issue says where it came from, and only a reader names its document', () => {
    expect(reportContext({ mode: 'read', readName: 'wren' })[0].includes('?read=wren'));
    expect(reportContext({ mode: 'edit', readName: 'secret-notes' })[0].includes('the editor'));
    expect(!reportContext({ mode: 'edit', readName: 'secret-notes' }).join(' ').includes('secret-notes'));
    const body = issueBody('It broke.', reportContext({ mode: 'edit', viewport: '1280×800' }), 'abc1234');
    expect(body.startsWith('It broke.\n\n---'));
    expect(body.includes('Window: 1280×800') && body.includes('Klear build: abc1234'));
  });

  test("GitHub's own form is the fallback, filled in", () => {
    const url = new URL(newIssueUrl('Menu cut off', 'It broke & stayed broken'));
    expectEqual(url.origin + url.pathname, 'https://github.com/kirupa/klear/issues/new');
    expectEqual(url.searchParams.get('title'), 'Menu cut off');
    expectEqual(url.searchParams.get('body'), 'It broke & stayed broken');
  });

  test('one address gets a few reports an hour, and everyone together gets a few more', () => {
    const allow = createRateLimiter({ perAddress: 2, overall: 3, windowMs: 1000 });
    expect(allow('a', 0) && allow('a', 1));
    expect(!allow('a', 2), 'a third from the same address waits');
    expect(allow('b', 3));
    expect(!allow('c', 4), 'the overall limit holds back a new address too');
    expect(allow('a', 1500), 'the window moves on');
  });
});
