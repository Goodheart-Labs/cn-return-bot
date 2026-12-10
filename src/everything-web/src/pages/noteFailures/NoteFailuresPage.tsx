import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useMemo, useState } from "react";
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
 * answer. For each helpful training note the judge rejected, it shows why,
 * in categories Claude gave after an Opus subagent explained each rejection.
 * It marks the notes picked as few-shot examples for the judge's second
 * prompt, and shows every version of the judge's prompt in full. build_viewer_data.py writes the data file into the
 * investigation's data folder, which the development server serves. The notes
 * themselves come from the X notewriter page's database function. */

const INVESTIGATION = "2026_12_07_note_quality_filter";
const DATA_DIR = `/__scripts_jim/${INVESTIGATION}/data`;
const DATA_URL = `${DATA_DIR}/failures.json`;
const promptUrl = (run: string) => `${DATA_DIR}/judge/${run}/prompt.md`;
const writerInputUrl = (noteId: string) => `${DATA_DIR}/judge_inputs/${noteId}.md`;
const SENDER = { jim: "Jim", claude: "Claude", error: "Error" } as const;

interface Category {
  id: string;
  label: string;
  description: string;
}

type Split = "train" | "val" | "test";
type Rating = "helpful" | "not_helpful";

/** Why something went wrong with a note, in categories: why raters found
 *  an unhelpful training note unhelpful, or why the judge rejected a helpful
 *  training note. */
interface Failure {
  /** The category of the main reason. */
  primary: string;
  /** The other reasons. */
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
  /** Why the judge's first version rejected this helpful note. */
  judgeMiss: Failure | null;
  /** Why the note was picked as a few-shot example of the second judge, if it was. */
  fewShot: string | null;
  /** English translations of the texts that are not in English. */
  translations: XTranslations;
  /** The answer of each run of run_judge.py that judged the note, by run name. */
  judges: Record<string, JudgeAnswer>;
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
  /** The judge runs on the page, oldest first, such as v1 and v2. */
  judgeRuns: string[];
  promptVersions: { run: string; summary: string }[];
  categories: Category[];
  judgeMissCategories: Category[];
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
const FEW_SHOT = [
  { value: "picked", label: "Picked" },
  { value: "not_picked", label: "Not picked" },
];

async function fetchData<T>(url: string, parse: (response: Response) => Promise<T>): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} is missing. Run the investigation's scripts first.`);
  return parse(response);
}

const asOptions = (categories: Category[]) => categories.map((category) => ({ value: category.id, label: category.label, hint: category.description }));

function failureFields(data: FailureData): FieldDef[] {
  const options = asOptions(data.categories);
  return [
    { id: "primary", label: "Why unhelpful, main reason", kind: "choice", multiple: true, sortable: false, options },
    { id: "reasons", label: "Why unhelpful, any reason", kind: "choice", multiple: true, sortable: false, options },
    { id: "judgeMiss", label: "Why the judge rejected it", kind: "choice", multiple: true, sortable: false, options: asOptions(data.judgeMissCategories) },
    { id: "fewShot", label: "Few-shot example", kind: "choice", multiple: true, sortable: false, options: FEW_SHOT },
    X_WRITER,
    ...data.judgeRuns.map((run): FieldDef => ({ id: judgeField(run), label: `Judge ${run}`, kind: "choice", multiple: true, sortable: false, options: JUDGE_DECISIONS })),
    { id: "split", label: "Split", kind: "choice", multiple: true, sortable: false, options: SPLITS },
    { id: "label", label: "Rated", kind: "choice", multiple: true, sortable: false, options: RATINGS },
  ];
}

const judgeField = (run: string) => `judge_${run}`;

const allReasons = (failure: Failure | null) => (failure ? [failure.primary, ...failure.secondary] : null);

const fieldValues = (rated: RatedNote) => ({
  ...Object.fromEntries(Object.entries(rated.judges).map(([run, answer]) => [judgeField(run), answer.decision])),
  primary: rated.failure?.primary ?? null,
  reasons: allReasons(rated.failure),
  judgeMiss: allReasons(rated.judgeMiss),
  fewShot: rated.fewShot ? "picked" : "not_picked",
  writer: rated.writer,
  split: rated.split,
  label: rated.label,
});

