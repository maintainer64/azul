import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/moves.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { available, shape, groupSize, overflow, floorPreview, suggest } = await import(
  'data:text/javascript,' + encodeURIComponent(code)
);

test('selection keeps the server move identity and respects rotation', () => {
  const moves = [
    { source: 1, cell: 2, rotation: 1 },
    { source: 2, cell: 2 },
    { source: 1, cell: 4 },
  ];
  assert.equal(available(moves, 1, 0, 1)[0], moves[0]);
  assert.equal(available(moves, 1, 0, 0)[0], moves[2]);
  assert.deepEqual(shape({ cells: [7, 6, 0] }, 6), [
    [2, 2],
    [1, 2],
    [1, 1],
  ]);
});
test('draft previews count surplus and floor', () => {
  const game = {
    current: 0,
    azul: { boards: [{ count: [0, 0, 1] }], middle: [0, 4], factories: [[1, 3]] },
  };
  assert.equal(groupSize(game, 0, 2), 3);
  assert.equal(overflow(game, { source: 9, color: 2, cell: 2 }), 2);
  assert.equal(overflow(game, { source: 0, color: 2, cell: 5 }), 3);
});

test('marker takes the first free slot and preview caps the cost at the size of the floor', () => {
  const game = {
    current: 0,
    phase: 'draft',
    azul: {
      marker: true,
      middle: [4],
      boards: [{ floor: [2, 3, 0, 0, 0, 0, 0], count: [0, 1, 1, 0, 0] }],
    },
  };
  const m = { source: 9, color: 1, cell: 1 };
  assert.deepEqual(floorPreview(game, m), { tiles: [2, 3, 6, 1, 1, 1, 0], cost: 9 });
  assert.deepEqual(game.azul.boards[0].floor, [2, 3, 0, 0, 0, 0, 0]);
  game.azul.boards[0].floor = [2, 3, 2, 3, 2, 3, 0];
  assert.deepEqual(floorPreview(game, m), { tiles: [2, 3, 2, 3, 2, 3, 6], cost: 3 });
  const safe = { ...m, cell: 3 };
  assert.equal(suggest(game, [m, safe]), safe);
});
test('hints use an existing legal move, keep ties stable and never invent a move', () => {
  const moves = [{ points: 1 }, { points: 5 }, { points: 5 }];
  assert.equal(suggest({ phase: 'place' }, moves), moves[1]);
  assert.equal(suggest({ phase: 'place' }, []), undefined);
});
