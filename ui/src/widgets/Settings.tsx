// Settings. Everything saves as you change it.
import { Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { Commands, CorrectionView, Settings as S } from '../bridge';
import { Button, Segmented, Toggle } from '../components/ui';
import { answer } from '../screens/Sees';
import './settings.css';

type Ai = S['ai'];

/** One setting: what it is, what it means, and its control. */
export function Setting({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="set">
      <span className="grow">
        <span className="t-body">{label}</span>
        {hint && <span className="t-label ink-3">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

export function NumberSetting({ label, hint, value, set, min, max }: { label: string; hint?: string; value: number; set: (v: number) => void; min: number; max: number }) {
  // What is being typed. Clamping every keystroke made "30" impossible to type.
  const [draft, setDraft] = useState<string>();
  const clamped = (text: string) => Math.min(max, Math.max(min, Math.round(Number(text))));
  return (
    <Setting label={label} hint={hint}>
      <input className="input input--sm t-num" type="number" aria-label={label} min={min} max={max} value={draft ?? value}
        onChange={(e) => {
          const text = e.target.value;
          setDraft(text);
          if (text !== '' && clamped(text) === Number(text)) set(Number(text));
        }}
        onBlur={() => {
          if (draft) set(clamped(draft));
          setDraft(undefined);
        }} />
    </Setting>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="surface sets" aria-label={title}><div className="t-h2">{title}</div>{children}</section>;
}

/** What you said about apps and sites, to take back. */
function Said({ api }: { api: Commands }) {
  const [all, setAll] = useState<CorrectionView[]>();
  const [more, setMore] = useState(false);
  useEffect(() => void api.corrections().then(setAll), [api]);
  if (!all) return null;
  const shown = more ? all : all.slice(0, 5);
  return (
    <Section title="What you told foci">
      {all.length === 0 && <p className="t-label ink-3">Your goal decides what counts as work. Where foci gets it wrong, tap “It's work” or “Not work” in a session, and it shows up here.</p>}
      <div className="rows">
        {shown.map((c) => (
          <div key={`${c.place} ${c.goal ?? ''}`} className="set">
            <span className="dot" data-c={c.label} />
            <span className="grow">
              <span className="t-body ellipsis">{c.name}</span>
              <span className="t-label ink-3 ellipsis">{answer(c.label)} {c.goal === null ? 'for every goal' : c.goal ? `for goals like “${c.goal}”` : 'without a goal'}</span>
            </span>
            <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} label={`Forget ${c.name}`} onClick={() => void api.removeCorrection(c.place, c.goal).then(setAll)} />
          </div>
        ))}
      </div>
      {all.length > shown.length && <button type="button" className="chip2" onClick={() => setMore(true)}>Show all {all.length}</button>}
    </Section>
  );
}

const PROVIDERS = [{ value: 'off', label: 'Off' }, { value: 'nim', label: 'NVIDIA' }, { value: 'local', label: 'Local' }, { value: 'custom', label: 'Custom' }] as const;

function AiSection({ s, api, ai, say }: { s: S; api: Commands; ai: (patch: Partial<Ai>) => void; say: (msg: string) => void }) {
  const [key, setKey] = useState('');
  const [hasKey, setHasKey] = useState(false);
  const { provider, baseUrl } = s.ai;
  useEffect(() => {
    if (provider !== 'off') void api.hasAiKey(provider).then(setHasKey);
  }, [api, provider]);
  const keep = (k: string) => void api.setAiKey(provider, k).then(() => (setKey(''), setHasKey(k !== '')), (e) => say(String(e)));
  return (
    <Section title="AI, if you want it">
      <Segmented small label="AI provider" value={provider} onChange={(p) => ai({ provider: p })} options={[...PROVIDERS]} />
      {(provider === 'custom' || provider === 'local') && (
        <input className="input input--sm" aria-label="Endpoint URL" placeholder={provider === 'local' ? 'http://localhost:11434/v1 (Ollama, LM Studio)' : 'https://…/v1'} value={baseUrl} onChange={(e) => ai({ baseUrl: e.target.value })} />
      )}
      {(provider === 'nim' || provider === 'custom') && (
        <div className="hstack">
          <input className="input input--sm grow" type="password" autoComplete="off" aria-label="API key" placeholder={hasKey ? 'A key is saved' : 'API key'} value={key} onChange={(e) => setKey(e.target.value)} />
          <Button size="sm" disabled={!key.trim()} onClick={() => keep(key)}>Save key</Button>
          {hasKey && <Button size="sm" variant="ghost" onClick={() => keep('')}>Forget</Button>}
        </div>
      )}
      <Setting label="Keep it on this PC" hint="Never send titles or addresses to the cloud"><Toggle label="Keep it on this PC" on={s.ai.localOnly} set={(v) => ai({ localOnly: v })} /></Setting>
      <p className="t-label ink-3">
        {provider === 'off' ? 'foci works fully without AI. With it, a model reads the titles foci can\'t place, and answers what you ask in Plan.'
          : 'The key lives in Windows Credential Manager, never in settings or logs. Only windows foci can\'t place go to the model.'}
      </p>
    </Section>
  );
}

export function Settings({ api, onClose, onTour }: { api: Commands; onClose: () => void; onTour: () => void }) {
  const [s, setS] = useState<S>();
  const [msg, setMsg] = useState('');
  const [armed, setArmed] = useState(false);
  const [version, setVersion] = useState('');
  const [wiped, setWiped] = useState(0);
  useEffect(() => void api.appInfo().then((i) => setVersion(i.version)), [api]);
  useEffect(() => void api.getSettings().then(setS), [api]);
  if (!s) return null;
  const save = (patch: Partial<S>) => {
    const next = { ...s, ...patch };
    setS(next);
    void api.saveSettings(next);
  };
  const flip = (label: string, k: 'flow' | 'sound' | 'edgeBandAnywhere' | 'autostart' | 'adaptiveInk' | 'redactTitles', hint?: string) => (
    <Setting label={label} hint={hint}><Toggle label={label} on={s[k]} set={(v) => save({ [k]: v })} /></Setting>
  );
  const wipe = () => void api.deleteAllData().then(async () => (setS(await api.getSettings()), setArmed(false), setWiped((n) => n + 1), setMsg('All data deleted.')), (e) => setMsg(String(e)));

  return (
    <>
      <div className="spread"><h1 className="t-h1">Settings</h1><Button size="sm" onClick={onClose}>Done</Button></div>
      <Section title="Focus">
        <NumberSetting label="Daily goal (minutes)" value={s.dailyTargetMinutes} min={15} max={720} set={(v) => save({ dailyTargetMinutes: v })} />
        <NumberSetting label="Focus block (minutes)" value={s.workMinutes} min={5} max={180} set={(v) => save({ workMinutes: v })} />
        <NumberSetting label="Break (minutes)" value={s.breakMinutes} min={1} max={60} set={(v) => save({ breakMinutes: v })} />
        {flip('Let a good block grow', 'flow', 'Ten more minutes, up to twice, while you are deep in it')}
        {flip('Chime', 'sound', 'Two soft notes when a block or a break ends')}
      </Section>
      <Said key={wiped} api={api} />
      <Section title="Edge and start-up">
        {flip('Reveal anywhere on the edge', 'edgeBandAnywhere', 'Otherwise only near the glow')}
        {flip('Start with Windows', 'autostart')}
      </Section>
      <Section title="Privacy">
        {flip('Adapt the glow to light backgrounds', 'adaptiveInk', 'Reads one brightness value there and keeps nothing')}
        {flip('Hide window titles', 'redactTitles', 'Not shown, and never sent to AI')}
      </Section>
      <AiSection key={`ai-${wiped}`} s={s} api={api} ai={(patch) => save({ ai: { ...s.ai, ...patch } })} say={setMsg} />
      <Section title="Your data">
        <div className="hstack" style={{ flexWrap: 'wrap' }}>
          <Button size="sm" onClick={() => void api.exportData().then((p) => setMsg(`Saved to ${p}`), (e) => setMsg(String(e)))}>Export JSON</Button>
          {armed ? (
            <>
              <Button size="sm" variant="danger" onClick={wipe}>Delete everything</Button>
              <Button size="sm" onClick={() => setArmed(false)}>Keep it</Button>
            </>
          ) : (
            <Button size="sm" onClick={() => setArmed(true)}>Delete all data…</Button>
          )}
        </div>
        <p className="t-label ink-3" role="status">{msg || 'Everything is stored on this PC only.'}</p>
      </Section>
      <Section title={`About${version && ` · v${version}`}`}>
        <div className="hstack" style={{ flexWrap: 'wrap' }}>
          <Button size="sm" onClick={onTour}>Show the tour again</Button>
          <Button size="sm" onClick={() => void api.openReleases().catch((e: unknown) => setMsg(String(e)))}>Latest version</Button>
          <Button size="sm" onClick={() => void api.openLogs().catch((e: unknown) => setMsg(String(e)))}>Open logs folder</Button>
        </div>
        <p className="t-label ink-3">Latest version opens the download page; foci never checks for updates by itself. Logs never hold keys or full window titles.</p>
      </Section>
    </>
  );
}
