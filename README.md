# DST Finance

A simple household account book for Canada. It shows how much you can spend each day until payday.

## The languages, and what each one does

| Language | Folder | Job |
|---|---|---|
| **React, HTML, CSS** | `frontend/` | Every screen, in English, French, Dutch and Estonian |
| **Python** | `backend/python/` | Login, two-step code, recovery code, the database and the API that the screens talk to |
| **C++** | `backend/cpp/` | The daily amount and the 45-day forecast |
| **Ruby** | `backend/ruby/` | Writes down repeating bills and pay when their date arrives |
| **Java** | `backend/java/` | PDF and CSV reports |
| **C#** | `backend/csharp/` | Business rules: who may do what, claims, invoices and sales tax |
| **SQL (SQLite)** | `backend/python/dst/schema.sql` | The relational database |

```
 React screens ──> Python API ──> SQLite database
                       ├──> C++   (loaded as a library)
                       ├──> Ruby  (run when the book opens)
                       ├──> Java  (local service, port 8082)
                       └──> C#    (local service, port 8083)
```

Only the Python API is open to the browser. The Java and C# services refuse any call without a secret that Python shares with them.

## Run it

Install these once:

- [Python](https://www.python.org/downloads) 3.11 or newer
- [Node.js](https://nodejs.org) 22 or newer
- [Java JDK](https://adoptium.net) 21 or newer
- [.NET SDK](https://dotnet.microsoft.com/download) 8 or newer
- [Ruby](https://www.ruby-lang.org/en/downloads) 3 or newer
- A C++ compiler. On a Mac: `xcode-select --install`

Then, inside this folder:

```
python3 start.py
```

It tells you if something is missing, builds every part and starts the app. Open http://127.0.0.1:8000. Press Ctrl+C to stop.

With Docker Desktop instead, run `docker compose up --build`. You then need no languages installed.

### Only the screens

The screens also work without a backend. The book is then kept in the browser, encrypted with the password.

```
cd frontend
npm install
npm run dev
```

`npm run single` puts everything in one file, `frontend/dist-single/index.html`.

## Test it

```
python3 start.py --test
```

This runs the tests of all the languages. GitHub runs the same command on every push.

## Put it on GitHub, with GitHub Desktop

1. **File > Add Local Repository**, and choose this `dst-finance` folder.
2. Click **create a repository**. Leave the README box empty and set Git ignore to **None**. Click **Create Repository**.
3. Click **Publish repository**. Keep **Keep this code private** ticked (see Font).

After a change: write a summary, **Commit to main**, then **Push origin**. Render and Cloudflare update by themselves.

## Put it online

**Render** runs every language, and the whole app works at its address.

1. At https://dashboard.render.com, choose **New > Blueprint**, connect this repository, then **Deploy Blueprint**. It reads `render.yaml`.
2. Copy the address, for example `https://dst-finance.onrender.com`.

**Cloudflare Pages** shows the screens and passes logins and saving on to Render.

1. **Workers & Pages > Create application > Pages > Import an existing Git repository**, and choose this repository.
2. Framework preset **React (Vite)**, build command `npm run build`, output `dist`, root directory `frontend`.
3. Environment variable `DST_API` = your Render address.
4. **Save and Deploy**.

Without `DST_API`, the Cloudflare site keeps each book in the visitor's own browser.

On Render's free plan the app sleeps after 15 minutes and **forgets every account** when it does. A device that was used before can bring its book back, but a new device cannot. For real use, take a paid plan with a disk: `render.yaml` shows the lines to change.

`data/` holds your database and its keys. `.gitignore` keeps it off GitHub. Back it up somewhere private: without `dst_data_key.txt` the encrypted parts cannot be read again.

## Install it like an app

Chrome and Edge show an install icon in the address bar. On an iPhone, use Share > Add to Home Screen.

## Backups

**Settings > Your data > Download backup** makes one encrypted file with the whole book. **Restore** brings it back, also into a new account or another copy of the app. Nobody can open the file without its password.

## Login and privacy

- Passwords and recovery codes are stored as Argon2 hashes.
- The two-step code works with any authenticator app. A code can be used once.
- Everything people write down is encrypted in the database: names, amounts, dates, categories, receipts and Business records. Settings, email addresses and login times are not.
- A save writes only the records that changed.
- Each device also keeps an encrypted copy of the book, which opens only with the login password. If the server loses the account, log in on that device and the app offers to bring the book back.
- The app logs out after 15 minutes without use. Change this in Account.
- Forgotten passwords need the recovery code. The app does not send email.

## Before you open it to other people

- It is built to run on one computer. For the internet, use HTTPS and `DST_SECURE_COOKIE=1` (`render.yaml` sets this), and have the security checked. Anyone with the address can create an account.
- "Viewing as" in Business shows what each role may do. Employees do not have their own logins yet.
- This is a household account book, not a bank app. It is not connected to any bank, and people write down their own entries.

## Font

The title font is *a Astro Space*. Its licence is **freeware, non-commercial**. Contact the maker before DST Finance is sold or used in a business: https://www.fontspace.com/a-astro-space-font-f46028
