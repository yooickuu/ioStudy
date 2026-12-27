import seTrimester2 from './se-trimester2.json'

export type TemplateClass = {
  day: number
  start: string
  end: string
  subject: string
  kind: string
  room: string
  online: boolean
  teacher: string
}

export type GroupTemplate = {
  group: string
  program: string
  year: number
  trimester: number
  classes: TemplateClass[]
}

/**
 * Group schedule registry. Keys are matched ignoring case, spaces, underscores,
 * missing dashes, and different dash characters.
 * Optional PE and foreign language entries are stored separately in
 * se-trimester2-optional.json and are never added automatically.
 */
const registry: GroupTemplate[] = Object.entries(
  seTrimester2 as Record<string, TemplateClass[]>,
).map(([group, classes]) => ({
  group,
  program: 'Software Engineering',
  year: 1,
  trimester: 2,
  classes,
}))

const compact = (value: string) =>
  value
    .toUpperCase()
    .replace(/[\s\-–—‑_]+/g, '')

const byKey = new Map(registry.map((item) => [compact(item.group), item]))

export function findGroupTemplate(group: string): GroupTemplate | undefined {
  return byKey.get(compact(group))
}

export function hasGroupTemplate(group: string): boolean {
  return byKey.has(compact(group))
}

export function listGroupTemplates(): GroupTemplate[] {
  return registry
}

export function canonicalGroup(group: string): string | undefined {
  return byKey.get(compact(group))?.group
}

export function filterGroupTemplates(query: string): GroupTemplate[] {
  const q = compact(query)
  if (!q) return registry
  return registry.filter((item) => compact(item.group).includes(q))
}
