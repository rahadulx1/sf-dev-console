// The little of the browser that the stores and composables touch.
const values = new Map<string, string>();
const globals = globalThis as any;
globals.localStorage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => void values.set(key, String(value)),
  removeItem: (key: string) => void values.delete(key),
  clear: () => values.clear(),
};
// Vue asks for createElement when it loads.
globals.document = { documentElement: { dataset: {} as Record<string, string> }, createElement: () => ({}) };
