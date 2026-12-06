import { useState } from "react";

import { SparkIcon } from "../components/Icon";
import { api } from "../lib/bridge";
import type { AskReply, Snapshot, ToolResult } from "../lib/types";
import m from "./modules.module.css";

interface Props {
  snapshot: Snapshot;
  refresh: () => Promise<void>;
}

/**
 * Ask foci. Without a provider it still performs the two intents it can parse
 * deterministically, and states plainly that nothing leaves the device.
 */
export default function Ask({ snapshot, refresh }: Props) {
  const [text, setText] = useState("");
  const [reply, setReply] = useState<AskReply | null>(null);
  const [result, setResult] = useState<ToolResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setReply(await api.ask(value));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmProposal() {
    if (!reply?.proposal) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await api.runTool({ ...reply.proposal, confirmed: true });
      setResult(outcome);
      setReply(null);
      setText("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={m.card} aria-labelledby="ask-heading">
      <div className={m.rowBetween}>
        <p className={m.label} id="ask-heading">
          Ask foci
        </p>
        <span className={m.badge}>{snapshot.ai.configured ? snapshot.ai.provider : "offline"}</span>
      </div>

      <form className={m.form} onSubmit={submit}>
        <input
          className={m.input}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="“25” or “task draft the outline”"
          aria-label="Ask foci"
        />
        <button
          type="submit"
          className={m.ghost}
          disabled={busy || !text.trim()}
          aria-label="Send request"
        >
          <SparkIcon size={13} />
        </button>
      </form>

      {reply && (
        <div className={m.askReply} data-kind={reply.kind}>
          <p style={{ margin: 0 }}>{reply.message}</p>
          {reply.proposal && (
            <div className={m.controls} style={{ marginTop: 8 }}>
              <button
                type="button"
                className={m.primary}
                disabled={busy}
                onClick={() => void confirmProposal()}
              >
                {reply.proposal.name === "create_task" ? "Create task" : "Start session"}
              </button>
              <button
                type="button"
                className={m.ghost}
                disabled={busy}
                onClick={() => setReply(null)}
              >
                Not now
              </button>
            </div>
          )}
        </div>
      )}

      {result && <p className={m.askReply}>{result.summary}</p>}
      {error && <p className={m.inlineError}>{error}</p>}

      <p className={m.fine} style={{ marginTop: 10 }}>
        {snapshot.ai.disclosure} Only allowlisted actions run, and they always ask first.
      </p>
    </section>
  );
}
