// Guidelines shown where they matter: in the week, and when logging a workout of their routine.
import { Pin } from 'lucide-react'

import type { Guideline } from '../../api/client'

/** The guidelines to keep in view, each with what it says. Nothing when there are none. */
export function GuidelineNotes({ guidelines, label }: { guidelines: Guideline[]; label: string }) {
  if (guidelines.length === 0) return null
  return (
    <section aria-label={label} className="grid gap-2">
      {guidelines.map((guideline) => (
        <div
          key={guideline.id}
          className="flex gap-3 rounded-xl border-l-[3px] border-accent bg-accent-soft px-3 py-2"
        >
          <Pin className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
          <div className="min-w-0">
            <p className="font-medium">{guideline.title}</p>
            {guideline.body && (
              <p className="text-sm whitespace-pre-line text-ink-soft">{guideline.body}</p>
            )}
          </div>
        </div>
      ))}
    </section>
  )
}
