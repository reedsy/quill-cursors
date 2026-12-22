import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import Cursor from './cursor.js';
import {IQuillCursorsResolvedOptions} from './i-quill-cursors-options.js';

describe('Cursor', () => {
  let template: string;
  let options: IQuillCursorsResolvedOptions;

  beforeEach(() => {
    template = `
      <span class="ql-cursor-selections"></span>
      <span class="ql-cursor-caret-container">
        <span class="ql-cursor-caret"></span>
      </span>
      <div class="ql-cursor-flag">
        <small class="ql-cursor-name"></small>
        <span class="ql-cursor-flag-flap"></span>
      </div>
    `;

    options = {
      template: template,
      hideDelayMs: 100,
      hideSpeedMs: 200,
      containerClass: 'ql-cursors',
      selectionChangeSource: 'api',
    };

    vi.useFakeTimers();
  });

  it('stores constructor parameters', () => {
    const cursor = new Cursor('abc', 'Joe Bloggs', 'red');

    expect(cursor.id).toBe('abc');
    expect(cursor.name).toBe('Joe Bloggs');
    expect(cursor.color).toBe('red');
  });

  it('builds the cursor element', () => {
    const element = new Cursor('abc', 'Jane Bloggs', 'red').build(options);

    const expected = document.createElement('div');
    expected.innerHTML = `
      <span class="ql-cursor-selections"></span>
      <span class="ql-cursor-caret-container">
        <span class="ql-cursor-caret" style="background-color: red;"></span>
      </span>
      <div class="ql-cursor-flag" style="background-color: red; transition-delay: 100ms; transition-duration: 200ms;">
        <small class="ql-cursor-name">Jane Bloggs</small>
        <span class="ql-cursor-flag-flap"></span>
      </div>
    `;
    expect(element.innerHTML).toContain(expected.innerHTML);
  });

  it('tolerates templates without a selections element', () => {
    options.template = `
      <span class="ql-cursor-caret-container">
        <span class="ql-cursor-caret"></span>
      </span>
      <div class="ql-cursor-flag">
        <small class="ql-cursor-name"></small>
      </div>
    `;
    const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
    cursor.build(options);

    const rectangle: any = {top: 10, left: 10, width: 100, height: 20};
    const container: any = {top: 0, left: 0, width: 500, height: 500};
    expect(() => cursor.updateEmbedSelections([rectangle], container)).not.toThrow();
  });

  it('adds the ID to the element', () => {
    const element = new Cursor('abc', 'Jane Bloggs', 'red').build(options);
    expect(element.id).toBe('ql-cursor-abc');
  });

  it('toggles element visibility', () => {
    const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
    const element = cursor.build(options);
    expect(element.classList.contains('hidden')).toBe(false);

    cursor.hide();
    expect(element.classList.contains('hidden')).toBe(true);

    cursor.show();
    expect(element.classList.contains('hidden')).toBe(false);
  });

  it('removes the element from the DOM', () => {
    const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
    const element = cursor.build(options);
    const parent = document.createElement('DIV');
    document.body.appendChild(parent);

    expect(document.contains(element)).toBe(false);
    parent.appendChild(element);
    expect(document.contains(element)).toBe(true);

    cursor.remove();
    expect(document.contains(element)).toBe(false);
  });

  it('exposes a unique highlight name', () => {
    const first = new Cursor('abc', 'Jane Bloggs', 'red');
    const second = new Cursor('def', 'Joe Bloggs', 'blue');

    expect(first.highlightName).toMatch(/^ql-cursor-highlight-\d+$/);
    expect(first.highlightName).not.toBe(second.highlightName);
  });

  it('uses a no-op highlight when the Highlight API is unsupported', () => {
    const highlight = (globalThis as any).Highlight;
    delete (globalThis as any).Highlight;
    try {
      const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      cursor.build(options);

      expect(cursor.highlightName).toBe('');
      expect(() => cursor.setSelectionRange(document.createRange())).not.toThrow();
      expect((CSS as any).highlights.size).toBe(0);
    } finally {
      (globalThis as any).Highlight = highlight;
    }
  });

  describe('embed selections', () => {
    let cursor: Cursor;
    let element: HTMLElement;
    let container: any;

    beforeEach(() => {
      cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      element = cursor.build(options);
      container = {top: 5, left: 5, width: 2000, height: 2000};
    });

    it('draws a tinted block over each rectangle', () => {
      cursor.updateEmbedSelections([
        {top: 10, left: 20, width: 100, height: 50},
        {top: 100, left: 20, width: 200, height: 80},
      ] as any, container);

      const blocks = element.getElementsByClassName(Cursor.SELECTION_BLOCK_CLASS);
      expect(blocks).toHaveLength(2);
      expect(getComputedStyle(blocks[0]).top).toBe('5px');
      expect(getComputedStyle(blocks[0]).left).toBe('15px');
      expect(getComputedStyle(blocks[0]).width).toBe('100px');
      expect(getComputedStyle(blocks[0]).height).toBe('50px');
      expect(getComputedStyle(blocks[0]).backgroundColor).toBe('rgb(255, 0, 0)');
    });

    it('clears previous blocks on update', () => {
      cursor.updateEmbedSelections([{top: 10, left: 20, width: 100, height: 50}] as any, container);
      cursor.updateEmbedSelections([], container);

      expect(element.getElementsByClassName(Cursor.SELECTION_BLOCK_CLASS)).toHaveLength(0);
    });

    it('skips rectangles without an area', () => {
      cursor.updateEmbedSelections([
        {top: 10, left: 20, width: 0, height: 50},
        {top: 10, left: 20, width: 100, height: 0},
      ] as any, container);

      expect(element.getElementsByClassName(Cursor.SELECTION_BLOCK_CLASS)).toHaveLength(0);
    });
  });

  describe('selection range highlight', () => {
    let cursor: Cursor;
    let element: HTMLElement;

    beforeEach(() => {
      cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      element = cursor.build(options);
      document.body.appendChild(element);
    });

    afterEach(() => {
      if (element.parentNode) element.parentNode.removeChild(element);
    });

    it('registers the range in the highlight registry', () => {
      const range = document.createRange();

      cursor.setSelectionRange(range);

      const registered: any = (CSS as any).highlights.get(cursor.highlightName);
      expect(registered.has(range)).toBe(true);
    });

    it('adopts a stylesheet with the cursor color', () => {
      cursor.setSelectionRange(document.createRange());

      const sheets: any[] = (document as any).adoptedStyleSheets;
      expect(sheets).toHaveLength(1);
      expect(sheets[0].cssText).toContain('color-mix(in srgb, red calc(var(--ql-cursor-selection-fade, 0.3) * 100%)');
    });

    it('empties the highlight when passed null', () => {
      cursor.setSelectionRange(document.createRange());
      cursor.setSelectionRange(null);

      const registered: any = (CSS as any).highlights.get(cursor.highlightName);
      expect(registered.size).toBe(0);
    });

    it('hides the highlight without losing the selection', () => {
      const range = document.createRange();
      cursor.setSelectionRange(range);

      cursor.hide();

      const sheets: any[] = (document as any).adoptedStyleSheets;
      expect(sheets[0].disabled).toBe(true);
      expect((CSS as any).highlights.get(cursor.highlightName).has(range)).toBe(true);

      cursor.show();

      expect(sheets[0].disabled).toBe(false);
    });

    it('unregisters the highlight when the cursor is removed', () => {
      cursor.setSelectionRange(document.createRange());

      cursor.remove();

      expect((CSS as any).highlights.has(cursor.highlightName)).toBe(false);
      expect((document as any).adoptedStyleSheets).toHaveLength(0);
    });
  });

  it('updates the caret position', () => {
    const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
    const element = cursor.build(options);

    const rectangle: any = {
      top: 100,
      left: 200,
      height: 50,
    };

    const boundRectangle: any = {
      top: 0,
      left: 0,
      height: 50000,
      width: 50000,
    };

    cursor.updateCaret(rectangle, boundRectangle);

    const caretContainer = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];
    expect(getComputedStyle(caretContainer).top).toBe('100px');
    expect(getComputedStyle(caretContainer).left).toBe('200px');
    expect(getComputedStyle(caretContainer).height).toBe('50px');

    const flag = element.getElementsByClassName(Cursor.FLAG_CLASS)[0];
    expect(getComputedStyle(flag).top).toBe('100px');
    expect(getComputedStyle(flag).left).toBe('200px');
  });

  it('updates the caret position flipping flag', () => {
    const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
    const element = cursor.build(options);

    const rectangle: any = {
      top: 100,
      left: 700,
      height: 50,
    };

    const boundRectangle: any = {
      top: 0,
      left: 0,
      height: 50000,
      width: 550,
    };

    cursor.updateCaret(rectangle, boundRectangle);

    const caretContainer = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];
    expect(getComputedStyle(caretContainer).top).toBe('100px');
    expect(getComputedStyle(caretContainer).left).toBe('700px');
    expect(getComputedStyle(caretContainer).height).toBe('50px');

    const flag = element.getElementsByClassName(Cursor.FLAG_CLASS)[0];
    expect(getComputedStyle(flag).top).toBe('100px');
    expect(getComputedStyle(flag).left).toBe('700px');
    expect(flag.classList.contains(Cursor.FLAG_FLIPPED_CLASS)).toBe(true);
  });

  it('updates flag with custom position method', () => {
    const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
    options.positionFlag = vi.fn();
    cursor.build(options);

    const rectangle: any = {
      top: 100,
      left: 200,
      height: 50,
    };

    const boundRectangle: any = {
      top: 0,
      left: 0,
      height: 50000,
      width: 50000,
    };

    cursor.updateCaret(rectangle, boundRectangle);

    expect(options.positionFlag).toHaveBeenCalled();
  });

  it('toggles the flag display', () => {
    const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
    const element = cursor.build(options);
    const flag = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];

    expect(flag.classList.contains(Cursor.CONTAINER_HOVER_CLASS)).toBe(false);
    cursor.toggleFlag(true);
    expect(flag.classList.contains(Cursor.CONTAINER_HOVER_CLASS)).toBe(true);
    cursor.toggleFlag(false);
    expect(flag.classList.contains(Cursor.CONTAINER_HOVER_CLASS)).toBe(false);
    cursor.toggleFlag();
    expect(flag.classList.contains(Cursor.CONTAINER_HOVER_CLASS)).toBe(true);
  });

  it('removes the delay when actively hiding the flag', () => {
    const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
    const element = cursor.build(options);
    const flag = element.getElementsByClassName(Cursor.FLAG_CLASS)[0];

    cursor.toggleFlag(true);
    cursor.toggleFlag(false);
    expect(flag.classList.contains(Cursor.NO_DELAY_CLASS)).toBe(true);
    vi.advanceTimersByTime(options.hideSpeedMs);
    expect(flag.classList.contains(Cursor.NO_DELAY_CLASS)).toBe(false);
  });

  describe('mouse move handlers', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('add listener to document by mouse over', () => {
      vi.spyOn(document, 'addEventListener');
      const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      const element = cursor.build(options);
      const container = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];
      const mouseEvent = new MouseEvent('mouseover');
      container.dispatchEvent(mouseEvent);
      expect(document.addEventListener).toHaveBeenCalledWith(
        'mousemove',
        expect.any(Function),
        expect.objectContaining({passive: true}),
      );
    });

    it('keep flag opened if the pointer is near cursor', () => {
      vi.spyOn(document, 'addEventListener');
      const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      const element = cursor.build(options);
      const container = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];
      const mouseEvent = new MouseEvent('mouseover', {
        clientX: 0,
        clientY: 0,
      }) as any;
      const mouseMoveEvent = new MouseEvent('mousemove', {
        clientX: 0,
        clientY: 0,
      }) as any;
      container.dispatchEvent(mouseEvent);
      document.dispatchEvent(mouseMoveEvent);
      expect(container.classList.contains(Cursor.CONTAINER_NO_POINTER_CLASS)).toBe(true);
    });

    it('hide flag if the pointer is not near cursor', () => {
      vi.spyOn(document, 'addEventListener');
      const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      const element = cursor.build(options);
      const container = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];
      const mouseEvent = new MouseEvent('mouseover', {
        clientX: 10,
        clientY: 10,
      }) as any;
      const mouseMoveEvent = new MouseEvent('mousemove', {
        clientX: 10,
        clientY: 10,
      }) as any;
      container.dispatchEvent(mouseEvent);
      document.dispatchEvent(mouseMoveEvent);
      expect(container.classList.contains(Cursor.CONTAINER_NO_POINTER_CLASS)).toBe(false);
    });

    it('stops listening to mousemove events when a hovered cursor is removed', () => {
      const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      const element = cursor.build(options);
      const container = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];
      const pointerOnCaret = {clientX: 0, clientY: 0};
      container.dispatchEvent(new MouseEvent('mouseover', pointerOnCaret));

      cursor.remove();

      document.dispatchEvent(new MouseEvent('mousemove', pointerOnCaret));
      expect(container.classList.contains(Cursor.CONTAINER_NO_POINTER_CLASS)).toBe(false);
    });

    it('stops listening to mouseover events when the cursor is removed', () => {
      vi.spyOn(document, 'addEventListener');
      const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      const element = cursor.build(options);
      const container = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];

      cursor.remove();

      container.dispatchEvent(new MouseEvent('mouseover'));
      expect(document.addEventListener).not.toHaveBeenCalled();
    });

    it('stops listening to mousemove events when a cursor hovered before being built again is removed', () => {
      const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      const firstElement = cursor.build(options);
      const pointerOnCaret = {clientX: 0, clientY: 0};
      firstElement.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0]
        .dispatchEvent(new MouseEvent('mouseover', pointerOnCaret));
      const element = cursor.build(options);
      const container = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];

      cursor.remove();

      document.dispatchEvent(new MouseEvent('mousemove', pointerOnCaret));
      expect(container.classList.contains(Cursor.CONTAINER_NO_POINTER_CLASS)).toBe(false);
    });

    it('reacts to hover when a removed cursor is built again', () => {
      const cursor = new Cursor('abc', 'Jane Bloggs', 'red');
      cursor.build(options);
      cursor.remove();

      const element = cursor.build(options);
      const container = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0];
      const pointerOnCaret = {clientX: 0, clientY: 0};
      container.dispatchEvent(new MouseEvent('mouseover', pointerOnCaret));
      document.dispatchEvent(new MouseEvent('mousemove', pointerOnCaret));

      expect(container.classList.contains(Cursor.CONTAINER_NO_POINTER_CLASS)).toBe(true);
    });
  });
});
