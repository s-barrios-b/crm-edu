import { type ReactNode } from "react";
import { Link } from "react-router";

type ActivityLogNoteProps = {
  header: ReactNode;
  text: string;
  link: string | false;
};

export function ActivityLogNote({ header, text, link }: ActivityLogNoteProps) {
  if (!text) {
    return null;
  }

  const plainText = text.replace(/\s+/g, " ").trim();

  const textElement = (
    <p className="text-sm line-clamp-3 overflow-hidden break-words [overflow-wrap:anywhere]">
      {plainText}
    </p>
  );

  return (
    <div className="p-0 min-w-0">
      <div className="flex flex-col space-y-2 w-full min-w-0">
        <div className="flex flex-row space-x-1 items-center w-full min-w-0">
          {header}
        </div>
        <div className="min-w-0 max-w-full [&_p]:my-auto">
          {link !== false ? (
            <Link
              to={link}
              className="hover:bg-muted rounded transition-colors"
            >
              {textElement}
            </Link>
          ) : (
            textElement
          )}
        </div>
      </div>
    </div>
  );
}
