/**
 * Landing 76 — the Pipeline with its funnel (boards 27 to 32; V700 to V704). An admin reads a board: its funnel, its
 * views and filters; adds a card, changes it, moves it by its menu, by dragging and from its form, and loses one with
 * its reason; changes the board by clicks (a stage added, renamed, hidden, a list field added and used), and a board
 * made and taken away; a member sees the cards they are on and no Edit stages; on a phone one stage shows at a time, everything is
 * reached by touch and nothing scrolls sideways. Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-76-e2e.mjs.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { boardFor, cardsOn, hydrated, partner, teamFor } from './support/pipeline';
import { makePerson, signIn, sql, type TestPerson } from './support/stack';

const column = (page: Page, key: string) => page.locator(`[data-board-column="${key}"]`);
const step = (page: Page, key: string) => page.locator(`[data-funnel-step="${key}"]`);
const cardNamed = (page: Page, title: string) =>
  page.locator('[data-card]').filter({ has: page.getByRole('button', { name: title, exact: true }) });
const sheet = (page: Page, name: string) => page.locator(`[data-side-sheet="${name}"]`);
const choose = async (page: Page, trigger: Locator, option: string | RegExp) => {
  await trigger.click();
  await page.getByRole('option', { name: option }).click();
};

type World = { admin: TestPerson; board: string; org: string; orgId: string; tag: string };
/** An admin signed in, a board of their own with seven cards: 3 in Lead, 2 in Contacted, 1 in Proposal, 1 in Won. */
async function world(page: Page): Promise<World> {
  const admin = await makePerson({ admin: true });
  await teamFor(admin);
  const tag = admin.id.slice(0, 8);
  await signIn(page, admin.email, '/my-day');
  await hydrated(page);
  const org = `Made-up Partner ${tag}`;
  const orgId = await partner(page.context(), org);
  const board = await boardFor(page.context(), tag);
  await cardsOn(page.context(), board, [
    { title: 'Staff travel', value: 100_000, partner: orgId, due: 0 },
    { title: 'Sales meeting', value: 200_000, partner: orgId, due: 90 },
    { title: 'School trip', partner: orgId },
    { title: 'Yearly deal', stage: 'contacted', value: 500_000, partner: orgId, due: -3 },
    { title: 'Team flights', stage: 'contacted', value: 50_000, partner: orgId },
    { title: 'Renewal', stage: 'proposal', value: 610_000, partner: orgId, due: 120 },
    { title: 'Hotel block', stage: 'won', value: 280_000, partner: orgId, due: 100 },
  ]);
  return { admin, board, org, orgId, tag };
}

