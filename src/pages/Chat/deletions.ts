/**
 * What was deleted while an answer was on its way: Telopi's API keeps an answer when it is
 * finished, so it has to be deleted once more. Kept outside the page, because a person can
 * leave the chat and come back while their question is still being answered.
 */
let started = 0;
let allDeleted = 0;
const deleted = new Map<string, number>();
let running: Promise<unknown> = Promise.resolve();

/** Runs a deletion of one conversation, or of all without an id. Only one that worked counts. */
export async function runDeletion(id: string | undefined, request: () => Promise<unknown>) {
  const mine = ++started;
  const done = request().then(() => {
    if (id) {
      deleted.set(id, Math.max(mine, deleted.get(id) ?? 0));
    } else {
      allDeleted = Math.max(mine, allDeleted);
    }
  });
  running = Promise.allSettled([running, done]);
  await done;
}

/**
 * Call when a question is asked. The function it returns says, once no deletion is running,
 * whether the conversation the answer was kept in was deleted after the question.
 */
export function watchDeletions() {
  const asked = started;
  return async (chat: string) => {
    await running;
    return allDeleted > asked || (deleted.get(chat) ?? 0) > asked;
  };
}
