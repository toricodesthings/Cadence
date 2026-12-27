import { type TaskNote } from "@cadence/contracts/note";
import { NOTE_MAX_CHARS } from "@cadence/contracts/constants";
import type { NoteSavePayload, WalEntry } from "../api/offline-wal";
import { ApiErrorResponse, isNetworkFailure } from "../../types/api";
import { keepRecoveryCopy, type DraftRecord, type NoteJournal } from "./note-journal";
import { reconcileNote } from "./note-merge";

export const JOURNAL_MS = 150;
export const IDLE_SAVE_MS = 600;
export const MAX_WAIT_MS = 2_000;
const RETRY_MS = [2_000, 5_000, 15_000, 60_000];

export type NoteStatus =
    | "loading"
    | "saved"
    | "saving"
    | "device-offline"
    | "device-syncing"
    | "sync-failed"
    | "review"
    | "save-failed";

export type NoteProblem = "auth" | "deleted" | "invalid" | "network" | "server" | null;

export interface NoteSessionState {
    loaded: boolean;
    loadFailed: boolean;
    body: string;
    baseBody: string;
    baseVersion: number;
    gen: number;
    ackedGen: number;
    durableGen: number;
    journalFailed: boolean;
    sending: boolean;
    queued: boolean;
    problem: NoteProblem;
    conflict: { remote: string; remoteVersion: number } | null;
    recovery: { body: string; at: number } | null;
    online: boolean;
}

function queuedStatus(online: boolean, device: boolean): NoteStatus {
    if (!device) return "save-failed";
    return online ? "device-syncing" : "device-offline";
}

export function noteStatus(s: NoteSessionState): NoteStatus {
    if (!s.loaded) return "loading";
    if (s.conflict) return "review";
    if (s.gen === s.ackedGen) return "saved";
    const device = s.durableGen === s.gen && !s.journalFailed;
    if (s.problem) return device ? "sync-failed" : "save-failed";
    if (s.queued) return queuedStatus(s.online, device);
    if (!s.online && device) return "device-offline";
    return "saving";
}

export interface SessionDeps {
    userId: string;
    ownerId: string;
    fetchNote: () => Promise<TaskNote | null>;
    cachedNote: () => TaskNote | null | undefined;
    send: (payload: NoteSavePayload) => Promise<TaskNote | undefined>;
    publish: (note: TaskNote | null | ((old: TaskNote | null | undefined) => TaskNote | null | undefined)) => void;
    announce: (message: { owner: string; version: number; opId?: string }) => void;
    journal: NoteJournal;
    walEntries: () => WalEntry[];
    subscribeWal: (cb: () => void) => () => void;
    discardQueued: (branch: string) => void;
    isOnline: () => boolean;
    branchAlive: (branch: string) => Promise<boolean>;
    holdBranch: (branch: string) => () => void;
    legacySeed?: () => string;
    newId?: () => string;
}

export type FlushResult = "saved" | "held" | "failed";
type Listener = () => void;
type ExternalListener = (body: string) => void;

function canSave(s: NoteSessionState) {
    if (!s.loaded || s.gen === s.ackedGen || s.conflict) return false;
    if (s.body.length > NOTE_MAX_CHARS) return false;
    return !(s.problem === "deleted" || s.problem === "invalid" || s.problem === "auth");
}

function refusedProblem(error: ApiErrorResponse): NoteProblem {
    return error.isRetryable || error.status >= 500 || error.isRateLimited ? "server" : "invalid";
}

export class NoteSession {
    readonly branch: string;
    private state: NoteSessionState;
    private listeners = new Set<Listener>();
    private views = new Map<string, ExternalListener>();
    private serializers = new Map<string, () => string | null>();
    private journalTimer: ReturnType<typeof setTimeout> | undefined;
    private saveTimer: ReturnType<typeof setTimeout> | undefined;
    private retryTimer: ReturnType<typeof setTimeout> | undefined;
    private firstDirtyAt = 0;
    private driving: Promise<void> | null = null;
    private driveAgain = false;
    private journalRun: Promise<void> | null = null;
    private retries = 0;
    private queuedSnapshot: { body: string; gen: number } | null = null;
    private releaseBranch: () => void = () => {};
    private unsubscribeWal: () => void = () => {};
    private disposed = false;
    private loading: Promise<void> | null = null;

