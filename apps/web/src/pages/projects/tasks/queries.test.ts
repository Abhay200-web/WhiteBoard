import { describe, expect, it } from 'vitest';
import { inTaskOrder } from './queries';

/** A request that finishes when the test calls `finish`. */
function slowRequest(log: string[], name: string) {
  let finish: () => void = () => undefined;
  const done = new Promise<void>((resolve) => (finish = resolve));
  const send = () => {
    log.push(`start ${name}`);
    return done.then(() => {
      log.push(`end ${name}`);
      return name;
    });
  };
  return { send, finish };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('inTaskOrder', () => {
  it('sends a second change for the same task only after the first has finished', async () => {
    const log: string[] = [];
    const first = slowRequest(log, 'date');
    const second = slowRequest(log, 'done');

    const a = inTaskOrder('task-1', first.send);
    const b = inTaskOrder('task-1', second.send);
    await tick();
    expect(log).toEqual(['start date']);

    first.finish();
    await tick();
    expect(log).toEqual(['start date', 'end date', 'start done']);

    second.finish();
    await expect(Promise.all([a, b])).resolves.toEqual(['date', 'done']);
  });

  it('does not hold up a change to a different task', async () => {
    const log: string[] = [];
    const first = slowRequest(log, 'one');
    const other = slowRequest(log, 'two');

    void inTaskOrder('task-1', first.send);
    void inTaskOrder('task-2', other.send);
    await tick();
    expect(log).toEqual(['start one', 'start two']);

    first.finish();
    other.finish();
  });

  it('keeps the queue going after a refused change', async () => {
    const failing = () => Promise.reject(new Error('refused'));
    const next = () => Promise.resolve('saved');

    await expect(inTaskOrder('task-3', failing)).rejects.toThrow('refused');
    await expect(inTaskOrder('task-3', next)).resolves.toBe('saved');
  });
});
