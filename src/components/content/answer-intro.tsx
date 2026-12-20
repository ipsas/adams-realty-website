import { telHref } from "@/components/content/contact";
import { site } from "@/config/site";
import { cn } from "@/lib/cn";

/**
 * The top of a landing page (hub, facet, seller page, guide): its H1 and, right below it, the
 * paragraph that answers the search, with the office number as a link, then any notes.
 */
export function AnswerIntro({
  h1,
  answer,
  notes = [],
  className,
}: {
  h1: string;
  answer: string;
  notes?: readonly { id: string; text: string }[];
  /** The H1's margin. */
  className?: string;
}) {
  return (
    <>
      <h1
        className={cn(
          "max-w-4xl font-display-tight text-4xl leading-[1.05] font-normal text-ink sm:text-5xl",
          className,
        )}
      >
        {h1}
      </h1>
      <p className="mt-6 max-w-3xl text-lg leading-relaxed text-ink-soft">
        <PhoneText>{answer}</PhoneText>
      </p>
      {notes.map((note) => (
        <Note key={note.id} className="mt-5">
          {note.text}
        </Note>
      ))}
    </>
  );
}

/** A disclaimer in its own box. */
export function Note({ children, className }: { children: string; className?: string }) {
  return (
    <p
      className={cn(
        "max-w-3xl rounded-2xl bg-brass-100 p-5 text-sm leading-relaxed text-ink-soft",
        className,
      )}
    >
      {children}
    </p>
  );
}

/** Copy with the firm's phone number as a link. */
export function PhoneText({ children }: { children: string }) {
  return children.split(site.phone).flatMap((text, i) =>
    i === 0
      ? text
      : [
          <a
            key={i}
            href={telHref(site.phone)}
            data-cta-position="inline"
            className="font-medium whitespace-nowrap text-brand-700 hover:underline"
          >
            {site.phone}
          </a>,
          text,
        ],
  );
}
