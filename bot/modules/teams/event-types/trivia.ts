import { defineEventType } from '../lib/registry.ts';
import { normalise, shuffled } from '../lib/text.ts';

/**
 * Multiple choice: the correct answer plus up to three false ones, shown as buttons in a random order.
 * Import columns: Author, Reward Points, Question, Image, Correct Answer, False Answer 1, False Answer 2, False Answer 3
 */
export default defineEventType<{ choices: string[] }>({
  name: 'trivia',
  label: 'Trivia',
  description: 'Pick the right answer. Every correct player earns points for their team.',

  fields: [
    { key: 'question', label: 'Question', type: 'textarea', required: true },
    { key: 'image', label: 'Image', type: 'image', help: 'Optional. A link to an image, or upload one.' },
    { key: 'answer', label: 'Correct Answer', type: 'text', required: true },
    { key: 'wrong1', label: 'False Answer 1', type: 'text', required: true },
    { key: 'wrong2', label: 'False Answer 2', type: 'text' },
    { key: 'wrong3', label: 'False Answer 3', type: 'text' },
  ],

  mode: 'share',

  prepare: (c) => {
    const all = [String(c.data.answer), ...falseAnswers(c.data)];
    return { choices: shuffled(all) };
  },

  prompt: (c) => `**${String(c.data.question)}**`,

  image: (c) => (c.data.image ? String(c.data.image) : undefined),

  input: {
    kind: 'buttons',
    choices: (_c, s) => s.choices.map((label) => ({ label })),
  },

  check: (c, _s, answer) => normalise(answer) === normalise(String(c.data.answer)),
});

function falseAnswers(data: Record<string, unknown>) {
  // Content saved before the separate columns kept false answers in a 'wrong' list.
  const list = Array.isArray(data.wrong) ? data.wrong : [data.wrong1, data.wrong2, data.wrong3];

  return list
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .slice(0, 3);
}
