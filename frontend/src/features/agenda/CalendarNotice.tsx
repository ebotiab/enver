// Says which external calendars could not be read, so that a missing appointment is not taken
// for a free hour. Nothing when there are none, or all of them can be read.
import { $api } from '../../api/client'
import { Notice } from '../../ui/Page'
import { unavailableNotice } from './calendars'

export function CalendarNotice() {
  const calendars = $api.useQuery('get', '/api/calendars')
  const notice = unavailableNotice((calendars.data ?? []).filter((calendar) => !calendar.available))
  return notice ? <Notice className="mb-4">{notice}</Notice> : null
}
