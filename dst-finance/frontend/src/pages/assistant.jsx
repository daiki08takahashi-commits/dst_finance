/* questions about the book. Common ones are answered from the records on the device;
   anything else goes to Claude when the app is opened inside Claude */
import { useEffect, useRef } from 'react';
import { Btn, Head, Lk } from '../components/parts.jsx';
import { ASK, answer, askClaude } from '../lib/book.js';
import { L, P, money } from '../lib/core.js';
import { save } from '../lib/session.js';
import { formData, setUi, still, toast, ui } from '../lib/ui.js';

async function ask(q) {
  if (ui.busy) return;
  P.chat.push({ me: 1, t: q });
  const known = answer(q);
  if (known) {
    P.chat.push(known);
    return save();
  }
  setUi({ busy: true });
  const book = P;
  let t;
  try {
    t = (await askClaude(q)) || L('I can answer the questions shown above the box. For anything else, open the published app while signed in to Claude.');
  } catch (x) {
    t = x?.text || L('I could not get an answer this time. Try again, or tap a question above the box.');
  }
  book.chat.push({ t });
  book.chat = book.chat.slice(-30);
  ui.busy = false;
  save();
}

export const Assistant = () => {
  const end = useRef(null),
    count = P.chat.length;
  useEffect(() => {
    if (count) end.current?.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
  }, [count, ui.busy]);
  const decide = (m, yes) => {
    m.done = 1;
    if (yes) P.bud[m.act.cat] = m.act.to;
    P.chat.push({ t: yes ? L('Done. The {0} budget is now {1}.', L(m.act.cat).toLowerCase(), money(m.act.to, 0)) : L('Nothing changed.') });
    save();
  };
  const clear = () => {
    const old = P.chat;
    P.chat = [];
    save();
    toast(L('Deleted'), () => (P.chat = old));
  };
  return (
    <>
      <Head t={L('Assistant')}>{count > 0 && <Lk onClick={clear}>{L('Clear')}</Lk>}</Head>
      <div className="msg ai">{L('Ask about your money. I ask you before I change anything.')}</div>
      {P.chat.map((m, i) => (
        <div key={i} className={'msg ' + (m.me ? 'me' : 'ai')} ref={i === count - 1 ? end : null}>
          {m.t}
          {m.act && !m.done && (
            <div className="two" style={{ marginTop: 12 }}>
              <Btn c="p s" onClick={() => decide(m, true)}>
                {L('Yes, change it')}
              </Btn>
              <Btn c="s" onClick={() => decide(m, false)}>
                {L('No')}
              </Btn>
            </div>
          )}
        </div>
      ))}
      {ui.busy && (
        <div className="msg ai" role="status">
          {L('Looking at your records…')}
        </div>
      )}
      <div className="ask h">
        {ASK.map(q => (
          <button type="button" key={q} onClick={() => ask(L(q))}>
            {L(q)}
          </button>
        ))}
      </div>
      <form
        className="cmp"
        onSubmit={ev => {
          ev.preventDefault();
          const q = formData(ev.target).q.trim();
          if (!q || ui.busy) return;
          ev.target.reset();
          ask(q);
        }}
      >
        <input name="q" autoComplete="off" required aria-label={L('Your question')} placeholder={L('Your question')} />
        <button className="btn p">{L('Ask')}</button>
      </form>
    </>
  );
};
