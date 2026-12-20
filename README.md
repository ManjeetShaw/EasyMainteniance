# UTTARAYAN: Community Management Portal

Apartment maintenance, collections, expenses, dues, notices and reports.
React + Vite + Tailwind (client) | Node + Express + MongoDB + Mongoose (server).

## 1. Requirements
- Node.js 18 or newer
- MongoDB 5+ **as a replica set** (MongoDB Atlas works out of the box). A plain local `mongod` also runs, but without multi-document transactions; the server prints a warning. For a local replica set: `mongod --replSet rs0` then once in mongosh: `rs.initiate()`; use `MONGO_URI=mongodb://127.0.0.1:27017/uttarayan?replicaSet=rs0`.

## 2. First run
```bash
# API
cd server
npm install
cp .env.example .env        # edit: MONGO_URI, JWT_SECRET (long random), ADMIN_EMAIL, ADMIN_PASSWORD
npm run seed:admin          # creates the first admin (you must change the password at first login)
npm run dev                 # API on http://localhost:5000

# Web app (second terminal)
cd client
npm install
npm run dev                 # http://localhost:5173  (proxies /api to port 5000)
```
Production: `cd client && npm run build`, then `cd ../server && npm start`. The API serves the built app from one port.

## 3. Setting up your real data (in this order)
1. Log in as admin, open **Settings**: set the **tracking start month** (first month you charge maintenance) and the **opening cash balance**.
2. Open **Residents / Flats**, click **Import**, and paste your 16 flats from Excel or Google Sheets.
   Columns: `flatNumber, name, phone, email, monthlyAmount, occupancyStatus, openingDue`
   (`openingDue` = unpaid amount carried over from before the start month; leave 0 if none.)
3. Open a flat, then **Create resident login** to give a resident access.
4. Record payments under **Collections** and spending under **Expenses**. Publish each month's statement from **Notice Board**.

## 4. How the accounting works
- Each flat has a maintenance rate with an *effective-from month*. Monthly obligations are generated from it, so changing a rate never rewrites past months.
- Dues are never stored as totals. They are computed from **obligations minus active payment allocations**.
- A payment is allocated to the **oldest due month first**; any excess goes to future months as advance. The admin can choose the months manually, and can change the allocation later.
- Payments and expenses are **never overwritten or deleted**. Corrections are done by reversal (with a mandatory reason) or reallocation, and every change goes to the append-only audit log.
- Opening balance of a month = previous month's closing balance. Closing = opening + collected - expenses. All of it is calculated on the server from the raw records.
- Duplicate submissions are blocked with an idempotency key; each payment runs in a database transaction and a per-flat write lock stops concurrent payments from over-allocating.

## 5. Roles
- **ADMIN**: everything.
- **RESIDENT**: own profile, payment history, dues, PDF statement, published monthly notices, community-level statements. Cannot modify anything; the server enforces this on every route.

## 6. Demo data (development only)
`npm run seed:demo` (in `server`) fills a **separate** database (`uttarayan_demo`) with 16 fake flats and 6 months of activity. Run the API against it with
`MONGO_URI=mongodb://127.0.0.1:27017/uttarayan_demo npm run dev`, log in as `demo.admin@example.com` / `Demo@12345`. It refuses to run if it would write into your real database.

## 7. Tests
`cd server && npm test` runs the accounting-engine tests (no database needed). `node test/integration.mjs` runs the full API scenario suite against a replica-set MongoDB (set `TEST_MONGO_URI`; it **drops that database**, so use a throwaway one).

## 8. Notifications
In-app only (bell icon). They are stored in a `notifications` collection with a `channels` field, so an email or WhatsApp sender can be added later as a worker that reads new notifications. No external service is assumed.

## 9. Deployment checklist
- Strong `JWT_SECRET`; HTTPS in front of the API; set `CLIENT_ORIGIN` if the client is hosted separately (and `VITE_API_URL` at client build time).
- Use MongoDB Atlas or a replica set, with backups.
- Receipt files are stored in `server/uploads`; back that folder up too.
