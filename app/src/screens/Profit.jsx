import React from 'react';
import { tiers, money, review } from '../review.js';

export default function Profit({ job, setJob, products, options }) {
  const costs = job.directCosts || {};
  return (
    <section className="card">
      <h2>Project profitability</h2>
      <span className="muted">
        Internal only · Enter your cost per hour, separate from customer billing. Include travel time and
        mileage in the trip cost. Enter zero where none applies.
      </span>
      <div className="grid2">
        {Object.entries({
          owner: 'Installer cost per hour',
          helper: 'Helper cost per hour',
          travel: 'Travel cost for job',
          other: 'Other direct costs',
        }).map(([key, name]) => (
          <label className="f" key={key}>
            {name} ($)
            <input
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              value={costs[key] ?? ''}
              onChange={(e) => {
                const value = e.target.value;
                setJob((j) => ({ ...j, directCosts: { ...j.directCosts, [key]: value } }));
              }}
            />
          </label>
        ))}
      </div>
      {options && products && (
        <>
          <p className="muted">
            Gross margin uses pre-tax sales. Supplies count at the billed amount. Payments do not change
            profit. Missing costs stay pending.
          </p>
          <div className="margins">
            {tiers.map((t) => {
              const o = options[t],
                r = review(o, products, costs);
              return (
                <div key={t} className="profit">
                  <h3>{t.toUpperCase()}</h3>
                  <small>Gross profit</small>
                  <strong style={{ color: r.profit < 0 ? 'var(--warn)' : 'var(--dusk)' }}>
                    {money(r.profit)}
                  </strong>
                  <b>{r.margin ?? 'Check costs'}</b>
                  {Object.entries({ Sales: o.subtotal, ...r.breakdown }).map(([k, v]) => (
                    <div className="row" key={k}>
                      <span className="grow">{k}</span>
                      {money(v)}
                    </div>
                  ))}
                  {r.profit < 0 && <div className="check warn">Below direct cost</div>}
                  {r.warnings.map((w, i) => (
                    <div key={i} className="check warn">
                      {w}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          <small>
            Checks sum listed equipment by option. Verify each room, wiring, speaker loads, PoE standards and
            existing hardware separately.
          </small>
        </>
      )}
    </section>
  );
}