    constructor(private deps: SessionDeps) {
        this.branch = (deps.newId ?? (() => crypto.randomUUID()))();
        this.state = {
            loaded: false,
            loadFailed: false,
            body: "",
            baseBody: "",
            baseVersion: 0,
            gen: 0,
            ackedGen: 0,
            durableGen: 0,
            journalFailed: false,
            sending: false,
            queued: false,
            problem: null,
            conflict: null,
            recovery: null,
            online: deps.isOnline(),
        };
    }

    subscribe = (cb: Listener) => {
        this.listeners.add(cb);
        return () => this.listeners.delete(cb);
    };
    getSnapshot = () => this.state;
    get status(): NoteStatus {
        return noteStatus(this.state);
    }
    get owner() {
        return this.deps.ownerId;
    }
    get userId() {
        return this.deps.userId;
    }
    get hasUnsavedWork() {
        return this.state.gen !== this.state.ackedGen || this.state.recovery !== null;
    }

    private set(patch: Partial<NoteSessionState>) {
        this.state = { ...this.state, ...patch };
        for (const l of this.listeners) l();
    }

    attachView(id: string, onExternal: ExternalListener, serialize: () => string | null) {
        this.views.set(id, onExternal);
        this.serializers.set(id, serialize);
        return () => {
            this.pullFromViews();
            this.views.delete(id);
            this.serializers.delete(id);
        };
    }

    private pullFromViews() {
        for (const [id, serialize] of this.serializers) {
            const text = serialize();
            if (text !== null && text !== this.state.body) this.edit(text, id);
        }
    }

    private tellViews(body: string, except?: string) {
        for (const [id, cb] of this.views) if (id !== except) cb(body);
    }

    load(): Promise<void> {
        return (this.loading ??= this.doLoad());
    }

    private async doLoad() {
        this.releaseBranch();
        this.releaseBranch = this.deps.holdBranch(this.branch);
        let note: TaskNote | null | undefined;
        try {
            note = await this.deps.fetchNote();
        } catch {
            note = this.deps.cachedNote();
        }
        if (this.disposed) return;
        if (note === undefined) {
            this.loading = null;
            return this.set({ loadFailed: true });
        }

        this.hydrate(note);
        await this.recoverEarlierDrafts();
        this.unsubscribeWal = this.deps.subscribeWal(() => void this.onWalChange());
        this.set({});
        void this.onWalChange();
        if (this.state.gen !== this.state.ackedGen) this.scheduleSave();
    }

    private hydrate(note: TaskNote | null) {
        const body = note?.body ?? this.deps.legacySeed?.() ?? "";
        this.state = {
            ...this.state,
            loaded: true,
            loadFailed: false,
            body,
            baseBody: note?.body ?? "",
            baseVersion: note?.version ?? 0,
        };
    }

    private async recoverEarlierDrafts() {
        let records: DraftRecord[] = [];
        try {
            records = await this.deps.journal.list(this.deps.userId, this.deps.ownerId);
        } catch {
            return;
        }
        for (const record of records) {
            if (record.branch === this.branch) continue;
            if (record.kind === "recovery") {
                this.state = { ...this.state, recovery: { body: record.body, at: record.updatedAt } };
                continue;
            }
            if (await this.deps.branchAlive(record.branch)) continue;
            if (this.queuedUpserts(record.branch).length > 0) continue;
            if (record.body !== this.state.body || record.baseVersion !== this.state.baseVersion) {
                this.adoptDraft(record);
                await this.writeJournal();
                if (this.state.journalFailed) continue;
            }
            await this.deps.journal.remove(this.deps.userId, this.deps.ownerId, record.branch).catch(() => {});
        }
    }

