import type { DataAction } from './data';

/** Shared, executable recipe for automatic and manual component authoring. */
export const randomQuestionExample = {
  variables: [
    { name: 'remaining', type: 'list', initial: [], parameter: 'questions' },
    { name: 'pickedIndex', type: 'number', initial: 0 },
    { name: 'question', type: 'dictionary', initial: {} },
  ],
  condition: { op: 'gt', args: [{ op: 'length', args: [{ variable: 'remaining' }] }, { literal: 0 }] },
  actions: [
    { type: 'updateData', variable: 'pickedIndex', operation: 'set', value: {
      op: 'randomInt', args: [{ literal: 0 }, { op: 'sub', args: [{ op: 'length', args: [{ variable: 'remaining' }] }, { literal: 1 }] }],
    } },
    { type: 'updateData', variable: 'question', operation: 'set', value: {
      op: 'get', args: [{ variable: 'remaining' }, { variable: 'pickedIndex' }],
    } },
    { type: 'updateData', variable: 'remaining', operation: 'remove', index: { variable: 'pickedIndex' } },
  ] as DataAction[],
  reset: { type: 'updateData', variable: 'remaining', operation: 'set', value: { parameter: 'questions' } } as DataAction,
};
