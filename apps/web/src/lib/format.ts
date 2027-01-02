const dateTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Kolkata',
});

/** The API speaks UTC; only the UI converts to IST. */
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));
