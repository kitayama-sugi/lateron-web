import { expect, test, type Locator, type Page } from "@playwright/test";

const key = 'lateron.whiteboard.v1:["preview","memory-board-demo"]';
const aiId = "note:memory-ai";
const card = (page: Page, id = aiId) =>
  page.locator(`[data-board-card="${id}"]`);
const node = (page: Page, id = aiId) =>
  page.locator(`.react-flow__node[data-id="${id}"]`);
const listFor = (page: Page, id = aiId) =>
  card(page, id).locator('[data-block-type="list"] .wb-inline-list').last();
const item = (list: Locator, index: number) =>
  list.getByRole("textbox", { name: `列表第 ${index} 项`, exact: true });
const values = (list: Locator) =>
  list
    .getByRole("textbox")
    .evaluateAll((elements) =>
      elements.map((element) => (element as HTMLTextAreaElement).value),
    );
const selection = (target: Locator) =>
  target.evaluate((input: HTMLTextAreaElement) => [
    input.selectionStart,
    input.selectionEnd,
  ]);
const select = (target: Locator, start: number, end = start) =>
  target.evaluate(
    (input: HTMLTextAreaElement, range) =>
      input.setSelectionRange(range.start, range.end),
    { start, end },
  );
const geometry = (target: Locator) =>
  target.evaluate((element) => {
    const { transform, width, height } = (element as HTMLElement).style;
    return { transform, width, height };
  });
const storedText = (page: Page, id = aiId) =>
  page.evaluate(
    ({ key, id }) => {
      const doc = JSON.parse(localStorage.getItem(key) || '{"entries":{}}');
      return (
        doc.entries[id]?.composition?.blocks.find(
          (block: { type: string }) => block.type === "list",
        )?.text ?? null
      );
    },
    { key, id },
  );

// Every textbox query is scoped to a specific card and its list, not the AI
// question, source/context controls, inline notes or the side composer.
test.use({ viewport: { width: 1440, height: 1000 } });
test.beforeEach(async ({ page }) => {
  await page.goto("/zh/whiteboard-test");
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
  await expect(listFor(page).getByRole("listitem")).toHaveCount(3);
});

test("a single click edits a list in place and saves without opening the composer", async ({
  page,
}) => {
  const list = listFor(page);
  const original = await values(list);
  const first = item(list, 1);
  await expect(page.locator(".wb-library-panel")).toHaveCount(0);
  await first.click();
  await expect(first).toBeFocused();
  await first.fill("Active recall");
  await select(first, 7);
  await first.pressSequentially("daily ");
  await expect(first).toHaveValue("Active daily recall");
  await expect(first).toBeFocused();
  expect(await selection(first)).toEqual([13, 13]);
  const expected = ["Active daily recall", ...original.slice(1)];
  await expect.poll(() => storedText(page)).toBe(expected.join("\n"));
  await expect(page.locator(".wb-library-panel")).toHaveCount(0);

  await page.reload();
  await expect.poll(() => values(list)).toEqual(expected);
  await expect(page.locator(".wb-library-panel")).toHaveCount(0);
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
});

test("Enter splits a selection, preserves a new empty row, and empty Backspace keeps the card", async ({
  page,
}) => {
  const list = listFor(page);
  const target = node(page);
  await target.locator(".wb-card-head").click({ position: { x: 90, y: 15 } });
  await expect(target).toHaveClass(/selected/);
  const before = await geometry(target);
  const original = await values(list);
  const first = item(list, 1);
  await first.fill("alpha beta");
  await select(first, 5, 6);
  await first.press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await expect
    .poll(() => values(list))
    .toEqual(["alpha", "beta", ...original.slice(1)]);
  const second = item(list, 2);
  await expect(second).toBeFocused();
  expect(await selection(second)).toEqual([0, 0]);
  await second.fill("");
  await second.press("Delete");
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await expect(target).toHaveCount(1);
  await second.press("Backspace");
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(first).toBeFocused();
  expect(await selection(first)).toEqual([5, 5]);
  expect(await geometry(target)).toEqual(before);

  const last = item(list, 3);
  await last.focus();
  await select(last, (await last.inputValue()).length);
  await last.press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await expect(item(list, 4)).toBeFocused();
  await expect(item(list, 4)).toHaveValue("");
  const expected = ["alpha", ...original.slice(1), ""];
  await expect.poll(() => storedText(page)).toBe(expected.join("\n"));
  await page.reload();
  await expect.poll(() => values(list)).toEqual(expected);
  await item(list, 4).press("Backspace");
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(item(list, 3)).toBeFocused();

  await target.locator(".wb-card-head").click({ position: { x: 90, y: 15 } });
  for (const index of [3, 2]) {
    await item(list, index).fill("");
    await item(list, index).press("Backspace");
    await expect(list.getByRole("listitem")).toHaveCount(index - 1);
  }
  await first.fill("");
  await first.press("Backspace");
  await first.press("Delete");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(first).toBeFocused();
  await expect(first).toHaveValue("");
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
  await expect(page.locator(".wb-library-panel")).toHaveCount(0);
});

