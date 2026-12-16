// The decisions read mode makes, kept apart from the page that acts on them.
//
// `?read=<name>` opens one of the documents that ship with Klear, from
// `docs/<name>.md`, for reading rather than editing (see reader.js). Everything
// here is a question about a string — is this a name we may fetch, where does
// this link go, what is this picture's address, what is the document called —
// so it is answered without a DOM, and tested without one.

/**
 * What a document name may be.
 *
 * Narrow on purpose. The name becomes part of a URL path, and a rule that only
 * admits lowercase letters, digits and inner hyphens cannot spell `..`, `/`, a
 * query, an encoded anything, or a hidden file — so there is nothing to
 * sanitise afterwards, and nothing to get wrong doing it.
 */
export const DOCUMENT_NAME = /^[a-z0-9][a-z0-9-]*$/;

export function isDocumentName(name) {
  return typeof name === 'string' && DOCUMENT_NAME.test(name);
}

/**
 * What `?read=` asked for, from a `location.search`.
 *
 * @returns {null | {name: string, valid: boolean}} null when the page is not in
 *   read mode at all. An empty or malformed name is still read mode, so the
 *   reader can say the link is wrong instead of silently opening the editor.
 */
export function requestedDocument(search) {
  const params = new URLSearchParams(search ?? '');
  if (!params.has('read')) return null;
  const name = params.get('read') ?? '';
  return { name, valid: isDocumentName(name) };
}

/** Where a document lives, relative to the page. Only ever called with a valid name. */
export function documentPath(name) {
  if (!isDocumentName(name)) throw new Error(`Not a document name: ${name}`);
  return `docs/${name}.md`;
}

/** A link to a sibling document, `wren-tldr.md` or `./wren-tldr.md#part`. */
const SIBLING_DOCUMENT = /^(?:\.\/)?([a-z0-9][a-z0-9-]*)\.md(#.*)?$/;

/** Schemes a link may navigate to. Anything else — `javascript:` above all — stays text. */
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/**
 * Where a rendered link should go.
 *
 * @param {string} destination what the Markdown wrote
 * @param {string} documentURL the absolute URL the document was fetched from,
 *   which relative destinations are resolved against, exactly as they would be
 *   if the file were opened on its own
 * @returns {null | {kind: 'anchor', anchor: string, href: string}
 *               | {kind: 'page', href: string, newTab: boolean}}
 *   null for a destination that must not become a link.
 */
export function linkTarget(destination, documentURL) {
  const written = String(destination ?? '').trim();
  if (written === '') return null;

  if (written.startsWith('#')) {
    return { kind: 'anchor', anchor: decodeFragment(written.slice(1)), href: written };
  }

  // Two documents that ship together link to each other by file name, which is
  // also what works when the files are read anywhere else. Here that file is
  // only Markdown source, so the link opens the sibling in the reader instead.
  const sibling = SIBLING_DOCUMENT.exec(written);
  if (sibling) {
    return { kind: 'page', href: `?read=${sibling[1]}${sibling[2] ?? ''}`, newTab: false };
  }

  let url;
  try {
    url = new URL(written, documentURL);
  } catch {
    return null;
  }
  if (!LINK_PROTOCOLS.has(url.protocol)) return null;
  if (url.protocol === 'mailto:') return { kind: 'page', href: url.href, newTab: false };

  const here = new URL(documentURL);
  return { kind: 'page', href: url.href, newTab: url.origin !== here.origin };
}

/**
 * The address a picture loads from, or null to draw the broken-image label.
 *
 * Absolute `http(s):` and inline `data:image/` sources are used as written;
 * relative ones resolve against the document, so a document can carry its
 * pictures in a folder beside it. Any other scheme is refused rather than
 * handed to the browser.
 */
export function imageSource(destination, documentURL) {
  const written = String(destination ?? '').trim();
  if (written === '') return null;
  if (/^data:image\//i.test(written)) return written;
  let url;
  try {
    url = new URL(written, documentURL);
  } catch {
    return null;
  }
  return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
}

/**
 * The anchor a heading answers to, GitHub's way: lowercase, punctuation
 * dropped, spaces turned into hyphens.
 *
 * GitHub's, because that is where an author is most likely to have checked
 * the link before publishing, and the same `#section` should land in the same
 * place here.
 */
export function headingAnchor(text) {
  return String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/** Anchors for every heading in order, numbering repeats the way GitHub does: `a`, `a-1`, `a-2`. */
export function headingAnchors(texts) {
  const seen = new Map();
  return texts.map((text) => {
    const base = headingAnchor(text);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  });
}

/** The text of the first level-one heading, or null when there is none. */
export function documentTitle(renderModel) {
  const text = renderModel.text;
  for (const span of renderModel.spans) {
    if (span.style.kind !== 'heading' || span.style.level !== 1) continue;
    const { location, length } = span.renderedRange;
    const title = text.slice(location, location + length).trim();
    if (title !== '') return title;
  }
  return null;
}

function decodeFragment(fragment) {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}
