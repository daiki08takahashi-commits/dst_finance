/* forms that rise from the bottom of the screen */
import { cloneElement, useEffect, useRef, useState } from 'react';
import { L } from '../lib/core.js';
import { save } from '../lib/session.js';
import { closeSheet, formData, still, toast, ui } from '../lib/ui.js';
import { IconBtn, Btn } from './parts.jsx';
import { Title } from './Title.jsx';

/* save gets the form's values. It may return a text to show as an error, which keeps the sheet open */
export const Sheet = ({ t, save: onSave, go, del, sure, children }) => {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [asked, setAsked] = useState(false);
  const submit = async ev => {
    ev.preventDefault();
    if (!onSave || busy) return;
    const work = onSave(formData(ev.target));
    if (work instanceof Promise) setBusy(true);
    setError('');
    try {
      setError((await work) || '');
    } catch {
      setError(L('Something went wrong. Try again.'));
    }
    setBusy(false);
  };
  return (
    <div className="in">
      <div className="dh">
        <h2 id="dt">
          <Title>{t}</Title>
        </h2>
        <IconBtn n="x" label={L('Close')} onClick={closeSheet} />
      </div>
      <form className="fm" onSubmit={submit}>
        {children}
        {error && (
          <p role="alert" className="tbad b err">
            {error}
          </p>
        )}
        {onSave && (
          <div className="two">
            {/* sure: the delete cannot be undone, so it asks once more */}
            {del && (
              <Btn c={asked ? 'danger' : ''} onClick={() => (sure && !asked ? setAsked(true) : del())}>
                {asked ? L('Yes, delete it') : L('Delete')}
              </Btn>
            )}
            <button className="btn p" disabled={busy}>
              {busy ? L('One moment…') : go || L('Save')}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

/* after a change: keep it, close the sheet and say so */
export const done = (text, undo) => {
  save();
  closeSheet();
  if (text) toast(text, undo);
};

let count = 0;
export const SheetHost = () => {
  const ref = useRef(null),
    [shown, setShown] = useState(null),
    wanted = ui.sheet;
  useEffect(() => {
    const box = ref.current;
    if (wanted) {
      box.classList.remove('out');
      setShown(cloneElement(wanted, { key: ++count }));
      if (!box.open) box.showModal();
      return;
    }
    if (!box.open) return;
    const end = () => {
      box.close();
      box.classList.remove('out');
      setShown(null);
    };
    if (still()) return end();
    box.classList.add('out');
    const t = setTimeout(end, 230);
    return () => clearTimeout(t);
  }, [wanted]);
  useEffect(() => {
    if (!shown) return;
    ref.current.scrollTop = 0;
    ref.current.querySelector('[data-focus]')?.focus();
  }, [shown]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dt"
      onClick={ev => ev.target === ref.current && closeSheet()}
      onCancel={ev => {
        ev.preventDefault();
        closeSheet();
      }}
    >
      {shown}
    </dialog>
  );
};
