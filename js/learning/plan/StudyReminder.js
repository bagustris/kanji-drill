// A daily reminder in the learner's own calendar. The app has no server, so it
// can't notify anyone while it is closed; a calendar can. Pure: builds the text
// and the link, app.js hands them over. Times are local ("19:00" stays 19:00).

const StudyReminder = (() => {
  const TITLE = '漢字ドリル Kanji Drill';
  const LENGTH_MIN = 15;

  const two = (n) => String(n).padStart(2, '0');
  // A wall-clock time, held as if it were UTC so that no clock change can move it.
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+Z/g, '');

  // First and last minute of the first reminder, as stamps: today, or tomorrow once
  // that time has passed or when a clock change skips it today. `time` is "HH:MM".
  // Throws on anything else.
  function firstSlot(time, now) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(time);
    if (!match) throw new Error(`Not a time: ${time}`);
    const [hours, minutes] = [Number(match[1]), Number(match[2])];
    const today = new Date(now);
    today.setHours(hours, minutes, 0, 0);
    const later = today <= now || today.getHours() !== hours || today.getMinutes() !== minutes ? 1 : 0;
    const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + later, hours, minutes);
    return { start: stamp(start), end: stamp(start + LENGTH_MIN * 60000) };
  }

  // An iCalendar file. The fixed UID lets a calendar replace the old reminder
  // when the learner picks another time.
  function ics(time, url, now = new Date()) {
    const { start, end } = firstSlot(time, now);
    return [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//kanji-drill//reminder//EN',
      'BEGIN:VEVENT', 'UID:daily-reminder@kanji-drill',
      `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART:${start}`, `DTEND:${end}`, 'RRULE:FREQ=DAILY',
      `SUMMARY:${TITLE}`, `URL:${url}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${TITLE}`, 'TRIGGER:PT0S', 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');
  }

  function googleUrl(time, url, timeZone, now = new Date()) {
    const { start, end } = firstSlot(time, now);
    const query = new URLSearchParams({
      action: 'TEMPLATE', text: TITLE, details: url, dates: `${start}/${end}`, recur: 'RRULE:FREQ=DAILY',
    });
    if (timeZone) query.set('ctz', timeZone);
    return `https://calendar.google.com/calendar/render?${query}`;
  }

  return { ics, googleUrl };
})();
