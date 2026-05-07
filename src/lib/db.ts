type Meeting = {
  id: string
  start_time: string
  start_url: string
  started: boolean
}
// d
const meetings: Meeting[] = []

export function saveMeeting(meeting: Meeting) {
  meetings.push(meeting)
}

export function getPendingMeetings() {
  return meetings.filter(m => !m.started)
}

export function markStarted(id: string) {
  const m = meetings.find(x => x.id === id)
  if (m) m.started = true
}