    private adoptDraft(record: DraftRecord) {
        const s = this.state;
        if (record.body === s.body) return;
        const outcome =
            s.gen === s.ackedGen
                ? reconcileNote(record.baseBody, record.body, s.body)
                : reconcileNote(s.baseBody, s.body, record.body);
        if (record.baseVersion === s.baseVersion && s.gen === s.ackedGen) {
            this.state = { ...this.state, body: record.body, gen: s.gen + 1 };
        } else if (outcome.kind === "merged") {
            this.state = { ...this.state, body: outcome.body, gen: s.gen + 1 };
        } else if (outcome.kind === "conflict") {
            this.state = {
                ...this.state,
                conflict: { remote: s.body, remoteVersion: s.baseVersion },
                body: record.body,
                gen: s.gen + 1,
            };
        }
    }

    edit(body: string, view?: string) {
        if (!this.state.loaded || body === this.state.body) return;
        if (!this.firstDirtyAt) this.firstDirtyAt = Date.now();
        this.set({
            body,
            gen: this.state.gen + 1,
            problem: this.state.problem === "network" ? null : this.state.problem,
        });
        this.tellViews(body, view);
        this.scheduleJournal();
        this.scheduleSave();
    }

    private scheduleJournal() {
        if (this.journalTimer) return;
        this.journalTimer = setTimeout(() => {
            this.journalTimer = undefined;
            void this.writeJournal();
        }, JOURNAL_MS);
    }

    private writeJournal(): Promise<void> {
        return (this.journalRun ??= (async () => {
            try {
                for (;;) {
                    const { gen, body, baseBody, baseVersion } = this.state;
                    if (gen === this.state.ackedGen) {
                        await this.deps.journal.remove(this.deps.userId, this.deps.ownerId, this.branch);
                    } else {
                        await this.deps.journal.put(this.deps.userId, this.deps.ownerId, {
                            branch: this.branch,
                            baseBody,
                            baseVersion,
                            body,
                            gen,
                            updatedAt: Date.now(),
                            kind: "draft",
                        });
                    }
                    this.set({ durableGen: gen, journalFailed: false });
                    if (this.state.gen === gen) break;
                }
            } catch {
                this.set({ journalFailed: true });
            } finally {
                this.journalRun = null;
            }
        })());
    }

    private scheduleSave() {
        clearTimeout(this.saveTimer);
        const waited = Date.now() - this.firstDirtyAt;
        this.saveTimer = setTimeout(() => void this.drive(), Math.max(0, Math.min(IDLE_SAVE_MS, MAX_WAIT_MS - waited)));
    }

    async flush(): Promise<FlushResult> {
        this.pullFromViews();
        clearTimeout(this.saveTimer);
        clearTimeout(this.retryTimer);
        this.retries = 0;
        await this.writeJournal();
        await this.drive();
        const s = this.state;
        if (s.gen === s.ackedGen) return "saved";
        return s.durableGen === s.gen && !s.journalFailed ? "held" : "failed";
    }

    private drive(): Promise<void> {
        this.pullFromViews();
        if (this.driving) {
            this.driveAgain = true;
            return this.driving;
        }
        this.driving = (async () => {
            try {
                do {
                    this.driveAgain = false;
                    await this.saveLoop();
                } while (this.driveAgain);
            } finally {
                this.driving = null;
            }
        })();
        return this.driving;
    }

    private async saveLoop() {
        for (;;) {
            const s = this.state;
            if (!canSave(s)) return;
            if (this.waitsForQueue()) return this.set({ queued: true });

            const snapshot = { body: s.body, gen: s.gen };
            const payload: NoteSavePayload = {
                body: snapshot.body,
                expectedVersion: s.baseVersion,
                branch: this.branch,
                baseBody: s.baseBody,
                opId: (this.deps.newId ?? (() => crypto.randomUUID()))(),
            };
            this.set({ sending: true });
            try {
                const note = await this.deps.send(payload);
                if (!note) {
                    this.queuedSnapshot = snapshot;
                    this.firstDirtyAt = 0;
                    this.set({ sending: false, queued: true, problem: null });
                    return;
                }
                this.acknowledge(note, snapshot.gen);
                this.deps.announce({ owner: this.deps.ownerId, version: note.version, opId: payload.opId });
            } catch (error) {
                this.set({ sending: false });
                if (await this.onSaveError(error)) continue;
                return;
            }
        }
    }

