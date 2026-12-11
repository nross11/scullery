import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { Ico, Spinner, Tick, isoDate, useLoad } from '../components/ui';
import { TopBar } from '../App';
import { formatQuantity } from '../../../shared/ingredients';

interface ListRow { id: string; name: string; created_at: string; total: number; done: number }
interface Item { id: string; name: string; quantity: number | null; unit: string | null; aisle: string; checked: number; sources: string[] }

/** Today and the 6 days after, in local dates (same window as the Plan tab). */
function nextSevenDays(): { from: string; to: string; label: string } {
  const start = new Date();
  start.setHours(12, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return { from: isoDate(start), to: isoDate(end), label: `${fmt(start)} – ${fmt(end)}` };
}

/** The Shopping tab: the live list for the next 7 days of the meal plan. */
export default function Shopping() {
  const win = nextSevenDays();
  const { data: older } = useLoad(() => api.get<ListRow[]>('/shopping'), []);
  return (
    <ShoppingListView
      live
      load={() => api.get<ListData>(`/shopping/live?from=${win.from}&to=${win.to}`)}
      deps={[win.from]}
      subtitle={`${win.label} · from your plan`}
      footer={older && older.length > 0 && (
        <div className="section">
          <h3>Older lists</h3>
          {older.map((l) => (
            <Link key={l.id} to={`/shopping/${l.id}`} className="plan-item" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="grow"><strong>{l.name}</strong><div className="small muted">{l.done}/{l.total} ticked</div></div>
              <span className="chev"><Ico name="right" /></span>
            </Link>
          ))}
        </div>
      )}
    />
  );
}

/** An older, saved list (made before the list followed the plan). */
export function SavedShoppingList() {
  const { id } = useParams();
  return <ShoppingListView load={() => api.get<ListData>(`/shopping/${id}`)} deps={[id]} />;
}

interface ListData { id: string; name: string; items: Item[]; aisles: string[] }

function ShoppingListView({ live, load, deps, subtitle, footer }: {
  live?: boolean; load: () => Promise<ListData>; deps: unknown[]; subtitle?: string; footer?: ReactNode;
}) {
  const nav = useNavigate();
  const { data, reload } = useLoad(load, deps);
  const id = data?.id;
  const [items, setItems] = useState<Item[] | null>(null);
  const [newItem, setNewItem] = useState('');
  const [hideDone, setHideDone] = useState(false);
  const list = items ?? data?.items ?? null;

  if (!data || !list) return <Spinner />;

  async function toggle(it: Item) {
    const next = list!.map((x) => (x.id === it.id ? { ...x, checked: x.checked ? 0 : 1 } : x));
    setItems(next);
    await api.put(`/shopping/${id}/items/${it.id}`, { checked: !it.checked });
  }

  async function add() {
    if (!newItem.trim()) return;
    await api.post(`/shopping/${id}/items`, { name: newItem.trim() });
    setNewItem('');
    setItems(null);
    reload();
  }

  const hideBtn = <button className="ghost small" style={{ whiteSpace: "nowrap" }} onClick={() => setHideDone(!hideDone)}>{hideDone ? 'Show ticked' : 'Hide ticked'}</button>;

  const byAisle = data.aisles
    .map((a) => ({ aisle: a, items: list.filter((i) => i.aisle === a && (!hideDone || !i.checked)) }))
    .filter((g) => g.items.length);

  return (
    <>
      {live && <TopBar />}
      {!live && (
        <div className="spread" style={{ marginBottom: 8 }}>
          <Link to="/shopping" className="btn ghost small"><Ico name="left" />Shopping</Link>
          {hideBtn}
        </div>
      )}
      <h1>{data.name}</h1>
      {live && (
        <div className="spread" style={{ marginTop: -8, marginBottom: 8 }}>
          <span className="muted small">{subtitle}</span>
          {hideBtn}
        </div>
      )}
      <div className="row" style={{ flexWrap: 'nowrap', marginBottom: 8 }}>
        <input placeholder="Add an item" value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button onClick={add}>Add</button>
      </div>
      {byAisle.map((g) => (
        <div key={g.aisle} className="aisle">
          <h3>{g.aisle}</h3>
          {g.items.map((it) => (
            <label key={it.id} className={`shop-item ${it.checked ? 'checked' : ''}`} style={{ margin: 0, fontWeight: 400, fontSize: '1rem', color: 'inherit' }}>
              <input type="checkbox" className="sr-only" checked={!!it.checked} onChange={() => toggle(it)} />
              <Tick on={!!it.checked} />
              <span className="label">
                {it.quantity ? <strong>{formatQuantity(it.quantity)}{it.unit ? ` ${it.unit}` : ''} </strong> : null}{it.name}
                {!!it.sources.length && <div className="src">{it.sources.join(', ')}</div>}
              </span>
              <button className="ghost small icon-btn remove" aria-label="Remove" onClick={async (e) => { e.preventDefault(); await api.del(`/shopping/${id}/items/${it.id}`); setItems(list.filter((x) => x.id !== it.id)); }}><Ico name="x" /></button>
            </label>
          ))}
        </div>
      ))}
      {!list.length && <p className="empty">{live ? 'Nothing planned for these 7 days yet. Add recipes on the Plan tab and they show up here.' : 'Nothing on this list yet.'}</p>}
      {!live && (
        <div className="section">
          <button className="danger small" onClick={async () => { if (confirm('Delete this list?')) { await api.del(`/shopping/${id}`); nav('/shopping'); } }}>Delete list</button>
        </div>
      )}
      {footer}
    </>
  );
}
