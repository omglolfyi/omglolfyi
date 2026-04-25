import { webkit, devices } from "playwright";
import { mkdir } from "fs/promises";
import path from "path";

const targetUrl = process.argv[2] || "http://127.0.0.1:3000";
const outputDir = path.join(process.cwd(), ".artifacts", "playwright");
const screenshotPath = path.join(outputDir, "iphone-safari-home.png");

await mkdir(outputDir, { recursive: true });

const browser = await webkit.launch({ headless: true });
const context = await browser.newContext({
  ...devices["iPhone 15"],
  locale: "en-US",
  colorScheme: "light",
});
const page = await context.newPage();

const consoleMessages = [];
const pageErrors = [];

page.on("console", (message) => {
  if (message.type() === "error" || message.type() === "warning") {
    consoleMessages.push(`${message.type()}: ${message.text()}`);
  }
});

page.on("pageerror", (error) => {
  pageErrors.push(error.message);
});

const response = await page.goto(targetUrl, { waitUntil: "networkidle", timeout: 45000 });
await page.screenshot({ path: screenshotPath, fullPage: true });

const summary = await page.evaluate(() => {
  const body = document.body;
  const headline = document.querySelector("h1")?.textContent?.trim() ?? null;
  const storyTitles = Array.from(document.querySelectorAll("article h2"))
    .slice(0, 5)
    .map((node) => node.textContent?.trim())
    .filter(Boolean);
  const buttons = Array.from(document.querySelectorAll("button"))
    .slice(0, 10)
    .map((node) => node.textContent?.trim())
    .filter(Boolean);

  return {
    title: document.title,
    headline,
    bodyTextLength: body?.innerText.length ?? 0,
    storyTitles,
    buttons,
    bodyScrollWidth: body?.scrollWidth ?? 0,
    viewportWidth: window.innerWidth,
  };
});

console.log(
  JSON.stringify(
    {
      ok: response?.ok() ?? false,
      status: response?.status() ?? null,
      url: response?.url() ?? targetUrl,
      screenshotPath,
      summary,
      consoleMessages,
      pageErrors,
    },
    null,
    2
  )
);

await browser.close();
