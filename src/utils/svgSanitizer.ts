export interface SvgAuditResult {
  validSvg: boolean;
  sanitized: string;
  removedItems: string[];
  originalBytes: number;
  cleanedBytes: number;
  dimensions: string;
  elementCount: number;
}

/**
 * Pure string-based SVG sanitizer removing scripts, foreignObject, inline event handlers,
 * and dangerous URI schemes so SVG can be previewed safely as an isolated image data URL.
 */
export function sanitizeSvg(rawInput: string): SvgAuditResult {
  const originalBytes = new TextEncoder().encode(rawInput).length;
  if (!/<svg[\s>]/i.test(rawInput)) {
    return {
      validSvg: false,
      sanitized: '',
      removedItems: [],
      originalBytes,
      cleanedBytes: 0,
      dimensions: 'Unknown',
      elementCount: 0,
    };
  }

  let out = rawInput;
  const removedItems: string[] = [];

  const stripBlock = (regex: RegExp, label: string) => {
    const matches = out.match(regex);
    if (matches && matches.length > 0) {
      removedItems.push(`${matches.length} × ${label}`);
      out = out.replace(regex, '');
    }
  };

  stripBlock(/<script\b[\s\S]*?<\/script>/gi, '<script> element');
  stripBlock(/<script\b[^>]*\/>/gi, 'self-closing <script>');
  stripBlock(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '<foreignObject> element');
  stripBlock(/<iframe\b[\s\S]*?<\/iframe>/gi, '<iframe> element');
  stripBlock(/<object\b[\s\S]*?<\/object>/gi, '<object> element');
  stripBlock(/<embed\b[^>]*>/gi, '<embed> element');
  stripBlock(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, 'inline event handler');
  stripBlock(/(?:xlink:)?href\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, 'javascript: URI');
  stripBlock(/(?:xlink:)?href\s*=\s*(?:"\s*data:\s*text\/html[^"]*"|'\s*data:\s*text\/html[^']*')/gi, 'data:text/html URI');

  const cleanedBytes = new TextEncoder().encode(out).length;
  const viewBoxMatch = out.match(/viewBox\s*=\s*["']([^"']+)["']/i);
  const wMatch = out.match(/\bwidth\s*=\s*["']([^"']+)["']/i);
  const hMatch = out.match(/\bheight\s*=\s*["']([^"']+)["']/i);
  const dimensions =
    wMatch && hMatch
      ? `${wMatch[1]} × ${hMatch[1]}`
      : viewBoxMatch
        ? `viewBox ${viewBoxMatch[1]}`
        : 'Flexible / Unspecified';

  const elementMatches = out.match(/<[a-zA-Z][a-zA-Z0-9:-]*\b/g);
  const elementCount = elementMatches ? elementMatches.length : 0;

  return {
    validSvg: true,
    sanitized: out.trim(),
    removedItems,
    originalBytes,
    cleanedBytes,
    dimensions,
    elementCount,
  };
}
