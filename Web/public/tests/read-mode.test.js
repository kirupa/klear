// Read mode's decisions: which names may be fetched, where links go, which
// pictures load, and what a document is called (core/read-mode.js).
//
// The name rule is the security boundary of the feature -- it is the only
// thing between `?read=` and a URL path -- so it is tested by what it refuses
// as much as by what it accepts.

import { suite, test, expect, expectEqual, expectThrows } from './harness.js';
import {
  documentPath,
  documentTitle,
  headingAnchors,
  imageSource,
  isDocumentName,
  linkTarget,
  requestedDocument,
} from '../app/core/read-mode.js';
import { renderMarkdown } from '../app/core/render-model.js';

const DOCUMENT = 'https://klear.kirupa.com/docs/wren.md';

suite('Read mode', () => {
  test('only ?read= is read mode', () => {
    expectEqual(requestedDocument(''), null);
    expectEqual(requestedDocument('?path=notes.md'), null);
    expectEqual(requestedDocument('?read=wren'), { name: 'wren', valid: true });
    expectEqual(requestedDocument('?read=wren-tldr&x=1'), { name: 'wren-tldr', valid: true });
    expectEqual(requestedDocument('?read='), { name: '', valid: false }, 'an empty name is still read mode');
  });

  test('a name is lowercase letters, digits and inner hyphens, and nothing else', () => {
    for (const name of ['wren', 'wren-tldr', '2026', 'a-b-c', 'x1']) {
      expect(isDocumentName(name), `${name} should be accepted`);
    }
    for (const name of [
      '', '-wren', 'Wren', 'wren.md', '../secret', 'docs/wren', 'wren/', '.hidden',
      'wren%2F..', 'wren tldr', 'wren_tldr', 'wren\n', 'wrén', 'wren?x', 'wren#x',
    ]) {
      expect(!isDocumentName(name), `${JSON.stringify(name)} should be refused`);
    }
    expect(!isDocumentName(undefined) && !isDocumentName(null), 'and a missing one is not a name');
  });

  test('an encoded traversal is refused after decoding, not before', () => {
    expectEqual(requestedDocument('?read=..%2Fapi'), { name: '../api', valid: false });
  });

  test('a document is fetched from docs/, relative to the page', () => {
    expectEqual(documentPath('wren-tldr'), 'docs/wren-tldr.md');
    expectThrows(() => documentPath('../x'), 'an invalid name never becomes a path');
  });

  test('outside links open in a new tab; this site and mail do not', () => {
    expectEqual(linkTarget('https://example.com/a?b=c', DOCUMENT), {
      kind: 'page', href: 'https://example.com/a?b=c', newTab: true,
    });
    expectEqual(linkTarget('https://klear.kirupa.com/?read=wren-tldr', DOCUMENT), {
      kind: 'page', href: 'https://klear.kirupa.com/?read=wren-tldr', newTab: false,
    });
    expectEqual(linkTarget('mailto:kirupa@example.com', DOCUMENT), {
      kind: 'page', href: 'mailto:kirupa@example.com', newTab: false,
    });
  });

  test('a link to a sibling document opens it in the reader', () => {
    expectEqual(linkTarget('wren-tldr.md', DOCUMENT), { kind: 'page', href: '?read=wren-tldr', newTab: false });
    expectEqual(linkTarget('./wren.md#part-two', DOCUMENT), { kind: 'page', href: '?read=wren#part-two', newTab: false });
  });

  test('an in-page link names its heading', () => {
    expectEqual(linkTarget('#how-it-works', DOCUMENT), { kind: 'anchor', anchor: 'how-it-works', href: '#how-it-works' });
    expectEqual(linkTarget('#caf%C3%A9', DOCUMENT).anchor, 'café');
  });

  test('a link that could run code or go nowhere stays text', () => {
    for (const destination of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,hi', 'vbscript:x', '', '   ']) {
      expectEqual(linkTarget(destination, DOCUMENT), null, JSON.stringify(destination));
    }
  });

  test('pictures load from the web or beside the document, and nowhere else', () => {
    expectEqual(imageSource('https://www.kirupa.com/a.png', DOCUMENT), 'https://www.kirupa.com/a.png');
    expectEqual(imageSource('wren.assets/one.png', DOCUMENT), 'https://klear.kirupa.com/docs/wren.assets/one.png');
    expectEqual(imageSource('data:image/png;base64,AAAA', DOCUMENT), 'data:image/png;base64,AAAA');
    expectEqual(imageSource('javascript:alert(1)', DOCUMENT), null);
    expectEqual(imageSource('file:///etc/passwd', DOCUMENT), null);
    expectEqual(imageSource('', DOCUMENT), null);
  });

  test('headings are anchored the way GitHub anchors them, repeats numbered', () => {
    expectEqual(
      headingAnchors(['How It Works', 'What’s next?', 'How It Works', 'C++ & you', 'How It Works']),
      ['how-it-works', 'whats-next', 'how-it-works-1', 'c--you', 'how-it-works-2']
    );
  });

  test('the title is the first level-one heading', () => {
    expectEqual(documentTitle(renderMarkdown('Intro\n\n## Not this\n\n# Wren, **Explained**\n\n# Later\n')), 'Wren, Explained');
    expectEqual(documentTitle(renderMarkdown('## Only a second level\n\ntext\n')), null);
  });
});
