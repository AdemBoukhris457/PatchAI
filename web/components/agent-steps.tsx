"use client"

import type { DynamicToolUIPart, ReasoningUIPart } from "ai"
import { CheckIcon, ChevronRightIcon, XIcon } from "lucide-react"
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { Streamdown } from "streamdown"

import { Spinner } from "@/components/ui/spinner"
import { toolLabel, toolSummary, workSummary } from "@/lib/tool-labels"
import { cn } from "@/lib/utils"

export type ActivityPart = DynamicToolUIPart | ReasoningUIPart

function failed(part: DynamicToolUIPart) {
  return part.state === "output-error" || part.state === "output-denied"
}

function finished(part: DynamicToolUIPart) {
  return part.state === "output-available" || failed(part)
}

function busy(part: ActivityPart) {
  return part.type === "reasoning" ? part.state === "streaming" : !finished(part)
}

/** The last bold heading in a reasoning summary, such as "Checking the rates". */
function latestHeading(text: string) {
  const headings = [...text.matchAll(/\*\*([^*\n]+)\*\*/g)]
  return headings.at(-1)?.[1].trim()
}

/** Visible status. ``null`` means the run has not named an action yet. */
function headline(parts: ActivityPart[], working: boolean, seconds: number | null) {
  const tools = parts.filter(
    (part): part is DynamicToolUIPart => part.type === "dynamic-tool",
  )
  if (working) {
    const current = parts.findLast(busy)
    if (current?.type === "dynamic-tool") {
      return toolLabel(current.toolName, false)
    }
    if (current?.type === "reasoning") {
      return latestHeading(current.text) ?? null
    }
    return null
  }
  const failures = tools.filter(failed).length
  const work = workSummary(
    tools.filter((part) => !failed(part)).map((part) => toolLabel(part.toolName, true)),
  )
  const line = [
    seconds === null ? null : `Worked for ${seconds}s`,
    work || null,
    failures > 0 ? `${failures} failed` : null,
  ].filter((part) => part !== null)
  return line.length > 0 ? line.join(" · ") : "Worked"
}

const FOLD_MS = 250

/** Keep the thread still while the trace height changes. */
function pinScroll(node: HTMLElement) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return
  }
  let scroller: HTMLElement | null = node.parentElement
  while (scroller) {
    const overflow = getComputedStyle(scroller).overflowY
    if (overflow === "auto" || overflow === "scroll") {
      break
    }
    scroller = scroller.parentElement
  }
  if (!scroller) {
    return
  }
  const pinned = scroller
  const top = pinned.scrollTop
  const started = performance.now()
  let frame = 0
  const tick = (now: number) => {
    pinned.scrollTop = top
    if (now - started < FOLD_MS) {
      frame = requestAnimationFrame(tick)
    }
  }
  frame = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(frame)
}

/** Height-animated region that stays out of the tab order while closed. */
function Reveal({
  id,
  open,
  children,
}: {
  id?: string
  open: boolean
  children: ReactNode
}) {
  return (
    <div id={id} inert={!open} data-open={open} className="activity-reveal">
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

function Marker({ part }: { part: ActivityPart }) {
  if (part.type === "reasoning") {
    return <span className="size-1.5 rounded-full bg-muted-foreground/60" />
  }
  if (failed(part)) {
    return <XIcon aria-label="Failed" className="size-3.5 text-destructive" />
  }
  if (finished(part)) {
    return <CheckIcon aria-label="Done" className="size-3.5 text-muted-foreground" />
  }
  return <Spinner aria-label="Running" className="size-3.5 text-muted-foreground" />
}

function Detail({ title, children }: { title: string; children: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs text-muted-foreground">{title}</p>
      <pre className="max-h-60 overflow-auto rounded-lg bg-muted/60 px-3 py-2 font-mono text-xs leading-5 whitespace-pre-wrap break-words text-foreground/90">
        {children}
      </pre>
    </div>
  )
}

function asText(value: unknown) {
  if (typeof value === "string") {
    return value
  }
  return JSON.stringify(value, null, 2) ?? ""
}

function hasInput(input: unknown) {
  if (input === undefined || input === null) {
    return false
  }
  return typeof input !== "object" || Object.keys(input).length > 0
}

function ToolRow({ part }: { part: DynamicToolUIPart }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const done = finished(part)
  const summary = toolSummary(part.input)

  return (
    <div className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="group/row flex min-w-0 items-center gap-2 rounded-md py-1 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span
          className={cn(
            "shrink-0 transition-colors group-hover/row:text-foreground",
            done ? "text-muted-foreground" : "text-foreground",
          )}
        >
          {toolLabel(part.toolName, done)}
        </span>
        {summary ? (
          <span className="min-w-0 truncate text-muted-foreground/80">
            {summary}
          </span>
        ) : null}
        <ChevronRightIcon
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0 text-muted-foreground opacity-0 transition group-hover/row:opacity-100 group-focus-visible/row:opacity-100",
            open && "rotate-90 opacity-100",
          )}
        />
      </button>
      <Reveal id={id} open={open}>
        <div className="flex flex-col gap-3 pt-1 pb-2">
          {hasInput(part.input) ? (
            <Detail title="Input">{asText(part.input)}</Detail>
          ) : null}
          {part.state === "output-available" ? (
            <Detail title="Result">{asText(part.output)}</Detail>
          ) : null}
          {part.state === "output-error" ? (
            <p className="text-sm text-destructive">{part.errorText}</p>
          ) : null}
          {!done ? (
            <p className="text-sm text-muted-foreground">Waiting for the result…</p>
          ) : null}
        </div>
      </Reveal>
    </div>
  )
}

