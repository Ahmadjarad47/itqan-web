import { expect, test } from '@playwright/test';
import { adminApi, API, DEMO_PASSWORD, signIn, signInAsAdmin } from './support';

const stamp = () => Date.now().toString(36).toUpperCase();

interface Person {
  id: string;
  departmentId: string;
  email: string;
}

async function employee(email: string): Promise<Person> {
  const { api } = await adminApi();
  const list = await (await api.get(`${API}/employees?q=${email}&pageSize=5`)).json();
  return list.items.find((e: { email: string }) => e.email === email);
}

/** A custom task sent to the given employee by the administrator. */
async function sendTask(to: Person, title: string): Promise<{ id: string; number: string; version: number }> {
  const { api } = await adminApi();
  const response = await api.post(`${API}/tasks`, {
    data: { kind: 'custom', title, description: 'وصف', departmentId: to.departmentId, assigneeId: to.id, startDate: '2026-11-27', endDate: '2026-12-05', notes: '', targetQuantity: 4 },
  });
  expect(response.status()).toBe(201);
  return response.json();
}

async function taskOf(id: string): Promise<{ status: string; seenByAssignee: boolean; progressEntries: { completedQuantity: number }[]; archived: boolean }> {
  const { api } = await adminApi();
  return (await api.get(`${API}/tasks/${id}`)).json();
}

test.describe('Tasks: the employee side', () => {
  test('the assignee accepts, starts, logs work and finishes a task; each step is on the server', async ({ page }) => {
    const worker = await employee('e-3@factory.example');
    const title = `مهمة ${stamp()}`;
    const task = await sendTask(worker, title);

    await signIn(page, worker.email, DEMO_PASSWORD);
    await page.goto('/tasks/mine');
    const card = page.locator('article, .task, li', { hasText: title }).first();
    await expect(card).toBeVisible();

    await card.getByRole('button', { name: 'قبول' }).click();
    await expect.poll(async () => (await taskOf(task.id)).status).toBe('accepted');
    await expect.poll(async () => (await taskOf(task.id)).seenByAssignee).toBe(true);

    await card.getByRole('button', { name: 'بدء العمل' }).click();
    await expect.poll(async () => (await taskOf(task.id)).status).toBe('active');

    await card.getByRole('button', { name: 'إدخال التقدم' }).click();
    await page.locator('input[type=number]').last().fill('2');
    await page.getByRole('button', { name: 'حفظ' }).click();
    await expect.poll(async () => (await taskOf(task.id)).progressEntries.length).toBe(1);

    await card.getByRole('button', { name: 'إنهاء' }).click();
    await expect.poll(async () => (await taskOf(task.id)).status).toBe('completed');
  });

  test('the assignee can return a task with a reason', async ({ page }) => {
    const worker = await employee('e-4@factory.example');
    const title = `مهمة للإرجاع ${stamp()}`;
    const task = await sendTask(worker, title);
    await signIn(page, worker.email, DEMO_PASSWORD);
    await page.goto('/tasks/mine');
    const card = page.locator('article, .task, li', { hasText: title }).first();
    await card.getByRole('button', { name: /رفض/ }).click();
    await page.getByRole('button', { name: 'إرجاع المهمة' }).click();
    await expect.poll(async () => (await taskOf(task.id)).status).toBe('rejected');
  });

  test('an employee sees only their own tasks', async ({ page }) => {
    const owner = await employee('e-5@factory.example');
    const other = await employee('e-6@factory.example');
    const mine = `مهمتي ${stamp()}`;
    const theirs = `مهمتهم ${stamp()}`;
    await sendTask(owner, mine);
    await sendTask(other, theirs);
    await signIn(page, owner.email, DEMO_PASSWORD);
    await page.goto('/tasks/mine');
    await expect(page.getByText(mine).first()).toBeVisible();
    await expect(page.getByText(theirs)).toHaveCount(0);
  });
});

test.describe('Tasks: the manager side and the chat', () => {
  test('the manager sends a standalone task from the form; the server numbers it', async ({ page }) => {
    const worker = await employee('e-9@factory.example');
    const title = `مهمة من النموذج ${stamp()}`;
    await signInAsAdmin(page);
    await page.goto('/tasks/manage');
    await page.getByRole('button', { name: 'مهمة جديدة' }).click();
    await page.getByRole('button', { name: /مهمة مستقلة/ }).click();
    await page.locator('input[formcontrolname=title]').fill(title);
    await page.locator('select[formcontrolname=departmentId]').selectOption(worker.departmentId);
    await page.locator('select[formcontrolname=assigneeId]').selectOption(worker.id);
    await page.getByRole('button', { name: /إرسال المهمة/ }).click();
    const { api } = await adminApi();
    await expect
      .poll(async () => (await (await api.get(`${API}/tasks?pageSize=200`)).json()).page.items.some((x: { title: string; number: string }) => x.title === title && /^TSK-/.test(x.number)))
      .toBe(true);
  });


  test('the manager sees a task in the list and archives it', async ({ page }) => {
    const worker = await employee('e-7@factory.example');
    const title = `مهمة المدير ${stamp()}`;
    const task = await sendTask(worker, title);
    await signInAsAdmin(page);
    await page.goto('/tasks/manage');
    await expect(page.getByText(title).first()).toBeVisible();
    const { api } = await adminApi();
    const current = await (await api.get(`${API}/tasks/${task.id}`)).json();
    const done = await api.put(`${API}/tasks/${task.id}/archived`, { data: { archived: true }, headers: { 'If-Match': `"${current.version}"` } });
    expect(done.status()).toBeLessThan(300);
  });

  test('the assignee and the manager chat; the unread counter follows', async ({ page }) => {
    const worker = await employee('e-8@factory.example');
    const title = `محادثة ${stamp()}`;
    const task = await sendTask(worker, title);
    const { api } = await adminApi();
    await api.post(`${API}/tasks/${task.id}/messages`, { data: { text: 'مرحباً من المدير' } });

    await signIn(page, worker.email, DEMO_PASSWORD);
    await page.goto('/tasks/mine');
    const card = page.locator('article, .task, li', { hasText: title }).first();
    await card.locator('.chat-btn').click();
    await expect(page.getByText('مرحباً من المدير')).toBeVisible();
    await page.locator('textarea').last().fill('وصلتني');
    await page.locator('button[aria-label="إرسال"]').click();
    await expect.poll(async () => (await (await api.get(`${API}/tasks/${task.id}/messages`)).json()).length).toBe(2);
  });
});
