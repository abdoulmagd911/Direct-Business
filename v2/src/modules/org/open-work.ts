/** What a person holds, as api.person_open_work answers it: the open counts, and the departments they head. */
export type OpenWork = {
  tasks: number;
  projects: number;
  action_items: number;
  sides: number;
  templates: number;
  /** The Pipeline's open cards (V363); absent until the database that counts them is in place. */
  cards?: number;
  /** The draft reports they are Responsible for (V366); absent as above. */
  reports?: number;
  /** The KPIs they are Responsible for (V595); absent as above. */
  kpis?: number;
  heads: { id: string; name_en: string; name_ar: string | null }[];
  /** The people who can open all of it (V886); absent as above, and then the database alone refuses. */
  receivers?: string[];
};

/** The people the hand-over offers: with something to hand over, only those who can open all of it (V886). */
export const handoverPeople = <T extends { id: string }>(people: T[], w: OpenWork | null): T[] => {
  const can = w?.receivers;
  return can && openWorkCount(w) > 0 ? people.filter((x) => can.includes(x.id)) : people;
};

/** Every kind the database counts, so no dialog says "nothing to hand over" of what is then refused (V463, V363). */
export const openWorkCount = (w: OpenWork | null): number =>
  w
    ? w.tasks + w.projects + w.action_items + w.sides + w.templates + (w.cards ?? 0) + (w.reports ?? 0) + (w.kpis ?? 0)
    : 0;
