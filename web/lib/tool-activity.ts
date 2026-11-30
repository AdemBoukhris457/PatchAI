/** A readable view of one tool call. The raw arguments and result stay out of the chat. */

export type ActivityStatus = "running" | "done" | "failed" | "cancelled" | "waiting"

export type ActivityLine = {
  text: string
  done?: boolean
  href?: string
  aside?: string
}

export type ToolActivity = {
  /** Replaces the generic tool phrase when the call names something specific. */
  label: string | null
  /** A short muted phrase after the verb. */
  detail: string | null
  /** The only reason a row opens. */
  lines: ActivityLine[]
}

const EMPTY: ToolActivity = { label: null, detail: null, lines: [] }

const SOURCE_READS = new Set([
  "read_pdf_source",
  "read_pptx_source",
  "read_docx_source",
  "read_markdown_source",
])

const STATE_NAMES: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DC: "Washington, D.C.",
  DE: "Delaware",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  IA: "Iowa",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  MA: "Massachusetts",
  MD: "Maryland",
  ME: "Maine",
  MI: "Michigan",
  MN: "Minnesota",
  MO: "Missouri",
  MS: "Mississippi",
  MT: "Montana",
  NC: "North Carolina",
  ND: "North Dakota",
  NE: "Nebraska",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NV: "Nevada",
  NY: "New York",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VA: "Virginia",
  VT: "Vermont",
  WA: "Washington",
  WI: "Wisconsin",
  WV: "West Virginia",
  WY: "Wyoming",
}

export function activityStatus(
  status: { type?: string; reason?: string } | undefined,
  isError?: boolean,
): ActivityStatus {
  if (status?.type === "incomplete" && status.reason === "cancelled") return "cancelled"
  if (status?.type === "incomplete" || isError) return "failed"
  if (status?.type === "requires-action") return "waiting"
  if (status?.type === "running") return "running"
  return "done"
}

export function toolActivity(input: {
  toolName: string
  args?: unknown
  result?: unknown
  status?: ActivityStatus
}): ToolActivity {
  const status = input.status ?? "done"
  const args = asRecord(input.args)
  const name = input.toolName

  if (name === "write_todos") return plan(args, input.result)
  if (name === "current_time") return { ...EMPTY, detail: clockDetail(input.result) }
  if (name === "read_file") return fileAction(status, "read", pathOf(args), input.result)
  if (name === "write_file") return fileAction(status, "save", pathOf(args), input.result)
  if (name === "edit_file") return fileAction(status, "edit", pathOf(args), input.result)
  if (name === "ls") return listing(status, "list", input.result)
  if (name === "glob") return listing(status, "find", input.result)
  if (name === "grep") return { ...EMPTY, detail: readablePattern(field(args, "pattern")) }
  if (name === "search_web") return search(args, input.result)
  if (name === "read_web_page") return page(args, input.result)
  if (name === "research_round") return round(args)
  if (name === "task") return { ...EMPTY, detail: sentence(field(args, "description")) }
  if (name === "flood_claims") return flood(args, input.result)
  if (SOURCE_READS.has(name)) return sourceRead(args, input.result)
  if (name === "execute") return EMPTY
  return generic(args, input.result)
}

/** One sentence for a failed step. Technical tails and stacks stay out. */
export function friendlyProblem(text: string): string {
  const note = humanNote(text)
  if (!note || /^error$/i.test(note)) return "This step didn't finish"
  return note
}

function plan(args: Record<string, unknown>, result: unknown): ToolActivity {
  const fromArgs = todoLines(args.todos)
  const lines = fromArgs.length > 0 ? fromArgs : todosFromRepr(result)
  return { label: null, detail: null, lines }
}

function todoLines(raw: unknown): ActivityLine[] {
  if (!Array.isArray(raw)) return []
  const lines: ActivityLine[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const record = item as { content?: unknown; status?: unknown }
    if (typeof record.content !== "string" || !record.content.trim()) continue
    lines.push({ text: record.content.trim(), done: record.status === "completed" })
  }
  return lines
}

function todosFromRepr(result: unknown): ActivityLine[] {
  if (typeof result !== "string" || !result.includes("'content'")) return []
  const lines: ActivityLine[] = []
  const pattern = /'content':\s*'((?:\\'|[^'])*)'\s*,\s*'status':\s*'([^']*)'/g
  for (const match of result.matchAll(pattern)) {
    const text = match[1].replace(/\\'/g, "'").trim()
    if (!text) continue
    lines.push({ text, done: match[2] === "completed" })
  }
  return lines
}

function clockDetail(result: unknown): string | null {
  if (typeof result !== "string") return null
  const date = new Date(result)
  if (Number.isNaN(date.getTime())) return null
  const day = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date)
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date)
  return `${day}, ${time} UTC`
}

type FileVerb = "read" | "save" | "edit"

