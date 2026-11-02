/**
 * The tiny markdown subset an Ask answer may use: paragraphs, "- " bullet lists and **bold**. Output is a data
 * structure that React renders as text nodes, so nothing the model writes can ever become HTML, a link or an image
 * (D-098). Anything else stays literal text.
 */
export type Inline = { text: string; bold: boolean };
export type Block = { type: "p"; inline: Inline[] } | { type: "ul"; items: Inline[][] };

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  for (const part of parts) {
    if (part === "") continue;
    const bold = /^\*\*[^*\n]+\*\*$/.test(part);
    out.push({ text: bold ? part.slice(2, -2) : part, bold });
  }
  return out;
}

export function parseMarkdown(text: string): Block[] {
  const blocks: Block[] = [];
  let list: Inline[][] | null = null;
  const flush = () => {
    if (list) blocks.push({ type: "ul", items: list });
    list = null;
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      (list ??= []).push(parseInline(bullet[1]));
    } else if (line.trim() === "") {
      flush();
    } else {
      flush();
      const last = blocks[blocks.length - 1];
      // Consecutive plain lines belong to one paragraph.
      if (last?.type === "p" && raw === line && !/^\s/.test(line)) last.inline.push({ text: " ", bold: false }, ...parseInline(line.trim()));
      else blocks.push({ type: "p", inline: parseInline(line.trim()) });
    }
  }
  flush();
  return blocks;
}
