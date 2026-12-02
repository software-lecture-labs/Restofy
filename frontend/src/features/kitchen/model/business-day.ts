/** Finds both local day boundaries separately: a clock change can make a day shorter or longer than 24 hours. */
export function businessDayRange(date: string, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  });
  const nextDay = new Date(`${date}T00:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);

  function startOfDay(day: string) {
    const utcSeconds = Date.parse(`${day}T00:00:00Z`) / 1000;
    let before = utcSeconds - 86_400;
    let after = utcSeconds + 86_400;
    while (after - before > 1) {
      const middle = Math.floor((before + after) / 2);
      if (formatter.format(middle * 1000) < day) before = middle;
      else after = middle;
    }
    return new Date(after * 1000).toISOString();
  }

  return { from: startOfDay(date), to: startOfDay(nextDay.toISOString().slice(0, 10)) };
}
