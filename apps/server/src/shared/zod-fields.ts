import { z } from 'zod';

export const text = z
  .string()
  .nullish()
  .transform((value) => value ?? '');

export const trimmedText = z
  .string()
  .nullish()
  .transform((value) => (value ?? '').trim());

export const texts = z
  .array(z.string())
  .nullish()
  .transform((value) => value ?? []);

export const trimmedTexts = z
  .array(z.string())
  .nullish()
  .transform((values) => (values ?? []).map((value) => value.trim()).filter((value) => value !== ''));