test("multiline paste inserts plain rows and places the caret before the retained suffix", async ({
  page,
}) => {
  const list = listFor(page);
  const original = await values(list);
  const first = item(list, 1);
  await first.fill("left SELECT right");
  await select(first, 5, 11);
  // Dispatch a real ClipboardEvent shape without relying on OS clipboard grants.
  await first.evaluate((input) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "one\r\n\r\n<b>two</b>\rthree");
    clipboardData.setData(
      "text/html",
      '<img src="invalid" onerror="alert(1)">',
    );
    input.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      }),
    );
  });
  const expected = [
    "left one",
    "",
    "<b>two</b>",
    "three right",
    ...original.slice(1),
  ];
  await expect.poll(() => values(list)).toEqual(expected);
  await expect(list.getByRole("listitem")).toHaveCount(6);
  await expect(list.locator("b, img, script")).toHaveCount(0);
  const destination = item(list, 4);
  await expect(destination).toBeFocused();
  expect(await selection(destination)).toEqual([5, 5]);
  await destination.pressSequentially("!");
  expected[3] = "three! right";
  await expect.poll(() => storedText(page)).toBe(expected.join("\n"));
  await page.reload();
  await expect.poll(() => values(list)).toEqual(expected);
  await expect(page.locator(".wb-library-panel")).toHaveCount(0);
});

test("a library-added list is editable on the card and Add item works by keyboard", async ({
  page,
}) => {
  const id = "note:memory-knowledge";
  await node(page, id)
    .locator(".wb-card-head")
    .click({ position: { x: 90, y: 15 } });
  await page.locator(".wb-library-toggle").click();
  const panel = page.locator(".wb-library-panel");
  await panel
    .getByRole("button", { name: "添加 要点列表", exact: true })
    .click();
  await panel.getByRole("button", { name: "关闭面板", exact: true }).click();
  const list = listFor(page, id);
  await item(list, 1).click();
  await item(list, 1).fill("Edited on the new list");
  const count = await list.getByRole("listitem").count();
  await item(list, count).focus();
  await page.keyboard.press("Tab");
  const add = list.getByRole("button", { name: "添加条目", exact: true });
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(count + 1);
  await expect(item(list, count + 1)).toBeFocused();
  await expect(item(list, count + 1)).toHaveAttribute(
    "placeholder",
    "写下一个要点…",
  );
  await page.keyboard.insertText("A keyboard-added point");
  await add.click();
  await expect(item(list, count + 2)).toBeFocused();
  await expect(item(list, count + 2)).toHaveValue("");
  const expected = await values(list);
  await expect.poll(() => storedText(page, id)).toBe(expected.join("\n"));
  await expect(page.locator(".wb-library-panel")).toHaveCount(0);
  await page.reload();
  await expect.poll(() => values(list)).toEqual(expected);
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
});

