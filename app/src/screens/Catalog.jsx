import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, markConfigDirty } from '../db.js';
import { syncSoon } from '../sync.js';
import { Top } from '../App.jsx';

const money = (n) => (n == null || n === '' ? '—' : `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`);
const blank = { category: 'Network', name: '', specs: '', cost: '', price: '' };

export default function Catalog() {
  const items = useLiveQuery(() => db.catalog.orderBy('category').toArray(), []);
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState('');

  async function save(e) {
    e.preventDefault();
    const num = (v) => (v === '' || v == null ? null : Number(v));
    const row = { ...edit, cost: num(edit.cost), price: num(edit.price), name: edit.name.trim() };
    if (!row.name) return;
    await db.catalog.put(row.id ? row : { ...row, id: uid() });
    await markConfigDirty('catalog'); syncSoon();
    setEdit(null);
  }

  async function exportJson() {
    const rows = await db.catalog.toArray();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' }));
    a.download = 'cadence-catalog.json';
    a.click();
  }

  async function importJson(e) {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const rows = JSON.parse(await f.text());
      if (!Array.isArray(rows)) throw new Error('Expected a list');
      const clean = rows.filter((r) => r && r.name).map((r) => ({
        id: r.id || uid(), category: String(r.category || 'Other'), name: String(r.name), specs: String(r.specs || ''),
        cost: r.cost == null || r.cost === '' ? null : Number(r.cost), price: r.price == null || r.price === '' ? null : Number(r.price)
      }));
      await db.catalog.bulkPut(clean);
      await markConfigDirty('catalog'); syncSoon();
      setMsg(`Imported ${clean.length} items.`);
    } catch (err) { setMsg(`Import failed: ${err.message}`); }
  }

  const missing = items ? items.filter((i) => i.price == null).length : 0;

  return (
    <>
      <Top title="Catalog" back="#/" />
      <main>
        <p className="muted">Proposals only use products from this list, with your prices. Put key specs in each item (channels, watts, coverage, ports) so the fit checks have something to check against.</p>
        {missing > 0 && <div className="check warn">{missing} item{missing === 1 ? ' has' : 's have'} no price yet. Proposals show [PRICE] for those.</div>}
        {msg && <div className="check">{msg}</div>}

        {edit && (
          <form className="card" onSubmit={save}>
            <h2>{edit.id ? 'Edit item' : 'New item'}</h2>
            <div className="grid2">
              <label className="f">Category
                <select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>
                  {['Network', 'Audio', 'Theater', 'Video', 'Wiring', 'Power', 'Labor', 'Other'].map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="f">Name<input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></label>
              <label className="f">Your cost ($)<input inputMode="decimal" value={edit.cost ?? ''} onChange={(e) => setEdit({ ...edit, cost: e.target.value })} /></label>
              <label className="f">Customer price ($)<input inputMode="decimal" value={edit.price ?? ''} onChange={(e) => setEdit({ ...edit, price: e.target.value })} /></label>
            </div>
            <label className="f">Specs<textarea value={edit.specs} onChange={(e) => setEdit({ ...edit, specs: e.target.value })} /></label>
            <div className="row">
              <button className="btn pri" type="submit">Save</button>
              <button className="btn ghost" type="button" onClick={() => setEdit(null)}>Cancel</button>
              <span className="grow" />
              {edit.id && <button className="btn danger" type="button" onClick={async () => { await db.catalog.delete(edit.id); await markConfigDirty('catalog'); syncSoon(); setEdit(null); }}>Delete</button>}
            </div>
          </form>
        )}

        <section className="card" style={{ overflowX: 'auto' }}>
          <table className="cat">
            <thead><tr><th>Item</th><th className="num">Cost</th><th className="num">Price</th></tr></thead>
            <tbody>
              {items && items.map((i) => (
                <tr key={i.id} onClick={() => setEdit({ ...i })} style={{ cursor: 'pointer' }}>
                  <td><b>{i.name}</b><br /><span className="muted">{i.category} · {i.specs}</span></td>
                  <td className="num">{money(i.cost)}</td>
                  <td className="num">{money(i.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <div className="row">
          <button className="btn pri" onClick={() => setEdit({ ...blank })}>+ Add item</button>
          <button className="btn ghost" onClick={exportJson}>Export</button>
          <label className="btn ghost photo-btn">Import<input type="file" accept="application/json" onChange={importJson} /></label>
        </div>
      </main>
    </>
  );
}
