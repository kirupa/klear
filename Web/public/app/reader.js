// Read mode: one of the documents that ship with Klear, opened for reading.
//
//     https://klear.kirupa.com/?read=wren      shows docs/wren.md
//
// The page loads this instead of main.js when the address asks for `?read=`
// (see the loader at the bottom of index.php). A separate entry point rather
// than a flag inside main.js, because the promise that matters here -- a reader
// never edits, saves, signs in, or touches anybody's workspace -- is far easier
// to keep by never building those things than by remembering to switch each
// one off. There is no EditorSurface, so nothing is ever contenteditable and
// typing, paste, drop, cut, IME and undo have nothing to act on. There is no
// document model, so there is nothing to save or autosave. And api.js,
// storage.js, the explorer, the welcome screen, live updates and the critique
// rail are never imported, so not one request reaches api.php.
//
// What it does share with the editor is everything about how a document looks:
// the same render model, the same renderer, the same stylesheet and themes. A
// document reads exactly as it would in Klear, just without the tools.

import { maxRange } from './core/range.js';
import { renderMarkdown } from './core/render-model.js';
import {
  documentPath,
  documentTitle,
  headingAnchors,
  imageSource,
  linkTarget,
  requestedDocument,
} from './core/read-mode.js';
import { fileBug } from './ui/bug-report.js';
import { selectionRange, textOfBlock } from './dom-text.js';
import { renderInto } from './ui/renderer.js';
import { openThemePopover, theme } from './ui/theme.js';
import { ICONS } from './ui/toolbar.js';

/** The model's stand-in for a picture, one character per image (M-7). */
const IMAGE_PLACEHOLDER = /\uFFFC/g;

const element = (id) => document.getElementById(id);

const app = element('app');
const pane = element('richPane');
const surface = element('richSurface');

theme.apply();
// On <html> as well as the app, because the print rules have to reach the
// root's own height and overflow, which is what keeps a long document from
// printing as its first screenful.
document.documentElement.dataset.meMode = 'read';
app.dataset.mode = 'read';

// The markup describes the editor's surface. This one is a page to read, so it
// says so to assistive technology rather than announcing a text box.
surface.contentEditable = 'false';
surface.spellcheck = false;
surface.removeAttribute('aria-multiline');
surface.setAttribute('role', 'article');
surface.setAttribute('aria-busy', 'true');

const bar = buildBar();
app.prepend(bar.root);
app.hidden = false;

blockEditing();
installSelectAll();
installCopy();
installLinks();
installPrinting();

/** What is on screen, once there is something. */
let current = null;

// Loaded only for `?read=`, but a page that arrives here without one is told
// the link is incomplete rather than shown nothing at all.
open(requestedDocument(window.location.search) ?? { name: '', valid: false });

// ── the bar ─────────────────────────────────────────────────────────────────

/**
 * The only chrome a reader gets: which app this is, what the document is, that
 * it is read only, and the one control worth keeping -- how it looks.
 */
function buildBar() {
  const root = document.createElement('header');
  root.className = 'me-reader-bar';

  const brand = document.createElement('span');
  brand.className = 'me-reader-bar__brand';
  brand.textContent = 'Klear';

  const title = document.createElement('span');
  title.className = 'me-reader-bar__title';

  const badge = document.createElement('span');
  badge.className = 'me-reader-bar__badge';
  badge.textContent = 'Read only';
  badge.title = 'This document can be read and copied, but not changed.';

  const themeButton = document.createElement('button');
  themeButton.type = 'button';
  themeButton.className = 'me-tool';
  themeButton.title = 'Customize Theme…';
  themeButton.setAttribute('aria-label', 'Customize Theme…');
  themeButton.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS.theme}</svg>`;
  themeButton.addEventListener('click', () => openThemePopover(themeButton));

  const bugButton = document.createElement('button');
  bugButton.type = 'button';
  bugButton.className = 'me-tool';
  bugButton.title = 'File a Bug…';
  bugButton.setAttribute('aria-label', 'File a Bug…');
  bugButton.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS.bug}</svg>`;
  bugButton.addEventListener('click', () => fileBug({ mode: 'read', readName: requestedDocument(location.search)?.name ?? '' }));

  root.append(brand, title, badge, bugButton, themeButton);
  return { root, title, badge };
}

// ── opening ─────────────────────────────────────────────────────────────────

