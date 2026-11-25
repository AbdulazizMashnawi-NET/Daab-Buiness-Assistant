<div align="center">
  <img src="public/assets/aistudio/daab-logo-dark_6a46e5f3.svg" alt="Daab logo" width="220" />
  <h1>Daab (دأب) — AI Business Assistant</h1>
  <p>
    Manage your tasks, contracts, invoices and deadlines in one place, in Arabic or English.<br/>
    Built with React 19, Firebase and Google Gemini.
  </p>
</div>

---

## Features

### Home dashboard («الرئيسية»)
- **Summary tiles:** tasks left today, overdue items, unpaid invoice amounts, active contracts. Each tile opens its page.
- **Needs your attention:** one list ranked by urgency, combining overdue tasks, overdue or soon-due invoices, and contracts ending soon.
- **Charts:** invoice collection (collected, not yet due, overdue) and deadlines over the next 4 weeks. Colours are checked for colour-blind safety in light and dark mode, and each chart has a hover tooltip and a screen-reader table.
- **Welcome card** for new workspaces, with one-click starting points.

### Tasks
- Categories (work, personal, finance, health), priorities, due dates and times.
- Views: Home (today), Upcoming, All, Completed, plus category filters and search.
- AI task parsing from free text and voice dictation (Gemini).
- Completion animations, undo, and daily progress.

### Contracts
- Step-by-step creation wizard: parties, scope, obligations, financial terms, clauses.
- Statuses: draft, under review, active, completed, terminated. Warns about contracts expiring within 30 days.
- Obligations checklist, attachments, activity history, and links to related invoices.
- **Dauob (دؤوب)** drafting assistant that turns a description into a draft contract.

### Invoices
- VAT-aware line items, discounts, partial payments and remaining balance.
- Live tax-invoice preview, plus print or save as PDF.
- Statuses: draft, unpaid, partially paid, paid, overdue. Can be linked to a contract.

### Document import
- Upload a PDF or image of an existing contract or invoice, or scan it with the camera. Gemini classifies it and extracts the fields, and you review low-confidence fields before saving.

### Everywhere
- One **Add** button on every page: operation, contract, invoice, or import a document.
- Arabic-first **RTL** and English **LTR**, with light and dark themes and a mobile-friendly layout.
- `prefers-reduced-motion` respected across all animations.
- **Guest mode** (data stays on the device) or **Google sign-in** (data synced to Cloud Firestore).

---

## Getting started

### 1. Install
```bash
npm install --legacy-peer-deps
```
*(or `bun install`)*

### 2. Configure
```bash
cp .env.example .env
```
Set `GEMINI_API_KEY` in `.env`. Only the server reads it, so it's never sent to the browser.

### 3. Run
```bash
npm run dev
```
Open http://localhost:3000. Choose **Try as guest (تجربة كضيف)** to use the app without signing in.

> **UI only:** `npx vite --port 5173` serves the interface without the Express API. Everything works except the AI features.

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Full stack: Express server + Vite dev middleware (`server.ts`) |
| `npx vite` | Client-only dev server |
| `npm run lint` | TypeScript type check (`tsc --noEmit`) |
| `npm run build` | Production build into `dist/` |
| `npm run start` | Serve the production build |
| `npx tsx --test <file>` | Run a test file (Node's built-in `node:test`), e.g. `src/utils/invoiceCalculations.test.ts` |

---

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | server | Required for AI task parsing, voice transcription and document extraction |
| `PORT` | server | Server port (default `3000`) |
| `VITE_ENABLE_AGENT` | client | Show or hide the header AI agent button (`true` / `false`). On in development, off in production |
| `VITE_DAUOB_ENDPOINT` | client | Backend for the Dauob contract-drafting assistant. When unset, the app uses clearly labelled demo drafts |
| `VITE_DOCUMENT_ANALYSIS_ENDPOINT` | client | Optional external document-analysis service |

---

## Project structure

```
server.ts                 Express server: Gemini API routes + Vite / static hosting
firestore.rules           Firestore security rules (owner-only access, strict schemas)
firebase-blueprint.json   Firestore data model (kept in sync with rules and TS types)
security_spec.md          Security invariants and the payloads the rules must reject
src/
  components/             UI: TaskWorkspace (app shell), HomeDashboard, ContractsView, InvoicesView, …
  context/                Firebase auth, language, theme, preferences providers
  hooks/                  useTasks, useBusinessRecords (guest localStorage vs Firestore)
  i18n/translations.ts    All UI copy in Arabic and English
  services/               API clients (task parsing, document processing, Dauob)
  types/                  Task and business (contract / invoice) models
  utils/                  Invoice calculations, bilingual status labels
```

---

## Data & privacy

- **Guest mode:** tasks, contracts and invoices are saved only in this browser's local storage. *Settings → Privacy & account → Clear local guest data* removes all of it.
- **Signed in:** data is stored in Cloud Firestore and is never cached in the guest storage on the device. `firestore.rules` gives each user access only to their own documents and checks every field.
- `firebase-applet-config.json` holds the Firebase **web** config. It's public by design, because Firebase web keys identify the project and aren't secrets. For production, restrict the key to your domains in Google Cloud Console and keep the security rules strict.

---

## Tech stack

React 19 · TypeScript · Tailwind CSS 4 · Vite · Express · Firebase Auth & Cloud Firestore · Google Gen AI SDK (Gemini) · Motion · Lucide icons