function fileAction(
  status: ActivityStatus,
  verb: FileVerb,
  path: string | null,
  result: unknown,
): ToolActivity {
  if (status === "cancelled") return EMPTY
  const subject = path ? fileLabel(path) : "a file"
  const failed = status === "failed" || failedNote(result)
  const running = verb === "read" ? "Reading" : verb === "save" ? "Saving" : "Editing"
  const done = verb === "read" ? "Read" : verb === "save" ? "Saved" : "Edited"
  const word = failed ? `Couldn't ${verb}` : status === "running" || status === "waiting" ? running : done
  return { label: `${word} ${subject}`, detail: null, lines: [] }
}

function listing(
  status: ActivityStatus,
  verb: "list" | "find",
  result: unknown,
): ToolActivity {
  if (status === "cancelled" || status === "running" || status === "waiting") return EMPTY
  const past = verb === "list" ? "Listed" : "Found"
  const noun = verb === "list" ? "list" : "find"
  if (status === "failed" || failedNote(result)) {
    return { label: `Couldn't ${noun} the files`, detail: null, lines: [] }
  }
  const names = listEntries(result)
    .map(fileLabel)
    .filter((name) => name && !/truncat/i.test(name) && name !== "...")
  if (names.length === 0) {
    return { label: verb === "list" ? "Listed the folder" : "Found no files", detail: null, lines: [] }
  }
  if (names.length <= 3) return { label: `${past} ${names.join(", ")}`, detail: null, lines: [] }
  return {
    label: `${past} ${names.length.toLocaleString("en-US")} files`,
    detail: null,
    lines: [],
  }
}

function search(args: Record<string, unknown>, result: unknown): ToolActivity {
  const query = clip(field(args, "query"), 70)
  const note = humanNote(result)
  if (note) return { ...EMPTY, detail: join(query, outcome(note)) }
  return { label: null, detail: query, lines: searchLines(result) }
}

function searchLines(result: unknown): ActivityLine[] {
  const rows = asRecord(result).results
  if (!Array.isArray(rows)) return []
  const lines: ActivityLine[] = []
  for (const row of rows) {
    if (lines.length === 3) break
    if (!row || typeof row !== "object") continue
    const record = row as { title?: unknown; url?: unknown }
    if (typeof record.title !== "string" || typeof record.url !== "string") continue
    const title = record.title.trim()
    if (!title || !/^https?:/i.test(record.url)) continue
    lines.push({ text: clip(title, 80) ?? title, href: record.url, aside: hostOf(record.url) ?? undefined })
  }
  return lines
}

function page(args: Record<string, unknown>, result: unknown): ToolActivity {
  const body = asRecord(result)
  const url = typeof body.url === "string" ? body.url : field(args, "url")
  const host = url ? hostOf(url) : null
  const note = humanNote(result)
  if (note) return { ...EMPTY, detail: join(outcome(note), host) }
  return { ...EMPTY, detail: pageDetail(body.text, host) }
}

function pageDetail(text: unknown, host: string | null): string | null {
  const first =
    typeof text === "string"
      ? (text.split("\n").map((line) => line.trim()).find(Boolean) ?? "")
      : ""
  const heading = first.replace(/^#+\s*/, "")
  const usable =
    heading.length > 0 &&
    heading.length <= 60 &&
    !/[.!?]/.test(heading) &&
    !heading.startsWith("{")
  if (usable && host) return `${heading} · ${host}`
  if (usable) return heading
  return host
}

function round(args: Record<string, unknown>): ToolActivity {
  const topics = stringList(args.assignments).map(sentence).filter((topic): topic is string => topic !== null)
  if (topics.length === 0) return EMPTY
  if (topics.length === 1) return { ...EMPTY, detail: topics[0] }
  return {
    label: null,
    detail: `${topics.length} topics`,
    lines: topics.map((text) => ({ text })),
  }
}

function flood(args: Record<string, unknown>, result: unknown): ToolActivity {
  const body = asRecord(result)
  const code = (typeof body.state === "string" ? body.state : field(args, "state")) ?? ""
  const place = STATE_NAMES[code.toUpperCase()] ?? (code || null)
  const yearValue = body.year_of_loss ?? args.year_of_loss
  const year =
    typeof yearValue === "number" || typeof yearValue === "string" ? String(yearValue) : null
  const where = [place, year].filter((part): part is string => Boolean(part)).join(", ")
  const note = humanNote(result)
  if (note) return { ...EMPTY, detail: join(where || null, outcome(note)) }
  const total = typeof body.total_claims === "number" ? body.total_claims : null
  const claims =
    total === null ? null : `${total.toLocaleString("en-US")} ${total === 1 ? "claim" : "claims"}`
  const recent = Array.isArray(body.recent_claims) ? body.recent_claims : []
  const lines: ActivityLine[] = []
  for (const row of recent) {
    if (lines.length === 3) break
    if (!row || typeof row !== "object") continue
    const text = claimLine(row as Record<string, unknown>)
    if (text) lines.push({ text })
  }
  return { label: null, detail: join(where || null, claims), lines }
}

function claimLine(row: Record<string, unknown>): string | null {
  const place = typeof row.community === "string" ? row.community.trim() : ""
  if (!place) return null
  const date = typeof row.date_of_loss === "string" ? monthDay(row.date_of_loss) : null
  const zone = typeof row.flood_zone === "string" && row.flood_zone.trim() ? `zone ${row.flood_zone.trim()}` : null
  return join(place, date, zone)
}

function sourceRead(args: Record<string, unknown>, result: unknown): ToolActivity {
  const file = field(args, "filename", "file_path", "path")
  const note = humanNote(result)
  const broken = note !== null && /could not|missing|not found|no source/i.test(note)
  return {
    label: broken ? note : null,
    detail: file ? fileLabel(file) : null,
    lines: [],
  }
}

function generic(args: Record<string, unknown>, result: unknown): ToolActivity {
  const detail = plainArg(args)
  if (detail) return { ...EMPTY, detail }
  const note = humanNote(result)
  return { ...EMPTY, detail: note ? outcome(note) : null }
}

function pathOf(args: Record<string, unknown>): string | null {
  return field(args, "file_path", "path", "filename")
}

function fileLabel(path: string): string {
  const normalized = path.replaceAll("\\", "/").replace(/^\.\/+/, "")
  const base = normalized.split("/").filter(Boolean).pop() ?? path
  const lower = normalized.toLowerCase()
  if (lower.includes("/skills/") || base.toLowerCase() === "skill.md") {
    if (lower.includes("deep-research")) return "the research workflow"
    if (lower.includes("web-search")) return "the search guide"
    return "a skill"
  }
  if (!base || base === "." || base === "/") return "the project"
  return base
}

function listEntries(result: unknown): string[] {
  if (Array.isArray(result)) {
    return result.filter((item): item is string => typeof item === "string" && item.trim() !== "")
  }
  if (typeof result !== "string") return []
  const text = result.trim()
  if (!text || /^error:/i.test(text)) return []
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text) as unknown
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is string => typeof item === "string")
      }
    } catch {
      return quotedStrings(text)
    }
  }
  return quotedStrings(text)
}

