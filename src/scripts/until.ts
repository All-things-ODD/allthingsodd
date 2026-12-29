/**
 * Something that is only true until a day has passed: a deadline in a scene's
 * line, the campaign's way in from the opening (`data-until="2027-01-31"`).
 * The build leaves it out from the day after (stage-panels.ts); this is for a
 * page built before that day and read after it. Helsinki's day, whatever the
 * visitor's own clock says.
 */
export function untilDates(root: ParentNode = document) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki' }).format(
    new Date(),
  );
  root.querySelectorAll<HTMLElement>('[data-until]').forEach((el) => {
    if ((el.dataset.until ?? '') < today) el.hidden = true;
  });
}
