<div align="center">

<img src="apps/web/public/brand/icon-192.png" width="120" alt="Daab" />

# Daab: AI business manager, Arabic-first

Tasks, contracts and invoices in one place, with an assistant (Dauob) that suggests while you approve. A web app in Arabic and English.

Persistent in your work, diligent with your tasks

<a href="https://claude.ai/artifact/TauaoU5UQ54CkrjskBCTB9"><img src="https://img.shields.io/badge/Daab_Brand_Guide-Open-EA5A1E?style=for-the-badge&labelColor=111111" alt="Open the Daab Brand Guide" /></a>

Status: alpha version, not production-ready yet.

</div>

---

## Screens

These are Figma design screens with example data, not captures of the running app. Some details are not implemented yet, such as sending messages from inside Daab, reading a dropped contract file, and tracking that a client has opened an invoice. See "Not implemented yet".

<table>
<tr>
<td width="50%"><img src="docs/screenshots/01-home-light.png" width="100%" alt="Home (light)" /><br/>Home (light)</td>
<td width="50%"><img src="docs/screenshots/02-home-dark.png" width="100%" alt="Home (dark)" /><br/>Home (dark)</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/03-tasks.png" width="100%" alt="Tasks" /><br/>Tasks</td>
<td width="50%"><img src="docs/screenshots/04-extracted-tasks.png" width="100%" alt="Extracted tasks to review" /><br/>Extracted tasks to review</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/05-contracts.png" width="100%" alt="Contracts" /><br/>Contracts (reading a dropped file is a demo in the app today)</td>
<td width="50%"><img src="docs/screenshots/06-contract-details.png" width="100%" alt="Contract details" /><br/>Contract details (design; some elements are not implemented)</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/07-contract-draft.png" width="100%" alt="Contract draft by Dauob" /><br/>Contract draft by Dauob</td>
<td width="50%"><img src="docs/screenshots/08-invoices.png" width="100%" alt="Invoices" /><br/>Invoices</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/09-invoice-details.png" width="100%" alt="Invoice details" /><br/>Invoice details (design; sending goes through your mail app, and client-opened history is not implemented)</td>
<td width="50%"><img src="docs/screenshots/10-dauob.png" width="100%" alt="Dauob chat" /><br/>Dauob chat (design; Daab does not send, your mail app does)</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/11-dauob-conversations.png" width="100%" alt="Dauob conversations" /><br/>Dauob conversations</td>
<td width="50%"><img src="docs/screenshots/12-sign-in.png" width="100%" alt="Sign in" /><br/>Sign in</td>
</tr>
</table>

---

## What Daab does

### Home

- Summary cards.
- Search across invoices, contracts and tasks.
- Income chart for the last 6 months.
- Invoices paid during the month.
- "Needs your attention" list.
- Suggestion cards from Dauob for overdue invoices. When you approve, your mail app opens with the draft, or the draft is copied if the client has no email address.

### Tasks

- Add tasks, with categories, priorities and due dates.
- Views: All, Upcoming, Completed.
- Undo.
- Convert free text into tasks with AI (Gemini on the server). Without a key, an error appears.

### Contracts

- Step-by-step creation wizard.
- Contract statuses, and warnings when a contract is nearing its end.
- Obligations list, and attachments saved within the record.
- Print the contract or save it as PDF through the browser print dialog.
- "Send for signature" changes the status, adds a task, and opens your mail app.
- No electronic signature.

### Invoices

- Invoice items, VAT at 15% by default, and discounts.
- Partial payments, which are record-keeping only and do not move any money.
- Linking an invoice to a contract.
- Print the invoice or save it as PDF through the browser.
- QR code for ZATCA phase 1 only, without sending invoices to ZATCA.
- Sending and reminders open your mail app.

### Dauob