function Step({ part }: { part: ActivityPart }) {
  const helper =
    part.type === "dynamic-tool" && part.toolMetadata?.subagent === true
  return (
    <li className={cn("activity-step relative pl-5", helper && "ml-4")}>
      <span className="absolute top-[7px] -left-2 flex size-4 items-center justify-center bg-background">
        <Marker part={part} />
      </span>
      {part.type === "reasoning" ? (
        <Streamdown
          className="py-1 text-sm leading-6 text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground/80 [&>*]:my-1.5 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
          isAnimating={part.state === "streaming"}
        >
          {part.text}
        </Streamdown>
      ) : (
        <ToolRow part={part} />
      )}
    </li>
  )
}

function StatusText({ label, shimmer }: { label: string | null; shimmer: boolean }) {
  if (label === null) {
    return (
      <span className="inline-flex items-center gap-2">
        <span aria-hidden="true" className="activity-pulse size-1.5 rounded-full bg-current" />
        <span className={cn(shimmer && "activity-shimmer")}>Working</span>
      </span>
    )
  }
  return <span className={cn(shimmer && "activity-shimmer")}>{label}</span>
}

/**
 * One run of agent work inside a reply. It stays open with a live headline
 * until the answer finishes, then folds into a one-line summary.
 */
export function AgentActivity({
  parts,
  working,
}: {
  parts: ActivityPart[]
  working: boolean
}) {
  const [open, setOpen] = useState(working)
  const [seconds, setSeconds] = useState<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const firstOpen = useRef(true)
  const startedAt = useRef<number | null>(null)
  useEffect(() => {
    setOpen((current) => (current === working ? current : working))
    if (working) {
      startedAt.current = Date.now()
      return
    }
    const start = startedAt.current
    startedAt.current = null
    if (start === null) return
    setSeconds(Math.max(1, Math.round((Date.now() - start) / 1000)))
  }, [working])
  useEffect(() => {
    if (firstOpen.current) {
      firstOpen.current = false
      return
    }
    const node = rootRef.current
    if (!node) return
    return pinScroll(node)
  }, [open])
  const id = useId()
  const label = headline(parts, working, seconds)

  if (parts.length === 0) {
    return (
      <p className="self-start py-1 text-sm text-muted-foreground">
        <StatusText label={label} shimmer={working} />
      </p>
    )
  }

  return (
    <div ref={rootRef} className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="group/head flex items-center gap-1 self-start rounded-md py-1 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <StatusText label={label} shimmer={working} />
        <ChevronRightIcon
          aria-hidden="true"
          className={cn(
            "size-3.5 transition-transform duration-250 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
            open && "rotate-90",
          )}
        />
      </button>
      <Reveal id={id} open={open}>
        <ol className="mt-1 ml-2 flex flex-col border-l border-border pb-1">
          {parts.map((part, index) => (
            <Step
              key={part.type === "dynamic-tool" ? part.toolCallId : `reasoning-${index}`}
              part={part}
            />
          ))}
        </ol>
      </Reveal>
    </div>
  )
}
