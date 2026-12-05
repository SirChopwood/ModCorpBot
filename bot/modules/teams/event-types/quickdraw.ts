import { __ } from '../../../src/sdk.ts';
import { defineEventType } from '../lib/registry.ts';

/** First to press the button wins the full reward for their team. */
export default defineEventType({
  name: 'quickdraw',
  label: 'Quick draw',
  description: 'Be the first to press the button when it appears.',

  fields: [
    { key: 'prompt', label: 'Message', type: 'text', required: true, help: 'For example: The treasure chest has appeared!' },
    { key: 'button', label: 'Button text', type: 'text', help: 'Default: Grab it!' },
  ],

  mode: 'first',

  prompt: (c) => `**${String(c.data.prompt)}**`,

  input: {
    kind: 'buttons',
    choices: (c) => {
      const label = String(c.data.button || __('Grab it!'));
      return [{ label, style: 'Success' }];
    },
  },

  check: () => true,
});
