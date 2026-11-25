import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { z } from 'zod';

/** Validates a body, query or param against a Zod schema. */
export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: z.ZodType<T>) {}
  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) throw new BadRequestException(z.prettifyError(result.error));
    return result.data;
  }
}

export const UuidPipe = new ZodPipe(z.uuid());

export const iso = (d: Date) => d.toISOString();
export const num = (d: { toNumber(): number } | null): number | null =>
  d === null ? null : d.toNumber();
