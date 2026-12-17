/* the frame around every screen: navigation, the open page, sheets and messages */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Icon } from './components/Icon.jsx';
import { SheetHost } from './components/Sheet.jsx';
import { Lk } from './components/parts.jsx';
import { useGlide, useSlide } from './components/motion.js';
import { B, L, P, S, demo } from './lib/core.js';
import { leaveDemo, save } from './lib/session.js';
import { closeSheet, openSheet, setUi, ui, useHash, useStore } from './lib/ui.js';
import { Assistant } from './pages/assistant.jsx';
import { Auth } from './pages/auth.jsx';
import { Audit, BusinessHome, Categories, Claims, Departments, Invoices, More, Reports, StartCompany, Team } from './pages/business.jsx';
import { Book, Calendar, Home, Insights, Plans, Wallets } from './pages/household.jsx';
import { Scan } from './pages/scan.jsx';
import { Account, Avatar, Settings } from './pages/settings.jsx';

/* address, icon, name, page */
const PERSONAL = [
  ['home', 'home', 'Home', Home],
  ['book', 'book', 'Book', Book],
  ['scan', 'scan', 'Scan', Scan],
  ['insights', 'chart', 'Insights', Insights],
  ['plans', 'flag', 'Plans', Plans],
  ['wallets', 'wallet', 'Wallets', Wallets],
  ['calendar', 'cal', 'Calendar', Calendar],
  ['assistant', 'chat', 'Assistant', Assistant],
  ['account', 'user', 'Account', Account],
  ['setup', 'gear', 'Settings', Settings]
];
const BUSINESS = [
  ['bhome', 'home', 'Home', BusinessHome],
  ['claims', 'file', 'Claims', Claims],
  ['scan', 'scan', 'Scan', Scan],
  ['invoices', 'list', 'Invoices', Invoices],
  ['team', 'team', 'Team', Team],
  ['departments', 'pie', 'Budgets', Departments],
  ['categories', 'list', 'Claim categories', Categories],
  ['reports', 'chart', 'Reports', Reports],
  ['audit', 'log', 'Audit log', Audit],
  ['account', 'user', 'Account', Account],
  ['setup', 'gear', 'Settings', Settings]
];
const MORE = ['more', 'gear', 'More', () => <More pages={BUSINESS.slice(4)} />];
/* the five tabs on a phone, and the tab that each other page belongs to */
const TABS = ['home', 'book', 'insights', 'plans', 'setup'],
  UNDER = { scan: 'book', calendar: 'book', wallets: 'book', account: 'setup' },
  WIDE = { home: 'wide', bhome: 'wide', wallets: 'wide', book: 'wide flip' };

const Links = ({ list, current, gap }) =>
  list.map(([id, icon, name], i) => [
    i === gap && <span className="sp" key="gap" />,
    <a href={'#' + id} key={id} aria-current={id === current ? 'page' : undefined}>
      <Icon n={icon} />
      {L(name)}
    </a>
  ]);

const Frame = ({ hash }) => {
  const business = S.ws === 'business',
    list = business ? BUSINESS : PERSONAL,
    tabs = business ? [...BUSINESS.slice(0, 4), MORE] : TABS.map(id => PERSONAL.find(x => x[0] === id)),
    found = [...list, MORE].find(x => x[0] === hash && (business || x !== MORE)) || list[0],
    [id, , , Page] = found,
    place = list.indexOf(found),
    was = useRef(place);
  const moved = was.current !== place;
  if (moved) ui.dir = place < was.current ? -1 : 1;
  useLayoutEffect(() => {
    was.current = place;
    scrollTo(0, 0);
  }, [id]);
  const part = { insights: ui.ins, plans: ui.plan, book: ui.month, calendar: ui.calMonth }[id] ?? '',
    main = useSlide(id, part, ui.dir),
    side = useGlide('[aria-current]', true),
    tab = useGlide('[aria-current]'),
    inTabs = tabs.some(x => x[0] === id),
    lit = inTabs ? id : business ? 'more' : UNDER[id],
    sample = (business ? B : P).demo && place === 0;
  return (
    <>
      <nav className="side" aria-label={L('Main')} ref={side}>
        <span className="mark" />
        <span className="ttl">DST FINANCE</span>
        <Links list={list} current={id} gap={list.length - 2} />
      </nav>
      <div>
        <header className="top">
          <span className="mark" />
          <span className="ttl">DST FINANCE</span>
          {!business && (
            <a className="ib" href="#assistant" aria-label={L('Assistant')}>
              <Icon n="chat" />
            </a>
          )}
          <a className="ib" href="#account" aria-label={L('Account')}>
            <Avatar />
          </a>
        </header>
        <main className={WIDE[id] || ''} ref={main}>
          <Page key={id} />
          {sample && (
            <p className="note full">
              {L('You are looking at sample data.')}{' '}
              {business ? (
                <Lk onClick={() => openSheet(<StartCompany />)}>{L('Start with my own')}</Lk>
              ) : (
                <Lk onClick={leaveDemo}>{L('Create my account')}</Lk>
              )}
            </p>
          )}
        </main>
      </div>
      <nav className="tab" aria-label={L('Main')} ref={tab}>
        <Links list={tabs} current={lit} />
      </nav>
    </>
  );
};

const Toast = () => {
  const t = ui.toast;
  return (
    <div id="toast" role="status">
      {t && <span key={t.id}>{t.text}</span>}
      {t?.undo && (
        <Lk
          onClick={() => {
            t.undo();
            setUi({ toast: null });
            save();
          }}
        >
          {L('Undo')}
        </Lk>
      )}
    </div>
  );
};

export const App = () => {
  useStore();
  const hash = useHash(),
    open = !ui.auth && P && (S.ws !== 'business' || B);
  useEffect(closeSheet, [hash]);
  useLayoutEffect(() => {
    const page = document.documentElement;
    page.lang = S.lang;
    if (S.theme === 'auto') delete page.dataset.mode;
    else page.dataset.mode = S.theme;
  });
  return (
    <>
      <div id="app" className={open ? 'in' : ''}>
        {open ? <Frame hash={hash} /> : <Auth />}
      </div>
      <SheetHost />
      <Toast />
    </>
  );
};
