// Phone number matching for caller lookup. North American numbers arrive in many
// shapes from a PBX: "+14035550140", "14035550140", "(403) 555-0140", "403.555.0140".

/** Digits only, with a leading North American "1" dropped from 11-digit numbers. */
export function normalizePhone(raw: string | null | undefined): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
}

/** True when the PBX had no usable number (withheld, anonymous, blank). */
export function isWithheld(raw: string | null | undefined) {
  const s = (raw ?? '').trim().toLowerCase();
  return !s || s === 'anonymous' || s === 'unknown' || s === 'private' || s === 'withheld' || normalizePhone(s).length < 7;
}

/** "(403) 555-0140" for 10-digit numbers, otherwise the digits as given. */
export function formatPhone(raw: string) {
  const n = normalizePhone(raw);
  return n.length === 10 ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}` : raw;
}

/** Same number when the last 10 digits match (or the whole number, if shorter). */
export function samePhone(a: string, b: string) {
  const x = normalizePhone(a);
  const y = normalizePhone(b);
  if (!x || !y) return false;
  return x.length >= 10 && y.length >= 10 ? x.slice(-10) === y.slice(-10) : x === y;
}

/** Store numbers one way: "403-555-0140" for North American numbers, otherwise as typed. */
export function tidyPhone(raw: string) {
  const n = normalizePhone(raw);
  return n.length === 10 ? `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}` : raw.trim();
}
