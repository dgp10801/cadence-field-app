import { library, plan, readImport, capacity, columns } from '../products.js';
import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, markConfigDirty } from '../db.js';
import { syncSoon } from '../sync.js';
import { Top } from '../App.jsx';

const money = (n) =>
  n == null || n === ''
    ? '—'
    : `$${Number(n).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const blank = { category: 'Network', name: '', specs: '', cost: '', price: '' };

export default function Catalog() {
  const items = useLiveQuery(() => db.catalog.orderBy('category').toArray(), []);
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState('');

  const [query, search] = useState('');
  const [pending, preview] = useState(null);
  const [filter, choose] = useState(false);
  const visible = (items || []).filter(
    (i) =>
      (!filter || i.cost == null || i.price == null) &&
      columns.some((k) =>
        String(i[k] ?? '')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
  );

  async function apply(batch) {
    try {
      await db.transaction('rw', db.catalog, db.meta, async () => {
        const current = await db.catalog.orderBy('category').toArray();
        if (JSON.stringify(current) !== batch.before) throw Error('Catalog changed. Review again.');
        await db.catalog.bulkPut(batch.updates);
        await markConfigDirty('catalog');
      });
      syncSoon();
      setEdit(null);
      setMsg('Saved ' + batch.updates.length + (batch.updates.length === 1 ? ' product.' : ' products.'));
    } catch (e) {
      setMsg(e.message);
    }
    preview(null);
  }
  function prepare(rows, starter = false, single = false) {
    try {
      const batch = { ...plan(rows, items, starter), before: JSON.stringify(items) };
      setMsg('');
      if (!batch.updates.length) return setMsg('All starter products are already present.');
      if (single && (rows[0].id || batch.added)) return apply(batch);
      preview(batch);
    } catch (err) {
      setMsg(err.message);
    }
  }
  function save(e) {
    e.preventDefault();
    prepare([edit], false, true);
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
      if (f.size > 2000000) throw Error('Choose a file under 2 MB.');
      prepare(readImport(await f.text(), /\.csv$/i.test(f.name)));
    } catch (err) {
      setMsg(`Import failed: ${err.message}`);
    }
  }

  const missing = items ? items.filter((i) => i.price == null).length : 0;

  return (
    <>
      <Top title="Catalog" back="#/" />
      <main>
        <p className="muted">
          Proposals only use products from this list, with your prices. Put key specs in each item (channels,
          watts, coverage, ports) so the fit checks have something to check against.
        </p>
        {missing > 0 && (
          <div className="check warn">
            {missing} item{missing === 1 ? ' has' : 's have'} no price yet. Set a cost and markup or a
            customer price before quoting.
          </div>
        )}
        {msg && <div className="check">{msg}</div>}

        {!edit && !pending && items && (
          <>
            <section className="card">
              <h2>Product library</h2>
              <input
                aria-label="Search products"
                placeholder="Find a model, SKU or supplier"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <div className="row">
                <button className="chip" aria-pressed={filter} onClick={() => choose(!filter)}>
                  {filter ? 'Show all' : 'Missing cost or price'}
                </button>
                <span className="muted">
                  {visible.length} of {items.length}
                </span>
              </div>
              <button className="btn dark" onClick={() => prepare(library, true)}>
                Review {library.length} starter models
              </button>
              <span className="muted">
                Use authorized data only. Starter models have no prices or dealer affiliation. Import costs
                per selling unit. Blank columns clear values, omitted columns keep them.
              </span>
              <a
                download="catalog.csv"
                href={'data:text/csv;charset=utf-8,' + encodeURIComponent(columns.join(',') + '\n')}
              >
                CSV template
              </a>
            </section>
          </>
        )}
        {pending && (
          <section className="card">
            <h2>Review products</h2>
            <b>
              {pending.added} new · {pending.updates.length - pending.added} updated
            </b>
            <div style={{ maxHeight: 320, overflow: 'auto' }}>
              {pending.updates.map((i) => (
                <p key={i.id}>
                  {i.name} · {i.supplier} {i.sku}
                  <br />
                  Cost {money(i.cost)} · Price {money(i.price)}
                </p>
              ))}
            </div>
            <button className="btn pri" onClick={() => apply(pending)}>
              Apply changes
            </button>
            <button className="btn ghost" onClick={() => preview(null)}>
              Cancel import
            </button>
          </section>
        )}
        {edit && !pending && (
          <form className="card" onSubmit={save}>
            <h2>{edit.id ? 'Edit item' : 'New item'}</h2>
            <div className="grid2">
              <label className="f">
                Category
                <select
                  value={edit.category}
                  onChange={(e) => setEdit({ ...edit, category: e.target.value })}
                >
                  {['Network', 'Audio', 'Theater', 'Video', 'Wiring', 'Power', 'Labor', 'Other'].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="f">
                Name
                <input
                  value={edit.name}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                  required
                />
              </label>
              <label className="f">
                Your cost ($)
                <input
                  inputMode="decimal"
                  value={edit.cost ?? ''}
                  onChange={(e) => setEdit({ ...edit, cost: e.target.value })}
                />
              </label>
              <label className="f">
                Customer price ($)
                <input
                  inputMode="decimal"
                  value={edit.price ?? ''}
                  onChange={(e) => setEdit({ ...edit, price: e.target.value })}
                />
              </label>
            </div>
            <div className="grid2">
              {Object.entries({
                brand: 'Brand',
                model: 'Model',
                supplier: 'Supplier',
                sku: 'Supplier SKU',
              }).map(([k, v]) => (
                <label key={k} className="f">
                  {v}
                  <input value={edit[k] ?? ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} />
                </label>
              ))}
            </div>
            <details>
              <summary>Compatibility per selling unit</summary>
              <div className="grid2">
                {Object.entries(capacity).map(([k, v]) => (
                  <label key={k} className="f">
                    {v}
                    <input
                      type="number"
                      min="0"
                      value={edit[k] ?? ''}
                      onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
            </details>
            <label className="f">
              Specs
              <textarea value={edit.specs} onChange={(e) => setEdit({ ...edit, specs: e.target.value })} />
            </label>
            <div className="row">
              <button className="btn pri" type="submit">
                Save
              </button>
              <button className="btn ghost" type="button" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <span className="grow" />
              {edit.id && (
                <button
                  className="btn danger"
                  type="button"
                  onClick={async () => {
                    await db.catalog.delete(edit.id);
                    await markConfigDirty('catalog');
                    syncSoon();
                    setEdit(null);
                  }}
                >
                  Delete
                </button>
              )}
            </div>
          </form>
        )}

        {!pending && !edit && (
          <>
            <div className="row">
              <button className="btn pri" onClick={() => setEdit({ ...blank })}>
                + Add item
              </button>
              <button className="btn ghost" onClick={exportJson}>
                Export
              </button>
              <label className="btn ghost photo-btn">
                Import
                <input type="file" accept=".csv,.json" onChange={importJson} />
              </label>
            </div>
            <section className="card" style={{ overflowX: 'auto' }}>
              <table className="cat">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Cost</th>
                    <th className="num">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((i) => (
                    <tr
                      key={i.id}
                      onClick={() => {
                        setEdit({ ...i });
                        window.scrollTo(0, 0);
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      <td>
                        <b>{i.name}</b>
                        <br />
                        <span className="muted">
                          {i.supplier} {i.sku} · {i.category} · {i.specs}
                        </span>
                      </td>
                      <td className="num">{money(i.cost)}</td>
                      <td className="num">{money(i.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </main>
    </>
  );
}
