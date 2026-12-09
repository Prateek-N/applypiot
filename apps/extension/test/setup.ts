// jsdom has no DataTransfer and its `files` setter only accepts a native FileList.
// Minimal stand-ins so attachFile() can be exercised; Chrome provides the real APIs.
if (typeof globalThis.DataTransfer === "undefined") {
  class FakeDataTransfer {
    private list: File[] = [];
    items = { add: (f: File) => this.list.push(f) };
    get files() {
      const arr = [...this.list] as unknown as FileList & File[];
      (arr as unknown as { item: (i: number) => File | null }).item = (i) => this.list[i] ?? null;
      return arr;
    }
  }
  (globalThis as unknown as { DataTransfer: unknown }).DataTransfer = FakeDataTransfer;
  const store = new WeakMap<HTMLInputElement, FileList>();
  Object.defineProperty(HTMLInputElement.prototype, "files", {
    configurable: true,
    get(this: HTMLInputElement) {
      return store.get(this) ?? null;
    },
    set(this: HTMLInputElement, v: FileList) {
      store.set(this, v);
    },
  });
}
