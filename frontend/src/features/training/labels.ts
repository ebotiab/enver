import type { Workout } from '../../api/client'

/** How a logged workout went. */
export const STATUS_LABELS: Record<Workout['status'], string> = {
  done: 'Hecho',
  adapted: 'Adaptado',
  skipped: 'No hecho',
}
