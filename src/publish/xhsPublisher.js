import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { askForConfirmation, waitForEnter } from "./manual.js";

export class XhsPublisher {
  constructor({ xhsConfig, selectors, logger }) {
    this.config = xhsConfig;
    this.selectors = selectors;
    this.logger = logger;
  }

  async publish(note) {
    validateNote(note);
    this.currentTopicTags = note.topicTags;
    fs.mkdirSync(this.config.browserProfileDir, { recursive: true });

    const context = await chromium.launchPersistentContext(this.config.browserProfileDir, {
      headless: false,
      slowMo: this.config.slowMoMs,
      viewport: { width: 1440, height: 960 }
    });

    const page = context.pages()[0] || (await context.newPage());

    try {
      await this.gotoCreator(page);
      await this.ensureLoggedIn(page);
      await this.gotoPublishPage(page);
      await this.choosePublishType(page, note.noteType);
      await this.uploadMaterials(page, note.materialPaths);
      await this.fillTitle(page, note.title);
      await this.fillBody(page, note.body);
      await this.fillTopics(page, note.topicTags);
      await this.capture(page, "before-manual-check");

      const confirmed = await askForConfirmation("请在浏览器中人工检查发布内容。确认无误后输入 yes。");
      if (!confirmed) {
        throw new Error("User cancelled before clicking publish");
      }

      await this.clickPublish(page);
      await this.waitForPublishResult(page);
      await this.capture(page, "published");
    } catch (error) {
      await this.capture(page, "failed");
      await waitForEnter(
        `发布流程暂停：${error.message}\n浏览器会保持打开，方便你看当前页面。检查完以后回到这里按 Enter，程序才会关闭浏览器。`
      );
      throw error;
    } finally {
      await context.close();
    }
  }

  async gotoCreator(page) {
    this.logger.info("Opening XHS creator platform", { url: this.config.creatorUrl });
    await page.goto(this.config.creatorUrl, { waitUntil: "domcontentloaded" });
    await this.capture(page, "creator-home");
  }

  async ensureLoggedIn(page) {
    const { loggedInIndicator, loginIndicator } = this.selectors.login || {};

    if (isLoginPage(page.url())) {
      await this.capture(page, "need-login");
      await waitForEnter("当前 Playwright 浏览器还没有登录。请在这个新打开的 Chromium 窗口里扫码或短信登录小红书，登录成功后再回来按 Enter。");

      if (isLoginPage(page.url())) {
        await this.capture(page, "still-on-login-page");
        throw new Error("Still on XHS login page. Please log in inside the Chromium window opened by this script.");
      }
    }

    if (!loggedInIndicator && !loginIndicator) {
      await this.capture(page, "login-selector-missing");
      await waitForEnter(
        "未配置登录状态选择器。请确认当前 Playwright 浏览器已经显示创作平台而不是登录页，然后按 Enter 继续。"
      );
      return;
    }

    if (loggedInIndicator && (await this.isVisible(page, loggedInIndicator))) {
      this.logger.info("Login state detected by loggedInIndicator");
      return;
    }

    if (loginIndicator && (await this.isVisible(page, loginIndicator))) {
      await this.capture(page, "need-login");
      await waitForEnter("检测到未登录。请在浏览器中扫码登录小红书创作服务平台。");
    }

    if (loggedInIndicator && !(await this.isVisible(page, loggedInIndicator))) {
      await this.capture(page, "login-not-confirmed");
      throw new Error("Login could not be confirmed. Update login selectors or log in manually.");
    }
  }

  async gotoPublishPage(page) {
    this.logger.info("Opening publish page", { url: this.config.publishUrl });
    await page.goto(this.config.publishUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);
    await this.capture(page, "publish-page");
  }

  async choosePublishType(page, noteType) {
    await this.openPublishTarget(page, noteType);
    await this.tryClickPublishTypeTab(page, noteType);

    const selector =
      noteType === "video" ? this.selectors.publish?.videoTab : this.selectors.publish?.imageTab;

    if (!selector) {
      await this.capture(page, `missing-${noteType}-tab-selector`);
      this.logger.warn("Publish type tab selector is not configured; leaving current page state as-is", {
        noteType
      });
      await this.tryOpenPublishEntry(page, noteType);
      return;
    }

    await page.locator(selector).click();
    await this.capture(page, `selected-${noteType}`);
  }

