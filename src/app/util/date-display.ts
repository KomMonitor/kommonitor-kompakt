/** Calendar parts only, without Date parsing or timezone conversion. */
function calendarParts(value: string): string[] | null {
  if (value.length !== 10) return null;
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!parts) return null;
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
    ? parts.slice(1)
    : null;
}

/** All measurements, including missing values, must share the same calendar day. */
export function isAnnualSeries(dates: readonly string[]): boolean {
  if (!dates.length) return false;
  const first = calendarParts(dates[0]);
  return (
    !!first &&
    dates.every((date) => {
      const parts = calendarParts(date);
      return !!parts && parts[1] === first[1] && parts[2] === first[2];
    })
  );
}

/** Display only. Unknown formats and invalid calendar dates retain their raw value. */
export function formatDate(value: string, annual = false): string {
  const parts = calendarParts(value);
  if (!parts) return value;
  return annual ? parts[0] : `${parts[2]}.${parts[1]}.${parts[0]}`;
}

/** Native calendar value only. The stored editorial value is never changed by reading it. */
export function dateInputValue(value: string): string {
  if (calendarParts(value)) return value;
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  if (!german || german[0] !== value) return '';
  const iso = `${german[3]}-${german[2].padStart(2, '0')}-${german[1].padStart(2, '0')}`;
  return calendarParts(iso) ? iso : '';
}
