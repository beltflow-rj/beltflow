// DOM mínimo, em memória, só para o react-dom/client montar os componentes de verdade nos testes, sem
// navegador (o projeto não tem jsdom). Não é um navegador: sem eventos, sem layout, sem validação. O
// teste chama as props do React (`props(el).onClick`). Importe antes de react-dom/client.
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-this-alias */
const HTML = "http://www.w3.org/1999/xhtml";
class N {
  ownerDocument: any;
  nodeType: number;
  childNodes: any[] = [];
  parentNode: any = null;
  constructor(doc: any, type: number) {
    this.ownerDocument = doc;
    this.nodeType = type;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }
  get nextSibling() {
    const s = this.parentNode?.childNodes;
    return s ? (s[s.indexOf(this) + 1] ?? null) : null;
  }
  get isConnected() {
    let x: any = this;
    while (x.parentNode) x = x.parentNode;
    return x === this.ownerDocument;
  }
  appendChild(n: any) {
    n.parentNode?.removeChild(n);
    this.childNodes.push(n);
    n.parentNode = this;
    return n;
  }
  insertBefore(n: any, ref: any) {
    n.parentNode?.removeChild(n);
    this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, n);
    n.parentNode = this;
    return n;
  }
  removeChild(n: any) {
    this.childNodes.splice(this.childNodes.indexOf(n), 1);
    n.parentNode = null;
    return n;
  }
  contains(n: any) {
    for (let x = n; x; x = x.parentNode) if (x === this) return true;
    return false;
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(v: string) {
    this.childNodes = [];
    if (v !== "") this.appendChild(new T(this.ownerDocument, String(v)));
  }
  addEventListener() {}
  removeEventListener() {}
  dispatchEvent() {
    return true;
  }
}
class T extends N {
  data: string;
  constructor(doc: any, data: string) {
    super(doc, 3);
    this.data = data;
  }
  get nodeValue() {
    return this.data;
  }
  set nodeValue(v: string) {
    this.data = v;
  }
  override get textContent() {
    return this.data;
  }
  override set textContent(v: string) {
    this.data = v;
  }
}
class E extends N {
  tagName: string;
  nodeName: string;
  localName: string;
  namespaceURI: string;
  attrs = new Map<string, string>();
  style: any = { setProperty() {} };
  value: any = "";
  defaultValue: any = "";
  name = "";
  type = "";
  checked = false;
  defaultChecked = false;
  selected = false;
  defaultSelected = false;
  multiple = false;
  selectionStart = 0;
  selectionEnd = 0;
  constructor(doc: any, tag: string, ns: string) {
    super(doc, 1);
    this.localName = tag;
    this.tagName = this.nodeName = ns === HTML ? tag.toUpperCase() : tag;
    this.namespaceURI = ns;
    // Como no navegador: o valor do <select> é o da opção escolhida.
    if (tag === "select")
      Object.defineProperty(this, "value", {
        get: () => this.options.find((o) => o.selected)?.value ?? "",
        set: (value: string) => {
          for (const o of this.options) o.selected = o.value === value;
        },
      });
  }
  setAttribute(k: string, v: any) {
    this.attrs.set(k, String(v));
    if (k === "value" || k === "name" || k === "type") (this as any)[k] = String(v);
  }
  getAttribute(k: string) {
    return this.attrs.get(k) ?? null;
  }
  hasAttribute(k: string) {
    return this.attrs.has(k);
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
  blur() {}
  select() {
    this.selectionStart = 0;
    this.selectionEnd = String(this.value || this.defaultValue).length;
  }
  open = false;
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    props(this).onClose?.({});
  }
  scrollIntoView() {}
  closest(tag: string) {
    for (let x: any = this; x; x = x.parentNode) if (x.localName === tag) return x;
    return null;
  }
  all(): E[] {
    return this.childNodes.flatMap((c) => (c instanceof E ? [c, ...c.all()] : []));
  }
  get elements() {
    return { namedItem: (name: string) => this.all().find((e) => e.name === name) ?? null };
  }
  get options() {
    return this.all().filter((e) => e.localName === "option");
  }
  /** Só seletor de um atributo, [nome] ou [nome="valor"], ou uma lista de tags: "input, button". */
  querySelector(sel: string) {
    if (/^[a-z0-9]+(:not\(\[type="hidden"\]\))?(, [a-z0-9]+)*$/.test(sel))
      return (
        this.all().find((e) =>
          sel
            .split(", ")
            .some(
              (s) => s.split(":")[0] === e.localName && !(s.includes(":") && e.type === "hidden"),
            ),
        ) ?? null
      );
    const m = /^\[([\w-]+)(?:="(.*)")?\]$/.exec(sel);
    if (!m) throw new Error(`seletor fora do mini-dom: ${sel}`);
    return (
      this.all().find((e) =>
        m[2] === undefined
          ? e.hasAttribute(m[1]!)
          : // O React grava `name` e `type` como propriedade; no navegador, elas viram atributo.
            (e.getAttribute(m[1]!) ?? (m[1] === "name" || m[1] === "type" ? e[m[1]] : null)) ===
            m[2],
      ) ?? null
    );
  }
}
class D extends N {
  documentElement: E;
  body: E;
  activeElement: any;
  defaultView: any;
  constructor() {
    super(null, 9);
    this.ownerDocument = null;
    this.documentElement = new E(this, "html", HTML);
    this.appendChild(this.documentElement);
    this.body = this.documentElement.appendChild(new E(this, "body", HTML));
    this.activeElement = this.body;
  }
  createElement(tag: string) {
    return new E(this, tag, HTML);
  }
  createElementNS(ns: string, tag: string) {
    return new E(this, tag, ns);
  }
  createTextNode(s: string) {
    return new T(this, s);
  }
  createComment(s: string) {
    const c = new T(this, s);
    c.nodeType = 8;
    return c;
  }
  listeners: [string, (event: object) => void][] = [];
  override addEventListener(...[type, listener]: any[]) {
    this.listeners.push([type, listener]);
  }
  /** Avisa só quem ouve o documento: aqui, focar e digitar não disparam nada sozinhos. */
  emit(type: string) {
    for (const [name, listener] of this.listeners) if (name === type) listener({});
  }
  getElementById(id: string) {
    return this.documentElement.all().find((e) => e.getAttribute("id") === id) ?? null;
  }
}
const doc: any = new D();
const win: any = {
  document: doc,
  event: undefined,
  HTMLIFrameElement: class {},
  addEventListener() {},
  removeEventListener() {},
  getSelection: () => null,
  navigator: { userAgent: "node" },
  location: { protocol: "https:", href: "https://localhost/" },
};
doc.defaultView = win;
/** Quem está olhando se um elemento aparece na tela (IntersectionObserver). O mini-dom não tem layout: o teste diz. */
const watchers = new Set<{ target: any; tell: (entry: object) => void }>();
/** Avisa quem olha o elemento: `ratio` é quanto dele aparece, e `top`, onde ele começa na tela. */
export function sight(target: any, ratio: number, top: number) {
  for (const w of watchers)
    if (w.target === target)
      w.tell({ intersectionRatio: ratio, boundingClientRect: { height: 40, top } });
}
Object.assign(globalThis, {
  window: win,
  document: doc,
  HTMLElement: E,
  IntersectionObserver: class {
    watcher: { target: any; tell: (entry: object) => void };
    constructor(tell: (entries: object[]) => void) {
      this.watcher = { target: null, tell: (entry) => tell([entry]) };
    }
    observe(target: any) {
      this.watcher.target = target;
      watchers.add(this.watcher);
    }
    disconnect() {
      watchers.delete(this.watcher);
    }
  },
  getComputedStyle: () => ({ scrollPaddingTop: "64px" }),
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (f: any) => {
    f(0);
    return 0;
  },
  cancelAnimationFrame() {},
});
export { doc };
/** As props do React de um elemento montado (onClick, action). */
export function props(el: any): any {
  return el[Object.keys(el).find((k) => k.startsWith("__reactProps$"))!];
}
