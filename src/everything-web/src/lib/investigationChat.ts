import { useQuery, useQueryClient } from "@tanstack/react-query";

/* The page side of the development server's chat with Claude
 * (investigationChat.ts next to vite.config.ts). The chat is a file in the
 * investigation's data folder, which this hook reads again every few seconds
 * while Claude is working on an answer. */

export interface ChatMessage {
  at: string;
  /** "error" is the server's note that Claude could not answer. */
  from: "jim" | "claude" | "error";
  text: string;
}

export interface ChatFile {
  /** The Claude session a new message continues. */
  sessionId: string | null;
  messages: ChatMessage[];
}

const ANSWER_POLL_MS = 3000;

async function fetchChat(investigation: string, id: string): Promise<ChatMessage[]> {
  const response = await fetch(`/__scripts_jim/${investigation}/data/chats/${id}.json`);
  if (response.status === 404) return [];
  if (!response.ok) throw new Error("The chat could not be read.");
  return ((await response.json()) as ChatFile).messages;
}

/** The chat about `id` in the investigation folder `investigation`. */
export function useInvestigationChat(investigation: string, id: string) {
  const client = useQueryClient();
  const queryKey = ["investigationChat", investigation, id];
  const chat = useQuery({
    queryKey,
    queryFn: () => fetchChat(investigation, id),
    refetchInterval: (query) => (query.state.data?.at(-1)?.from === "jim" ? ANSWER_POLL_MS : false),
  });
  const messages = chat.data ?? [];
  const send = async (text: string) => {
    const response = await fetch(`/__scripts_jim_chat/${investigation}/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    if (!response.ok) throw new Error((await response.text()) || "The message could not be sent.");
    await client.invalidateQueries({ queryKey });
  };
  return { messages, waiting: messages.at(-1)?.from === "jim", send };
}
