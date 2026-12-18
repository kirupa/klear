// File a Bug (WF-*): a title and a description, filed straight to Klear's
// GitHub issues by /api/file-bug. Nobody has to sign in.
//
// The PHP install has no function behind /api/file-bug, so there the same
// report opens on GitHub's own new-issue page instead, already filled in.

import { presentDialog, dialogParts } from './dialogs.js';
import { LIMITS, cleanReport, newIssueUrl, reportContext } from '../core/bug-report.js';

const ENDPOINT = '/api/file-bug';

function field(tag, id, label, attributes = {}) {
  const wrap = document.createElement('label');
  wrap.className = 'me-bug__label';
  wrap.htmlFor = id;
  wrap.textContent = label;
  const input = document.createElement(tag);
  input.id = id;
  input.className = `me-alert__field${tag === 'textarea' ? ' me-alert__field--area' : ''}`;
  for (const [name, value] of Object.entries(attributes)) input.setAttribute(name, value);
  return { wrap, input };
}

function context(where) {
  return {
    mode: where.mode,
    readName: where.readName ?? '',
    viewport: `${window.innerWidth}×${window.innerHeight}`,
  };
}

/**
 * Opens the dialog and files the report.
 *
 * @param {{ mode: 'edit'|'read', readName?: string }} where  only the reader's
 *   document name is sent, because those documents ship with Klear and are
 *   public; an author's own document path never leaves the browser.
 */
export function fileBug(where = { mode: 'edit' }) {
  return presentDialog((alert, close) => {
    const { heading, paragraph, button } = dialogParts;
    alert.classList.add('me-bug');

    const title = field('input', 'bugTitle', 'Title', { type: 'text', maxlength: String(LIMITS.titleMax), autocomplete: 'off', placeholder: 'The Format menu runs off the screen' });
    const description = field('textarea', 'bugDescription', 'What happened?', {
      rows: '6',
      maxlength: String(LIMITS.descriptionMax),
      placeholder: 'What you did, what you expected, and what happened instead.',
    });

    // People never see this field. Bots fill in every field they find.
    const trap = document.createElement('input');
    trap.type = 'text';
    trap.name = 'website';
    trap.tabIndex = -1;
    trap.autocomplete = 'off';
    trap.className = 'me-visually-hidden';
    trap.setAttribute('aria-hidden', 'true');

    const problem = paragraph('', 'me-bug__problem');
    problem.setAttribute('role', 'alert');
    problem.hidden = true;

    const cancel = button('Cancel', '', () => close(null));
    const submit = button('File Bug', 'me-button--default', send);
    const buttons = document.createElement('div');
    buttons.className = 'me-alert__buttons';
    buttons.append(cancel, submit);

    title.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        description.input.focus();
      }
    });
    description.input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        send();
      }
    });

    alert.append(
      heading('File a Bug'),
      paragraph("It goes straight to Klear's public issues on GitHub, so leave out anything private.", 'me-alert__recovery'),
      title.wrap,
      title.input,
      description.wrap,
      description.input,
      trap,
      problem,
      buttons
    );

    function say(text) {
      problem.textContent = text;
      problem.hidden = !text;
    }

    async function send() {
      const report = cleanReport({ title: title.input.value, description: description.input.value });
      if (!report.ok) {
        say(report.error);
        (report.field === 'title' ? title.input : description.input).focus();
        return;
      }
      say('');
      submit.disabled = cancel.disabled = true;
      submit.textContent = 'Filing…';

      const fallbackUrl = newIssueUrl(report.title, report.description);
      let response = null;
      let body = {};
      try {
        response = await fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: report.title, description: report.description, website: trap.value, context: context(where) }),
        });
        body = await response.json().catch(() => ({}));
      } catch {
        response = null;
      }

      if (response?.ok && body.ok) {
        showFiled(alert, close, body);
        return;
      }
      submit.disabled = cancel.disabled = false;
      submit.textContent = 'File Bug';
      // No function behind the endpoint (the PHP install): GitHub's own form,
      // already filled in. A link rather than window.open, which a browser
      // blocks once a network wait has separated it from the click.
      if (response && (response.status === 404 || response.status === 405)) {
        say("This copy of Klear can't file bugs by itself.");
        offerGitHub(problem, newIssueUrl(report.title, `${report.description}\n\n---\n\n${reportContext({ ...context(where), userAgent: navigator.userAgent }).join('\n')}`));
        return;
      }
      say(body.error ?? "Klear couldn't send the report. Check your connection and try again.");
      if (body.fallback || !response) offerGitHub(problem, fallbackUrl);
    }
  });
}

function offerGitHub(problem, url) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'File it on GitHub instead';
  problem.append(' ', link, '.');
}

function showFiled(alert, close, { number, url }) {
  const { heading, paragraph, button } = dialogParts;
  const done = button('OK', 'me-button--default', () => close(number ?? true));
  const buttons = document.createElement('div');
  buttons.className = 'me-alert__buttons';
  buttons.append(done);
  const lines = [heading('Thanks for the report')];
  if (number && url) {
    const message = paragraph(`It's now issue #${number} on GitHub. `, 'me-alert__message');
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'See it there';
    message.append(link, '.');
    lines.push(message);
  } else {
    lines.push(paragraph('It was sent.', 'me-alert__message'));
  }
  alert.replaceChildren(...lines, buttons);
  done.focus();
}

