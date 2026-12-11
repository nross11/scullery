import { useState } from 'react';
import { api } from '../api';
import { useMe, TopBar } from '../App';
import { useLoad } from '../components/ui';

/** iCloud link to the shared "Save to Scullery" Shortcut (built by scripts/make-shortcut.py). It asks for the key when added, so it holds no key itself. */
const SHORTCUT_URL = 'https://www.icloud.com/shortcuts/76db50bf42884142919576cbc10f8776';

export default function Settings() {
  const me = useMe();
  const tokens = useLoad(() => api.get<{ id: string; label: string; created_at: string }[]>('/tokens'), []);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); }
  }
  async function createKey() {
    const { token } = await api.post<{ token: string }>('/tokens', { label: 'iPhone Shortcut' });
    setNewToken(token);
    setCopied(false);
    tokens.reload();
    // Safari may refuse to copy after a network wait; the Copy button is there if it does.
    copy(token);
  }

  return (
    <>
      <TopBar />
      <h1>Settings</h1>
      <div className="card stack">
        <h2>Our kitchen</h2>
        {me.members.map((m) => (
          <div key={m.email} className="row">
            {m.avatar_url && <img src={m.avatar_url} alt="" width={32} height={32} style={{ borderRadius: '50%' }} referrerPolicy="no-referrer" />}
            <div><strong>{m.name ?? m.email}</strong><div className="small muted">{m.email}</div></div>
          </div>
        ))}
        <p className="hint">To add someone, add their Google email to the ALLOWED_EMAILS secret in Cloudflare (see the README).</p>
      </div>

      <div className="card stack section">
        <h2>iPhone sharing</h2>
        <p className="small">Save recipes from Instagram, TikTok, YouTube or Safari. Do this once on each iPhone:</p>
        <div className="steps">
          <ol>
            <li>
              <p>Tap <strong>Create key</strong>.</p>
              <button className="primary" onClick={createKey}>Create key</button>
              {newToken && (
                <div className="card stack" style={{ background: 'var(--paper)', marginTop: 10 }}>
                  <code style={{ wordBreak: 'break-all' }}>{newToken}</code>
                  <div className="row">
                    <button className="small" onClick={() => copy(newToken)}>{copied ? 'Copied' : 'Copy'}</button>
                    <span className="hint">You won't see this key again.</span>
                  </div>
                </div>
              )}
            </li>
            <li>
              <p>Tap <strong>Add to iPhone</strong>, then <strong>Add Shortcut</strong>.</p>
              {SHORTCUT_URL
                ? <a className="btn btn-hot" href={SHORTCUT_URL} target="_blank" rel="noreferrer">Add to iPhone</a>
                : <p className="hint">The Shortcut link isn't ready yet.</p>}
            </li>
            <li>
              <p>Tap the key box, tap <strong>Paste</strong>, then tap <strong>Done</strong>.</p>
            </li>
          </ol>
        </div>
        <p className="hint">
          <strong>To save a recipe:</strong> in Instagram, tap the paper plane, then <strong>Share to…</strong>, then <strong>Save to Scullery</strong>.<br />
          <strong>To put it first in that list:</strong> scroll to the bottom, tap <strong>Edit Actions…</strong>, tap the green <strong>+</strong> next to Save to Scullery, then tap <strong>Done</strong>.
        </p>
        {!!tokens.data?.length && (
          <div>
            <label>Active keys</label>
            {tokens.data.map((t) => (
              <div key={t.id} className="spread small" style={{ padding: '6px 0' }}>
                <span>{t.label} · {new Date(t.created_at + 'Z').toLocaleDateString()}</span>
                <button className="danger small" onClick={async () => { await api.del(`/tokens/${t.id}`); tokens.reload(); }}>Revoke</button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="section">
        <p className="small muted">Signed in as {me.email}</p>
        <button onClick={async () => { await api.post('/auth/logout'); location.href = '/login'; }}>Sign out</button>
      </div>
    </>
  );
}