  async tryClickPublishTypeTab(page, noteType) {
    const labels = noteType === "video" ? ["上传视频", "视频"] : ["上传图文", "图文"];

    for (const label of labels) {
      if (await this.clickVisibleText(page, label)) {
        this.logger.info("Clicked publish type tab by visible text", { label });
        await page.waitForTimeout(1500);
        await this.capture(page, `clicked-type-tab-${noteType}`);
        return;
      }
    }
  }

  async openPublishTarget(page, noteType) {
    const target = noteType === "video" ? "video" : "note";
    const targetUrl = `${this.config.publishUrl}?from=menu&target=${target}`;

    if (page.url() !== targetUrl) {
      this.logger.info("Opening publish target directly", { noteType, targetUrl });
      await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(3000);
      await this.capture(page, `publish-target-${noteType}`);
    }
  }

  async tryOpenPublishEntry(page, noteType) {
    const genericFileInput = "input[type='file']";
    if ((await page.locator(genericFileInput).count()) > 0) {
      this.logger.info("File input already exists after opening publish target");
      return;
    }

    const publishEntry = page.getByText("发布笔记", { exact: false }).first();
    if (await this.isLocatorVisible(publishEntry)) {
      this.logger.info("Trying visible publish entry button");
      await publishEntry.click({ timeout: 5000 }).catch((error) => {
        this.logger.warn("Could not click publish entry automatically", { message: error.message });
      });
      await page.waitForTimeout(1500);
      await this.capture(page, "clicked-publish-entry");
    }

    const typeText = noteType === "video" ? "视频" : "图文";
    const typeEntry = page.getByRole("button", { name: new RegExp(typeText) }).first();

    if (await this.isLocatorVisible(typeEntry)) {
      this.logger.info("Trying visible publish type entry", { typeText });
      await typeEntry.click({ timeout: 5000 }).catch((error) => {
        this.logger.warn("Could not click publish type automatically", { message: error.message });
      });
      await page.waitForTimeout(1500);
      await this.capture(page, `clicked-${noteType}-entry`);
    }
  }

  async uploadMaterials(page, materialPaths) {
    const fileInput = await this.resolveFileInputSelector(page);
    if (!fileInput) {
      await this.capture(page, "manual-upload-requested");
      await waitForEnter(
        `请在当前 Chromium 页面里手动上传这张图片：\n${materialPaths.join("\n")}\n上传完成、页面出现图片预览后，回到这里按 Enter 继续填写标题和正文。`
      );
      return;
    }

    this.logger.info("Uploading materials", { count: materialPaths.length, materialPaths });
    await page.locator(fileInput).setInputFiles(materialPaths);
    await this.waitForEditorAfterUpload(page);
    await this.capture(page, "materials-uploaded");
  }

  async fillTitle(page, title) {
    if (await this.fillVisibleEditorByIndex(page, 0, title, "title")) {
      await this.capture(page, "title-filled");
      return;
    }

    const titleInput = await this.resolveTextInputSelector(page, {
      configuredSelector: this.selectors.publish?.titleInput,
      name: "publish.titleInput",
      candidates: [
        "input[placeholder*='标题']",
        "textarea[placeholder*='标题']",
        "[contenteditable='true'][placeholder*='标题']",
        "[contenteditable='true']:near(:text('标题'))"
      ],
      manualMessage: `没有自动找到标题输入框。请在当前 Chromium 页面里手动填写标题：\n${title}\n填好后回到这里按 Enter 继续。`
    });
    if (!titleInput) return;

    await page.locator(titleInput).fill(title);
    await this.capture(page, "title-filled");
  }

  async fillBody(page, body) {
    const bodyWithTags = this.appendTagsToBody(body);

    if (await this.fillVisibleEditorByIndex(page, 1, bodyWithTags, "body")) {
      await this.capture(page, "body-filled");
      return;
    }

    const bodyInput = await this.resolveTextInputSelector(page, {
      configuredSelector: this.selectors.publish?.bodyInput,
      name: "publish.bodyInput",
      candidates: [
        "textarea[placeholder*='正文']",
        "textarea[placeholder*='描述']",
        "textarea[placeholder*='内容']",
        "[contenteditable='true'][placeholder*='正文']",
        "[contenteditable='true'][placeholder*='描述']",
        "[contenteditable='true']"
      ],
      manualMessage: `没有自动找到正文输入框。请在当前 Chromium 页面里手动填写正文：\n${bodyWithTags}\n填好后回到这里按 Enter 继续。`
    });
    if (!bodyInput) return;

    await page.locator(bodyInput).fill(bodyWithTags);
    await this.capture(page, "body-filled");
  }