/** What the note judge decided, why, and the note it wrote instead. */
function JudgeFacts({ run, judge }: { run: string; judge: JudgeAnswer }) {
  return (
    <div className="space-y-1 rounded-control border border-line p-3">
      <p>
        <span className="font-semibold text-fg">Judge {run}: {judgeLabel(judge.decision)}.</span> <span className="text-fg-secondary">{judge.reason}</span>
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

/** The chat mounts only once it is opened, so the page does not read every
 *  chat file on load. */
function ChatToggle({ noteId }: { noteId: string }) {
  return <Disclosure title="Chat with Claude">{() => <div className="mt-2"><NoteChat noteId={noteId} /></div>}</Disclosure>;
}

/** The categories, the main one first, and the one-line summary. */
function FailureFacts({ title, failure, categories }: { title: string; failure: Failure; categories: Map<string, Category> }) {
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
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-semibold text-fg">{title}:</span>
        {chip(failure.primary, true)}
        {failure.secondary.map((id) => chip(id, false))}
      </div>
      <p className="text-fg-secondary">{failure.summary}</p>
    </>
  );
}

/** A text file of the investigation's data folder, fetched once it is opened. */
function LazyText({ url }: { url: string }) {
  const text = useQuery({ queryKey: ["noteFailures", "text", url], queryFn: () => fetchData(url, (response) => response.text()) });
  if (text.isError) return <p className="text-fg-secondary">{text.error.message}</p>;
  if (!text.data) return <p className="text-fg-muted">Loading…</p>;
  return <pre className="mt-2 max-h-[40rem] overflow-auto whitespace-pre-wrap rounded-control border border-line p-3 font-sans text-fg-secondary [overflow-wrap:anywhere]">{text.data}</pre>;
}

/** Every version of the judge's prompt, each opening in full with its examples. */
function JudgePrompts({ versions }: { versions: FailureData["promptVersions"] }) {
  return (
    <div className="space-y-1">
      <SectionTitle>Judge prompts</SectionTitle>
      {versions.map(({ run, summary }) => (
        <Disclosure key={run} title={`${run}: ${summary}`}>{() => <LazyText url={promptUrl(run)} />}</Disclosure>
      ))}
    </div>
  );
}

/** A section that opens on a click and renders its content only once open. */
function Disclosure({ title, children }: { title: string; children: () => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold text-link">{title}</summary>
      {open && children()}
    </details>
  );
}

function Explanation({ title, markdown }: { title: string; markdown: string }) {
  return (
    <Disclosure title={title}>
      {() => <div className="mt-2 space-y-2 text-fg-secondary [&_a]:text-link [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5">{renderAnswerMarkdown(markdown)}</div>}
    </Disclosure>
  );
}

/** Everything the investigation knows about one note, under its card. */
function NoteFacts({ rated, data }: { rated: RatedNote; data: Categories }) {
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3 text-sm">
      {rated.fewShot && (
        <p className="rounded-control border border-line p-3">
          <span className="font-semibold text-fg">Few-shot example.</span> <span className="text-fg-secondary">{rated.fewShot}</span>
        </p>
      )}
      {rated.failure && <FailureFacts title="Why unhelpful" failure={rated.failure} categories={data.failure} />}
      {rated.judgeMiss && <FailureFacts title="Why the judge rejected it" failure={rated.judgeMiss} categories={data.judgeMiss} />}
      {Object.entries(rated.judges).map(([run, judge]) => <JudgeFacts key={run} run={run} judge={judge} />)}
      {rated.failure && <Explanation title="Why raters found it unhelpful" markdown={rated.failure.explanation} />}
      {rated.judgeMiss && <Explanation title="Why the judge rejected it" markdown={rated.judgeMiss.explanation} />}
      <Disclosure title="What the second judge reads">{() => <LazyText url={writerInputUrl(rated.noteId)} />}</Disclosure>
      <ChatToggle noteId={rated.noteId} />
    </div>
  );
}

interface Categories {
  failure: Map<string, Category>;
  judgeMiss: Map<string, Category>;
}

const byId = (categories: Category[]) => new Map(categories.map((category) => [category.id, category]));

/** How often each judge run made each decision, for each split and rating it
 *  judged. A click on a cell filters the list to those notes. */
