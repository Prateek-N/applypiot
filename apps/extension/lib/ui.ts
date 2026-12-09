/**
 * In-page UI in a Shadow DOM so page CSS can't touch it: the floating "Apply with ApplyPilot" button and a
 * small result panel. Plain DOM keeps the content script small.
 */
const CSS = `
:host { all: initial; }
.wrap { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; font: 13px/1.4 system-ui, sans-serif; color: #1c1917; }
.btn { background: #1d4ed8; color: #fff; border: 0; border-radius: 999px; padding: 10px 16px; font-weight: 600; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,.2); }
.btn[disabled] { opacity: .6; cursor: progress; }
.panel { margin-bottom: 8px; width: 320px; max-height: 60vh; overflow: auto; background: #fff; border: 1px solid #e7e5e4; border-radius: 10px; padding: 12px; box-shadow: 0 8px 24px rgba(0,0,0,.18); }
.panel h3 { margin: 0 0 6px; font-size: 14px; }
.row { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
.small { background: #f5f5f4; color: #1c1917; border: 1px solid #e7e5e4; border-radius: 6px; padding: 5px 10px; cursor: pointer; font-size: 12px; }
.warn { color: #b45309; } .ok { color: #15803d; } .err { color: #b91c1c; }
ul { margin: 6px 0 0; padding-left: 18px; }
.x { float: right; background: none; border: 0; cursor: pointer; font-size: 14px; color: #78716c; }
`;

export interface PanelAction {
  label: string;
  onClick: () => void;
}

export class PageUi {
  private host: HTMLElement;
  private root: ShadowRoot;
  private button: HTMLButtonElement;
  private panel: HTMLDivElement;

  constructor(doc: Document, onApply: () => void) {
    this.host = doc.createElement("applypilot-ui");
    this.host.setAttribute("data-applypilot-ui", "1");
    this.root = this.host.attachShadow({ mode: "closed" });
    const style = doc.createElement("style");
    style.textContent = CSS;
    const wrap = doc.createElement("div");
    wrap.className = "wrap";
    this.panel = doc.createElement("div");
    this.panel.className = "panel";
    this.panel.hidden = true;
    this.button = doc.createElement("button");
    this.button.className = "btn";
    this.button.textContent = "Apply with ApplyPilot";
    this.button.addEventListener("click", onApply);
    wrap.append(this.panel, this.button);
    this.root.append(style, wrap);
    doc.documentElement.append(this.host);
  }

  busy(text: string) {
    this.button.disabled = true;
    this.button.textContent = text;
  }

  idle(text = "Apply with ApplyPilot") {
    this.button.disabled = false;
    this.button.textContent = text;
  }

  show(
    title: string,
    lines: Array<{ text: string; tone?: "ok" | "warn" | "err" }>,
    actions: PanelAction[] = [],
  ) {
    const doc = this.host.ownerDocument;
    this.panel.replaceChildren();
    const close = doc.createElement("button");
    close.className = "x";
    close.textContent = "✕";
    close.addEventListener("click", () => {
      this.panel.hidden = true;
    });
    const h = doc.createElement("h3");
    h.textContent = title;
    const ul = doc.createElement("ul");
    for (const l of lines) {
      const li = doc.createElement("li");
      li.textContent = l.text;
      if (l.tone) li.className = l.tone;
      ul.append(li);
    }
    const row = doc.createElement("div");
    row.className = "row";
    for (const a of actions) {
      const b = doc.createElement("button");
      b.className = "small";
      b.textContent = a.label;
      b.addEventListener("click", a.onClick);
      row.append(b);
    }
    this.panel.append(close, h, ul, row);
    this.panel.hidden = false;
  }

  remove() {
    this.host.remove();
  }
}
