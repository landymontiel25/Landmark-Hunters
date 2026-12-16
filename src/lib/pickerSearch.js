// The planner's landmark search (owner, 2026-12-16): the pick step lists
// every landmark for the city and categories, and the field under Mapr's
// line narrows it by name as you type. Pure: it never touches the picks,
// and it keeps the list's own (recommended) order.

// A name or a query in one form: no accents, lower case, no apostrophes,
// single spaces. "Pérez Art Museum" and "perez art" meet; so do "Joe's"
// and "joes".
export function pickerKey(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// The options whose name contains the query, in the order given. An empty
// (or blank) query gives the options back as they are.
export function filterPicker(options = [], query = '') {
  const q = pickerKey(query);
  if (!q) return options;
  return options.filter((l) => pickerKey(l?.name).includes(q));
}
