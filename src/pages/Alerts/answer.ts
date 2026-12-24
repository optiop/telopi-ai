/** A piece of a finding: a paragraph, a list, or lines to copy as they are. */
export interface Block {
  kind: 'text' | 'bullets' | 'steps' | 'code';
  lines: string[];
  /** The first step's number: a command between two steps splits their list. */
  start?: number;
}

export interface Part {
  /** The heading as Telopi AI wrote it; empty for what stands before the first one. */
  title: string;
  blocks: Block[];
}

const FENCE = /^(\s*)(`{3,}|~{3,})(.*)$/;
const HEADING = /^#{1,6}\s+(.*)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const STEP = /^\s*(\d+)[.)]\s+(.*)$/;
const CONFIDENCE = /^[\s*_]*confidence[\s*_]*:[\s*_]*(high|medium|low|none)[\s*_.]*$/i;

/**
 * Reads the few forms of Markdown Telopi AI writes. Links, pictures and HTML stay the plain
 * text they are: what a customer's logs say can end up in an answer, so nothing in it may
 * become something to click or to load.
 */
export function readAnswer(answer: string): Part[] {
  const parts: Part[] = [{ title: '', blocks: [] }];
  let code: Block | undefined;
  let open: Block | undefined;
  let indent = 0;
  let mark = '';
  for (const line of answer.replace(/\r\n/g, '\n').split('\n')) {
    const { blocks } = parts[parts.length - 1];
    const fence = FENCE.exec(line);
    if (code) {
      // Only the mark that opened it closes it: a log line may start with the other one.
      if (fence?.[2].startsWith(mark) && !fence[3].trim()) {
        code = undefined;
      } else {
        // A command inside a list is indented as far as its fence.
        code.lines.push(line.slice(0, indent).trimStart() + line.slice(indent));
      }
      continue;
    }
    // With a ` after it, it is code within a line, not the start of a block.
    if (fence && !(fence[2].startsWith('`') && fence[3].includes('`'))) {
      code = { kind: 'code', lines: [] };
      indent = fence[1].length;
      mark = fence[2];
      blocks.push(code);
      open = undefined;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      parts.push({ title: heading[1].trim(), blocks: [] });
      open = undefined;
      continue;
    }
    if (!line.trim()) {
      // A list goes on after an empty line, a paragraph does not.
      open = open?.kind === 'text' ? undefined : open;
      continue;
    }
    const bullet = BULLET.exec(line);
    const step = bullet ? null : STEP.exec(line);
    if (bullet || step) {
      const kind = bullet ? 'bullets' : 'steps';
      if (open?.kind !== kind) {
        open = { kind, lines: [], ...(step && { start: Number(step[1]) }) };
        blocks.push(open);
      }
      open.lines.push(bullet ? bullet[1] : step![2]);
    } else if (open && (open.kind === 'text' || /^\s/.test(line))) {
      open.lines[open.lines.length - 1] += (CONFIDENCE.test(line) ? '\n' : ' ') + line.trim();
    } else {
      open = { kind: 'text', lines: [line.trim()] };
      blocks.push(open);
    }
  }
  return parts.map(withoutConfidence).filter((p) => p.blocks.length > 0);
}

/** The page shows how sure it is as a badge. Only the last such line is its own; one before it may be quoted. */
function withoutConfidence(part: Part): Part {
  if (!/^root cause$/i.test(part.title)) {
    return part;
  }
  const blocks = part.blocks.map((b) => ({ ...b, lines: [...b.lines] }));
  for (const block of blocks.filter((b) => b.kind !== 'code').reverse()) {
    const lines = block.lines[block.lines.length - 1].split('\n');
    if (CONFIDENCE.test(lines[lines.length - 1])) {
      lines.pop();
      block.lines[block.lines.length - 1] = lines.join('\n');
      break;
    }
  }
  return {
    ...part,
    blocks: blocks
      .map((b) => (b.kind === 'code' ? b : { ...b, lines: b.lines.map((l) => l.replace(/\n/g, ' ')).filter(Boolean) }))
      .filter((b) => b.lines.length > 0),
  };
}
