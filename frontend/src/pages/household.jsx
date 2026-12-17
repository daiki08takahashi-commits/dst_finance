/* Home, Book, Insights, Plans, Wallets and Calendar */
import { Icon } from '../components/Icon.jsx';
import { save } from '../lib/session.js';
import { Alert, Big, Btn, Card, Donut, Empty, Fold, Head, Lk, Meter, MonthNav, Options, PctRing, Pill, Ring, Row, Seg, Sum, Switch, auto, dueOn } from '../components/parts.jsx';
import { cmp, groups, monthly, net, pair, pct, range, tips } from '../lib/book.js';
import { D, GK, L, P, S, addD, addM, alerts, bal, between, bom, bstat, budDay, calc, cats, daily, date, dfmt, diff, gOf, income, lvOf, mon, money, num, occ, owed, r2, saved, score, spend, sum, today } from '../lib/core.js';
import { go, openSheet, setUi, ui } from '../lib/ui.js';
import { openRestore } from './backup.jsx';
import {
  AddSheet,
  BillSheet,
  BudgetSheet,
  DebtSheet,
  GoalMoneySheet,
  GoalSheet,
  HowSheet,
  MoneySheet,
  PaydaySheet,
  PaymentSheet,
  SavingSheet,
  SplitSheet,
  TxSheet,
  WalletSheet,
  dropSplit,
  openMove
} from './sheets.jsx';

const AddTools = () => (
  <span className="acts">
    <a className="ib ln" href="#scan" aria-label={L('Scan a receipt')}>
      <Icon n="scan" />
    </a>
    <Btn c="p s add" onClick={() => openSheet(<AddSheet />)}>
      <Icon n="plus" />
      {L('Add')}
    </Btn>
  </span>
);
const askPayday = () => openSheet(<PaydaySheet />);

/* ================= home ================= */
export const Home = () => {
  const c = calc(),
    warning = !c.pay.none && alerts(c).find(x => x.l === 'bad'),
    steps = [
      [L('When are you paid?'), P.rec.some(r => r.payday), <PaydaySheet />],
      [L('How much money do you have today?'), !!P.st?.money, <MoneySheet />],
      [L('Add your rent and bills'), P.rec.some(r => r.type === 'out'), <BillSheet />],
      [L('Set a budget'), !!Object.keys(P.bud).length, <BudgetSheet />]
    ],
    showSteps = !P.demo && !P.st?.hide && steps.some(x => !x[1]),
    budgets = Object.keys(P.bud)
      .map(bstat)
      .sort((x, y) => y.p - x.p)
      .slice(0, 3);
  return (
    <>
      <Head t={S.name ? L('Hi {0}', S.name) : L('Home')}>
        <AddTools />
      </Head>
      <div className="col">
        <section className="hero">
          {c.pay.none ? (
            <>
              <p className="lead">{L('Add your payday to see what you can spend each day.')}</p>
              <Btn c="inv" onClick={askPayday}>
                {L('Add my payday')}
              </Btn>
            </>
          ) : (
            <>
              <Ring p={c.free > 0 ? (c.free / (c.free + c.used)) * 100 : 0} l={'h' + c.lv} c="xl">
                <span>{L('You can spend')}</span>
                <Big v={c.daily} dp={auto(c.daily)} />
                <span>{L('a day')}</span>
              </Ring>
              <p className="lead">{L('{0} days until payday', c.days)}</p>
              <Lk onClick={() => openSheet(<HowSheet />)}>{L('How this is worked out')}</Lk>
            </>
          )}
        </section>
        {warning && <Alert l={warning.l}>{warning.t}</Alert>}
      </div>
      <div className="col">
        {showSteps && (
          <Card
            t={L('Start your book')}
            right={
              <Lk
                onClick={() => {
                  P.st = { ...P.st, hide: true };
                  save();
                }}
              >
                {L('Hide')}
              </Lk>
            }
          >
            {steps.map(([text, finished, sheet]) => (
              <button type="button" className="row" key={text} disabled={finished} onClick={() => openSheet(sheet)}>
                <span className={'tick ' + (finished ? 'on' : '')}>{finished && <Icon n="ok" />}</span>
                <span className="g">
                  <b>{text}</b>
                </span>
                {!finished && <Icon n="nx" />}
              </button>
            ))}
            {!P.tx.length && <Lk onClick={openRestore}>{L('I have a backup to restore')}</Lk>}
          </Card>
        )}
        {!!budgets.length && (
          <Card
            t={L('Budgets')}
            right={
              <Lk
                onClick={() => {
                  ui.ins = 'Budgets';
                  go('insights');
                }}
              >
                {L('See all')}
              </Lk>
            }
          >
            <div className="rings">
              {budgets.map(x => (
                <button type="button" key={x.k} onClick={() => openSheet(<BudgetSheet k={x.k} />)}>
                  <PctRing p={x.p} l={x.lv} />
                  <b className="nm">{L(x.k)}</b>
                  <span className={'sm ' + (x.left < 0 ? 'tbad' : 'mute')}>
                    {x.left < 0 ? L('{0} over', money(-x.left, 0)) : L('{0} left', money(x.left, 0))}
                  </span>
                </button>
              ))}
            </div>
          </Card>
        )}
        {!!c.up.length && (
          <Card
            t={L('Coming up')}
            right={
              <a className="lk" href="#calendar">
                {L('Calendar')}
              </a>
            }
          >
            {c.up.slice(0, 3).map((u, i) => (
              <div className="row" key={i}>
                <span className="dt">
                  <b>{+u.date.slice(8)}</b>
                  <span className="sm mute">{mon(u.date)}</span>
                </span>
                <span className="g">
                  <b>{L(u.name)}</b>
                </span>
                <b className="nw">{money(u.amt)}</b>
              </div>
            ))}
          </Card>
        )}
      </div>
    </>
  );
};

