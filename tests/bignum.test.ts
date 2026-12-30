import { describe, expect, it } from 'vitest';
import { BigNum } from '@core/math/BigNum';

describe('BigNum arithmetic and formatting', () => {
  it('normalizes numbers accurately', () => {
    const a = BigNum.fromNumber(12345);
    expect(a.exponent).toBe(4);
    expect(a.mantissa).toBeCloseTo(1.2345, 6);
    expect(BigNum.fromNumber(0).isZero()).toBe(true);
    expect(BigNum.fromNumber(-42).isNegative()).toBe(true);
  });

  it('supports add, sub, mul, div, pow, floor, cmp, max, min', () => {
    const a = BigNum.fromNumber(500);
    const b = BigNum.fromNumber(1500);
    expect(BigNum.add(a, b).toNumber()).toBeCloseTo(2000, 4);
    expect(BigNum.sub(b, a).toNumber()).toBeCloseTo(1000, 4);
    expect(BigNum.mul(a, b).toNumber()).toBeCloseTo(750000, 1);
    expect(BigNum.div(b, a).toNumber()).toBeCloseTo(3, 6);
    expect(BigNum.pow(BigNum.fromNumber(10), 6).toNumber()).toBeCloseTo(1e6, 0);
    expect(BigNum.floor(BigNum.fromNumber(9.99)).toNumber()).toBe(9);
    expect(BigNum.cmp(a, b)).toBe(-1);
    expect(BigNum.cmp(b, a)).toBe(1);
    expect(BigNum.cmp(a, a)).toBe(0);
    expect(BigNum.max(a, b).toNumber()).toBeCloseTo(1500, 4);
    expect(BigNum.min(a, b).toNumber()).toBeCloseTo(500, 4);
  });

  it('handles huge exponents without overflowing JS number', () => {
    const x = new BigNum(2.5, 45);
    const y = new BigNum(4, 45);
    const prod = BigNum.mul(x, y);
    expect(prod.exponent).toBe(91);
    expect(prod.mantissa).toBeCloseTo(1, 6);
  });

  it('formats K/M/B/T/aa thresholds with 4 significant figures', () => {
    expect(BigNum.formatNumber(0)).toBe('0');
    expect(BigNum.formatNumber(42)).toBe('42');
    expect(BigNum.formatNumber(3.5, 1)).toBe('3.5');
    expect(BigNum.formatNumber(1200)).toBe('1,200');
    expect(BigNum.formatNumber(2600000)).toBe('2.600M');
    expect(BigNum.formatNumber(3.4e9)).toBe('3.400B');
    expect(BigNum.formatNumber(7.2e12)).toBe('7.200T');
    expect(new BigNum(1.5, 15).format(1)).toBe('1.500aa');
    expect(new BigNum(2.3, 18).format(1)).toBe('2.300ab');
    expect(BigNum.formatSig(12340, 4)).toBe('12.34K');
    expect(BigNum.formatSig(150400, 4)).toBe('150.4K');
    expect(BigNum.formatSig(2635000, 4)).toBe('2.635M');
    expect(BigNum.formatSig(9876, 4)).toBe('9,876');
  });

  it('formats costs with exact integers under 10,000 and 4 significant figures above', () => {
    expect(BigNum.formatCost(0)).toBe('0');
    expect(BigNum.formatCost(120)).toBe('120');
    expect(BigNum.formatCost(2400)).toBe('2,400');
    expect(BigNum.formatCost(6500)).toBe('6,500');
    expect(BigNum.formatCost(9999)).toBe('9,999');
    expect(BigNum.formatCost(32000)).toBe('32.00K');
    expect(BigNum.formatCost(420000)).toBe('420.0K');
    expect(BigNum.formatCost(2600000)).toBe('2.600M');
  });
});
