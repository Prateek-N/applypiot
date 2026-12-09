import type { FieldDescriptor, FieldType } from "@applypilot/shared";

/* ------------------------------------------------------------------ */
/* Selectors                                                           */
/* ------------------------------------------------------------------ */

function cssEscape(s: string): string {
  return typeof CSS !== "undefined" && CSS.escape ? CSS.escape(s) : s.replace(/([^a-zA-Z0-9_-])/g, "\\$1");
}

/** A selector that finds this element again after re-renders (F5.1 "stable selector"). */
export function stableSelector(el: Element): string {
  if (el.id && !/^\d|[:.]|react-select-\d+|^:r/.test(el.id)) {
    const sel = `#${cssEscape(el.id)}`;
    if (el.ownerDocument.querySelectorAll(sel).length === 1) return sel;
  }
  const name = el.getAttribute("name");
  if (name) {
    const sel = `${el.tagName.toLowerCase()}[name="${name.replace(/"/g, '\\"')}"]`;
    if (el.ownerDocument.querySelectorAll(sel).length === 1) return sel;
  }
  const auto =
    el.getAttribute("data-automation-id") || el.getAttribute("data-testid") || el.getAttribute("data-qa");
  if (auto) {
    const attr = el.hasAttribute("data-automation-id")
      ? "data-automation-id"
      : el.hasAttribute("data-testid")
        ? "data-testid"
        : "data-qa";
    const sel = `[${attr}="${auto.replace(/"/g, '\\"')}"]`;
    if (el.ownerDocument.querySelectorAll(sel).length === 1) return sel;
  }
  // Positional path as last resort.
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur.nodeType === 1 && cur !== el.ownerDocument.body) {
    if (cur.id && !/^\d|[:.]/.test(cur.id)) {
      parts.unshift(`#${cssEscape(cur.id)}`);
      break;
    }
    const parent: Element | null = cur.parentElement;
    if (!parent) break;
    const same = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName);
    parts.unshift(
      same.length > 1
        ? `${cur.tagName.toLowerCase()}:nth-of-type(${same.indexOf(cur) + 1})`
        : cur.tagName.toLowerCase(),
    );
    cur = parent;
  }
  return parts.join(" > ");
}

/* ------------------------------------------------------------------ */
/* Labels                                                              */
/* ------------------------------------------------------------------ */

const clean = (s: string | null | undefined) =>
  (s ?? "")
    .replace(/\s+/g, " ")
    .replace(/\s*\*\s*$/, " *")
    .trim();

function textOf(el: Element | null): string {
  if (!el) return "";
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll("input,select,textarea,button,svg,style,script,[aria-hidden=true]").forEach((n) => {
    n.remove();
  });
  return clean(clone.textContent);
}

/**
 * Resolve a field's label (F5.1): label[for], wrapping label, aria-labelledby, aria-label, fieldset legend,
 * nearby question text, placeholder, then name.
 */
export function resolveLabel(el: Element): string {
  const doc = el.ownerDocument;
  const id = el.getAttribute("id");
  if (id) {
    const lab = doc.querySelector(`label[for="${id.replace(/"/g, '\\"')}"]`);
    const t = textOf(lab);
    if (t) return t;
  }
  const wrap = el.closest("label");
  if (wrap) {
    const t = textOf(wrap);
    if (t) return t;
  }
  const labelledby = el.getAttribute("aria-labelledby");
  if (labelledby) {
    const t = labelledby
      .split(/\s+/)
      .map((i) => textOf(doc.getElementById(i)))
      .filter(Boolean)
      .join(" ");
    if (t) return t;
  }
  const aria = el.getAttribute("aria-label");
  if (aria?.trim()) return clean(aria);
  const fs = el.closest("fieldset");
  const legend = fs?.querySelector("legend");
  if (legend && (el as HTMLInputElement).type !== "text") {
    const t = textOf(legend);
    if (t) return t;
  }
  // Nearby text: walk up a few containers looking for a label-like element before the field.
  let container: Element | null = el.parentElement;
  for (let depth = 0; container && depth < 4; depth++, container = container.parentElement) {
    const cand = container.querySelector(
      "label, legend, [class*='label' i], [class*='question' i] > :first-child, [data-automation-id*='formLabel']",
    );
    if (cand && !cand.contains(el) && cand.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) {
      const t = textOf(cand);
      if (t && t.length < 500) return t;
    }
  }
  const ph = el.getAttribute("placeholder");
  if (ph?.trim()) return clean(ph);
  return clean(el.getAttribute("name")?.replace(/[_\-[\]]+/g, " "));
}

/* ------------------------------------------------------------------ */
/* Visibility and type                                                 */
/* ------------------------------------------------------------------ */

