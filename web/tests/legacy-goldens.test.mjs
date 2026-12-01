import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = file => readFileSync(new URL('../../legacy/mosaic/src/game/' + file, import.meta.url), 'utf8');
function evaluate(file, load) {
  const compiled = ts.transpileModule(source(file), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)(load, exports);
  return exports;
}
const types = evaluate('types.ts', () => { throw new Error('Unexpected types import'); });
const { MosaicGame } = evaluate('index.ts', name => {
  switch (name) {
    case 'lodash': return {
      times: (length, fn) => Array.from({ length }, (_, i) => fn(i)),
      dropRight: (arr, count) => arr.slice(0, -count),
      each: (obj, fn) => { for (const [key, value] of Object.entries(obj)) fn(value, key); },
      shuffle: arr => arr.slice(),
    };
    case 'boardgame.io/core': return { INVALID_MOVE: Symbol('invalid') };
    case './types': return types;
    case '../config': return { GAME_ID: 'azul-fixture' };
    default: throw new Error('Unexpected legacy import ' + name);
  }
});
const cases = JSON.parse(readFileSync(new URL('../../testdata/goldens/scoring.json', import.meta.url), 'utf8'));
const colors = Object.values(types.GameTileType);
for (const fixture of cases) {
  test(fixture.name, () => {
    const ctx = { numPlayers: 2 };
    const G = MosaicGame.setup({ ctx, random: { Shuffle: tiles => tiles } });
    const player = G.players['0'];
    G.tileGroups = [];
    G.scoreboard['0'] = fixture.start;
    fixture.wall.forEach((row, r) => row.forEach((color, c) => {
      if (color) player.rightSlots[r][c].tile = { type: colors[color - 1] };
    }));
    fixture.pattern.forEach((color, r) => {
      player.leftSlots[r].fill({ type: colors[color - 1] }, 0, fixture.count[r]);
    });
    player.minusPoints = fixture.floor.filter(Boolean);
    MosaicGame.moves.endTurn.move({ G, ctx, events: { endTurn() {} } });
    assert.equal(G.scoreboard['0'], fixture.score);
  });
}
