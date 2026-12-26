import { readSchedule, calendar } from '../shared/calendar'
self.onmessage = async ({ data: { text, ext, schedule } }) => {
  try {
    self.postMessage(schedule ? await readSchedule(text, ext) : (await calendar(text, 'ics')).tasks)
  } catch {
    self.postMessage(null)
  }
}
