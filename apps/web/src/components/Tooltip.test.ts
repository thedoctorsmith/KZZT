import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Tooltip } from './Tooltip';

const render = (button: ReturnType<typeof h>) =>
  renderToStaticMarkup(h(Tooltip, { content: 'Mute microphone', children: button }));

describe('Tooltip accessible name', () => {
  it('labels an icon-only button with the tooltip text', () => {
    expect(render(h('button', null, h('svg')))).toContain('aria-label="Mute microphone"');
  });

  it('leaves a button with visible text alone', () => {
    expect(render(h('button', null, h('span', null, 'Video')))).not.toContain('aria-label');
  });

  it('keeps an existing label', () => {
    expect(render(h('button', { 'aria-label': 'Mic' }, h('svg')))).toContain('aria-label="Mic"');
  });
});
