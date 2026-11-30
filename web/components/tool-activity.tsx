"use client"

import { CheckIcon } from "lucide-react"

import type { ActivityLine } from "@/lib/tool-activity"
import { cn } from "@/lib/utils"

/** The short list a person can read when a tool row opens. */
export function ToolActivityList({ lines }: { lines: ActivityLine[] }) {
  if (lines.length === 0) return null
  return (
    <ul className="flex flex-col gap-1.5">
      {lines.map((line, index) => (
        <li key={`${line.text}-${index}`} className="flex min-w-0 items-start gap-2 text-muted-foreground">
          {line.href ? null : line.done ? (
            <CheckIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          ) : (
            <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-current/50" />
          )}
          {line.href ? (
            <a
              href={line.href}
              target="_blank"
              rel="noreferrer"
              className="min-w-0 truncate hover:text-foreground"
            >
              {line.text}
              {line.aside ? <span className="text-muted-foreground/70"> · {line.aside}</span> : null}
            </a>
          ) : (
            <span className={cn("min-w-0", line.done && "line-through decoration-1")}>{line.text}</span>
          )}
        </li>
      ))}
    </ul>
  )
}
