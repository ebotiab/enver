// What an exercise's card (ExerciseSheet.tsx) has to show. Plain logic.
import type { CatalogExercise, Exercise, ExerciseProgress } from '../../api/client'

/** Whether the card has anything to show: without it, there is no button to open it. */
export function hasCard(
  exercise: Exercise,
  linked: CatalogExercise | undefined,
  progress: ExerciseProgress | undefined,
): boolean {
  return Boolean(
    linked || exercise.notes.trim() || progress?.last || (progress?.history.length ?? 0) > 0,
  )
}
