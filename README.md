<div align="center">

<img src="apps/web/public/brand/icon-512.png" width="112" alt="Daab" />

# Daab

**An AI business manager for freelancers: contracts, invoices, tasks and client follow-up in one place, with Dauob preparing the work while you approve it.**


</div>

---

## Namkeen AI Hackathon

<img src="docs/hackathon/namkeen-logo.png" width="100%" alt="Namkeen AI Hackathon, solo project" />

This project was entered in the **Namkeen AI Hackathon** as a **solo project**: I designed the brand identity, its guide and the interfaces, and built the MVP.

### Tools used

| Area | Tools |
|---|---|
| Idea, design and coding | Claude, Claude Code |
| Brand and interface design | Figma, Canva |
| Prototype and AI model | Google AI Studio, Google Gemini API |
| App stack | TypeScript, React, Vite, Tailwind CSS, Node.js, Express, Expo |
| Accounts and data | Firebase Authentication, Cloud Firestore, Google OAuth, Gmail and Calendar APIs |
| Messaging | Meta for Developers (WhatsApp Cloud API) |
| Hosting, domain and protection | Railway, name.com, Cloudflare (DNS and Turnstile) |
| Email and feedback | Resend, Typeform |
| Film and voice | Remotion, ElevenLabs |
| Code hosting | GitHub |

---

## The problem

Business owners lose their time between contracts, invoices and following up with clients, and end up managing paperwork more than their actual work. Contracts to review, invoices to chase, clients they forget to answer, and everything scattered across email, WhatsApp and files.

## What Daab does

Daab brings the work into one place: contracts, invoices, tasks and client mail. With it comes **Dauob**, an AI agent that reads your records, drafts documents, answers questions and suggests the next step. Nothing in your data changes until you approve it.

---

## Site showcase

Real captures of the app, with sample data. The interface shown is Arabic; English is available in Settings.

<table>
<tr>
<td width="50%"><img src="docs/site-showcase/01-home.png" width="100%" alt="Home" /><br/><b>Home:</b> today's figures (unpaid invoices, income this month, contracts ending soon, today's tasks) and Dauob's daily summary: new mail, overdue invoices and today's appointments, with any message one tap away from becoming a task.</td>
<td width="50%"><img src="docs/site-showcase/02-tasks.png" width="100%" alt="Tasks" /><br/><b>Tasks:</b> overdue, today and upcoming, each linked to a contract or invoice, with weekly progress and a suggestion from Dauob.</td>
</tr>
<tr>
<td width="50%"><img src="docs/site-showcase/03-contracts.png" width="100%" alt="Contracts" /><br/><b>Contracts:</b> value, end date and status, an "ending soon" warning, and a drop zone for a PDF or image contract that Dauob reads and files.</td>
<td width="50%"><img src="docs/site-showcase/04-invoices.png" width="100%" alt="Invoices" /><br/><b>Invoices:</b> overdue, due, paid and the collection rate, plus reminders Dauob prepared that are only sent with your approval.</td>
</tr>
<tr>
<td width="50%"><img src="docs/site-showcase/05-dauob.png" width="100%" alt="Dauob" /><br/><b>Dauob:</b> reads a Gmail message and offers to add its appointment to the calendar; the decision is yours.</td>
<td width="50%"><img src="docs/site-showcase/06-dauob-limits.png" width="100%" alt="Dauob's limits" /><br/><b>Dauob's limits:</b> commits to nothing without your approval, never quotes a price or negotiates, never signs or pays, and you choose how clients are answered.</td>
</tr>
</table>

---

## Demo video

https://github.com/user-attachments/assets/aa6c6659-a0f9-4918-a346-f6a19a0a9ec0

A short film of the platform at work.

---

## Features

"Trial" means the feature is built and tested in code but has not yet run on real data in the live environment.

### Contracts
- Create a contract with a step-by-step wizard, or draft it with Dauob.
- Track status (draft, active, under review, completed, terminated), with a warning for contracts ending within 30 days.
- Renew a contract from its record.

### Invoices
- Issue invoices with line items, VAT and discounts, and link them to a contract.
- Record partial and full payments (record-keeping only; Daab never moves money).
- Paid, due and overdue groups, and the collection rate.

### Tasks
- Tasks with priority, due date and category; any task can be linked to a contract or invoice.
- Day, week and month views; overdue, upcoming and completed.

### Dauob, the AI agent
- Reads your contracts, invoices and tasks, answers questions about them, and drafts contracts and messages.
- Every change it suggests (a task, an invoice, a payment, a new due date) appears as a card you approve or decline; nothing is saved before you approve.
- Prints an invoice or contract straight from the chat.

