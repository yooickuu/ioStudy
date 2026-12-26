export const moodleHost = 'lms.astanait.edu.kz'
export function calendarUrl(value: string) {
  const url = new URL(
    value
      .trim()
      .replace(/[\r\n\t ]+/g, '')
      .replace(/&amp;/gi, '&')
      .replace(/^webcal:\/\//i, 'https://'),
  )
  if (
    url.protocol !== 'https:' ||
    url.hostname !== moodleHost ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !/^\/calendar\/(?:export_execute|ical_export)\.php$/.test(url.pathname) ||
    !url.search
  )
    throw Error('url')
  return url
}
export function pastedCalendar(value: string) {
  const url = calendarUrl(value)
  if (!['authtoken', 'token', 'key'].some((k) => url.searchParams.get(k))) throw Error('url')
  return url.href
}
