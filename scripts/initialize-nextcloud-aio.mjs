import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const baseUrl = process.env.AIO_BASE_URL ?? 'https://127.0.0.1:18280';
const credentialsPath = process.env.NEXTCLOUD_CREDENTIALS_OUTPUT;
if (!credentialsPath) throw new Error('NEXTCLOUD_CREDENTIALS_OUTPUT is required');

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ ignoreHTTPSErrors: true });
const setupPage = await context.newPage();
setupPage.setDefaultTimeout(30_000);

try {
  await setupPage.goto(`${baseUrl}/setup`, { waitUntil: 'domcontentloaded' });
  const aioPassphrase = (await setupPage.locator('#initial-password').innerText()).trim();
  if (!aioPassphrase) throw new Error('AIO passphrase was not rendered');

  const loginPagePromise = context.waitForEvent('page');
  await setupPage.getByRole('link', { name: /Open Nextcloud AIO login/ }).click();
  const page = await loginPagePromise;
  await page.waitForLoadState('domcontentloaded');
  await page.locator('#master-password').fill(aioPassphrase);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL('**/containers', { timeout: 30_000 });

  if (await page.locator('#domain').count()) {
    await page.locator('#domain').fill('workspace.rekov.co');
    const domainSave = page.waitForResponse((response) =>
      response.url().endsWith('/api/configuration') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Submit domain' }).click();
    const domainResponse = await domainSave;
    if (domainResponse.status() !== 201) throw new Error('AIO rejected the workspace domain');
  }

  let selectedOffice = null;
  for (const selector of ['#office-eurooffice', '#office-collabora', '#office-onlyoffice']) {
    if (await page.locator(selector).count()) {
      selectedOffice = page.locator(selector);
      break;
    }
  }
  if (selectedOffice && !(await selectedOffice.isChecked())) {
    const officeId = (await selectedOffice.getAttribute('id'));
    const officeCard = page.locator(`label[for="${officeId}"]`);
    if (await officeCard.count()) await officeCard.click();
    else await selectedOffice.evaluate((input) => input.click());
    if (!(await selectedOffice.isChecked())) throw new Error('Nextcloud Office could not be selected');
  }

  const optionalForm = page.locator('#options-form');
  if (await optionalForm.count()) {
    for (const selector of [
      '#clamav', '#fulltextsearch', '#imaginary', '#talk', '#talk-recording',
      '#docker-socket-proxy', '#harp', '#whiteboard',
    ]) {
      const option = page.locator(selector);
      if (await option.count() && await option.isChecked()) await option.uncheck();
    }
    const optionsSave = page.waitForResponse((response) =>
      response.url().endsWith('/api/configuration') && response.request().method() === 'POST');
    await optionalForm.locator('input[type="submit"]').click();
    const optionsResponse = await optionsSave;
    if (optionsResponse.status() !== 201) throw new Error('AIO rejected the container selections');
  }

  if (await page.locator('#timezone').count()) {
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#timezone').fill('America/Bogota');
    const timezoneSave = page.waitForResponse((response) =>
      response.url().endsWith('/api/configuration') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Submit timezone' }).click();
    const timezoneResponse = await timezoneSave;
    if (timezoneResponse.status() !== 201) throw new Error('AIO rejected the Bogotá timezone');
  }

  const startButton = page.getByRole('button', { name: /Download and start containers|Start containers/ }).first();
  if (await startButton.count()) {
    await startButton.click();
  }

  await page.locator('#initial-nextcloud-password').waitFor({ state: 'visible', timeout: 50 * 60 * 1000 });
  const nextcloudPassword = (await page.locator('#initial-nextcloud-password').innerText()).trim();
  if (!nextcloudPassword) throw new Error('Nextcloud initial password was not rendered');

  const credentials = [
    'AIO passphrase: ' + aioPassphrase,
    'Nextcloud URL: https://workspace.rekov.co',
    'Nextcloud username: admin',
    'Nextcloud initial password: ' + nextcloudPassword,
    'Timezone: America/Bogota',
  ].join('\n') + '\n';
  writeFileSync(credentialsPath, credentials, { mode: 0o600 });
  console.log('Nextcloud AIO setup finished; credentials were written to a protected host file.');
} finally {
  await browser.close();
}
