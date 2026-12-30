export interface BigNumData {
  mantissa: number;
  exponent: number;
}

const SUFFIX_STANDARD: string[] = ['', 'K', 'M', 'B', 'T'];

export class BigNum {
  readonly mantissa: number;
  readonly exponent: number;

  constructor(mantissa: number, exponent: number) {
    if (!Number.isFinite(mantissa) || !Number.isFinite(exponent) || mantissa === 0) {
      this.mantissa = 0;
      this.exponent = 0;
      return;
    }
    const sign: number = mantissa < 0 ? -1 : 1;
    let absM: number = Math.abs(mantissa);
    let exp: number = Math.floor(exponent);
    const frac: number = exponent - exp;
    if (frac !== 0) {
      absM *= Math.pow(10, frac);
    }
    const shift: number = Math.floor(Math.log10(absM));
    absM /= Math.pow(10, shift);
    exp += shift;
    if (absM >= 10) {
      absM /= 10;
      exp += 1;
    } else if (absM < 1) {
      absM *= 10;
      exp -= 1;
    }
    this.mantissa = sign * absM;
    this.exponent = exp;
  }

  static zero(): BigNum {
    return new BigNum(0, 0);
  }

  static fromNumber(value: number): BigNum {
    if (!Number.isFinite(value) || value === 0) {
      return new BigNum(0, 0);
    }
    return new BigNum(value, 0);
  }

  static fromData(data: BigNumData): BigNum {
    return new BigNum(data.mantissa, data.exponent);
  }

  toData(): BigNumData {
    return { mantissa: this.mantissa, exponent: this.exponent };
  }

  toNumber(): number {
    if (this.mantissa === 0) {
      return 0;
    }
    if (this.exponent > 308) {
      return this.mantissa > 0 ? Number.MAX_VALUE : -Number.MAX_VALUE;
    }
    if (this.exponent < -308) {
      return 0;
    }
    return this.mantissa * Math.pow(10, this.exponent);
  }

  isZero(): boolean {
    return this.mantissa === 0;
  }

  isNegative(): boolean {
    return this.mantissa < 0;
  }

  static add(a: BigNum, b: BigNum): BigNum {
    if (a.mantissa === 0) {
      return b;
    }
    if (b.mantissa === 0) {
      return a;
    }
    if (a.exponent < b.exponent) {
      return BigNum.add(b, a);
    }
    const diff: number = a.exponent - b.exponent;
    if (diff > 15) {
      return a;
    }
    const sum: number = a.mantissa + b.mantissa / Math.pow(10, diff);
    return new BigNum(sum, a.exponent);
  }

  static sub(a: BigNum, b: BigNum): BigNum {
    return BigNum.add(a, new BigNum(-b.mantissa, b.exponent));
  }

  static mul(a: BigNum, b: BigNum): BigNum {
    if (a.mantissa === 0 || b.mantissa === 0) {
      return BigNum.zero();
    }
    return new BigNum(a.mantissa * b.mantissa, a.exponent + b.exponent);
  }

  static scale(a: BigNum, factor: number): BigNum {
    if (a.mantissa === 0 || factor === 0 || !Number.isFinite(factor)) {
      return BigNum.zero();
    }
    return new BigNum(a.mantissa * factor, a.exponent);
  }

  static div(a: BigNum, b: BigNum): BigNum {
    if (a.mantissa === 0 || b.mantissa === 0) {
      return BigNum.zero();
    }
    return new BigNum(a.mantissa / b.mantissa, a.exponent - b.exponent);
  }

  static pow(base: BigNum, p: number): BigNum {
    if (p === 0) {
      return BigNum.fromNumber(1);
    }
    if (base.mantissa <= 0) {
      return BigNum.zero();
    }
    const log10Val: number = (Math.log10(base.mantissa) + base.exponent) * p;
    const exp: number = Math.floor(log10Val);
    const mant: number = Math.pow(10, log10Val - exp);
    return new BigNum(mant, exp);
  }

  static floor(a: BigNum): BigNum {
    if (a.exponent < 0 || a.mantissa === 0) {
      return BigNum.zero();
    }
    if (a.exponent > 15) {
      return a;
    }
    return BigNum.fromNumber(Math.floor(a.toNumber()));
  }

