import { expect, type Locator, type Page, test } from '@playwright/test';

/** Set SCREENSHOTS=<dir> to save a picture of each step, for reviewing the design. */
const shot = async (page: Page, name: string) => {
  const dir = process.env.SCREENSHOTS;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
};

/** Presses and holds a hold-to-sign button until it fires. */
const hold = async (page: Page, name: RegExp, scope: Page | Locator = page) => {
  const button = scope.getByRole('button', { name });
  await button.hover();
  await page.mouse.down();
  await page.waitForTimeout(1800);
  await page.mouse.up();
};

/** A fresh account each run: name, business, a unique email and a password. */
const signUp = async (page: Page, name: string, business: string) => {
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Business name').fill(business);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}-${Date.now()}@example.test`);
  await page.getByLabel('Password').fill('e2e-password');
  await page.getByRole('button', { name: 'Create account' }).click();
};

/**
 * The MVP demo, in a browser: sign in → First Day cards → the daily check asks to spend 640 JOD →
 * Friday rings → answer → say yes → confirm on screen → the order is placed.
 */
test('demo story', async ({ page }) => {
  await page.goto('/signin');
  await signUp(page, 'Sami', 'E2E Trading');

  // Chapter 1 as cards.
  await expect(page.getByRole('heading', { name: "Friday's First Day" })).toBeVisible();
  const card = page.getByTestId('question');
  await expect(card).toHaveAttribute('data-question', 'boss.humor');
  await shot(page, '1-first-day');
  await card.getByRole('button', { name: 'Full stand-up' }).click();
  await expect(card).not.toHaveAttribute('data-question', 'boss.humor');
  await expect(page.getByRole('progressbar', { name: 'Trust meter' })).not.toHaveAttribute(
    'aria-valuenow',
    '0',
  );

  // The owner enters what they stock: Friday has no built-in examples.
  await page.getByRole('link', { name: 'Stock' }).click();
  await page.getByRole('button', { name: 'Add item' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add item' });
  await sheet.getByLabel('Item name').fill('Shipping boxes');
  await sheet.getByRole('textbox', { name: 'Unit', exact: true }).fill('pack');
  await sheet.getByLabel('On hand').fill('4');
  await sheet.getByLabel('Reorder when below').fill('15');
  await sheet.getByLabel('Refill to').fill('44');
  await sheet.getByRole('textbox', { name: 'Supplier', exact: true }).fill('Acme Supplies');
  await sheet.getByLabel(/Price per unit/).fill('16');
  await sheet.getByLabel('Delivery (days)').fill('1');
  await sheet.getByRole('button', { name: 'Save item' }).click();
  await expect(page.getByTestId('stock-items')).toContainText('Low');
  await shot(page, '2-stock');

  // The daily check finds an item low and asks before spending.
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Run it now' }).click();
  await page.getByRole('link', { name: /Approvals/ }).click();
  const approval = page.getByTestId('approval').first();
  await expect(approval).toContainText('640');
  await expect(approval).toContainText('Shipping boxes');
  await shot(page, '3-approvals');

  // Nobody answered in the app, so Friday rings.
  const ringing = page.getByRole('alertdialog', { name: 'Incoming call' });
  await expect(ringing).toBeVisible({ timeout: 20_000 });
  await shot(page, '4-ringing');
  await ringing.getByRole('button', { name: 'Answer' }).click();

  const callDialog = page.getByRole('dialog', { name: 'Call with Friday' });
  const transcript = callDialog.getByTestId('call-transcript');
  await expect(transcript).toContainText('640');

  // A spoken yes (typed here) needs an on-screen confirm for money.
  const typeInstead = callDialog.getByRole('button', { name: 'Type instead' });
  if (await typeInstead.isVisible()) await typeInstead.click();
  await callDialog.getByLabel('Say something').fill('Yes, go ahead');
  await callDialog.getByRole('button', { name: 'Send' }).click();
  await expect(transcript).toContainText('tap Confirm');
  await shot(page, '5-confirm');
  await hold(page, /Confirm 640/, callDialog);
  await callDialog.getByRole('button', { name: 'Hang up' }).click();
  await callDialog.getByRole('button', { name: 'Close' }).click();

  // Approved, and Friday reports the order in chat.
  await page.getByRole('tab', { name: 'History' }).click();
  await expect(page.getByTestId('approval').first()).toContainText('Approved');
  await page.getByRole('link', { name: 'Chat' }).click();
  await expect(page.getByTestId('messages')).toContainText('is done', { timeout: 20_000 });
  await shot(page, '6-chat');
});

test('chat streams replies', async ({ page }) => {
  await page.goto('/signin');
  await signUp(page, 'Lina', 'Chat Cafe');
  await page.getByRole('link', { name: 'Chat' }).click();
  await page.getByLabel('Message Friday').fill('How is stock looking?');
  await page.getByRole('button', { name: 'Send' }).click();
  // A new business has no stock list, and Friday says so instead of inventing one.
  await expect(page.getByTestId('messages')).toContainText('stock list is empty');
});
