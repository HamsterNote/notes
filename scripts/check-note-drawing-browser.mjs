import assert from "node:assert/strict"
import path from "node:path"
import react from "@vitejs/plugin-react"
import { createServer } from "vite"
import { chromium } from "playwright"

const server = await createServer({
  configFile: false,
  root: path.resolve("scripts/fixtures/drawing"),
  plugins: [react()],
  server: { host: "127.0.0.1", port: 0 },
  resolve: { alias: { "@hamster-note/notes": path.resolve("src/lib/index.ts") } }
})

const exact = (name) => ({ name, exact: true })
const button = (scope, name) => scope.getByRole("button", exact(name))
const legacyBlock = '[data-hnn-node="drawing"][nodeid$="004"]'

async function draw(page, dialog, from, to) {
  const canvas = await dialog.locator(".hn-editor-drawing__surface svg").first().boundingBox()
  assert.ok(canvas)
  await page.mouse.move(canvas.x + from[0], canvas.y + from[1])
  await page.mouse.down()
  await page.mouse.move(canvas.x + to[0], canvas.y + to[1], { steps: 12 })
  await page.mouse.up()
}

async function scribble(page, dialog) {
  const canvas = await dialog.locator(".hn-editor-drawing__surface svg").first().boundingBox()
  assert.ok(canvas)
  const point = (index) => {
    const t = index * Math.PI / 95
    const amplitude = 1 - index / 1500
    return [canvas.x + 320 + 230 * amplitude * Math.sin(t), canvas.y + 265 + 80 * amplitude * Math.sin(t * 1.51)]
  }
  await page.mouse.move(...point(0))
  await page.mouse.down()
  for (let index = 1; index <= 540; index += 1) await page.mouse.move(...point(index))
  await page.mouse.up()
}

async function noDrawingDrawer(page) {
  assert.equal(await page.locator(".hn-editor-data-drawer--drawing, .hn-editor-drawing-canvas").count(), 0)
}

async function blockMenu(page, index, group, label) {
  const editor = page.getByRole("textbox", { name: /笔记内容编辑区/ })
  if (page.viewportSize().width <= 840) {
    const blocks = editor.locator(":scope > [data-drag-handle] + *")
    const toolbar = page.getByRole("toolbar", exact("文字与块操作"))
    if (index > 0) {
      await blocks.first().click({ position: { x: 5, y: 5 } })
      await button(toolbar, "转换为").waitFor()
    }
    await blocks.nth(index).click({ position: { x: 5, y: 5 } })
    await button(toolbar, group === "添加" ? "插入" : group).click()
    await button(toolbar, label.replace(/^转换为/, "")).click()
    return
  }
  await editor.locator("[data-drag-handle]").nth(index).focus()
  await page.keyboard.press("Enter")
  await page.getByRole("menuitem", exact(group)).click()
  await page.getByRole("menuitem", exact(label)).click()
}

async function activeDrawing(page, block) {
  await page.waitForFunction((selector) => document.activeElement === document.querySelector(`${selector} button`), block)
}