    private acknowledge(note: TaskNote, gen: number) {
        this.retries = 0;
        this.deps.publish((old) => ({ ...(old ?? note), ...note }));
        this.set({
            sending: false,
            queued: false,
            problem: null,
            baseBody: note.body,
            baseVersion: note.version,
            ackedGen: Math.max(this.state.ackedGen, gen),
        });
        if (this.state.gen === this.state.ackedGen) {
            this.firstDirtyAt = 0;
            this.scheduleJournal();
        }
    }

    private async onSaveError(error: unknown): Promise<boolean> {
        if (error instanceof ApiErrorResponse) {
            if (error.status === 409) return this.onConflict();
            if (error.isAuthError) return this.fail("auth");
            if (error.status === 404) return this.fail("deleted");
            if (error.status === 400 || error.status === 422) return this.fail("invalid");
            return this.retryLater(error.retryAfterSeconds, refusedProblem(error));
        }
        return this.retryLater(undefined, isNetworkFailure(error) ? "network" : "server");
    }

    private fail(problem: NoteProblem) {
        this.set({ problem });
        return false;
    }

    private retryLater(retryAfterSeconds: number | undefined, problem: NoteProblem) {
        if (problem === "invalid") return this.fail(problem);
        this.set({ problem });
        const delay = Math.max(
            (retryAfterSeconds ?? 0) * 1000,
            RETRY_MS[Math.min(this.retries++, RETRY_MS.length - 1)],
        );
        clearTimeout(this.retryTimer);
        this.retryTimer = setTimeout(() => void this.drive(), delay);
        return false;
    }

    private async onConflict(): Promise<boolean> {
        let remote: TaskNote | null;
        try {
            remote = await this.deps.fetchNote();
        } catch (error) {
            return this.onSaveError(error);
        }
        return this.settleAgainst(remote);
    }

    private settleAgainst(remote: TaskNote | null): boolean {
        const s = this.state;
        const remoteBody = remote?.body ?? "";
        const remoteVersion = remote?.version ?? 0;
        const outcome = reconcileNote(s.baseBody, s.body, remoteBody);
        if (outcome.kind === "same") {
            if (remote) this.acknowledge(remote, s.gen);
            return false;
        }
        if (outcome.kind === "merged" && outcome.body.length <= NOTE_MAX_CHARS) {
            this.set({
                body: outcome.body,
                gen: s.gen + 1,
                baseBody: remoteBody,
                baseVersion: remoteVersion,
                problem: null,
            });
            this.tellViews(outcome.body);
            this.scheduleJournal();
            return true;
        }
        this.set({ conflict: { remote: remoteBody, remoteVersion }, problem: null });
        void this.writeJournal();
        return false;
    }

    private queuedUpserts(branch: string) {
        return this.deps
            .walEntries()
            .filter(
                (e) =>
                    e.op.type === "upsert_note" && e.op.taskId === this.deps.ownerId && e.op.payload.branch === branch,
            );
    }

    private waitsForQueue(): boolean {
        return this.queuedUpserts(this.branch).some(
            (e) => e.attempted || e.status === "replaying" || (e.status === "failed" && e.conflict),
        );
    }

    private async onWalChange() {
        const mine = this.deps
            .walEntries()
            .filter((e) => e.op.type === "upsert_note" && e.op.taskId === this.deps.ownerId);
        const ours = mine.find((e) => e.op.type === "upsert_note" && e.op.payload.branch === this.branch);
        const s = this.state;
        const failed = ours?.status === "failed";
        if (failed && !ours.conflict) return this.set({ queued: true, problem: "network" });
        if (failed && !s.conflict) return this.showQueuedConflict();
        if (!ours && s.queued) return this.settleDelivered();
        if (ours) this.set({ queued: true, online: this.deps.isOnline() });
    }

    private async showQueuedConflict() {
        let remote: TaskNote | null = null;
        try {
            remote = await this.deps.fetchNote();
        } catch {
            return;
        }
        this.set({ conflict: { remote: remote?.body ?? "", remoteVersion: remote?.version ?? 0 }, queued: true });
    }

