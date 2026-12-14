const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');

dayjs.extend(utc);
dayjs.extend(timezone);

// Business reporting runs on Eastern days (the daily brief, P&L, leaderboard).
const TZ = 'America/New_York';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Turns a YYYY-MM-DD date into the instant an Eastern day starts or ends.
// Returns null when there is no date and undefined when it is malformed.
// The end is the last millisecond before the next Eastern midnight. That next
// day is worked out as a calendar date first: adding 24h to an Eastern time is
// an hour off on a daylight-saving changeover day.
const etDayBoundary = (value, endOfDay) => {
  if (!value) return null;
  if (typeof value !== 'string' || !DATE_RE.test(value)) return undefined;
  const day = dayjs.utc(value);
  if (!day.isValid() || day.format('YYYY-MM-DD') !== value) return undefined;
  if (!endOfDay) return dayjs.tz(value, TZ).startOf('day').toDate();
  const nextDay = day.add(1, 'day').format('YYYY-MM-DD');
  return new Date(dayjs.tz(nextDay, TZ).startOf('day').valueOf() - 1);
};

module.exports = { TZ, etDayBoundary };
