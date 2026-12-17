/* Settings and Account */
import { useState } from 'react';
import { Icon } from '../components/Icon.jsx';
import { Sheet, done } from '../components/Sheet.jsx';
import { Btn, Card, Fold, Head, Inp, Lk, Options, Row, Seg, Sel, Switch, TaxField, readRate } from '../components/parts.jsx';
import { change as changeCompany, openCompany, report } from '../lib/company.js';
import { B, LANGS, L, PROV, REG, S, cats, date, demo, iso, rateName, taxRates, today } from '../lib/core.js';
import { lastBackup } from '../lib/backup.js';
import { canInstall, install } from '../lib/install.js';
import { readPhoto } from '../lib/receipt.js';
import { api, back, leave, leaveDemo, refreshAccount, save, session } from '../lib/session.js';
import { closeSheet, formData, go, openSheet, setUi, toast, ui } from '../lib/ui.js';
import { Password, RecoveryCode, TwoStep, WRONG_CODE, digits } from './auth.jsx';
import { openBackup, openRestore } from './backup.jsx';
import { CategorySheet } from './sheets.jsx';

export const Avatar = ({ c = '' }) => {
  const p = S.prof || {},
    letters = [p.first || S.name, p.last]
      .filter(Boolean)
      .map(x => [...x][0])
      .join('')
      .toUpperCase();
  return <span className={'av ' + c}>{p.photo ? <img src={p.photo} alt="" /> : letters || <Icon n="user" />}</span>;
};
const online = () => session.mode === 'server' && !demo;

/* ================= settings ================= */
const change = x => {
  Object.assign(S, x);
  save();
};
const SetRow = ({ id, t, list, plain, value, onPick }) => (
  <label className="row set" htmlFor={'f-' + id}>
    <span className="g">
      <b>{t}</b>
    </span>
    <select id={'f-' + id} value={value} onChange={ev => onPick(ev.target.value)}>
      <Options list={list} plain={plain} />
    </select>
  </label>
);
const setLanguage = lang => {
  change({ lang, ...(S.region === 'Canada' && { num: lang === 'fr' ? 'fr' : 'en' }) });
  toast(L('Changes saved'));
};
/* a new country or province brings its own usual tax rate; the made-up company follows along */
const setTax = async x => {
  Object.assign(S, x);
  [[S.vat, S.pst]] = taxRates();
  save();
  if (B?.demo) await changeCompany('sample.rates', { amount: S.vat, other: S.pst });
};
const setRegion = region => {
  const [cur, look, num] = REG[region];
  setTax({ region, cur, date: look, prov: region === 'Canada' ? S.prof?.prov || '' : '', num: region === 'Canada' && S.lang === 'fr' ? 'fr' : num });
};
const setWorkspace = async ws => {
  try {
    if (ws === 'business') await openCompany();
  } catch {
    return toast(L('This part is not answering right now. Try again in a moment.'));
  }
  change({ ws });
  go(ws === 'business' ? 'bhome' : 'home');
};

