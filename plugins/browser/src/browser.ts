import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import type {
  BrowserPort,
  Logger,
  PageElement,
  PageSnapshot,
  PageTarget,
} from '@friday/adapter-kit';
import { type BrowserContext, chromium, type Locator, type Page } from 'playwright-core';

const run = promisify(execFile);

export interface BrowserOptions {
  /**
   * windows: Chrome (or Edge if Chrome isn't installed) on the Windows desktop, reached over CDP (from WSL, with mirrored networking).
   * local: a Chromium-family browser on this machine.
   */
  readonly mode: 'windows' | 'local';
  /** CDP port for windows mode. */
  readonly port: number;
  /** Browser executable. Defaults to Chrome on Windows, then Edge. */
  readonly executable?: string;
  /** Profile folder Friday's logins live in (a Windows path in windows mode). */
  readonly profileDir?: string;
  readonly headless: boolean;
  readonly logger: Logger;
}

const WINDOWS_BROWSERS = [
  '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe',
  '/mnt/c/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
const MAX_TEXT = 6000;
const MAX_ELEMENTS = 120;

/** A browser Friday drives with Playwright. One working tab, reused across tasks. */
export class PlaywrightBrowser implements BrowserPort {
  #context: Promise<BrowserContext> | null = null;
  #page: Page | null = null;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: BrowserOptions) {}

  open(url: string): Promise<PageSnapshot> {
    return this.#serial(async () => {
      const page = await this.page();
      await page.goto(normalizeUrl(url), { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await settle(page);
      return snapshotOf(page);
    });
  }

  snapshot(): Promise<PageSnapshot> {
    return this.#serial(async () => snapshotOf(await this.page()));
  }

  click(target: PageTarget): Promise<PageSnapshot> {
    return this.#serial(async () => {
      const page = await this.page();
      await locate(page, target).click({ timeout: 10_000 });
      await settle(page);
      return snapshotOf(page);
    });
  }

  type(
    target: PageTarget,
    text: string,
    options: { clear?: boolean; submit?: boolean } = {},
  ): Promise<PageSnapshot> {
    return this.#serial(async () => {
      const page = await this.page();
      const field = locate(page, target);
      await field.click({ timeout: 10_000 });
      if (options.clear !== false) {
        await page.keyboard.press('ControlOrMeta+A');
        await page.keyboard.press('Delete');
      }
      await page.keyboard.insertText(text);
      if (options.submit) await page.keyboard.press('Enter');
      await settle(page);
      return snapshotOf(page);
    });
  }

  press(key: string): Promise<PageSnapshot> {
    return this.#serial(async () => {
      const page = await this.page();
      await page.keyboard.press(key);
      await settle(page);
      return snapshotOf(page);
    });
  }

  upload(target: PageTarget, filePath: string): Promise<void> {
    return this.#serial(async () => {
      const page = await this.page();
      // Send the bytes, not the path: in windows mode the browser can't see this machine's files.
      const { readFile } = await import('node:fs/promises');
      const name = filePath.split(/[\\/]/).pop() ?? 'file';
      const buffer = await readFile(filePath);
      const mimeType = name.endsWith('.ogg') ? 'audio/ogg' : 'application/octet-stream';
      const field = locate(page, target);
      const isInput = await field
        .evaluate((el) => el instanceof HTMLInputElement && el.type === 'file')
        .catch(() => false);
      if (isInput) {
        await field.setInputFiles({ name, mimeType, buffer });
        return;
      }
      const chooser = page.waitForEvent('filechooser', { timeout: 10_000 });
      await field.click({ timeout: 10_000 });
      await (await chooser).setFiles({ name, mimeType, buffer });
    });
  }

  waitFor(target: PageTarget, timeoutMs = 15_000): Promise<boolean> {
    return this.#serial(async () => {
      const page = await this.page();
      return locate(page, target)
        .waitFor({ state: 'visible', timeout: timeoutMs })
        .then(() => true)
        .catch(() => false);
    });
  }

  exists(target: PageTarget): Promise<boolean> {
    return this.#serial(async () => (await locate(await this.page(), target).count()) > 0);
  }

  texts(target: PageTarget, limit = 20): Promise<string[]> {
    return this.#serial(async () => {
      const page = await this.page();
      const all = target.selector ? page.locator(target.selector) : locate(page, target);
      const texts = await all.allInnerTexts().catch(() => [] as string[]);
      return texts
        .map((t) => t.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(-limit);
    });
  }

  /** The working tab, opening the browser if needed. */
  async page(): Promise<Page> {
    if (this.#page && !this.#page.isClosed()) return this.#page;
    const context = await this.#ensureContext();
    this.#page = context.pages().find((p) => !p.isClosed()) ?? (await context.newPage());
    return this.#page;
  }

  async close(): Promise<void> {
    const context = await this.#context?.catch(() => null);
    this.#context = null;
    this.#page = null;
    if (this.options.mode === 'local') await context?.close().catch(() => {});
    else
      await context
        ?.browser()
        ?.close()
        .catch(() => {});
  }

  /** One action at a time: tasks share the tab. */
  #serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.#queue.then(fn, fn);
    this.#queue = next.catch(() => {});
    return next;
  }

  #ensureContext(): Promise<BrowserContext> {
    if (!this.#context) {
      this.#context = (this.options.mode === 'windows' ? this.#windows() : this.#local()).catch(
        (error) => {
          this.#context = null;
          throw error;
        },
      );
    }
    return this.#context;
  }

  async #local(): Promise<BrowserContext> {
    const context = await chromium.launchPersistentContext(
      this.options.profileDir ?? `${process.env.HOME ?? '.'}/.friday/browser`,
      {
        headless: this.options.headless,
        ...(this.options.executable ? { executablePath: this.options.executable } : {}),
        viewport: null,
      },
    );
    context.on('close', () => {
      this.#context = null;
      this.#page = null;
    });
    return context;
  }

  async #windows(): Promise<BrowserContext> {
    const endpoint = `http://127.0.0.1:${this.options.port}`;
    if (!(await reachable(endpoint))) {
      const exe = this.options.executable ?? WINDOWS_BROWSERS.find((p) => existsSync(p));
      if (!exe || !existsSync(exe))
        throw new Error(`No browser found${exe ? ` at ${exe}` : ': install Google Chrome'}`);
      const profile = this.options.profileDir ?? (await windowsProfileDir(exe));
      this.options.logger.info('Starting the browser', { exe, profile });
      spawn(
        exe,
        [
          `--remote-debugging-port=${this.options.port}`,
          `--user-data-dir=${profile}`,
          '--no-first-run',
          '--no-default-browser-check',
          ...(this.options.headless ? ['--headless=new'] : []),
          'about:blank',
        ],
        { detached: true, stdio: 'ignore' },
      ).unref();
      const deadline = Date.now() + 20_000;
      while (!(await reachable(endpoint))) {
        if (Date.now() > deadline)
          throw new Error(`The browser didn't open its debugging port ${this.options.port}`);
        await new Promise((r) => setTimeout(r, 400));
      }
    }
    const browser = await chromium.connectOverCDP(endpoint);
    browser.on('disconnected', () => {
      this.#context = null;
      this.#page = null;
    });
    return browser.contexts()[0] ?? (await browser.newContext());
  }
}

