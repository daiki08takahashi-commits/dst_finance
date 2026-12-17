/* saving the book to a file, and bringing it back */
import { useState } from 'react';
import { Sheet } from '../components/Sheet.jsx';
import { Btn, Card, Row } from '../components/parts.jsx';
import { readBackup, restoreBackup, saveBackup } from '../lib/backup.js';
import { L, P, date } from '../lib/core.js';
import { closeSheet, openSheet, toast } from '../lib/ui.js';
import { Password } from './auth.jsx';

export const BackupSheet = () => (
  <Sheet
    t={L('Download a backup')}
    go={L('Download')}
    save={async d => {
      if (d.password !== d.again) return L('The two passwords are not the same.');
      await saveBackup(d.password);
      closeSheet();
      toast(L('Backup made. Keep the file and its password in a safe place.'));
    }}
  >
    <p>{L('One file with your whole book: household, business and personal information. It is locked with a password that you choose now.')}</p>
    <Password l={L('Password for this file')} fresh />
    <Password n="again" l={L('The same password again')} />
    <p className="note">{L('Without this password nobody can open the file, not even you.')}</p>
  </Sheet>
);

const refused = x => (x.status === 422 ? L('This backup could not be read completely, so nothing was changed.') : null);
const Confirm = ({ made, book }) => {
  const p = book.personal;
  return (
    <Sheet
      t={L('Restore this backup?')}
      go={L('Replace my book')}
      save={async () => {
        try {
          await restoreBackup(book);
        } catch (x) {
          const text = refused(x);
          if (text) return text;
          throw x;
        }
        closeSheet();
        toast(L('Your backup is back'));
      }}
    >
      <Card>
        <Row a={L('Made on')}>
          <b>{date(made)}</b>
        </Row>
        <Row a={L('Entries')}>
          <b>{p.tx.length}</b>
        </Row>
        <Row a={L('Wallets')}>
          <b>{p.acc.length}</b>
        </Row>
        <Row a={L('Business')}>
          <b>{book.company ? book.company.name : '–'}</b>
        </Row>
      </Card>
      {P.tx.length > 0 && <p className="b tbad">{L('This replaces the {0} entries you have now, and your business records.', P.tx.length)}</p>}
      <p className="note">{L('Your login email and password stay the same.')}</p>
    </Sheet>
  );
};
export const RestoreSheet = () => {
  const [file, setFile] = useState(null);
  return (
    <Sheet
      t={L('Restore a backup')}
      go={L('Open the backup')}
      save={async d => {
        if (!file) return L('Choose your backup file first.');
        const r = await readBackup(file, d.password);
        if (r.error) return L(r.error);
        openSheet(<Confirm {...r} />);
      }}
    >
      <label className="btn w">
        {file ? file.name : L('Choose the backup file')}
        <input type="file" id="f-backup" accept=".json,application/json" className="hide" onChange={ev => setFile(ev.target.files[0] || null)} />
      </label>
      <Password l={L('Password for this file')} />
      <p className="note">{L('Nothing changes yet. You see what is inside first.')}</p>
    </Sheet>
  );
};
export const openBackup = () => openSheet(<BackupSheet />);
export const openRestore = () => openSheet(<RestoreSheet />);
