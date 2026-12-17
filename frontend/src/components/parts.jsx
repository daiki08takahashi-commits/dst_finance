/* the small pieces every screen is built from */
import { useState } from 'react';
import { L, P, S, date, money, rateName, taxRates } from '../lib/core.js';
import { setUi, ui } from '../lib/ui.js';
import { Icon } from './Icon.jsx';
import { Title } from './Title.jsx';
import { useCount, useFill, useGlide } from './motion.js';

export const Head = ({ t, children }) => (
  <div className="head full">
    <h1>
      <Title>{t}</Title>
    </h1>
    {children}
  </div>
);
export const Hd = ({ t, children }) => (
  <div className="hd">
    <h2>
      <Title>{t}</Title>
    </h2>
    {children}
  </div>
);
export const Card = ({ t, right, c = '', children }) => (
  <section className={'card ' + c}>
    {t && <Hd t={t}>{right}</Hd>}
    {children}
  </section>
);
export const Btn = ({ c = '', children, ...rest }) => (
  <button type="button" className={'btn ' + c} {...rest}>
    {children}
  </button>
);
export const Lk = ({ c = '', children, ...rest }) => (
  <button type="button" className={'lk ' + c} {...rest}>
    {children}
  </button>
);
export const IconBtn = ({ n, label, c = '', ...rest }) => (
  <button type="button" className={'ib ' + c} aria-label={label} {...rest}>
    <Icon n={n} />
  </button>
);

/* a row of choices; items are keys, or [key, text] pairs */
export const Seg = ({ items, value, onPick, sub }) => {
  const box = useGlide('[aria-pressed=true]');
  return (
    <div className={'seg full ' + (sub ? 'sub' : '')} role="group" ref={box}>
      {items.map(x => {
        const [k, text] = Array.isArray(x) ? x : [x, L(x)];
        return (
          <button type="button" key={k} data-v={k} aria-pressed={k === value} onClick={() => onPick(k)}>
            {text}
          </button>
        );
      })}
    </div>
  );
};

const LEVEL = { ok: 'On track', warn: 'Watch', bad: 'Over' };
export const Pill = ({ l, children }) => (
  <span className={'st ' + l}>
    <i />
    {children || L(LEVEL[l])}
  </span>
);
export const Alert = ({ l, children }) => (
  <div className={'al ' + l}>
    <Icon n={l} />
    <p>{children}</p>
  </div>
);
export const Big = ({ v, dp = 2 }) => {
  const show = n => money(n, dp),
    ref = useCount(v, show);
  return (
    <p className="big" ref={ref}>
      {show(v)}
    </p>
  );
};
export const auto = v => (Math.abs(v) >= 1000 ? 0 : 2);

/* ---- circles. Ring: a full circle meter. Meter: a half circle. Donut: shares of a whole ---- */
const CIRCLE = 'M60 7a53 53 0 1 1-.01 0',
  HALF = 'M9 62a51 51 0 0 1 102 0';
const Arc = ({ p, l, d }) => {
  const part = Math.max(0, Math.min(100, p)),
    ref = useFill(part);
  return <path ref={ref} className={'arc ' + l} d={d} pathLength="100" style={{ strokeDashoffset: 100 - part, opacity: part < 0.5 ? 0 : 1 }} />;
};
export const Ring = ({ p, l, c = '', children }) => (
  <div className={'ring ' + c}>
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <path className="trk" d={CIRCLE} />
      <Arc p={p} l={l} d={CIRCLE} />
    </svg>
    <div>{children}</div>
  </div>
);
export const PctRing = ({ p, l }) => (
  <Ring p={p} l={l}>
    <b>{Math.round(p)}%</b>
  </Ring>
);
export const Meter = ({ p, l, children }) => (
  <div className="ring half">
    <svg viewBox="0 0 120 70" aria-hidden="true">
      <path className="trk" d={HALF} />
      <Arc p={p} l={l} d={HALF} />
    </svg>
    <div>{children}</div>
  </div>
);
export const Donut = ({ shares, on, children }) => {
  const total = shares.reduce((a, b) => a + b, 0);
  let start = 0;
  return (
    <div className="ring big1 turn">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {!total && <path className="trk" d={CIRCLE} />}
        {shares.map((x, i) => {
          if (!x) return null;
          const w = (x / total) * 100,
            from = start;
          start += w;
          return (
            <path
              key={i}
              className={`sl k${i + 1} ${on != null && on !== i ? 'dim' : ''}`}
              d={CIRCLE}
              pathLength="100"
              style={{ strokeDasharray: `${Math.max(0.6, w - (w < 99 ? 1 : 0))} 100`, strokeDashoffset: -from }}
            />
          );
        })}
      </svg>
      <div>{children}</div>
    </div>
  );
};

