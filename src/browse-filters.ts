export type FilterValue = string | boolean | string[] | { include: string[]; exclude: string[] };
export type BrowseFilter = {
  key: string;
  label: string;
  type: 'Text' | 'Picker' | 'Checkbox' | 'XCheckbox' | 'Switch';
  initial: FilterValue;
  options: { label: string; value: string }[];
};
export type FilterSelection = Record<string, FilterValue>;

function validText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 120 &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value);
}

// Only display bounded, plain controls. Unsupported definitions retain the plugin's own defaults.
export function browseFilters(input: unknown): BrowseFilter[] {
  if (!Array.isArray(input)) return [];
  const result = new Map<string, BrowseFilter>();
  let remaining = 256;
  for (const entry of input.slice(0, 24)) {
    const { key, label, type, value } = entry ?? {};
    if (typeof key !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/.test(key) ||
        Object.hasOwn(Object.prototype, key) || !validText(label) || !label.trim()) continue;
    const options: BrowseFilter['options'] = [];
    let initial: FilterValue;
    if (type === 'Text' && validText(value)) initial = value;
    else if (type === 'Switch' && typeof value === 'boolean') initial = value;
    else if (type === 'Picker' || type === 'Checkbox' || type === 'XCheckbox') {
      if (!Array.isArray(entry.options) || !entry.options.length || entry.options.length > Math.min(remaining, 128)) continue;
      const choices = new Set<string>();
      for (const option of entry.options) {
        if (!validText(option?.label) || !option.label.trim() || !validText(option.value) || choices.has(option.value)) break;
        choices.add(option.value);
        options.push({ label: option.label.trim(), value: option.value });
      }
      if (choices.size !== entry.options.length) continue;
      const validList = (list: unknown): list is string[] => Array.isArray(list) && list.length <= choices.size &&
        list.every(item => choices.has(item)) && new Set(list).size === list.length;
      if (type === 'Picker' && choices.has(value)) initial = value;
      else if (type === 'Checkbox' && validList(value)) initial = value;
      else if (type === 'XCheckbox' && validList(value?.include) && validList(value?.exclude) &&
          !value.include.some((item: string) => value.exclude.includes(item))) {
        initial = { include: value.include, exclude: value.exclude };
      } else continue;
      remaining -= choices.size;
    } else continue;
    result.set(key, { key, label: label.trim(), type, initial, options });
  }
  return [...result.values()];
}
