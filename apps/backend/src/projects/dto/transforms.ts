import type { TransformFnParams } from 'class-transformer';

/** Trims strings; leaves other values for the validators to reject. */
export const trim = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Trims, and turns an empty string into null (clears an optional field). */
export const trimOrNull = ({ value }: TransformFnParams): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

/** Empty string becomes null (clears an optional date). */
export const emptyToNull = ({ value }: TransformFnParams): unknown =>
  value === '' ? null : value;

export const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
