import { __ } from '../../../src/sdk.ts';
import { defineEventType } from '../lib/registry.ts';
import { normalise, shuffled } from '../lib/text.ts';

/**
 * Unscramble a word. Answers are typed in a private text box.
 * Import columns: Author, Reward Points, Original Word
 */

const scrambleWord = (word: string) => shuffled([...word]).join('');

export default defineEventType<{ scrambled: string }>({
  name: 'anagram',
  label: 'Anagram',
  description: 'Unscramble the letters. Every correct player earns points for their team.',

  fields: [
    { key: 'word', label: 'Original Word', type: 'text', required: true },
  ],

  mode: 'share',

  prepare: (c) => {
    const word = String(c.data.word).toUpperCase();
    let scrambled = word;

    // Make sure it actually changes, where the word allows it.
    for (let i = 0; i < 10 && scrambled === word; i++) {
      scrambled = word.split(' ').map(scrambleWord).join(' ');
    }

    return { scrambled };
  },

  prompt: (_c, s) => `\`${s.scrambled.split('').join(' ')}\``,

  // Getters, so the labels are translated when shown rather than once at load.
  input: {
    kind: 'modal',
    get button() {
      return __('Answer');
    },
    get label() {
      return __('Your answer');
    },
  },

  check: (c, _s, answer) => normalise(answer) === normalise(String(c.data.word)),
});