- Chat that reads your records: overview, invoices, contracts, tasks, and the monthly report. It does not read contract clauses.
- Writes and edits contract drafts.
- Suggests: creating or updating a task, creating an invoice, recording a payment, changing an invoice's due date, and saving a draft. Nothing is saved before you approve.
- Changes the theme and language directly when you ask.
- Does not delete, send, sign or pay.
- Asks for your approval before sending data to AI.
- Conversations and the activity log are saved on the device only.
- Without a Gemini key: a basic offline reply, and a placeholder draft that is clearly labelled as a placeholder.
- Hidden in production builds unless `VITE_ENABLE_AGENT=true` is set.
- Temporary agent, not the final version.

### Everywhere

- Arabic interface right-to-left, English left-to-right.
- Light and dark themes, and a layout suited to phones.
- Respects the reduced-motion preference (`prefers-reduced-motion`).
- Notifications derived from your records.
- Welcome screen for new users.

### Accounts and data

- **Guest mode:** data is saved in the browser's localStorage.
- **Sign in with Google account.**
- **Sign in with email and password:** present in the code, and must be enabled in Firebase.
- When signed in, tasks, contracts, invoices and the document archive are saved in Cloud Firestore. The rules in `firebase/firestore.rules` allow each owner to access only their own documents.
- Conversations, notification read state, setup, theme, language and preferences stay on the device even when signed in.
- `firebase-config.json` is the Firebase web configuration, which is public by nature. Restrict the key to your domains.

---

## Not implemented yet

- **Document import:** the screen shows a sample extraction, labelled as a demo, unless `VITE_DOCUMENT_ANALYSIS_ENDPOINT` is set. The server has real analysis routes, but the app does not call them yet.
- **Integrations:** Gmail, Google Calendar, WhatsApp and ZATCA are listed in settings as unavailable.
- No sending from Daab, no payments, and no electronic signature.
- **Server routes have no authentication and no rate limiting:** anyone who can reach the server can use up the Gemini key. Do not publish the app to the public before adding them.
- **Large contract attachments** may fail to save for signed-in users, because they are stored inside a Firestore record, which has a size limit.
- Firestore rules still need to be deployed.

---

## Running

```bash
npm install --legacy-peer-deps
cp apps/web/.env.example apps/web/.env
npm run dev
```

Set `GEMINI_API_KEY` in `apps/web/.env`, then open http://localhost:3000 and choose guest mode. Without the key the app runs, but AI features do not work (see "Not implemented yet").

### Commands

| Command | Description |
|---|---|
| `npm run dev` | Generate the tokens, then run Express and Vite on port 3000 |
| `npm run build` | Generate the tokens, then build the app into `apps/web/dist/` |
| `npm run lint` | Type check (TypeScript) |
| `npm test` | Colour contrast tests for the tokens, and unit tests |
| `npm run tokens` | Generate the tokens file |
| `npm run check:colors -w @daab/web` | List colours written directly in code instead of tokens |

### Environment variables

| Variable | Used by | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Server | AI features |
| `PORT` | Server | Server port (default 3000) |
| `VITE_ENABLE_AGENT` | Browser | Show or hide Dauob (`true` or `false`). Enabled in development, disabled in production unless set to `true` |
| `VITE_DAUOB_ENDPOINT` | Browser | A different address for contract drafting. If not set, the app uses its own server route |
| `VITE_DOCUMENT_ANALYSIS_ENDPOINT` | Browser | Document analysis service. If not set, a sample extraction appears |

---

## Structure

```
apps/web/                 React 19 + Vite + Tailwind 4, with an Express server for AI routes
packages/design-tokens/   colours, fonts, spacing, radii (single source; tokens.json -> apps/web/src/styles/tokens.css)
firebase/                 Firestore rules, data model and security spec
docs/                     screenshots, privacy policy, archived (outdated) brand assets
```

Stack: TypeScript, React 19, Tailwind CSS 4, Vite, Express, Firebase Auth and Cloud Firestore, Google Gemini.
