import { approval as enApproval } from "./en/approval";
import { budget as enBudget } from "./en/budget";
import { common as enCommon } from "./en/common";
import { desk as enDesk } from "./en/desk";
import { documents as enDocuments } from "./en/documents";
import { keys as enKeys } from "./en/keys";
import { labels as enLabels } from "./en/labels";
import type { Lang } from "./lang";
import { approval } from "./tr/approval";
import { budget } from "./tr/budget";
import { common } from "./tr/common";
import { desk } from "./tr/desk";
import { documents } from "./tr/documents";
import { keys } from "./tr/keys";
import { labels } from "./tr/labels";

/** TR is the shape; each EN namespace is typed `typeof` its TR twin, so key parity is a tsc fact. */
export const tr = { common, documents, desk, keys, budget, approval, labels };
export type Dictionary = typeof tr;
const en: Dictionary = {
  common: enCommon,
  documents: enDocuments,
  desk: enDesk,
  keys: enKeys,
  budget: enBudget,
  approval: enApproval,
  labels: enLabels,
};

export const DICTIONARIES: Record<Lang, Dictionary> = { tr, en };
