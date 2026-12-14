// The ways to fill a week of the menu from another, behind one button: copy from a week, copy
// to the next one, or a template. One sheet: first which, then that tool.
import {
  CalendarArrowDown,
  CalendarArrowUp,
  ChevronRight,
  Copy,
  LayoutTemplate,
} from 'lucide-react'
import { useState } from 'react'

import type { Meal } from '../../api/client'
import { Button } from '../../ui/Button'
import { Sheet } from '../../ui/Sheet'
import { CopyFromWeek, CopyToNextWeek } from './CopyMenu'
import { MenuTemplates } from './MenuTemplates'

const TOOLS = {
  from: {
    title: 'Copiar de otra semana',
    hint: 'Trae a esta semana las comidas de otra.',
    icon: CalendarArrowDown,
  },
  next: {
    title: 'Copiar a la semana siguiente',
    hint: 'Repite esta semana en la que viene.',
    icon: CalendarArrowUp,
  },
  templates: {
    title: 'Plantillas',
    hint: 'Guarda una semana para repetirla, o aplica una guardada.',
    icon: LayoutTemplate,
  },
} as const

type Tool = keyof typeof TOOLS

const TITLE = 'Copiar y plantillas'

type Props = {
  monday: string
  /** The meals of the week shown; undefined while they load. */
  meals: readonly Meal[] | undefined
}

export function MenuTools({ monday, meals }: Props) {
  // Closed, choosing a tool, or in one.
  const [open, setOpen] = useState<Tool | 'choosing' | null>(null)
  const close = () => setOpen(null)
  const tool = open === 'choosing' ? null : open
  return (
    <>
      <Button variant="outline" onClick={() => setOpen('choosing')}>
        <Copy className="size-4" aria-hidden />
        {TITLE}
      </Button>
      <Sheet open={open !== null} onClose={close} title={tool ? TOOLS[tool].title : TITLE}>
        {open === 'choosing' && (
          <ul className="-mx-2 grid gap-1">
            {(Object.keys(TOOLS) as Tool[]).map((key) => {
              const { title, hint, icon: Icon } = TOOLS[key]
              return (
                <li key={key}>
                  <button
                    type="button"
                    aria-label={title}
                    onClick={() => setOpen(key)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-accent-soft"
                  >
                    <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{title}</span>
                      <span className="block text-sm text-ink-soft">{hint}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-ink-faint" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {tool === 'from' && <CopyFromWeek monday={monday} meals={meals} onDone={close} />}
        {tool === 'next' && <CopyToNextWeek monday={monday} meals={meals} onDone={close} />}
        {tool === 'templates' && <MenuTemplates monday={monday} meals={meals} onDone={close} />}
      </Sheet>
    </>
  )
}
