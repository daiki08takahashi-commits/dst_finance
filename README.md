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

With Docker instead, see the first lines of `docker-compose.yml`. You then need no languages installed.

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

## Put it on GitHub

1. On github.com, create a new empty repository called `dst-finance`. Choose **Private** (see Font).
2. In a terminal, inside this folder:

```
git init -b main
git add .
git commit -m "DST Finance"
git remote add origin https://github.com/YOUR-NAME/dst-finance.git
git push -u origin main
```

`data/` holds your database and its keys. `.gitignore` keeps it off GitHub. Back it up somewhere private: without `dst_data_key.txt` the encrypted parts cannot be read again.

## Login and privacy

- Passwords and recovery codes are stored as Argon2 hashes.
- The two-step code works with any authenticator app. A code can be used once.
- Names, notes, receipts and personal information are encrypted in the database. Amounts, dates, categories and Business records are not.
- The app logs out after 15 minutes without use. Change this in Account.
- Forgotten passwords need the recovery code. The app does not send email.

## Before you open it to other people

- It is built to run on one computer. For the internet, put it behind HTTPS, set `DST_SECURE_COOKIE=1`, and have the security checked.
- "Viewing as" in Business shows what each role may do. Employees do not have their own logins yet.
- The app is not connected to any bank. People write down their own entries.

## Font

The title font is *a Astro Space*. Its licence is **freeware, non-commercial**. Contact the maker before DST Finance is sold or used in a business: https://www.fontspace.com/a-astro-space-font-f46028
