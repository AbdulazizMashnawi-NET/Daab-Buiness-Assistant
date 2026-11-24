# Daab (دأب) — Intelligent Task & Business Assistant

A fast, modern task management web app powered by Gemini AI, featuring complete Arabic & English support (RTL/LTR), a purposeful motion system, guest mode, and optional Firebase integration.

---

## ⚡ Quick Start

### 1. Install Dependencies
```bash
npm install --legacy-peer-deps
```
*(Or use `bun install` if you have Bun installed)*

### 2. UI-Only Mode (Fastest for testing UI & motion)
Run pure Vite directly to explore the interface, task interactions, and animations without setting up backend secrets:
```bash
npx vite --port 5173
```
Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## 🛠️ Full Setup (With AI Agent & Express Server)

To enable the Daoub AI assistant and backend endpoints:

1. Create your environment configuration:
   ```bash
   cp .env.example .env
   ```
2. Add your Gemini API key in `.env`:
   ```env
   GEMINI_API_KEY="your_gemini_api_key_here"
   ```
3. Start the full dev server:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) (or the port indicated in terminal).

---

## ✨ Key Features

- **Advanced Task Management:** Categories (Work, Personal, Finance, Health), smart filters (Today, Upcoming, All), and live progress tracking.
- **Daoub AI Agent:** Breaks down complex goals, suggests structured task changes, and lets you review/approve actions before applying them.
- **Purposeful Motion System:**
  - Micro-animations for task completion (checkbox stroke draw, pop feedback, strikethrough growth, undo hold, and collapse).
  - Animated progress bar with percentage counter and daily completion celebration.
  - FLIP reordering and slide-in entrances.
  - Interactive bottom sheets & drawers with 1:1 finger drag, spring snap, and velocity dismiss.
  - Built-in accessibility: honors `prefers-reduced-motion` everywhere.
- **Bilingual & Responsive:** Full native RTL/LTR support, light and dark themes, mobile-optimized detents and desktop views.
- **Flexible Auth:** Sign in with Google or start instantly using Guest Mode.

---

## 📦 Available Scripts

| Command | Description |
|---|---|
| `npx vite` | Runs client-only dev server (instant UI testing) |
| `npm run dev` | Runs full full-stack dev server (`server.ts` via tsx) |
| `npm run build` | Builds production bundle into `dist` |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm run preview` | Previews the production build locally |

---

## 🏗️ Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS, Lucide Icons
- **Motion:** Custom CSS variables/keyframes, FLIP transitions, Motion
- **AI:** Google Gen AI SDK (`@google/genai` / Gemini API)
- **Backend & Data:** Express, Vite, Firebase (Auth & Firestore)