async function open({ name, valid }) {
  if (!valid) {
    showProblem(
      'There is no document by that name.',
      name === ''
        ? 'The link is missing the name of the document to open.'
        : `“${name}” is not the name of a document Klear can open. Check the link you followed.`
    );
    return;
  }

  const path = documentPath(name);
  const documentURL = new URL(path, window.location.href).href;
  let source;
  try {
    const response = await fetch(path, { headers: { Accept: 'text/markdown, text/plain' } });
    // A host that answers a missing file with a page of its own -- an SPA
    // fallback, a styled 404 -- would otherwise be drawn as the document.
    const isPage = (response.headers.get('Content-Type') ?? '').includes('text/html');
    if (!response.ok || isPage) {
      showProblem(
        'This document could not be found.',
        `Klear looked for “${name}” and it is not there. The link may be out of date.`
      );
      return;
    }
    source = await response.text();
  } catch {
    showProblem(
      'This document could not be loaded.',
      'Klear could not reach it. Check your connection and try again.',
      { retry: true }
    );
    return;
  }

  // Same as DocumentStore.php: a byte-order mark is an encoding detail, not a
  // character of the document.
  const model = renderMarkdown(source.replace(/^\uFEFF/, ''));
  renderInto(surface, model, (destination) => imageSource(destination, documentURL));
  surface.removeAttribute('aria-busy');
  current = { model, documentURL };
  markBlankLines();

  linkHeadings();
  makeLinks(documentURL);

  const title = documentTitle(model) ?? name;
  document.title = title;
  bar.title.textContent = title;
  surface.setAttribute('aria-label', title);

  if (window.location.hash) scrollToAnchor(decodeHash(window.location.hash));
  // Focused so the keyboard scrolls the document straight away -- Space, Page
  // Down and the arrows act on the focused scroller, and nothing else here
  // takes focus.
  pane.tabIndex = -1;
  pane.focus({ preventScroll: true });
}

/** Says what went wrong where the document would have been, rather than an empty page. */
/**
 * Marks the blank lines between paragraphs. The editor shows each one as a
 * full empty line, because that is where the caret goes; a reader only needs
 * the paragraph break, so the stylesheet shrinks these to a sliver.
 */
function markBlankLines() {
  for (const block of surface.querySelectorAll('.me-block')) {
    if (block.className === 'me-block' && block.textContent === '' && !block.querySelector('img')) {
      block.classList.add('me-block--blank');
    }
  }
}

function showProblem(title, detail, { retry = false } = {}) {
  surface.hidden = true;
  surface.removeAttribute('aria-busy');
  bar.badge.remove();
  bar.title.textContent = '';
  document.title = 'Klear';

  const box = document.createElement('div');
  box.className = 'me-reader-message';
  box.setAttribute('role', 'alert');
  const heading = document.createElement('h1');
  heading.className = 'me-reader-message__title';
  heading.textContent = title;
  const paragraph = document.createElement('p');
  paragraph.className = 'me-reader-message__detail';
  paragraph.textContent = detail;
  box.append(heading, paragraph);
  if (retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'me-button me-button--default';
    button.textContent = 'Try Again';
    button.addEventListener('click', () => window.location.reload());
    box.append(button);
  }
  pane.append(box);
}

// ── links and headings ──────────────────────────────────────────────────────

/**
 * Turns each rendered link into a real one.
 *
 * The renderer draws a link as a styled span, because in the editor a click
 * has to place the caret rather than leave the page. Here a link is for
 * following, and an `<a>` is the only thing that is followed properly: by
 * keyboard, by a screen reader, with a middle click, and from a phone's
 * long-press menu. The text inside is moved, not copied, so the surface still
 * holds exactly the model's text and selections still map back through it.
 */
function makeLinks(documentURL) {
  for (const span of surface.querySelectorAll('span.me-link')) {
    // The renderer writes the destination into `title`; it is the only place
    // on the element that carries it.
    const target = linkTarget(span.title, documentURL);
    if (target === null) continue;
    const link = document.createElement('a');
    link.className = span.className;
    link.href = target.href;
    if (target.kind === 'page' && target.newTab) {
      link.target = '_blank';
      link.rel = 'noopener';
    }
    link.append(...span.childNodes);
    span.replaceWith(link);
  }
}

