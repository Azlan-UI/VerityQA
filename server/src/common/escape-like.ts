/** Escapes LIKE/ILIKE wildcards so user input matches literally. */
export const escapeLike = (value: string): string =>
  value.replace(/[\\%_]/g, (c) => `\\${c}`);