/* a section that opens and closes, to keep long pages short; one is open at a time */
export const Fold = ({ id, t, sub, children }) => (
  <details className="card fold" open={ui.fold === id}>
    <summary
      onClick={ev => {
        ev.preventDefault();
        setUi({ fold: ui.fold === id ? '' : id });
      }}
    >
      <span className="g">
        <b>{t}</b>
        {sub && <span className="mute sm">{sub}</span>}
      </span>
      <Icon n="nx" />
    </summary>
    <div className="fb">{children}</div>
  </details>
);

export const Row = ({ a, b, icon, mark = '', c = '', onClick, children, ...rest }) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={'row ' + c} onClick={onClick} type={onClick && 'button'} {...rest}>
      {icon && (
        <span className={'ic ' + mark}>
          <Icon n={icon} />
        </span>
      )}
      <span className="g">
        <b>{a}</b>
        {b && <span className="mute sm">{b}</span>}
      </span>
      {children}
    </Tag>
  );
};
export const Sum = ({ v, under, c = '' }) => (
  <span className="r nw">
    <b className={c}>{v}</b>
    {under && (
      <span className="mute sm" style={{ display: 'block' }}>
        {under}
      </span>
    )}
  </span>
);
export const Empty = ({ t, children }) => (
  <div className="empty">
    <p className="mute">{t}</p>
    {children}
  </div>
);
export const MonthNav = ({ label, onMove, last, title }) => (
  <div className="mnav">
    <IconBtn n="pv" label={L('Earlier')} onClick={() => onMove(-1)} />
    {title ? (
      <h2>
        <Title>{label}</Title>
      </h2>
    ) : (
      <b className="b">{label}</b>
    )}
    <IconBtn n="nx" label={L('Later')} disabled={last} onClick={() => onMove(1)} />
  </div>
);
export const Switch = ({ label, small, green, ...rest }) => (
  <label className="row" style={{ cursor: 'pointer' }}>
    <span className="g">
      <b>{label}</b>
      {small}
    </span>
    <input type="checkbox" className={'sw ' + (green ? 'gr' : '')} {...rest} />
  </label>
);
export const walletName = id => L(P.acc.find(a => a.id === id)?.name || '');
export const dueOn = d => L('Due {0}', date(d));

/* ---- form fields ---- */
export const Inp = ({ n, l, v = '', note, ...rest }) => (
  <label>
    {l}
    <input name={n} id={'f-' + n} defaultValue={v} {...rest} />
    {note && <span className="note">{note}</span>}
  </label>
);
export const Amt = ({ big, ...rest }) => (
  <Inp type="number" inputMode="decimal" step="0.01" min="0" required className={big ? 'hug' : undefined} {...rest} />
);
/* options are keys, or [key, text] pairs */
export const Options = ({ list, plain }) =>
  list.map(x => {
    const [k, text] = Array.isArray(x) ? x : [x, plain ? x : L(x)];
    return (
      <option key={k} value={k}>
        {text}
      </option>
    );
  });
export const Sel = ({ n, l, list, v, plain, ...rest }) => (
  <label>
    {l}
    <select name={n} id={'f-' + n} defaultValue={v} {...rest}>
      <Options list={list} plain={plain} />
    </select>
  </label>
);
/* the rates of the chosen country or province, or any other rate */
export const rateKey = (vat, pst) => `${vat}|${pst || 0}`;
export const readRate = d => {
  const [vat, pst] = d.rate === 'other' ? [+d.vat || 0, +d.pst || 0] : d.rate.split('|').map(Number);
  return { vat, pst };
};
export const TaxField = ({ l, vat, pst }) => {
  const rates = taxRates(),
    known = rates.some(r => r[0] === vat && r[1] === (pst || 0)),
    [pick, setPick] = useState(known ? rateKey(vat, pst) : 'other');
  return (
    <>
      <label>
        {l}
        <select name="rate" id="f-rate" value={pick} onChange={ev => setPick(ev.target.value)}>
          <Options list={[...rates.map(r => [rateKey(...r), rateName(r)]), ['other', L('Another rate')]]} />
        </select>
      </label>
      {pick === 'other' && (
        <div className="two">
          <Amt n="vat" l={L('VAT, %')} v={vat} step="0.001" max="100" />
          {S.region === 'Canada' && <Amt n="pst" l={L('Provincial tax, %')} v={pst || 0} step="0.001" max="100" />}
        </div>
      )}
    </>
  );
};
export const walletList = (list = P.acc) => list.map(a => [a.id, L(a.name)]);
