import {IQuillCursorsResolvedOptions} from './i-quill-cursors-options.js';
import IQuillRange from './i-range.js';
import {ICoordinates} from './i-coordinates.js';
import ICursorHighlight from './i-cursor-highlight.js';
import CursorHighlight from './cursor-highlight.js';
import NoOpCursorHighlight from './no-op-cursor-highlight.js';

export default class Cursor {
  public static readonly CONTAINER_ELEMENT_TAG = 'SPAN';
  public static readonly SELECTION_ELEMENT_TAG = 'SPAN';
  public static readonly CURSOR_CLASS = 'ql-cursor';
  public static readonly SELECTION_CLASS = 'ql-cursor-selections';
  public static readonly SELECTION_BLOCK_CLASS = 'ql-cursor-selection-block';
  public static readonly CARET_CLASS = 'ql-cursor-caret';
  public static readonly CARET_CONTAINER_CLASS = 'ql-cursor-caret-container';
  public static readonly CONTAINER_HOVER_CLASS = 'hover';
  public static readonly CONTAINER_NO_POINTER_CLASS = 'no-pointer';
  public static readonly FLAG_CLASS = 'ql-cursor-flag';
  public static readonly FLAG_FLIPPED_CLASS = 'flag-flipped';
  public static readonly NAME_CLASS = 'ql-cursor-name';
  public static readonly HIDDEN_CLASS = 'hidden';
  public static readonly NO_DELAY_CLASS = 'no-delay';

  public readonly id: string;
  public readonly name: string;
  public readonly color: string;
  public range: IQuillRange | null = null;
  public readonly highlightName: string;

  // Assigned by build(), which runs before any other method is used.
  private _el!: HTMLElement;
  private _selectionEl!: HTMLElement;
  private _caretEl!: HTMLElement;
  private _flagEl!: HTMLElement;
  private _hideDelay!: string;
  private _hideSpeedMs!: number;
  private _positionFlag?: (flag: HTMLElement, caretRectangle: ClientRect, container: ClientRect) => void;
  private _domListenerController = new AbortController();
  private readonly _highlight: ICursorHighlight;

  public constructor(id: string, name: string, color: string) {
    this.id = id;
    this.name = name;
    this.color = color;
    this._highlight = CursorHighlight.isSupported() ?
        new CursorHighlight(color) :
        new NoOpCursorHighlight();
    this.highlightName = this._highlight.name;
    this.toggleNearCursor = this.toggleNearCursor.bind(this);
    this._toggleOpenedCursor = this._toggleOpenedCursor.bind(this);
    this._setHoverState = this._setHoverState.bind(this);
  }

  public build(options: IQuillCursorsResolvedOptions): HTMLElement {
    const element = document.createElement(Cursor.CONTAINER_ELEMENT_TAG);
    element.classList.add(Cursor.CURSOR_CLASS);
    element.id = `ql-cursor-${this.id}`;
    element.innerHTML = options.template;
    const selectionElement = element.getElementsByClassName(Cursor.SELECTION_CLASS)[0] as HTMLElement;
    const caretContainerElement = element.getElementsByClassName(Cursor.CARET_CONTAINER_CLASS)[0] as HTMLElement;
    const caretElement = caretContainerElement.getElementsByClassName(Cursor.CARET_CLASS)[0] as HTMLElement;
    const flagElement = element.getElementsByClassName(Cursor.FLAG_CLASS)[0] as HTMLElement;

    flagElement.style.backgroundColor = this.color;
    caretElement.style.backgroundColor = this.color;

    element.getElementsByClassName(Cursor.NAME_CLASS)[0].textContent = this.name;

    this._hideDelay = `${options.hideDelayMs}ms`;
    this._hideSpeedMs = options.hideSpeedMs;
    this._positionFlag = options.positionFlag;
    flagElement.style.transitionDelay = this._hideDelay;
    flagElement.style.transitionDuration = `${this._hideSpeedMs}ms`;

    this._el = element;
    this._selectionEl = selectionElement;
    this._caretEl = caretContainerElement;
    this._flagEl = flagElement;
    this._domListenerController.abort();
    this._domListenerController = new AbortController();

    caretContainerElement.addEventListener(
      'mouseover',
      this._setHoverState,
      {passive: true, signal: this._domListenerController.signal},
    );

    return this._el;
  }

  public show(): void {
    this._el.classList.remove(Cursor.HIDDEN_CLASS);
    this._highlight.setVisible(true);
  }

