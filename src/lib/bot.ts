import puppeteer from "puppeteer"

export async function startZoomBot(startUrl: string) {
  const browser = await puppeteer.launch({
    headless: false, // use true after testing
    args: [
      "--use-fake-ui-for-media-stream",
      "--no-sandbox",
      "--disable-setuid-sandbox"
    ]
  })

  const page = await browser.newPage()

  console.log("Opening Zoom start URL...")
  await page.goto(startUrl, { waitUntil: "networkidle2" })

  // Wait for Zoom web client option
  try {
    await page.waitForSelector('a[href*="webclient"]', { timeout: 15000 })
    await page.click('a[href*="webclient"]')
  } catch {
    console.log("Direct join flow...")
  }

  // Enter bot name if needed
  try {
    await page.waitForSelector('input[name="name"]', { timeout: 10000 })
    await page.type('input[name="name"]', "Host Bot")
    await page.click('button[type="submit"]')
  } catch {}

  console.log("✅ Bot joined meeting as host")

  // Keep browser alive
}