import assert from 'node:assert/strict';
import test from 'node:test';
import { DART_FIELDS, average, parseDartsGame, replayGame, scoreVisit, shufflePlayers, suggestCheckout } from '../src/darts/game.ts';

const rules = { startScore: 301, legCount: 3, doubleIn: false, doubleOut: true, legEnd: 'first' };
const antek = { id: 'antek', name: 'Antek' };
const julka = { id: 'julka', name: 'Julka' };
const dart = (field, multiplier = 1) => ({ field, multiplier });
const turn = (player, ...darts) => ({ playerId: player.id, darts });
const t20 = dart(20, 3);
const d20 = dart(20, 2);
const miss = dart(0);
const tonEighty = (player) => turn(player, t20, t20, t20);
const finish121 = (player) => turn(player, t20, dart(17, 3), dart(5, 2));
const game = (legs, options = {}) => ({ players: [antek, julka], rules: { ...rules, ...options }, legs, draft: [] });

test('double-in waits for a double while counting earlier darts', () => {
  const score = scoreVisit({ ...rules, doubleIn: true }, { remaining: 301, opened: false }, [t20, d20, dart(19, 3)]);
  assert.deepEqual(score, { remaining: 204, opened: true, points: 97, dartsUsed: 3, outcome: 'scored' });
});

test('bust restores the score for the visit and counts darts actually thrown', () => {
  for (const [remaining, shots, used] of [[121, [t20, t20], 2], [60, [t20], 1], [41, [d20], 1]]) {
    assert.deepEqual(scoreVisit(rules, { remaining, opened: true }, shots), {
      remaining, opened: true, points: 0, dartsUsed: used, outcome: 'bust',
    });
  }
});

test('bull is a double-out and straight-out allows a single finish', () => {
  assert.equal(scoreVisit(rules, { remaining: 50, opened: true }, [dart(25, 2)]).outcome, 'checkout');
  assert.equal(scoreVisit({ ...rules, doubleOut: false }, { remaining: 1, opened: true }, [dart(1)]).outcome, 'checkout');
});

test('checkout suggestions follow the draft and use only darts left in the visit', () => {
  const checkout = (draft) => suggestCheckout(rules, scoreVisit(rules, { remaining: 100, opened: true }, draft), 3 - draft.length);
  assert.deepEqual(checkout([]), [t20, d20]);
  assert.deepEqual(checkout([t20]), [d20]);
  assert.deepEqual(checkout([dart(20), t20]), [dart(10, 2)]);
  assert.equal(checkout([miss, miss]), null);
  assert.deepEqual(checkout([miss]), [t20, d20]);
  assert.equal(checkout([t20, d20]), null);
});

test('checkout suggestions respect game rules, including busts and the bull', () => {
  const checkout = (remaining, options = rules, opened = true, draft = []) =>
    suggestCheckout(options, scoreVisit(options, { remaining, opened }, draft), 3 - draft.length);
  assert.deepEqual(checkout(170), [t20, t20, dart(25, 2)]);
  assert.equal(checkout(169), null);
  assert.equal(checkout(20, rules, true, [t20]), null);
  assert.deepEqual(checkout(20, { ...rules, doubleOut: false }), [dart(20)]);
  assert.deepEqual(checkout(20, { ...rules, doubleIn: true, doubleOut: false }, false), [dart(10, 2)]);
});

test('checkout routes leave familiar doubles and open long finishes on a treble', () => {
  for (const [remaining, route] of [
    [19, [dart(3), dart(8, 2)]],
    [41, [dart(9), dart(16, 2)]],
    [60, [dart(20), d20]],
    [61, [dart(15, 3), dart(8, 2)]],
    [121, [t20, dart(15, 3), dart(8, 2)]],
  ]) {
    const preview = scoreVisit(rules, { remaining, opened: true }, []);
    assert.deepEqual(suggestCheckout(rules, preview, 3), route);
  }
});

test('all reachable checkouts still fit the score, legal fields and remaining darts', () => {
  const hits = DART_FIELDS.flatMap((field) => (field === 25 ? [25, 50] : [field, field * 2, field * 3]));
  for (const doubleOut of [true, false]) {
    const options = { ...rules, doubleOut };
    const reachable = new Set(doubleOut ? DART_FIELDS.map((field) => 2 * field) : hits);
    for (let left = 1; left <= 3; left++) {
      for (let remaining = 1; remaining <= 180; remaining++) {
        const score = { remaining, opened: true };
        const route = suggestCheckout(options, scoreVisit(options, score, []), left);
        assert.equal(!!route, reachable.has(remaining), `${remaining} points with ${left} darts`);
        if (route) {
          assert.ok(route.length <= left);
          assert.ok(route.every(({ field, multiplier }) => DART_FIELDS.includes(field) && !(field === 25 && multiplier === 3)));
          assert.equal(scoreVisit(options, score, route).outcome, 'checkout');
        }
      }
      for (const finish of [...reachable]) for (const points of hits) reachable.add(finish + points);
    }
  }
});

