import { useState } from "react";

import { CheckIcon, PencilIcon, PlayIcon, PlusIcon, TrashIcon } from "../components/Icon";
import { api } from "../lib/bridge";
import type { Snapshot } from "../lib/types";
import m from "./modules.module.css";

interface Props {
  snapshot: Snapshot;
  refresh: () => Promise<void>;
}

/** Daily plan: create, rename, focus, complete, remove. Estimates stay optional. */
export default function Tasks({ snapshot, refresh }: Props) {
  const [title, setTitle] = useState("");
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function commitRename() {
    if (!editing) return;
    const { id, value } = editing;
    setEditing(null);
    const cleaned = value.trim();
    const current = snapshot.tasks.find((task) => task.id === id);
    if (!cleaned || cleaned === current?.title) return;
    void run(() => api.renameTask(id, cleaned));
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = title.trim();
    if (!value) return;
    void run(async () => {
      await api.createTask(value, null);
      setTitle("");
    });
  }

  return (
    <section className={m.card} aria-labelledby="tasks-heading">
      <div className={m.rowBetween}>
        <p className={m.label} id="tasks-heading">
          Today
        </p>
        <span className={m.badge}>{snapshot.tasks.length} open</span>
      </div>

      {snapshot.tasks.length === 0 ? (
        <p className={m.empty}>Nothing planned yet. One clear intention is enough.</p>
      ) : (
        <ul className={m.list}>
          {snapshot.tasks.map((task) => (
            <li className={m.item} key={task.id}>
              <button
                type="button"
                className={m.checkbox}
                data-done={false}
                role="checkbox"
                aria-checked={false}
                aria-label={`Complete ${task.title}`}
                disabled={busy}
                onClick={() => void run(() => api.setTaskStatus(task.id, "done"))}
              >
                <CheckIcon size={11} />
              </button>
              {editing?.id === task.id ? (
                <input
                  className={m.input}
                  value={editing.value}
                  autoFocus
                  maxLength={200}
                  aria-label={`Rename ${task.title}`}
                  onChange={(event) => setEditing({ id: task.id, value: event.target.value })}
                  onBlur={commitRename}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitRename();
                    } else if (event.key === "Escape") {
                      setEditing(null);
                    }
                  }}
                />
              ) : (
                <span className={m.itemTitle} title={task.title}>
                  {task.title}
                </span>
              )}
              <button
                type="button"
                className={m.itemAction}
                aria-label={`Rename ${task.title}`}
                title="Rename"
                disabled={busy}
                onClick={() => setEditing({ id: task.id, value: task.title })}
              >
                <PencilIcon size={12} />
              </button>
              <button
                type="button"
                className={m.itemAction}
                aria-label={`Start a session on ${task.title}`}
                title="Start session"
                disabled={busy || Boolean(snapshot.session)}
                onClick={() =>
                  void run(() => api.startSession("countdown", 25, task.title, task.id))
                }
              >
                <PlayIcon size={12} />
              </button>
              <button
                type="button"
                className={m.itemAction}
                aria-label={`Delete ${task.title}`}
                title="Delete"
                disabled={busy}
                onClick={() => void run(() => api.deleteTask(task.id))}
              >
                <TrashIcon size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className={m.form} onSubmit={submit}>
        <input
          className={m.input}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Add a task"
          aria-label="New task title"
          maxLength={200}
        />
        <button
          type="submit"
          className={m.ghost}
          disabled={busy || !title.trim()}
          aria-label="Add task"
        >
          <PlusIcon size={13} />
        </button>
      </form>

      {error && <p className={m.inlineError}>{error}</p>}
    </section>
  );
}
