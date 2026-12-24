import { readAnswer } from './answer';

const ANSWER = `## Root cause
An alert says
Confidence: high
but the pool is full.

Confidence: low

## Evidence
- Connections went
  from 20 to 100.

- 214 log lines.
\`\`\`
# not a heading
- not a list
\`\`\`

## What to do
1. Go back.
2) Then look.`;

describe('readAnswer', () => {
  it('reads headings, lists and code, and leaves out only its own confidence', () => {
    expect(readAnswer(ANSWER)).toEqual([
      {
        title: 'Root cause',
        blocks: [{ kind: 'text', lines: ['An alert says Confidence: high but the pool is full.'] }],
      },
      {
        title: 'Evidence',
        blocks: [
          { kind: 'bullets', lines: ['Connections went from 20 to 100.', '214 log lines.'] },
          { kind: 'code', lines: ['# not a heading', '- not a list'] },
        ],
      },
      { title: 'What to do', blocks: [{ kind: 'steps', lines: ['Go back.', 'Then look.'], start: 1 }] },
    ]);
  });

  it('leaves out a confidence in the same paragraph as the cause', () => {
    expect(readAnswer('## Root cause\nThe pool is full.\n**Confidence:** high')[0].blocks).toEqual([
      { kind: 'text', lines: ['The pool is full.'] },
    ]);
  });

  it('goes on counting after a command between two steps', () => {
    expect(readAnswer('1. Go back:\n   ```\n   kubectl x\n     y\n   ```\n2. Then look.')[0].blocks).toEqual([
      { kind: 'steps', lines: ['Go back:'], start: 1 },
      { kind: 'code', lines: ['kubectl x', '  y'] },
      { kind: 'steps', lines: ['Then look.'], start: 2 },
    ]);
  });

  it('loses no line to a fence that is none', () => {
    expect(readAnswer('Run ```x``` now.\n```kubectl y``` first.\n\nThen look.')[0].blocks).toEqual([
      { kind: 'text', lines: ['Run ```x``` now. ```kubectl y``` first.'] },
      { kind: 'text', lines: ['Then look.'] },
    ]);
    expect(readAnswer('```\n~~~ log\n~~~\n```\nDone.')[0].blocks).toEqual([
      { kind: 'code', lines: ['~~~ log', '~~~'] },
      { kind: 'text', lines: ['Done.'] },
    ]);
  });

  it('keeps an answer without headings, and gives nothing for an empty one', () => {
    expect(readAnswer('Just text.')).toEqual([{ title: '', blocks: [{ kind: 'text', lines: ['Just text.'] }] }]);
    expect(readAnswer('')).toEqual([]);
  });
});
