export function validateNote(note: string): void {
  // With the u flag an emoji is one character and only a lone surrogate matches. PostgreSQL stores neither it nor NUL.
  if (!/^[^\0\uD800-\uDFFF]{0,500}$/u.test(note)) {
    throw new TypeError('Order note must be well-formed text of at most 500 characters without NUL');
  }
}
