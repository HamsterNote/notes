import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { createServer } from "vite"
import { chromium } from "playwright"

const server = await createServer({
  configFile: "vite.demo.config.ts",
  cacheDir: "node_modules/.vite-markdown-export-check",
  server: { host: "127.0.0.1", port: 0, watch: null }
})
let browser
try {
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 900, height: 850 } })
  const downloads = []
  const errors = []
  page.on("download", download => downloads.push(download))
  page.on("pageerror", error => errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0])
  await page.getByLabel("选择文档").selectOption("demo-export")
  await page.locator(".hn-editor-content").getByRole("heading", { name: /周会纪要/ }).waitFor()

  const trigger = page.getByRole("button", { name: "导出 Markdown" })
  const drawer = page.getByRole("dialog", { name: "导出 Markdown" })
  const surface = () => drawer.evaluate(element => getComputedStyle(element).backgroundColor)
  const assertClosedWithFocus = async () => {
    await drawer.waitFor({ state: "detached" })
    const triggerElement = await trigger.elementHandle()
    await page.waitForFunction(element => element.ownerDocument.activeElement === element, triggerElement)
  }

  await trigger.click()
  await drawer.waitFor()
  assert.equal(await surface(), "rgb(255, 255, 255)")
  await drawer.getByRole("button", { name: "取消" }).click()
  await assertClosedWithFocus()
  assert.equal(downloads.length, 0)
  console.log("PASS Markdown light: diagnostics, no download on cancel, focus restored")

  await page.getByRole("switch", { name: "深色主题" }).click()
  await trigger.click()
  await drawer.waitFor()
  assert.equal(await surface(), "rgb(17, 17, 20)")
  assert.match(await drawer.locator("pre").innerText(), /周会纪要/)
  assert.equal(downloads.length, 0)
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    drawer.getByRole("button", { name: "确认导出" }).click()
  ])
  assert.equal(download.suggestedFilename(), "周会纪要（导出演示）.md")
  assert.match(await readFile(await download.path(), "utf8"), /周会纪要/)
  await assertClosedWithFocus()
  assert.equal(downloads.length, 1)
  assert.deepEqual(errors, [])
  console.log(`PASS Markdown dark: diagnostics, preview, one .md download, focus restored (Chromium ${browser.version()})`)
} finally {
  await browser?.close()
  await server.close()
}