function quotedStrings(text: string): string[] {
  const found: string[] = []
  for (const match of text.matchAll(/'((?:\\'|[^'])*)'/g)) {
    const value = match[1].replace(/\\'/g, "'").trim()
    if (value) found.push(value)
  }
  return found
}

function readablePattern(pattern: string | null): string | null {
  if (!pattern) return null
  const clean = pattern.trim()
  if (!clean || clean.length > 60) return null
  if (/[\\()[\]{}*+?|]/.test(clean)) return null
  return clean
}

function sentence(text: string | null): string | null {
  if (!text) return null
  const first = text.trim().split(/(?<=[.!?])\s|\n/)[0]?.trim() ?? ""
  const cleaned = first.replace(/^(objective|task)\s*:\s*/i, "")
  if (!cleaned) return null
  const topic = cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
  return topic.length > 110 ? `${topic.slice(0, 110).trimEnd()}…` : topic
}

function plainArg(args: Record<string, unknown>): string | null {
  for (const value of Object.values(args)) {
    if (typeof value === "number" && Number.isFinite(value)) return value.toLocaleString("en-US")
    if (typeof value !== "string") continue
    const text = value.trim()
    if (!text || text.length > 80 || text.includes("\n")) continue
    if (text.startsWith("{") || text.startsWith("[")) continue
    if (text.includes("/") || text.includes("\\")) continue
    return text
  }
  return null
}

function humanNote(result: unknown): string | null {
  if (typeof result !== "string") return null
  const text = result.trim()
  if (!text || text.startsWith("{") || text.startsWith("[")) return null
  if (text.length > 160 || text.includes("\n")) return null
  if (/traceback|exception|file "/i.test(text)) return null
  const colon = text.indexOf(":")
  if (colon > 8 && colon < 90) {
    const tail = text.slice(colon + 1)
    if (/https?:|error|exception|timeout|\\|\//i.test(tail)) return text.slice(0, colon).trim()
  }
  return text
}

function outcome(note: string): string {
  if (/no results/i.test(note)) return "nothing found"
  if (/needs a query/i.test(note)) return "needs a query"
  if (/no text/i.test(note)) return "no text"
  if (/could not be read/i.test(note)) return "couldn't read it"
  if (/did not answer/i.test(note)) return "no answer"
  if (note.length > 80) return "didn't finish"
  return note.replace(/\.$/, "")
}

function failedNote(result: unknown): boolean {
  return typeof result === "string" && /^error:/i.test(result.trim())
}

function monthDay(iso: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) return null
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
  }).format(date)
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return null
  }
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "")
}

function field(args: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = args[key]
    if (typeof value === "string" && value.trim()) return value.trim()
  }
  return null
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  if (typeof value === "string") {
    const text = value.trim()
    if (text.startsWith("{")) {
      try {
        const parsed = JSON.parse(text) as unknown
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>
        }
      } catch {
        return {}
      }
    }
  }
  return {}
}

function clip(text: string | null, max: number): string | null {
  if (!text) return null
  const clean = text.replace(/\s+/g, " ").trim()
  if (!clean) return null
  if (clean.length <= max) return clean
  return `${clean.slice(0, max).trimEnd()}…`
}

function join(...parts: Array<string | null | undefined>): string | null {
  const text = parts.filter((part): part is string => Boolean(part)).join(" · ")
  return text || null
}
