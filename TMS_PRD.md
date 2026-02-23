# PRD – Translation Management System (TMS)
**Verze:** 1.0  
**Datum:** 2026-02-23  
**Určeno pro:** Claude Code  

---

## 1. Přehled projektu

Webová aplikace TMS umožňující týmům spravovat překladatelské projekty, nahrávat soubory ve formátech XLIFF/MXLIFF, překládat segmenty přímo v prohlížeči a exportovat přeložené soubory zpět. Aplikace bude multi-user s autentizací a oddělenými projekty per-user/tým.

---

## 2. Tech Stack (doporučený)

| Vrstva | Technologie | Zdůvodnění |
|---|---|---|
| Frontend | React + Vite + TypeScript | Ideální pro Cloudflare Pages, rychlý build |
| Styling | Tailwind CSS + shadcn/ui | Rychlý vývoj, konzistentní UI |
| Auth | Supabase Auth (email/password + magic link) | Hotové řešení zdarma, nulová konfigurace, SDK pro frontend i Worker |
| Databáze | Cloudflare D1 (SQLite) | Free tier 5 GB, nativní integrace s Workers |
| Storage | Cloudflare R2 | Free tier 10 GB/měsíc, ukládání XLIFF/MXLIFF souborů |
| API / Backend | Cloudflare Workers (Hono framework) | Rychlý, typovaný, ideální pro REST API na Workers |
| Hosting | Cloudflare Pages | GitHub integrace, CI/CD automaticky, free tier |
| Parsování XML | fast-xml-parser (npm) | Bezpečný, rychlý parser pro XLIFF/MXLIFF |

**Repository:** GitHub (Claude Code připojený)  
**Deploy:** Cloudflare Pages napojené na GitHub repo → každý push na `main` = automatický deploy frontendu + Workers API

**Architektura:**
```
GitHub repo
├── /frontend   → Cloudflare Pages (React + Vite)
└── /worker     → Cloudflare Workers (Hono API + D1 + R2)
```
Nebo monorepo s Wrangler — obojí funguje, monorepo je jednodušší pro Claude Code.

> **Auth výjimka:** Supabase se používá **pouze pro autentizaci** (Supabase Auth). Veškerá ostatní data (projekty, joby, segmenty, soubory) zůstávají na Cloudflare (D1 + R2). Supabase projekt je zdarma a nevyžaduje žádnou složitou konfiguraci — stačí vytvořit projekt na supabase.com a zkopírovat 2 env proměnné.

---

## 3. Databázový model (Cloudflare D1 / SQLite)

```sql
-- POZNÁMKA: Tabulka users NENÍ v D1 — uživatelé jsou spravováni Supabase Auth.
-- user_id везде je UUID z Supabase Auth (auth.users.id), předávaný jako TEXT.

-- Projekty
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  source_language TEXT NOT NULL,
  target_language TEXT NOT NULL,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Členové projektu
CREATE TABLE project_members (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'translator',  -- 'owner' | 'translator' | 'reviewer'
  PRIMARY KEY (project_id, user_id)
);

-- Joby (soubory v projektu)
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_format TEXT NOT NULL,  -- 'xliff' | 'mxliff'
  r2_key TEXT NOT NULL,  -- klíč v Cloudflare R2 bucketu
  status TEXT NOT NULL DEFAULT 'new',
  segment_count INTEGER DEFAULT 0,
  translated_count INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Segmenty
CREATE TABLE segments (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  segment_index INTEGER NOT NULL,
  source_text TEXT NOT NULL,
  target_text TEXT,
  status TEXT NOT NULL DEFAULT 'untranslated',  -- 'untranslated' | 'draft' | 'confirmed' | 'locked'
  xliff_id TEXT,
  metadata TEXT,  -- JSON string (D1/SQLite nemá nativní JSONB)
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX idx_segments_job_id ON segments(job_id);
CREATE INDEX idx_jobs_project_id ON jobs(project_id);
CREATE INDEX idx_project_members_user ON project_members(user_id);
```

**Přístupová kontrola:** Hono middleware ověří JWT token ze Supabase Auth (`Authorization: Bearer <token>`) před každým API voláním. Z tokenu se extrahuje `user_id` a middleware zkontroluje členství v projektu v D1.

---

## 4. Funkční požadavky

### 4.1 Autentizace (Supabase Auth)
- Registrace / přihlášení e-mailem + heslem přes Supabase Auth SDK
- Magic link jako alternativa (přihlášení bez hesla — Supabase to zvládne samo)
- Odhlášení přes `supabase.auth.signOut()`
- Frontend ukládá session automaticky (Supabase SDK se o to stará)
- Chráněné routy — React Router guard zkontroluje `supabase.auth.getSession()`, nepřihlášený přesměrován na `/login`
- Worker API přijímá `Authorization: Bearer <supabase_jwt>` header a ověřuje ho pomocí Supabase JWT secret

### 4.2 Project View (`/projects`)

