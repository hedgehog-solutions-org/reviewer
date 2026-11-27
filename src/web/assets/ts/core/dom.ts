// Finding and making elements. Elements are found by their BEM class.

export default class Dom {
  // The one element that matches; the page is broken if there is none.
  static find<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`the page has no ${selector}`);
    return element;
  }

  static findAll<T extends Element = HTMLElement>(
    selector: string,
    root: ParentNode = document,
  ): T[] {
    return Array.from(root.querySelectorAll<T>(selector));
  }

  // An element with a class and, optionally, its text: Dom.make('span', 'recent__name', 'Книга').
  static make<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className = '',
    text?: string,
  ): HTMLElementTagNameMap[K] {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  // The element itself for an element node, else its parent: where a selection point sits.
  static hostOf(node: Node): Element | null {
    return node instanceof Element ? node : node.parentElement;
  }

  // The closest element of `selector` around an event's target.
  static closest<T extends Element = HTMLElement>(event: Event, selector: string): T | null {
    return event.target instanceof Element ? event.target.closest<T>(selector) : null;
  }
}
