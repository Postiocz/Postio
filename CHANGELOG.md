# Changelog

> Všechny podstatné změny v projektu Postio jsou zapisovány do tohoto souboru.
> Formát vychází z [Keep a Changelog](https://keepachangelog.com/cs/1.1.0/).

### 📊 Analytics podle platforem: registr metrik, filtr sítí, přehled příspěvků a graf srovnání ✅

- **Kontext**: Analytics míchala čísla všech sítí dohromady a u metrik, které daná síť neposkytuje, zobrazovala falešné nuly. U příspěvku publikovaného na více sítí nebylo vidět, která síť má jaký ohlas.
- **Změny**:
  - ✅ **Fáze 1** – registr metrik (`metric-support.ts`) + agregace podle platforem (`aggregate-by-platform.ts`), filtr platforem (čipy), sekce **Podle platforem** (tabulka na desktopu, karty na mobilu), stavy číslo / `—` / „připravuje se“ a tooltipy u karet.
  - ✅ **Fáze 2** – Posts Performance: čipy sítí u příspěvku, vždy rozbalitelné per-platform řádky (ikona sítě, účet, reach, lajky, komentáře, lajky komentářů, sdílení, uložení, kliknutí, podíl), odznak **Nejlepší síť** a odkaz **Otevřít na síti** přes existující `live-url.ts`.
  - ✅ **Fáze 3** – graf **Srovnání platforem** s přepínačem engagements / lajky / komentáře / sdílení / reach; nepodporované metriky bez sloupce s popiskem `—`, „soon“ sítě se nezobrazují.
  - ✅ Podklady pro App Review: 3 oprávnění (`read_insights`, `instagram_manage_insights`, `pages_read_user_content`), 12krokový screencast outline s mapováním oprávnění; Instagram comment likes se nezobrazují (`instagram_manage_comments` nežádáme).
  - ✅ i18n cs/en/uk, mobilní zobrazení bez širokých tabulek, unit testy čisté logiky.
- **Ověření**: `npx tsc --noEmit` ✅, `npx vitest run` 139/139 ✅, `npm run build` ✅ (1 existující NFT warning).
- **Poznámka**: Meta oprávnění mají zatím pouze Standard Access; Advanced Access se žádá přes App Review a není schválený.

### 🛡️ Meta: příprava insights oprávnění (read_insights, instagram_manage_insights), ruční sync bez throttlu, ochrana před falešnými nulami ✅

- **Kontext**: Analytika u Facebooku zapisovala falešné nuly, když se engagement nepodařilo načíst, a ruční „Sync Analytics" byl blokovaný 60minutovým throttlem. Pro insights chyběly scopes `read_insights` a `instagram_manage_insights`.
- **Změny**:
  - ✅ Do obou Meta scope stringů (FB i IG) doplněny `read_insights` a `instagram_manage_insights`. Login Config `891876470597727` se mění ručně v Meta dashboardu, ne v kódu.
  - ✅ `syncAnalyticsInsights(force)` – explicitní tlačítko Sync Analytics obchází 60min throttle; cron sync (stav postů) zůstává bez změny.
  - ✅ Ochrana proti falešným nulám: `buildFacebookMetrics` vrací `null`, když engagement request selže, a řádek se přeskočí místo zápisu nul; comment-likes se ukládají jen při úspěšném načtení.
  - ✅ Podklady pro App Review: `docs/meta-review-justifications.md` a `docs/meta-review-submission-notes.md` (10 oprávnění, consent tabulky, screencast outline).
- **Stav oprávnění**: `read_insights` a `instagram_manage_insights` mají zatím pouze **Standard Access** (platí pro role v Meta aplikaci); **Advanced Access** se žádá přes App Review a zatím není schválený.
- **Ověření**: `npx tsc --noEmit` ✅, `npx vitest run` 84/84 ✅, `npm run build` ✅ (1 existující warning Turbopack NFT v `next.config.ts`).
- **Poznámka**: `pages_read_user_content` je potřeba pro lajky na FB komentářích; po reconnectu Page je token vydán znovu s aktuálními oprávněními.

### 🛡️ TikTok Direct Post UX: chybový stav, parita plánované cesty a nasazení edge funkce ✅

- **Kontext**: Příprava na audit TikTok Direct Post. Plánovaná cesta (edge funkce `process-scheduled-posts`) měla vlastní Deno port publikačního flow a obcházela UX pravidla okamžité cesty (`publish-tiktok.ts`) – chybějící viditelnost tiše doplňovala fallbackem na veřejnou a brand flagy neposílala vůbec.
- **Změny**:
  - ✅ **PR #22 (`5a86395`)** – chybový stav `creator_info` místo věčného „Načítám…" (hláška „zkuste to později" + publikace zůstává blokovaná), reload `creator_info` při přepnutí TikTok účtu a serverová kontrola délky videa proti `max_video_post_duration_sec` před `video/init`.
  - ✅ **PR #23 (`8e0e9d4`)** – oprava hydration mismatch v `post-preview.tsx`: `initial` je konstantní (server neumí vyhodnotit `prefers-reduced-motion`), reduced motion jen zkracuje `transition`.
  - ✅ **PR #24 (`74b3c3b`)** – parita plánované TikTok cesty v edge funkci: nový modul `tiktok-logic.ts`; chybějící viditelnost = tvrdá chyba bez tichého fallbacku na veřejnou; brand flagy v `post_info` (branded content nikdy privátní, private-only retry ho nezprivatizuje); interakce = volba uživatele OR omezení tvůrce; kontrola délky a typu souboru; srozumitelný `publish_error` místo surového `code: message`; 27 testů.
  - ✅ **PR #25 (`bc23c23`)** – import `"./tiktok-logic.ts"` s příponou + `allowImportingTsExtensions` v `tsconfig.json`, protože Supabase bundler neřeší import bez přípony (deploy padal na „Module not found").
- **Nasazení**: Edge funkce `process-scheduled-posts` nasazena zvlášť (`npx supabase functions deploy process-scheduled-posts --project-ref rfgortcdptfmmonsqjtp --no-verify-jwt`) – **verze 74**, 2026-11-07 11:51 UTC; nahrán `index.ts` i `tiktok-logic.ts` (testovací soubor se nenasazuje).
- **Ověření**: `npx tsc --noEmit` ✅, `npx vitest run` 56/56 ✅, `npx -y deno test supabase/functions/process-scheduled-posts/tiktok-logic_test.ts` 27/27 ✅ (už bez `--unstable-sloppy-imports`), `npx eslint` ✅, `npm run build` ✅.
- **Ruční test (2026-11-07)**: okamžité publikování (Only me) → Published, na TikToku Private, komentáře vypnuté; plánované publikování (Schedule, Only me) po deployi verze 74 prošlo bez chyb; testovací video smazáno z TikToku i z aplikace.
- **Poznámka**: otevřené body (polling 60 s, zobrazení `publish_error` v kartě, fallback viditelnosti v `publish-tiktok.ts`, `reveal.tsx` hydration, ověření vynucení Music Usage Confirmation, přepnutí sandbox → produkční klíče až po schválení auditu ve Vercelu i Supabase secrets zároveň) jsou zapsané v `ukol.md`.

### 🌐 i18n titulek karty (metadata) podle locale – title/description + `<html lang>` ✅

- **Kontext**: Na `/en` zůstal titulek karty prohlížeče česky ("Postio – Tvůj chytrý AI plánovač sociálních sítí"). Kořenový `layout.tsx` měl staticky česky `title`/`description`, `[locale]/layout.tsx` nastavoval jen OpenGraph/Twitter a `<html lang="cs">` bylo natvrdo.
- **Změny**:
  - ✅ Nový `Metadata` namespace v `messages/{cs,en,uk}.json` – `title` (cs: "Postio – Tvůj chytrý AI plánovač", en: "Postio – Your smart AI scheduler", uk: "Postio – Твій розумний AI-планувальник") + `description` (překlady existujícího českého textu).
  - ✅ `[locale]/layout.tsx` – `generateMetadata` čte `getTranslations({ locale, namespace: "Metadata" })`; nastavuje top-level `title: { default, template: "%s | Postio" }` + `description`; OpenGraph/Twitter berou tytéž hodnoty. Hardcoded `localeMeta` záznam smazán.
  - ✅ Kořenový `layout.tsx` – statická čeština nahrazena neutrálním fallbackem (`title: "Postio"`); `<html lang>` se řeší dynamicky (`X-NEXT-INTL-LOCALE` hlavička z middleware → cookie `NEXT_LOCALE` → `Accept-Language` → `cs`; fallback kryje dev, kde middleware neběží).
- **Ověření**: `npx tsc --noEmit` ✅ (0 chyb), `npm run build` ✅ (EXIT=0). Runtime (`next start` + curl): `/en` a `/en/login` → 200 s EN titulkem a `lang="en"`; `/cs`, `/uk`, `/uk/login` → vlastní jazykové titulky i `lang`; chráněné trasy (dashboard/accounts/posts/posts/new) → 307 na `/en/login` a dědí stejný layout titulek (žádná stránka nemá vlastní metadata).

### 🗑️ Chytré mazání příspěvků (+ TikTok/LinkedIn) – obnovení modalu ✅

- **Kontext**: Regrese – ikona koše u příspěvku zobrazovala jen obecné „Are you sure you want to delete this post?" místo chytrého modalu. Příčina: per-account refaktor (742dc20/f1576be) zavedl filtr published řádků na `external_id`, takže publikovaný TikTok (bez publish ID) spadl na generický text (regrese z 79bfb54 #15).
- **Změny**:
  - ✅ Nový `src/lib/delete-capabilities.ts` – **jediný zdroj pravdy** `DELETE_CAPABILITIES` (facebook/twitter/youtube/instagram = ✅, linkedin/tiktok = ❌) + čistá funkce `buildDeleteTargets` (co modal nabídne) + `platformDisplayName`.
  - ✅ `delete-post-dialog.tsx` – chytrý modal: per-síť checkboxy „Smazat z <účet>" (default zaškrtnuté, jen apiDelete + external_id), informační boxy pro sítě bez API mazání či bez referenčního ID (TikTok/LinkedIn i síť bez `external_id`), červený checkbox „Trvale smazat z aplikace Postio" **default NEzaškrtnutý** (= archivace, zachová publikování + data sítí).
  - ✅ Backend: `deleteFromMeta` (publish.ts) – LinkedIn/TikTok větve sloučeny do jedné `if (!canDeleteViaApi(platform) || !externalId)` (archivace, ŽÁDNÉ API volání, token se nesáhne); `deletePost` (posts.ts) – guard `canDeleteViaApi(targetPlatform)` před Meta API DELETE.
  - ✅ Krok 2 handleru `_post-card.tsx` – neúspěch archivace se hlásí jako failed (příspěvek se neztratí); toast ≥8 s „smaž ručně".
  - ✅ Instagram zůstává `true` (pokus o API DELETE), při selhání (v praxi vždy) → archivace + informační box; přepnutí na `false` = jeden řádek.
  - ✅ i18n klíče v cs/en/uk (286 posts klíčů shodně): `deleteDialogDescSelective`, `deleteKeepNote`, `deleteInfoNoApi*`, `deleteInfoNoExternalId`, `toastArchived*`, `toastPermanentDeleteReminder`, `toastDeleteFailedPlatforms`.
  - ✅ CLAUDE.md tabulka sítí aktualizována (apiDelete per platforma + poznámka o single source of truth).
- **Testy**: nový `src/lib/delete-capabilities.test.ts` – 15 testů (TikTok-only bez external_id → info box bez checkboxu, TikTok+Facebook, TikTok+LinkedIn, draft → žádné cíle, apiDelete bez external_id → info no_reference, negativní-API sítě nikdy neprodukují checkbox…). **Vitest 40/40 ✅, `tsc --noEmit` ✅ (0 chyb), `npm run build` ✅ (EXIT=0).**
- **Ruční test**: TikTok-only post → koš → info box + „Trvale smazat" nezaškrtnuté → Potvrdit → archivace (karta zůstává ve filtru All i Archived, šedá ikona bez zelené fajfky).

### 🌐 i18n: české popisky v EN/UK UI + náhled bez čísel (text-only) ✅

- **Kontext**: V EN/UK UI zůstávaly natvrdo české popisky – „Lokace" (New Post, Edit Post, kalendář, detail postu) a „Platforma"/„Stav"/„Seřadit" (české defaulty filtrů v `PostFiltersRow`). V TikTok náhledu (`preview-dialog.tsx`) se u akčních ikon zobrazovala smyšlená čísla (12.4K/134/456/12) a TikTok sandbox hint mluvil o „private section", zatímco video je v sekci Videos se zámkem.
- **Změny**:
  - ✅ Nové klíče `location` (namespace `posts` i `calendar`) a `platform` (posts) v cs/en/uk; existující `posts.status`/`posts.sortBy` napojeny do filtru Posts.
  - ✅ `PostFiltersRow` na seznamu Posts dostává `platformLabel`/`statusLabel`/`sortLabel` (`_posts-container.tsx`).
  - ✅ „Lokace" → `t("location")` v `edit-post-dialog`, `posts/new`, `posts/[id]` a přes `tCalendar.location` v `_calendar-view` (propojeno v `calendar/page.tsx` + typ v `_calendar-client`).
  - ✅ `preview-dialog.tsx`: odstraněna čísla u TikTok ikon (ikony zůstávají vertikálně vystředěné) – zůstává video, nickname, avatar, caption.
  - ✅ `tiktokSandboxProfileHint` přepsán ve všech jazycích: „Sandbox mode links to the profile – the video appears under Videos with a lock icon (private)."
- **Ověření**: JSON validní a klíče shodné ve 3 localech (posts 280, calendar 134), `npx tsc --noEmit` ✅ (0 chyb), `npm run build` ✅ (EXIT=0). Žádná změna logiky publikování.

### ✏️ Connect TikTok modal – TikTok-specific texty (text-only, i18n) ✅

- **Kontext**: Modal „Connect TikTok" sdílel s ostatními platformami texty (`autoPublishing`, `analytics`, `connectButton`), obsahoval nedoložitelné „Tokens expire in 15 days" a „securely" a odkaz „Have a personal account? Learn how to switch". Ověřeno: kód i TikTok docs znají access token 24h / refresh 365 dní, číslo 15 dní nelze doložit.
- **Změny**: Nové TikTok klíče `autoPublishingTikTok`/`analyticsTikTok`/`connectButtonTikTok` + úprava `warningDescTikTok` ve cs/en/uk (bez počtu dní, bez „securely" – jen věta o uložení na serveru); pro TikTok odebrán `learnMoreUrl` (= `undefined`), takže odkaz zmizí. Žádná změna logiky, OAuth, scopes ani publikování.
- **Ověření**: `npx tsc --noEmit` ✅ (0 chyb), JSON validní a klíče shodné ve 3 localech.

### 🐛 Marketing page: hydration mismatch (Reveal / framer-motion) ✅

- **Kontext**: Console „A tree hydrated but some attributes of the server rendered HTML didn't match" na marketing stránce. `Reveal` (`src/components/marketing/reveal.tsx`) má `initial={{ opacity: 0, y: 24, filter: "blur(8px)" }}` + `whileInView`; framer-motion 12 v SSR vykreslí inline initial styly a v React 19 / Next 16.2.4 hydration pas loguje mismatch (vizuálně nenáviděné – animace funguje, jen hlučí).
- **Změny**: `motion.div` v `Reveal` dostal `suppressHydrationWarning` – standardní náprava tohoto framer-motion SSR warningu; SSR HTML i animace beze změny.
- **Ověření**: `npx tsc --noEmit` ✅ (0 chyb). Dev server: marketing stránka renderuje OK, žádné jiné console chyby. (Preview prohlížeč má reduced-motion → tento warning se u něj nereprodukuje; finální potvrzení čisté konzole v uživatelově prohlížeči formou hard reload).
- **Poznámka (bez kódu)**: separátní console error „AuthApiError Invalid Refresh Token" je zastaralá session cookie prohlížeče (benigní, vyřeší se přihlášením/odhlášením) – nesouvisí s tímto fixem, není to bug v kódu.

### 🌐 Detekce jazyka z prohlížeče (Accept-Language) – root "/" redirect ✅

- **Kontext**: Při zadání web adresy (root `/`) se aplikace vždy otevřela v `/cs`, i pro uživatele s EN/UK browser jazykem. Hlubší šetření odhalilo **skutečnou příčinu**: `src/app/page.tsx` (RootPage fallback) mělo natvrdo `redirect("/cs")` – a protože v dev serveru (Next 16.2.4 `--webpack`) se middleware vůbec nedetekuje (`middleware-manifest.json` = `{}`; build/prod middleware kompiluje a spouští, dev ne), přesně tato stránka root redirect fakticky obstarávala. Zároveň auth redirect na dashboard používal `locale` z URL, takže nelokalizovaný vstup hodil přihlášeného uživatele vždy do `/cs/dashboard`.
- **Změny**:
  - ✅ `src/app/page.tsx` – hardcoded `redirect("/cs")` nahrazen async detekcí jazyka ze requestu (RSC `cookies()` + `headers()`): **cookie `NEXT_LOCALE`** (poslední explicitní volba switcherem) → **hlavička `Accept-Language`** (jazyk prohlížeče, q-value parsing) → fallback `cs`. Kryje localhost/dev, kde middleware neběží.
  - ✅ `middleware.ts` – nový helper `detectLocale(request)` se stejným pořadím (cesta → cookie → Accept-Language → `cs`); root `/` redirect → `/{detectLocale(request)}`; auth redirect `restPath === "/"` → `/{detectLocale(request)}/dashboard`. Toto běží na produkci (Vercel) a kryje i nelokalizované cesty jako `/login`.
- **Ověření**: `npx tsc --noEmit` ✅ (0 chyb) + `npm run build` ✅ (EXIT=0, „ƒ Proxy (Middleware)") + runtime matice:
  - **Dev** (RootPage): bez hlaviček → `/cs`; `Accept-Language: en` → `/en`; `uk` → `/uk`; cookie `NEXT_LOCALE=en` přebije `cs` Accept-Language → `/en`.
  - **Prod** (`next start`, debug hlavičky `x-debug-locale`/`x-debug-cookie` prokázaly vykonání middleware): `en` → `/en`; `uk` → `/uk`; cookie → `/en`; `/login` s `en` → `/en/login`.

### 🌐 Dashboard loading text: i18n převod (bugfix) ✅

- **Kontext**: Po přihlášení se v loading stavu dashboardu zobrazoval natvrdo český text „Načítám dashboard..." i v EN/UK locale – `src/app/[locale]/(dashboard)/dashboard/page.tsx` (loading branch, komponenta `DashboardPage` neměla žádné `useTranslations`).
- **Změny**:
  - ✅ Nový ICU klíč `dashboard.loading` v cs/en/uk (`cs`: „Načítám dashboard...", `en`: „Loading dashboard...", `uk`: „Завантажую панель...").
  - ✅ `DashboardPage` – přidán `useTranslations("dashboard")`; hardcoded text nahrazen `{t("loading")}`.
- **Ověření**: `npx tsc --noEmit` ✅ (0 chyb), JSON validní ve 3 localech, klíč `dashboard.loading` přítomen ve všech.
- **Následující krok**: detekce jazyka z prohlížeče (Accept-Language) v `middleware.ts` – root `/` dnes redirectuje natvrdo do `/cs`.

