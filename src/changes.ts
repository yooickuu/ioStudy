import type { State } from '../shared/model'

// Only apply the edits made against the visible snapshot. Another tab may have
// added unrelated rows before this IndexedDB transaction got the write lock.
function rows<T extends { id: string }>(old: T[], edited: T[], stored: T[]) {
  const prior = new Map(old.map((x) => [x.id, x]))
  const changed = new Map(edited.map((x) => [x.id, x]))
  const result = stored
    .filter((x) => !prior.has(x.id) || changed.has(x.id))
    .map((x) => {
      const next = changed.get(x.id)
      return next && next !== prior.get(x.id) ? next : x
    })
  const present = new Set(result.map((x) => x.id))
  for (const x of edited)
    if (!prior.has(x.id) && !present.has(x.id)) {
      present.add(x.id)
      result.push(x)
    }
  return result
}
export function applyChanges(base: State, patch: Partial<State>, latest: State): State {
  const state = { ...latest, ...patch }
  if (patch.tasks) state.tasks = rows(base.tasks, patch.tasks, latest.tasks)
  if (patch.lessons) state.lessons = rows(base.lessons, patch.lessons, latest.lessons)
  if (patch.done) {
    const before = new Set(base.done),
      after = new Set(patch.done),
      current = new Set(latest.done)
    for (const id of before) if (!after.has(id)) current.delete(id)
    for (const id of after) if (!before.has(id)) current.add(id)
    state.done = [...current]
  }
  if (patch.prefs) {
    state.prefs = {
      ...latest.prefs,
      ...Object.fromEntries(
        Object.entries(patch.prefs).filter(([k, v]) => base.prefs[k as keyof State['prefs']] !== v),
      ),
    }
  }
  if (state.tasks.length > 2000 || state.lessons.length > 1500 || state.done.length > 5000)
    throw Error('limit')
  return state
}