test('a board on a PC: the funnel, the views and filters, and a card added, changed, moved and lost', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const w = await world(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/pipeline?board=${w.board}`);
  await hydrated(page);
  await expect(page.locator('h1')).toHaveText(`Made-up deals ${w.tag}`);
  await expect(page.locator('[data-board-total]')).toHaveText('7 cards · 1,740,000 SAR');

  // ------------------------------------------------------------------ the funnel: 7, 4, 2, 1, 1 came this far
  await expect(step(page, 'lead')).toHaveAttribute('data-count', '3');
  await expect(step(page, 'lead')).toHaveAttribute('data-reached', '7');
  await expect(step(page, 'contacted')).toHaveAttribute('data-reached', '4');
  await expect(page.locator('[data-funnel-next="lead"]')).toContainText('57%');
  await expect(page.locator('[data-funnel-won]')).toHaveText('Lead to Won 14%');
  await expect(page.locator('[data-funnel-open]')).toHaveText('Open value 1,460,000 SAR');
  await expect(page.locator('[data-funnel-step="lost"]'), 'Lost is no step of the funnel').toHaveCount(0);

  // ------------------------------------------------------------------ the views and the filters; the address keeps them
  await page.locator('[data-view="large"]').click();
  await expect(page.locator('[data-card]')).toHaveCount(2);
  await expect(page).toHaveURL(/view=large/);
  await page.reload();
  await hydrated(page);
  await expect(page.locator('[data-card]'), 'a reload opens the same view').toHaveCount(2);
  await page.locator('[data-view="all"]').click();
  await page.locator('[data-filter="due"]').click();
  await page.getByRole('menuitemradio', { name: 'Overdue' }).click();
  await expect(page.locator('[data-card]')).toHaveCount(1);
  await expect(step(page, 'contacted'), 'the funnel follows the filter').toHaveAttribute('data-count', '1');
  await page.locator('[data-clear-filters]').click();
  await expect(page.locator('[data-card]')).toHaveCount(7);

  // ------------------------------------------------------------------ adding a card at a stage
  await page.locator('[data-add-card="contacted"]').click();
  const form = sheet(page, 'card');
  await form.locator('[data-card-save]').click();
  await expect(form.getByRole('alert').first(), 'what is missing is said at its box').toHaveText('This is needed');
  await form.getByLabel('Title').fill('New office');
  await form.locator('[data-partner-search]').fill(w.org);
  await form.locator(`[data-partner-hit="${w.orgId}"]`).click();
  await form.getByLabel('Value (SAR)').fill('75,000');
  await choose(page, form.getByLabel('Source'), 'Referral');
  await expect(form.locator('[data-stage="contacted"]')).toHaveAttribute('aria-pressed', 'true');
  await form.locator('[data-card-save]').click();
  await expect(form).toHaveCount(0);
  await expect(column(page, 'contacted')).toHaveAttribute('data-count', '3');
  await expect(cardNamed(page, 'New office')).toContainText('75,000 SAR');

  // ------------------------------------------------------------------ opening one: its fields, its stage, a task
  await cardNamed(page, 'New office').locator('[data-open-card]').click();
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Value (SAR)')).toHaveValue('75,000');
  await form.getByLabel('Next step').fill('Send the made-up offer');
  await form.locator('[data-stage="proposal"]').click();
  await expect(form.locator('[data-stage="proposal"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(form.getByLabel('Next step'), 'a move keeps what is being written').toHaveValue(
    'Send the made-up offer',
  );
  await form.locator('[data-add-task]').click();
  await form.getByLabel('What needs doing').fill('Made-up: write the offer');
  await form.locator('[data-save-task]').click();
  await expect(form.locator('[data-card-tasks] li')).toContainText('Made-up: write the offer');
  await form.locator('[data-card-save]').click();
  await expect(form).toHaveCount(0);
  await expect(column(page, 'proposal')).toHaveAttribute('data-count', '2');
  const [row] = await sql<{ next_step: string }>(
    `select d.next_step from pipeline.deal d join pipeline.board b on b.id = d.board_id where b.key = $1 and d.title = 'New office'`,
    [w.board],
  );
  expect(row!.next_step).toBe('Send the made-up offer');

  // ------------------------------------------------------------------ dragging one forward
  const from = (await cardNamed(page, 'Sales meeting').boundingBox())!;
  const to = (await column(page, 'negotiation').boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 60);
  await page.mouse.down();
  await page.mouse.move(from.x + 80, from.y + 70, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 10 });
  await page.mouse.up();
  await expect(column(page, 'negotiation').locator('[data-card]')).toHaveCount(1);
  await expect(form, 'the drag did not open the card').toHaveCount(0);

  // ------------------------------------------------------------------ back asks why; Lost asks its reason
  await cardNamed(page, 'Sales meeting').locator('[data-card-menu]').click();
  await page.locator('[data-move-stage="lead"]').click();
  const ask = page.locator('[data-move-dialog]');
  await page.locator('[data-move-save]').click();
  await expect(ask.getByRole('alert')).toHaveText('This is needed');
  await ask.getByLabel('Reason').fill('Made up: they asked to wait');
  await page.locator('[data-move-save]').click();
  await expect(ask).toHaveCount(0);
  await expect(column(page, 'negotiation')).toHaveAttribute('data-count', '0');

  await cardNamed(page, 'Renewal').locator('[data-card-menu]').click();
  await page.locator('[data-move-stage="lost"]').click();
  await choose(page, ask.getByLabel('Why it was lost'), /price/i);
  await page.locator('[data-move-save]').click();
  await expect(cardNamed(page, 'Renewal'), 'the Lost column starts hidden').toHaveCount(0);
  await expect(step(page, 'proposal'), 'a lost card still counts for the stages it went through').toHaveAttribute(
    'data-reached',
    '3',
  );
  await page.locator('[data-hidden-cards]').click();
  await expect(column(page, 'lost').locator('[data-card]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(column(page, 'proposal').locator('[data-card]'), 'one Undo brings it back').toHaveCount(2);
});

test('an admin changes a board by clicks: a stage added, renamed and hidden, a list field added and used; a board made and taken away', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const w = await world(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/pipeline?board=${w.board}`);
  await hydrated(page);
  await page.locator('[data-edit-stages]').click();
  const edit = sheet(page, 'board');
  const stages = edit.locator('[data-edit-rows="stage"]');
  const row = (name: string) => stages.locator(`[data-row-name="${name}"]`);
  await expect(row('Lead').locator('[data-held]'), 'a stage with cards cannot be removed').toHaveCount(1);
  await expect(row('Negotiation').getByRole('button', { name: /Remove/ }), 'an empty one can').toHaveCount(1);

  await edit.locator('[data-add-stage]').click();
  await edit.locator('[data-board-save]').click();
  await expect(edit.getByRole('alert').first()).toHaveText('Write a name');
  await row('').getByRole('textbox').fill('On hold');
  await row('On hold')
    .getByRole('button', { name: /^Move On hold up/ })
    .click();
  await row('Proposal').getByRole('textbox').fill('Offer sent');
  await row('Negotiation').getByRole('switch').click();
  await edit.locator('[data-new-field]').click();
  await page.locator('[data-field-kind="list"]').click();
  const fields = edit.locator('[data-edit-rows="field"]');
  await fields.locator('[data-row-name=""]').getByRole('textbox').first().fill('Trip kind');
  await fields.getByRole('button', { name: 'Add choice' }).click();
  await fields.getByRole('textbox', { name: 'Choice 1' }).fill('Flights');
  await edit.locator('[data-board-save]').click();
  await expect(edit).toHaveCount(0);
  await expect(page.locator('[data-board-column] h2 > span:first-child')).toHaveText([
    'Lead',
    'Contacted',
    'Offer sent',
    'On hold',
    'Won',
  ]);

  // the new field stands on the card once it is filled in
  await cardNamed(page, 'Staff travel').locator('[data-open-card]').click();
  await choose(page, sheet(page, 'card').getByLabel('Trip kind'), 'Flights');
  await sheet(page, 'card').locator('[data-card-save]').click();
  await expect(cardNamed(page, 'Staff travel')).toContainText('Trip kind Flights');

  // a second board, by its name and letters alone, and taken away again
  await choose(page, page.locator('[data-pipeline-banner]').getByRole('combobox'), '+ New board');
  const box = page.getByRole('dialog', { name: 'New board' });
  await box.getByLabel('Name in English').fill(`Made-up groups ${w.tag}`);
  await box.getByLabel('Card numbers start with').fill('grp');
  await box.locator('[data-new-board-save], button[data-new-board-save]').click();
  await expect(page.locator('h1')).toHaveText(`Made-up groups ${w.tag}`);
  await expect(page.locator('[data-board-column]')).toHaveCount(5);
  await page.locator('[data-edit-stages]').click();
  await edit.locator('[data-remove-board]').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove board' }).click();
  await expect(page.locator('h1')).not.toHaveText(`Made-up groups ${w.tag}`);
});

