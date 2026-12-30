/** Longitude and latitude where the sun is overhead (accurate to about a degree). */
export function subsolarPoint(ms: number): [number, number] {
  const rad = Math.PI / 180;
  const days = ms / 86_400_000 - 10957.5; // since 1 January 2000, 12:00 UTC
  const anomaly = (357.529 + 0.98560028 * days) * rad;
  const meanLongitude = 280.459 + 0.98564736 * days;
  const ecliptic = (meanLongitude + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * rad;
  const tilt = 23.439 * rad;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic)) / rad;
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(ecliptic), Math.cos(ecliptic)) / rad;
  const sidereal = 280.46061837 + 360.98564736629 * days;
  const longitude = ((((ascension - sidereal + 180) % 360) + 360) % 360) - 180;
  return [longitude, declination];
}
