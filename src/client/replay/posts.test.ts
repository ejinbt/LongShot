import test from 'node:test';
import assert from 'node:assert/strict';
import { distancePostsFor } from './posts.ts';

test('distancePostsFor returns 3f, 2f, 1f in order for mile (1f at 875)', () => {
  const posts = distancePostsFor('mile');
  assert.equal(posts.length, 3);
  assert.deepEqual(
    posts.map((p) => p.label),
    ['3f', '2f', '1f']
  );
  assert.equal(posts[0].position, 625);
  assert.equal(posts[1].position, 750);
  assert.equal(posts[2].position, 875);
});

test('distancePostsFor handles sprint (6f) and marathon (16f)', () => {
  const sprint = distancePostsFor('sprint');
  assert.equal(sprint[0].position, 500);
  assert.ok(Math.abs(sprint[1].position - 666.6667) < 0.01);
  assert.ok(Math.abs(sprint[2].position - 833.3333) < 0.01);

  const marathon = distancePostsFor('marathon');
  assert.equal(marathon[0].position, 812.5);
  assert.equal(marathon[1].position, 875);
  assert.equal(marathon[2].position, 937.5);
});