async function reachable(endpoint: string): Promise<boolean> {
  try {
    const r = await fetch(`${endpoint}/json/version`, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

/** Friday's own profile, one per browser (Chrome and Edge can't share one). */
async function windowsProfileDir(exe: string): Promise<string> {
  const { stdout } = await run('cmd.exe', ['/c', 'echo %LOCALAPPDATA%'], { cwd: '/mnt/c' });
  return `${stdout.trim()}\\Friday\\${/msedge/i.test(exe) ? 'browser' : 'chrome'}`;
}

export function normalizeUrl(url: string): string {
  const u = url.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  return `https://${u}`;
}

/** Waits briefly for the page to calm down after an action. */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(600);
}

/** Finds the target: a snapshot ref, a CSS selector, or the visible text or label. */
export function locate(page: Page, target: PageTarget): Locator {
  if (target.ref) return page.locator(`[data-friday-ref="${target.ref.replace(/"/g, '')}"]`);
  if (target.selector) return page.locator(target.selector).first();
  if (target.text) {
    const name = target.text;
    return page
      .getByRole('button', { name })
      .or(page.getByRole('link', { name }))
      .or(page.getByRole('textbox', { name }))
      .or(page.getByLabel(name))
      .or(page.getByPlaceholder(name))
      .or(page.getByText(name))
      .first();
  }
  throw new Error('Say what to act on: a ref from the page, or its visible text');
}

/** The page as Friday reads it: its text, and the things on it that can be clicked or typed in. */
export async function snapshotOf(page: Page): Promise<PageSnapshot> {
  const data = await page
    .evaluate(
      ({ maxText, maxElements }) => {
        const selector =
          'a[href], button, input:not([type=hidden]), textarea, select, [role=button], [role=link], [role=textbox], [role=checkbox], [role=tab], [role=menuitem], [role=option], [role=listitem][tabindex], [contenteditable=true], [contenteditable=""]';
        const visible = (el: Element) => {
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return false;
          const s = getComputedStyle(el);
          return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
        };
        const roleOf = (el: Element) => {
          const explicit = el.getAttribute('role');
          if (explicit) return explicit;
          const tag = el.tagName.toLowerCase();
          if (tag === 'a') return 'link';
          if (tag === 'select') return 'combobox';
          if (tag === 'textarea' || el.getAttribute('contenteditable') !== null) return 'textbox';
          if (tag === 'input') {
            const t = (el as HTMLInputElement).type;
            if (t === 'checkbox' || t === 'radio') return t;
            if (t === 'submit' || t === 'button') return 'button';
            return 'textbox';
          }
          return tag;
        };
        const labelOf = (el: Element) => {
          const e = el as HTMLInputElement;
          const text =
            el.getAttribute('aria-label') ||
            el.getAttribute('title') ||
            (el as HTMLElement).textContent ||
            e.placeholder ||
            (e.labels?.[0]?.textContent ?? '') ||
            // Only buttons show their value: a typed password or card number must never leak.
            (e.type === 'submit' || e.type === 'button' ? e.value : '') ||
            el.getAttribute('name') ||
            '';
          return text.replace(/\s+/g, ' ').trim().slice(0, 80);
        };
        const elements: { ref: string; role: string; label: string }[] = [];
        let n = 0;
        for (const el of Array.from(document.querySelectorAll(selector))) {
          if (elements.length >= maxElements) break;
          if (!visible(el)) continue;
          const label = labelOf(el);
          const role = roleOf(el);
          if (!label && role !== 'textbox') continue;
          const ref = `e${++n}`;
          el.setAttribute('data-friday-ref', ref);
          elements.push({ ref, role, label });
        }
        // biome-ignore lint/performance/useDomNodeTextContent: only the visible text, not scripts and styles
        const text = (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n').trim();
        return { text: text.slice(0, maxText), elements };
      },
      { maxText: MAX_TEXT, maxElements: MAX_ELEMENTS },
    )
    .catch(() => ({ text: '', elements: [] as PageElement[] }));
  return { url: page.url(), title: await page.title().catch(() => ''), ...data };
}
