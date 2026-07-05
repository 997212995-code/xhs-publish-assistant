import { chromium } from "playwright";
import { getConfig } from "./config.js";
import { waitForEnter } from "./publish/manual.js";

const config = getConfig();

const context = await chromium.launchPersistentContext(config.xhs.browserProfileDir, {
  headless: false,
  slowMo: config.xhs.slowMoMs,
  viewport: { width: 1440, height: 960 }
});

const page = context.pages()[0] || (await context.newPage());
await page.goto(config.xhs.creatorUrl, { waitUntil: "domcontentloaded" });

console.log("小红书创作服务平台已经打开。");
console.log("如果页面要求登录，请在打开的浏览器窗口里扫码登录。");

await waitForEnter("登录完成或查看完页面后，回到这里按 Enter 关闭浏览器。");
await context.close();