  async fillTopics(page, topicTags) {
    const topicInput = this.selectors.publish?.topicInput;
    if (!topicTags.length) return;

    if (!topicInput) {
      this.logger.warn("Topic selector is not configured; topics were not filled", { topicTags });
      await this.capture(page, "missing-topic-selector");
      return;
    }

    for (const tag of topicTags) {
      await page.locator(topicInput).fill(`#${tag}`);

      const suggestion = this.selectors.publish?.topicSuggestion;
      if (suggestion) {
        await page.locator(suggestion).first().click();
      } else {
        await page.keyboard.press("Enter");
      }
    }

    await this.capture(page, "topics-filled");
  }

  async clickPublish(page) {
    await this.scrollToPublishArea(page);

    if (!this.selectors.publish?.publishButton) {
      if (await this.clickPublishByRole(page)) {
        this.logger.info("Clicked publish button by role fallback");
        return;
      }

      if (await this.clickVisiblePublishButton(page)) {
        this.logger.info("Clicked publish button by visible text fallback");
        return;
      }
    }

    const publishButton = this.requireSelector("publish.publishButton", this.selectors.publish?.publishButton);
    this.logger.info("Clicking publish button after manual confirmation");

    if (publishButton === "xhs-publish-btn" && (await this.clickXhsPublishButtonHost(page))) {
      this.logger.info("Clicked xhs-publish-btn host by coordinates");
      return;
    }

    await page.locator(publishButton).last().waitFor({ state: "visible", timeout: 15000 });
    await page.locator(publishButton).last().click({ timeout: 10000 });
  }

  async waitForPublishResult(page) {
    const { successIndicator, failureIndicator } = this.selectors.publish || {};

    if (!successIndicator && !failureIndicator) {
      await this.capture(page, "publish-result-selector-missing");
      await waitForEnter("已点击发布，但未配置成功/失败选择器。请人工确认发布结果。");
      return;
    }

    const result = await Promise.race([
      successIndicator
        ? page
            .locator(successIndicator)
            .waitFor({ state: "visible", timeout: 120000 })
            .then(() => "success")
        : new Promise(() => {}),
      failureIndicator
        ? page
            .locator(failureIndicator)
            .waitFor({ state: "visible", timeout: 120000 })
            .then(() => "failed")
        : new Promise(() => {})
    ]);

    if (result === "failed") {
      throw new Error("XHS publish page reported failure");
    }
  }

  async isVisible(page, selector) {
    try {
      return await page.locator(selector).first().isVisible({ timeout: 3000 });
    } catch {
      return false;
    }
  }

  async isLocatorVisible(locator) {
    try {
      return await locator.isVisible({ timeout: 2000 });
    } catch {
      return false;
    }
  }

  async resolveFileInputSelector(page) {
    if (this.selectors.publish?.fileInput) {
      return this.selectors.publish.fileInput;
    }

    const genericFileInput = "input[type='file']";
    if ((await page.locator(genericFileInput).count()) > 0) {
      this.logger.info("Using generic file input selector", { selector: genericFileInput });
      return genericFileInput;
    }

    await this.capture(page, "file-input-not-found");
    await waitForEnter(
      "没有找到上传控件。请在当前 Chromium 页面里手动点击“发布笔记”，进入图文发布/上传图片页面；看到上传图片区域后，回到这里按 Enter 继续。"
    );

    if ((await page.locator(genericFileInput).count()) > 0) {
      this.logger.info("Using generic file input selector after manual page adjustment", {
        selector: genericFileInput
      });
      return genericFileInput;
    }

    this.logger.warn("File input still not found; switching to manual upload");
    return null;
  }

  requireSelector(name, selector) {
    if (!selector) {
      throw new Error(`Missing selector: ${name}. Fill it in selectors.local.json after checking debug screenshots.`);
    }
    return selector;
  }

  async resolveTextInputSelector(page, { configuredSelector, name, candidates, manualMessage }) {
    if (configuredSelector) {
      return configuredSelector;
    }

    for (const candidate of candidates) {
      try {
        const locator = page.locator(candidate).first();
        if ((await locator.count()) > 0 && (await this.isLocatorVisible(locator))) {
          this.logger.info("Using text input fallback selector", { name, selector: candidate });
          return candidate;
        }
      } catch {
        // Keep trying simpler fallback selectors.
      }
    }

    await this.capture(page, `${name.replace(".", "-")}-not-found`);
    await waitForEnter(manualMessage);
    return null;
  }

