/* every form in the household book */
import { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { Sheet, done } from '../components/Sheet.jsx';
import { Amt, Btn, Card, Inp, Options, Row, Seg, Sel, Sum, walletList } from '../components/parts.jsx';
import { FREQ, INC, L, P, addD, addM, bal, calc, cats, date, money, nextOf, owed, r2, saved, today, uid } from '../lib/core.js';
import { guessCategory } from '../lib/book.js';
import { now, runDue, sortTx } from '../lib/session.js';
import { closeSheet, go, openSheet, toast, ui } from '../lib/ui.js';

const SAVED = () => L('Changes saved');
/* a sample name keeps its translation unless the person types a new one */
const keepName = (typed, x) => (x && typed === L(x.name) ? x.name : typed.trim());
const inDays = (n, v) => v || addD(today(), n);

/* takes an item out of a list and offers to put it back */
const remove = (list, id) => () => {
  const i = list.findIndex(x => x.id === id),
    [x] = list.splice(i, 1);
  done(L('Deleted'), () => list.splice(i, 0, x));
};
const record = (type, x) => {
  P.tx.push({ id: uid(), date: today(), time: now(), type, note: '', ...x });
  sortTx();
};

/* ---- money in and out ---- */
const TxFields = ({ type, x = {} }) => {
  const income = type === 'in',
    list = income ? INC : type === 'save' ? ['Savings'] : type === 'move' ? ['Transfer'] : cats();
  return (
    <>
      <Amt n="amt" l={L('Amount')} v={x.amt} big data-focus />
      <Inp
        n="name"
        l={income ? L('Source') : L('Shop or payee')}
        v={x.name && L(x.name)}
        required
        maxLength="120"
        onChange={ev => {
          const cat = !x.id && guessCategory(ev.target.value, type),
            box = ev.target.form.cat;
          if (cat && !box.dataset.chosen) box.value = cat;
        }}
      />
      <div className="two">
        <Sel
          onChange={ev => (ev.target.dataset.chosen = '1')}
          n="cat" l={L('Category')} list={list} v={x.cat || (income ? 'Salary' : 'Groceries')} />
        <Sel n="acc" l={income ? L('Paid into') : L('Paid with')} list={walletList()} v={x.acc} />
      </div>
      <Inp n="date" l={L('Date')} v={x.date || today()} type="date" required max={today()} />
      <details className="more">
        <summary>{L('More details')}</summary>
        <div className="fm">
          <Inp n="time" l={L('Time')} v={x.time || now()} type="time" required />
          <Inp n="note" l={L('Note or tags (optional)')} v={[x.note, x.tags].filter(Boolean).join(' ')} />
          {!x.id && <Sel n="rep" l={L('Repeats')} list={[['', L('Does not repeat')], ...FREQ.slice(0, 4)]} />}
          {!!x.tax && (
            <p className="note">
              {L('Tax')} {money(x.tax)}
            </p>
          )}
          {!!x.items?.length && (
            <Card t={L('Items')}>
              {x.items.map((i, k) => (
                <Row key={k} a={i.name}>
                  <b>{money(+i.price)}</b>
                </Row>
              ))}
            </Card>
          )}
          {x.img && <img src={x.img} alt={L('Receipt')} style={{ maxWidth: '60%', borderRadius: 8, margin: 'auto' }} />}
        </div>
      </details>
    </>
  );
};

export const AddSheet = () => {
  const [type, setType] = useState('out'),
    income = type === 'in';
  const [twin, setTwin] = useState('');
  const add = d => {
    const same = P.tx.find(y => y.type === type && y.amt === r2(+d.amt) && y.date === d.date && y.name.toLowerCase() === d.name.trim().toLowerCase());
    if (same && twin !== same.id) {
      setTwin(same.id);
      return L('You already wrote this down for this day. Press save again to keep both.');
    }
    const x = { id: uid(), type, amt: r2(+d.amt), name: d.name.trim(), cat: d.cat, acc: d.acc, date: d.date, time: d.time, note: d.note };
    P.tx.push(x);
    if (d.rep) {
      const r = { id: uid(), type, name: x.name, amt: x.amt, cat: x.cat, acc: x.acc, freq: d.rep, next: x.date, day: +x.date.slice(8) };
      r.next = nextOf(r);
      r.sub = x.cat === 'Subscriptions';
      if (income && !P.rec.some(z => z.payday)) r.payday = true;
      x.rec = r.id;
      P.rec.push(r);
    }
    sortTx();
    runDue();
    done(income ? L('Income saved') : L('Expense saved'));
  };
  return (
    <Sheet t={income ? L('Add income') : L('Add expense')} save={add} go={income ? L('Save income') : L('Save expense')}>
      <Seg
        items={[
          ['out', L('Expense')],
          ['in', L('Income')]
        ]}
        value={type}
        onPick={setType}
      />
      {!income && (
        <Btn
          c="w"
          onClick={() => {
            closeSheet();
            go('scan');
          }}
        >
          <Icon n="scan" />
          {L('Scan a receipt')}
        </Btn>
      )}
      <TxFields key={type} type={type} />
    </Sheet>
  );
};

export const TxSheet = ({ x }) => (
  <Sheet
    t={L('Edit')}
    go={L('Save changes')}
    del={remove(P.tx, x.id)}
    save={d => {
      Object.assign(x, { amt: r2(+d.amt), name: keepName(d.name, x), cat: d.cat, acc: d.acc, date: d.date, time: d.time, note: d.note, tags: '' });
      sortTx();
      done(SAVED());
    }}
  >
    <TxFields type={x.type} x={x} />
  </Sheet>
);

/* ---- first steps ---- */
export const PaydaySheet = () => (
  <Sheet
    t={L('When are you paid?')}
    save={d => {
      const pay = { type: 'in', payday: true, name: 'Pay', cat: 'Salary', amt: +d.amt, freq: d.freq, next: d.next, day: +d.next.slice(8) };
      P.rec = [...P.rec.filter(r => !r.payday), { id: uid(), acc: P.acc[0].id, ...pay }];
      done(SAVED());
    }}
  >
    <Amt n="amt" l={L('Pay after tax')} big />
    <Sel n="freq" l={L('How often')} list={['Biweekly', 'Weekly', 'Monthly']} />
    <Inp n="next" l={L('Next payday')} v={inDays(14)} type="date" required min={addD(today(), 1)} />
  </Sheet>
);
export const MoneySheet = () => (
  <Sheet
    t={L('How much money do you have today?')}
    save={d => {
      const a = P.acc[0];
      a.open = r2(a.open + (+d.b - bal(a)));
      P.st = { ...P.st, money: true };
      done(SAVED());
    }}
  >
    <Amt n="b" l={L('Amount')} big />
    <p className="note">{L('Count your bank balance and cash. You can split it into wallets later.')}</p>
  </Sheet>
);
export const HowSheet = () => {
  const c = calc(),
    names = debt =>
      c.due
        .filter(u => !!u.debt === debt)
        .map(u => L(u.name))
        .join(', ');
  return (
    <Sheet t={L('Safe to spend')}>
      <Card>
        <Row a={L('In your wallets')} b={L('Credit cards are not counted')}>
          <Sum v={money(c.cash)} />
        </Row>
        <Row a={L('Bills before payday')} b={names(false)}>
          <Sum v={'−' + money(c.bills)} />
        </Row>
        <Row a={L('Debt payments before payday')} b={names(true)}>
          <Sum v={'−' + money(c.debt)} />
        </Row>
        <Row a={L('Savings still to set aside')}>
          <Sum v={'−' + money(c.keep)} />
        </Row>
        <Row a={L('Safe to spend')}>
          <Sum v={money(c.free)} />
        </Row>
        <Row a={L('Days until payday')} b={date(c.pay.next)}>
          <Sum v={'÷ ' + c.days} />
        </Row>
      </Card>
      <p className="lead c">{L('{0} a day', money(c.daily))}</p>
    </Sheet>
  );
};

/* ---- plans ---- */
export const BudgetSheet = ({ k }) => (
  <Sheet
    t={L('Monthly budget')}
    go={L('Save budget')}
    del={
      k &&
      (() => {
        const v = P.bud[k];
        delete P.bud[k];
        done(L('Deleted'), () => (P.bud[k] = v));
      })
    }
    save={d => {
      if (+d.a > 0) P.bud[k || d.cat] = +d.a;
      done(L('Budget saved'));
    }}
  >
    {k ? <p className="b">{L(k)}</p> : <Sel n="cat" l={L('Category')} list={cats().filter(c => !P.bud[c])} />}
    <Amt n="a" l={L('Limit a month')} v={P.bud[k]} big />
  </Sheet>
);
export const SavingSheet = () => (
  <Sheet
    t={L('Monthly saving')}
    save={d => {
      P.plan = { ...P.plan, save: +d.a };
      done(SAVED());
    }}
  >
    <Amt n="a" l={L('I want to save each month')} v={P.plan?.save} big />
  </Sheet>
);
export const GoalSheet = ({ g }) => (
  <Sheet
    t={g ? L('Edit goal') : L('New goal')}
    go={L('Save goal')}
    del={g && remove(P.goals, g.id)}
    save={d => {
      const target = Math.max(1, +d.target);
      if (g) Object.assign(g, { open: r2(g.open + (+d.open - saved(g))), name: keepName(d.name, g), target, by: d.by });
      else P.goals.push({ id: uid(), name: d.name.trim(), target, open: +d.open, by: d.by });
      done(L('Goal saved'));
    }}
  >
    <Inp n="name" l={L('Goal name')} v={g && L(g.name)} required />
    <div className="two">
      <Amt n="target" l={L('Target')} v={g?.target} />
      <Amt n="open" l={L('Saved already')} v={g ? saved(g) : 0} />
    </div>
    <Inp n="by" l={L('Target date')} v={g?.by || addM(today(), 6)} type="date" required />
  </Sheet>
);
export const GoalMoneySheet = ({ g }) => (
  <Sheet
    t={L('Add money')}
    go={L('Add money')}
    save={d => {
      record('save', { amt: +d.a, cat: 'Savings', name: g.name, acc: d.acc, goal: g.id });
      done(L('Added to {0}', L(g.name)));
    }}
  >
    <p className="b">{L(g.name)}</p>
    <Amt n="a" l={L('Amount')} big />
    <Sel n="acc" l={L('From')} list={P.acc.filter(a => a.type !== 'Credit card').map(a => [a.id, `${L(a.name)} ${money(bal(a))}`])} />
  </Sheet>
);
export const BillSheet = ({ r }) => {
  const x = r || { type: 'out', freq: 'Monthly', cat: 'Utilities' },
    [freq, setFreq] = useState(x.freq);
  return (
    <Sheet
      t={r ? L('Edit') : L('New bill')}
      del={r && !r.payday && remove(P.rec, r.id)}
      save={d => {
        const z = {
          name: keepName(d.name, r),
          amt: +d.amt,
          cat: d.cat,
          acc: d.acc,
          freq: d.freq,
          next: d.next,
          day: +d.next.slice(8),
          every: +d.every || 14,
          sub: !!d.sub || d.cat === 'Subscriptions',
          unused: !!d.unused
        };
        r ? Object.assign(r, z) : P.rec.push({ id: uid(), type: 'out', ...z });
        runDue();
        done(SAVED());
      }}
    >
      <Amt n="amt" l={L('Amount')} v={x.amt} big />
      <Inp n="name" l={L('Name')} v={x.name && L(x.name)} required />
      <div className="two">
        <Sel n="cat" l={L('Category')} list={x.type === 'in' ? INC : cats()} v={x.cat} />
        <Sel n="acc" l={L('Wallet')} list={walletList()} v={x.acc} />
      </div>
      <div className="two">
        <label>
          {L('Repeats')}
          <select name="freq" id="f-freq" value={freq} onChange={ev => setFreq(ev.target.value)}>
            <Options list={FREQ} />
          </select>
        </label>
        <Inp n="next" l={L('Next date')} v={x.next || inDays(7)} type="date" required min={today()} />
      </div>
      {freq === 'Custom' && <Inp n="every" l={L('For custom: every how many days')} v={x.every || 14} type="number" min="1" max="400" required />}
      {x.type === 'out' &&
        [
          ['sub', L('This is a subscription')],
          ['unused', L('I do not use it any more')]
        ].map(([n, text]) => (
          <label className="row nt" key={n}>
            <span className="g">
              <b>{text}</b>
            </span>
            <input className="sw" type="checkbox" name={n} defaultChecked={x[n]} />
          </label>
        ))}
    </Sheet>
  );
};
export const DebtSheet = ({ g }) => (
  <Sheet
    t={g ? L('Edit') : L('Add a debt')}
    del={g && remove(P.debts, g.id)}
    save={d => {
      const z = { kind: d.kind, rate: +d.rate, min: +d.min, due: d.due };
      if (g) Object.assign(g, z, { open: r2(g.open + (+d.o - owed(g))), name: keepName(d.name, g) });
      else P.debts.push({ id: uid(), name: d.name.trim(), open: +d.o, ...z });
      done(SAVED());
    }}
  >
    <Inp n="name" l={L('Name')} v={g && L(g.name)} required />
    <Sel n="kind" l={L('Type')} list={['Student loan', 'Credit card debt', 'Personal loan', 'Buy now, pay later']} v={g?.kind} />
    <div className="two">
      <Amt n="o" l={L('Owed now')} v={g && owed(g)} />
      <Amt n="rate" l={L('Interest, %')} v={g?.rate ?? 0} max="100" />
    </div>
    <div className="two">
      <Amt n="min" l={L('Minimum payment')} v={g?.min} />
      <Inp n="due" l={L('Next due date')} v={inDays(14, g?.due)} type="date" required />
    </div>
  </Sheet>
);
export const PaymentSheet = ({ g }) => {
  const earlier = P.tx.filter(x => x.debt === g.id).slice(0, 6);
  return (
    <Sheet
      t={L('Record a payment')}
      go={L('Save payment')}
      save={d => {
        record('out', { amt: +d.a, cat: 'Debt', name: g.name, acc: d.acc, debt: g.id });
        g.due = addM(g.due, 1);
        done(L('Payment saved'));
      }}
    >
      <Amt n="a" l={L('Amount')} v={Math.min(g.min, owed(g))} big max={owed(g)} />
      <Sel n="acc" l={L('Paid with')} list={walletList()} />
      {!!earlier.length && (
        <Card t={L('Earlier payments')}>
          {earlier.map(x => (
            <Row key={x.id} a={date(x.date)}>
              <b>{money(x.amt)}</b>
            </Row>
          ))}
        </Card>
      )}
    </Sheet>
  );
};
export const SplitSheet = () => (
  <Sheet
    t={L('Split a bill')}
    go={L('Split it')}
    save={d => {
      const others = d.p
        .split(',')
        .map(x => x.trim())
        .filter(Boolean);
      P.splits.unshift({
        id: uid(),
        name: d.name.trim(),
        total: +d.a,
        date: today(),
        ppl: [{ n: 'You', paid: true }, ...others.map(n => ({ n, paid: false }))]
      });
      done(L('Bill split'));
    }}
  >
    <Inp n="name" l={L('What was it for?')} required />
    <Amt n="a" l={L('Total')} big />
    <Inp n="p" l={L('Who else? Separate names with commas')} required placeholder="Priya, Tom" />
  </Sheet>
);
export const dropSplit = id => remove(P.splits, id)();

/* ---- wallets ---- */
export const openMove = a => {
  if (P.acc.length < 2) return toast(L('Add a second wallet to move money between them.'));
  openSheet(<MoveSheet a={a} />);
};
const MoveSheet = ({ a }) => {
  const card = a.type === 'Credit card';
  return (
    <Sheet
      t={card ? L('Pay off') : L('Move money')}
      save={d => {
        const [acc, to] = card ? [d.o, a.id] : [a.id, d.o];
        record('move', { amt: +d.a, cat: 'Transfer', name: 'Transfer', acc, to });
        done(L('Saved'));
      }}
    >
      <Amt n="a" l={L('Amount')} v={card ? Math.max(0, -bal(a)) : ''} big />
      <Sel n="o" l={card ? L('From') : L('To')} list={walletList(P.acc.filter(x => x !== a))} />
      <p className="note">{L('This records the move in the app. It does not move real money.')}</p>
    </Sheet>
  );
};
export const WalletSheet = ({ a }) => (
  <Sheet
    t={a ? L('Edit') : L('Add a wallet')}
    del={
      a &&
      P.acc.length > 1 &&
      (() => {
        if (P.tx.some(x => x.acc === a.id || x.to === a.id)) {
          closeSheet();
          return toast(L('This wallet has history, so it stays. Set it to zero instead.'));
        }
        P.acc = P.acc.filter(x => x !== a);
        ui.wallet = null;
        done(L('Deleted'));
      })
    }
    save={d => {
      const z = { name: keepName(d.name, a), type: d.type, due: d.due };
      if (a) Object.assign(a, z, { open: r2(a.open + (+d.b - bal(a))) });
      else {
        const n = { id: uid(), open: +d.b, ...z };
        P.acc.push(n);
        ui.wallet = n.id;
      }
      done(L('Wallet saved'));
    }}
  >
    <Inp n="name" l={L('Name')} v={a && L(a.name)} required />
    <Sel n="type" l={L('Type')} list={['Bank account', 'Debit card', 'Credit card', 'Cash', 'Digital wallet']} v={a?.type} />
    <Inp n="b" l={L('Balance now')} v={a ? bal(a) : 0} type="number" step="0.01" required />
    <Inp n="due" l={L('For a credit card: payment due')} v={a?.due} type="date" />
  </Sheet>
);
export const CategorySheet = () => (
  <Sheet
    t={L('Add a category')}
    save={d => {
      const n = d.n.trim();
      if (n && !cats().includes(n)) P.cats.push(n);
      done(L('Category added'));
    }}
  >
    <Inp n="n" l={L('Name')} required maxLength="24" />
  </Sheet>
);