    private async settleDelivered() {
        let remote: TaskNote | null;
        try {
            remote = await this.deps.fetchNote();
        } catch {
            return;
        }
        this.set({ queued: false });
        if (!remote) return void this.fail("deleted");
        const delivered = this.queuedSnapshot;
        this.queuedSnapshot = null;
        if (delivered && remote.version > this.state.baseVersion) {
            if (remote.body === delivered.body) this.acknowledge(remote, delivered.gen);
            else this.set({ baseBody: delivered.body });
        }
        this.receiveRemote(remote);
        if (this.state.gen !== this.state.ackedGen) this.scheduleSave();
    }

    receiveRemote(note: TaskNote | null) {
        if (note && note.version > this.state.baseVersion) this.pullFromViews();
        const s = this.state;
        if (!s.loaded || !note || note.version <= s.baseVersion) return;
        if (s.sending) return;
        if (s.gen === s.ackedGen) return this.adoptRemote(note, s);
        if (s.queued) return;
        if (this.settleAgainst(note)) this.scheduleSave();
    }

    private adoptRemote(note: TaskNote, previous: NoteSessionState) {
        const gen = previous.gen + 1;
        this.set({
            body: note.body,
            baseBody: note.body,
            baseVersion: note.version,
            gen,
            ackedGen: gen,
            durableGen: gen,
        });
        if (note.body !== previous.body) this.tellViews(note.body);
    }

    setOnline(online: boolean) {
        if (online === this.state.online) return;
        this.set({ online });
        if (online) {
            this.retries = 0;
            void this.drive();
        }
    }

    async useMine() {
        const c = this.state.conflict;
        if (!c) return;
        await this.keepRecovery(c.remote);
        this.deps.discardQueued(this.branch);
        this.set({
            conflict: null,
            baseBody: c.remote,
            baseVersion: c.remoteVersion,
            gen: this.state.gen + 1,
            queued: false,
        });
        void this.flush();
    }

    async useLatest() {
        const c = this.state.conflict;
        if (!c) return;
        await this.keepRecovery(this.state.body);
        this.deps.discardQueued(this.branch);
        const gen = this.state.gen + 1;
        this.set({
            conflict: null,
            body: c.remote,
            baseBody: c.remote,
            baseVersion: c.remoteVersion,
            gen,
            ackedGen: gen,
            durableGen: gen,
            queued: false,
        });
        this.tellViews(c.remote);
        void this.writeJournal();
    }

    private async keepRecovery(body: string) {
        this.set({ recovery: { body, at: Date.now() } });
        await keepRecoveryCopy(this.deps.journal, this.deps.userId, this.deps.ownerId, this.branch, body).catch(
            () => {},
        );
    }

    async discardRecovery() {
        this.set({ recovery: null });
        const records = await this.deps.journal
            .list(this.deps.userId, this.deps.ownerId)
            .catch(() => [] as DraftRecord[]);
        for (const r of records)
            if (r.kind === "recovery")
                await this.deps.journal.remove(this.deps.userId, this.deps.ownerId, r.branch).catch(() => {});
    }

    restoreRecovery() {
        const r = this.state.recovery;
        if (!r) return;
        this.edit(r.body);
        this.tellViews(r.body);
        void this.discardRecovery();
    }

    async persist(): Promise<boolean> {
        this.pullFromViews();
        clearTimeout(this.journalTimer);
        this.journalTimer = undefined;
        await this.writeJournal();
        const s = this.state;
        return s.gen === s.ackedGen || (s.durableGen === s.gen && !s.journalFailed);
    }

    checkpoint() {
        this.pullFromViews();
        clearTimeout(this.journalTimer);
        this.journalTimer = undefined;
        void this.writeJournal();
        clearTimeout(this.saveTimer);
        void this.drive();
    }

    dispose() {
        this.disposed = true;
        clearTimeout(this.journalTimer);
        clearTimeout(this.saveTimer);
        clearTimeout(this.retryTimer);
        this.unsubscribeWal();
        this.releaseBranch();
    }
}