**Seznam projektů:**
- Zobrazit všechny projekty, kde je uživatel členem (owner nebo translator)
- Karta projektu: název, jazykový pár, počet jobů, datum vytvoření, progress bar (% přeloženo)
- Tlačítko „+ Nový projekt"
- Tlačítko „Smazat projekt" (jen owner) – s potvrzovacím dialogem
- Klik na projekt → otevře Project Detail

**Vytvoření projektu (modal / stránka):**
- Pole: Název projektu (required), Popis (optional), Zdrojový jazyk (select), Cílový jazyk (select)
- Jazyky: dropdown se standardními ISO 639-1 kódy (en, cs, de, fr, es, pl, sk, …)
- Po vytvoření → automaticky přidán jako owner

**Správa členů (v Project Detail):**
- Pozvání člena přes e-mail (role: translator / reviewer)
- Odebrání člena

### 4.3 Project Detail (`/projects/[id]`)

**Joby (soubory):**
- Seznam jobů: název souboru, formát, status (New / In Progress / Completed), progress (X/Y segmentů), datum nahráni
- Upload souboru:
  - Drag & drop nebo file picker
  - Povolené formáty: `.xliff`, `.mxliff` (validace na frontendu i backendu)
  - Po uploadu: soubor uložen do Cloudflare R2 → spuštěn parser → segmenty uloženy do D1
  - Zobrazit loading/progress stav
- Smazání jobu (s potvrzením)
- Klik na job → Job View

### 4.4 Parsování souborů (Cloudflare Worker)

**Podporované formáty:**
- **XLIFF 1.2** – standardní `<trans-unit>` elementy se `<source>` a `<target>`
- **XLIFF 2.0** – `<unit>` a `<segment>` elementy
- **MXLIFF** – rozšíření memoQ nad XLIFF 1.2; zachovat memoQ-specifické atributy v `metadata` JSON poli

**Parser logika (Hono route v Cloudflare Workers):**
1. Přijmout soubor → nahrát do R2 (`job-files` bucket)
2. Parsovat XML pomocí `fast-xml-parser`
3. Extrahovat všechny překladatelské jednotky (`trans-unit` / `unit`)
4. Uložit do D1 tabulky `segments` (source, target pokud existuje, xliff_id, metadata jako JSON string)
5. Aktualizovat `jobs.segment_count` a `jobs.translated_count`

> **Poznámka:** Cloudflare Workers mají limit 128 MB paměti a 30s CPU čas — pro velmi velké soubory (10 000+ segmentů) zvážit chunked zpracování.

### 4.5 Job View (`/projects/[id]/jobs/[jobId]`)

**Layout:**
- Dvousloupcová tabulka: **Source** (levý, read-only) | **Target** (pravý, editovatelný)
- Každý řádek = jeden segment
- Záhlaví: název souboru, jazykový pár, progress (X/Y), tlačítka akcí

**Editace segmentů:**
- Klik na target buňku → inline textarea
- Automatické uložení při opuštění pole (onBlur) nebo Ctrl+Enter → uloží do DB
- Vizuální indikace: neuloženo (žlutý okraj), uloženo (zelený flash), chyba (červený okraj)
- Klávesová navigace: Tab / Shift+Tab přechod mezi segmenty

**Filtrování segmentů:**
- Toolbar s filtry: `Vše` | `Nepřeloženo` | `Přeloženo (Draft)` | `Confirmed` | `Locked`
- Filter se aplikuje okamžitě (client-side)
- Počítadlo zobrazených vs. celkových segmentů

**Vyhledávání a nahrazování:**
- Panel Find & Replace (Ctrl+H nebo tlačítko v toolbaru)
- Vyhledat v source nebo target
- Nahradit v target (s potvrzením / Replace All)
- Case-sensitive toggle
- Highlight nalezených výsledků

**Status segmentů:**
- Každý segment má status: `untranslated` → `draft` → `confirmed` → `locked`
- Přechod statusu: uložení textu = draft, tlačítko „Confirm" (Enter po editaci nebo klik) = confirmed
- Locked segmenty nejde editovat
- Barevné označení řádků dle statusu

**Export:**
- Tlačítko „Exportovat soubor" v záhlaví Job View i v Project Detail
- Logika: načíst originální soubor z Cloudflare R2 → injektovat přeložené target texty zpět do XML → zachovat veškerou původní strukturu a atributy
- Stáhnout jako `.xliff` nebo `.mxliff` (zachovat původní příponu)
- Export pouze confirmed segmentů NEBO všech – konfigurovatelné checkbox před stažením

---

## 5. Nefunkční požadavky

- **Výkon:** Stránkování v Job View pro velké soubory (>500 segmentů) – virtualizovaný seznam nebo pagination po 100 segmentech
- **Bezpečnost:** JWT ověření v každém Worker endpointu, validace na API vrstvě, sanitizace XML vstupu
- **Responzivita:** Primárně desktop (1280px+), základní mobilní podpora
- **Error handling:** Toast notifikace pro všechny async operace (upload, save, export)

---

## 6. Struktura projektu (monorepo)

