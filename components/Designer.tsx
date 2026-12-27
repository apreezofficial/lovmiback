'use client';
import { useState } from 'react';
import { FACES } from '@/lib/faces';
import { BACKDROPS, HAIRS, HAIR_COLORS, OUTFITS, OUTFIT_COLORS, SKINS, STARTER, VIBES, pick, randomLook } from '@/lib/look';
import type { Character, Draft, Look } from '@/lib/types';
import { Avatar } from './Avatar';

function Pills<T extends string | number>({ label, options, value, onPick }: { label: string; options: [T, string][]; value: T | T[]; onPick: (v: T) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="pills">
        {options.map(([v, name]) => (
          <button key={v} type="button" aria-pressed={Array.isArray(value) ? value.includes(v) : value === v} onClick={() => onPick(v)}>{name}</button>
        ))}
      </div>
    </fieldset>
  );
}

function Colors({ label, options, value, onPick }: { label: string; options: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="colors">
        {options.map((c, i) => <button key={c} type="button" style={{ background: c }} aria-label={`${label} ${i + 1}`} aria-pressed={value === c} onClick={() => onPick(c)} />)}
      </div>
    </fieldset>
  );
}

const named = (list: string[]): [string, string][] => list.map((v) => [v, v]);

export function Designer({ faces, start, onSave, onCancel, onDelete }: { faces: boolean; start?: Character; onSave: (d: Draft) => Promise<void>; onCancel: () => void; onDelete?: () => Promise<void> }) {
  const [draft, setDraft] = useState<Draft>(start ?? STARTER);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }));
  const look = (part: Partial<Look>) => setDraft((d) => ({ ...d, look: { ...d.look, ...part } }));
  const toggle = (v: string) => setDraft((d) => ({ ...d, vibe: d.vibe.includes(v) ? d.vibe.filter((x) => x !== v) : [...d.vibe, v].slice(-4) }));

  const save = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <form className="designer" onSubmit={(e) => { e.preventDefault(); void save(() => onSave(draft)); }}>
      <div className="preview">
        <Avatar who={draft} label="Preview" />
        <button type="button" onClick={() => setDraft((d) => ({ ...d, look: randomLook(), face: d.face && pick(FACES).id }))}>Surprise me</button>
      </div>
      <div className="fields">
        <h1>{start ? `Edit ${start.name}` : 'Design someone'}</h1>
        <div className="row">
          <label>Name<input required maxLength={40} value={draft.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="small">Age<input required type="number" min={18} max={120} value={draft.age || ''} onChange={(e) => set({ age: Math.trunc(Number(e.target.value)) })} /></label>
        </div>
        <Pills label="Pronouns" options={named(['she/her', 'he/him', 'they/them'])} value={draft.pronouns} onPick={(pronouns) => set({ pronouns })} />
        <Pills label="Personality (up to 4)" options={named(VIBES)} value={draft.vibe} onPick={toggle} />
        <label>About them<textarea rows={3} maxLength={1500} placeholder="Runs a tiny bookshop in Ibadan and is always late" value={draft.about} onChange={(e) => set({ about: e.target.value })} /></label>
        <Pills label="Texts you first" options={[['shy', 'Rarely'], ['normal', 'Sometimes'], ['chatty', 'A lot']]} value={draft.chattiness} onPick={(chattiness) => set({ chattiness })} />
        {!draft.face && <Pills label="Voice" options={[[0.75, 'Low'], [1, 'Medium'], [1.3, 'High']]} value={draft.pitch} onPick={(pitch) => set({ pitch })} />}
        <h2>Look</h2>
        {(faces || draft.face) && <Pills label="Style" options={[['cartoon', 'Cartoon'], ['real', 'Realistic']]} value={draft.face ? 'real' : 'cartoon'} onPick={(v) => set({ face: v === 'real' ? draft.face || FACES[0]!.id : '' })} />}
        {draft.face ? (
          <fieldset>
            <legend>Face</legend>
            <div className="faces">
              {FACES.map((f) => (
                <button key={f.id} type="button" aria-label={f.name} aria-pressed={draft.face === f.id} onClick={() => set({ face: f.id })}><img src={f.image} alt="" loading="lazy" /></button>
              ))}
            </div>
          </fieldset>
        ) : <>
        <Colors label="Skin" options={SKINS} value={draft.look.skin} onPick={(skin) => look({ skin })} />
        <Pills label="Hair" options={named(HAIRS)} value={draft.look.hair} onPick={(hair) => look({ hair })} />
        <Colors label="Hair color" options={HAIR_COLORS} value={draft.look.hairColor} onPick={(hairColor) => look({ hairColor })} />
        <Pills label="Outfit" options={named(OUTFITS)} value={draft.look.outfit} onPick={(outfit) => look({ outfit })} />
        <Colors label="Outfit color" options={OUTFIT_COLORS} value={draft.look.outfitColor} onPick={(outfitColor) => look({ outfitColor })} />
        <Pills label="Glasses" options={[['no', 'no'], ['yes', 'yes']]} value={draft.look.glasses ? 'yes' : 'no'} onPick={(v) => look({ glasses: v === 'yes' })} />
        </>}
        <Colors label={draft.face ? 'Chat color' : 'Background'} options={BACKDROPS} value={draft.look.backdrop} onPick={(backdrop) => look({ backdrop })} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button className="primary" disabled={busy}>{start ? 'Save' : 'Start chatting'}</button>
          <button type="button" onClick={onCancel}>Cancel</button>
          {onDelete && <button type="button" className="danger" disabled={busy} onClick={() => (sure ? void save(onDelete) : setSure(true))}>{sure ? 'Delete them and the chat?' : 'Delete'}</button>}
        </div>
      </div>
    </form>
  );
}
