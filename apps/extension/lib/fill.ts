import type { FieldDescriptor, FieldFill } from "@applypilot/shared";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Set a value the way React/Vue notice it (F5.4): call the prototype's native setter so the framework's
 * value tracker sees a change, then dispatch input, change and blur.
 */
export function setNativeValue(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  el.focus?.();
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
}

function setChecked(el: HTMLInputElement, checked: boolean) {
  if (el.checked === checked) return;
  // A real click toggles state and fires the events frameworks listen for.
  el.click();
  if (el.checked !== checked) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "checked")?.set;
    setter?.call(el, checked);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

function labelOfOption(input: HTMLInputElement): string {
  const doc = input.ownerDocument;
  if (input.id) {
    const l = doc.querySelector(`label[for="${input.id.replace(/"/g, '\\"')}"]`);
    if (l?.textContent) return l.textContent;
  }
  return input.closest("label")?.textContent ?? input.nextElementSibling?.textContent ?? input.value;
}

/** Custom dropdowns (react-select, Workday, ARIA listboxes): open, type, click the matching option (F5.4). */
async function fillCombobox(el: HTMLElement, value: string): Promise<boolean> {
  const doc = el.ownerDocument;
  el.scrollIntoView?.({ block: "center" });
  el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  el.click();
  await sleep(150);
  if (el instanceof HTMLInputElement) {
    setNativeValue(el, value);
    await sleep(400);
  }
  const controls = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
  const scope: ParentNode = (controls && doc.getElementById(controls)) || doc;
  const options = Array.from(scope.querySelectorAll<HTMLElement>("[role=option]"));
  const target =
    options.find((o) => norm(o.textContent ?? "") === norm(value)) ??
    options.find((o) => norm(o.textContent ?? "").startsWith(norm(value))) ??
    options.find((o) => norm(o.textContent ?? "").includes(norm(value)));
  if (target) {
    target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    target.click();
    await sleep(100);
    return true;
  }
  if (el instanceof HTMLInputElement) {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await sleep(100);
    return true;
  }
  doc.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  return false;
}

export interface FillOutcome {
  selector: string;
  ok: boolean;
  reason?: string;
}

/** Fill one field from the plan. File inputs are handled by upload.ts. */
export async function fillField(
  doc: Document,
  field: FieldDescriptor,
  fill: FieldFill,
): Promise<FillOutcome> {
  const { value } = fill;
  if (value === null || value === "" || field.type === "file")
    return { selector: field.selector, ok: false, reason: "no value" };

  try {
    if (field.type === "radio" && field.hint === "button_group") {
      const group = doc.querySelector(field.selector);
      const btn = Array.from(group?.querySelectorAll("button") ?? []).find(
        (b) => norm(b.textContent ?? "") === norm(String(value)),
      );
      if (!btn) return { selector: field.selector, ok: false, reason: "option not found" };
      btn.click();
      return { selector: field.selector, ok: true };
    }
    if (field.type === "radio" || field.type === "checkbox_group") {
      const inputs = Array.from(doc.querySelectorAll<HTMLInputElement>(field.selector));
      const wanted = (Array.isArray(value) ? value : [String(value)]).map(norm);
      let any = false;
      for (const input of inputs) {
        const on = wanted.includes(norm(labelOfOption(input))) || wanted.includes(norm(input.value));
        if (field.type === "radio") {
          if (on) {
            setChecked(input, true);
            any = true;
          }
        } else {
          setChecked(input, on);
          any ||= on;
        }
      }
      return { selector: field.selector, ok: any, reason: any ? undefined : "option not found" };
    }

    const el = doc.querySelector<HTMLElement>(field.selector);
    if (!el) return { selector: field.selector, ok: false, reason: "element gone" };

    if (field.type === "checkbox") {
      setChecked(el as HTMLInputElement, value === true || /^(yes|true)$/i.test(String(value)));
      return { selector: field.selector, ok: true };
    }
    if (field.type === "select") {
      const sel = el as HTMLSelectElement;
      const opt = Array.from(sel.options).find(
        (o) => norm(o.text) === norm(String(value)) || o.value === String(value),
      );
      if (!opt) return { selector: field.selector, ok: false, reason: "option not found" };
      setNativeValue(sel, opt.value);
      return { selector: field.selector, ok: true };
    }
    if (field.type === "combobox") {
      const ok = await fillCombobox(el, String(value));
      return { selector: field.selector, ok, reason: ok ? undefined : "option not found" };
    }
    setNativeValue(el as HTMLInputElement, Array.isArray(value) ? value.join(", ") : String(value));
    return { selector: field.selector, ok: true };
  } catch (err) {
    return { selector: field.selector, ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

/** Read back what is in a field now (for logging final values, F5.7). */
export function readValue(doc: Document, field: FieldDescriptor): string | string[] | boolean | null {
  if (field.type === "radio" && field.hint === "button_group") {
    const group = doc.querySelector(field.selector);
    const pressed = group?.querySelector(
      "button[aria-pressed=true], button[aria-checked=true], button[class*='active' i], button[class*='selected' i]",
    );
    return pressed?.textContent?.trim() ?? null;
  }
  if (field.type === "radio" || field.type === "checkbox_group") {
    const checked = Array.from(doc.querySelectorAll<HTMLInputElement>(field.selector)).filter(
      (i) => i.checked,
    );
    const labels = checked.map((i) => labelOfOption(i).trim());
    return field.type === "radio" ? (labels[0] ?? null) : labels;
  }
  const el = doc.querySelector<HTMLElement>(field.selector);
  if (!el) return null;
  if (field.type === "checkbox") return (el as HTMLInputElement).checked;
  if (field.type === "file") {
    const files = (el as HTMLInputElement).files;
    return files?.length ? files[0]!.name : null;
  }
  if (field.type === "select") {
    const sel = el as HTMLSelectElement;
    return sel.selectedOptions[0]?.text.trim() || null;
  }
  if (field.type === "combobox" && !(el instanceof HTMLInputElement)) return el.textContent?.trim() || null;
  return (el as HTMLInputElement).value || null;
}

export function isFilled(v: ReturnType<typeof readValue>): boolean {
  return !(v === null || v === "" || v === false || (Array.isArray(v) && v.length === 0));
}
