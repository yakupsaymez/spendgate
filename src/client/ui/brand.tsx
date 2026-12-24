import { useI18n } from "../i18n/provider";

/** The product name in the old top bar, until every screen has moved to Savak (ADR-0025). */
export const Brand = () => <span className="brand">{useI18n().t.common.appName}</span>;
