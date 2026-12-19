// Schedules written like cron: minute, hour, day of the month, month and day of the week, in local time.
// Each can be *, a number, a range (1-5), a list (1,15) or a step (*/15). Months and weekdays can also
// be names (JAN, MON), and L is the last day of the month.

const names = (text) => Object.fromEntries(text.split(' ').map((name, i) => [name, i]));
const FIELDS = [
  { min: 0, max: 59 },
  { min: 0, max: 23 },
  { min: 1, max: 31 },
  { min: 1, max: 12, names: names('- JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC') },
  { min: 0, max: 7, names: names('SUN MON TUE WED THU FRI SAT') }, // 7 is Sunday too
];
// February 29 can be 8 years away, as 2100 has none.
const LONGEST_WAIT = 366 * 8;

// The numbers one part of a schedule stands for, or null if it makes no sense.
function parseField(text, { min, max, names = {} }) {
  const values = new Set();
  const number = (value) => (Object.hasOwn(names, value) ? names[value] : /^\d{1,2}$/.test(value) ? Number(value) : NaN);
  for (const part of text.split(',')) {
    const [, range, step] = part.match(/^([^/]+)(?:\/(\d{1,2}))?$/) ?? [];
    if (!range || step === '0' || step === '00') return null;
    const [from, to = step ? max : from] = range === '*' ? [min, max] : range.split('-', 2).map(number);
    if (range.split('-').length > 2 || !(from >= min && to <= max && from <= to)) return null;
    for (let value = from; value <= to; value += Number(step ?? 1)) values.add(value);
  }
  return values;
}

// Returns null if the text isn't a schedule.
export function parseCron(text) {
  const parts = text.trim().toUpperCase().split(/\s+/);
  if (parts.length !== 5) return null;
  const days = parts[2].split(',');
  const lastDay = days.includes('L');
  const numbered = days.filter((day) => day !== 'L').join(',');
  const [minutes, hours, monthdays, months, weekdays] = parts.map((part, i) =>
    (i === 2 && lastDay && !numbered ? new Set() : parseField(i === 2 ? numbered : part, FIELDS[i])));
  if (!minutes || !hours || !monthdays || !months || !weekdays) return null;
  if (weekdays.has(7)) weekdays.add(0);
  return {
    minutes, hours, monthdays, lastDay, months, weekdays,
    // As in cron: when both kinds of day are chosen, either one will do.
    either: !parts[2].startsWith('*') && !parts[4].startsWith('*'),
  };
}

// Every time on one day, in order.
function timesOn(cron, date) {
  const [year, month, day] = [date.getFullYear(), date.getMonth(), date.getDate()];
  if (!cron.months.has(month + 1)) return [];
  const isMonthday = cron.monthdays.has(day) || (cron.lastDay && new Date(year, month, day + 1).getDate() === 1);
  const isWeekday = cron.weekdays.has(date.getDay());
  if (cron.either ? !isMonthday && !isWeekday : !isMonthday || !isWeekday) return [];
  // Sorted as dates, because a time skipped when the clocks go forward lands on a later one.
  return [...cron.hours].flatMap((hour) => [...cron.minutes].map((minute) => new Date(year, month, day, hour, minute)))
    .sort((a, b) => a - b);
}

const shift = (time, days) => {
  const date = new Date(time);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
};

// The first time after the given one, or null if it never happens, like February 30.
export function nextTime(cron, after) {
  for (let days = 0; days <= LONGEST_WAIT; days++) {
    const next = timesOn(cron, shift(after, days)).find((time) => time > after);
    if (next) return next;
  }
  return null;
}

// The latest time that is after one moment and not after another, or null if there isn't one.
export function latestTime(cron, after, until) {
  for (let days = 0; shift(until, days + 1) > after; days--) {
    const latest = timesOn(cron, shift(until, days)).findLast((time) => time <= until);
    if (latest) return latest > after ? latest : null;
  }
  return null;
}