```
/
├── frontend/                    # React + Vite → Cloudflare Pages
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Login.tsx
│   │   │   ├── Register.tsx
│   │   │   ├── Projects.tsx         # Project list
│   │   │   ├── ProjectDetail.tsx    # Jobs list
│   │   │   └── JobEditor.tsx        # Segment editor
│   │   ├── components/
│   │   │   ├── projects/            # ProjectCard, ProjectForm, MemberList
│   │   │   ├── jobs/                # JobList, JobUpload, JobProgress
│   │   │   └── editor/              # SegmentRow, FindReplace, FilterBar, ExportButton
│   │   ├── lib/
│   │   │   ├── api.ts               # fetch wrapper pro Worker API
│   │   │   └── utils.ts
│   │   └── types/index.ts
│   ├── vite.config.ts
│   └── package.json
│
├── worker/                      # Cloudflare Workers (Hono) → API + DB + Storage
│   ├── src/
│   │   ├── index.ts             # Hono app entry, route registrace
│   │   ├── middleware/
│   │   │   └── auth.ts          # Ověření Supabase JWT tokenu z Authorization headeru
│   │   ├── routes/
│   │   │   ├── projects.ts      # CRUD /projects
│   │   │   ├── jobs.ts          # CRUD /jobs, upload, parse trigger
│   │   │   ├── segments.ts      # GET/PATCH /segments
│   │   │   └── export.ts        # GET /jobs/:id/export
│   │   └── lib/
│   │       ├── parsers/
│   │       │   ├── xliff12.ts
│   │       │   ├── xliff20.ts
│   │       │   └── mxliff.ts
│   │       └── db.ts            # D1 helper funkce
│   ├── wrangler.toml            # Cloudflare konfigurace (D1 binding, R2 binding)
│   └── package.json
│
└── package.json                 # Root monorepo scripts
```

---

## 7. Milníky / Pořadí implementace

1. **Setup** – monorepo, Cloudflare Pages + Workers + D1 + R2, Supabase projekt (pouze Auth), GitHub napojení, env proměnné
2. **Auth** – Supabase Auth integrace na frontendu (login/register/magic link), JWT middleware v Hono Workeru
3. **Projects CRUD** – vytvoření, seznam, smazání, správa členů
4. **File Upload + Parser** – upload do R2, parsování XLIFF 1.2 + MXLIFF, uložení segmentů do D1
5. **Job View – základní editor** – zobrazení segmentů, inline editace, auto-save
6. **Job View – pokročilé** – filtrování, Find & Replace, statusy segmentů
7. **Export** – rekonstrukce XML souboru s přeloženými targety
8. **Polish** – progress bary, loading states, error handling, paginace

---

## 8. Konfigurace (`worker/wrangler.toml`)

```toml
name = "tms-worker"
main = "src/index.ts"
compatibility_date = "2024-01-01"

[[d1_databases]]
binding = "DB"
database_name = "tms-db"
database_id = "<vygeneruje Cloudflare při vytvoření>"

[[r2_buckets]]
binding = "R2"
bucket_name = "job-files"
```

**Cloudflare Secrets** (nastavit přes `wrangler secret put`, nikdy do kódu):
```
SUPABASE_JWT_SECRET=...   # zkopírovat z Supabase Dashboard → Settings → API → JWT Secret
```

**Frontend env** (`frontend/.env`):
```env
VITE_API_URL=https://tms-worker.<your-subdomain>.workers.dev
VITE_SUPABASE_URL=https://<your-project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key z Supabase Dashboard>
```

> **Supabase setup (5 minut):** Vytvořit projekt na supabase.com → Settings → API → zkopírovat `URL`, `anon key` a `JWT Secret`. Nic dalšího v Supabase nastavovat netřeba — Auth funguje out of the box.

---

## 9. Poznámky pro Claude Code

- **XLIFF/MXLIFF parser je kritická část** — testuj s reálnými soubory; MXLIFF má namespace `mq:` atributy které je třeba zachovat při exportu
- **Auth flow:** Frontend získá JWT od Supabase → přidá ho do každého API requestu jako `Authorization: Bearer <token>` → Worker ověří podpis JWT pomocí `SUPABASE_JWT_SECRET` (bez volání Supabase API — čistě lokálně)
- **Přístupová kontrola:** Každý Hono route handler musí explicitně ověřit že `user_id` z JWT je členem daného projektu v D1 — nevynechat!
- **D1 limity free tier:** 100 000 read rows / den, 100 000 write rows / den — pro normální TMS použití naprosto dostačující
- **R2 limity free tier:** 10 GB storage, 1 milion operací / měsíc — dostačující
- **Workers free tier:** 100 000 requestů / den — dostačující
- **Cloudflare Pages deploy:** `cd frontend && npm run build` → output složka `dist` → nastavit v Pages dashboardu
- **Worker deploy:** `cd worker && wrangler deploy`
- **D1 migrace:** `wrangler d1 execute tms-db --file=./schema.sql`
- **fast-xml-parser** konfigurace: `ignoreAttributes: false`, `attributeNamePrefix: "@_"`, `preserveOrder: true` — nutné pro věrný export zpět
- **CORS:** Worker musí mít správně nastavené CORS hlavičky pro Pages doménu (`Access-Control-Allow-Origin`)

---

*Dokument připraven pro předání Claude Code jako kontext k implementaci.*
