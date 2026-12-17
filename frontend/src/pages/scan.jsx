/* receipts: take a photo, check what was read, save it as an expense or a claim */
import { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { Alert, Amt, Btn, Card, Head, IconBtn, Inp, Lk, Pill, Sel, TaxField, readRate, walletList } from '../components/parts.jsx';
import { change, me } from '../lib/company.js';
import { B, L, P, S, cats, date, money, r2, sum, taxRates, today, uid } from '../lib/core.js';
import { readReceipt, sampleReceipt, shrink } from '../lib/receipt.js';
import { now, save, sortTx } from '../lib/session.js';
import { formData, go, setUi, toast, ui } from '../lib/ui.js';

const trySample = () => {
  const r = sampleReceipt(),
    mine = { stage: 'read', img: r.img };
  setUi({ scan: mine });
  setTimeout(() => ui.scan === mine && setUi({ scan: { stage: 'check', ...r } }), 1600);
};
const typeIt = () =>
  setUi({ scan: { stage: 'check', d: { name: '', date: today(), total: '', tax: '', cat: S.ws === 'business' ? B.cats.at(-1) : 'Groceries', items: [] } } });

export const Scan = () => {
  const s = ui.scan;
  if (!s)
    return (
      <>
        <Head t={L('Scan a receipt')} />
        <label className="drop">
          <Icon n="scan" />
          <b className="lead">{L('Take a photo or choose an image')}</b>
          <input type="file" id="file" accept="image/*" className="hide" onChange={ev => readReceipt(ev.target.files[0])} />
          <span className="btn p">{L('Choose a receipt')}</span>
        </label>
        <Btn c="w" onClick={typeIt}>
          {L('Type it in instead')}
        </Btn>
        <Lk c="c" onClick={trySample}>
          {L('Try it with a sample receipt')}
        </Lk>
        <p className="note">{L('You check every detail before anything is saved.')}</p>
      </>
    );
  if (s.stage === 'read')
    return (
      <>
        <Head t={L('Reading the receipt')} />
        <div className="shot go">
          <img src={s.img} alt="" />
        </div>
        <p role="status" className="b c">
          {L('Finding the shop, date, items and total…')}
        </p>
      </>
    );
  return <Check s={s} />;
};

const Check = ({ s }) => {
  const biz = S.ws === 'business',
    [d, setD] = useState(s.d),
    set = x => {
      const next = { ...d, ...x };
      s.d = next; // kept when the person looks at another page and comes back
      setD(next);
    },
    field = key => ({ value: d[key] ?? '', onChange: ev => set({ [key]: ev.target.value }), defaultValue: undefined }),
    setItem = (i, x) => set({ items: d.items.map((y, k) => (k === i ? { ...y, ...x } : y)) }),
    saved = biz ? B.claims.map(c => ({ amt: c.gross, date: c.date, name: c.name })) : P.tx,
    twin = saved.find(x => x.amt === +d.total && x.date === d.date),
    items = sum(d.items, i => +i.price || 0),
    near = x => Math.abs(x - d.total) < 0.005;
  /* the rate that comes closest to the tax printed on the receipt */
  const shown = +s.d.tax && s.d.total > s.d.tax ? (s.d.tax / (s.d.total - s.d.tax)) * 100 : null,
    likely = shown === null ? [S.vat, S.pst] : [...taxRates()].sort((a, b) => Math.abs(a[0] + a[1] - shown) - Math.abs(b[0] + b[1] - shown))[0];
  const submit = async ev => {
    ev.preventDefault();
    const form = formData(ev.target);
    if (biz) {
      const claim = { who: form.who, name: d.name.trim(), gross: r2(+d.total), ...readRate(form), date: d.date, cat: d.cat };
      if (!(await change('claim.send', { claim }))) return;
      setUi({ scan: null, claims: 'All' });
      go('claims');
      return toast(L('Claim sent'));
    }
    const img = s.img && (await shrink(s.img));
    P.tx.push({
      id: uid(),
      date: d.date,
      time: now(),
      type: 'out',
      amt: r2(+d.total),
      cat: d.cat,
      name: d.name.trim(),
      acc: form.acc,
      tax: +d.tax || 0,
      items: d.items.filter(i => i.name).map(i => ({ name: i.name, price: +i.price || 0 })),
      img: img || undefined,
      note: ''
    });
    sortTx();
    Object.assign(ui, { scan: null, q: '', month: 0 });
    save();
    go('book');
    toast(L('Expense saved'));
  };
  return (
    <>
      <Head t={L('Check the details')} />
      {s.note && <Alert l="warn">{s.note}</Alert>}
      {twin && <Alert l="warn">{L('This looks like one you already saved: {0}, {1}, {2}.', L(twin.name), date(twin.date), money(twin.amt))}</Alert>}
      <form className="fm" onSubmit={submit}>
        {s.img && (
          <details className="card">
            <summary className="b">{L('Show the receipt')}</summary>
            <img src={s.img} alt={L('Receipt')} style={{ maxWidth: '100%', maxHeight: 420, display: 'block', margin: '12px auto 0' }} />
          </details>
        )}
        <section className="card fm">
          <Amt n="total" l={L('Total')} big {...field('total')} />
          <Inp n="name" l={L('Shop')} required {...field('name')} />
          <div className="two">
            <Inp n="date" l={L('Date')} type="date" required max={today()} {...field('date')} />
            {!biz && <Amt n="tax" l={L('Tax')} required={false} {...field('tax')} />}
          </div>
          {biz && <TaxField l={L('Tax in the total')} vat={likely[0]} pst={likely[1]} />}
          <div className="two">
            <Sel n="cat" l={L('Category')} list={biz ? B.cats : cats()} {...field('cat')} />
            {biz ? (
              <Sel n="who" l={L('Employee')} plain list={B.emp.map(x => x.name)} v={me().name} />
            ) : (
              <Sel n="acc" l={L('Paid with')} list={walletList()} v={d.acc} />
            )}
          </div>
        </section>
        <Card t={L('Items')} right={<Lk onClick={() => set({ items: [...d.items, { name: '', price: '' }] })}>{L('Add an item')}</Lk>}>
          <div className="fm">
            {d.items.map((x, i) => (
              <div className="it" key={i}>
                <input aria-label={L('Item')} value={x.name} onChange={ev => setItem(i, { name: ev.target.value })} />
                <input aria-label={L('Price')} type="number" step="0.01" value={x.price} onChange={ev => setItem(i, { price: ev.target.value })} />
                <IconBtn n="x" label={L('Delete')} onClick={() => set({ items: d.items.filter((_, k) => k !== i) })} />
              </div>
            ))}
          </div>
          {!!d.items.length && (
            <p className="sm b" style={{ marginTop: 10 }}>
              {near(items) || near(items + (+d.tax || 0)) ? (
                <Pill l="ok">{L('Items add up to the total.')}</Pill>
              ) : (
                L('Items add up to {0}. The total says {1}.', money(items), money(+d.total || 0))
              )}
            </p>
          )}
        </Card>
        <div className="two">
          <Btn onClick={() => setUi({ scan: null })}>{L('Start again')}</Btn>
          <button className="btn p">{biz ? L('Send claim') : L('Save expense')}</button>
        </div>
      </form>
    </>
  );
};
