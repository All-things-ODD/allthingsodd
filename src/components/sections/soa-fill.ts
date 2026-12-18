// Build-time token filling for the School of ODD application's copy. Known
// tokens ({deadline}, {contactEmail}, {min} ...) become their values; any other
// {token} ({n}, {limit}, {firstName} ...) is left for the script to fill.
type Vars = Record<string, string | number>;

export const fill = (text: string, vars: Vars): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole));

export function deepFill<T>(value: T, vars: Vars): T {
  if (typeof value === 'string') return fill(value, vars) as T;
  if (Array.isArray(value)) return value.map((item) => deepFill(item, vars)) as T;
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, deepFill(item, vars)]),
    ) as T;
  return value;
}
