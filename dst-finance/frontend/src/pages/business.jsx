/* the Business workspace: claims, invoices, team, budgets, reports and the audit log */
import { Icon } from '../components/Icon.jsx';
import { Sheet } from '../components/Sheet.jsx';
import { Amt, Big, Btn, Card, Empty, Head, Inp, Options, PctRing, Pill, Ring, Row, Seg, Sel, Sum, dueOn } from '../components/parts.jsx';
import { PERM, can, change, deptSpend, gross, late, level, me, newCompany, report, taxOf } from '../lib/company.js';
import { B, L, S, T, addD, date, diff, money, num, sum, today } from '../lib/core.js';
import { save } from '../lib/session.js';
import { closeSheet, go, openSheet, setUi, toast, ui } from '../lib/ui.js';

const AsRole = () => (
  <label className="card asrole">
    <span className="nw">{L('Viewing as')}</span>
    <select
      id="role"
      value={S.role}
      onChange={ev => {
        S.role = ev.target.value;
        save();
      }}
    >
      <Options list={Object.keys(PERM)} />
    </select>
  </label>
);
const NoAccess = () => (
  <Card>
    <Empty t={L('Your role does not include this page. Ask an owner or administrator for access.')} />
  </Card>
);
const NewBtn = ({ text = 'New', ...rest }) => (
  <Btn c="p s" {...rest}>
    <Icon n="plus" />
    {L(text)}
  </Btn>
);
const seeAll = page => (
  <a className="lk" href={'#' + page}>
    {L('See all')}
  </a>
);
/* makes a change, then closes the sheet and offers to undo it */
const make = async (text, action, data, undo) => {
  if (!(await change(action, data))) return;
  closeSheet();
  toast(text, undo);
};

export const BusinessHome = () => {
  const waiting = B.claims.filter(c => c.st === 'Waiting'),
    open = B.inv.filter(i => !i.paid),
    overdue = sum(open.filter(late), gross),
    total = sum(open, gross);
  return (
    <>
      <Head t={B.name} />
      <div className="col">
        <section className="hero">
          <Ring p={total ? (overdue / total) * 100 : 0} l="hbad" c="xl">
            <span>{L('Waiting to be paid')}</span>
            <Big v={total} dp={0} />
            <span>{overdue ? L('{0} is late', money(overdue, 0)) : L('No late invoices')}</span>
          </Ring>
        </section>
        <AsRole />
      </div>
      <div className="col">
        <Card t={L('Claims to review')} right={seeAll('claims')}>
          {waiting.slice(0, 3).map(c => (
            <Row key={c.id} a={L(c.name)} b={c.who}>
              <Sum v={money(c.gross)} />
            </Row>
          ))}
          {!waiting.length && <Empty t={L('All claims are reviewed.')} />}
        </Card>
        <Card t={L('Department budgets')} right={seeAll('departments')}>
          <div className="rings">
            {Object.keys(B.bud)
              .slice(0, 3)
              .map(k => {
                const p = (deptSpend(k) / B.bud[k]) * 100;
                return (
                  <div key={k}>
                    <PctRing p={p} l={level(p)} />
                    <b className="nm">{L(k)}</b>
                  </div>
                );
              })}
          </div>
        </Card>
      </div>
    </>
  );
};

