// Form controls with their label. Every control is a native element, so the phone shows the
// right keyboard and picker (date, time, numbers) and the browser validates `required`.
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'

import { cx } from '../lib/cx'

const CONTROL =
  'block w-full min-w-0 max-w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-base text-ink placeholder:text-ink-faint focus:border-accent'

// Safari on iOS gives an empty date or time field a width and a height of its own (wider than a
// grid column, shorter than a select), so these drop the native box, keep the picker, and
// stand as tall as their neighbours. Chrome does not show the problem: see field-layout.spec.ts.
const DATE_TIME = 'appearance-none text-left [&::-webkit-date-and-time-value]:text-left'
// One height for every single-line control, so a field beside a select is never taller or shorter.
const LINE = 'h-[2.875rem]'
const DATE_TIME_TYPES = ['date', 'time', 'datetime-local', 'month', 'week']

function Label({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 content-start gap-1.5">
      <span className="text-sm font-medium text-ink-soft">
        {label}
        {hint && <span className="font-normal text-ink-faint"> ({hint})</span>}
      </span>
      {children}
    </label>
  )
}

type Labelled = { label: string; hint?: string }

export function TextField({
  label,
  hint,
  className,
  ...props
}: Labelled & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Label label={label} hint={hint}>
      <input
        className={cx(
          CONTROL,
          LINE,
          props.type && DATE_TIME_TYPES.includes(props.type) && DATE_TIME,
          className,
        )}
        {...props}
      />
    </Label>
  )
}

export function TextAreaField({
  label,
  hint,
  className,
  ...props
}: Labelled & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Label label={label} hint={hint}>
      <textarea rows={3} className={cx(CONTROL, 'resize-y', className)} {...props} />
    </Label>
  )
}

export function SelectField({
  label,
  hint,
  className,
  children,
  ...props
}: Labelled & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Label label={label} hint={hint}>
      <select className={cx(CONTROL, LINE, className)} {...props}>
        {children}
      </select>
    </Label>
  )
}

/** A yes/no setting as a row: the text on the left, a native checkbox on the right. */
export function CheckField({
  label,
  hint,
  ...props
}: Labelled & Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return (
    <label className="flex items-start justify-between gap-4 py-1">
      <span>
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-sm text-ink-soft">{hint}</span>}
      </span>
      <input type="checkbox" className="mt-1 size-5 accent-(--accent)" {...props} />
    </label>
  )
}

/** The buttons at the end of a form: the main action last, on the right. */
export function FormActions({ children }: { children: ReactNode }) {
  return <div className="mt-2 flex flex-wrap items-center justify-end gap-2">{children}</div>
}