/** Gives every heading the anchor a `#section` link names it by. */
function linkHeadings() {
  const headings = [...surface.querySelectorAll(':scope > .me-h1, :scope > .me-h2, :scope > .me-h3, :scope > .me-h4, :scope > .me-h5, :scope > .me-h6')];
  const anchors = headingAnchors(headings.map((heading) => textOfBlock(heading)));
  headings.forEach((heading, index) => {
    heading.dataset.anchor = anchors[index];
  });
}

/**
 * Scrolls a heading into view.
 *
 * Found by a data attribute rather than an `id`, because a heading called
 * "App" would otherwise take the id the page's own shell is found by.
 */
function scrollToAnchor(anchor) {
  if (!anchor) return false;
  const wanted = anchor.toLowerCase();
  const heading = [...surface.querySelectorAll('[data-anchor]')].find(
    (candidate) => candidate.dataset.anchor === wanted
  );
  if (!heading) return false;
  heading.scrollIntoView({ block: 'start' });
  return true;
}

function decodeHash(hash) {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return hash.slice(1);
  }
}

function installLinks() {
  surface.addEventListener('click', (event) => {
    const link = event.target.closest?.('a.me-link');
    if (!link) return;
    const href = link.getAttribute('href') ?? '';
    if (!href.startsWith('#')) return;
    // In-page: scroll the pane, which is what actually scrolls here, and keep
    // the address in step so it can be shared -- without adding a history
    // entry for every heading somebody jumped to.
    event.preventDefault();
    if (scrollToAnchor(decodeHash(href))) history.replaceState(null, '', href);
  });
}

// ── what a reader can and cannot do ─────────────────────────────────────────

/**
 * Belt and braces.
 *
 * Nothing here is editable, so none of these can change the document anyway.
 * They are refused too so that an extension or a browser quirk that makes the
 * page editable still finds nothing to edit, and so a file dropped on the page
 * is ignored instead of replacing the document the reader was on.
 */
function blockEditing() {
  for (const type of ['beforeinput', 'paste', 'cut', 'drop']) {
    surface.addEventListener(type, (event) => event.preventDefault());
  }
  for (const type of ['dragover', 'drop']) {
    window.addEventListener(type, (event) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    });
  }
}

/** Select All means the document, not the bar above it as well. */
function installSelectAll() {
  document.addEventListener('keydown', (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'a') return;
    if (surface.hidden || event.target.closest?.('input, select, textarea, .me-popover')) return;
    event.preventDefault();
    const range = document.createRange();
    range.selectNodeContents(surface);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
}

/**
 * Copying gives what is on the screen.
 *
 * The editor copies Markdown (E-9), because whoever copies there is about to
 * paste into a document. A reader is copying a sentence to quote or a snippet
 * to run, so the plain text is the rendered text, links and code included and
 * markers left behind. The Markdown still travels under its own type, and an
 * HTML copy keeps the links and pictures for a rich paste. Without this the
 * plain text would carry the model's placeholder character for every picture
 * in the selection.
 */
function installCopy() {
  surface.addEventListener('copy', (event) => {
    if (current === null || !event.clipboardData) return;
    const { model } = current;
    const range = selectionRange(surface, model);
    if (!range || range.length === 0) return;

    event.preventDefault();
    const text = model.text
      .slice(range.location, maxRange(range))
      .replace(IMAGE_PLACEHOLDER, '');
    const source = model.sourceRange(range);
    event.clipboardData.setData('text/plain', text);
    event.clipboardData.setData('text/markdown', model.source.slice(source.location, maxRange(source)));

    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const holder = document.createElement('div');
      holder.append(selection.getRangeAt(0).cloneContents());
      // The placeholder's zero-width holder is bookkeeping, not content.
      for (const hidden of holder.querySelectorAll('.me-image > span')) hidden.remove();
      event.clipboardData.setData('text/html', holder.innerHTML);
    }
  });
}

/**
 * Prints the document on white paper.
 *
 * The stylesheet removes the chrome; this handles the theme. A dark theme's
 * text is light, and printers leave out backgrounds, so a dark page would
 * print as pale grey on white. Printing in the same colour's Light form uses
 * a palette Klear already has rather than inventing one for paper.
 */
function installPrinting() {
  window.addEventListener('beforeprint', () => {
    if (theme.mode === 'dark') document.documentElement.dataset.appearance = 'light';
  });
  window.addEventListener('afterprint', () => theme.apply());
}
