import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@cn/ui/Button";
import { Textarea } from "@cn/ui/Field";
import { renderAnswerMarkdown } from "../lib/readerMarkdown";

/** One message of a chat, with the name of whoever wrote it. */
export interface ChatLine {
  key: string;
  from: string;
  fromClaude: boolean;
  text: string;
}

/** A chat with Claude: the messages so far, a note while Claude works on an
 *  answer, and a box to send the next message. Claude's answers are Markdown.
 *  The review page and the development pages each keep the messages their
 *  own way and hand them in. */
export function ClaudeChat({ lines, waiting, onSend, placeholder, title, hint }: {
  lines: ChatLine[];
  waiting: boolean;
  onSend: (text: string) => Promise<unknown>;
  placeholder: string;
  /** Left out where the control that opens the chat already names it. */
  title?: string;
  hint?: ReactNode;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    try {
      await onSend(text.trim());
      setText("");
      setError(null);
    } catch (failure) {
      setError(failure as Error);
    } finally {
      setSending(false);
    }
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-3 border-t border-line pt-4 text-sm">
      {(title || hint) && (
        <div>
          {title && <h3 className="font-semibold text-fg">{title}</h3>}
          {hint && <p className="text-xs text-fg-muted">{hint}</p>}
        </div>
      )}
      {lines.map((line) =>
        line.fromClaude ? (
          <div key={line.key} className="space-y-2 text-fg-secondary [&_a]:text-link [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5">
            <p className="font-medium">{line.from}:</p>
            {renderAnswerMarkdown(line.text)}
          </div>
        ) : (
          <p key={line.key}>
            <span className="font-medium">{line.from}:</span> {line.text}
          </p>
        ),
      )}
      {waiting && <p className="text-fg-muted">Claude is working on it.</p>}
      <Textarea className="w-full" rows={2} placeholder={placeholder} value={text} onChange={(event) => setText(event.currentTarget.value)} />
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={sending || !text.trim()}>
          Send
        </Button>
        {error && (
          <span role="alert" className="text-sm text-negative">
            {error.message}
          </span>
        )}
      </div>
    </form>
  );
}
