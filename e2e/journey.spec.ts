// End-to-end: the main journey through the real pages of the production build.
// admin setup -> accounts -> supplier submits with a reason -> item manager approves -> procurement sees the
// re-costed product and the reason -> audit trail records it. Plus: a supplier cannot read another supplier's data.
import { expect, test, type Page } from '@playwright/test'

test.describe.configure({ mode: 'serial' })
const TEMP = 'Temp-pass-2026x'

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  // Wait until the app has left the login page, so the next goto does not cut the sign-in short.
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
}
async function firstPassword(page: Page, email: string, newPw: string) {
  await signIn(page, email, TEMP)
  await expect(page.getByText('Please choose your own password')).toBeVisible()
  await page.getByLabel('Current password').fill(TEMP)
  await page.getByLabel('New password', { exact: true }).fill(newPw)
  await page.getByLabel('Repeat new password').fill(newPw)
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Password changed.')).toBeVisible()
}

test('main journey', async ({ page, request }) => {
  // 1. first administrator (no default password)
  await page.goto('/setup?token=e2e-setup-token-0123456789')
  await page.getByLabel('Your name').fill('Aina Admin')
  await page.getByLabel('Email').fill('admin@randicor.test')
  await page.getByLabel('Password', { exact: true }).fill('Admin-pass-2026')
  await page.getByLabel('Repeat password').fill('Admin-pass-2026')
  await page.getByRole('button', { name: 'Create administrator' }).click()
  await expect(page.getByText('Administrator created')).toBeVisible()

  // 2. admin creates accounts
  await signIn(page, 'admin@randicor.test', 'Admin-pass-2026')
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible()
  const accounts: [string, string, string, string?][] = [['Kilat Sales', 'sales@kilat.test', 'Supplier', 'KILAT MANUFACTURING SDN BHD (100007)'],
    ['Harmoni Sales', 'sales@harmoni.test', 'Supplier', 'HARMONI INDUSTRIAL SDN BHD (100006)'], ['Ivan Item', 'items@randicor.test', 'Item manager'], ['Priya Procure', 'proc@randicor.test', 'Procurement']]
  for (const [name, email, role, supplier] of accounts) {
    await page.getByLabel('Name', { exact: true }).fill(name)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Role').selectOption({ label: role })
    if (supplier) await page.getByLabel('Supplier', { exact: true }).selectOption({ label: supplier })
    await page.getByLabel('Temporary password').fill(TEMP)
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page.getByText(`Account ${email} created`)).toBeVisible()
  }
  await page.getByRole('button', { name: 'Sign out' }).click()

  // 3. supplier submits a price with a reason (validated in the page first)
  await firstPassword(page, 'sales@kilat.test', 'Kilat-pass-2026')
  await page.goto('/supplier')
  await page.getByLabel('Item').selectOption('100009')
  await expect(page.getByText('Current price: MYR 13.88')).toBeVisible()
  await page.getByRole('button', { name: 'Submit for approval' }).click()
  await expect(page.getByText('Enter a price above 0')).toBeVisible()
  await page.getByLabel('New price').fill('14.50')
  const eff = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10)
  await page.getByLabel('Effective date').fill(eff)
  await page.getByLabel('Reason for the change (required)').fill('Stainless steel 304 coil price up 8% since November')
  await page.getByRole('button', { name: 'Submit for approval' }).click()
  await expect(page.getByText('Submitted as S1')).toBeVisible()
  await page.getByRole('link', { name: 'My submissions' }).click()
  await expect(page.getByRole('cell', { name: 'pending' })).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()

  // 4. another supplier cannot see it, even by calling the API directly (PR-7)
  await firstPassword(page, 'sales@harmoni.test', 'Harmoni-pass-2026')
  const r = await page.request.get('/api/submissions')
  expect((await r.json()).submissions).toHaveLength(0)
  expect((await page.request.post('/api/submissions/1/decision', { data: { decision: 'approve', reasonChecked: true } })).status()).toBe(403)
  expect((await request.get('/api/submissions')).status()).toBe(401)
  await page.getByRole('button', { name: 'Sign out' }).click()

  // 5. item manager approves after checking the reason
  await firstPassword(page, 'items@randicor.test', 'Items-pass-2026')
  await page.goto('/manager')
  await expect(page.getByText('Stainless steel 304 coil price up 8% since November')).toBeVisible()
  await page.getByLabel("I checked the supplier's reason (required to approve)").check()
  await page.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.getByText('S1 approved.')).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()

  // 6. procurement sees the re-costed product, the reason and its source
  await firstPassword(page, 'proc@randicor.test', 'Proc-pass-2026x')
  await page.goto('/procurement')
  await page.getByLabel('Product').selectOption('200001')
  await page.getByLabel('Prices in force on').fill(eff)
  await page.getByLabel('Prices in force on').dispatchEvent('change')
  await expect(page.getByText('61.7555 MYR')).toBeVisible()
  await expect(page.getByText('Yes', { exact: true })).toBeVisible()          // re-costing reproduces SAP
  await page.getByRole('button', { name: 'Explain the change (AI)' }).click()
  await expect(page.getByText('Answer (rule-based, without AI)')).toBeVisible()  // no key in e2e -> fallback
  await expect(page.getByText('“Stainless steel 304 coil price up 8% since November”')).toBeVisible()
  await expect(page.getByText(/KILAT MANUFACTURING SDN BHD · MYR 13.88\/1 → MYR 14.5\/1/)).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()

  // 7. audit trail
  await signIn(page, 'admin@randicor.test', 'Admin-pass-2026')
  await page.goto('/admin/audit')
  await expect(page.getByText(/Integrity check passed/)).toBeVisible()
  await expect(page.getByRole('cell', { name: 'submission.approve' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'price.change' })).toBeVisible()
})
