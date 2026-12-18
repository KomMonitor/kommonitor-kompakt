const OMITTED = new Set([
  'SCRIPT',
  'STYLE',
  'IFRAME',
  'SVG',
  'MATH',
  'OBJECT',
  'EMBED',
  'TEMPLATE',
  'NOSCRIPT',
]);
const BLOCKS = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'DL', 'DT', 'DD', 'TR', 'H1', 'H2', 'H3']);
const HTML_TAGS = new Set([
  ...OMITTED,
  ...BLOCKS,
  'A',
  'B',
  'BR',
  'CODE',
  'DEL',
  'EM',
  'FONT',
  'HR',
  'I',
  'IMG',
  'INS',
  'MARK',
  'PRE',
  'S',
  'SMALL',
  'SPAN',
  'STRIKE',
  'STRONG',
  'SUB',
  'SUP',
  'TABLE',
  'TBODY',
  'TD',
  'TH',
  'THEAD',
  'U',
]);

/** Only complete, known tags are markup; other less-than signs remain text. */
function protectComparisons(value: string): string {
  return value.replace(
    /<!--[\s\S]*?(?:-->|$)|<\/?([a-z][a-z0-9]*)(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'"<>])*?>|</gi,
    (markup: string, tag: string | undefined) =>
      markup !== '<' && (!tag || HTML_TAGS.has(tag.toUpperCase()))
        ? markup
        : markup.replace(/</g, '&lt;')
  );
}

const VARIABLE = /^(?:[A-Za-z][A-Za-z0-9]*_\{[A-Za-z0-9]+\}|[A-Za-z][A-Za-z0-9_]*)$/;

function variableKey(value: string): string {
  return value.replace(/_\{([A-Za-z0-9]+)\}$/, '_$1');
}

/** Bijective alphabetic labels keep distinct variables distinct beyond Z. */
function placeholderLabel(index: number): string {
  let label = '';
  for (let ordinal = index + 1; ordinal > 0; ordinal = Math.floor((ordinal - 1) / 26)) {
    label = String.fromCharCode(65 + ((ordinal - 1) % 26)) + label;
  }
  return label;
}

/** A small notation subset, never TeX execution. Every token must be consumed. */
function formulaText(
  expression: string,
  variable: (key: string) => string | undefined
): string | undefined {
  const tokens: { value: string }[] = [];
  const token =
    /\s*(\\{1,2}(?:frac|times)(?![A-Za-z])|[A-Za-z][A-Za-z0-9]*_\{[A-Za-z0-9]+\}|[A-Za-z][A-Za-z0-9_]*|\d+(?:\.\d+)?|[()+*/%{}-]|[<>]=?|[!=]=|=)/y;
  const input = expression.trim();
  let offset = 0;
  while (offset < input.length) {
    token.lastIndex = offset;
    const match = token.exec(input);
    if (!match || tokens.length >= 512) return undefined;
    tokens.push({ value: match[1].replace(/^\\{1,2}/, '\\') });
    offset = token.lastIndex;
  }
  let position = 0;
  let replaced = false;
  type Fragment = { text: string; compound: boolean };
  const group = (open: string, close: string, depth: number): Fragment | undefined => {
    if (tokens[position]?.value !== open) return undefined;
    position++;
    const content = sequence(depth + 1);
    if (!content || tokens[position]?.value !== close) return undefined;
    position++;
    return content;
  };
  const atom = (depth: number): string | undefined => {
    if (depth > 12) return undefined;
    const current = tokens[position];
    if (!current) return undefined;
    if (current.value === '(') {
      const content = group('(', ')', depth);
      return content ? `(${content.text})` : undefined;
    }
    position++;
    if (current.value === '\\frac') {
      const numerator = group('{', '}', depth);
      const denominator = group('{', '}', depth);
      if (!numerator || !denominator) return undefined;
      const operand = (part: Fragment) => (part.compound ? `(${part.text})` : part.text);
      return `(${operand(numerator)} / ${operand(denominator)})`;
    }
    if (/^\d+(?:\.\d+)?$/.test(current.value)) return current.value;
    if (!VARIABLE.test(current.value)) return undefined;
    const placeholder = variable(variableKey(current.value));
    if (placeholder) replaced = true;
    return placeholder;
  };
  const sequence = (depth: number): Fragment | undefined => {
    const first = atom(depth);
    if (first === undefined) return undefined;
    let text = first;
    let compound = false;
    while (position < tokens.length) {
      const operator = tokens[position];
      if (!/^(?:\\times|[+*/%-]|[<>]=?|[!=]=|=)$/.test(operator.value)) break;
      position++;
      const operand = atom(depth);
      if (operand === undefined) return undefined;
      const symbol = operator.value === '\\times' || operator.value === '*' ? '×' : operator.value;
      text += ` ${symbol} ${operand}`;
      compound = true;
    }
    return { text, compound };
  };
  const result = sequence(0);
  return result && replaced && position === tokens.length ? result.text : undefined;
}

/** Relabel only complete understood formulas and legends; otherwise retain both. */
function resolveLegend(value: string): string {
  const parts = value.split(/\n[ \t]*Legende zur Formel[ \t]*:?[ \t]*\n/i);
  if (parts.length !== 2) return value;
  const terms = new Map<string, string>();
  for (const line of parts[1].split('\n').filter((line) => line.trim())) {
    const mapping = line.trim().match(/^\$\s*([^$]+?)\s*\$\s*:\s*([^$]+)$/);
    if (!mapping || !VARIABLE.test(mapping[1]) || !mapping[2].trim()) return value;
    const key = variableKey(mapping[1]);
    if (terms.has(key)) return value;
    terms.set(key, mapping[2].trim());
  }
  if (!terms.size) return value;

  // Shared by every formula in this field, assigned in first-occurrence order.
  const placeholders = new Map<string, string>();
  const variable = (key: string): string | undefined => {
    if (!terms.has(key)) return undefined;
    if (!placeholders.has(key)) placeholders.set(key, placeholderLabel(placeholders.size));
    return placeholders.get(key);
  };
  const formula = /(?<!\$)(\${1,2})([^$\n]+)\1(?!\$)/g;
  const body = parts[0].trimEnd();
  if (body.replace(formula, '').includes('$')) return value;
  let complete = true;
  let replaced = false;
  const resolved = body.replace(
    formula,
    (source: string, _delimiter: string, expression: string) => {
      const text = formulaText(expression, variable);
      if (text === undefined) complete = false;
      else replaced = true;
      return text ?? source;
    }
  );
  if (!complete || !replaced) return value;
  // Keep declared but unused definitions, following the formula's variables.
  for (const key of terms.keys()) variable(key);
  const legend = Array.from(placeholders, ([key, label]) => `${label} = ${terms.get(key)}`).join(
    '\n'
  );
  return `${resolved}\n\nLegende zur Formel\n${legend}`;
}

/** Display-only text. The template stays inert; its nodes never enter the live DOM. */
export function metadataDisplayText(value: string | undefined): string {
  if (!value) return '';
  const template = document.createElement('template');
  template.innerHTML = protectComparisons(value);

  const text = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE)
      return '';
    const tag = node.nodeName.toUpperCase();
    if (OMITTED.has(tag)) return '';
    if (tag === 'BR') return '\n';
    const content = Array.from(node.childNodes, text).join('');
    return BLOCKS.has(tag) ? `\n${content}\n` : content;
  };

  // Decode once only: encoded markup remains text and is never parsed again.
  return resolveLegend(
    text(template.content)
      .replace(/\u00a0/g, ' ')
      .trim()
  );
}
