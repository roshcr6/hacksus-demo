# ProcureNet — Procurement Network Platform

A LinkedIn-style procurement network where organizations post contracts, generate RFPs using AI, and vendors submit proposals analyzed by AI.

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React, Tailwind CSS
- **Backend & Database:** Firebase (Auth, Firestore, Storage)
- **AI:** OpenAI API (GPT-4o-mini)
- **Deployment:** Vercel-compatible

## Features

- Company signup & authentication (Firebase Auth)
- LinkedIn-style social feed (posts, likes, comments)
- Company directory with search & industry filter
- Company profiles with followers, reviews, posts, contracts
- Contract posting with AI-powered RFP generation
- Vendor proposal submission with file upload
- AI proposal analysis with scoring & risk assessment
- AI Insights dashboard with vendor ranking
- Real-time messaging between companies
- Notifications system
- Company reviews & ratings
- Profile management with image upload

## Project Structure

```
src/
├── app/
│   ├── api/ai/
│   │   ├── generate-rfp/route.ts    # AI RFP generation endpoint
│   │   └── analyze-proposal/route.ts # AI proposal analysis endpoint
│   ├── companies/
│   │   ├── page.tsx                  # Company directory
│   │   └── [id]/page.tsx            # Company profile
│   ├── contracts/
│   │   ├── page.tsx                  # Contracts listing
│   │   ├── new/page.tsx             # Create contract + RFP
│   │   └── [id]/page.tsx            # Contract detail + proposals
│   ├── insights/page.tsx            # AI Insights dashboard
│   ├── login/page.tsx               # Login page
│   ├── signup/page.tsx              # Signup page
│   ├── messages/page.tsx            # Messaging system
│   ├── notifications/page.tsx       # Notifications
│   ├── profile/page.tsx             # User profile & settings
│   ├── layout.tsx                   # Root layout
│   └── page.tsx                     # Home feed
├── components/
│   ├── Navbar.tsx
│   ├── PostCard.tsx
│   ├── ContractCard.tsx
│   ├── MessageBox.tsx
│   └── ProfileHeader.tsx
├── contexts/
│   └── AuthContext.tsx              # Firebase Auth context
└── services/
    ├── firebase.ts                  # Firebase initialization
    └── aiService.ts                 # AI API client
```

## Firestore Collections

| Collection      | Purpose                         |
|-----------------|---------------------------------|
| `users`         | Company profiles & auth data    |
| `posts`         | Social feed posts               |
| `contracts`     | Contracts with RFP documents    |
| `proposals`     | Vendor proposals for contracts  |
| `messages`      | Direct messages between users   |
| `notifications` | User notifications              |
| `reviews`       | Company reviews & ratings       |

## Setup & Run Locally

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in your keys:

```bash
cp .env.example .env.local
```

**Firebase Setup:**
1. Create a project at [Firebase Console](https://console.firebase.google.com)
2. Enable Authentication (Email/Password)
3. Create a Firestore Database
4. Enable Firebase Storage
5. Copy your web app config values into `.env.local`

**Firestore Indexes Required:**
Create these composite indexes in Firebase Console → Firestore → Indexes:
- `posts`: `created_at` DESC
- `contracts`: `created_at` DESC
- `notifications`: `user_id` ASC, `timestamp` DESC
- `messages`: `sender_id` ASC, `timestamp` ASC
- `messages`: `receiver_id` ASC, `timestamp` ASC

**OpenAI Setup:**
1. Get an API key from [OpenAI Platform](https://platform.openai.com)
2. Add it to `.env.local` as `OPENAI_API_KEY`

### 3. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### 4. Access from other laptops on your network

```bash
npm run dev -- -H 0.0.0.0
```

Other devices can access via `http://<your-local-ip>:3000`

## Deploy to Vercel

1. Push to GitHub
2. Import in [Vercel](https://vercel.com)
3. Add environment variables in Vercel dashboard
4. Deploy

## Modular Development

Each section is independent for parallel development:

| Developer | Section                  | Files                                    |
|-----------|--------------------------|------------------------------------------|
| Dev 1     | Auth & Profile           | `login/`, `signup/`, `profile/`, AuthContext |
| Dev 2     | Social Feed              | `page.tsx`, PostCard                     |
| Dev 3     | Contracts & RFP          | `contracts/`, ContractCard, AI routes    |
| Dev 4     | Proposals & AI Insights  | `contracts/[id]/`, `insights/`           |
| Dev 5     | Messaging & Notifications| `messages/`, `notifications/`, MessageBox|
| Dev 6     | Companies & Reviews      | `companies/`, ProfileHeader              |

