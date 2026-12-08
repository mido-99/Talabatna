import { describe, expect, it } from 'vitest';
import { fold } from './fold';

describe('fold', () => {
  it('folds hamza and ta marbuta', () => {
    expect(fold('أوقية')).toBe('اوقيه');
    expect(fold('اوقية')).toBe('اوقيه');
    expect(fold('ملوخية')).toBe('ملوخيه');
    expect(fold('ملوخيه')).toBe('ملوخيه');
  });

  it('folds alef maqsura to ya', () => {
    expect(fold('مصطفى')).toBe('مصطفي');
  });

  it('folds hamza carriers and drops a standalone hamza', () => {
    expect(fold('مؤن')).toBe('مون');
    expect(fold('شاطئ')).toBe('شاطي');
    expect(fold('شيء')).toBe('شي');
  });

  it('ignores tashkeel', () => {
    expect(fold('بَيْض')).toBe('بيض');
    expect(fold('بِيض')).toBe('بيض');
    expect(fold('أَوْقِيَة')).toBe('اوقيه');
  });

  it('converts Arabic-Indic digits', () => {
    expect(fold('٣ كيلو')).toBe('3 كيلو');
    expect(fold('١٢')).toBe('12');
  });
});
