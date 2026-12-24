// One main action on a phone (V630, V816): each break puts a second action back on a page's row, or leads nowhere.
const E2E = 'e2e:tests/e2e/one-main-action-on-a-phone.spec.ts';
const PHONE = 'a phone shows one main action and the dots on Achievements, an organisation, a person and a project';
const one = (name, file, find, replace) => ({ name, breaks: [E2E], expect: PHONE, edits: [{ file, find, replace }] });

export const sabotages = [
  one(
    'phone-add-past-work-stands-beside-log',
    'src/modules/perf/screens/AchievementList.tsx',
    "className={cn(buttonVariants({ variant: 'secondary' }), 'max-sm:hidden')}",
    "className={cn(buttonVariants({ variant: 'secondary' }), 'max-sm:h-11')}",
  ),
  one(
    'phone-organisation-edit-stands-on-the-row',
    'src/modules/partners/screens/PartnerRecord.tsx',
    '<Button className="max-sm:hidden" onClick={() => setEditing(true)} data-partner-edit>',
    '<Button onClick={() => setEditing(true)} data-partner-edit>',
  ),
  one(
    'phone-person-switch-stands-on-the-row',
    'src/modules/org/screens/PersonRecord.tsx',
    '<Button className="max-sm:hidden" onClick={openSwitch} data-person-switch>',
    '<Button onClick={openSwitch} data-person-switch>',
  ),
  one(
    'phone-project-arrange-stands-beside-edit',
    'src/modules/projects/screens/ProjectScreen.tsx',
    "className={p.may_edit ? 'max-sm:hidden' : 'max-sm:h-11'}",
    'className="max-sm:h-11"',
  ),
  one(
    'phone-watch-behind-the-dots-does-nothing',
    'src/ui/FollowButton.tsx',
    'onSelect={() => void flip()}',
    'onSelect={() => undefined}',
  ),
];