export const Settings = () => (
  <>
    <Head t={L('Settings')} />
    <a className="card who" href="#account">
      <Avatar />
      <span className="g">
        <b>{[S.prof?.first || S.name, S.prof?.last].filter(Boolean).join(' ') || L('Account')}</b>
        <span className="mute sm">{L('Account and personal information')}</span>
      </span>
      <Icon n="nx" />
    </a>
    <Card t={L('Language and region')}>
      <SetRow id="lang" t={L('Language')} list={Object.entries(LANGS)} value={S.lang} onPick={setLanguage} />
      <SetRow id="region" t={L('Country')} list={Object.keys(REG)} value={S.region} onPick={setRegion} />
      {S.region === 'Canada' && <SetRow id="taxprov" t={L('Province')} list={[['', L('Choose')], ...PROV]} value={S.prov} onPick={prov => setTax({ prov })} />}
      <SetRow id="cur" t={L('Currency')} plain list={['CAD', 'USD', 'EUR', 'GBP']} value={S.cur} onPick={cur => change({ cur })} />
      <SetRow
        id="date"
        t={L('Date')}
        plain
        list={['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY', 'DD-MM-YYYY', 'DD.MM.YYYY']}
        value={S.date}
        onPick={x => change({ date: x })}
      />
      <SetRow
        id="num"
        t={L('Numbers')}
        list={[
          ['en', '1,234.50'],
          ['fr', '1 234,50'],
          ['nl', '1.234,50']
        ]}
        value={S.num === 'et' ? 'fr' : S.num}
        onPick={num => change({ num })}
      />
      <p className="note">{L('Changing currency changes the symbol. It does not convert amounts.')}</p>
    </Card>
    <Card t={L('Look')}>
      <Seg
        items={[
          ['auto', L('Automatic')],
          ['light', L('Light')],
          ['dark', L('Dark')]
        ]}
        value={S.theme}
        onPick={theme => change({ theme })}
      />
    </Card>
    {canInstall() && (
      <Btn c="w" onClick={install}>
        <Icon n="down" />
        {L('Install the app')}
      </Btn>
    )}
    <div className="col tight">
      {S.ws === 'personal' ? (
        <Fold id="not" t={L('Notices and categories')}>
          <Switch label={L('Budget and payday warnings')} checked={S.alerts} onChange={ev => change({ alerts: ev.target.checked })} />
          <Switch label={L('Money score')} checked={S.score} onChange={ev => change({ score: ev.target.checked })} />
          <div className="ask" style={{ margin: '18px 0' }}>
            {cats().map(c => (
              <span className="tag" key={c}>
                {L(c)}
              </span>
            ))}
          </div>
          <Btn c="s" onClick={() => openSheet(<CategorySheet />)}>
            {L('Add a category')}
          </Btn>
        </Fold>
      ) : (
        <Fold id="tax" t={L('Sales tax')} sub={rateName([S.vat, S.pst])}>
          <form
            className="fm"
            onChange={ev => {
              const d = formData(ev.currentTarget);
              if (d.rate === 'other' && d.vat === undefined) return; // the boxes for it only just appeared
              const { vat, pst } = readRate(d);
              change({ vat: Math.min(100, vat), pst: Math.min(100, pst) });
            }}
          >
            <TaxField key={S.region + S.prov} l={L('Usual rate')} vat={S.vat} pst={S.pst} />
            <p className="note">
              {S.region === 'Canada' && !S.prov
                ? L('Choose your province above to get its rates.')
                : L('Used for new claims and invoices. Some goods and services have another rate, so check with your accountant.')}
            </p>
          </form>
        </Fold>
      )}
      <Fold id="ws" t={L('Workspace')} sub={S.ws === 'business' ? L('Business') : L('Household')}>
        <Seg
          items={[
            ['personal', L('Household')],
            ['business', L('Business')]
          ]}
          value={S.ws}
          onPick={setWorkspace}
        />
        <p className="note" style={{ marginTop: 14 }}>
          {L('Personal and business records are kept apart.')}
        </p>
      </Fold>
      <Fold id="data" t={L('Your data')}>
        <p className="mute" style={{ marginBottom: 18 }}>
          {online()
            ? L('Your book is kept encrypted in the database of your DST Finance server. This device also keeps an encrypted copy, in case the server loses it.')
            : L('Your book is kept in this browser, on this device. Clearing browser data removes it.')}
        </p>
        {!demo && (
          <>
            <div className="two">
              <Btn c="p s" onClick={openBackup}>
                {L('Download backup')}
              </Btn>
              <Btn c="s" onClick={openRestore}>
                {L('Restore')}
              </Btn>
            </div>
            <p className="note" style={{ margin: '12px 0 22px' }}>
              {lastBackup() ? L('Last backup on this device: {0}', date(lastBackup())) : L('You have not made a backup on this device yet.')}
            </p>
          </>
        )}
        <div className="two">
          <Btn c="s" onClick={() => report('csv')}>
            {L('Export CSV')}
          </Btn>
          <Btn c="s" onClick={() => report('pdf')}>
            {L('Export PDF')}
          </Btn>
        </div>
      </Fold>
    </div>
  </>
);

