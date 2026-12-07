/** Flattens a dictionary to "a.b.c" → text; functions are called with sample arguments. */
export function flattenDictionary(value: unknown, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  const visit = (v: unknown, path: string) => {
    if (typeof v === "string") out.set(path, v);
    else if (typeof v === "function") out.set(path, String(v(1, "X", "Y")));
    else if (v !== null && typeof v === "object") {
      for (const [k, child] of Object.entries(v)) visit(child, path ? `${path}.${k}` : k);
    }
  };
  visit(value, prefix);
  return out;
}
