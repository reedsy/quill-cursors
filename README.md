[![NPM Version](https://img.shields.io/npm/v/quill-cursors.svg)](https://npmjs.org/package/quill-cursors)
[![CI](https://github.com/reedsy/quill-cursors/actions/workflows/ci.yml/badge.svg)](https://github.com/reedsy/quill-cursors/actions/workflows/ci.yml)

# quill-cursors

A collaborative editing module for the [Quill](https://github.com/quilljs/quill) text editor used by the
[Reedsy](https://reedsy.com) team.

![Quill cursors](assets/demo.gif)

## Install

```bash
npm install quill-cursors --save
```

## Browser support

Since v5.0.0, selection ranges are painted by the browser using the native
[CSS Custom Highlight API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API),
which requires:

| Chrome / Edge | Safari | Firefox |
|---|---|---|
| 122+ | 17.2+ | 140+ |

In older browsers, `quill-cursors` degrades gracefully: carets, name flags and
embed overlays still work (they are plain DOM elements), text selection
ranges are simply not drawn, and a single warning is logged to the console.
If you need text selection rendering in older browsers, stay on the 4.x
release line.

How faded remote selections look is controlled by a single CSS variable,
`--ql-cursor-selection-fade` (default `0.3`), used by both the text highlight
and the embed overlays. Override it on `.ql-container` to theme the fade.
Cursor colors may also be CSS custom properties (e.g. `var(--user-color)`).

## Usage

`quill-cursors` is a Quill module that exposes a number of methods to help display other users' cursors for
collaborative editing.

First, [set up a Quill editor](https://quilljs.com/docs/quickstart/).

Next, load `quill-cursors`. Since v6.0.0, the package ships as
[ES modules](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)
only (no UMD or CommonJS builds).

Using `import` (with a bundler, or natively in the browser):

```javascript
import QuillCursors from 'quill-cursors';
```

Or load the bundle directly in HTML:

```html
<script type="module">
  import QuillCursors from './quill-cursors.js';
</script>
```

Then, register the `quill-cursors` module:

```javascript
Quill.register('modules/cursors', QuillCursors);

const quill = new Quill('#editor', {
  modules: {
    cursors: true,
  }
});
```

Finally, use the exposed `quill-cursors` methods to update the cursors (see below). For an example setup, see the
[example code](example), which can be run with:

```bash
npm start
```

## API

### Configuration

The `quill-cursors` module has the following optional configuration:

  - `template` _string_: override the default HTML template used for a cursor (since v5, the selections element is only used for embed overlays and may be omitted)
  - `containerClass` _string_ (default: `ql-cursors`): the CSS class to add to the cursors container
  - `hideDelayMs` _number_ (default: `3000`): number of milliseconds to keep showing the username flag after the mouse leaves the caret, or after a tap away from it
  - `touchHideDelayMs` _number_ (default: `hideDelayMs`): number of milliseconds to show the username flag after tapping near the caret on a touch screen
  - `hideSpeedMs` _number_ (default: `400`): the duration of the flag hiding animation in milliseconds
  - `selectionChangeSource` _string_ | _null_ (default: `api`): the event source to use when emitting `selection-change`
  - `transformOnTextChange` _boolean_ (default: `false`): attempt to locally infer cursor positions whenever the editor
    contents change, without receiving an update from the other client. This can be useful for smoother performance on
    high-latency connections.
  - `boundsContainer` _HTMLElement_ (default: Quill's bounds container): the element container used to determine flag positioning
  - `positionFlag` _`(flag: HTMLElement, caretRectangle: ClientRect, container: ClientRect) => void`_ (default: flip horizontally): an optional function for positioning the caret flag according to its position relative to the bounds container. By default, the flag will flip horizontally when it reaches the right-hand edge of the bounds

Provide these options when setting up the Quill editor:

```javascript
const editor = new Quill('#editor', {
  modules: {
    cursors: {
      template: '<div class="custom-cursor">...</div>',
      hideDelayMs: 5000,
      hideSpeedMs: 0,
      selectionChangeSource: null,
      transformOnTextChange: true,
    },
  },
});
```

#### `template`

For the custom template to work correctly with the module, it should closely follow the classes in the
[original template](src/quill-cursors/template.ts).

#### `selectionChangeSource`

By default, QuillJS will [suppress `selection-change` events when typing](https://quilljs.com/docs/api/#selection-change)
to avoid noise.

However, you will probably want to update the `quill-cursors` selection on both `selection-change` and `text-change`.
In order to aid this, `quill-cursors` will automatically emit a `selection-change` event on `text-change`.

You can differentiate between user input and the `quill-cursors` module by checking the `source` argument for the
`selection-change` event. By default, `quill-cursors` will have `source = 'api'`, but if you need to differentiate
between calls from `quill-cursors` and other events, then you can change this `source` using the `selectionChangeSource`
option.

If emitting an event is undesirable (eg you want `selection-change` to act like the Quill default), then the
`selectionChangeSource` can be set to `null`, and an event will not be emitted. Note that in this case, you will need to
separately handle the `text-change` event and update the cursor position.

### Methods

The module instance can be retrieved through Quill's [`getModule`](https://quilljs.com/docs/api/#getmodule):

```javascript
const cursors = editor.getModule('cursors');
```

#### `createCursor`

```typescript
createCursor(id: string, name: string, color: string): Cursor;
```

Creates a `Cursor` instance with the given `id`. If a cursor with this `id` already exists, a new one is not created.

- `id` _string_: the unique ID for the cursor
- `name` _string_: the name to display on the cursor
- `color` _string_: the [CSS color](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value) to use for the cursor

Returns a `Cursor` object:

```typescript
{
  id: string;
  name: string;
  color: string;
  range: Range; // See https://quilljs.com/docs/api/#selection-change
  highlightName: string; // The name registered in CSS.highlights for this cursor's selection
}
```

The selection is painted via [`::highlight(<highlightName>)`](https://developer.mozilla.org/en-US/docs/Web/CSS/::highlight).
You can layer your own styling on top from your application CSS, e.g.:

```css
::highlight(ql-cursor-highlight-0) {
  text-decoration: underline;
}
```

The numeric suffix depends on cursor creation order — always read the actual
name from `cursor.highlightName` rather than hard-coding it.

#### `moveCursor`

```typescript
moveCursor(id: string, range: QuillRange): void;
```

Sets the selection range of the cursor with the given `id`.

- `id` _string_: the ID of the cursor to move
- `range` [_Range_](https://quilljs.com/docs/api/#selection-change): the selection range

#### `removeCursor`

```typescript
removeCursor(id: string): void;
```

Removes the cursor with the given `id` from the DOM.

- `id` _string_: the ID of the cursor to remove

#### `update`

```typescript
update(): void;
```

Redraws all of the cursors in the DOM.

#### `clearCursors`

```typescript
clearCursors(): void;
```

Removes all the cursors from the DOM.

#### `toggleFlag`

```typescript
toggleFlag(id: string, shouldShow?: boolean): void;
```

Toggles display of the flag for the cursor with the given `id`.

- `id` _string_: the ID of the cursor whose flag should be toggled
- `shouldShow` _boolean_ (optional): if set to `true`, will display the flag. If set to `false`, will hide it. If omitted, the flag's display state will be toggled.

#### `cursors`

```typescript
cursors(): Cursor[];
```

Returns an array of all the `Cursor` objects in the DOM in no particular order.

#### `destroy`

```typescript
destroy(): void;
```

Cleans up the QuillCursors instance: removes all cursors from the DOM, unregisters all event listeners (scroll, touchstart, text-change, selection-change), disconnects the ResizeObserver, and removes the cursors container element. Call this when tearing down the editor to avoid memory leaks.

Additionally, `QuillCursors` will detect when the Quill container has been removed from the DOM and call `destroy()` automatically. In most cases, explicit teardown is not needed.

## RTL Support

`quill-cursors` automatically detects right-to-left text direction (e.g. Hebrew, Arabic) and positions cursors and flags at the correct character edge. No additional configuration is required.

## CSP / Shadow DOM

The default bundle (`quill-cursors`) injects CSS via inline `<style>` tags at runtime. This violates
[Content Security Policy (CSP)](https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP) rules that forbid
`unsafe-inline` styles, and can cause issues in Shadow DOM environments where global style injection
doesn't reach the shadow root.

To support these use cases, `quill-cursors` provides separate builds:

### Dist files

| File | Description |
|---|---|
| `dist/quill-cursors.js` | Full bundle with inline style injection (default) |
| `dist/quill-cursors.core.js` | JS-only bundle, no style injection |
| `dist/quill-cursors.min.css` | Standalone CSS file with all cursor styles |

Both bundles are ES modules.

### Import examples

**Full bundle** (existing behavior, unchanged):

```javascript
import QuillCursors from 'quill-cursors';
```

**CSP-safe: JS only + separate CSS** (load styles via `<link>` tag or your bundler):

```javascript
import QuillCursors from 'quill-cursors/core';
import 'quill-cursors/css';
```

**CSP-safe usage without a bundler:**

```html
<link rel="stylesheet" href="quill-cursors.min.css">
<script type="module">
  import QuillCursors from './quill-cursors.core.js';
</script>
```

**Shadow DOM: JS only, inject CSS into shadow root manually:**

```javascript
import QuillCursors from 'quill-cursors/core';

// Load the CSS file and inject it into your shadow root
const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = 'path/to/quill-cursors.min.css';
shadowRoot.appendChild(link);
```

Selection highlights are styled with
[constructable stylesheets](https://developer.mozilla.org/en-US/docs/Web/API/CSSStyleSheet/CSSStyleSheet)
adopted into the editor's document (or shadow root). These are not inline
styles, so they work under strict CSP in **both** bundles, and automatically
end up in the correct shadow root.

## License

This code is available under the [MIT license](LICENSE-MIT.txt).
