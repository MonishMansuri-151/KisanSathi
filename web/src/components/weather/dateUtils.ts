export function formatWeatherDateTime(
  isoValue: string,
  locale: string,
  timeZone: string,
  options?: Intl.DateTimeFormatOptions
): string {
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) {
    return isoValue;
  }
  const resolvedLocale = locale === 'hi' || locale === 'raj' ? 'hi-IN' : 'en-IN';
  try {
    return new Intl.DateTimeFormat(resolvedLocale, {
      timeZone,
      dateStyle: 'medium',
      timeStyle: 'short',
      ...options,
    }).format(date);
  } catch {
    return date.toLocaleString(resolvedLocale);
  }
}
