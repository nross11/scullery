import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, type CookLog, type Recipe } from '../api';
import { Ico, Sheet, Spinner, Tick, StarInput, Stars, isoDate, minutes, prettyDate, toast, useLoad } from '../components/ui';
import { scaleIngredient } from '../../../shared/ingredients';
import { flatIngredients, flatSteps, sourceKindOf } from '../../../shared/recipe';
import CookMode from './CookMode';
import { ApplyChangeSheet, ChatSheet, HealthierSheet } from './RecipeAi';
import { useMe } from '../App';

export function useScale(base: number | null, initial?: number | null) {
  const [servings, setServings] = useState<number | null>(initial ?? base);
  useEffect(() => setServings(initial ?? base), [base, initial]);
  const factor = base && servings ? servings / base : 1;
  return { servings, setServings, factor };
}

export function Scaler({ servings, setServings, base, label }: { servings: number | null; setServings: (n: number) => void; base: number | null; label?: string | null }) {
  if (!base || !servings) return null;
  const step = servings > 1 ? 1 : 0.5;
  return (
    <div className="scaler" aria-label="Servings">
      <button onClick={() => setServings(Math.max(0.5, servings - step))} aria-label="Fewer servings"><Ico name="minus" /></button>
      <span>{servings} {label && servings === base ? label.replace(/^\d+\s*/, '') : servings === 1 ? 'serving' : 'servings'}</span>
      <button onClick={() => setServings(servings + (servings >= 1 ? 1 : 0.5))} aria-label="More servings"><Ico name="plus" /></button>
    </div>
  );
}

/**
 * Imported covers can have a title banner or play button on them. The photo link says which band
 * of the photo is clean (?clean=top-bottom, in % of its height), so slide the crop to show that part.
 */
export function frameClean(img: HTMLImageElement) {
  const m = img.getAttribute('src')?.match(/[?&]clean=(\d+)-(\d+)/);
  if (!m || !img.naturalWidth) return;
  const top = +m[1] / 100;
  const bottom = +m[2] / 100;
  const shownHeight = img.naturalHeight * (img.clientWidth / img.naturalWidth);
  let visible = img.clientHeight / shownHeight; // share of the photo's height that fits in the frame
  if (visible >= 0.999) return;
  // When the clean band is shorter than the frame (a tall cover on a phone), make the frame shorter
  // rather than show the banner. Keep at least a third of the photo so it never turns into a strip.
  const band = bottom - top;
  if (band < visible && band >= 0.3) {
    img.style.height = `${Math.round(band * shownHeight)}px`;
    visible = band;
  }
  // Start at the top of the clean band, or centre on it when it's still shorter than the frame.
  let start = band >= visible ? top : (top + bottom) / 2 - visible / 2;
  start = Math.max(0, Math.min(1 - visible, start));
  img.style.objectPosition = `50% ${((start / (1 - visible)) * 100).toFixed(1)}%`;
}

