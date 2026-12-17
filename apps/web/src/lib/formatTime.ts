import i18n from '../i18n';

/** A message's time ("14:05"), or date and time if it is not from today ("02/11/26 14:05"). */
export function formatMessageTimestamp(dateInput: string | Date | number): string {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return '';

  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const timeStr = `${hours}:${minutes}`;

  if (isToday) {
    return timeStr;
  }

  // Day/month order follows the interface language (02/11/26 in French, 11/02/26 in English)
  const date = d.toLocaleDateString(i18n.language, {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
  return `${date} ${timeStr}`;
}
