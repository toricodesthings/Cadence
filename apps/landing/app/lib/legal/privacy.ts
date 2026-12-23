import type { LegalDoc } from "./types";
import { AI_SECTIONS } from "./privacy-ai";

export const PRIVACY: LegalDoc = {
    title: "Privacy Policy",
    description:
        "What Cadence stores, who else handles it, how the AI assistant uses your data, and what is still unfinished. Plain language, nothing hidden.",
    lede: "What Cadence holds about you, who else touches it, and where the honest gaps are. Where something is unfinished or could not be verified, it is written down instead of smoothed over.",
    updated: "2026-12-23",
    inShort: [
        "Cadence is run by one person with no company behind it. The apps contain no advertising or third-party analytics code, and your data is not sold.",
        "Your workspace lives in a Neon Postgres database, separated per account by row-level security. Cloudflare runs the servers.",
        "If you message the assistant, that message, related tasks and notes, and any photos or PDFs you attach go to AI model providers through OpenRouter. Training on your content is switched off in Cadence's OpenRouter account; how long providers keep it is not something this project can verify.",
        "Unless you switch it off in Settings (Suggest with an AI provider), a new capture's text, a search that found nothing, or a new task's title with titles of tasks whose Effort you chose, goes to an AI provider with your list, section and task names, to suggest where it belongs, what you meant, an Effort, or the priority its words state.",
        "The assistant remembers what you tell it, from the start (Basic is on until you choose). Full is your choice and also learns from what you do in the app. You can see all of it, forget anything with one tap, or choose Off.",
        "Usage diagnostics and crash reports are on by default (you can switch each off). They record which actions you use and what kind of error happened, not your text, and are not saved against your account.",
        "You can delete your account in your Mistwood account (linked from Settings): it is permanent and cannot be undone. You can also have a JSON copy of your data emailed to you from Settings.",
        "Cadence sets only the cookies needed to keep you signed in. This website sets none.",
    ],
    sections: [
        {
            id: "who-is-responsible",
            title: "Who is responsible",
            blocks: [
                {
                    kind: "p",
                    text: "Cadence is built and run by one person, the maintainer (GitHub: [toricodesthings](https://github.com/toricodesthings)), based in Ottawa, Ontario, Canada. The maintainer decides what data Cadence collects and why, so in privacy-law terms they are the party responsible for it.",
                },
                {
                    kind: "p",
                    text: "This policy covers the web app at dashboard.cadenceapp.cloud, the desktop app, the AI assistant (Emilie), the connected-assistant server at mcp.cadenceapp.cloud, and this website at cadenceapp.cloud. Cadence is pre-release software (version 0.x).",
                },
                {
                    kind: "gap",
                    title: "No legal entity",
                    text: "Nothing in the project names a company, registered address or designated privacy officer. If one is created, this page will say so.",
                },
            ],
        },
        {
            id: "what-we-hold",
            title: "What Cadence holds",
            blocks: [
                {
                    kind: "p",
                    text: "Every kind of data Cadence keeps, why, where, who handles it, and for how long. The companies named here are described in the next section.",
                },
                { kind: "sub", title: "Your account and workspace" },
                {
                    kind: "table",
                    head: ["Data", "Why", "Where", "Handled by", "Kept"],
                    rows: [
                        [
                            "User ID from Mistwood, the username you choose in Cadence, and your picture's address",
                            "Identify your workspace and show your name and picture on shared items (sign-in is handled by [Mistwood](https://accounts.mistwood.link/privacy))",
                            "Neon Postgres",
                            "Neon, Cloudflare",
                            "Until you delete your Mistwood account",
                        ],
                        [
                            "Tasks, subtasks, notes, lists, tags, captures, routines and their logs, events, saved views",
                            "The planner itself",
                            "Neon Postgres",
                            "Neon, Cloudflare",
                            "Until you delete it. Trash is not emptied automatically",
                        ],
                        [
                            "Settings and profile: preferences, pronouns, birthday, assistant name and instructions, privacy switches, chosen location, and when you accepted the Terms and Privacy Policy (and which version)",
                            "Make the app work your way",
                            "Neon Postgres",
                            "Neon, Cloudflare",
                            "Until your account is deleted",
                        ],
                        [
                            "Background photo and the colours read from it",
                            "Draw your background",
                            "Photo: Cloudflare R2. Colours: Postgres",
                            "Cloudflare, Neon",
                            "Until you replace or delete it",
                        ],
                        [
                            "Workload signals: reschedule counts, completion ratio, overdue load, routine adherence, a 1 to 100 workload index",
                            "Soften the assistant's tone when adaptive tone is on",
                            "Neon Postgres",
                            "Neon",
                            "Life of the account; recalculated over time",
                        ],
                        [
                            "Request keys that stop a retried change from saving twice",
                            "Safe offline sync",
                            "Neon Postgres",
                            "Neon",
                            "7 days",
                        ],
                    ],
                },
                { kind: "sub", title: "The assistant" },
                {
                    kind: "table",
                    head: ["Data", "Why", "Where", "Handled by", "Kept"],
                    rows: [
                        [
                            "Conversations: your messages, replies, lookup results, titles",
                            "Show history, continue a thread",
                            "Neon Postgres",
                            "Neon. AI providers while a reply is made",
                            "Until you delete the conversation. No automatic expiry",
                        ],
                        [
                            "Photos and PDFs you send the assistant",
                            "Let it read them",
                            "Cloudflare R2, with a link row in Postgres",
                            "Cloudflare, Neon. AI providers when sent",
                            "30 days after last sent. Never-sent ones 1 day",
                        ],
                        [
                            "Live copy of a reply in progress; usage counters",
                            "Resume a reply after a reload; cap usage",
                            "Upstash Redis",
                            "Upstash",
                            "Reply copy up to 1 hour while running, about 1 minute after it ends. Counters roll over within 5 hours, 24 hours, 7 days",
                        ],
                        [
                            "Assistant memory: short facts about you (a sentence each, with the day you said it and where it came from), and for Full, signals of what you did (weekday and time-of-day buckets, durations you reported, which parts of the day you chose for a task, which suggestions you declined)",
                            "Recall what you said once, so you never repeat yourself",
                            "Neon Postgres",
                            "Neon",
                            "Until you forget an item or clear memory. Activity signals and planning choices 90 days. See the memory section",
                        ],
                    ],
                },
                { kind: "sub", title: "Behind the scenes" },
                {
                    kind: "table",
                    head: ["Data", "Why", "Where", "Handled by", "Kept"],
                    rows: [
                        [
                            "Usage diagnostics and crash reports: action or error names and a little context, no text you typed, no account id",
                            "See which parts are confusing or broken",
                            "Cloudflare Workers Logs",
                            "Cloudflare",
                            "Cloudflare's default. On by default",
                        ],
                        [
                            "Data-export records: the address a copy was emailed to, when, whether it was sent, and the file size (never the file itself)",
                            "Show you your last export, and keep a record that one was made",
                            "Neon Postgres",
                            "Neon",
                            "Until you delete your account",
                        ],
                        [
                            "Connected-assistant records and sign-in tokens",
                            "Let an outside assistant in, and cut it off",
                            "Postgres; Cloudflare KV",
                            "Neon, Cloudflare",
                            "Record stays, marked revoked. Tokens lapse after 30 idle days",
                        ],
                        [
                            "Server logs: request path, method, status, timing, request ID, a short hash of your user id, error details",
                            "Keep the service working, find faults",
                            "Cloudflare Workers Logs",
                            "Cloudflare",
                            "Cloudflare's default. Cadence sets no limit",
                        ],
                    ],
                },
                {
                    kind: "gap",
                    title: "Most data has no expiry",
                    text: "Only the rows above with a stated period are cleaned up automatically (a daily job). Tasks, notes, trashed items, conversations and account records stay until you delete them or the account is deleted.",
                },
                {
                    kind: "gap",
                    title: "Backups not verified",
                    text: "The database provider may keep backups or history of its own. This project has not configured or checked them, so deleted data may linger there for a period Cadence cannot state.",
                },
            ],
        },
        {
            id: "who-else-handles-data",
            title: "Who else handles your data",
            blocks: [
                {
                    kind: "p",
                    text: "These are the services the code actually uses. Weather, geocoding and holiday lookups are made by Cadence's server, not your device, so those services see Cadence's server, not your IP address or identity. Your browser's data requests go only to Cadence's own API and the sign-in service (the desktop app also contacts GitHub for updates).",
                },
                {
                    kind: "table",
                    head: ["Service", "Used for", "What it receives", "Where"],
                    rows: [
                        [
                            "Cloudflare",
                            "Runs the web app, API, connected-assistant server and this site. Private storage (R2), token storage (KV), database connection pooling, rate limiting, logs, and the email service that sends your data export",
                            "All traffic to Cadence, including your IP address. Stored photos and assistant tokens. The data-export email, with your data attached, while it is delivered",
                            "Global network. The API runs near the database in US East",
                        ],
                        [
                            "Neon",
                            "The Postgres database",
                            "User ID, Cadence username, picture address, and all workspace data, settings and assistant conversations",
                            "AWS US East (N. Virginia)",
                        ],
                        [
                            "Mistwood",
                            "Sign-in and shared account management ([accounts.mistwood.link](https://accounts.mistwood.link))",
                            "Your sign-in details, profile and sessions, handled under [Mistwood's Privacy Policy](https://accounts.mistwood.link/privacy)",
                            "Per Mistwood",
                        ],
                        [
                            "OpenRouter",
                            "Gateway that passes assistant requests, and capture and search suggestions, to AI model providers",
                            "See the assistant section",
                            "Not verified",
                        ],
                        [
                            "AI model companies behind OpenRouter: Anthropic (Claude), DeepSeek (hosted by DeepInfra where available), Google (Gemini), OpenAI (gpt-oss), Mistral, Qwen and Microsoft, plus whichever company OpenRouter picks to host an open model",
                            "Run the AI models",
                            "Whatever OpenRouter forwards for a request",
                            "Not verified",
                        ],
                        [
                            "Upstash",
                            "Redis cache for reply resumption and usage limits",
                            "Reply text while it streams; a hash of your user id in key names",
                            "Not verified",
                        ],
                        [
                            "Open-Meteo",
                            "Weather, and city search by name",
                            "Coordinates rounded to about 1 km, or the city text you typed",
                            "Not verified",
                        ],
                        [
                            "OpenStreetMap (Nominatim)",
                            "Turns rounded coordinates into a region name",
                            "Coordinates rounded to about 1 km",
                            "Not verified",
                        ],
                        [
                            "OpenHolidays API, Nager.Date",
                            "Public holidays",
                            "Country or region code, date range, language",
                            "Not verified",
                        ],
                        [
                            "GitHub",
                            "Optional sign-in through Mistwood. Hosts the source code, issues and desktop update files",
                            "Desktop app: your IP address and app version when it checks for updates",
                            "United States, per GitHub",
                        ],
                        [
                            "Google",
                            "Optional sign-in through Mistwood",
                            "Handles your login; its profile details reach Mistwood",
                            "Per Google",
                        ],
                    ],
                },
                {
                    kind: "gap",
                    title: "Regions and terms not checked",
                    text: "Where OpenRouter, the model hosts, Upstash and the weather and holiday services keep data, and what their own policies say, was not verified for this page. Each service has its own privacy policy that applies to it.",
                },
                {
                    kind: "gap",
                    title: "Sign-in emails",
                    text: "Sign-in emails (such as verification or reset messages) are handled by Mistwood ([accounts.mistwood.link/privacy](https://accounts.mistwood.link/privacy)), not by Cadence. Cadence's own servers send only one kind of email: the data export you ask for, described under Keeping, deleting and getting a copy, sent through Cloudflare's email service from mail.cadenceapp.cloud.",
                },
            ],
        },
        ...AI_SECTIONS,
        {
            id: "location",
            title: "Location, weather and holidays",
            blocks: [
                {
                    kind: "p",
                    text: "Location is used only for weather and public holidays. By default Cadence takes an approximate position from your network connection, worked out by Cloudflare at its edge, which needs no browser permission. You can instead allow precise location (your browser asks once), pick a place yourself, or turn location off.",
                },
                {
                    kind: "list",
                    items: [
                        "Coordinates are rounded to about 1 km before they are stored, cached or sent anywhere.",
                        "Rounded coordinates go to Open-Meteo for weather and to OpenStreetMap for a region name. A city you search for goes to Open-Meteo as text. Holiday lookups send only a country or region code.",
                        "Your chosen mode, country, region and a city you pick (with its coordinates) are stored with your settings. A precise device position is not stored on the server.",
                        "Precise positions are kept on your device for up to 7 days. Sign out or choose Forget saved location to clear them.",
                        "Weather and holidays are on by default, and you can turn either off in Settings.",
                    ],
                },
            ],
        },
        {
            id: "on-your-device",
            title: "On your device and cookies",
            blocks: [
                {
                    kind: "p",
                    text: "To load fast and work offline, Cadence keeps data on your device. The desktop app uses its own local store and the operating system's credential keyring instead of browser storage.",
                },
                {
                    kind: "table",
                    head: ["Where", "What"],
                    rows: [
                        [
                            "Local storage",
                            "A copy of your settings, appearance choices, view preferences, reminder state, up to 6 recent searches on the mobile search sheet, a cached location, and who was last signed in (id, email, picture, no passwords or tokens) so the app can open offline",
                        ],
                        [
                            "IndexedDB",
                            "A copy of your workspace data (kept up to 14 days), changes waiting to sync, and a copy of your background photo",
                        ],
                        [
                            "Session storage",
                            "Two one-tab flags: one avoids a reload loop after an update, one (on this website) skips the hero intro on a return visit",
                        ],
                        ["Service worker cache", "The app's own files, so it opens without a connection"],
                        [
                            "Desktop app",
                            "The same workspace copy in a native store, and your sign-in token in the OS keyring",
                        ],
                    ],
                },
                { kind: "sub", title: "Cookies" },
                {
                    kind: "list",
                    items: [
                        "The web app sets first-party `HttpOnly` cookies named `__Host-cadence_flow`, `__Host-cadence_rt`, `__Host-cadence_at`, and `__Host-cadence_user`. They hold the state of a sign-in in progress and your signed-in session. Without them you cannot stay signed in.",
                        "The connected-assistant server sets one short-lived `__Host-` cookie during a consent flow.",
                        "No advertising, analytics or tracking cookies are set by any Cadence app or by this website.",
                    ],
                },
                {
                    kind: "gap",
                    title: "Signing out does not wipe everything",
                    text: "Signing out removes the saved identity, cached location, cached background photo and sign-in session. It does not remove the cached copy of your workspace from IndexedDB. The copy is tied to your account id and is discarded the next time another account signs in on that device, but until then it stays. To remove it at once, clear this site's data in your browser or uninstall the desktop app.",
                },
                {
                    kind: "gap",
                    title: "Cloudflare's own cookies",
                    text: "Cadence's code sets no other cookies. Cloudflare can add security cookies or a web-analytics script at its network edge depending on dashboard settings that are not visible in the project. The apps' security policy allows the Cloudflare analytics script, and this was not verified either way.",
                },
            ],
        },
        {
            id: "diagnostics",
            title: "Diagnostics and crash reports",
            blocks: [
                {
                    kind: "sub",
                    title: "Usage diagnostics",
                },
                {
                    kind: "p",
                    text: "When on, the app sends short events such as task.complete, schedule.open or command_palette.opened, with small extras like the screen and input method (click or keyboard), and timings of how long the app took to start. The event names are a fixed list and do not include what you typed. They are written to server logs without your account id, and kept for Cloudflare's default log period.",
                },
                {
                    kind: "gap",
                    title: "On by default",
                    text: "This switch is on unless you turn it off in Settings, under Data & Privacy. So it is opt-out, not opt-in. Cadence does not attach your account id to these logs, but Cloudflare keeps its own records of requests, which include your IP address. Events saved against accounts before this change are deleted 90 days after they were recorded.",
                },
                { kind: "sub", title: "Crash reports" },
                {
                    kind: "p",
                    text: "When the Crash reports switch is on (the default), a failure in the app sends the kind of error, its standard name and code, the screen, web or desktop, and the app version. No message text, stack trace or account id is included. Server errors are logged as described above.",
                },
                { kind: "sub", title: "Recent searches" },
                {
                    kind: "p",
                    text: "The mobile search sheet keeps up to 6 recent searches in local storage on your device. They never leave it. Turning off Store recent searches stops this and clears the list.",
                },
            ],
        },
        {
            id: "this-website",
            title: "This website",
            blocks: [
                {
                    kind: "p",
                    text: "The site at cadenceapp.cloud is separate from the app. It never calls Cadence's API, sets no cookies, and includes no analytics, tracking or advertising scripts. Its fonts are served from the site itself. It uses one session-storage flag in your tab to skip the intro animation when you come back.",
                },
                {
                    kind: "p",
                    text: "The site runs on Cloudflare Workers, which records ordinary request logs. Following a link to the app, GitHub or elsewhere leaves this site, and those services' own policies apply.",
                },
            ],
        },
        {
            id: "not-collected",
            title: "What Cadence does not do",
            blocks: [
                {
                    kind: "p",
                    text: "Only things confirmed absent from the code are listed here.",
                },
                {
                    kind: "list",
                    items: [
                        "No advertising, ad networks or ad identifiers.",
                        "No third-party analytics, session-replay or crash-reporting libraries in the web app, desktop app or this website.",
                        "No selling of data, and nothing shared for advertising.",
                        "No access to your contacts, camera or microphone. Photos come only from the file picker when you choose one.",
                        "No precise location unless you choose it.",
                        "No marketing or notification email, and no push-notification server: the only email Cadence's own servers send is a data export you ask for. Reminders are raised by the app itself.",
                        "No use of your content to train models by Cadence's own code.",
                    ],
                },
            ],
        },
        {
            id: "keeping-and-deleting",
            title: "Keeping, deleting and getting a copy",
            blocks: [
                { kind: "sub", title: "What you can delete yourself" },
                {
                    kind: "list",
                    items: [
                        "Tasks go to Trash first; Empty Trash deletes them permanently. Lists, routines, captures, events and saved views can be deleted in the app.",
                        "Assistant conversations: delete one, or clear the archive. Their photos and PDFs go with them.",
                        "Your background photo: the bin button deletes it from storage.",
                        "Connected assistants: Disconnect. Saved location: Forget saved location. Usage diagnostics and location: switch off in Settings.",
                    ],
                },
                { kind: "sub", title: "Deleting your account" },
                {
                    kind: "p",
                    text: "Account deletion is handled in your [Mistwood account](https://accounts.mistwood.link), linked from **Manage your Mistwood account** in Settings under Profile & Security. When you delete your Mistwood account, Mistwood notifies Cadence to erase your workspace, and it is permanent: nothing can be restored afterwards, not by you and not by the maintainer.",
                },
                {
                    kind: "list",
                    items: [
                        "It deletes your photos (your background, and photos and PDFs sent to the assistant) from storage and disconnects every connected assistant.",
                        "It deletes your workspace in one step: tasks, notes, lists, routines, events, settings, assistant conversations, diagnostics events, export records and connection records all hang off your account and go with it.",
                        "It removes your sign-in account and credentials from Mistwood as well.",
                        "It clears the copy kept on the device you deleted from. Other devices keep a cached copy until they sign out or another account signs in there.",
                    ],
                },
                {
                    kind: "gap",
                    title: "What deletion does not reach",
                    text: "Deletion is new and has had little real-world use. The database provider may keep backups or history of its own (see above), Cloudflare keeps request logs on its own schedule, and short-lived reply and rate-limit counters at Upstash expire by themselves within hours to days. If deletion fails or is temporarily unavailable, your data is left as it was and you can try again or ask in a GitHub issue.",
                },
                { kind: "sub", title: "Getting a copy of your data" },
                {
                    kind: "p",
                    text: "Settings, under Data & Privacy, has an **Email my data** button. It starts an automatic export: within a few minutes Cadence emails a single JSON file to the address you sign in with. You can ask once an hour. No one reviews the request, and it needs no separate proof of identity beyond being signed in.",
                },
                {
                    kind: "list",
                    items: [
                        "In the file: your workspace as stored, meaning tasks, notes, subtasks, lists, sections, tags, routines and their logs, captures, saved views, settings, assistant conversations, connected-assistant records, reminder state and any usage diagnostics saved before they stopped being tied to accounts, plus your account id and email.",
                        "Not in the file: photos you uploaded (your background, photos and PDFs sent to the assistant), sign-in details and credentials held by Mistwood, assistant-memory embedding vectors (memory items themselves are in the file), and the internal keys Cadence uses to avoid repeating a change.",
                        "Cadence keeps a record of each request: the address, the time, whether it was sent, and the file size. It does not keep the file. The record is erased with your account.",
                        "It is a snapshot, not a backup, and it is not meant to be re-imported into Cadence.",
                    ],
                },
                {
                    kind: "gap",
                    title: "Email is not a private channel",
                    text: 'The file goes to the address on your account as plain, unencrypted email, and anyone with access to that inbox can read it. Cloudflare\'s email service handles the message on its way; whether it keeps a copy or logs about it, and for how long, was not verified. "Sent" means Cadence handed the message to that service: Cadence cannot see whether it reached your inbox, so check spam. The work runs in the background of your request without a retry queue, so if it is interrupted the request can stay "preparing" and nothing arrives; you can ask again after an hour. A file over about 20 MB cannot be emailed and the export fails. In any of these cases, contact the maintainer as described under Contact.',
                },
            ],
        },
        {
            id: "security-and-transfers",
            title: "Security and where data travels",
            blocks: [
                { kind: "sub", title: "What is in place" },
                {
                    kind: "list",
                    items: [
                        "Traffic uses HTTPS, with HSTS and a content-security policy on the web app and this site.",
                        "Sign-in is handled by Mistwood ([accounts.mistwood.link](https://accounts.mistwood.link)). Cadence's API checks a signed token against Mistwood's public keys on every request and never sees or stores a password.",
                        "The database enforces row-level security: each request runs as your account, so another account's rows are invisible to it.",
                        "Per-IP and per-account rate limits, request size limits, input validation, and an allowlist for which websites may call the API.",
                        "Photo and PDF storage is private with no public address. A file can only be read back through an authenticated request from its owner. Photo uploads are re-encoded and stripped of metadata server-side; PDFs are checked and stored as sent.",
                        "Cadence's own log lines use a short hash of your user id, not the id or email, and do not log successful requests. Cloudflare keeps its own request records.",
                        "Desktop: your sign-in token is kept in the OS keyring, and updates are verified with a signature before they install.",
                    ],
                },
                {
                    kind: "p",
                    text: "No system is perfectly secure, and Cadence is beta software. Row-level security separates users from each other; it does not hide data from the maintainer, who has administrative access to the database and storage as the operator.",
                },
                { kind: "sub", title: "International transfers" },
                {
                    kind: "p",
                    text: "Cadence's servers and database are in the United States (US East), run by a maintainer in Canada, and Cloudflare serves traffic globally. The AI providers and some other services above may process data in other countries. If you are in the EU, UK or elsewhere, using Cadence means your data is sent to Canada and the United States at least.",
                },
                {
                    kind: "gap",
                    title: "No transfer agreements reviewed",
                    text: "The project holds no data processing agreements or transfer mechanisms of its own, and none were reviewed for this page. The providers' standard terms apply. There has also been no independent security audit or penetration test.",
                },
            ],
        },
        {
            id: "children",
            title: "Children",
            blocks: [
                {
                    kind: "p",
                    text: "Cadence is not for children. You should be 16 or older to have an account, or the age at which you can consent to an online service where you live if that is higher. Cadence does not knowingly collect a child's data, and if you learn a child has an account, tell the maintainer and it will be deleted.",
                },
                {
                    kind: "gap",
                    title: "Age is self-declared",
                    text: "When you first enter Cadence after signing in through Mistwood, Cadence asks you to confirm you are 16 or older and accept these policies before using the app. Cadence does not verify it, and the 16-year minimum is the maintainer's proposal that still needs confirming. Mistwood, Google and GitHub sign-in have their own age rules.",
                },
            ],
        },
        {
            id: "your-rights",
            title: "Your rights",
            blocks: [
                {
                    kind: "p",
                    text: "Depending on where you live, you may have these rights over your personal data, and Cadence will honour them for anyone, anywhere:",
                },
                {
                    kind: "list",
                    items: [
                        "See the data Cadence holds about you, and get a copy in a usable format.",
                        "Correct it. Most of it you can edit directly in the app.",
                        "Delete it, or restrict or object to how it is used.",
                        "Withdraw consent you gave, such as precise location, notifications or usage diagnostics.",
                        "Take the data elsewhere (portability).",
                    ],
                },
                { kind: "sub", title: "By region" },
                {
                    kind: "list",
                    items: [
                        "EU and UK (GDPR, UK GDPR): all of the above, plus the right to complain to your data protection authority. The grounds for using your data are providing the service you asked for, your consent for optional features, and the maintainer's legitimate interest in keeping the service secure and working.",
                        "California (CCPA and CPRA): to know, delete and correct. Cadence does not sell or share personal information for advertising, so there is nothing to opt out of, and you will not be treated worse for using your rights.",
                        "Canada (PIPEDA): access, challenge accuracy, withdraw consent, and complain to the Office of the Privacy Commissioner of Canada.",
                        "Quebec (Law 25): access, correction, portability and deletion. That law expects a named person responsible for personal information; here that is the maintainer.",
                    ],
                },
                { kind: "sub", title: "How to use them" },
                {
                    kind: "p",
                    text: "To see or take a copy of your data, use **Email my data**, described under Keeping, deleting and getting a copy. For anything else, contact the maintainer as described under Contact. You may be asked to show the request really comes from you. The maintainer will try to answer within 30 days. Requests are free unless they are plainly abusive.",
                },
                {
                    kind: "gap",
                    title: "Deadlines and process are a proposal",
                    text: "The 30-day response time is a target, not a measured service level. It applies to requests made to the maintainer; the export button is automatic, usually arrives within minutes, and has no promised speed.",
                },
            ],
        },
        {
            id: "changes-and-contact",
            title: "Changes and contact",
            blocks: [
                {
                    kind: "p",
                    text: "When Cadence changes how it handles data, this page is updated in the same release. The date at the top is when it was last checked against the app. Material changes will also be listed in the in-app changelog.",
                },
                {
                    kind: "p",
                    text: "To reach the maintainer, open an issue at [github.com/toricodesthings/Cadence/issues](https://github.com/toricodesthings/Cadence/issues). Issues are public: do not put personal data, account details or a security vulnerability in one. Say only that you want to use a privacy right and how you would like to be contacted.",
                },
                {
                    kind: "gap",
                    title: "No private contact address yet",
                    text: "There is no dedicated privacy or legal email address. Until one is set up, a public issue is the only listed channel, which is a poor fit for private requests.",
                },
            ],
        },
        {
            id: "whats-missing",
            title: "What's missing or unfinished",
            blocks: [
                {
                    kind: "p",
                    text: "The short list of things this policy cannot yet promise or that are not built.",
                },
                {
                    kind: "list",
                    items: [
                        "This text has not been reviewed by a lawyer.",
                        "No legal entity, privacy officer, or private contact email exists yet; the maintainer is researching whether to form an entity.",
                        "Data export is emailed automatically, but leaves out uploaded photos and sign-in profile details, and Cadence cannot see whether the email reaches your inbox. Account deletion is self-service but new, and does not reach provider backups or logs.",
                        "Most data has no automatic expiry: tasks, notes, Trash, conversations and accounts stay until deleted.",
                        "AI providers' retention practices could not be verified from the code, and the region of several services is unknown.",
                        "Usage diagnostics and crash reports are on by default.",
                        "Signing out leaves a cached copy of your workspace on the device.",
                        "Memory is new: its learning rests on an AI model's reading of your words, which can be wrong, and its provider's retention terms could not be verified.",
                        "Whether Cloudflare's analytics or security cookies are active at the network edge could not be verified.",
                        "No data processing agreements were reviewed, and there has been no independent security audit.",
                        "The minimum age of 16 is a proposal, and your age is self-declared and not verified.",
                    ],
                },
            ],
        },
    ],
};