test('a member sees the cards they are on, and no Edit stages', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const w = await world(page);
  const member = await makePerson();
  await sql(
    `insert into core.person_page_level (person_id, page_key, level, reason, created_by)
     values ($1, 'pipeline', 'own', 'Made up: on the pipeline', $1)`,
    [member.id],
  );
  await teamFor(member);
  await cardsOn(page.context(), w.board, [{ title: 'Theirs', value: 10, partner: w.orgId, owner: member.id }]);
  const ctx = await browser.newContext();
  const theirs = await ctx.newPage();
  await signIn(theirs, member.email, `/pipeline?board=${w.board}`);
  await hydrated(theirs);
  await expect(theirs.locator('[data-card]')).toHaveCount(1);
  await expect(theirs.locator('[data-board-total]')).toHaveText('1 card · 10 SAR');
  await expect(theirs.locator('[data-edit-stages]')).toHaveCount(0);
  await expect(theirs.locator('[data-add]')).toBeVisible();
  await ctx.close();
});

test('on a phone: one stage at a time, Move to on the card, Edit board by touch, nothing sideways', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const w = await world(page);
  await page.setViewportSize(PHONE);
  await page.goto(`/pipeline?board=${w.board}`);
  await hydrated(page);
  const shown = page.locator('[data-board-column]:visible');
  await expect(shown).toHaveCount(1);
  await expect(shown).toHaveAttribute('data-board-column', 'lead');
  await page.locator('[data-phone-stage="contacted"]').click();
  await expect(shown).toHaveAttribute('data-board-column', 'contacted');
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  const small = await page
    .locator('[data-pipeline] button:visible')
    .evaluateAll((els) =>
      els.map((e) => [e.textContent, Math.round(e.getBoundingClientRect().height)]).filter((x) => Number(x[1]) < 44),
    );
  expect(small, 'every button is 44 px tall').toEqual([]);

  await cardNamed(page, 'Team flights').locator('[data-move-to]').click();
  await page.locator('[data-move-stage="proposal"]').click();
  await expect(page.locator('[data-phone-stage="proposal"]')).toContainText('2');
  await page.locator('[data-edit-stages-phone]').click();
  const edit = sheet(page, 'board');
  await expect(edit).toBeVisible();
  // the form slides in: it is measured once it stands still
  await expect
    .poll(
      () =>
        edit.evaluate((e) =>
          Math.round(Math.max(...[e, ...e.querySelectorAll('*')].map((x) => x.getBoundingClientRect().right))),
        ),
      { message: 'the whole screen, and nothing past its edge' },
    )
    .toBe(PHONE.width);
  await edit.getByRole('button', { name: 'Cancel' }).click();
  await page.locator('[data-add-card]:visible').click();
  await expect(sheet(page, 'card')).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});
