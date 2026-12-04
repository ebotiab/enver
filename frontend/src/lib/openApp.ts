// Opening another app by its address (shortcuts://…). iOS only lets a page do it from inside a tap,
// so this is called from the tap's handler itself, never after a wait.

/** Opens the app the address belongs to; where there is none, nothing happens. */
export function openApp(url: string) {
  const link = document.createElement('a')
  link.href = url
  link.click()
}
