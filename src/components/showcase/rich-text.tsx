import { Fragment } from "react";

/**
 * A line of showcase copy: `**key phrase**` in bold (lib/work.ts, 11-16), and `{email}` as a mailto link to the demo
 * inbox when the item has one.
 */
export function RichText({
  text,
  email,
  linkClassName,
}: {
  text: string;
  email?: string;
  linkClassName?: string;
}) {
  return text.split(/(\{email\})/).map((part, i) =>
    part === "{email}" && email ? (
      <a key={i} href={`mailto:${email}`} className={linkClassName}>
        {email}
      </a>
    ) : (
      <Fragment key={i}>
        {part
          .split(/\*\*(.+?)\*\*/)
          .map((bit, j) => (j % 2 === 1 ? <b key={j}>{bit}</b> : bit))}
      </Fragment>
    ),
  );
}
