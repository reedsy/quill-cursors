import IQuillCursorsOptions, {IQuillCursorsResolvedOptions} from './i-quill-cursors-options.js';
import Cursor from './cursor.js';
import IQuillRange from './i-range.js';
import CursorHighlight from './cursor-highlight.js';
import template from './template.js';
import Delta from 'quill-delta';

export default class QuillCursors {
  public static DEFAULTS: IQuillCursorsResolvedOptions = {
    template,
    containerClass: 'ql-cursors',
    selectionChangeSource: 'api',
    hideDelayMs: 3000,
    hideSpeedMs: 400,
  };

  public readonly quill: any;
  public readonly options: IQuillCursorsResolvedOptions;

  private readonly _cursors: {[id: string]: Cursor} = {};
  private readonly _container: HTMLElement;
  private readonly _boundsContainer: HTMLElement;
  private readonly _editor: HTMLElement;
  private _currentSelection: IQuillRange;
  private _isObserving = false;
  private _destroyed = false;
  private _resizeObserver: ResizeObserver | null = null;
  private _touchTimerIds: ReturnType<typeof setTimeout>[] = [];
  private _quillListeners: Array<{event: string; wrapped: (...args: any[]) => void}> = [];
  private readonly _domListenerController = new AbortController();

  public constructor(quill: any, options: IQuillCursorsOptions = {}) {
    CursorHighlight.warnIfUnsupported();
    this.quill = quill;
    this.options = this._setDefaults(options);
    this._container = this.quill.addContainer(this.options.containerClass);
    this._boundsContainer = this.options.boundsContainer || this.quill.container;
    this._editor = this.quill.root;
    this._currentSelection = this.quill.getSelection();

    this._registerSelectionChangeListeners();
    this._registerTextChangeListener();
    this._registerDomListeners();
  }

  public createCursor(id: string, name: string, color: string): Cursor {
    let cursor = this._cursors[id];

    if (!cursor) {
      cursor = new Cursor(id, name, color);
      this._cursors[id] = cursor;
      const element = cursor.build(this.options);
      this._container.appendChild(element);
    }

    return cursor;
  }

  public moveCursor(id: string, range: IQuillRange | null): void {
    const cursor = this._cursors[id];
    if (!cursor) {
      return;
    }

    cursor.range = range;
    this._updateCursor(cursor);
  }

  public removeCursor(id: string): void {
    const cursor = this._cursors[id];
    if (!cursor) {
      return;
    }

    cursor.remove();
    delete this._cursors[id];
  }

  public update(): void {
    this.cursors().forEach((cursor: Cursor) => this._updateCursor(cursor));
  }

  public clearCursors(): void {
    this.cursors().forEach((cursor: Cursor) => this.removeCursor(cursor.id));
  }

  public toggleFlag(id: string, shouldShow?: boolean): void {
    const cursor = this._cursors[id];
    if (!cursor) {
      return;
    }

    cursor.toggleFlag(shouldShow);
  }

  public cursors(): Cursor[] {
    return Object.keys(this._cursors)
      .map((key) => this._cursors[key]);
  }

  public destroy(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    this.clearCursors();
    this._touchTimerIds.forEach((id) => clearTimeout(id));
    this._touchTimerIds = [];
    this._quillListeners.forEach(({event, wrapped}) => this.quill.off(event, wrapped));
    this._quillListeners = [];
    this._domListenerController.abort();
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this._isObserving = false;
    this._container.parentNode?.removeChild(this._container);
  }

  private readonly _onScroll = (): void => {
    this._repositionCursors();
  };

  // Highlights are repainted natively by the browser on scroll/resize; only
  // the absolutely-positioned carets, flags and embed overlays go stale, so
  // skip the range rebuild and its needless highlight repaints.
  private _repositionCursors(): void {
    this.cursors().forEach((cursor: Cursor) => this._updateCursor(cursor, true));
  }

  private readonly _handleCursorTouch = (e: MouseEvent): void => {
    this.cursors().forEach((cursor) => {
      cursor.toggleNearCursor(e.pageX, e.pageY);
      const timerId = setTimeout(() => {
        const index = this._touchTimerIds.indexOf(timerId);
        if (index !== -1) this._touchTimerIds.splice(index, 1);
        cursor.toggleFlag(false);
      }, this.options.hideDelayMs);
      this._touchTimerIds.push(timerId);
    });
  };

