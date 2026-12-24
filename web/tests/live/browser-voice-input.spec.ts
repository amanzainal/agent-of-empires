import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { test, expect } from "../helpers/liveTest";
import { composer, openStructuredView, startAcpSession } from "../helpers/acp";
import { resolveAoeBinary } from "../helpers/aoeServe";

const plugin = resolve(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "browser-voice-plugin");

test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["microphone"],
});

test("a dictation replaces the selection only in the browser that recorded it", async ({
  browser,
  page,
  spawnServe,
}) => {
  const { serve, sessionId } = await startAcpSession(spawnServe, { title: "browser-voice-live" });
  const installed = spawnSync(resolveAoeBinary(), ["plugin", "install", plugin, "--yes"], {
    env: serve.env,
    encoding: "utf8",
  });
  expect(installed.status, installed.stderr).toBe(0);
  await openStructuredView(page, serve, sessionId);
  const observer = await (await browser.newContext()).newPage();
  await (await openStructuredView(observer, serve, sessionId)).fill("observer draft");

  await composer(page).fill("before OLD after");
  await composer(page).evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(7, 10));
  const dictate = page.getByTestId("plugin-composer-action");
  await dictate.click();
  await expect(dictate).toHaveAttribute("data-voice-phase", "recording");
  await expect(dictate).toContainText("0:01");
  await dictate.click();

  await expect(composer(page)).toHaveValue("before dictated by the live worker after", { timeout: 15_000 });
  await expect(composer(observer)).toHaveValue("observer draft");
  await observer.context().close();
});
