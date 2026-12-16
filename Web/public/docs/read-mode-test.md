# Reading in Klear

This is a small document that ships with Klear so its read-only mode has something to open. Klear's tests open it, and so can you: it lives at `docs/read-mode-test.md`, and the address `?read=read-mode-test` shows it here.

## What Read Only Means

Nothing on this page can be changed. Typing, pasting, dropping a file, cutting, undoing and the formatting shortcuts all leave the text exactly as it was. Nothing is saved, nothing asks you to sign in, and no workspace is opened.

You can still select and copy any of it. A copied sentence comes out as the words on the screen, and a copied code sample comes out ready to run.

## Links

An [outside link](https://example.com/outside) opens in a new tab. A [link to a heading](#code-and-lists) scrolls to it. A [link to this document](read-mode-test.md) opens it in the reader, the way two documents that ship together link to each other by file name.

## Code and Lists

A few things the reader draws the same way the editor does:

- **Bold**, *italic*, `inline code` and ~~struck-through~~ text
- Numbered steps, quotes and fenced code

1. Open the link.
2. Read the document.
3. Copy what you need.

> A quote sits behind a quiet bar on the left.

```js
const greeting = 'Hello from a read-only document';
console.log(greeting);
```

## The End

That's all there is. Every document in `docs/` opens the same way, by its file name without the `.md`.