function JudgeResults({ data, onPick }: { data: FailureData; onPick: (run: string, split: Split, label: Rating, decision: JudgeDecision) => void }) {
  const groups = data.judgeRuns.flatMap((run) =>
    SPLITS.flatMap((split) =>
      RATINGS.map((rating) => ({ run, split, rating, notes: data.notes.filter((rated) => rated.judges[run] && rated.split === split.value && rated.label === rating.value) })),
    ),
  ).filter((group) => group.notes.length > 0);
  return (
    <div className="space-y-2">
      <SectionTitle>What each judge decided</SectionTitle>
      <table className="w-full text-left text-sm">
        <thead className="text-fg-muted">
          <tr>
            <th className="py-1 pr-3 font-normal">Judge</th><th className="py-1 pr-3 font-normal">Notes</th>
            {JUDGE_DECISIONS.map((decision) => <th key={decision.value} className="py-1 pr-3 font-normal">{decision.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {groups.map(({ run, split, rating, notes }) => (
            <tr key={`${run}-${split.value}-${rating.value}`} className="border-t border-line">
              <td className="py-1.5 pr-3 font-semibold text-fg">{run}</td>
              <td className="py-1.5 pr-3">{`${split.label}, ${rating.label.toLowerCase()} (${notes.length})`}</td>
              {JUDGE_DECISIONS.map((decision) => (
                <td key={decision.value} className="cursor-pointer py-1.5 pr-3 tabular-nums hover:bg-surface-hover" onClick={() => onPick(run, split.value, rating.value, decision.value)}>
                  {notes.filter((rated) => rated.judges[run]!.decision === decision.value).length}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One table of categories with how many of the listed notes have each as
 *  their main reason and as any reason. A click on a row filters the list to it. */
function CategoryTable({ title, categories, failures, onPick }: {
  title: string;
  categories: Category[];
  failures: Failure[];
  onPick: (id: string) => void;
}) {
  const count = (test: (failure: Failure) => boolean) => failures.filter(test).length;
  return (
    <div className="space-y-2">
      <SectionTitle>{`${title} (${failures.length} notes)`}</SectionTitle>
      <table className="w-full text-left text-sm">
        <thead className="text-fg-muted">
          <tr><th className="py-1 pr-3 font-normal">Category</th><th className="py-1 pr-3 font-normal">Main reason</th><th className="py-1 font-normal">Any reason</th></tr>
        </thead>
        <tbody>
          {categories.map((category) => (
            <tr key={category.id} className="cursor-pointer border-t border-line align-top hover:bg-surface-hover" onClick={() => onPick(category.id)}>
              <td className="py-1.5 pr-3"><span className="font-semibold text-fg">{category.label}</span> <span className="text-fg-secondary">{category.description}</span></td>
              <td className="py-1.5 pr-3 tabular-nums">{count((failure) => failure.primary === category.id)}</td>
              <td className="py-1.5 tabular-nums">{count((failure) => allReasons(failure)!.includes(category.id))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FailureList({ data, notes }: { data: FailureData; notes: Map<string, XNote> }) {
  const fields = useMemo(() => failureFields(data), [data]);
  const categories = useMemo(() => ({ failure: byId(data.categories), judgeMiss: byId(data.judgeMissCategories) }), [data]);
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

  const showOnly = (field: string) => (id: string) => setQuery({ ...query, filters: [{ field, values: [id] }] });
  const pickedCount = data.notes.filter((rated) => rated.fewShot).length;

  return (
    <section className="max-w-feed space-y-4">
      <div className="space-y-6 text-sm">
        <JudgeResults
          data={data}
          onPick={(run, split, label, decision) => setQuery({ ...query, filters: [{ field: judgeField(run), values: [decision] }, { field: "split", values: [split] }, { field: "label", values: [label] }] })}
        />
        <CategoryTable title="Why raters found our training notes unhelpful" categories={data.categories} failures={data.notes.flatMap((rated) => rated.failure ?? [])} onPick={showOnly("primary")} />
        <CategoryTable title="Why the judge rejected helpful training notes" categories={data.judgeMissCategories} failures={data.notes.flatMap((rated) => rated.judgeMiss ?? [])} onPick={showOnly("judgeMiss")} />
        <div className="space-y-1">
          <button type="button" className="font-semibold text-link" onClick={() => showOnly("fewShot")("picked")}>{`Show the ${pickedCount} few-shot examples`}</button>
        </div>
        <JudgePrompts versions={data.promptVersions} />
      </div>
      <ListHeader title={<SectionTitle>{`${shown.length} of ${data.notes.length} notes`}</SectionTitle>} controls={<FilterButton {...filterProps} />}>
        <FilterPills {...filterProps} />
      </ListHeader>
      {shown.map(({ rated, note }) => (
        <XNoteCard key={note.noteId} note={note} tally={tallies?.get(note.twinNoteId)} translations={rated.translations}>
          <NoteFacts rated={rated} data={categories} />
        </XNoteCard>
      ))}
    </section>
  );
}

export function NoteFailuresPage() {
  const data = useQuery({ queryKey: ["noteFailures", "data"], queryFn: () => fetchData<FailureData>(DATA_URL, (response) => response.json()) });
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
