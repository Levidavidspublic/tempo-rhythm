export class Coordinates {
  constructor(latitude: number, longitude: number);
}
export const CalculationMethod: { MuslimWorldLeague(): unknown };
export class PrayerTimes {
  constructor(location: Coordinates, date: Date, method: unknown);
  fajr: Date;
  dhuhr: Date;
  asr: Date;
  maghrib: Date;
  isha: Date;
  sunset: Date;
}