/* ================= account: the person, then the login ================= */
const WRONG = () => L('The current password is not right.');
const PersonForm = () => {
  const canada = S.region === 'Canada',
    p = { ...S.prof, ...ui.prof };
  const submit = ev => {
    ev.preventDefault();
    const d = Object.fromEntries(Object.entries(formData(ev.target)).map(([k, v]) => [k, v.trim()]));
    if (canada)
      d.zip = d.zip
        .toUpperCase()
        .replace(/[ -]/g, '')
        .replace(/^(.{3})(.{3})$/, '$1 $2');
    ev.target.zip.value = d.zip;
    ui.prof = null;
    S.prof = { ...(S.prof?.photo && { photo: S.prof.photo }), ...d };
    S.name = d.first;
    if (canada && d.prov && !S.prov) setTax({ prov: d.prov });
    save();
    toast(L('Changes saved'));
  };
  return (
    <form className="fm" onSubmit={submit} onInput={ev => (ui.prof = { ...ui.prof, [ev.target.name]: ev.target.value })}>
      <Inp n="first" l={L('First name')} v={p.first} maxLength="40" autoComplete="given-name" />
      <Inp n="last" l={L('Last name')} v={p.last} maxLength="60" autoComplete="family-name" />
      <Inp
        n="phone"
        l={L('Phone')}
        v={p.phone}
        type="tel"
        maxLength="24"
        autoComplete="tel"
        pattern="[0-9+\(\) .\-]{7,24}"
        title={L('Use numbers, spaces and + only.')}
      />
      <Inp n="born" l={L('Date of birth')} v={p.born} type="date" max={today()} autoComplete="bday" />
      <Inp n="street" l={L('Address')} v={p.street} maxLength="120" autoComplete="street-address" />
      <Inp n="city" l={L('City')} v={p.city} maxLength="60" autoComplete="address-level2" />
      <div className="two">
        {canada ? (
          <Sel n="prov" l={L('Province')} list={[['', L('Choose')], ...PROV]} v={p.prov} autoComplete="address-level1" />
        ) : (
          <Inp n="prov" l={L('Province or state')} v={p.prov} maxLength="60" autoComplete="address-level1" />
        )}
        <Inp
          n="zip"
          l={L('Postal code')}
          v={p.zip}
          maxLength="12"
          autoComplete="postal-code"
          {...(canada && { placeholder: 'A1A 1A1', pattern: '[A-Za-z][0-9][A-Za-z][ \\-]?[0-9][A-Za-z][0-9]', title: L('Like A1A 1A1') })}
        />
      </div>
      <p className="note">
        {online()
          ? L('All of this is optional. It is encrypted before it goes into the database.')
          : L('All of this is optional. It is encrypted with your book and stays on this device.')}
      </p>
      <button className="btn p w">{L('Save')}</button>
    </form>
  );
};

const EmailSheet = () => (
  <Sheet
    t={L('Change email')}
    save={async d => {
      const r = await back.changeEmail(d.old, d.email.trim());
      if (r === 'exists') return L('There is already an account with this email.');
      if (r !== true) return WRONG();
      await refreshAccount();
      done(L('Changes saved'));
    }}
  >
    <label>
      {L('New email')}
      <input type="email" name="email" id="f-email" required autoComplete="email" maxLength="200" />
    </label>
    <Password n="old" l={L('Current password')} />
  </Sheet>
);
const PasswordSheet = () => (
  <Sheet
    t={L('Change password')}
    save={async d => {
      if (!(await back.changePassword(d.old, d.password))) return WRONG();
      await refreshAccount();
      done(L('Password changed'));
    }}
  >
    <Password n="old" l={L('Current password')} />
    <Password l={L('New password')} fresh />
  </Sheet>
);
const RecoverySheet = () => {
  const [code, setCode] = useState('');
  if (code)
    return (
      <Sheet t={L('Your recovery code')}>
        <RecoveryCode code={code} />
      </Sheet>
    );
  return (
    <Sheet
      t={L('New recovery code')}
      go={L('Make a new code')}
      save={async d => {
        const c = await back.newRecovery(d.old);
        if (!c) return WRONG();
        setCode(c);
      }}
    >
      <p>{L('The old code stops working.')}</p>
      <Password n="old" l={L('Current password')} />
    </Sheet>
  );
};
const openTwoStep = async () => {
  const { email, tfa } = session.account;
  if (tfa)
    return openSheet(
      <Sheet
        t={L('Two-step login')}
        go={L('Turn off')}
        save={async d => {
          if (!(await back.tfaOff(d.old))) return WRONG();
          await refreshAccount();
          done(L('Two-step login is off'));
        }}
      >
        <p>{L('Turn it off? Only your password will protect your book.')}</p>
        <Password n="old" l={L('Current password')} />
      </Sheet>
    );
  const secret = await back.tfaStart();
  openSheet(
    <Sheet
      t={L('Two-step login')}
      go={L('Turn on')}
      save={async d => {
        if (!(await back.tfaOn(digits(d.code)))) return L(WRONG_CODE);
        await refreshAccount();
        done(L('Two-step login is on'));
      }}
    >
      <TwoStep secret={secret} email={email} />
    </Sheet>
  );
};
const DeleteSheet = () => (
  <Sheet
    t={L('Delete my account and book')}
    go={L('Delete')}
    save={async d => {
      if (!(await back.remove(d.old))) return WRONG();
      session.account = null;
      closeSheet();
      location.hash = '';
      await leave();
      setUi({ mail: '' });
    }}
  >
    <p>
      {online()
        ? L('This deletes your login and your whole book from the server. It cannot be undone.')
        : L('This deletes your login and your whole book from this device. It cannot be undone.')}
    </p>
    <Password n="old" l={L('Current password')} />
  </Sheet>
);