  private _addQuillListener(event: string, handler: (...args: any[]) => void): void {
    const wrapped = (...args: any[]): void => {
      if (this.quill.constructor.find(this.quill.container)) {
        handler(...args);
        return;
      }
      this.destroy();
    };
    this.quill.on(event, wrapped);
    this._quillListeners.push({event, wrapped});
  }

  private _addDomListener(
    target: HTMLElement | Document,
    event: string,
    handler: EventListener,
    options?: AddEventListenerOptions,
  ): void {
    const wrapped: EventListener = (...args: Parameters<EventListener>): void => {
      if (this.quill.constructor.find(this.quill.container)) {
        handler(...args);
        return;
      }
      this.destroy();
    };
    target.addEventListener(event, wrapped, {...options, signal: this._domListenerController.signal});
  }

  private _registerSelectionChangeListeners(): void {
    this._addQuillListener(
      this.quill.constructor.events.SELECTION_CHANGE,
      (selection: IQuillRange) => {
        this._currentSelection = selection;
      },
    );
  }

  private _registerTextChangeListener(): void {
    this._addQuillListener(
      this.quill.constructor.events.TEXT_CHANGE,
      (delta: Delta) => {
        this._handleTextChange(delta);
      },
    );
  }

  private _registerDomListeners(): void {
    // Scroll events from nested elements do not bubble to the editor.
    this._addDomListener(this._editor, 'scroll', this._onScroll, {capture: true, passive: true});
    this._addDomListener(this._editor, 'touchstart', this._handleCursorTouch as EventListener, {passive: true});
    this._addDomListener(document, 'mouseup', this._onDocumentMouseUp);
  }

  // Quill ends a selection drag on a mouseup inside document.body. A release
  // outside body (outside the window, or below a short page) targets <html>,
  // so Quill misses it: it never emits the selection, and ignores
  // selectionchange until its next mouseup. End the drag for it, as its own
  // mouseup handler would.
  private readonly _onDocumentMouseUp = (event: Event): void => {
    const selection = this.quill.selection;
    if (!selection.mouseDown || document.body.contains(event.target as Node)) return;
    selection.mouseDown = false;
    selection.update(this.quill.constructor.sources.USER);
  };

  private _registerResizeObserver(): void {
    if (this._destroyed || this._isObserving) return;
    const editor = this._editor;

    this._resizeObserver = new ResizeObserver(([entry]: ResizeObserverEntry[]) => {
      if (!entry.target.isConnected) {
        if (this._resizeObserver) {
          this._resizeObserver.disconnect();
          this._resizeObserver = null;
        }
        this._isObserving = false;
        return;
      }
      this._repositionCursors();
    });

    this._resizeObserver.observe(editor);
    this._isObserving = true;
  }

  private _updateCursor(cursor: Cursor, positionsOnly = false): void {
    this._registerResizeObserver();

    if (!cursor.range) {
      return cursor.hide();
    }

    const range = cursor.range;
    const startIndex = this._indexWithinQuillBounds(range.index);
    const endIndex = this._indexWithinQuillBounds(range.index + range.length);

    const startLeaf = this.quill.getLeaf(startIndex);
    const endLeaf = this.quill.getLeaf(endIndex);

    if (!this._leafIsValid(startLeaf) || !this._leafIsValid(endLeaf)) {
      return cursor.hide();
    }

    cursor.show();

    const containerRectangle = this._boundsContainer.getBoundingClientRect();

    let endBounds = this.quill.getBounds(endIndex);
    const isRtl = this._isRtl(endLeaf[0].domNode.parentElement);
    if (isRtl) {
      endBounds = this._adjustBoundsForRtl(endBounds, endLeaf);
    }
    cursor.updateCaret(endBounds, containerRectangle);
    cursor.updateEmbedSelections(this._embedRectangles(range), containerRectangle);

    if (positionsOnly) {
      return;
    }

    cursor.setSelectionRange(this._selectionRange(range, startLeaf, endLeaf));
  }

  // Quill's getBounds() returns width:0 for cursor positions, losing the
  // character width needed to compute the correct RTL caret position.
  // This method computes the correct position directly from the DOM.
  private _adjustBoundsForRtl(bounds: any, leaf: any[]): any {
    const node = leaf[0].domNode;
    const offset = leaf[1];

    if (!(node instanceof Text) || node.data.length === 0) {
      return bounds;
    }

    const charRect = this._getCharacterRectAtCursor(node, offset);
    const containerRect = this.quill.container.getBoundingClientRect();

    // For RTL: at start/middle positions, cursor goes at right edge of character;
    // at end of text node, cursor goes at left edge of last character.
    const caretX = offset < node.data.length ? charRect.right : charRect.left;

    return {
      ...bounds,
      left: caretX - containerRect.left,
    };
  }

