import type { FieldDescriptor, FieldFill } from "@applypilot/shared";

const MARK = "data-applypilot-mark";

function targets(doc: Document, field: FieldDescriptor): HTMLElement[] {
  const els = Array.from(doc.querySelectorAll<HTMLElement>(field.selector));
  if (field.type === "radio" || field.type === "checkbox_group") {
    const container =
      els[0]?.closest("fieldset, [role=radiogroup], [role=group]") ?? els[0]?.parentElement?.parentElement;
    return container ? [container as HTMLElement] : els;
  }
  return els;
}

/** Highlight low-confidence / needs-me fields in yellow (section 3.2 step 5). */
export function highlight(
  doc: Document,
  field: FieldDescriptor,
  fill: FieldFill | undefined,
  failed: boolean,
) {
  const needs = failed || !fill || fill.needs_human || (fill.value === null && field.required);
  for (const el of targets(doc, field)) {
    if (needs) {
      el.setAttribute(MARK, "1");
      el.style.setProperty("outline", "3px solid #facc15", "important");
      el.style.setProperty("background-color", "#fef9c3", "important");
      el.title = fill?.note ?? "ApplyPilot: please check this field";
    } else if (el.getAttribute(MARK)) {
      clearOne(el);
    }
  }
}

function clearOne(el: HTMLElement) {
  el.removeAttribute(MARK);
  el.style.removeProperty("outline");
  el.style.removeProperty("background-color");
}

export function clearHighlights(doc: Document) {
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>(`[${MARK}]`))) clearOne(el);
}