export default function RecipeView({ cookMode = false }: { cookMode?: boolean }) {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: r, error, reload } = useLoad(() => api.get<Recipe>(`/recipes/${id}`), [id]);
  const [params] = useSearchParams();
  const initialServings = parseFloat(params.get('servings') ?? '') || null;
  const { servings, setServings, factor } = useScale(r?.body.servings ?? null, initialServings);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [logSheet, setLogSheet] = useState<CookLog | 'new' | null>(null);
  const [planSheet, setPlanSheet] = useState(false);
  const [aiSheet, setAiSheet] = useState<'healthier' | 'chat' | null>(null);
  const [applying, setApplying] = useState<{ logId: string; note: string } | null>(null);
  const ai = !!useMe()?.ai;
  const [replacing, setReplacing] = useState(false);

  async function replacePhoto(file: File) {
    if (!r) return;
    setReplacing(true);
    try {
      const url = await api.upload(file);
      await api.put(`/recipes/${r.id}`, { imageUrl: url });
      reload();
      toast('Photo replaced');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setReplacing(false);
    }
  }

  const totalTime = useMemo(() => {
    if (!r) return null;
    const b = r.body;
    return b.totalMinutes ?? (b.prepMinutes || b.cookMinutes ? (b.prepMinutes ?? 0) + (b.cookMinutes ?? 0) : null);
  }, [r]);

  if (error) return <p className="error">{error}</p>;
  if (!r) return <Spinner />;
  const b = r.body;

  if (cookMode) return <CookMode recipe={r} factor={factor} onClose={() => nav(`/recipes/${r.id}${initialServings ? `?servings=${initialServings}` : ''}`)} />;

  const toggle = (key: string) =>
    setChecked((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  const hasSteps = b.steps.some((g) => g.steps.length);
  const hasIngredients = b.ingredients.some((g) => g.items.length);

  return (
    <>
      <div className="spread" style={{ marginBottom: 8 }}>
        <Link to="/" className="btn ghost small"><Ico name="left" />Recipes</Link>
        <div className="row">
          <Link to={`/recipes/${r.id}/edit`} className="btn small">Edit</Link>
        </div>
      </div>
      {r.imageUrl && (
        <div className="hero">
          <img src={r.imageUrl} alt="" referrerPolicy="no-referrer" onLoad={(e) => frameClean(e.currentTarget)} onError={(e) => ((e.target as HTMLElement).parentElement!.style.display = 'none')} />
          <label className={`btn photo-replace${replacing ? ' busy' : ''}`}>
            <Ico name="camera" />{replacing ? 'Saving…' : 'Replace photo'}
            <input type="file" accept="image/*" hidden disabled={replacing} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void replacePhoto(file); }} />
          </label>
        </div>
      )}
      <h1 className={`recipe-title${r.title.length > 32 ? ' long' : ''}`}>{r.title}</h1>
      <RecipeFacts body={b} totalTime={totalTime} cooked={r.cookLogs.length} />
      {b.description && <p className="muted">{b.description}</p>}
      {!!r.tags.length && (
        <div className="chips" style={{ marginBottom: 6 }}>
          {r.tags.map((t) => <Link key={t} to={`/?tag=${encodeURIComponent(t)}`} className="chip">{t}</Link>)}
        </div>
      )}
      <div className="action-bar">
        {hasSteps && <Link to={`/recipes/${r.id}/cook${servings && servings !== b.servings ? `?servings=${servings}` : ''}`} className="btn btn-primary">Start cooking</Link>}
        <button onClick={() => setLogSheet('new')}>Log a cook</button>
        <button onClick={() => setPlanSheet(true)}>Add to plan</button>
        {ai && <button onClick={() => setAiSheet('chat')}>Ask Claude</button>}
        {ai && hasIngredients && <button onClick={() => setAiSheet('healthier')}>Make it healthier</button>}
      </div>

      <div className="two-col recipe-page">
        {hasIngredients && (
          <section className="ingredients">
            <div className="spread" style={{ marginBottom: 6 }}>
              <h2 style={{ margin: 0 }}>Ingredients</h2>
              <Scaler servings={servings} setServings={setServings} base={b.servings} label={b.servingsLabel} />
            </div>
            <ul>
              {flatIngredients(b.ingredients)[0].items.map((ing, ii) => {
                const key = String(ii);
                return (
                  <li key={key} className={checked.has(key) ? 'checked' : ''} onClick={() => toggle(key)}>
                    <Tick on={checked.has(key)} />
                    <span>{scaleIngredient(ing, factor)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {hasSteps && (
          <section className="steps">
            <h2>Method</h2>
            <ol>{flatSteps(b.steps)[0].steps.map((s, si) => <li key={si}>{s}</li>)}</ol>
          </section>
        )}
      </div>

      {b.notes && (
        <section className="section">
          <h2>Notes</h2>
          <p className="notes">{b.notes}</p>
        </section>
      )}

      {r.sourceUrl && <SourceLine url={r.sourceUrl} author={b.author ?? null} />}

      <section className="section">
        <div className="spread">
          <h2 style={{ margin: 0 }}>Cook log</h2>
          <button className="small" onClick={() => setLogSheet('new')}><Ico name="plus" />Log</button>
        </div>
        {!r.cookLogs.length && <p className="muted">No cooks logged yet. After you make it, rate it and note anything you'd change.</p>}
        <div style={{ marginTop: 12 }}>
          {r.cookLogs.map((l) => (
            <div key={l.id} className="log">
              <div className="spread">
                <strong>{prettyDate(l.cooked_on)}</strong>
                <Stars value={l.rating} />
              </div>
              {l.author_name && <div className="small muted">{l.author_name}</div>}
              {l.how_it_went && <p style={{ margin: '6px 0', whiteSpace: 'pre-wrap' }}>{l.how_it_went}</p>}
              {l.next_time && <p style={{ margin: '6px 0', whiteSpace: 'pre-wrap' }}><strong>Change:</strong> {l.next_time}</p>}
              <div className="row">
                <button className="ghost small" onClick={() => setLogSheet(l)}>Edit</button>
                {l.next_time && (ai
                  ? <button className="ghost small" onClick={() => setApplying({ logId: l.id, note: l.next_time! })}>Apply to recipe</button>
                  : <Link className="btn ghost small" to={`/recipes/${r.id}/edit?fromLog=${l.id}`}>Apply to recipe</Link>)}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="section row page-foot">
        <Link to={`/recipes/${r.id}/history`} className="btn ghost small"><Ico name="clock" />Earlier versions</Link>
        <button className="danger small" onClick={async () => {
          if (!confirm(`Remove "${r.title}" from your recipes?`)) return;
          await api.del(`/recipes/${r.id}`);
          nav('/');
        }}>Remove recipe</button>
      </div>

      {logSheet && (
        <CookLogSheet
          recipeId={r.id}
          log={logSheet === 'new' ? null : logSheet}
          onClose={() => setLogSheet(null)}
          onSaved={(saved) => {
            setLogSheet(null);
            reload();
            // A new or changed "What would you change?" note: offer to apply it to the recipe.
            if (saved && ai) setApplying(saved);
          }}
        />
      )}
      {applying && <ApplyChangeSheet recipe={r} note={applying.note} logId={applying.logId} onClose={() => setApplying(null)} onSaved={() => { setApplying(null); reload(); }} />}
      {aiSheet === 'chat' && <ChatSheet recipe={r} onClose={() => setAiSheet(null)} />}
      {aiSheet === 'healthier' && <HealthierSheet recipe={r} onClose={() => setAiSheet(null)} onSaved={() => { setAiSheet(null); reload(); }} />}
      {planSheet && <AddToPlanSheet recipe={r} servings={servings} onClose={() => setPlanSheet(false)} />}
    </>
  );
}

function CookLogSheet({ recipeId, log, onClose, onSaved }: { recipeId: string; log: CookLog | null; onClose: () => void; onSaved: (change?: { logId: string; note: string }) => void }) {
  const [cookedOn, setCookedOn] = useState(log?.cooked_on ?? isoDate(new Date()));
  const [pickDate, setPickDate] = useState(false);
  const [rating, setRating] = useState<number | null>(log?.rating ?? null);
  const [nextTime, setNext] = useState(log?.next_time ?? '');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    // "How it went" is no longer asked; older logs keep theirs because it isn't sent.
    const payload = { cookedOn, rating, nextTime: nextTime.trim() || null };
    let logId = log?.id;
    try {
      if (log) await api.put(`/cook-logs/${log.id}`, payload);
      else logId = (await api.post<{ id: string }>('/cook-logs', { ...payload, recipeId })).id;
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
      return;
    }
    toast(log ? 'Log updated' : 'Cook logged');
    const note = payload.nextTime;
    onSaved(logId && note && note !== (log?.next_time ?? null) ? { logId, note } : undefined);
  }

  const today = cookedOn === isoDate(new Date());
  return (
    <Sheet title={log ? 'Edit cook log' : 'Log a cook'} onClose={onClose}>
      {pickDate
        ? <div className="field"><label>Date</label><input type="date" value={cookedOn} onChange={(e) => setCookedOn(e.target.value)} /></div>
        : <p className="small muted" style={{ marginTop: 0 }}>Cooked {today ? 'today' : prettyDate(cookedOn)} · <button type="button" className="ghost small" style={{ padding: 0, minHeight: 0 }} onClick={() => setPickDate(true)}>change date</button></p>}
      <div className="field"><label>Rating</label><StarInput value={rating} onChange={setRating} /></div>
      <div className="field"><label>What would you change?</label><textarea value={nextTime} onChange={(e) => setNext(e.target.value)} placeholder="Less salt, add a chilli, roast 10 min longer…" /></div>
      <div className="row">
        <button className="primary" disabled={busy} onClick={save}>Save</button>
        {log && <button className="danger" disabled={busy} onClick={async () => { if (confirm('Delete this log entry?')) { await api.del(`/cook-logs/${log.id}`); onSaved(); } }}>Delete</button>}
      </div>
    </Sheet>
  );
}

function AddToPlanSheet({ recipe, servings, onClose }: { recipe: Recipe; servings: number | null; onClose: () => void }) {
  const [date, setDate] = useState(isoDate(new Date()));
  const [meal, setMeal] = useState('dinner');
  const [n, setN] = useState<string>(servings ? String(servings) : '');
  const days = Array.from({ length: 10 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
  return (
    <Sheet title="Add to meal plan" onClose={onClose}>
      <div className="chip-scroll">
        {days.map((d) => {
          const iso = isoDate(d);
          return <button key={iso} className={`chip ${iso === date ? 'active' : ''}`} onClick={() => setDate(iso)}>{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}</button>;
        })}
      </div>
      <div className="grid2">
        <div className="field"><label>Date</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="field"><label>Meal</label>
          <select value={meal} onChange={(e) => setMeal(e.target.value)}>
            <option value="breakfast">Breakfast</option><option value="lunch">Lunch</option><option value="dinner">Dinner</option><option value="other">Other</option>
          </select>
        </div>
      </div>
      {recipe.body.servings ? <div className="field"><label>Servings</label><input type="number" inputMode="decimal" min="0.5" step="0.5" value={n} onChange={(e) => setN(e.target.value)} /></div> : null}
      <button className="primary" onClick={async () => {
        await api.post('/plan', { planDate: date, meal, recipeId: recipe.id, servings: n ? parseFloat(n) : null });
        toast(`Added to ${prettyDate(date)}`);
        onClose();
      }}>Add</button>
    </Sheet>
  );
}

const SOURCE_NAMES: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube' };

/** Prep, cook and total time plus times cooked, as one row of small labelled facts. */
function RecipeFacts({ body: b, totalTime, cooked }: { body: Recipe['body']; totalTime: number | null; cooked: number }) {
  const facts: [string, string][] = [];
  if (b.prepMinutes) facts.push(['Prep', minutes(b.prepMinutes)!]);
  if (b.cookMinutes) facts.push(['Cook', minutes(b.cookMinutes)!]);
  if (totalTime && (facts.length !== 1 || totalTime !== (b.prepMinutes || b.cookMinutes))) facts.push(['Total', minutes(totalTime)!]);
  if (cooked) facts.push(['Cooked', `${cooked}×`]);
  if (!facts.length) return null;
  return (
    <dl className="facts-line">
      {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
}

/** "From cookwithfew on Instagram ↗" — links to the original post or page. */
function SourceLine({ url, author }: { url: string; author: string | null }) {
  let host = url;
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* keep the raw text */ }
  const kind = sourceKindOf(url);
  const where = SOURCE_NAMES[kind] ?? host;
  return (
    <p className="source-line section">
      <span className="muted">Source:</span>{' '}
      <a href={url} target="_blank" rel="noreferrer">{author ? <><strong>{author}</strong> <span className="muted">on</span> {where}</> : where}<Ico name="external" /></a>
    </p>
  );
}
