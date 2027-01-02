// A daily reminder in the learner's own calendar. The app has no server, so it
// can't notify anyone while it is closed; a calendar can. Pure: builds the text
// and the link, app.js hands them over. Times are local ("19:00" stays 19:00).

const StudyReminder = (() => {
  const TITLE = '漢字ドリル Kanji Drill';
  const LENGTH_MIN = 15;

  const two = (n) => String(n).padStart(2, '0');
  const stamp = (date) => `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}`
    + `T${two(date.getHours())}${two(date.getMinutes())}00`;

  // First and last minute of the first reminder: today, or tomorrow once that
  // time has passed. `time` is "HH:MM". Throws on anything else.
  function firstSlot(time, now) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(time);
    if (!match) throw new Error(`Not a time: ${time}`);
    const start = new Date(now);
    start.setHours(Number(match[1]), Number(match[2]), 0, 0);
    if (start <= now) start.setDate(start.getDate() + 1);
    const end = new Date(start);
    end.setMinutes(end.getMinutes() + LENGTH_MIN);
    return { start, end };
  }

  // An iCalendar file. The fixed UID lets a calendar replace the old reminder
  // when the learner picks another time.
  function ics(time, url, now = new Date()) {
    const { start, end } = firstSlot(time, now);
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//kanji-drill//reminder//EN',
      'BEGIN:VEVENT', 'UID:daily-reminder@kanji-drill',
      `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, 'RRULE:FREQ=DAILY',
      `SUMMARY:${TITLE}`, `URL:${url}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${TITLE}`, 'TRIGGER:PT0S', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');
  }

  function googleUrl(time, url, timeZone, now = new Date()) {
    const { start, end } = firstSlot(time, now);
    const query = new URLSearchParams({
      action: 'TEMPLATE', text: TITLE, details: url, dates: `${stamp(start)}/${stamp(end)}`, recur: 'RRULE:FREQ=DAILY',
    });
    if (timeZone) query.set('ctz', timeZone);
    return `https://calendar.google.com/calendar/render?${query}`;
  }

  return { ics, googleUrl };
})();