  private _getCharacterRectAtCursor(node: Text, offset: number): DOMRect {
    const range = document.createRange();
    if (offset < node.data.length) {
      range.setStart(node, offset);
      range.setEnd(node, offset + 1);
    } else {
      range.setStart(node, offset - 1);
      range.setEnd(node, offset);
    }
    return range.getBoundingClientRect();
  }

  private _isRtl(element: Element | null): boolean {
    if (!element) return false;
    return window.getComputedStyle(element).direction === 'rtl';
  }

  private _indexWithinQuillBounds(index: number): number {
    const quillLength = this.quill.getLength();
    const maxQuillIndex = quillLength ? quillLength - 1 : 0;
    index = Math.max(index, 0);
    index = Math.min(index, maxQuillIndex);
    return index;
  }

  private _leafIsValid(leaf: any): boolean {
    return leaf && leaf[0] && leaf[0].domNode && leaf[1] >= 0;
  }

  private _handleTextChange(delta: Delta): void {
    // Wrap in a timeout to give the text change an opportunity to finish
    // before checking for the current selection
    window.setTimeout(() => {
      if (this._destroyed) return;
      if (this.options.transformOnTextChange) {
        this._transformCursors(delta);
      }

      if (this.options.selectionChangeSource) {
        this._emitSelection();
        this.update();
      }
    });
  }

  private _emitSelection(): void {
    this.quill.emitter.emit(
      this.quill.constructor.events.SELECTION_CHANGE,
      this.quill.getSelection(),
      this._currentSelection,
      this.options.selectionChangeSource,
    );
  }

  private _setDefaults(options: IQuillCursorsOptions): IQuillCursorsResolvedOptions {
    return {
      ...options,
      template: options.template || QuillCursors.DEFAULTS.template,
      containerClass: options.containerClass || QuillCursors.DEFAULTS.containerClass,
      selectionChangeSource: options.selectionChangeSource === null ?
        null :
        options.selectionChangeSource || QuillCursors.DEFAULTS.selectionChangeSource,
      hideDelayMs: QuillCursors._integerOr(options.hideDelayMs, QuillCursors.DEFAULTS.hideDelayMs),
      hideSpeedMs: QuillCursors._integerOr(options.hideSpeedMs, QuillCursors.DEFAULTS.hideSpeedMs),
      transformOnTextChange: !!options.transformOnTextChange,
    };
  }

  private static _integerOr(value: number | undefined, fallback: number): number {
    return Number.isInteger(value) ? value as number : fallback;
  }

  // The Highlight API paints a multi-line Range like a native selection, so a
  // single Range per cursor is enough.
  private _selectionRange(quillRange: IQuillRange, startLeaf: any[], endLeaf: any[]): Range | null {
    if (!quillRange.length) {
      return null;
    }

    const range = document.createRange();
    const [startBlot, startOffset] = startLeaf;
    const [endBlot, endOffset] = endLeaf;

    if (startBlot.domNode.nodeType === Node.TEXT_NODE) {
      range.setStart(startBlot.domNode, startOffset);
    } else {
      range.setStartBefore(startBlot.domNode);
    }

    if (endBlot.domNode.nodeType === Node.TEXT_NODE) {
      range.setEnd(endBlot.domNode, endOffset);
    } else {
      range.setEndAfter(endBlot.domNode);
    }

    return range.collapsed ? null : range;
  }

  // The Highlight API only paints text, so embed leaves in the selection get
  // tinted overlay rectangles. Any childless blot with a non-text DOM node is
  // an embed: inline (images) or block (videos), stock or custom.
  private _embedRectangles(range: IQuillRange): ClientRect[] {
    if (!range.length) {
      return [];
    }

    const embeds = this.quill.scroll.descendants(
      (blot: any) => !blot.children && blot.domNode.nodeType !== Node.TEXT_NODE,
      range.index,
      range.length,
    );

    return embeds.map((blot: any) => blot.domNode.getBoundingClientRect());
  }

  private _transformCursors(delta: Delta): void {
    delta = new Delta(delta);

    this.cursors().forEach((cursor: Cursor) => {
      if (!cursor.range) return;
      cursor.range.index = delta.transformPosition(cursor.range.index);
      this._updateCursor(cursor);
    });
  }
}