export function isVisible(el: Element): boolean {
  const he = el as HTMLElement;
  if (he.hidden || he.getAttribute("aria-hidden") === "true") return false;
  const style = el.ownerDocument.defaultView?.getComputedStyle(he);
  if (style && (style.display === "none" || style.visibility === "hidden")) return false;
  // jsdom has no layout; treat zero rects as visible there.
  const rect = he.getBoundingClientRect?.();
  const hasLayout = typeof navigator !== "undefined" && !/jsdom/i.test(navigator.userAgent);
  if (
    hasLayout &&
    rect &&
    rect.width === 0 &&
    rect.height === 0 &&
    (el as HTMLInputElement).type !== "file"
  ) {
    return false;
  }
  return true;
}

function isRequired(el: Element, label: string): boolean {
  return (
    (el as HTMLInputElement).required ||
    el.getAttribute("aria-required") === "true" ||
    /\*\s*$|\(required\)/i.test(label) ||
    Boolean(el.closest("[class*='required' i]"))
  );
}

function inputType(el: HTMLInputElement): FieldType | null {
  const t = (el.getAttribute("type") || "text").toLowerCase();
  if (["hidden", "submit", "button", "reset", "image", "search", "password"].includes(t)) return null;
  if (el.getAttribute("role") === "combobox") return "combobox";
  if (t === "email" || t === "tel" || t === "url" || t === "number" || t === "date" || t === "file") return t;
  if (t === "radio") return "radio";
  if (t === "checkbox") return "checkbox";
  return "text";
}

function optionLabel(input: HTMLInputElement): string {
  return resolveOptionText(input) || input.value;
}

function resolveOptionText(input: HTMLInputElement): string {
  const doc = input.ownerDocument;
  if (input.id) {
    const lab = doc.querySelector(`label[for="${input.id.replace(/"/g, '\\"')}"]`);
    if (lab) return textOf(lab);
  }
  const wrap = input.closest("label");
  if (wrap) return textOf(wrap);
  const next = input.nextElementSibling;
  return next ? textOf(next) : "";
}

/** Group label for a set of radios / checkboxes. */
function groupLabel(first: HTMLInputElement): string {
  const fs = first.closest("fieldset");
  const legend = fs?.querySelector("legend");
  if (legend) return textOf(legend);
  const group = first.closest("[role=radiogroup],[role=group]");
  if (group) {
    const lb = group.getAttribute("aria-labelledby");
    if (lb) {
      const t = textOf(first.ownerDocument.getElementById(lb));
      if (t) return t;
    }
    const al = group.getAttribute("aria-label");
    if (al) return clean(al);
  }
  // Question container: first text block above the options.
  let c: Element | null = first.parentElement;
  for (let d = 0; c && d < 5; d++, c = c.parentElement) {
    const radios = c.querySelectorAll(`input[name="${first.name.replace(/"/g, '\\"')}"]`);
    if (radios.length > 1 || d >= 2) {
      const cands = c.querySelectorAll(
        "label:not(:has(input)), legend, [class*='label' i], [class*='question' i], p, span",
      );
      for (const cand of cands) {
        if (cand.querySelector("input,select,textarea")) continue;
        // Skip option captions (text inside the label that wraps a radio).
        const optLabel = cand.closest("label");
        if (optLabel?.querySelector("input")) continue;
        const t = textOf(cand);
        if (t && t.length < 500) return t;
      }
    }
  }
  return clean(first.name.replace(/[_\-[\]]+/g, " "));
}

/* ------------------------------------------------------------------ */
/* Extraction                                                          */
/* ------------------------------------------------------------------ */

export interface ExtractOptions {
  /** Adapter hint for a field (e.g. "first_name", "resume"). */
  hint?: (el: Element, label: string) => string | null;
  /** Skip elements already handled (multi-page re-scan). */
  skip?: Set<string>;
}

/**
 * Read every input, select, textarea, radio group, checkbox, file input and ARIA combobox inside `root`
 * with label, type, options, required flag and a stable selector (F5.1).
 */
