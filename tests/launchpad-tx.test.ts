import { describe, expect, it } from 'bun:test';
import { classifyTransactionError } from '../src/lib/launchpad/tx';

describe('launchpad transaction outcomes', () => {
  const hash = `0x${'1'.repeat(64)}`;

  it('reports an unsubmitted wallet rejection as failed', () => {
    expect(classifyTransactionError({ code: 'ACTION_REJECTED' }, false)).toEqual({ kind: 'failed' });
  });

  it('does not report a submitted transaction as failed when confirmation is unavailable', () => {
    expect(classifyTransactionError(new Error('RPC unavailable'), true, hash)).toEqual({ kind: 'unknown', hash });
  });

  it('reports a reverted transaction as failed', () => {
    expect(classifyTransactionError({ receipt: { transactionHash: hash, status: 0 } }, true, hash)).toEqual({ kind: 'failed' });
  });

  it('accepts a successfully confirmed replacement transaction', () => {
    const receipt = { transactionHash: hash, status: 1 };
    expect(classifyTransactionError({ code: 'TRANSACTION_REPLACED', cancelled: false, receipt }, true)).toEqual({ kind: 'confirmed', receipt });
  });

  it('does not treat a cancelled replacement as successful', () => {
    expect(classifyTransactionError({ code: 'TRANSACTION_REPLACED', cancelled: true, receipt: { transactionHash: hash, status: 1 } }, true)).toEqual({ kind: 'failed' });
  });
});
