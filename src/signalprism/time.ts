const ZONE = "America/New_York";
const OFFSETS = [
  { hours: 4, text: "-04:00" },
  { hours: 5, text: "-05:00" },
];

const wallClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function easternWallTime(instant: number): string {
  const p = Object.fromEntries(wallClock.formatToParts(instant).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/**
 * Turn SignalPrism's "YYYY-MM-DD HH:MM ET" into ISO 8601 with an explicit offset. In the repeated
 * hour when clocks fall back, the first reading (daylight time) wins.
 */
export function etToIso(et: string): string {
  const local = et.replace(/ ET$/, "").replace(" ", "T");
  for (const { hours, text } of OFFSETS) {
    const instant = Date.parse(`${local}:00Z`) + hours * 3_600_000;
    if (easternWallTime(instant) === local) return `${local}:00${text}`;
  }
  throw new Error(`not an Eastern time: ${et}`);
}