export function extractFields(root: ParentNode, opts: ExtractOptions = {}): FieldDescriptor[] {
  const out: FieldDescriptor[] = [];
  const seenGroups = new Set<string>();
  const els = Array.from(
    root.querySelectorAll<HTMLElement>(
      "input, select, textarea, [role=combobox]:not(input), [aria-haspopup=listbox]",
    ),
  );

  for (const el of els) {
    if ((el as HTMLInputElement).disabled || el.closest("[data-applypilot-ui]")) continue;
    const tag = el.tagName.toLowerCase();

    if (tag === "input") {
      const input = el as HTMLInputElement;
      const type = inputType(input);
      if (!type) continue;
      if ((type === "radio" || type === "checkbox") && input.name) {
        const group = Array.from(
          (input.form ?? root).querySelectorAll<HTMLInputElement>(
            `input[type=${type}][name="${input.name.replace(/"/g, '\\"')}"]`,
          ),
        );
        if (group.length > 1 || type === "radio") {
          const key = `${type}:${input.name}`;
          if (seenGroups.has(key)) continue;
          seenGroups.add(key);
          if (!group.some(isVisible)) continue;
          const label = groupLabel(input);
          const selector = `input[type=${type}][name="${input.name.replace(/"/g, '\\"')}"]`;
          if (opts.skip?.has(selector)) continue;
          out.push({
            selector,
            label,
            type: type === "radio" ? "radio" : "checkbox_group",
            required: group.some((g) => g.required) || isRequired(input, label),
            options: group.map(optionLabel).filter(Boolean),
            name: input.name,
            autocomplete: null,
            placeholder: null,
            maxlength: null,
            hint: opts.hint?.(input, label) ?? null,
          });
          continue;
        }
      }
      if (type !== "file" && !isVisible(input)) continue;
      const label = resolveLabel(input);
      const selector = stableSelector(input);
      if (opts.skip?.has(selector)) continue;
      out.push({
        selector,
        label,
        type,
        required: isRequired(input, label),
        options: type === "combobox" ? listOptions(input) : [],
        name: input.name || null,
        autocomplete: input.getAttribute("autocomplete"),
        placeholder: input.placeholder || null,
        maxlength: input.maxLength > 0 ? input.maxLength : null,
        hint: opts.hint?.(input, label) ?? null,
      });
      continue;
    }

    if (!isVisible(el)) continue;
    const label = resolveLabel(el);
    const selector = stableSelector(el);
    if (opts.skip?.has(selector)) continue;

    if (tag === "select") {
      const sel = el as HTMLSelectElement;
      out.push({
        selector,
        label,
        type: "select",
        required: isRequired(sel, label),
        options: Array.from(sel.options)
          .filter((o) => o.value !== "" && !/^(select|choose|--|please select)/i.test(o.text.trim()))
          .map((o) => o.text.trim()),
        name: sel.name || null,
        autocomplete: sel.getAttribute("autocomplete"),
        placeholder: null,
        maxlength: null,
        hint: opts.hint?.(sel, label) ?? null,
      });
    } else if (tag === "textarea") {
      const ta = el as HTMLTextAreaElement;
      out.push({
        selector,
        label,
        type: "textarea",
        required: isRequired(ta, label),
        options: [],
        name: ta.name || null,
        autocomplete: null,
        placeholder: ta.placeholder || null,
        maxlength: ta.maxLength > 0 ? ta.maxLength : null,
        hint: opts.hint?.(ta, label) ?? null,
      });
    } else {
      // Custom dropdown button (e.g. Workday) or non-input combobox.
      out.push({
        selector,
        label,
        type: "combobox",
        required: isRequired(el, label),
        options: listOptions(el),
        name: el.getAttribute("name"),
        autocomplete: null,
        placeholder: null,
        maxlength: null,
        hint: opts.hint?.(el, label) ?? null,
      });
    }
  }

  // Yes/No button groups (e.g. Ashby boolean questions) rendered as two buttons.
  for (const group of Array.from(
    root.querySelectorAll<HTMLElement>("[class*='yesno' i], [class*='YesNo'], [data-applypilot-buttons]"),
  )) {
    const buttons = Array.from(group.querySelectorAll("button")).filter((b) =>
      /^(yes|no)$/i.test(b.textContent?.trim() ?? ""),
    );
    if (buttons.length !== 2 || !isVisible(group)) continue;
    const selector = stableSelector(group);
    if (opts.skip?.has(selector)) continue;
    const label = resolveLabel(group) || groupLabel(buttons[0] as unknown as HTMLInputElement);
    out.push({
      selector,
      label,
      type: "radio",
      required: isRequired(group, label),
      options: buttons.map((b) => b.textContent!.trim()),
      name: null,
      autocomplete: null,
      placeholder: null,
      maxlength: null,
      hint: "button_group",
    });
  }
  return out.filter((f) => f.label || f.type === "file");
}

/** Options for an ARIA combobox / listbox that are already in the DOM. */
function listOptions(el: Element): string[] {
  const controls = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
  const list = controls ? el.ownerDocument.getElementById(controls) : null;
  if (!list) return [];
  return Array.from(list.querySelectorAll("[role=option]"))
    .map((o) => clean(o.textContent))
    .filter(Boolean)
    .slice(0, 200);
}