  // The highlight lives in the global registry, not in this hidden container,
  // so it is toggled through its stylesheet instead of the hidden class.
  public hide(): void {
    this._el.classList.add(Cursor.HIDDEN_CLASS);
    this._highlight.setVisible(false);
  }

  public remove(): void {
    this._domListenerController.abort();
    this._highlight.detach();
    this._el.remove();
  }

  public toggleNearCursor(pointX: number, pointY: number): boolean {
    const {left, right, top, bottom} = this._getCoordinates();

    const isXNear = pointX >= left && pointX <= right;
    const isYNear = pointY >= top && pointY <= bottom;
    const shouldShow = isXNear && isYNear;

    this._caretEl.classList.toggle(Cursor.CONTAINER_HOVER_CLASS, shouldShow);

    return shouldShow;
  }

  public toggleFlag(shouldShow?: boolean): void {
    const isShown = this._caretEl.classList.toggle(Cursor.CONTAINER_HOVER_CLASS, shouldShow);
    if (isShown) return;

    this._flagEl.classList.add(Cursor.NO_DELAY_CLASS);
    // We have to wait for the animation before we can put the delay back
    setTimeout(() => this._flagEl.classList.remove(Cursor.NO_DELAY_CLASS), this._hideSpeedMs);
  }

  public updateCaret(rectangle: ClientRect, container: ClientRect): void {
    this._caretEl.style.top = `${rectangle.top}px`;
    this._caretEl.style.left = `${rectangle.left}px`;
    this._caretEl.style.height = `${rectangle.height}px`;

    if (this._positionFlag) {
      this._positionFlag(this._flagEl, rectangle, container);
    } else {
      this._updateCaretFlag(rectangle, container);
    }
  }

  public setSelectionRange(range: Range | null): void {
    this._highlight.setRange(range, this._el.getRootNode());
  }

  // Custom highlights cannot paint over embeds, so embeds in the selection
  // (inline like images, block like videos) get a tinted overlay instead.
  public updateEmbedSelections(rectangles: ClientRect[], container: ClientRect): void {
    if (!this._selectionEl) return; // custom template without a selections element

    this._selectionEl.innerHTML = '';
    rectangles
      .filter((rectangle: ClientRect) => rectangle.width && rectangle.height)
      .forEach((rectangle: ClientRect) => {
        this._selectionEl.appendChild(this._selectionBlock(rectangle, container));
      });
  }

  private _setHoverState(): void {
    document.addEventListener(
      'mousemove',
      this._toggleOpenedCursor,
      {passive: true, signal: this._domListenerController.signal},
    );
  }

  private _toggleOpenedCursor(e: MouseEvent): void {
    const shouldShow = this.toggleNearCursor(e.clientX, e.clientY);
    this._caretEl.classList.toggle(Cursor.CONTAINER_NO_POINTER_CLASS, shouldShow);
    if (!shouldShow) document.removeEventListener('mousemove', this._toggleOpenedCursor);
  }

  private _getCoordinates(): ICoordinates {
    return this._caretEl.getBoundingClientRect();
  }

  private _selectionBlock(rectangle: ClientRect, container: ClientRect): HTMLElement {
    const element = document.createElement(Cursor.SELECTION_ELEMENT_TAG);

    element.classList.add(Cursor.SELECTION_BLOCK_CLASS);
    element.style.top = `${rectangle.top - container.top}px`;
    element.style.left = `${rectangle.left - container.left}px`;
    element.style.width = `${rectangle.width}px`;
    element.style.height = `${rectangle.height}px`;
    element.style.backgroundColor = this.color;

    return element;
  }

  private _updateCaretFlag(caretRectangle: ClientRect, container: ClientRect): void {
    this._flagEl.style.width = '';
    const flagRect = this._flagEl.getBoundingClientRect();

    this._flagEl.classList.remove(Cursor.FLAG_FLIPPED_CLASS);
    if (caretRectangle.left > container.width - flagRect.width) {
      this._flagEl.classList.add(Cursor.FLAG_FLIPPED_CLASS);
    }
    this._flagEl.style.left = `${caretRectangle.left}px`;
    this._flagEl.style.top = `${caretRectangle.top}px`;
    // Chrome has an issue when doing translate3D with non integer width, this ceil is to overcome it.
    this._flagEl.style.width = `${Math.ceil(flagRect.width)}px`;
  }
}
