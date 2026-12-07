import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { buildRequest, rowFacets, rowPasses, type FieldDef } from "@cn/core/fieldQuery";
import { fetchXNotes, type XNote } from "@cn/core/notewriter";
import { FilterButton, FilterPills, type Facet } from "@cn/features/fieldQuery/Filters";
import { useFieldQuery } from "@cn/features/fieldQuery/useFieldQuery";
import { LoadFailed } from "@cn/features/query/LoadFailed";
import { chipVariants } from "@cn/ui/Chip";
import { cn } from "@cn/ui/cn";
import { ListHeader } from "@cn/ui/ListHeader";
import { Page } from "@cn/ui/Page";
import { PageTitle, SectionTitle } from "@cn/ui/typography";
import { ClaudeChat } from "../../components/ClaudeChat";
import { useInvestigationChat } from "../../lib/investigationChat";
import { renderAnswerMarkdown } from "../../lib/readerMarkdown";
import { X_WRITER } from "../notewriter/noteFields";
import { useNoteTallies } from "../notewriter/queries";
import { XNoteCard } from "../notewriter/XNoteCard";
import type { XTranslations } from "../notewriter/XPostCard";

/* Why our unhelpful X notes failed (GOO-912), on a page that exists only on
 * the development server. It shows the not-helpful notes of the training split
 * with the failure categories Claude gave them and the explanation an Opus
 * subagent wrote for each. It also shows every other rated note that a run of
 * the note judge (GOO-924) judged, helpful ones included, with the judge's
 * answer. build_viewer_data.py writes the data file into the
 * investigation's data folder, which the development server serves. The notes
 * themselves come from the X notewriter page's database function. */

const INVESTIGATION = "2026_12_07_note_quality_filter";
const DATA_URL = `/__scripts_jim/${INVESTIGATION}/data/failures.json`;
const SENDER = { jim: "Jim", claude: "Claude", error: "Error" } as const;

interface Category {
  id: string;
  label: string;
  description: string;
}

type Split = "train" | "val" | "test";
type Rating = "helpful" | "not_helpful";

/** Why raters found a note unhelpful. Only the unhelpful notes of the
 *  training split have one. */
interface Failure {
  /** The category of the fault most raters reacted to. */
  primary: string;
  /** The note's other faults. */
  secondary: string[];
  summary: string;
  /** The subagent's explanation, in Markdown. */
  explanation: string;
}

interface RatedNote {
  noteId: string;
  split: Split;
  /** How X rated the note in the dataset. */
  label: Rating;
  writer: string;
  failure: Failure | null;
  /** English translations of the texts that are not in English. */
  translations: XTranslations;
  /** The note judge's answer, once a run of run_judge.py judged the note. */
  judge?: JudgeAnswer;
}

type JudgeDecision = "submit" | "rewrite" | "no_note";

interface JudgeAnswer {
  decision: JudgeDecision;
  reason: string;
  /** The judge's own note, for rewrite. */
  note: string | null;
}

const JUDGE_DECISIONS: { value: JudgeDecision; label: string }[] = [
  { value: "submit", label: "Submit the note" },
  { value: "rewrite", label: "Submit a new note" },
  { value: "no_note", label: "Submit nothing" },
];
const judgeLabel = (decision: JudgeDecision) => JUDGE_DECISIONS.find((d) => d.value === decision)!.label;

interface FailureData {
  categories: Category[];
  notes: RatedNote[];
}

const SPLITS: { value: Split; label: string }[] = [
  { value: "train", label: "Training" },
  { value: "val", label: "Validation" },
  { value: "test", label: "Test" },
];
const RATINGS: { value: Rating; label: string }[] = [
  { value: "helpful", label: "Helpful" },
  { value: "not_helpful", label: "Not helpful" },
];

async function fetchFailures(): Promise<FailureData> {
  const response = await fetch(DATA_URL);
  if (!response.ok) throw new Error("The data file is missing. Run build_viewer_data.py first.");
  return response.json();
}

function failureFields(categories: Category[]): FieldDef[] {
  const options = categories.map((category) => ({ value: category.id, label: category.label, hint: category.description }));
  return [
    { id: "primary", label: "Main reason", kind: "choice", multiple: true, sortable: false, options },
    { id: "reasons", label: "Any reason", kind: "choice", multiple: true, sortable: false, options },
    X_WRITER,
    { id: "judge", label: "Judge", kind: "choice", multiple: true, sortable: false, options: JUDGE_DECISIONS },
    { id: "split", label: "Split", kind: "choice", multiple: true, sortable: false, options: SPLITS },
    { id: "label", label: "Rated", kind: "choice", multiple: true, sortable: false, options: RATINGS },
  ];
}

const fieldValues = (rated: RatedNote) => ({
  primary: rated.failure?.primary ?? null,
  reasons: rated.failure ? [rated.failure.primary, ...rated.failure.secondary] : null,
  writer: rated.writer,
  judge: rated.judge?.decision ?? null,
  split: rated.split,
  label: rated.label,
});

/** What the note judge decided, why, and the note it wrote instead. */
function JudgeFacts({ judge }: { judge: JudgeAnswer }) {
  return (
    <div className="space-y-1 rounded-control border border-line p-3">
      <p>
        <span className="font-semibold text-fg">Judge: {judgeLabel(judge.decision)}.</span> <span className="text-fg-secondary">{judge.reason}</span>
      </p>
      {judge.note && <p className="whitespace-pre-wrap text-fg [overflow-wrap:anywhere]">{judge.note}</p>}
    </div>
  );
}

