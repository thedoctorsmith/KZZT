/** Frame inserted by the /code command; the cursor goes on the empty middle line. */
export const CODE_BLOCK_TEMPLATE = '```\n\n```';
export const CODE_BLOCK_CARET = 4;

/** Cursor between an opening ``` and its closing one: Enter adds a line there instead of sending. */
export function isCaretInCodeBlock(text: string, caret: number): boolean {
  return (text.slice(0, caret).match(/```/g)?.length ?? 0) % 2 === 1;
}