test("IME confirmation and modified keys are not intercepted as list commands", async ({
  page,
}) => {
  const list = listFor(page);
  const first = item(list, 1);
  await first.fill("Native selection");
  await first.press("ControlOrMeta+A");
  expect(await selection(first)).toEqual([0, 16]);
  await first.press("Backspace");
  await expect(first).toHaveValue("");
  await expect(list.getByRole("listitem")).toHaveCount(3);

  const allowed = await first.evaluate((input) => {
    const key = (init: KeyboardEventInit) =>
      input.dispatchEvent(
        new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          ...init,
        }),
      );
    input.dispatchEvent(
      new CompositionEvent("compositionstart", { bubbles: true }),
    );
    const composing = [key({ key: "Enter" }), key({ key: "Backspace" })];
    input.dispatchEvent(
      new CompositionEvent("compositionend", { bubbles: true }),
    );
    return [
      ...composing,
      key({ key: "Enter", isComposing: true }),
      key({ key: "Enter", keyCode: 229 }),
      ...["Enter", "Backspace"].flatMap((name) =>
        ["ctrlKey", "metaKey", "altKey", "shiftKey"].map((modifier) =>
          key({ key: name, [modifier]: true }),
        ),
      ),
    ];
  });
  expect(allowed.every(Boolean)).toBe(true);
  await expect(list.getByRole("listitem")).toHaveCount(3);
  await expect(first).toBeFocused();
  await first.press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await expect(item(list, 2)).toBeFocused();
  // A native modified newline still maps to the model's separate plain rows.
  await item(list, 2).press("Shift+Enter");
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await expect(item(list, 3)).toBeFocused();
});

test("wrapping rows auto-grow and selecting their text does not drag or delete a card", async ({
  page,
}) => {
  const target = node(page);
  await target.locator(".wb-card-head").click({ position: { x: 90, y: 15 } });
  const before = await geometry(target);
  const list = listFor(page);
  const first = item(list, 1);
  await first.fill("Short point");
  const short = await first.evaluate((input) => input.clientHeight);
  await first.fill("A longer point should wrap and stay readable. ".repeat(8));
  await expect
    .poll(() => first.evaluate((input) => input.clientHeight))
    .toBeGreaterThan(short);
  expect(
    await first.evaluate((input) => input.scrollHeight - input.clientHeight),
  ).toBeLessThanOrEqual(1);
  await first.fill("Select this point without moving its card.");
  await first.click();
  const box = await first.boundingBox();
  if (!box) throw new Error("The inline list item was not visible");
  const y = box.y + Math.min(8, box.height / 2);
  await page.mouse.move(box.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + Math.min(110, box.width - 2), y, { steps: 8 });
  await page.mouse.up();
  const [start, end] = await selection(first);
  expect(end).toBeGreaterThan(start);
  await first.press("Delete");
  await expect(target).toHaveCount(1);
  expect(await geometry(target)).toEqual(before);
  await expect(page.locator(".react-flow__node")).toHaveCount(9);
  await expect(page.locator(".wb-library-panel")).toHaveCount(0);
});

test("external document refreshes update rows without taking focus or resetting a caret", async ({
  page,
  context,
}) => {
  const list = listFor(page);
  const first = item(list, 1);
  await first.fill("stay here");
  await select(first, 4);
  const other = await context.newPage();
  await other.goto("/zh/whiteboard-test");
  const remote = listFor(other);
  await expect(item(remote, 1)).toHaveValue("stay here");
  await item(remote, 2).fill("Updated in the other tab");
  await expect(item(list, 2)).toHaveValue("Updated in the other tab");
  await expect(first).toBeFocused();
  expect(await selection(first)).toEqual([4, 4]);
  await first.pressSequentially("!");
  await expect(first).toHaveValue("stay! here");
  await expect(item(remote, 1)).toHaveValue("stay! here");

  const note = card(page, "note:memory-quote").getByRole("textbox", {
    name: "便签",
    exact: true,
  });
  await note.click();
  await select(note, 2);
  const last = item(remote, 3);
  await last.focus();
  await select(last, (await last.inputValue()).length);
  await last.press("Enter");
  await expect(list.getByRole("listitem")).toHaveCount(4);
  await expect(note).toBeFocused();
  expect(await selection(note)).toEqual([2, 2]);
  await expect(page.locator(".wb-library-panel")).toHaveCount(0);
  await other.close();
});
