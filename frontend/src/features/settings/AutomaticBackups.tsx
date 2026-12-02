// The copies the server makes by itself every night: when the last one was made, and putting
// the account back as it was in one of them (after confirming: it replaces everything).
import { useState } from 'react'

import { $api, type StoredBackup } from '../../api/client'
import { useProfile } from '../../app/session'
import { formatMoment } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { FormActions } from '../../ui/Field'
import { LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { toast } from '../../ui/toast'

export function AutomaticBackups() {
  const backups = $api.useQuery('get', '/api/backups')
  const timeZone = useProfile().data?.timezone
  const [restoring, setRestoring] = useState<StoredBackup | null>(null)

  if (backups.isPending) return <Loading />
  if (backups.isLoadingError) return <LoadError retry={() => void backups.refetch()} />
  const { enabled, keep, backups: copies } = backups.data
  const when = (copy: StoredBackup) => formatMoment(copy.created_at, timeZone)
  const [last] = copies

  return (
    <Section title="Copias automáticas">
      <Panel className="grid gap-3 px-4 py-4">
        {!enabled ? (
          <p className="text-ink-soft">
            Esta instalación aún no hace copias automáticas: se activan en el servidor. Mientras
            tanto, descarga una copia de vez en cuando.
          </p>
        ) : (
          <>
            <p className="text-ink-soft">
              Cada noche se guarda una copia cifrada de tu cuenta. Se conservan las {keep} últimas.
            </p>
            <p className="font-medium">
              {last ? `Última copia: ${when(last)}.` : 'Aún no hay ninguna copia automática.'}
            </p>
            {copies.length > 0 && (
              <ul aria-label="Copias guardadas" className="divide-y divide-line">
                {copies.map((copy) => (
                  <li key={copy.id} className="flex items-center justify-between gap-3 py-1.5">
                    <span>{when(copy)}</span>
                    <Button
                      variant="outline"
                      aria-label={`Restaurar la copia del ${when(copy)}`}
                      onClick={() => setRestoring(copy)}
                    >
                      Restaurar
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Panel>
      <Sheet open={restoring !== null} onClose={() => setRestoring(null)} title="Restaurar copia">
        {restoring && (
          <ConfirmRestore
            copy={restoring}
            when={when(restoring)}
            onDone={() => setRestoring(null)}
          />
        )}
      </Sheet>
    </Section>
  )
}

function ConfirmRestore({
  copy,
  when,
  onDone,
}: {
  copy: StoredBackup
  when: string
  onDone: () => void
}) {
  const restore = $api.useMutation('post', '/api/backups/{backup_id}/restore')

  return (
    <div className="grid gap-3">
      <p>Tu cuenta volverá a estar como el {when}.</p>
      <p className="text-ink-soft">
        Lo que hayas apuntado o cambiado después se perderá. Si quieres conservarlo, descarga antes
        una copia.
      </p>
      <FormActions>
        <Button variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button
          disabled={restore.isPending}
          onClick={() =>
            restore.mutate(
              { params: { path: { backup_id: copy.id } } },
              {
                onSuccess: () => {
                  toast('Copia restaurada.')
                  onDone()
                },
              },
            )
          }
        >
          Sí, restaurar
        </Button>
      </FormActions>
    </div>
  )
}
