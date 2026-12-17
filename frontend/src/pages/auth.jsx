/* login, two-step code, recovery and account creation */
import qrcode from 'qrcode-generator';
import { useEffect, useState } from 'react';
import { Title } from '../components/Title.jsx';
import { Btn, Lk } from '../components/parts.jsx';
import { useSlide } from '../components/motion.js';
import { tidy } from '../lib/backup.js';
import { Copy } from '../lib/copy.js';
import { L, S, date, iso } from '../lib/core.js';
import { back, enter, save, session, startDemo } from '../lib/session.js';
import { Vault } from '../lib/vault.js';
import { formData, setUi, ui } from '../lib/ui.js';

export const Password = ({ n = 'password', l, fresh }) => {
  const [show, setShow] = useState(false);
  return (
    <label>
      {l}
      <span className="pw">
        <input
          type={show ? 'text' : 'password'}
          name={n}
          id={'f-' + n}
          required
          minLength={fresh ? 10 : undefined}
          maxLength="200"
          autoComplete={fresh ? 'new-password' : 'current-password'}
        />
        <button type="button" onClick={() => setShow(!show)}>
          {show ? L('Hide') : L('Show')}
        </button>
      </span>
      {fresh && <span className="note">{L('At least 10 characters')}</span>}
    </label>
  );
};
const Code = () => (
  <label>
    {L('6-digit code')}
    <input name="code" id="f-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength="7" required className="code" />
  </label>
);
const Email = ({ v = '' }) => (
  <label>
    {L('Email')}
    <input type="email" name="email" id="f-email" defaultValue={v} autoComplete="username" required maxLength="200" />
  </label>
);
const Qr = ({ text }) => {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return (
    <svg className="qr" viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={L('QR code for your authenticator app')}>
      <rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
};
export const TwoStep = ({ secret, email }) => (
  <>
    <p>{L('Scan this with an authenticator app, then type the code it shows.')}</p>
    <Qr text={`otpauth://totp/${encodeURIComponent('DST Finance:' + email)}?secret=${secret}&issuer=DST%20Finance`} />
    <details className="more">
      <summary>{L('Cannot scan it?')}</summary>
      <p className="key1 secret">{secret.match(/.{1,4}/g).join(' ')}</p>
    </details>
    <Code />
  </>
);
export const RecoveryCode = ({ code }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      getSelection().selectAllChildren(document.getElementById('rc'));
    }
  };
  return (
    <>
      <p className="key1" id="rc">
        {code}
      </p>
      <Btn c="w" onClick={copy}>
        {copied ? L('Copied') : L('Copy')}
      </Btn>
    </>
  );
};
export const digits = code => code.replace(/\s/g, '');
export const WRONG_CODE = 'That code is not right. Wait for the next one and try again.';
const WAIT = 'Too many tries. Wait a moment, then try again.',
  NONE = 'There is no account on this device yet. Create one first.';

/* onSend returns a text to show as an error, or nothing */
const Form = ({ t, onSend, go, children, after }) => {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const submit = async ev => {
    ev.preventDefault();
    if (busy) return;
    const d = formData(ev.target);
    setBusy(true);
    setError('');
    try {
      const problem = await onSend(d);
      if (problem) setError(problem);
    } catch {
      setError('Something went wrong. Try again.');
    }
    setBusy(false);
  };
  return (
    <>
      <h1>
        <Title>{t}</Title>
      </h1>
      <form className="fm" onSubmit={submit}>
        {children}
        {error && (
          <p role="alert" className="tbad b err">
            {L(error)}
          </p>
        )}
        <button className="btn p w" disabled={busy}>
          {busy ? L('One moment…') : go}
        </button>
      </form>
      <div className="alt">{after}</div>
    </>
  );
};

/* things shown once, between creating an account and opening it */
let fresh = { email: '', code: '', secret: '', recovered: false };
const open = auth => {
  const typed = document.getElementById('f-email')?.value;
  setUi({ auth, msg: '', ...(typed !== undefined && { mail: typed }) });
};

/* the server lost the account, but this device has the book */
const Gone = () => {
  const [made, setMade] = useState(0);
  useEffect(() => {
    Copy.find(fresh.email, fresh.password).then(x => setMade(x?.made || 0));
  }, []);
  return (
    <Form
      t={L('Your book is safe')}
      go={L('Bring my book back')}
      onSend={async () => {
        const { email, password } = fresh,
          kept = await Copy.find(email, password),
          r = await back.create(email, password);
        if (r.error) return 'The password of this account was changed on another device. Use the new one.';
        await back.restore(tidy(kept.book));
        fresh = { email, code: r.code };
        open('saved');
      }}
      after={<Lk onClick={() => open('login')}>{L('Back')}</Lk>}
    >
      <p>{L('The server no longer has this account, but this device kept an encrypted copy.')}</p>
      {made > 0 && (
        <p className="b">
          {L('Newest change')}: {date(iso(new Date(made)))} {new Date(made).toTimeString().slice(0, 5)}
        </p>
      )}
      <p className="note">{L('Two-step login has to be turned on again.')}</p>
    </Form>
  );
};