/* ================= book ================= */
const signed = v => (v < 0 ? '−' : '') + money(Math.abs(v));
const MonthTable = ({ from, to }) => {
  const came = income(from, to),
    went = spend(from, to),
    kept = sum(between(from, to, x => x.type === 'save'), x => x.amt),
    before = net(from),
    left = r2(before + came - went - kept);
  return (
    <table className="bk">
      <tbody>
        {[
          ['Carried over', signed(before)],
          ['Money in', '+' + money(came), 'tok'],
          ['Money out', '−' + money(went)],
          ['Saved', '−' + money(kept)],
          ['Left', signed(left), left < 0 ? 'tbad' : 'tok']
        ].map(([name, v, c]) => (
          <tr key={name} className={name === 'Left' ? 't' : ''}>
            <th>{L(name)}</th>
            <td>
              <b className={c}>{v}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
export const Book = () => {
  const from = addM(bom(today()), ui.month),
    to = addD(addM(from, 1), -1);
  return (
    <>
      <Head t={L('Book')}>
        <AddTools />
      </Head>
      <div className="col">
        <Card>
          <MonthNav
            title
            label={dfmt(from, { month: 'long', year: 'numeric' })}
            last={ui.month >= 0}
            onMove={n => setUi({ month: Math.min(0, ui.month + n), shown: 40, dir: n })}
          />
          <MonthTable from={from} to={to} />
        </Card>
        <div className="two">
          <a className="btn" href="#calendar">
            {L('Calendar')}
          </a>
          <a className="btn" href="#wallets">
            {L('Wallets')}
          </a>
        </div>
      </div>
      <div className="col">
        <div className="find">
          <input
            id="q"
            type="search"
            placeholder={L('Search')}
            aria-label={L('Search shop, category or tag')}
            value={ui.q}
            onChange={ev => setUi({ q: ev.target.value, shown: 40 })}
          />
          <select id="filter" aria-label={L('Show')} value={ui.show} onChange={ev => setUi({ show: ev.target.value, shown: 40 })}>
            <Options list={[['', L('All')], ['in', L('Income')], ['save', L('Savings')], ...cats()]} />
          </select>
        </div>
        <Entries from={from} to={to} />
      </div>
    </>
  );
};
const Entries = ({ from, to }) => {
  const q = ui.q.trim().toLowerCase(),
    words = x => [x.name, L(x.name), x.cat, L(x.cat), x.note, x.tags].join(' ').toLowerCase(),
    fits = x => !ui.show || x.type === ui.show || (x.type === 'out' && x.cat === ui.show),
    list = P.tx.filter(x => fits(x) && (q ? words(x).includes(q) : x.date >= from && x.date <= to));
  if (!list.length)
    return (
      <Card>
        <Empty
          t={
            !P.tx.length
              ? L('Nothing here yet. Add your first expense or scan a receipt.')
              : q || ui.show
                ? L(q ? 'Nothing matches. Try a shorter search.' : 'Nothing like this in this month.')
                : L('Nothing written down this month.')
          }
        >
          <Btn c="s" onClick={() => openSheet(<AddSheet />)}>
            {L('Add an expense')}
          </Btn>
        </Empty>
      </Card>
    );
  const days = {},
    limit = budDay();
  list.slice(0, ui.shown).forEach(x => (days[x.date] ??= []).push(x));
  const dayName = d =>
    d === today() ? L('Today') : d === addD(today(), -1) ? L('Yesterday') : dfmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
  return (
    <>
      {(q || ui.show) && (
        <p className="between b">
          <span>{L('{0} found', list.length)}</span>
          <span>{signed(r2(sum(list, x => (x.type === 'in' ? x.amt : -x.amt))))}</span>
        </p>
      )}
      {Object.entries(days).map(([d, items]) => (
        <Card c="day" key={d}>
          <div className="hd">
            <h3>{dayName(d)}</h3>
            {limit > 0 && daily(d) > limit && <Pill l="bad">{L('Over your daily budget')}</Pill>}
          </div>
          {items.map(x => (
            <Row key={x.id} a={L(x.name)} b={L(x.cat)} onClick={() => openSheet(<TxSheet x={x} />)}>
              <b className={'nw ' + (x.type === 'in' ? 'tok' : '')}>{(x.type === 'in' ? '+' : '−') + money(x.amt)}</b>
            </Row>
          ))}
        </Card>
      ))}
      {list.length > ui.shown && (
        <Btn c="w" onClick={() => setUi({ shown: ui.shown + 100 })}>
          {L('Show more')}
        </Btn>
      )}
    </>
  );
};

/* ================= insights ================= */
export const Insights = () => {
  const Part = { Spending, Budgets, Forecast, Score }[ui.ins];
  return (
    <>
      <Head t={L('Insights')} />
      <Seg items={['Spending', 'Budgets', 'Forecast', 'Score']} value={ui.ins} onPick={ins => setUi({ ins, dir: 1 })} />
      <Part />
    </>
  );
};
const Spending = () => {
  const r = pair(),
    total = spend(r.a, r.e),
    shares = groups(r.a, r.e),
    on = ui.group != null && shares[ui.group] ? ui.group : null,
    now = on == null ? total : shares[on],
    was = on == null ? spend(r.pa, r.pb) : groups(r.pa, r.pb)[on],
    title = on == null ? null : L(GK[on]),
    list = cats()
      .filter(c => on == null || gOf(c) - 1 === on)
      .map(c => [c, spend(r.a, r.e, c), spend(r.pa, r.pb, c)])
      .filter(x => x[1] || x[2])
      .sort((x, y) => y[1] - x[1]),
    label =
      r.a === r.b
        ? date(r.a)
        : ui.per === 'Month'
          ? dfmt(r.a, { month: 'long', year: 'numeric' })
          : ui.per === 'Year'
            ? r.a.slice(0, 4)
            : `${date(r.a)} – ${date(r.b)}`;
  const pickDate = key => ev => {
    if (!ev.target.value) return;
    ui[key] = ev.target.value;
    const [a, b] = range('Custom', 0);
    if (a > b) ui.from = ui.to = ev.target.value;
    setUi({});
  };
  return (
    <>
      <Seg sub items={['Day', 'Week', 'Month', 'Year', 'Custom']} value={ui.per} onPick={per => setUi({ per, off: 0 })} />
      {ui.per === 'Custom' && (
        <div className="two fm">
          <label>
            {L('From')}
            <input type="date" value={r.a} onChange={pickDate('from')} />
          </label>
          <label>
            {L('To')}
            <input type="date" value={r.b} onChange={pickDate('to')} />
          </label>
        </div>
      )}
      <Card c="mid1">
        {ui.per !== 'Custom' && <MonthNav label={label} last={ui.off >= 0} onMove={n => setUi({ off: Math.min(0, ui.off + n) })} />}
        <Donut shares={shares} on={on}>
          <span>{title || L('Spent')}</span>
          <Big v={now} dp={auto(total)} />
        </Donut>
        <p className="c">{was ? <Pill l={now > was ? 'bad' : 'ok'}>{cmp(now, was)}</Pill> : <span className="mute">{cmp(now, was)}</span>}</p>
        <div className="keys">
          {shares.map(
            (x, i) =>
              !!x && (
                <button type="button" className="row" key={i} aria-pressed={on === i} onClick={() => setUi({ group: on === i ? null : i })}>
                  <i className={'dotk k' + (i + 1)} />
                  <span className="g">
                    <b>{L(GK[i])}</b>
                  </span>
                  <span className="mute">{Math.round((x / (total || 1)) * 100)}%</span>
                  <b className="nw amt">{money(x, 0)}</b>
                </button>
              )
          )}
        </div>
      </Card>
      {!!list.length && (
        <Fold id="cats" t={title || L('Every category')}>
          {list.map(([c, n, w]) => {
            const p = pct(n, w);
            return (
              <div className="row" key={c}>
                <span className="g">
                  <b>{L(c)}</b>
                  <span className={'sm ' + (p > 0 ? 'tbad' : p < 0 ? 'tok' : 'mute')}>
                    {p === null ? L('New this period') : p === 0 ? L('No change') : L(p > 0 ? 'Up {0}%' : 'Down {0}%', Math.abs(p))}
                  </span>
                </span>
                <b>{money(n)}</b>
              </div>
            );
          })}
        </Fold>
      )}
    </>
  );
};
const Budgets = () => {
  const list = Object.keys(P.bud).map(bstat),
    ideas = tips(calc());
  return (
    <>
      <Card>
        {list.map(x => (
          <button type="button" className="row tall" key={x.k} onClick={() => openSheet(<BudgetSheet k={x.k} />)}>
            <PctRing p={x.p} l={x.lv} />
            <span className="g">
              <b>{L(x.k)}</b>
              <span className="mute sm">
                {x.left < 0 ? L('{0} over {1}', money(-x.left, 0), money(x.b, 0)) : L('{0} left of {1}', money(x.left, 0), money(x.b, 0))}
              </span>
              {x.lv !== 'ok' && <Pill l={x.lv} />}
            </span>
          </button>
        ))}
        {!list.length && <Empty t={L('Set a monthly limit for a category and you will hear at 50, 80 and 100%.')} />}
      </Card>
      <Btn c="w" onClick={() => openSheet(<BudgetSheet />)}>
        {L('Add a budget')}
      </Btn>
      {!!ideas.length && (
        <Fold id="tips" t={L('Ways to save')}>
          {ideas.map(([a, b]) => (
            <Row key={a} a={a} b={b} />
          ))}
        </Fold>
      )}
    </>
  );
};
const Forecast = () => {
  const c = calc();
  if (c.pay.none)
    return (
      <Card>
        <Empty t={L('Add your payday to see what you can spend each day.')}>
          <Btn c="p s" onClick={askPayday}>
            {L('Add my payday')}
          </Btn>
        </Empty>
      </Card>
    );
  const days = c.dry ? Math.max(0, diff(c.t, c.dry)) : c.days;
  return (
    <>
      <Card c="mid1">
        <Meter p={(days / c.days) * 100} l={c.lv}>
          <p className="big">{days}</p>
          <span>{L('of {0} days', c.days)}</span>
        </Meter>
        <p className="lead c">{c.dry ? L('Money runs out on {0}, before payday.', date(c.dry)) : L('Your money lasts until payday.')}</p>
        <p className="mute c">{L('An estimate from your bills and usual spending.')}</p>
      </Card>
      <Fold id="est" t={L('The next 20 days')}>
        {[5, 10, 15, 20].map(k => (
          <Row key={k} a={L('In {0} days', k)} b={date(addD(c.t, k))}>
            <b className={lvOf(c.fore(k), c) === 'ok' ? '' : 'tbad'}>~{money(c.fore(k), 0)}</b>
          </Row>
        ))}
      </Fold>
    </>
  );
};
const Score = () => {
  if (!S.score)
    return (
      <Card>
        <Empty t={L('The money score is off. You can turn it on in Settings.')} />
      </Card>
    );
  const s = score(calc()),
    weakest = [...s.parts].sort((x, y) => x[1] - y[1])[0];
  return (
    <>
      <Card c="mid1">
        <Ring p={s.all} l={s.all >= 70 ? 'ok' : s.all >= 40 ? 'warn' : 'bad'} c="big1">
          <p className="big">{s.all}</p>
          <span>{L('out of 100')}</span>
        </Ring>
        <p className="lead c">{L('Start here: {0}.', L(weakest[0]).toLowerCase())}</p>
      </Card>
      <Fold id="score" t={L('What makes the score')}>
        {s.parts.map(([name, points, why]) => (
          <Row key={name} a={L(name)} b={L(why)}>
            <b className={points < 40 ? 'tbad' : ''}>{points}</b>
          </Row>
        ))}
        <p className="note">{L('The score looks at habits and shares of your own pay. A low income does not lower it.')}</p>
      </Fold>
    </>
  );
};

/* ================= plans ================= */
export const Plans = () => {
  const Part = { Goals, Bills, Debts, Split }[ui.plan];
  return (
    <>
      <Head t={L('Plans')} />
      <Seg items={['Goals', 'Bills', 'Debts', 'Split']} value={ui.plan} onPick={plan => setUi({ plan, dir: 1 })} />
      <Part />
    </>
  );
};
/* a goal or a debt: one ring, two lines, two buttons */
const RingCard = ({ p, name, one, two, children }) => (
  <Card>
    <div className="row tall nt">
      <PctRing p={p} l="ok" />
      <span className="g">
        <b>{name}</b>
        <span className="mute sm">{one}</span>
        <span className="mute sm">{two}</span>
      </span>
    </div>
    <div className="two">{children}</div>
  </Card>
);
const Goals = () => (
  <>
    {P.goals.map(g => {
      const have = saved(g),
        p = (have / g.target) * 100,
        months = Math.max(1, Math.ceil(diff(today(), g.by) / 30));
      return (
        <RingCard
          key={g.id}
          p={p}
          name={L(g.name)}
          one={L('{0} of {1}', money(have, 0), money(g.target, 0))}
          two={
            p >= 100
              ? L('Goal reached.')
              : L('{0} a month until {1}', money((g.target - have) / months, 0), dfmt(g.by, { month: 'short', year: 'numeric' }))
          }
        >
          <Btn c="p s" onClick={() => openSheet(<GoalMoneySheet g={g} />)}>
            {L('Add money')}
          </Btn>
          <Btn c="s" onClick={() => openSheet(<GoalSheet g={g} />)}>
            {L('Edit')}
          </Btn>
        </RingCard>
      );
    })}
    {!P.goals.length && (
      <Card>
        <Empty t={L('Saving for something? Give it a name and an amount.')} />
      </Card>
    )}
    <Btn c="w" onClick={() => openSheet(<GoalSheet />)}>
      {L('New goal')}
    </Btn>
    <p className="c">
      {L('{0} a month set aside', money(P.plan?.save || 0, 0))} <Lk onClick={() => openSheet(<SavingSheet />)}>{L('Change')}</Lk>
    </p>
  </>
);
const Bills = () => {
  const out = P.rec.filter(r => r.type === 'out'),
    row = r => (
      <Row
        key={r.id}
        a={L(r.name)}
        b={`${L('Next')} ${date(r.next)}${r.unused ? ', ' + L('not used') : ''}`}
        onClick={() => openSheet(<BillSheet r={r} />)}
      >
        <Sum v={money(r.amt)} under={r.sub ? L('{0} a year', money(monthly(r) * 12, 0)) : L(r.freq)} />
      </Row>
    ),
    list = (title, items, none) => (
      <Card t={L(title)} right={<span className="mute">{`${money(sum(items, monthly), 0)} ${L('a month')}`}</span>}>
        {items.length ? items.map(row) : <Empty t={L(none)} />}
      </Card>
    ),
    incomes = P.rec.filter(r => r.type === 'in');
  return (
    <>
      {list('Bills', out.filter(r => !r.sub), 'No bills yet. Add your rent or phone plan to see it here.')}
      {list('Subscriptions', out.filter(r => r.sub), 'No subscriptions yet.')}
      <Btn c="w" onClick={() => openSheet(<BillSheet />)}>
        {L('Add a bill or subscription')}
      </Btn>
      <Fold id="pay" t={L('Regular income')}>
        {incomes.length ? (
          incomes.map(row)
        ) : (
          <Empty t={L('Add your payday to see what you can spend each day.')}>
            <Btn c="s" onClick={askPayday}>
              {L('Add my payday')}
            </Btn>
          </Empty>
        )}
      </Fold>
    </>
  );
};
const Debts = () => (
  <>
    {P.debts.map(d => {
      const left = owed(d);
      return (
        <RingCard
          key={d.id}
          p={d.open ? (1 - left / d.open) * 100 : 100}
          name={L(d.name)}
          one={L('{0} to go, {1}% interest', money(left, 0), num(d.rate))}
          two={left ? L('{0} due {1}', money(d.min, 0), date(d.due)) : L('Paid')}
        >
          <Btn c="p s" disabled={!left} onClick={() => openSheet(<PaymentSheet g={d} />)}>
            {L('Record payment')}
          </Btn>
          <Btn c="s" onClick={() => openSheet(<DebtSheet g={d} />)}>
            {L('Edit')}
          </Btn>
        </RingCard>
      );
    })}
    {!P.debts.length && (
      <Card>
        <Empty t={L('No debts written down.')} />
      </Card>
    )}
    <Btn c="w" onClick={() => openSheet(<DebtSheet />)}>
      {L('Add a debt')}
    </Btn>
  </>
);
const Split = () => (
  <>
    {P.splits.map(s => {
      const share = s.total / s.ppl.length,
        open = s.ppl.filter(p => !p.paid).length;
      return (
        <Card key={s.id} t={L(s.name)} right={<b className="b nw">{money(s.total, 0)}</b>}>
          <p className="mute sm">
            {date(s.date)}, {L('{0} each', money(share))}
          </p>
          {s.ppl.map((p, i) => (
            <Switch
              key={i}
              green
              label={L(p.n)}
              aria-label={p.n}
              checked={p.paid}
              small={<span className={'sm b ' + (p.paid ? 'tok' : 'tbad')}>{p.paid ? L('Paid') : L('Owes {0}', money(share))}</span>}
              onChange={ev => {
                p.paid = ev.target.checked;
                save();
              }}
            />
          ))}
          <div className="hd" style={{ margin: '6px 0 0' }}>
            <span className="b">{open ? L('{0} still to come in', money(share * open)) : L('All settled')}</span>
            <Lk onClick={() => dropSplit(s.id)}>{L('Delete')}</Lk>
          </div>
        </Card>
      );
    })}
    <Btn c="w" onClick={() => openSheet(<SplitSheet />)}>
      {L('Split a bill')}
    </Btn>
  </>
);

/* ================= wallets ================= */
export const Wallets = () => {
  const a = P.acc.find(x => x.id === ui.wallet) || P.acc[0],
    card = a.type === 'Credit card',
    list = P.tx.filter(x => x.acc === a.id || x.to === a.id).slice(0, 10),
    icon = x => (x.type === 'Cash' ? 'cash' : x.type === 'Credit card' ? 'card' : 'wallet');
  return (
    <>
      <Head t={L('Wallets')} />
      <div className="col">
        <Card t={L('Where your money is')}>
          {P.acc.map(x => (
            <Row
              key={x.id}
              c="wl"
              icon={icon(x)}
              a={L(x.name)}
              b={x.type === 'Credit card' && x.due ? dueOn(x.due) : L(x.type)}
              aria-pressed={x === a}
              onClick={() => setUi({ wallet: x.id })}
            >
              <b className={'nw ' + (bal(x) < 0 ? 'tbad' : '')}>{signed(bal(x))}</b>
            </Row>
          ))}
          <Row a={L('Altogether')}>
            <b className="mid" style={{ fontSize: 22 }}>
              {signed(sum(P.acc, bal))}
            </b>
          </Row>
        </Card>
        <p className="note">{L('This is your own record. The app is not connected to any bank, so you keep the amounts up to date here.')}</p>
        <Btn c="w" onClick={() => openSheet(<WalletSheet />)}>
          {L('Add a wallet')}
        </Btn>
      </div>
      <div className="col">
        <Card t={L(a.name)}>
          {card && (
            <div className="kv">
              <div>
                <span className="mute sm">{L('Outstanding')}</span>
                <b className={bal(a) < 0 ? 'tbad' : ''}>{money(Math.max(0, -bal(a)))}</b>
              </div>
              <div>
                <span className="mute sm">{L('Payment due')}</span>
                <b>{a.due ? date(a.due) : '–'}</b>
              </div>
            </div>
          )}
          <div className="two">
            <Btn c="p s" onClick={() => openMove(a)}>
              {card ? L('Pay off') : L('Move money')}
            </Btn>
            <Btn c="s" onClick={() => openSheet(<WalletSheet a={a} />)}>
              {L('Edit')}
            </Btn>
          </div>
          {list.map(x => (
            <Row key={x.id} a={L(x.name)} b={date(x.date)} onClick={() => openSheet(<TxSheet x={x} />)}>
              <Sum v={(x.type === 'in' || x.to === a.id ? '+' : '−') + money(x.amt)} />
            </Row>
          ))}
          {!list.length && <Empty t={L('Nothing written down here yet.')} />}
        </Card>
      </div>
    </>
  );
};

/* ================= calendar ================= */
export const Calendar = () => {
  const t = today(),
    from = addM(bom(t), ui.calMonth),
    days = new Date(D(from).getFullYear(), D(from).getMonth() + 1, 0).getDate(),
    to = addD(from, days - 1),
    blank = (D(from).getDay() + 6) % 7,
    limit = budDay(),
    events = {};
  const put = (d, name, cat, amt, kind) => (events[d] ??= []).push({ name, cat, amt, kind });
  P.tx.filter(x => x.date >= from && x.date <= to).forEach(x => put(x.date, x.name, x.cat, x.amt, x.type === 'in' ? 'in' : 'done'));
  const ahead = addD(t, 1) > from ? addD(t, 1) : from;
  P.rec.forEach(r => occ(r, ahead, to).forEach(d => put(d, r.name, r.cat, r.amt, r.type === 'in' ? 'in' : 'due')));
  P.debts.filter(d => owed(d) > 0 && d.due >= ahead && d.due <= to).forEach(d => put(d.due, d.name, 'Debt', d.min, 'due'));
  const inside = d => d && d >= from && d <= to,
    chosen = inside(ui.day) ? ui.day : inside(t) ? t : from,
    list = events[chosen] || [];
  return (
    <>
      <Head t={L('Calendar')} />
      <Card>
        <MonthNav label={dfmt(from, { month: 'long', year: 'numeric' })} onMove={n => setUi({ calMonth: ui.calMonth + n, day: null, dir: n })} />
        <div className="cal">
          {[0, 1, 2, 3, 4, 5, 6].map(i => (
            <span key={'w' + i}>{dfmt(addD('2024-01-01', i), { weekday: 'narrow' })}</span>
          ))}
          {Array.from({ length: blank }, (_, i) => (
            <i key={'b' + i} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const d = addD(from, i),
              kinds = (events[d] || []).map(x => x.kind),
              over = limit > 0 && d <= t && daily(d) > limit;
            return (
              <button
                type="button"
                key={d}
                className={d === t ? 'td' : ''}
                aria-pressed={d === chosen}
                aria-label={date(d) + (over ? ', ' + L('Over your daily budget') : '')}
                onClick={() => setUi({ day: d })}
              >
                {i + 1}
                <u>
                  {kinds.includes('in') && <i className="in" />}
                  {over && <i className="ov" />}
                  {kinds.includes('due') && <i />}
                </u>
              </button>
            );
          })}
        </div>
        <p className="lg">
          {[
            ['in', 'Income'],
            ['ov', 'Over budget'],
            ['', 'Bill due']
          ].map(([c, text]) => (
            <span key={text}>
              <i className={'dot ' + c} />
              {L(text)}
            </span>
          ))}
        </p>
      </Card>
      <Card>
        <div className="hd">
          <h3>{dfmt(chosen, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        </div>
        {list.map((x, i) => (
          <Row key={i} a={L(x.name)} b={x.kind === 'due' ? L('Bill due') : L(x.cat)}>
            <Sum v={(x.kind === 'in' ? '+' : '−') + money(x.amt)} />
          </Row>
        ))}
        {!list.length && <Empty t={L('Nothing on this day.')} />}
      </Card>
    </>
  );
};
