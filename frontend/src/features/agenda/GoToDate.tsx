// Jump to any date of the agenda: the week it is in opens with that day marked.
import { CalendarSearch } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { Button } from '../../ui/Button'
import { FormActions, TextField } from '../../ui/Field'
import { Sheet } from '../../ui/Sheet'

export function GoToDate({ day, onGo }: { day: string; onGo: (day: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <CalendarSearch className="size-4" aria-hidden />
        Ir a una fecha
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Ir a una fecha">
        {open && (
          <DateForm
            day={day}
            onGo={(picked) => {
              setOpen(false)
              onGo(picked)
            }}
          />
        )}
      </Sheet>
    </>
  )
}

function DateForm({ day, onGo }: { day: string; onGo: (day: string) => void }) {
  const [picked, setPicked] = useState(day)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (picked) onGo(picked)
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Fecha"
        type="date"
        required
        value={picked}
        onChange={(event) => setPicked(event.target.value)}
      />
      <FormActions>
        <Button type="submit">Ir</Button>
      </FormActions>
    </form>
  )
}
