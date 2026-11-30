// Approximate branch coordinates, used to estimate haul time between branches.
const coords: Record<string, [number, number]> = {
  'b-cgy': [51.0, -114.03],
  'b-cgn': [51.16, -114.06],
  'b-edm': [53.55, -113.49],
  'b-nsk': [53.33, -113.53],
  'b-rdr': [52.27, -113.81],
  'b-lth': [49.69, -112.84],
  'b-gpr': [55.17, -118.79],
  'b-fmm': [56.73, -111.38],
};

export function haulKm(from: string, to: string) {
  const a = coords[from];
  const b = coords[to];
  if (!a || !b || from === to) return 0;
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  // Road distance is roughly 1.25× straight-line in Alberta.
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 1.25);
}

/** Working days a lowbed needs to move a unit between branches (loading included). */
export function haulDays(from: string, to: string) {
  const km = haulKm(from, to);
  if (km === 0) return 0;
  if (km < 60) return 1; // same metro, next day
  const hours = km / 80 + 3;
  return Math.max(1, Math.ceil(hours / 9));
}