  static cmp(a: BigNum, b: BigNum): number {
    if (a.mantissa === 0 && b.mantissa === 0) {
      return 0;
    }
    if (a.mantissa >= 0 && b.mantissa < 0) {
      return 1;
    }
    if (a.mantissa < 0 && b.mantissa >= 0) {
      return -1;
    }
    const sign: number = a.mantissa < 0 ? -1 : 1;
    if (a.exponent !== b.exponent) {
      return a.exponent > b.exponent ? sign : -sign;
    }
    if (Math.abs(a.mantissa - b.mantissa) < 1e-12) {
      return 0;
    }
    return a.mantissa > b.mantissa ? sign : -sign;
  }

  static max(a: BigNum, b: BigNum): BigNum {
    return BigNum.cmp(a, b) >= 0 ? a : b;
  }

  static min(a: BigNum, b: BigNum): BigNum {
    return BigNum.cmp(a, b) <= 0 ? a : b;
  }

  static formatNumber(value: number, decimals: number = 1): string {
    return BigNum.fromNumber(value).format(decimals);
  }

  static formatSig(value: number, sigFigs: number = 4): string {
    if (!Number.isFinite(value) || value === 0) {
      return '0';
    }
    const signStr: string = value < 0 ? '-' : '';
    const absVal: number = Math.abs(value);
    if (absVal < 10000) {
      if (absVal < 10) {
        return signStr + absVal.toFixed(Math.max(1, Math.min(2, sigFigs - 2)));
      }
      if (absVal < 100) {
        return signStr + absVal.toFixed(1).replace(/\.0$/, '');
      }
      return signStr + Math.floor(absVal).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
    const bn: BigNum = BigNum.fromNumber(absVal);
    return signStr + bn.formatSigFigs(sigFigs);
  }

  static formatCost(value: number): string {
    if (!Number.isFinite(value) || value <= 0) {
      return '0';
    }
    const rounded: number = Math.floor(value);
    if (rounded < 10000) {
      return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
    const bn: BigNum = BigNum.fromNumber(rounded);
    return bn.formatSigFigs(4);
  }

  formatSigFigs(sigFigs: number = 4): string {
    if (this.mantissa === 0) {
      return '0';
    }
    const signStr: string = this.mantissa < 0 ? '-' : '';
    const absExp: number = this.exponent;
    if (absExp < 4) {
      const n: number = Math.abs(this.toNumber());
      if (n < 10) {
        return signStr + n.toFixed(Math.max(1, Math.min(3, sigFigs - 1)));
      }
      if (n < 100) {
        return signStr + n.toFixed(Math.max(0, Math.min(2, sigFigs - 2)));
      }
      return signStr + Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
    const tier: number = Math.floor(absExp / 3);
    const scaled: number = Math.abs(this.mantissa) * Math.pow(10, absExp - tier * 3);
    const intDigits: number = scaled >= 100 ? 3 : (scaled >= 10 ? 2 : 1);
    const fracDigits: number = Math.max(0, sigFigs - intDigits);
    const numStr: string = scaled.toFixed(fracDigits);
    if (tier < SUFFIX_STANDARD.length) {
      return signStr + numStr + SUFFIX_STANDARD[tier];
    }
    const alphaIndex: number = tier - SUFFIX_STANDARD.length;
    const first: number = Math.floor(alphaIndex / 26);
    const second: number = alphaIndex % 26;
    if (first < 26) {
      const suffix: string = String.fromCharCode(97 + first) + String.fromCharCode(97 + second);
      return signStr + numStr + suffix;
    }
    return signStr + Math.abs(this.mantissa).toFixed(3) + 'e' + absExp.toString();
  }

  format(decimals: number = 1): string {
    if (this.mantissa === 0) {
      return '0';
    }
    const absExp: number = this.exponent;
    if (absExp >= 4) {
      return this.formatSigFigs(4);
    }
    const signStr: string = this.mantissa < 0 ? '-' : '';
    const n: number = Math.abs(this.toNumber());
    if (absExp < 3) {
      if (n < 10 && decimals > 0 && Math.abs(n - Math.round(n)) > 0.05) {
        return signStr + n.toFixed(1);
      }
      return signStr + Math.floor(n).toString();
    }
    // 1,000 .. 9,999 exact integer with commas
    return signStr + Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
}