test('shuffle changes the starter, keeps the selected roster and rotates the next leg', () => {
  const pair = [antek.id, julka.id];
  assert.deepEqual(shufflePlayers(pair), [julka.id, antek.id]);
  assert.deepEqual(pair, [antek.id, julka.id]);
  const roster = [...pair, 'guest:ada', 'guest:jan'];
  const shuffled = shufflePlayers(roster);
  assert.notEqual(shuffled[0], roster[0]);
  assert.deepEqual([...shuffled].sort(), [...roster].sort());
  const saved = { ...game([[]]), players: [julka, antek] };
  assert.equal(replayGame(saved).leg.next.player.id, julka.id);
  assert.equal(replayGame({ ...saved, legs: [[tonEighty(julka), finish121(julka)], []] }).leg.next.player.id, antek.id);
});

test('best of 3 and 5 stop on the deciding win and a correction reopens the match', () => {
  const a = [tonEighty(antek), finish121(antek)];
  const j = [tonEighty(julka), finish121(julka)];
  for (const [legCount, legs] of [[3, [a, a]], [5, [a, a, a]], [5, [a, j, a, a]], [5, [a, j, a, j, a]]]) {
    const options = { legCount };
    const previous = legs.slice(0, -1);
    assert.equal(replayGame(game(previous, options)).finished, false);
    assert.equal(replayGame(game(legs, options)).finished, true);
    assert.equal(replayGame(game([...previous, a.slice(0, -1)], options)).finished, false);
  }
});

test('in placing mode the last leg is won after all players have finished', () => {
  const complete = [tonEighty(antek), tonEighty(julka), finish121(antek), finish121(julka)];
  const partial = replayGame(game([complete, complete.slice(0, 3)], { legEnd: 'all' }));
  assert.equal(partial.finished, false);
  assert.equal(partial.totals[0].wins, 1);
  assert.equal(partial.leg.next.player.id, julka.id);
  assert.equal(replayGame(game([complete, complete], { legEnd: 'all' })).finished, true);
});

test('the first finish ends a leg and the next leg rotates the starter', () => {
  const turns = [tonEighty(antek), turn(julka, miss, miss, miss), finish121(antek)];
  const progress = replayGame(game([turns]));
  assert.equal(progress.leg.next, null);
  assert.deepEqual(progress.leg.finishOrder, [antek]);
  assert.equal(progress.totals[0].wins, 1);
  assert.equal(replayGame(game([turns, []])).leg.next.player.id, julka.id);
  assert.equal(replayGame(game([turns], { legCount: 1 })).finished, true);
});

test('playing for places lets the remaining player finish and skips the leader', () => {
  const turns = [tonEighty(antek), tonEighty(julka), finish121(antek)];
  const options = { legEnd: 'all', legCount: 1 };
  assert.equal(replayGame(game([turns], options)).leg.next.player.id, julka.id);
  const progress = replayGame(game([[...turns, finish121(julka)]], options));
  assert.deepEqual(progress.leg.finishOrder, [antek, julka]);
  assert.equal(progress.finished, true);
});

test('match average is weighted by actual darts, including misses and a short finish', () => {
  const shortFinish = [tonEighty(antek), turn(antek, t20, d20, dart(1)), turn(antek, dart(10, 2))];
  const saved = { ...game([shortFinish, [turn(antek, miss, miss, miss)]]), players: [antek] };
  const progress = replayGame(saved);
  assert.equal(average(progress.leg.scores[0].points, progress.leg.scores[0].dartsThrown), 0);
  assert.equal(average(progress.totals[0].points, progress.totals[0].dartsThrown), 90.3);
});

test('removing a visit recomputes scores without moving darts between players', () => {
  const turns = [tonEighty(antek), turn(julka, dart(1), dart(2), dart(3)), finish121(antek)];
  const progress = replayGame(game([turns.slice(1)]));
  assert.deepEqual(progress.leg.scores.map((score) => score.remaining), [180, 295]);
  assert.equal(progress.leg.next.player.id, julka.id);
});

test('a visit that becomes impossible after correction cannot be silently truncated', () => {
  const turns = [tonEighty(antek), turn(antek, t20, t20), turn(antek, d20, d20, d20), finish121(antek)];
  const saved = { ...game([turns]), players: [antek] };
  assert.equal(replayGame(saved).leg.next, null);
  assert.equal(replayGame({ ...saved, legs: [turns.slice(1)] }), null);
});

test('reload restores a pending visit and rejects malformed stored moves', () => {
  const saved = { ...game([[tonEighty(antek)]]), draft: [dart(18, 2), miss] };
  assert.deepEqual(parseDartsGame(JSON.stringify(saved)), saved);
  assert.equal(parseDartsGame(JSON.stringify({ ...saved, draft: [dart(25, 3)] })), null);
  assert.equal(parseDartsGame('{'), null);
});
