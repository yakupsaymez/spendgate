import type { ElementType, ReactNode } from "react";

type Space = 1 | 2 | 3 | 4 | 5 | 6 | 7;
type Props = { children: ReactNode; gap?: Space; as?: ElementType; className?: string };

const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");

/** Layout primitives own every gap ; components never set their own outer spacing. */
export function Stack({ children, gap = 4, as: Tag = "div", className }: Props) {
  return <Tag className={cx("stack", `gap-${gap}`, className)}>{children}</Tag>;
}

export function Cluster({ children, gap = 3, as: Tag = "div", className }: Props) {
  return <Tag className={cx("cluster", `gap-${gap}`, className)}>{children}</Tag>;
}
