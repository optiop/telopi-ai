import { runDeletion, watchDeletions } from './deletions';

it('counts the newest deletion, also when an older one is done after it', async () => {
  for (const id of [undefined, 'a']) {
    let finish = () => {};
    const slow = runDeletion(id, () => new Promise<void>((done) => (finish = done)));
    const deletedSince = watchDeletions();
    const fast = runDeletion(id, () => Promise.resolve());
    await fast;
    finish();
    await slow;
    expect(await deletedSince('a')).toBe(true);
    expect(await watchDeletions()('a')).toBe(false);
  }
});
