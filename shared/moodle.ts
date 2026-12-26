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
export function isAttendance(item: {
  source?: string
  title?: string
  kind?: string
  link?: string
}) {
  if (item.source === 'personal') return false
  const link = item.link || ''
  if (/\/mod\/attendance\//i.test(link)) return true
  if (
    /\/mod\/(?:assign|quiz|workshop|forum|lesson|choice|feedback|data|glossary|wiki|lti|hvp|h5pactivity)\//i.test(
      link,
    )
  )
    return false
  const kind = (item.kind || '').trim()
  if (/\battendance\b/i.test(kind) || /посещаем/i.test(kind)) return true
  const title = (item.title || '').trim()
  return (
    /^attendance(?:\s*[:\-–—(]|\s+(?:session|check|class|lecture|practice|lab|mark|log|sheet|record)\b|\s*$)/i.test(
      title,
    ) ||
    /^(?:посещаемость|посещаемости)(?:\s*[:\-–—(]|\s*$)/i.test(title) ||
    /^(?:отметка|контроль|уч[её]т)\s+посещаемости\b/i.test(title)
  )
}
