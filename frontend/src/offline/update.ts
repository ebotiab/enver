// When an open page moves to a new version of the app, pure code.
//
// After a deploy the new service worker takes over the open pages (src/sw.ts, `clients.claim`),
// but each page keeps running the scripts it loaded: an installed app, which a person almost
// never closes, would stay on the old version for days. So a page that sees a new worker take
// over reloads itself, at a moment when nothing is lost (src/offline/register.ts):
//
// - only when a worker replaced another one, never when the first one takes over a page;
// - when the page goes to the background or comes back, never while a form is open or a field
//   of a form has something written in it;
// - only with a connection, so that the new page comes from the network;
// - at most once per version: the page writes down which build it reloads from, and a page of
//   that same build (the reload did not move it) never reloads again in that window.

export type Moment = {
  /** A new worker took over this page, which an older one controlled. */
  replaced: boolean
  /** A form is open, or a field of a form has something written in it. */
  busy: boolean
  online: boolean
  /** The build of the running page. */
  build: string
  /** The build an earlier reload of this window left from, if any. */
  reloadedFrom: string | null
}

export function shouldReload(moment: Moment): boolean {
  return moment.replaced && !moment.busy && moment.online && moment.reloadedFrom !== moment.build
}