let browser
try {
  await server.listen()
  browser = await chromium.launch()
  console.log(`Chromium ${browser.version()}; ${process.platform}; Node ${process.version}`)
  for (const mount of ["editor", "provider"]) {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 768 } })
      const page = await context.newPage()
      page.setDefaultTimeout(6000)
      const errors = []
      page.on("pageerror", error => errors.push(error.message))
      await page.goto(`${server.resolvedUrls.local[0]}?mount=${mount}`)
      const dialog = page.getByRole("dialog", exact("全屏绘图"))
      const drawings = page.locator('[data-hnn-node="drawing"]')
      const preview = page.locator(`${legacyBlock} .hn-editor-drawing-preview`)
      await preview.waitFor()
      const original = await preview.getAttribute("viewBox")
      const bounds = await preview.boundingBox()
      assert.ok(bounds && bounds.height <= 160 && bounds.height > bounds.width)

      await blockMenu(page, 0, "添加", "绘图")
      await dialog.waitFor()
      await noDrawingDrawer(page)
      assert.equal(await drawings.count(), 2)
      assert.equal(await page.locator(".tiptap p").first().textContent(), "保留的正文")
      const checkLargeStroke = mount === "editor" && width === 1280
      if (checkLargeStroke) await scribble(page, dialog)
      else await draw(page, dialog, [20, 100], [Math.min(width - 25, 580), 105])
      await button(dialog, "保存绘图").click()
      await dialog.waitFor({ state: "hidden", timeout: 4000 }).catch(async error => {
        throw new Error(`首笔绘图未关闭：${await dialog.innerText()}\n${errors.join("\n")}`, { cause: error })
      })
      const firstPreview = drawings.first().locator(".hn-editor-drawing-preview")
      await firstPreview.waitFor()
      const wide = await firstPreview.evaluate(svg => {
        const bounds = svg.getBoundingClientRect()
        const button = svg.closest("button")
        const css = getComputedStyle(button)
        return { width: bounds.width, height: bounds.height, ratio: svg.viewBox.baseVal.width / svg.viewBox.baseVal.height,
          available: button.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) }
      })
      assert.ok(wide.width <= wide.available + 1 && wide.height <= 160)
      assert.ok(Math.abs(wide.width / wide.height / wide.ratio - 1) < 0.06)
      assert.ok(await firstPreview.locator("path, line").count() > 0)
      assert.equal(await preview.getAttribute("viewBox"), original)
      if (checkLargeStroke) {
        const data = await page.evaluate(() => {
          const note = JSON.parse(localStorage.getItem("note-drawing-false-false"))
          return note.data.content.find(node => node.type === "drawing").attrs.data
        })
        const { strokes } = JSON.parse(data)
        const bytes = Buffer.byteLength(JSON.stringify(data), "utf8")
        assert.equal(strokes.length, 1)
        assert.ok(strokes[0].points.length > 512)
        assert.ok(bytes > 8192)
        console.log(`PASS 长涂鸦保存并显示缩略图，1 笔 / ${strokes[0].points.length} 点 / 原始 ${Buffer.byteLength(data, "utf8")} B / HNN 转义后 ${bytes} B`)
      }

      await blockMenu(page, 2, "转换为", "转换为绘图")
      const confirm = page.getByRole(width <= 840 ? "button" : "menuitem", exact("确认丢弃内容并转换为绘图"))
      await confirm.waitFor()
      await page.keyboard.press("Escape")
      await page.keyboard.press("Escape")
      assert.equal(await page.locator(".tiptap p").nth(1).textContent(), "转换后的内容可以撤销")
      await blockMenu(page, 2, "转换为", "转换为绘图")
      await confirm.click()
      await dialog.waitFor()
      await noDrawingDrawer(page)
      await button(dialog, "返回笔记").click()
      await dialog.waitFor({ state: "hidden" })
      assert.equal(await drawings.count(), 3)
      if (mount === "provider") await button(page, "撤销").click()
      else await page.locator(".tiptap").press("Control+z")
      await page.locator(".tiptap p", { hasText: "转换后的内容可以撤销" }).waitFor()
      assert.equal(await drawings.count(), 2)
      await blockMenu(page, 3, "转换为", "转换为绘图")
      await dialog.waitFor()
      await button(dialog, "返回笔记").click()
      assert.equal(await drawings.count(), 3)

      const openLegacy = () => button(page.locator(legacyBlock), "编辑画板").click()
      await openLegacy()
      await dialog.waitFor()
      await noDrawingDrawer(page)
      await draw(page, dialog, [30, 90], [130, 170])
      await button(dialog, "返回笔记").click()
      await dialog.waitFor({ state: "hidden" })
      await activeDrawing(page, legacyBlock)
      assert.equal(await preview.getAttribute("viewBox"), original)

      await openLegacy()
      await draw(page, dialog, [40, 90], [190, 170])
      await page.evaluate(() => window.dispatchEvent(new Event("drawing-fixture-fail-next-save")))
      await button(dialog, "保存绘图").click()
      await dialog.getByRole("alert").waitFor()
      assert.equal(await preview.getAttribute("viewBox"), original)
      await button(dialog, "保存绘图").click()
      await dialog.waitFor({ state: "hidden" })
      await activeDrawing(page, legacyBlock)
      const changed = await preview.getAttribute("viewBox")
      assert.notEqual(changed, original)

      await page.reload()
      await preview.waitFor()
      assert.equal(await preview.getAttribute("viewBox"), changed)
      await openLegacy()
      await dialog.waitFor()
      await noDrawingDrawer(page)
      assert.ok(await dialog.locator(".hn-editor-drawing__surface svg path, .hn-editor-drawing__surface svg line").count() >= 2)
      await page.keyboard.press("Escape")
      await dialog.waitFor({ state: "hidden" })
      await button(page, "编辑卡片").click()
      await page.getByRole("dialog", exact("卡片")).waitFor()
      await noDrawingDrawer(page)
      assert.deepEqual(errors, [])
      await context.close()
      console.log(`PASS ${mount} ${width}px 添加、转换确认与撤销、已有绘图、取消、保存失败重试、刷新、焦点、等比预览、卡片、无绘图 Drawer`)
    }
    const page = await browser.newPage()
    await page.goto(`${server.resolvedUrls.local[0]}?mount=${mount}&memory`)
    await button(page.locator(legacyBlock), "编辑画板").click()
    const dialog = page.getByRole("dialog", exact("全屏绘图"))
    await draw(page, dialog, [40, 90], [170, 110])
    await button(dialog, "应用绘图").click()
    await dialog.waitFor({ state: "hidden" })
    const snapshot = await page.locator("html").getAttribute("data-drawing-snapshot")
    assert.equal(JSON.parse(snapshot).data.content[3].type, "drawing")
    assert.equal(JSON.parse(JSON.parse(snapshot).data.content[3].attrs.data).strokes.length, 2)
    assert.equal(await page.evaluate(() => localStorage.length), 0)
    await page.getByText(mount === "provider" ? "待保存" : "有未保存的修改", { exact: true }).waitFor()
    await page.close()
    console.log(`PASS ${mount} 仅内存应用、正文通知、无持久化写入`)
  }
} finally {
  await browser?.close()
  await server.close()
}
