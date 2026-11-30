import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium } from 'playwright';

const base = (process.env.TONEVAULT_TEST_BASE || 'http://127.0.0.1:31918').replace(/\/$/, '');
const productId = process.env.TONEVAULT_TINKER_PRODUCT_ID;
const secondProductId = process.env.TONEVAULT_TINKER_SECOND_PRODUCT_ID;
assert.ok(secondProductId && secondProductId !== productId, 'Set TONEVAULT_TINKER_SECOND_PRODUCT_ID to a different authorized listing for the two-guitar Back check.');
assert.ok(productId, 'Set TONEVAULT_TINKER_PRODUCT_ID to an authorized test listing with at least two units. This test saves one order for each of the two listings.');
const evidenceDir = resolve(process.env.TONEVAULT_TINKER_EVIDENCE || 'docs/evidence/finals-checkout');
await mkdir(evidenceDir, { recursive: true });
const browser = await chromium.launch(process.env.TONEVAULT_BROWSER_EXECUTABLE ? { executablePath: process.env.TONEVAULT_BROWSER_EXECUTABLE } : {});
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
const page = await context.newPage();
page.setDefaultTimeout(15000);
const results = { base, recordedAt: new Date().toISOString(), cases: [], requests: [] };
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => { if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) errors.push(message.text()); });
let submissions = 0;
page.on('request', request => { if (request.url() === base + '/api/orders' && request.method() === 'POST') submissions++; });
const productUrl = base + '/api/products/' + productId;
const testCustomer = { full_name: 'Finals Demo Buyer', email: 'finals@example.invalid', phone: '09000000000', address: '123 Demo Street, Pasig, 1600, Philippines' };
async function getProduct() {
  const response = await context.request.get(productUrl);
  assert.equal(response.status(), 200);
  const body = await response.json();
  return body.data;
}
async function refuse(payload, expectedStatus) {
  const response = await context.request.post(base + '/api/orders', { data: payload });
  const body = await response.json();
  assert.equal(response.status(), expectedStatus, JSON.stringify(body));
  assert.equal(body.ok, false);
  assert.ok(body.error?.length > 0);
  assert.ok(!JSON.stringify(body).includes('P0001'));
  return { status: response.status(), error: body.error };
}
try {
  const initial = await getProduct();
  assert.ok(initial.stock >= 2 && initial.status === 'available', 'Use an authorized test listing with at least two units to prove that double Confirm saves one order.');
  const payload = { product_id: productId, quantity: 1, verification_option: 'remote', customer: testCustomer, payment_method: 'simulated_gcash', payment_confirmed: true };
  for (const quantity of [0, -1, 'abc', 999999999]) {
    const refused = await refuse({ ...payload, quantity }, quantity === 999999999 ? 409 : 400);
    results.requests.push({ case: 'invalid quantity', quantity, ...refused });
  }
  const refusal = await refuse({ ...payload, quantity: initial.stock + 1 }, 409);
  assert.equal((await getProduct()).stock, initial.stock);
  results.cases.push({ name: 'Refused over-stock request', ...refusal, stockUnchanged: true });
  await page.goto(base + '/checkout');
  await page.getByRole('heading', { name: 'Your selection is empty', exact: true }).waitFor();
  results.cases.push({ name: 'Empty cart', passed: true });
  await page.goto(base + '/products/not-a-uuid');
  await page.getByRole('heading', { name: 'Instrument not found', exact: true }).waitFor();
  await page.goto(base + '/products/' + productId);
  await page.getByRole('button', { name: 'Add to cart', exact: true }).click();
  results.cases.push({ name: 'Direct valid and invalid product URLs', passed: true });
  await page.goto(base + '/cart');
  const quantityInput = page.getByRole('spinbutton');
  for (const value of ['0', '-1', '999999999']) {
    await quantityInput.fill(value);
    await quantityInput.blur();
    await page.getByText(`Enter a whole number from 1 to ${initial.stock}.`, { exact: true }).waitFor();
    assert.equal(await quantityInput.inputValue(), '1');
  }
  // Number inputs normalize unsupported letters to an empty value, which must also be rejected.
  await quantityInput.fill('');
  await quantityInput.press('a');
  await quantityInput.blur();
  await page.getByText(`Enter a whole number from 1 to ${initial.stock}.`, { exact: true }).waitFor();
  assert.equal(await quantityInput.inputValue(), '1');
  results.cases.push({ name: 'Invalid quantities in cart and API', passed: true });
  await page.goto(base + '/products/' + secondProductId);
  await page.getByRole('button', { name: 'Add to cart', exact: true }).click();
  await page.goto(base + '/cart');
  assert.equal(await page.getByRole('spinbutton').count(), 2);
  await page.getByRole('link', { name: 'Continue to checkout', exact: true }).click();
  await page.getByLabel('Email address', { exact: true }).fill(testCustomer.email);
  await page.getByLabel('Full name', { exact: true }).fill(testCustomer.full_name);
  await page.getByLabel('Phone number', { exact: true }).fill(testCustomer.phone);
  await page.getByRole('button', { name: 'Add shipping details', exact: true }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  assert.equal(await page.getByLabel('Email address', { exact: true }).inputValue(), testCustomer.email);
  await page.goBack();
  await page.getByRole('heading', { name: 'Your cart', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Continue to checkout', exact: true }).click();
  await page.getByLabel('Email address', { exact: true }).fill(testCustomer.email);
  await page.getByLabel('Full name', { exact: true }).fill(testCustomer.full_name);
  await page.getByLabel('Phone number', { exact: true }).fill(testCustomer.phone);
  await page.getByRole('button', { name: 'Add shipping details', exact: true }).click();
  results.cases.push({ name: 'Checkout Back and browser Back', passed: true, note: 'Step Back retains contact. Browser Back returns to cart; checkout can be restarted.' });
  await page.getByLabel('Street address', { exact: true }).fill('123 Demo Street');
  await page.getByLabel('City', { exact: true }).fill('Pasig');
  await page.getByLabel('Postal code', { exact: true }).fill('1600');
  await page.getByRole('button', { name: 'Choose payment', exact: true }).click();
  await page.getByRole('radio', { name: 'GCash · simulated', exact: true }).check();
  await page.getByLabel('I understand that no payment will be taken.').check();
  await page.getByRole('button', { name: 'Review selection', exact: true }).click();
  await page.getByRole('combobox', { name: 'Additional verification service', exact: true }).click();
  await page.getByRole('option', { name: 'Remote verification', exact: true }).click();
  const confirm = page.getByRole('button', { name: 'Place simulated order', exact: true });
  const expectedTotal = Number(initial.price) + 2800;
  await page.getByLabel('Checkout summary', { exact: true }).getByText(new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 }).format(expectedTotal), { exact: true }).waitFor();
  let releaseNavigation;
  const navigationGate = new Promise(resolve => { releaseNavigation = resolve; });
  let navigationStarted;
  const navigationPending = new Promise(resolve => { navigationStarted = resolve; });
  await page.route('**/confirmation/**', async route => {
    navigationStarted();
    await navigationGate;
    await route.continue();
  });
  let releaseOrderResponse;
  const orderResponseGate = new Promise(resolve => { releaseOrderResponse = resolve; });
  let orderRequestStarted;
  const orderRequestPending = new Promise(resolve => { orderRequestStarted = resolve; });
  await page.route(base + '/api/orders', async route => {
    orderRequestStarted();
    await orderResponseGate;
    await route.continue();
  }, { times: 1 });
  const posted = page.waitForResponse(response => response.url() === base + '/api/orders' && response.request().method() === 'POST');
  posted.catch(() => {}); // The awaited promise below still checks the response; preserve earlier assertion failures.
  // Two pointer clicks in the same double-click gesture exercise the submitting ref and disabled button.
  await confirm.click({ clickCount: 2 });
  await orderRequestPending;
  await page.getByRole('link', { name: '← Back to cart', exact: true }).click();
  await page.getByRole('heading', { name: 'Your cart', exact: true }).waitFor();
  await page.goBack();
  await page.getByRole('heading', { name: 'One last look', exact: true }).waitFor();
  // A new quote confirms that the cached checkout has resumed its effects.
  await page.getByLabel('Checkout summary', { exact: true }).getByText(new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 }).format(expectedTotal), { exact: true }).waitFor();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const savingButton = page.getByRole('button', { name: 'Saving order…', exact: true });
  await savingButton.waitFor();
  assert.equal(await savingButton.isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Place simulated order', exact: true }).count(), 0);
  assert.equal(submissions, 1);
  results.cases.push({ name: 'Leave and return while order request is pending', passed: true, confirmDisabled: true, orderPosts: submissions });
  releaseOrderResponse();
  const response = await posted;
  const saved = await response.json();
  assert.equal(response.status(), 201, JSON.stringify(saved));
  const order = saved.data.order;
  assert.equal(order.buyer_id, null);
  assert.equal(order.quantity, 1);
  assert.equal(order.total_amount, expectedTotal);
  assert.equal(order.verification_fee, 2800);
  assert.equal(order.escrow_status, 'pending');
  await navigationPending;
  assert.equal(await page.getByRole('button', { name: 'Place simulated order', exact: true }).count(), 0);
  releaseNavigation();
  await page.getByRole('heading', { name: 'Your saved order', exact: true }).waitFor();
  assert.equal(submissions, 1);
  assert.equal((await getProduct()).stock, initial.stock - 1);
  results.cases.push({ name: 'Rapid double Confirm', passed: true, orderPosts: submissions, stockDecrement: 1 });
  results.requests.push({ case: 'Save guest order', status: response.status(), order });
  await page.goBack();
  await page.getByRole('heading', { name: 'One last look', exact: true }).waitFor();
  const nextConfirm = page.getByRole('button', { name: 'Place simulated order', exact: true });
  await nextConfirm.waitFor();
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll('button')].find(node => node.textContent === 'Place simulated order');
    return button && !button.disabled;
  });
  assert.equal(await nextConfirm.isEnabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Saving order…', exact: true }).count(), 0);
  const second = await context.request.get(base + '/api/products/' + secondProductId);
  assert.equal(second.status(), 200);
  const secondProduct = (await second.json()).data;
  assert.ok((await page.getByLabel('Checkout summary', { exact: true }).innerText()).includes(secondProduct.model));
  assert.equal(submissions, 1);
  const secondPosted = page.waitForResponse(response => response.url() === base + '/api/orders' && response.request().method() === 'POST');
  await nextConfirm.click();
  const secondResponse = await secondPosted;
  const secondSaved = await secondResponse.json();
  assert.equal(secondResponse.status(), 201, JSON.stringify(secondSaved));
  assert.equal(secondSaved.data.order.product_id, secondProductId);
  assert.equal(secondSaved.data.order.total_amount, Number(secondProduct.price) + 2800);
  await page.getByRole('heading', { name: 'Your saved order', exact: true }).waitFor();
  assert.equal(submissions, 2);
  results.cases.push({ name: 'Browser Back after purchase with two guitars', passed: true, remainingProductId: secondProductId, confirmEnabled: true, secondOrderStatus: secondResponse.status(), totalOrderPosts: submissions });
  await page.goto(base + '/confirmation/' + order.id);
  await page.getByRole('heading', { name: 'Your saved order', exact: true }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'Your saved order', exact: true }).waitFor();
  const fresh = await context.newPage();
  await fresh.goto(base + '/confirmation/' + order.id);
  await fresh.getByRole('heading', { name: 'Your saved order', exact: true }).waitFor();
  assert.ok((await fresh.locator('main').innerText()).includes(order.id));
  results.cases.push({ name: 'Confirmation refresh and fresh authorized tab', passed: true });
  await fresh.screenshot({ path: join(evidenceDir, 'confirmation-phone.png'), fullPage: true });
  await fresh.close();
  await page.goto(base + '/browse?query=no-match-finals');
  await page.getByText('No instruments match these filters.', { exact: true }).waitFor();
  results.cases.push({ name: 'No-match search', passed: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
  results.consoleErrors = errors;
  results.passed = true;
  // The private cookie state is for local restart verification only and is never committed as evidence.
  if (process.env.TONEVAULT_PRIVATE_STORAGE) await context.storageState({ path: process.env.TONEVAULT_PRIVATE_STORAGE });
} finally {
  await writeFile(join(evidenceDir, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  await browser.close();
}
console.log('PASS checkout, stock, pricing, refusal and all seven tinker groups');