export const Claims = () => {
  const mine = S.role === 'Employee' ? B.claims.filter(c => c.who === me().name) : B.claims,
    list = mine.filter(c => ui.claims === 'All' || c.st === ui.claims),
    review = (c, action, st) => make(L(st), action, { id: c.id }, () => change('claim.reopen', { id: c.id }));
  return (
    <>
      <Head t={L('Claims')}>
        <a className="btn p s" href="#scan">
          <Icon n="plus" />
          {L('New')}
        </a>
      </Head>
      <Seg items={['All', 'Waiting', 'Approved', 'Rejected']} value={ui.claims} onPick={claims => setUi({ claims })} />
      {list.map(c => (
        <Card key={c.id}>
          <div className="between">
            <span>
              <b className="b">{L(c.name)}</b>
              <br />
              <span className="mute sm">
                {c.who}, {L(c.dept)}
                <br />
                {date(c.date)}, {L(c.cat)}
              </span>
            </span>
            <span className="r">
              <b className="mid" style={{ fontSize: 22 }}>
                {money(c.gross)}
              </b>
              <br />
              <span className="mute sm">
                {L('VAT')} {money(taxOf(c))}
              </span>
              <br />
              <Pill l={{ Approved: 'ok', Waiting: 'warn', Rejected: 'bad' }[c.st]}>{L(c.st)}</Pill>
            </span>
          </div>
          {c.st === 'Waiting' && can('approve') && (
            <div className="two" style={{ marginTop: 12 }}>
              <Btn c="p s" onClick={() => review(c, 'claim.approve', 'Approved')}>
                {L('Approve')}
              </Btn>
              <Btn c="s" onClick={() => review(c, 'claim.reject', 'Rejected')}>
                {L('Reject')}
              </Btn>
            </div>
          )}
        </Card>
      ))}
      {!list.length && (
        <Card>
          <Empty t={L('No claims here. Scan a receipt to send one.')} />
        </Card>
      )}
    </>
  );
};

const InvoiceSheet = ({ i }) => (
  <Sheet
    t={i ? i.id : L('New invoice')}
    go={L('Save invoice')}
    save={d =>
      make(L('Invoice saved'), 'invoice.save', { id: i?.id, invoice: { to: d.to.trim(), net: +d.net, vat: +d.vat, due: d.due } })
    }
  >
    <Inp n="to" l={L('Customer')} v={i?.to} required maxLength="120" />
    <div className="two">
      <Amt n="net" l={L('Net amount')} v={i?.net} />
      <Amt n="vat" l={L('VAT, %')} v={i?.vat ?? S.vat} max="100" />
    </div>
    <Inp n="due" l={L('Payment due')} v={i?.due || addD(today(), 30)} type="date" required />
  </Sheet>
);
export const Invoices = () => (
  <>
    <Head t={L('Invoices')}>{can('inv') && <NewBtn onClick={() => openSheet(<InvoiceSheet />)} />}</Head>
    {!can('inv') && <NoAccess />}
    {can('inv') &&
      B.inv.map(i => (
        <Card key={i.id}>
          <div className="between">
            <span>
              <b className="b">{i.to}</b>
              <br />
              <span className="mute sm">
                {i.id}
                <br />
                {i.paid ? L('Paid') : dueOn(i.due)}
              </span>
            </span>
            <span className="r">
              <b className="mid" style={{ fontSize: 22 }}>
                {money(gross(i))}
              </b>
              <br />
              {i.paid ? (
                <Pill l="ok">{L('Paid')}</Pill>
              ) : late(i) ? (
                <Pill l="bad">{L('{0} days late', diff(i.due, today()))}</Pill>
              ) : (
                <span className="tag h">{L('Open')}</span>
              )}
            </span>
          </div>
          {!i.paid && (
            <div className="two" style={{ marginTop: 12 }}>
              <Btn c="p s" onClick={() => make(L('Payment saved'), 'invoice.paid', { id: i.id }, () => change('invoice.unpaid', { id: i.id }))}>
                {L('Record payment')}
              </Btn>
              <Btn c="s" onClick={() => openSheet(<InvoiceSheet i={i} />)}>
                {L('Edit')}
              </Btn>
            </div>
          )}
        </Card>
      ))}
  </>
);

