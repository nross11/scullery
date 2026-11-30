import { useState } from 'react';
import { api } from '../api';
import { useMe, TopBar } from '../App';
import { useLoad } from '../components/ui';

/** iCloud link to the shared "Save to Scullery" Shortcut. It asks for the key when added, so it holds no key itself. */
const SHORTCUT_URL = '';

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
        <p className="small">Share a post or link from Instagram, TikTok, YouTube or Safari straight into Scullery. Set it up once on each iPhone:</p>
        <div className="steps">
          <ol>
            <li>
              <p>Create your key. It's copied for you.</p>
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
              <p>Add the Save to Scullery Shortcut.</p>
              {SHORTCUT_URL
                ? <a className="btn btn-hot" href={SHORTCUT_URL} target="_blank" rel="noreferrer">Add to iPhone</a>
                : <p className="hint">The Shortcut link isn't ready yet.</p>}
            </li>
            <li>
              <p>When it asks for <strong>your Scullery key</strong>, paste it and tap <strong>Done</strong>.</p>
            </li>
          </ol>
        </div>
        <p className="hint">
          <strong>To use it:</strong> tap Share (in Instagram, the paper plane, then <strong>Share to…</strong>), then <strong>Save to Scullery</strong>.
          To move it to the top of that list, scroll to the bottom, tap <strong>Edit Actions…</strong>, tap the green + next to Save to Scullery and drag it to the top.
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
