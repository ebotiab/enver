// The exercises of a routine while it is being edited: add, remove, reorder and fill in. Each
// one is chosen from the catalog by its picture, or named by hand; one named by hand that the
// catalog seems to have offers to link to it ("¿Es este?"), and nothing links by itself.
//
// A name, once written, is the person's: an exercise's history and the loads of its last session
// follow its name (backend `progress.py`), so linking one that already had a name keeps it, and
// only offers the catalog's ("¿Llamarlo …?") to be taken with a tap.
import { ArrowDown, ArrowUp, Check, ImagePlus, Plus, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'

import type { CatalogExercise } from '../../api/client'
import { Button, IconButton } from '../../ui/Button'
import { TextField } from '../../ui/Field'
import { nearest } from './catalog'
import { ExercisePicker } from './ExercisePicker'
import { ExercisePicture } from './ExercisePicture'
import { emptyDraft, moved, type ExerciseDraft } from './routine'
import { useCatalog } from './useCatalog'

type Props = {
  exercises: ExerciseDraft[]
  onChange: (exercises: ExerciseDraft[]) => void
}

export function ExerciseEditor({ exercises, onChange }: Props) {
  const catalog = useCatalog()
  const byId = useMemo(
    () => new Map((catalog.data ?? []).map((exercise) => [exercise.id, exercise])),
    [catalog.data],
  )
  /** The exercise whose name is being chosen in the catalog, by its key. */
  const [picking, setPicking] = useState<number | null>(null)
  /** The suggestions turned down while this form is open, by the exercise's key. */
  const [dismissed, setDismissed] = useState<ReadonlySet<number>>(new Set())
  /**
   * The catalog's names offered to exercises linked with a name of their own, by key, with the
   * link they came with: shown only while the exercise is still linked to that one.
   */
  const [renames, setRenames] = useState<ReadonlyMap<number, Rename>>(new Map())
  /** The exercise just added, while it has no name: closing the catalog without one drops it. */
  const [fresh, setFresh] = useState<number | null>(null)
  const chosen = exercises.find((exercise) => exercise.key === picking)

  function set(key: number, changes: Partial<ExerciseDraft>) {
    onChange(
      exercises.map((exercise) => (exercise.key === key ? { ...exercise, ...changes } : exercise)),
    )
  }

  function add() {
    // Keys only need to differ within this list: one more than the highest in use.
    const key = exercises.reduce((next, exercise) => Math.max(next, exercise.key + 1), 0)
    onChange([...exercises, emptyDraft(key)])
    // A new exercise starts by finding it: two or three letters and a picture.
    setPicking(key)
    setFresh(key)
  }

  function offerName(key: number, offer: Rename | null) {
    const next = new Map(renames)
    if (offer === null) next.delete(key)
    else next.set(key, offer)
    setRenames(next)
  }

  /** Drops an exercise, and what was offered or turned down for it: its key may come back. */
  function remove(key: number) {
    onChange(exercises.filter((exercise) => exercise.key !== key))
    offerName(key, null)
    const left = new Set(dismissed)
    left.delete(key)
    setDismissed(left)
  }

  function pick(found: CatalogExercise) {
    if (!chosen) return
    if (chosen.name.trim() === '') {
      set(chosen.key, { name: found.name, catalogId: found.id })
      offerName(chosen.key, null)
    } else {
      // Linked under the name it had: the catalog's is offered, never put in its place.
      set(chosen.key, { catalogId: found.id })
      const same = found.name === chosen.name.trim()
      offerName(chosen.key, same ? null : { catalogId: found.id, name: found.name })
    }
    setPicking(null)
    setFresh(null)
  }

  function close() {
    // An exercise added and left without a name would only stop the routine from saving.
    if (chosen && chosen.key === fresh && chosen.name.trim() === '') remove(chosen.key)
    setPicking(null)
    setFresh(null)
  }

  return (
    <div className="grid gap-3">
      <h3 className="text-base font-semibold">Ejercicios</h3>
      {exercises.length === 0 && <p className="text-ink-soft">Sin ejercicios todavía.</p>}
      {exercises.map((exercise, index) => {
        const title = `Ejercicio ${index + 1}`
        const linked = exercise.catalogId ? byId.get(exercise.catalogId) : undefined
        const suggested =
          !exercise.catalogId && catalog.data && !dismissed.has(exercise.key)
            ? nearest(catalog.data, exercise.name)
            : null
        const offered = renames.get(exercise.key)
        const rename =
          linked && offered?.catalogId === exercise.catalogId ? offered.name : undefined
        return (
          <fieldset key={exercise.key} className="rounded-xl border border-line px-3 pb-3">
            {/* The legend names the group, so "Nombre" reads as the name of this exercise. */}
            <legend className="px-1.5 font-medium">{title}</legend>
            <div className="grid gap-3 pt-1">
              <div className="flex items-end gap-3">
                <button
                  type="button"
                  aria-label={`Elegir del catálogo el ejercicio ${index + 1}`}
                  title="Elegir del catálogo"
                  onClick={() => setPicking(exercise.key)}
                  className="shrink-0 rounded-lg"
                >
                  {exercise.catalogId ? (
                    <ExercisePicture exercise={linked} />
                  ) : (
                    <span className="flex h-18 w-24 items-center justify-center rounded-lg border border-dashed border-ink-faint text-ink-soft hover:border-accent hover:text-accent">
                      <ImagePlus className="size-6" aria-hidden />
                    </span>
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  {/* The name of a linked exercise can change: the catalog's is where it starts. */}
                  <TextField
                    label="Nombre"
                    required
                    maxLength={120}
                    value={exercise.name}
                    onChange={(event) => set(exercise.key, { name: event.target.value })}
                  />
                </div>
              </div>
              {suggested && (
                <Offer
                  question="¿Es este?"
                  exercise={suggested}
                  text={suggested.name}
                  accept={`Enlazar con ${suggested.name}`}
                  dismiss="No es este"
                  // Linking keeps the name as the person wrote it.
                  onAccept={() => set(exercise.key, { catalogId: suggested.id })}
                  onDismiss={() => setDismissed(new Set(dismissed).add(exercise.key))}
                />
              )}
              {linked && rename !== undefined && rename !== exercise.name && (
                <Offer
                  question="¿Llamarlo así?"
                  exercise={linked}
                  text={rename}
                  accept={`Usar el nombre ${rename}`}
                  dismiss="Dejar el nombre como está"
                  onAccept={() => {
                    set(exercise.key, { name: rename })
                    offerName(exercise.key, null)
                  }}
                  onDismiss={() => offerName(exercise.key, null)}
                />
              )}
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label="Series"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  value={exercise.sets}
                  onChange={(event) => set(exercise.key, { sets: event.target.value })}
                />
                <TextField
                  label="Repeticiones"
                  maxLength={60}
                  placeholder="8-10, 30 s…"
                  value={exercise.reps}
                  onChange={(event) => set(exercise.key, { reps: event.target.value })}
                />
                <TextField
                  label="Carga"
                  maxLength={60}
                  placeholder="40 kg"
                  value={exercise.load}
                  onChange={(event) => set(exercise.key, { load: event.target.value })}
                />
                <TextField
                  label="Descanso"
                  hint="segundos"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={3600}
                  value={exercise.rest}
                  onChange={(event) => set(exercise.key, { rest: event.target.value })}
                />
              </div>
              <TextField
                label="Notas"
                hint="opcional"
                maxLength={1000}
                value={exercise.notes}
                onChange={(event) => set(exercise.key, { notes: event.target.value })}
              />
              <div className="-my-1 flex justify-end">
                <IconButton
                  label={`Subir el ejercicio ${index + 1}`}
                  disabled={index === 0}
                  onClick={() => onChange(moved(exercises, index, -1))}
                >
                  <ArrowUp className="size-5" aria-hidden />
                </IconButton>
                <IconButton
                  label={`Bajar el ejercicio ${index + 1}`}
                  disabled={index === exercises.length - 1}
                  onClick={() => onChange(moved(exercises, index, 1))}
                >
                  <ArrowDown className="size-5" aria-hidden />
                </IconButton>
                <IconButton
                  label={`Quitar el ejercicio ${index + 1}`}
                  onClick={() => remove(exercise.key)}
                >
                  <Trash2 className="size-5" aria-hidden />
                </IconButton>
              </div>
            </div>
          </fieldset>
        )
      })}
      <Button variant="outline" className="justify-self-start" onClick={add}>
        <Plus className="size-5" aria-hidden />
        Añadir ejercicio
      </Button>
      <ExercisePicker
        open={chosen !== undefined}
        initial={chosen?.name ?? ''}
        onPick={pick}
        onOwn={(name) => {
          if (chosen) {
            set(chosen.key, { name, catalogId: null })
            offerName(chosen.key, null)
          }
          setPicking(null)
          setFresh(null)
        }}
        onClose={close}
      />
    </div>
  )
}

type Rename = { catalogId: string; name: string }

type OfferProps = {
  question: string
  exercise: CatalogExercise
  /** What is offered, under the question. */
  text: string
  /** What the tap that takes it says to a screen reader, and the one that turns it down. */
  accept: string
  dismiss: string
  onAccept: () => void
  onDismiss: () => void
}

/** Something offered for an exercise, with its picture: one tap to take it, one to turn it down. */
function Offer({ question, exercise, text, accept, dismiss, onAccept, onDismiss }: OfferProps) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl bg-accent-soft p-2">
      <ExercisePicture exercise={exercise} size="sm" />
      <p className="min-w-0 flex-1 leading-snug">
        <span className="block text-sm text-ink-soft">{question}</span>
        <span className="block font-medium break-words">{text}</span>
      </p>
      <button
        type="button"
        aria-label={accept}
        title={accept}
        onClick={onAccept}
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent hover:opacity-90"
      >
        <Check className="size-5" aria-hidden />
      </button>
      <IconButton label={dismiss} onClick={onDismiss}>
        <X className="size-5" aria-hidden />
      </IconButton>
    </div>
  )
}
