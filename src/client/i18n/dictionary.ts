import { approval as enApproval } from "./en/approval";
import { budget as enBudget } from "./en/budget";
import { common as enCommon } from "./en/common";
import { documents as enDocuments } from "./en/documents";
import { labels as enLabels } from "./en/labels";
import type { Lang } from "./lang";
import { approval } from "./tr/approval";
import { budget } from "./tr/budget";
import { common } from "./tr/common";
import { documents } from "./tr/documents";
import { labels } from "./tr/labels";

/** TR is the shape; each EN namespace is typed `typeof` its TR twin, so key parity is a tsc fact. */
export const tr = { common, documents, budget, approval, labels };
export type Dictionary = typeof tr;
const en: Dictionary = {
  common: enCommon,
  documents: enDocuments,
  budget: enBudget,
  approval: enApproval,
  labels: enLabels,
};

export const DICTIONARIES: Record<Lang, Dictionary> = { tr, en };