const EmployeeSheet = ({ x }) => (
  <Sheet
    t={x ? L('Edit') : L('Add an employee')}
    del={x && x.role !== 'Owner' && (() => make(L('Deleted'), 'employee.remove', { id: x.id }))}
    save={d => make(L('Changes saved'), 'employee.save', { id: x?.id, employee: { name: d.name.trim(), role: d.role, dept: d.dept } })}
  >
    <Inp n="name" l={L('Name')} v={x?.name} required maxLength="80" />
    <div className="two">
      <Sel n="role" l={L('Role')} list={Object.keys(PERM)} v={x?.role || 'Employee'} />
      <Sel n="dept" l={L('Department')} list={Object.keys(B.bud)} v={x?.dept} />
    </div>
  </Sheet>
);
export const Team = () => {
  if (!can('team'))
    return (
      <>
        <Head t={L('Team')} />
        <NoAccess />
      </>
    );
  const initials = name =>
    name
      .split(' ')
      .map(w => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  return (
    <>
      <Head t={L('Team')}>
        <NewBtn text="Add" onClick={() => openSheet(<EmployeeSheet />)} />
      </Head>
      <Card>
        {B.emp.map(x => (
          <button type="button" className="row" key={x.id} onClick={() => openSheet(<EmployeeSheet x={x} />)}>
            <span className="ic b">{initials(x.name)}</span>
            <span className="g">
              <b>{x.name}</b>
              <span className="mute sm">{L(x.dept)}</span>
            </span>
            <span className="tag">{L(x.role)}</span>
          </button>
        ))}
      </Card>
      <Card t={L('What each role can do')}>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <tbody>
              <tr>
                <th />
                {['Claims', 'Invoices', 'Team', 'Reports'].map(x => (
                  <th key={x}>{L(x)}</th>
                ))}
              </tr>
              {Object.entries(PERM).map(([role, rights]) => (
                <tr key={role}>
                  <td>{L(role)}</td>
                  {['approve', 'inv', 'team', 'rep'].map(p => (
                    <td key={p}>
                      <i className={'dot ' + (rights.includes(p) ? 's' : '')} role="img" aria-label={rights.includes(p) ? L('Yes') : L('No')} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note" style={{ marginTop: 8 }}>
          {L('Filled means allowed. Everyone can send their own claims.')}
        </p>
      </Card>
    </>
  );
};

const DepartmentSheet = ({ k }) => (
  <Sheet t={L(k)} go={L('Save budget')} save={d => make(L('Budget saved'), 'budget.save', { id: k, amount: Math.max(1, +d.a) })}>
    <Amt n="a" l={L('Limit a month')} v={B.bud[k]} big />
  </Sheet>
);
export const Departments = () => {
  const edit = k =>
    S.role === 'Manager' ? toast(L('Your role can view budgets but not change them.')) : openSheet(<DepartmentSheet k={k} />);
  return (
    <>
      <Head t={L('Budgets')} />
      {!can('bud') ? (
        <NoAccess />
      ) : (
        <>
          <Card>
            {Object.entries(B.bud).map(([k, limit]) => {
              const used = deptSpend(k),
                p = (used / limit) * 100;
              return (
                <button type="button" className="row" key={k} onClick={() => edit(k)}>
                  <span className="g">
                    <span className="between">
                      <b>{L(k)}</b>
                      <b className={used > limit ? 'tbad' : ''}>{Math.round(p)}%</b>
                    </span>
                    <div className={'bar ' + level(p)}>
                      <i style={{ width: Math.min(100, p) + '%' }} />
                    </div>
                    <span className="mute sm">
                      {used > limit
                        ? L('{0} over {1}', money(used - limit), money(limit, 0))
                        : L('{0} left of {1}', money(limit - used), money(limit, 0))}
                    </span>
                  </span>
                </button>
              );
            })}
          </Card>
          <p className="note">{L('Approved claims count towards a budget as soon as they are approved.')}</p>
        </>
      )}
    </>
  );
};

/* tax totals: from the C# service when it is there, or the same sums here */
const totals = () => {
  if (T) return T;
  const approved = B.claims.filter(c => c.st === 'Approved'),
    rates = {};
  approved.forEach(c => {
    const r = (rates[c.vat] ??= { rate: c.vat, net: 0, tax: 0, gross: 0 });
    r.tax += taxOf(c);
    r.gross += c.gross;
    r.net += c.gross - taxOf(c);
  });
  const taxOnSales = sum(B.inv, i => gross(i) - i.net),
    taxOnClaims = sum(approved, taxOf);
  return {
    income: sum(B.inv.filter(i => i.paid), i => i.net),
    claims: sum(approved, c => c.gross),
    taxOnSales,
    taxOnClaims,
    taxToPay: taxOnSales - taxOnClaims,
    rates: Object.values(rates)
  };
};
export const Reports = () => {
  if (!can('rep'))
    return (
      <>
        <Head t={L('Reports')} />
        <NoAccess />
      </>
    );
  const t = totals(),
    people = {};
  B.claims.filter(c => c.st === 'Approved').forEach(c => (people[c.who] = (people[c.who] || 0) + c.gross));
  return (
    <>
      <Head t={L('Reports')} />
      <Card>
        <div className="kv">
          {[
            ['Income, paid invoices', t.income],
            ['Approved claims', t.claims],
            ['VAT on sales', t.taxOnSales],
            ['VAT on claims', t.taxOnClaims]
          ].map(([name, v]) => (
            <div key={name}>
              <span className="mute sm">{L(name)}</span>
              <b>{money(v)}</b>
            </div>
          ))}
        </div>
      </Card>
      <section className="hero">
        <p>{L('Estimated VAT to pay')}</p>
        <p className="big">{money(t.taxToPay)}</p>
        <p>{L('Sales VAT less VAT on approved claims. Check it with your accountant.')}</p>
      </section>
      <Card t={L('VAT on claims by rate')}>
        <table>
          <tbody>
            <tr>
              {['Rate', 'Net', 'VAT', 'Gross'].map(x => (
                <th key={x}>{L(x)}</th>
              ))}
            </tr>
            {t.rates.map(r => (
              <tr key={r.rate}>
                <td>{num(r.rate)}%</td>
                <td>{money(r.net)}</td>
                <td>{money(r.tax)}</td>
                <td>{money(r.gross)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card t={L('Claims by employee')}>
        {Object.entries(people).map(([name, v]) => (
          <Row key={name} a={name}>
            <b>{money(v)}</b>
          </Row>
        ))}
      </Card>
      <div className="two">
        <Btn c="p" onClick={() => report('csv')}>
          {L('Export CSV')}
        </Btn>
        <Btn onClick={() => report('pdf')}>{L('Export PDF')}</Btn>
      </div>
    </>
  );
};

export const Audit = () => (
  <>
    <Head t={L('Audit log')} />
    {!can('log') ? (
      <NoAccess />
    ) : (
      <Card>
        {B.log.slice(0, 80).map((x, i) => (
          <Row key={B.log.length - i} a={x.what} b={x.who}>
            <span className="r sm mute">
              {date(x.at.slice(0, 10))}
              <br />
              {x.at.slice(11)}
            </span>
          </Row>
        ))}
      </Card>
    )}
  </>
);

export const More = ({ pages }) => (
  <>
    <Head t={L('More')} />
    <Card>
      {pages.map(([id, icon, name]) => (
        <a className="row" href={'#' + id} key={id}>
          <span className="ic">
            <Icon n={icon} />
          </span>
          <span className="g">
            <b>{L(name)}</b>
          </span>
          <Icon n="nx" />
        </a>
      ))}
    </Card>
    <AsRole />
  </>
);

export const StartCompany = () => (
  <Sheet
    t={L('Start with my own')}
    go={L('Start')}
    save={async d => {
      await newCompany(d.n.trim());
      closeSheet();
      go('bhome');
    }}
  >
    <p>{L('This removes the sample data and starts empty.')}</p>
    <Inp n="n" l={L('Business name')} required maxLength="80" />
  </Sheet>
);
