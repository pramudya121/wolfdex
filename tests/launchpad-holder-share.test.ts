import { describe, expect, it } from 'bun:test';
import { BigNumber, ethers } from 'ethers';
import { formatHolderShare } from '../src/lib/launchpad/holder-share';

describe('launchpad holder shares', () => {
  it('distinguishes minted supply from the curve reference supply', () => {
    const balance = BigNumber.from('3553663232444908812506920');
    expect(formatHolderShare(balance, balance)).toBe('100.0000%');
    expect(formatHolderShare(balance, ethers.utils.parseEther('1000000000'))).toBe('0.3553%');
  });

  it('handles unavailable, zero, and very small denominators safely', () => {
    expect(formatHolderShare(BigNumber.from(1), null)).toBe('—');
    expect(formatHolderShare(BigNumber.from(1), BigNumber.from(0))).toBe('—');
    expect(formatHolderShare(BigNumber.from(1), BigNumber.from(10000001))).toBe('<0.0001%');
    expect(formatHolderShare(BigNumber.from(0), BigNumber.from(10))).toBe('0.0000%');
  });

  it('does not cap shares when supply exceeds the curve reference', () => {
    expect(formatHolderShare(BigNumber.from(120), BigNumber.from(100))).toBe('120.0000%');
  });
});
