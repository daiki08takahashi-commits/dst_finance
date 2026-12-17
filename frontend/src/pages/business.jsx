/* the Business workspace: claims, invoices, team, budgets, reports and the audit log */
import { Icon } from '../components/Icon.jsx';
import { Sheet } from '../components/Sheet.jsx';
import { Amt, Big, Btn, Card, Empty, Head, Inp, Options, PctRing, Pill, Ring, Row, Seg, Sel, Sum, TaxField, dueOn, readRate } from '../components/parts.jsx';
import { PERM, can, change, deptSpend, gross, late, level, me, newCompany, pstOf, report, taxOf } from '../lib/company.js';
import { B, L, S, T, addD, date, diff, money, pstName, r2, rateName, sum, taxName, today } from '../lib/core.js';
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
const EditBtn = ({ text = 'Edit', ...rest }) => (
  <Btn c="s" {...rest}>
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

const CompanySheet = () => (
  <Sheet t={L('Business')} save={d => make(L('Changes saved'), 'company.save', { text: d.n.trim() })}>
    <Inp n="n" l={L('Business name')} v={B.name} required maxLength="100" />
    <Card t={L('What you can change')}>
      {[
        ['departments', 'Departments and budgets'],
        ['categories', 'Claim categories'],
        ['team', 'Team'],
        ['setup', 'Sales tax and country']
      ].map(([page, name]) => (
        <Row
          key={page}
          a={L(name)}
          onClick={() => {
            closeSheet();
            go(page);
          }}
        >
          <Icon n="nx" />
        </Row>
      ))}
    </Card>
    {B.demo && (
      <Btn c="w" onClick={() => openSheet(<StartCompany />)}>
        {L('Remove sample data')}
      </Btn>
    )}
  </Sheet>
);

export const BusinessHome = () => {
  const waiting = B.claims.filter(c => c.st === 'Waiting'),
    open = B.inv.filter(i => !i.paid),
    overdue = sum(open.filter(late), gross),
    total = sum(open, gross);
  return (
    <>
      <Head t={B.name}>{can('team') && <EditBtn onClick={() => openSheet(<CompanySheet />)} />}</Head>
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

const ClaimSheet = ({ c }) => {
  const send = d => {
    const claim = { who: d.who || c?.who || me().name, name: d.name.trim(), gross: r2(+d.gross), ...readRate(d), date: d.date, cat: d.cat };
    return c ? make(L('Changes saved'), 'claim.save', { id: c.id, claim }) : make(L('Claim sent'), 'claim.send', { claim });
  };
  return (
    <Sheet t={c ? L('Edit claim') : L('New claim')} go={c ? L('Save') : L('Send claim')} save={send} sure del={c && (() => make(L('Deleted'), 'claim.remove', { id: c.id }))}>
      <Amt n="gross" l={L('Total')} v={c?.gross} big />
      <Inp n="name" l={L('What was it for?')} v={c && L(c.name)} required maxLength="120" />
      <div className="two">
        <Sel n="cat" l={L('Category')} list={c && !B.cats.includes(c.cat) ? [c.cat, ...B.cats] : B.cats} v={c?.cat} />
        <Inp n="date" l={L('Date')} v={c?.date || today()} type="date" required max={today()} />
      </div>
      {S.role !== 'Employee' && <Sel n="who" l={L('Employee')} plain list={B.emp.map(x => x.name)} v={c?.who || me().name} />}
      <TaxField l={L('Tax in the total')} vat={c?.vat ?? S.vat} pst={c ? c.pst : S.pst} />
      {!c && (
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
    </Sheet>
  );
};
export const Claims = () => {
  const mine = S.role === 'Employee' ? B.claims.filter(c => c.who === me().name) : B.claims,
    list = mine.filter(c => ui.claims === 'All' || c.st === ui.claims),
    review = (c, action, st) => make(L(st), action, { id: c.id }, () => change('claim.reopen', { id: c.id }));
  return (
    <>
      <Head t={L('Claims')}>
        <NewBtn text="Add" onClick={() => openSheet(<ClaimSheet />)} />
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
                {taxName()} {money(taxOf(c))}
                {!!c.pst && `, ${pstName()} ${money(pstOf(c))}`}
              </span>
              <br />
              <Pill l={{ Approved: 'ok', Waiting: 'warn', Rejected: 'bad' }[c.st]}>{L(c.st)}</Pill>
            </span>
          </div>
          <div className="tools">
            {c.st === 'Waiting' && can('approve') && (
              <>
                <Btn c="p s" onClick={() => review(c, 'claim.approve', 'Approved')}>
                  {L('Approve')}
                </Btn>
                <Btn c="s" onClick={() => review(c, 'claim.reject', 'Rejected')}>
                  {L('Reject')}
                </Btn>
              </>
            )}
            {c.st === 'Waiting' && (can('approve') || S.role === 'Employee') && <EditBtn onClick={() => openSheet(<ClaimSheet c={c} />)} />}
            {c.st !== 'Waiting' && can('approve') && <EditBtn text="Reopen to change" onClick={() => make(L('Waiting'), 'claim.reopen', { id: c.id })} />}
          </div>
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
    sure
    del={i && (() => make(L('Deleted'), 'invoice.remove', { id: i.id }))}
    save={d => make(L('Invoice saved'), 'invoice.save', { id: i?.id, invoice: { to: d.to.trim(), net: +d.net, ...readRate(d), due: d.due } })}
  >
    <Inp n="to" l={L('Customer')} v={i?.to} required maxLength="120" />
    <Amt n="net" l={L('Amount before tax')} v={i?.net} big />
    <TaxField l={L('Tax')} vat={i?.vat ?? S.vat} pst={i ? i.pst : S.pst} />
    <Inp n="due" l={L('Payment due')} v={i?.due || addD(today(), 30)} type="date" required />
  </Sheet>
);
export const Invoices = () => (
  <>
    <Head t={L('Invoices')}>{can('inv') && <NewBtn text="Add" onClick={() => openSheet(<InvoiceSheet />)} />}</Head>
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
          <div className="tools">
            {i.paid ? (
              <EditBtn text="Not paid after all" onClick={() => make(L('Changes saved'), 'invoice.unpaid', { id: i.id })} />
            ) : (
              <>
                <Btn c="p s" onClick={() => make(L('Payment saved'), 'invoice.paid', { id: i.id }, () => change('invoice.unpaid', { id: i.id }))}>
                  {L('Record payment')}
                </Btn>
                <EditBtn onClick={() => openSheet(<InvoiceSheet i={i} />)} />
              </>
            )}
          </div>
        </Card>
      ))}
    {can('inv') && !B.inv.length && (
      <Card>
        <Empty t={L('No invoices yet.')} />
      </Card>
    )}
  </>
);

const EmployeeSheet = ({ x }) => (
  <Sheet
    t={x ? L('Edit') : L('Add an employee')}
    sure
    del={x && B.emp.some(y => y !== x && y.role === 'Owner') && (() => make(L('Deleted'), 'employee.remove', { id: x.id }))}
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
            <Icon n="nx" />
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

const DepartmentSheet = ({ k = '' }) => (
  <Sheet
    t={k ? L('Edit department') : L('Add a department')}
    sure
    del={k && (() => make(L('Deleted'), 'department.remove', { id: k }))}
    save={d =>
      // a sample name keeps its translation unless the person types a new one
      make(L('Changes saved'), 'department.save', { id: k, text: d.n === L(k) ? k : d.n.trim(), amount: Math.max(1, +d.a), other: +d.o })
    }
  >
    <Inp n="n" l={L('Name')} v={k && L(k)} required maxLength="60" />
    <Amt n="a" l={L('Limit a month')} v={B.bud[k]} big />
    <Amt n="o" l={L('Other costs, not from claims')} v={B.other[k] || 0} />
  </Sheet>
);
const mayPlan = () => can('bud') && S.role !== 'Manager';
export const Departments = () => {
  const edit = k => (mayPlan() ? openSheet(<DepartmentSheet k={k} />) : toast(L('Your role can view budgets but not change them.')));
  return (
    <>
      <Head t={L('Budgets')}>{mayPlan() && <NewBtn text="Add" onClick={() => edit()} />}</Head>
      {!can('bud') ? (
        <NoAccess />
      ) : (
        <>
          <Card>
            {Object.entries(B.bud).map(([k, limit]) => {
              const used = deptSpend(k),
                p = (used / limit) * 100;
              return (
                <button type="button" className="row tall" key={k} onClick={() => edit(k)}>
                  <PctRing p={p} l={level(p)} />
                  <span className="g">
                    <b>{L(k)}</b>
                    <span className="mute sm">
                      {used > limit
                        ? L('{0} over {1}', money(used - limit), money(limit, 0))
                        : L('{0} left of {1}', money(limit - used), money(limit, 0))}
                    </span>
                  </span>
                  <Icon n="nx" />
                </button>
              );
            })}
            {!Object.keys(B.bud).length && <Empty t={L('No departments yet.')} />}
          </Card>
          <p className="note">{L('Approved claims count towards a budget as soon as they are approved.')}</p>
          <a className="btn w" href="#categories">
            {L('Claim categories')}
          </a>
        </>
      )}
    </>
  );
};

const CategorySheet = ({ k = '' }) => (
  <Sheet
    t={k ? L('Edit category') : L('Add a category')}
    sure
    del={k && (() => make(L('Deleted'), 'category.remove', { id: k }))}
    save={d => make(L('Changes saved'), 'category.save', { id: k, text: d.n === L(k) ? k : d.n.trim() })}
  >
    <Inp n="n" l={L('Name')} v={k && L(k)} required maxLength="60" />
  </Sheet>
);
export const Categories = () => (
  <>
    <Head t={L('Categories')}>{mayPlan() && <NewBtn text="Add" onClick={() => openSheet(<CategorySheet />)} />}</Head>
    {mayPlan() ? (
      <Card>
        {B.cats.map(k => (
          <Row key={k} a={L(k)} onClick={() => openSheet(<CategorySheet k={k} />)}>
            <Icon n="nx" />
          </Row>
        ))}
      </Card>
    ) : (
      <NoAccess />
    )}
  </>
);

/* tax totals: from the C# service when it is there, or the same sums here */
const totals = () => {
  if (T) return T;
  const approved = B.claims.filter(c => c.st === 'Approved'),
    rates = {};
  approved.forEach(c => {
    const pst = c.pst || 0,
      r = (rates[`${c.vat}|${pst}`] ??= { rate: c.vat, pst, net: 0, tax: 0, pstTax: 0, gross: 0 });
    r.tax += taxOf(c);
    r.pstTax += pstOf(c);
    r.gross += c.gross;
    r.net += c.gross - taxOf(c) - pstOf(c);
  });
  const taxOnSales = sum(B.inv, i => r2((i.net * i.vat) / 100)),
    taxOnClaims = sum(approved, taxOf);
  return {
    income: sum(B.inv.filter(i => i.paid), i => i.net),
    claims: sum(approved, c => c.gross),
    taxOnSales,
    taxOnClaims,
    taxToPay: taxOnSales - taxOnClaims,
    pstToPay: sum(B.inv, i => r2((i.net * (i.pst || 0)) / 100)),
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
        {t.pstToPay > 0 && (
          <p className="b">
            {L('And {0} collected for the province: {1}', pstName(), money(t.pstToPay))}
            <br />
            <span className="sm">{L('It cannot be reduced by the {0} you paid on costs.', pstName())}</span>
          </p>
        )}
      </section>
      <Card t={L('VAT on claims by rate')}>
        <table>
          <tbody>
            <tr>
              <th>{L('Rate')}</th>
              <th>{L('Net')}</th>
              <th>{L('Tax')}</th>
              <th>{L('Gross')}</th>
            </tr>
            {t.rates.map(r => (
              <tr key={r.rate + '|' + r.pst}>
                <td>{rateName([r.rate, r.pst])}</td>
                <td>{money(r.net)}</td>
                <td>{money(r.tax + (r.pstTax || 0))}</td>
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
