import React from 'react';
import { tiers, money, review, coverage, depositRates, adjustDeposit } from '../review.js';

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
      <h3>Deposit coverage · internal only</h3>
      <p className="muted">
        Compare the deposit alone with dealer costs, supplies and other expenses due before completion.
        Enter freight or advances below if already budgeted in your costs. Enter 0 if none.
        This check does not change profit. Each new draft starts at 50% of the pre-tax subtotal.
      </p>
      <label className="f">
        Other upfront expenses excluding equipment and supplies ($)
        <input type="number" min="0" step="0.01" inputMode="decimal" value={costs.upfront ?? ''}
          onChange={e => {
            const upfront = e.target.value;
            setJob(j => ({ ...j, directCosts: { ...j.directCosts, upfront } }));
          }} />
      </label>
      {options && products && (
        <>
          <p className="muted">
            Gross margin uses pre-tax sales. Supplies count at the billed amount. Payments do not change
            profit. Missing costs stay pending.
          </p>
          <div className="margins">
            {tiers.map((t) => {
              const o = options[t],
                r = review(o, products, costs),
                check = coverage(o, r.breakdown.Equipment, costs.upfront);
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
                  <label className="f">
                    {t.toUpperCase()} deposit
                    <select value={o.depositRate} onChange={e => {
                      const rate = Number(e.target.value);
                      setJob(j => ({ ...j, proposal: adjustDeposit(j.proposal, t, rate) }));
                    }}>
                      {depositRates.map(rate => <option key={rate} value={rate}>{rate}%</option>)}
                    </select>
                  </label>
                  <div>Due at approval · {money(o.deposit)}</div>
                  {o.deposit < Math.round(o.subtotal * o.depositRate / 100) && <small>Capped at unpaid balance</small>}
                  <div role="status" className={check?.gap === 0 ? 'check' : 'check warn'}>
                    {!check ? (r.breakdown.Equipment == null
                      ? 'Coverage pending. Check missing dealer costs in Catalog.'
                      : 'Coverage pending. Confirm other upfront expenses or enter 0.')
                      : check.gap === 0 ? 'Covers ' + money(check.needed) + ' in upfront costs.'
                      : money(check.gap) + ' uncovered. ' + (check.suggested
                        ? 'Recommended deposit ' + check.suggested + '%.'
                        : 'Even the maximum deposit falls short. Review pricing and payment terms.')}
                  </div>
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