/** A chat with Claude about one note. Claude reads the note's context file
 *  and explanation, as chat_prompt.md in the investigation folder tells it. */
function NoteChat({ noteId }: { noteId: string }) {
  const chat = useInvestigationChat(INVESTIGATION, noteId);
  return (
    <ClaudeChat
      lines={chat.messages.map((m) => ({ key: m.at, from: SENDER[m.from], fromClaude: m.from !== "jim", text: m.text }))}
      waiting={chat.waiting}
      onSend={chat.send}
      placeholder="Ask about this note"
    />
  );
}

/** The chat mounts only once it is opened, so the page does not read 41 chat
 *  files on load. */
function ChatToggle({ noteId }: { noteId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold text-link">Chat with Claude</summary>
      {open && (
        <div className="mt-2">
          <NoteChat noteId={noteId} />
        </div>
      )}
    </details>
  );
}

/** The note's categories, the main one first, its one-line summary, and the
 *  explanation, which opens on a click. */
function FailureFacts({ failure, categories }: { failure: Failure; categories: Map<string, Category> }) {
  const chip = (id: string, main: boolean) => (
    <span
      key={id}
      title={categories.get(id)?.description}
      className={cn(chipVariants(), main ? "border-transparent bg-negative-selected text-negative-selected-fg" : "border-line text-fg-secondary")}
    >
      {categories.get(id)?.label ?? id}
    </span>
  );
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {chip(failure.primary, true)}
        {failure.secondary.map((id) => chip(id, false))}
      </div>
      <p className="text-fg-secondary">{failure.summary}</p>
    </>
  );
}

/** Everything the investigation knows about one note, under its card. */
function NoteFacts({ rated, categories }: { rated: RatedNote; categories: Map<string, Category> }) {
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
      {rated.failure && <FailureFacts failure={rated.failure} categories={categories} />}
      {rated.judge && <JudgeFacts judge={rated.judge} />}
      {rated.failure && (
        <details>
          <summary className="cursor-pointer font-semibold text-link">Why raters found it unhelpful</summary>
          <div className="mt-2 space-y-2 text-fg-secondary [&_a]:text-link [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5">{renderAnswerMarkdown(rated.failure.explanation)}</div>
        </details>
      )}
      <ChatToggle noteId={rated.noteId} />
    </div>
  );
}

function FailureList({ data, notes }: { data: FailureData; notes: Map<string, XNote> }) {
  const fields = useMemo(() => failureFields(data.categories), [data.categories]);
  const categories = useMemo(() => new Map(data.categories.map((category) => [category.id, category])), [data.categories]);
  const [query, setQuery] = useFieldQuery({ storageKey: "cn:noteFailuresQuery", fields, displayOptions: [], defaults: { filters: [], sorts: [], display: [] } });
  const request = buildRequest(fields, query, new Date());
  const rows = data.notes.map(fieldValues);
  const facets: Record<string, Facet[]> = Object.fromEntries(
    Object.entries(rowFacets(fields, request, rows)).map(([field, values]) => [field, values.map((value) => ({ ...value, label: null }))]),
  );
  // Grouped by main reason in the order of the categories, notes without one
  // last, and newest first within each group.
  const order = (rated: RatedNote) => {
    const index = data.categories.findIndex((category) => category.id === rated.failure?.primary);
    return index === -1 ? data.categories.length : index;
  };
  const shown = data.notes
    .filter((rated) => rowPasses(request.filters, fieldValues(rated)))
    .flatMap((rated) => {
      const note = notes.get(rated.noteId);
      return note ? [{ rated, note }] : [];
    })
    .sort((a, b) => order(a.rated) - order(b.rated) || b.note.written.localeCompare(a.note.written));
  const tallies = useNoteTallies(shown.map(({ note }) => note));
  const filterProps = { fields, filters: query.filters, facets, onChange: (filters: typeof query.filters) => setQuery({ ...query, filters }) };

  return (
    <section className="max-w-feed space-y-4">
      <ListHeader title={<SectionTitle>{`${shown.length} of ${data.notes.length} notes`}</SectionTitle>} controls={<FilterButton {...filterProps} />}>
        <FilterPills {...filterProps} />
      </ListHeader>
      {shown.map(({ rated, note }) => (
        <XNoteCard key={note.noteId} note={note} tally={tallies?.get(note.twinNoteId)} translations={rated.translations}>
          <NoteFacts rated={rated} categories={categories} />
        </XNoteCard>
      ))}
    </section>
  );
}

export function NoteFailuresPage() {
  const data = useQuery({ queryKey: ["noteFailures", "data"], queryFn: fetchFailures });
  const ids = data.data?.notes.map((rated) => rated.noteId) ?? [];
  const notes = useQuery({
    queryKey: ["noteFailures", "notes", ...ids],
    queryFn: async () => new Map((await fetchXNotes(ids)).map((note) => [note.noteId, note])),
    enabled: ids.length > 0,
  });
  return (
    <Page>
      <PageTitle className="mb-8">Our rated X notes and the note judge</PageTitle>
      {data.isError ? (
        <p className="text-sm text-fg-secondary">{data.error.message}</p>
      ) : notes.isError ? (
        <LoadFailed what="The notes" onRetry={() => void notes.refetch()} />
      ) : !data.data || !notes.data ? (
        <p className="text-sm text-fg-muted">Loading…</p>
      ) : (
        <FailureList data={data.data} notes={notes.data} />
      )}
    </Page>
  );
}
