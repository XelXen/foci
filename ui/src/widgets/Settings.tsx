import { useEffect, useState } from 'react';
import type { Commands, Settings as S } from '../bridge';
import { Card } from './Card';

type Ai = S['ai'];

function Toggle({ label, hint, on, set }: { label: string; hint?: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="setting">
      <span>
        {label}
        {hint && <span className="dim setting__hint">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} />
    </label>
  );
}

export function NumberSetting({ label, value, set, min, max }: { label: string; value: number; set: (v: number) => void; min: number; max: number }) {
  // What is being typed. Clamping every keystroke made "30" impossible to type.
  const [draft, setDraft] = useState<string>();
  const clamped = (text: string) => Math.min(max, Math.max(min, Math.round(Number(text))));
  return (
    <label className="setting">
      <span>{label}</span>
      <input className="field setting__num mono" type="number" min={min} max={max} value={draft ?? value}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          if (text !== '' && clamped(text) === Number(text)) set(Number(text));
        }}
        onBlur={() => {
          if (draft) set(clamped(draft));
          setDraft(undefined);
        }} />
    </label>
  );
}

export function Settings({ api, onClose, onTour }: { api: Commands; onClose: () => void; onTour: () => void }) {
  const [s, setS] = useState<S>();
  const [msg, setMsg] = useState('');
  const [armed, setArmed] = useState(false);
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const [version, setVersion] = useState('');
  useEffect(() => void api.appInfo().then((i) => setVersion(i.version)), [api]);
  useEffect(() => void api.getSettings().then(setS), [api]);
  const provider = s?.ai.provider;
  useEffect(() => {
    if (provider && provider !== 'off') void api.hasAiKey(provider).then(setHasKey);
  }, [api, provider]);
  if (!s) return null;
  const save = (next: S) => {
    setS(next);
    void api.saveSettings(next);
  };
  const ai = (patch: Partial<Ai>) => save({ ...s, ai: { ...s.ai, ...patch } });

  return (
    <div className="stack">
      <Card label="Focus" aside={<button className="chip" onClick={onClose}>Done</button>}>
        <NumberSetting label="Daily goal (minutes)" value={s.dailyTargetMinutes} min={15} max={720} set={(v) => save({ ...s, dailyTargetMinutes: v })} />
        <NumberSetting label="Work block (minutes)" value={s.workMinutes} min={5} max={180} set={(v) => save({ ...s, workMinutes: v })} />
        <NumberSetting label="Break (minutes)" value={s.breakMinutes} min={1} max={60} set={(v) => save({ ...s, breakMinutes: v })} />
      </Card>
      <Card label="Edge & startup">
        <Toggle label="Reveal anywhere on the edge" hint="Otherwise only near the glow" on={s.edgeBandAnywhere} set={(v) => save({ ...s, edgeBandAnywhere: v })} />
        <Toggle label="Start with Windows" on={s.autostart} set={(v) => save({ ...s, autostart: v })} />
      </Card>
      <Card label="Privacy">
        <Toggle label="Adapt glow to light backgrounds" hint="Reads one brightness value behind the glow when windows change; nothing is kept" on={s.adaptiveInk} set={(v) => save({ ...s, adaptiveInk: v })} />
        <Toggle label="Hide window titles" hint="Not shown, stored or sent to AI" on={s.redactTitles} set={(v) => save({ ...s, redactTitles: v })} />
        <Toggle label="Local-only AI" hint="Never send titles or URLs to the cloud" on={s.ai.localOnly} set={(v) => ai({ localOnly: v })} />
      </Card>
      <Card label="AI">
        <div className="row" role="radiogroup" aria-label="AI provider">
          {(['off', 'nim', 'local', 'custom'] as const).map((p) => (
            <button key={p} className="chip" role="radio" aria-checked={s.ai.provider === p} data-on={s.ai.provider === p || undefined} onClick={() => ai({ provider: p })}>
              {{ off: 'Off', nim: 'NVIDIA NIM', local: 'Ollama / LM Studio', custom: 'Custom' }[p]}
            </button>
          ))}
        </div>
        {(s.ai.provider === 'custom' || s.ai.provider === 'local') && (
          <input className="field" aria-label="Endpoint URL" placeholder={s.ai.provider === 'local' ? 'http://localhost:11434/v1' : 'https://…/v1'} value={s.ai.baseUrl} onChange={(e) => ai({ baseUrl: e.target.value })} />
        )}
        {(s.ai.provider === 'nim' || s.ai.provider === 'custom') && (
          <div className="row">
            <input className="field" type="password" autoComplete="off" aria-label="API key" placeholder={hasKey ? 'Key saved in Windows Credential Manager' : 'API key'} value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="chip" disabled={!key.trim()} onClick={() => void api.setAiKey(s.ai.provider, key).then(() => (setKey(''), setHasKey(true)), (e) => setMsg(String(e)))}>Save key</button>
            {hasKey && <button className="chip" onClick={() => void api.setAiKey(s.ai.provider, '').then(() => setHasKey(false))}>Forget</button>}
          </div>
        )}
        <p className="dim small">
          {s.ai.provider === 'off'
            ? 'foci works fully without AI: built-in rules decide, and anything unknown counts as work.'
            : 'The key lives in Windows Credential Manager, never in settings or logs. Unknown windows are judged by the model; everything else stays on built-in rules.'}
        </p>
      </Card>
      <Card label="Your data">
        <div className="row">
          <button className="chip" onClick={() => void api.exportData().then((p) => setMsg(`Saved to ${p}`), (e) => setMsg(String(e)))}>Export JSON</button>
          {armed ? (
            <>
              <button className="chip danger" onClick={() => void api.deleteAllData().then(async () => (setS(await api.getSettings()), setHasKey(false), setArmed(false), setMsg('All data deleted.')), (e) => setMsg(String(e)))}>Delete everything</button>
              <button className="chip" onClick={() => setArmed(false)}>Keep it</button>
            </>
          ) : (
            <button className="chip" onClick={() => setArmed(true)}>Delete all data…</button>
          )}
        </div>
        {msg && <p className="dim small" role="status">{msg}</p>}
      </Card>
      <Card label="About" aside={<span className="dim mono small">{version && `v${version}`}</span>}>
        <div className="row">
          <button className="chip" onClick={onTour}>Show the tour again</button>
          <button className="chip" onClick={() => void api.openReleases().catch((e: unknown) => setMsg(String(e)))}>Latest version</button>
          <button className="chip" onClick={() => void api.openLogs().catch((e: unknown) => setMsg(String(e)))}>Open logs folder</button>
        </div>
        <p className="dim small">Latest version opens the download page in your browser; foci never checks for updates by itself. Logs help with bug reports and never contain keys or full window titles.</p>
      </Card>
    </div>
  );
}
