// What api.pipeline_screen and api.pipeline_card answer (V700–V704).
export type Meaning =
  | 'open'
  | 'identified'
  | 'preparing'
  | 'submitted'
  | 'clarifying'
  | 'awarded'
  | 'signed'
  | 'handed_over'
  | 'onboarded'
  | 'won'
  | 'lost'
  | 'cancelled';

export type Named = { name_en: string; name_ar: string };
export type Choice = Named & { key: string };
export type Stage = Named & {
  id: string;
  key: string;
  meaning: Meaning;
  shown: boolean;
  optional: boolean;
  version: number;
  /** How many live cards stand here, whoever sees them. */
  cards: number;
};
export type FieldKind = 'text' | 'number' | 'date' | 'person' | 'list' | 'link';
export type FieldOption = { key: string; en: string; ar: string };
export type BoardField = Named & {
  id: string;
  key: string;
  kind: FieldKind;
  built_in: boolean;
  options: FieldOption[];
  /** On the card in its column; the card's own panel shows every field. */
  shown: boolean;
  version: number;
};
export type Board = Named & {
  id: string;
  key: string;
  base: 'deal' | 'tender' | 'partnership';
  entity: 'deal' | 'tender' | 'opportunity';
  prefix: string;
  version: number;
  funnel_count: boolean;
  funnel_value: boolean;
  funnel_conversion: boolean;
  /** The number field that is a card's value. */
  value_field: string;
  won_stage_id: string | null;
  stages: Stage[];
  fields: BoardField[];
};
export type Card = {
  id: string;
  number: string;
  title: string;
  partner_id: string;
  partner_en: string;
  partner_ar: string | null;
  owner_id: string;
  created_by?: string;
  stage_id: string;
  stage: string;
  meaning: Meaning;
  /** The furthest stage a lost card came to; for any other card, its stage. */
  reached: string | null;
  source: string | null;
  value_sar: number | null;
  awarded_value_sar?: number | null;
  due: string | null;
  next_step: string | null;
  etimad_ref?: string | null;
  tender_no?: string | null;
  ticket_ref?: string | null;
  side?: 'client' | 'supplier_partner';
  field_values: Record<string, string> | null;
  level: 'none' | 'view' | 'own' | 'full';
  version: number;
};
export type CardTask = {
  id: string;
  number: string;
  title: string;
  owner_id: string | null;
  due_on: string | null;
  status_en: string;
  status_ar: string;
  meaning: string;
};
export type CardDetail = Card & { board: string; tasks: CardTask[] };
export type Screen = {
  boards: (Named & { key: string; base: Board['base'] })[];
  board: Board;
  cards: Card[];
  sources: Choice[];
  lost_reasons: Choice[];
  types: (Choice & { side: 'client' | 'supplier_partner' })[];
  large_sar: number | null;
  can: { add: boolean; edit_board: boolean; assign: boolean };
};