const when = x => {
  const d = new Date(x);
  return `${date(iso(d))} ${d.toTimeString().slice(0, 5)}`;
};
const Security = () => {
  const a = session.account || {},
    others = (a.devices || []).filter(x => !x.here);
  return (
    <>
      <Card t={L('Login and security')}>
        {[
          ['chmail', L('Email'), a.email, () => openSheet(<EmailSheet />)],
          ['chpw', L('Change password'), '', () => openSheet(<PasswordSheet />)],
          ['tfa', L('Two-step login'), a.tfa ? L('On, with an authenticator app') : L('Off'), openTwoStep],
          ['newrc', L('New recovery code'), '', () => openSheet(<RecoverySheet />)]
        ].map(([id, t, sub, open]) => (
          <Row key={id} id={id} a={t} b={sub} onClick={open}>
            <Icon n="nx" />
          </Row>
        ))}
        <SetRow
          id="lock"
          t={L('Lock after')}
          list={[5, 15, 60].map(n => [n, L('{0} minutes', n)])}
          value={S.lock}
          onPick={n => change({ lock: +n })}
        />
        {!!a.seen?.length && (
          <p className="note">
            {L('Recent logins')}: {a.seen.slice(0, 3).map(when).join(', ')}
          </p>
        )}
      </Card>
      {!!others.length && (
        <Card t={L('Other devices')}>
          {others.map(x => (
            <Row key={x.id} a={x.device} b={when(x.seen * 1000)}>
              <Lk
                onClick={async () => {
                  await api('POST', `/me/devices/${x.id}/logout`);
                  await refreshAccount();
                  toast(L('That device is logged out'));
                }}
              >
                {L('Log out')}
              </Lk>
            </Row>
          ))}
        </Card>
      )}
      <Btn c="w" id="logout" onClick={() => leave()}>
        {L('Log out')}
      </Btn>
      <Lk c="tbad c" id="wipe" onClick={() => openSheet(<DeleteSheet />)}>
        {L('Delete my account and book')}
      </Lk>
    </>
  );
};

export const Account = () => {
  const setPhoto = photo => {
    const { photo: _, ...rest } = S.prof || {};
    S.prof = photo ? { ...rest, photo } : rest;
    save();
  };
  return (
    <>
      <Head t={L('Account')} />
      <div className="face">
        <Avatar c="xl" />
        <div>
          <label className="lk">
            {L(S.prof?.photo ? 'Change photo' : 'Add a photo')}
            <input
              type="file"
              id="f-photo"
              accept="image/*"
              className="hide"
              onChange={async ev => {
                const photo = await readPhoto(ev.target.files[0]);
                if (photo) setPhoto(photo);
              }}
            />
          </label>
          {S.prof?.photo && <Lk onClick={() => setPhoto(null)}>{L('Remove photo')}</Lk>}
        </div>
      </div>
      <Card t={L('Personal information')}>
        <PersonForm key={S.region === 'Canada'} />
      </Card>
      {demo ? (
        <Btn c="p w" onClick={leaveDemo}>
          {L('Create my account')}
        </Btn>
      ) : (
        <Security />
      )}
    </>
  );
};
