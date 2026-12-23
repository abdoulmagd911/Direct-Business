/**
 * The tier box's "None" (Landing 66, F-06). A side's tier is optional, so the box offers "None" as a choice of its own:
 * without it a tier once chosen could never be taken off. The value is one no tier's key can be (a key is letters,
 * digits and underscores), and it never leaves the form: the save sends an empty tier, which the database clears.
 */
export const NO_TIER = '(none)';
