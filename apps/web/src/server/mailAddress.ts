// The one address in a mail header such as From. The display name is the sender's to choose and may hold
// brackets, commas and other people's addresses, so quoted text and comments are set aside first. Anything
// that is not exactly one plain address gives ''.
const ADDRESS = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/;

export function parseAddress(header: string): string {
  let bare = '';
  let angle: string | undefined;
  let open = false;
  let quoted = false;
  let depth = 0;
  for (let i = 0; i < header.length; i += 1) {
    const c = header[i];
    if (quoted || depth) {
      if (c === '\\') i += 1;
      else if (quoted) quoted = c !== '"';
      else if (c === '(') depth += 1;
      else if (c === ')') depth -= 1;
    } else if (c === '"') {
      // A quoted part inside the brackets is not an address this app writes to.
      if (open) return '';
      quoted = true;
    } else if (c === '(') depth = 1;
    else if (c === '<') {
      if (angle !== undefined) return '';
      angle = '';
      open = true;
    } else if (c === '>') {
      if (!open) return '';
      open = false;
    } else if (open) angle += c;
    else bare += c;
  }
  if (quoted || depth || open) return '';
  const found = (angle ?? bare).trim();
  return found.length <= 254 && ADDRESS.test(found) ? found : '';
}
