import cron from "node-cron"
import { getPendingMeetings, markStarted } from "./db"
import { startZoomBot } from "./bot"

export function startScheduler() {
  cron.schedule("* * * * *", async () => {
    const meetings = getPendingMeetings()
    const now = new Date()

    for (const meeting of meetings) {
      const meetingTime = new Date(meeting.start_time)

      const diff = meetingTime.getTime() - now.getTime()

      // Start bot 1 min before meeting
      if (diff <= 60000 && diff > -300000) {
        console.log("🚀 Starting bot for meeting:", meeting.id)

        await startZoomBot(meeting.start_url)
        markStarted(meeting.id)
      }
    }
  })
}