  async waitForEditorAfterUpload(page) {
    this.logger.info("Waiting for editor fields after upload");

    for (let index = 0; index < 40; index += 1) {
      const count = await page.evaluate(() => {
        return Array.from(document.querySelectorAll("input, textarea, [contenteditable='true']"))
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            const style = window.getComputedStyle(element);
            return (
              rect.width > 20 &&
              rect.height > 10 &&
              rect.bottom > 0 &&
              rect.right > 0 &&
              style.visibility !== "hidden" &&
              style.display !== "none"
            );
          }).length;
      });

      if (count >= 2) return;
      await page.waitForTimeout(500);
    }

    this.logger.warn("Editor fields did not appear quickly after upload; continuing with fallbacks");
  }

  async fillVisibleEditorByIndex(page, fieldIndex, text, fieldName) {
    const point = await page.evaluate((targetIndex) => {
      const isUsefulInput = (element) => {
        if (element.matches("input")) {
          const type = (element.getAttribute("type") || "text").toLowerCase();
          if (!["text", "search"].includes(type)) return false;
        }

        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        if (style.visibility === "hidden" || style.display === "none") return false;
        if (rect.width <= 40 || rect.height <= 12) return false;
        if (rect.bottom <= 0 || rect.right <= 0) return false;
        if (rect.top >= window.innerHeight || rect.left >= window.innerWidth) return false;

        const text = [
          element.getAttribute("placeholder"),
          element.getAttribute("aria-label"),
          element.textContent
        ].filter(Boolean).join(" ");
        if (/搜索|验证码|手机号|评论|说点什么/.test(text)) return false;

        return true;
      };

      const fields = Array.from(document.querySelectorAll("input, textarea, [contenteditable='true']"))
        .filter(isUsefulInput)
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            x: rect.left + Math.min(24, rect.width / 2),
            y: rect.top + Math.min(18, rect.height / 2),
            top: rect.top,
            left: rect.left
          };
        })
        .sort((left, right) => left.top - right.top || left.left - right.left);

      return fields[targetIndex] || null;
    }, fieldIndex);

    if (!point) {
      this.logger.warn("Could not find visible editor by index", { fieldName, fieldIndex });
      return false;
    }

    this.logger.info("Filling visible editor by index", { fieldName, fieldIndex, point });
    await page.mouse.click(point.x, point.y);
    await page.keyboard.press("Meta+A").catch(async () => {
      await page.keyboard.press("Control+A");
    });
    await page.keyboard.insertText(text);
    await page.waitForTimeout(500);
    return true;
  }

  appendTagsToBody(body) {
    const topicTags = this.currentTopicTags || [];
    if (!topicTags.length) return body;

    const hashtags = topicTags.map((tag) => `#${tag}`).join(" ");
    return `${body}\n\n${hashtags}`;
  }

  async clickVisiblePublishButton(page) {
    const clicked = await page.evaluate(() => {
      const publishLabels = new Set(["发布", "发布笔记"]);

      const isVisible = (element) => {
        const rect = element.getBoundingClientRect();
        const style = window.getComputedStyle(element);
        return (
          rect.width > 20 &&
          rect.height > 20 &&
          rect.bottom > 0 &&
          rect.right > 0 &&
          rect.top < window.innerHeight &&
          rect.left < window.innerWidth &&
          style.visibility !== "hidden" &&
          style.display !== "none"
        );
      };

      const elements = Array.from(document.querySelectorAll("button, [role='button'], .btn-wrapper, .btn-inner, div, span"));
      const candidates = elements
        .filter((element) => {
          const label = (element.textContent || "").trim();
          if (!publishLabels.has(label)) return false;
          if (!isVisible(element)) return false;

          const className = String(element.className || "");
          const isKnownButton = /btn-wrapper|btn-inner|publish|submit|button|btn/.test(className);
          const tagName = element.tagName.toLowerCase();
          return isKnownButton || tagName === "button" || element.getAttribute("role") === "button";
        })
        .map((element) => {
          const rect = element.getBoundingClientRect();
          const style = window.getComputedStyle(element);
          return {
            element,
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            top: rect.top,
            area: rect.width * rect.height,
            redScore: Number.parseInt(style.backgroundColor.match(/\d+/)?.[0] || "0", 10),
            labelScore: (element.textContent || "").trim() === "发布" ? 2 : 1
          };
        })
        .sort((left, right) => right.labelScore - left.labelScore || right.redScore - left.redScore || right.top - left.top || right.area - left.area);

      const target = candidates[0];
      if (!target) return null;

      const clickable = target.element.closest("button, [role='button']") || target.element;
      clickable.click();
      return { x: target.x, y: target.y };
    });

    if (clicked) return true;

    return false;
  }

  async clickPublishByRole(page) {
    const locators = [
      page.getByRole("button", { name: /^发布$/ }).last(),
      page.getByRole("button", { name: /发布笔记/ }).last(),
      page.locator(".btn-wrapper:has-text('发布笔记')").last(),
      page.locator(".btn-inner:has-text('发布笔记')").last(),
      page.locator(".btn-text", { hasText: "发布笔记" }).last(),
      page.getByText(/^发布$/).last(),
      page.getByText(/发布笔记/).last()
    ];

    for (const locator of locators) {
      try {
        if (await this.isLocatorVisible(locator)) {
          await locator.click({ timeout: 5000, force: true });
          return true;
        }
      } catch (error) {
        this.logger.warn("Publish button role fallback failed", { message: error.message });
      }
    }

    return await page.evaluate(() => {
      const publishLabels = new Set(["发布", "发布笔记"]);
      const elements = Array.from(document.querySelectorAll("button, [role='button'], .btn-wrapper, .btn-inner, div, span"));
      const candidates = elements
        .filter((element) => {
          const label = (element.textContent || "").trim();
          if (!publishLabels.has(label)) return false;

          const rect = element.getBoundingClientRect();
          const style = window.getComputedStyle(element);
          return (
            rect.width > 20 &&
            rect.height > 20 &&
            rect.bottom > 0 &&
            rect.right > 0 &&
            rect.top < window.innerHeight &&
            rect.left < window.innerWidth &&
            style.visibility !== "hidden" &&
            style.display !== "none"
          );
        })
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            element,
            area: rect.width * rect.height,
            top: rect.top,
            labelScore: (element.textContent || "").trim() === "发布" ? 2 : 1
          };
        })
        .sort((left, right) => right.labelScore - left.labelScore || right.top - left.top || right.area - left.area);

      const target = candidates[0]?.element;
      if (!target) return false;
      const clickable = target.closest("button, [role='button'], .btn-wrapper, .btn-inner") || target;
      clickable.click();
      return true;
    });
  }

  async clickXhsPublishButtonHost(page) {
    const point = await page.evaluate(() => {
      const host = document.querySelector("xhs-publish-btn");
      if (!host) return null;

      host.scrollIntoView({ block: "center", inline: "center" });
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;

      // The closed shadow DOM contains two centered 120px buttons with a 24px gap.
      // The red submit button is the right one, so its center is 72px right of host center.
      return {
        x: rect.left + rect.width / 2 + 72,
        y: rect.top + rect.height / 2
      };
    });

    if (!point) return false;

    await page.mouse.click(point.x, point.y);
    await page.waitForTimeout(1000);
    return true;
  }

  async scrollToPublishArea(page) {
    await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
      const publishHost = document.querySelector("xhs-publish-btn");
      if (publishHost) {
        publishHost.scrollIntoView({ block: "center", inline: "center" });
        return;
      }

      const publishText = Array.from(document.querySelectorAll("button, [role='button'], div, span"))
        .find((element) => ["发布", "发布笔记"].includes((element.textContent || "").trim()));
      publishText?.scrollIntoView({ block: "center", inline: "center" });
    });
    await page.waitForTimeout(500);
    await this.capture(page, "publish-button-area");
  }

  async clickVisibleText(page, text) {
    return await page.evaluate((targetText) => {
      const elements = Array.from(document.querySelectorAll("button, a, span, div, li"));
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;

      const element = elements.find((item) => {
        const label = (item.textContent || "").trim();
        if (label !== targetText) return false;

        const style = window.getComputedStyle(item);
        if (style.visibility === "hidden" || style.display === "none") return false;

        const rect = item.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 0 &&
          rect.right > 0 &&
          rect.top < viewportHeight &&
          rect.left < viewportWidth
        );
      });

      if (!element) return false;
      element.click();
      return true;
    }, text);
  }

  async capture(page, name) {
    const screenshotPath = path.join(this.logger.runDir, `${name}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    this.logger.info("Debug screenshot saved", { name, screenshotPath, url: page.url() });
    return screenshotPath;
  }
}

function isLoginPage(url) {
  return /\/login(?:[/?#]|$)/.test(url);
}

function validateNote(note) {
  if (!["image", "video"].includes(note.noteType)) {
    throw new Error(`Unsupported note_type: ${note.noteType}. Expected image or video.`);
  }

  if (!note.materialPaths.length) {
    throw new Error(`No material paths found for note: ${note.id}`);
  }

  for (const materialPath of note.materialPaths) {
    if (!fs.existsSync(materialPath)) {
      throw new Error(`Material file not found: ${materialPath}`);
    }
  }
}
