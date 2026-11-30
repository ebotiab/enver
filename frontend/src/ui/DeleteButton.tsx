import { useEffect, useState } from 'react'

import { Button } from './Button'

/** Deleting takes two taps on the same button: the first asks, the second deletes. */
export function DeleteButton({ onDelete, disabled }: { onDelete: () => void; disabled?: boolean }) {
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    if (!asking) return
    const timer = setTimeout(() => setAsking(false), 4000)
    return () => clearTimeout(timer)
  }, [asking])

  return (
    <Button
      variant="danger"
      disabled={disabled}
      className="mr-auto"
      onClick={() => (asking ? onDelete() : setAsking(true))}
    >
      {asking ? 'Sí, eliminar' : 'Eliminar'}
    </Button>
  )
}