### Gmail and Google Calendar
- Each account connects its own mail and calendar in Settings.
- Morning summary on Home: new mail, today's appointments and overdue invoices.
- Turn an email into a task linked to the client, with one tap.

### "Reply and follow up" and automatic email replies (trial)
- Reply and follow up: you approve the reply once, Dauob sends it from your Gmail and follows up if the client does not answer.
- Automatic replies: Dauob answers client mail on its own, up to 10 replies per conversation, then hands it back to you.
- Any question about price, payment or terms comes straight to you; Dauob never quotes a price or negotiates.

### WhatsApp
- Coming soon. The connection is built for the owner's single number and has not run yet.

### Reading contracts from files (trial)
- Upload a contract or invoice as a PDF or image; Dauob extracts the parties, amounts and dates, and you review them before saving.

### Safe by design
- Dauob cannot delete, sign or pay; it has no tool for any of these.
- When a client says they paid, it becomes a verification card for you, the only path from a client's word to a paid invoice.
- Every message Dauob sends to a client says it is an automated assistant.

### Everywhere
- Arabic (right to left) and English (left to right).
- Light and dark themes.
- A web app that works well on phones.

---

## Architecture

```mermaid
flowchart LR
    U["Owner browser<br/>React + Vite"] -->|"HTTPS"| CF["Cloudflare<br/>DNS + Turnstile"]
    CF --> S["Express server<br/>server.ts on Railway"]
    U -->|"Auth + realtime"| FB["Firebase<br/>Auth + Firestore"]
    S -->|"Gemini API<br/>server only"| G["Google Gemini"]
    S -->|"OAuth tokens<br/>encrypted per account"| GG["Gmail + Google Calendar"]
    S -->|"Admin SDK"| FB
    M["Android app<br/>apps/mobile, Expo"] -.->|"shares pure TypeScript"| U
```

- **Client:** a single-page React + Vite app in `apps/web/src`. Dauob's tools run in the browser over the owner's records, and every change becomes a proposal the owner approves.
- **Server:** Express in `apps/web/server.ts`, running on Railway behind Cloudflare. It serves the app and the AI endpoints.
- **AI:** Gemini runs on the server only (`apps/web/dauobAgent.ts`); the key never reaches the browser. AI endpoints need a signed-in account and are protected by Cloudflare Turnstile and per-account and per-IP limits.
- **Data:** Firebase Auth and Cloud Firestore. Every record carries an `ownerId`, and the rules in [`firebase/firestore.rules`](firebase/firestore.rules) keep each account to its own records.
- **Google:** Gmail and Calendar tokens are stored encrypted, per account.
- **Android app:** in `apps/mobile` (Expo), sharing pure TypeScript logic with the web app.

## Tech stack

TypeScript · React 19 · Vite · Tailwind CSS 4 · Express · Firebase Auth and Cloud Firestore · Google Gemini (`@google/genai`) · Cloudflare Turnstile · Railway · Expo / React Native

## Repository structure

```
apps/web/                 web app (React + Vite) and Express server
apps/mobile/              Android app (Expo)
packages/design-tokens/   colours, fonts and spacing, the single design source
firebase/                 Firestore rules, data model and security spec
docs/                     site showcase screenshots and test report
```

## Running locally

Requirements: Node.js and npm.

```bash
npm install --legacy-peer-deps
cp apps/web/.env.example apps/web/.env
npm run dev
```

Then open http://localhost:3000.

| Command | What it does |
|---|---|
| `npm run dev` | Generates the design tokens, then runs Express and Vite on port 3000 |
| `npm run lint` | Type check (TypeScript) |
| `npm test` | Colour contrast tests and unit tests |
| `npm run build` | Production build into `apps/web/dist/` |

### Environment variables

Every variable, with notes, is in [`apps/web/.env.example`](apps/web/.env.example). The main one is `GEMINI_API_KEY` for the AI features; Turnstile, Firebase and Google keys enable the rest. Never commit real values.

## Privacy

- [Privacy policy](docs/privacy-policy-en.pdf)

Client message text is not kept on the server, and Dauob reads mail and calendar only for the account that connected them.

## Status and roadmap

**Working now:** contracts, invoices and tasks; Dauob's chat, suggestions and approval cards; Gmail and Calendar with the morning summary; printing; both languages and both themes.

**Trial:** "Reply and follow up", automatic email replies, and reading contracts from files. Dauob currently runs on a temporary Gemini agent.

**Next:**
- Run automatic replies on real mail.
- WhatsApp.
- Connection to ZATCA (invoices currently carry a phase 1 QR code only).
- The mobile app, postponed for now while the focus is on the web.

## License

There is no license file in the repository yet, so all rights are reserved by the project owner.