const PAGES = {
  login: () => (
    <>
      <Form
        t={L('Log in')}
        go={L('Log in')}
        onSend={async d => {
          fresh.email = d.email.trim();
          const r = await back.login(fresh.email, d.password);
          if (r === 'ok') return void (await enter());
          if (r === 'code') return void open('code');
          if (r === 'gone') {
            fresh.password = d.password;
            return void open('gone');
          }
          return { wait: WAIT, none: NONE }[r] || 'The email or password is not right.';
        }}
        after={
          <>
            <Lk onClick={() => open('forgot')}>{L('Forgot password?')}</Lk>
            <Lk onClick={() => open('create')}>{L('Create an account')}</Lk>
          </>
        }
      >
        {ui.msg && <p className="mute">{ui.msg}</p>}
        <Email v={ui.mail ?? (session.mode === 'local' ? Vault.account()?.email : '')} />
        <Password l={L('Password')} />
      </Form>
      <div className="alt low">
        <Lk onClick={startDemo}>{L('Look around with sample data')}</Lk>
      </div>
    </>
  ),
  gone: () => <Gone />,
  create: () => (
    <Form
      t={L('Create an account')}
      go={L('Create account')}
      onSend={async d => {
        const email = d.email.trim(),
          r = await back.create(email, d.password);
        if (r.error)
          return session.mode === 'server' ? 'There is already an account with this email. Log in instead.' : 'This device already has an account. Log in instead.';
        fresh = { email, code: r.code };
        open('saved');
      }}
      after={<Lk onClick={() => open('login')}>{L('I have an account')}</Lk>}
    >
      <Email v={ui.mail ?? ''} />
      <Password l={L('Password')} fresh />
    </Form>
  ),
  code: () => (
    <Form
      t={L('Two-step login')}
      go={L('Continue')}
      onSend={async d => {
        const r = await back.second(digits(d.code));
        if (r !== 'ok') return r === 'wait' ? WAIT : WRONG_CODE;
        await enter();
      }}
      after={
        <>
          <Lk onClick={() => open('forgot')}>{L('Use my recovery code')}</Lk>
          <Lk onClick={() => open('login')}>{L('Back')}</Lk>
        </>
      }
    >
      <p>{L('Type the code from your authenticator app.')}</p>
      <Code />
    </Form>
  ),
  forgot: () => (
    <Form
      t={L('Reset password')}
      go={L('Save new password')}
      onSend={async d => {
        const r = await back.recover((d.email || '').trim(), d.rcode, d.password);
        if (r.error) return { none: NONE, wait: WAIT }[r.error] || 'That recovery code is not right.';
        fresh = { code: r.code, recovered: true };
        open('saved');
      }}
      after={<Lk onClick={() => open('login')}>{L('Back')}</Lk>}
    >
      <p>{L('Use the recovery code you saved when you created your account.')}</p>
      {session.mode === 'server' && <Email v={ui.mail ?? ''} />}
      <label>
        {L('Recovery code')}
        <input
          name="rcode"
          id="f-rcode"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck="false"
          placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
        />
      </label>
      <Password l={L('New password')} fresh />
    </Form>
  ),
  saved: () => (
    <>
      <h1>
        <Title>{L('Your recovery code')}</Title>
      </h1>
      <div className="fm">
        <p>{L('Write this down or keep it in a password manager. It is the only way back in if you forget your password.')}</p>
        <RecoveryCode code={fresh.code} />
        <Btn
          c="p w"
          onClick={async () => {
            if (fresh.recovered) return enter();
            fresh.secret = await back.tfaStart();
            open('tfa');
          }}
        >
          {L('I have saved it')}
        </Btn>
      </div>
    </>
  ),
  tfa: () => (
    <Form
      t={L('Two-step login')}
      go={L('Turn on')}
      onSend={async d => {
        if (!(await back.tfaOn(digits(d.code)))) return WRONG_CODE;
        await enter();
      }}
      after={<Lk onClick={enter}>{L('Not now')}</Lk>}
    >
      <TwoStep secret={fresh.secret} email={fresh.email} />
    </Form>
  )
};

export const Auth = () => {
  const Page = PAGES[ui.auth] || PAGES.login,
    box = useSlide('auth', ui.auth, 1);
  if (!globalThis.crypto?.subtle)
    return (
      <main className="auth">
        <h1>DST FINANCE</h1>
        <p>{L('Login needs a secure address. Open this page over https or on localhost.')}</p>
      </main>
    );
  const speak = lang => {
    S.lang = lang;
    S.num = lang === 'fr' ? 'fr' : 'en';
    save();
  };
  return (
    <main className="auth" ref={box}>
      <div className="brand">
        <span className="mark" />
        <span className="ttl">DST FINANCE</span>
      </div>
      <Page key={ui.auth} />
      {(ui.auth === 'login' || ui.auth === 'create') && (
        <p className="langs">
          {[
            ['en', 'English'],
            ['fr', 'Français']
          ].map(([k, name]) => (
            <button type="button" key={k} aria-pressed={S.lang === k} onClick={() => speak(k)}>
              {name}
            </button>
          ))}
        </p>
      )}
    </main>
  );
};
