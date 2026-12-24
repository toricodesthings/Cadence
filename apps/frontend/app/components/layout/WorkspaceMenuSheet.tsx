import { useCaptureFeed } from "../../hooks/inbox/use-capture-feed";
import { useState, type ReactNode } from "react";
import { useMatch, useNavigate } from "react-router";
import { motion, useReducedMotionConfig } from "framer-motion";
import { CalendarRange, CheckCircle2, Inbox, Plus, Sun, Trash2 } from "lucide-react";
import { useSettings } from "../../hooks/core/use-settings";
import { UtilitySheet } from "../shared/UtilitySheet";
import { EmojiPickerPopover } from "../shared/EmojiPickerPopover";
import { NAV_GROUP, NAV_GROUP_LABEL, NavigationRow } from "./NavigationRow";
import { PlainNavCount } from "../sidebar/PlainNavCount";
import { TagBubble } from "../sidebar/TagBubble";
import { Button } from "../primitives/Button";
import { Skeleton } from "../primitives/Skeleton";
import { useCreateProject } from "../../hooks/projects/use-create-project";
import { useProjects } from "../../hooks/projects/use-projects";
import type { Project } from "@cadence/contracts/project";
import { isSharedList } from "../../hooks/sharing/use-list-access";
import { useCreateTag } from "../../hooks/tags/use-create-tag";
import { useTags } from "../../hooks/tags/use-tags";
import { PROJECT_ACCENT_OPTIONS } from "../../lib/constants/colors";
import { Swatches, TAG_SWATCHES } from "../shared/Swatches";
import { resolveAccentColor } from "../../lib/utils/color-resolver";

const INPUT =
    "min-h-12 w-full min-w-0 flex-1 rounded-2xl border border-twilight-border bg-wash/[0.04] px-4 text-base text-twilight-text outline-none placeholder:text-twilight-text-muted/80 focus:border-accent-primary/40";

type View = "menu" | "project" | "tag";

const TITLES: Record<View, string> = { menu: "Workspace", project: "New list", tag: "New tag" };

function CreateForm({
    onSubmit,
    disabled,
    label,
    children,
}: {
    onSubmit: () => void;
    disabled: boolean;
    label: string;
    children: ReactNode;
}) {
    return (
        <form
            className="space-y-5"
            onSubmit={(e) => {
                e.preventDefault();
                if (!disabled) onSubmit();
            }}
        >
            {children}
            <Button type="submit" variant="primary" size="md" disabled={disabled} className="min-h-12 w-full">
                {label}
            </Button>
        </form>
    );
}

function listsContent(projects: Project[] | undefined, loading: boolean, listRow: (project: Project) => ReactNode) {
    if (loading)
        return (
            <div className={`${NAV_GROUP} flex flex-col gap-3 px-4 py-4`} aria-label="Loading lists">
                <Skeleton className="h-4 w-3/4 rounded-xl" />
                <Skeleton className="h-4 w-1/2 rounded-xl" />
            </div>
        );
    if (!projects || projects.length === 0)
        return (
            <p className="px-4 text-[13px] leading-relaxed text-twilight-text-soft/90">
                No lists yet. Create one to organize your tasks.
            </p>
        );
    return (
        <nav aria-label="Lists" className={NAV_GROUP}>
            {projects.filter((p) => !isSharedList(p)).map(listRow)}
        </nav>
    );
}

function sharedContent(projects: Project[] | undefined, listRow: (project: Project) => ReactNode) {
    if (!projects?.some(isSharedList)) return null;
    return (
        <section className="space-y-1.5">
            <div className="flex min-h-11 items-center">
                <h3 className={NAV_GROUP_LABEL}>Shared</h3>
            </div>
            <nav aria-label="Shared" className={NAV_GROUP}>
                {projects.filter(isSharedList).map(listRow)}
            </nav>
        </section>
    );
}

function SectionHeading({ label, onAdd, addLabel }: { label: string; onAdd: () => void; addLabel: string }) {
    return (
        <div className="flex items-center justify-between gap-2 pr-1">
            <h3 className={NAV_GROUP_LABEL}>{label}</h3>
            <Button
                variant="ghost"
                size="icon"
                onClick={onAdd}
                aria-label={addLabel}
                className="rounded-full text-twilight-text-soft hover:bg-wash/[0.04] hover:text-twilight-text"
            >
                <Plus size={18} aria-hidden="true" />
            </Button>
        </div>
    );
}

function secondaryViews(
    tasks: NonNullable<ReturnType<typeof useSettings>["data"]>["tasks"] | undefined,
    close: () => void,
) {
    if (tasks?.hideCompleted && tasks.hideTrash) return null;
    return (
        <nav aria-label="Secondary navigation" className={NAV_GROUP}>
            {!tasks?.hideCompleted && (
                <NavigationRow to="/completed" icon={CheckCircle2} onClick={close}>
                    Completed
                </NavigationRow>
            )}
            {!tasks?.hideTrash && (
                <NavigationRow to="/trash" icon={Trash2} onClick={close}>
                    Trash
                </NavigationRow>
            )}
        </nav>
    );
}

export function WorkspaceMenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
    const navigate = useNavigate();
    const { count: captureCount } = useCaptureFeed();
    const { data: projects, isLoading: projectsLoading } = useProjects();
    const { data: tags = [] } = useTags();
    const { data: settings } = useSettings();
    const activeTagId = useMatch("/tag/:tagId")?.params.tagId;
    const [view, setView] = useState<View>("menu");
    const reduceMotion = useReducedMotionConfig();
    const createProject = useCreateProject();
    const createTag = useCreateTag();
    const [name, setName] = useState("");
    const [emoji, setEmoji] = useState("");
    const [color, setColor] = useState("");

    const openForm = (next: Exclude<View, "menu">) => {
        setName("");
        setEmoji("");
        setColor(next === "project" ? "luminous-amber" : "default");
        setView(next);
    };
    const close = () => {
        setView("menu");
        onClose();
    };

    const openTag = (tagId: string) => {
        navigate(`/tag/${tagId}`);
        close();
    };

    const nameInput = (label: string) => (
        <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={label}
            aria-label={label}
            enterKeyHint="done"
            className={INPUT}
        />
    );
    const forms: Record<Exclude<View, "menu">, ReactNode> = {
        project: (
            <CreateForm
                label="Create list"
                disabled={!name.trim()}
                onSubmit={() => {
                    createProject.mutate({ name: name.trim(), colorAccent: color, emoji });
                    setView("menu");
                }}
            >
                <div className="flex items-center gap-3">
                    <EmojiPickerPopover emoji={emoji} onSelect={setEmoji} />
                    {nameInput("List name")}
                </div>
                <Swatches
                    value={color}
                    onChange={setColor}
                    options={PROJECT_ACCENT_OPTIONS.map((o) => ({ value: o.value, color: o.varName, label: o.label }))}
                />
            </CreateForm>
        ),
        tag: (
            <CreateForm
                label="Create tag"
                disabled={!name.trim()}
                onSubmit={() => {
                    createTag.mutate({ name: name.trim(), color });
                    setView("menu");
                }}
            >
                {nameInput("Tag name")}
                <Swatches value={color} onChange={setColor} options={TAG_SWATCHES} />
            </CreateForm>
        ),
    };

    const listRow = (project: Project) => (
        <NavigationRow
            key={project.id}
            to={`/project/${project.id}`}
            onClick={close}
            leading={
                project.emoji ? (
                    <span className="text-[17px] leading-none">{project.emoji}</span>
                ) : (
                    <span
                        className="size-2.5 rounded-full"
                        style={{
                            backgroundColor: resolveAccentColor(project.colorAccent),
                        }}
                    />
                )
            }
        >
            {project.name}
        </NavigationRow>
    );

    return (
        <UtilitySheet
            title={TITLES[view]}
            open={open}
            onClose={close}
            onBack={view === "menu" ? undefined : () => setView("menu")}
            backLabel="Back to workspace"
        >
            <motion.div
                key={view}
                initial={{ opacity: 0, x: reduceMotion ? 0 : view === "menu" ? -40 : 40 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-5"
            >
                {view !== "menu" ? (
                    forms[view]
                ) : (
                    <>
                        <nav aria-label="Task views" className={NAV_GROUP}>
                            <NavigationRow
                                to="/"
                                icon={Inbox}
                                tone="var(--accent-nav-capture, var(--accent-primary))"
                                detail={<PlainNavCount count={captureCount} />}
                                onClick={close}
                            >
                                Capture
                            </NavigationRow>
                            <NavigationRow
                                to="/today"
                                icon={Sun}
                                tone="var(--accent-nav-today, var(--accent-primary))"
                                onClick={close}
                            >
                                Today
                            </NavigationRow>
                            <NavigationRow
                                to="/upcoming"
                                icon={CalendarRange}
                                tone="var(--accent-nav-upcoming, var(--accent-primary))"
                                onClick={close}
                            >
                                Upcoming
                            </NavigationRow>
                        </nav>

                        <section className="space-y-1.5">
                            <SectionHeading label="Lists" onAdd={() => openForm("project")} addLabel="New list" />
                            {listsContent(projects, projectsLoading, listRow)}
                        </section>

                        {sharedContent(projects, listRow)}

                        <section aria-label="Tags" className="space-y-1.5">
                            <SectionHeading label="Tags" onAdd={() => openForm("tag")} addLabel="Create tag" />
                            {tags.length === 0 ? (
                                <p className="px-4 text-[13px] leading-relaxed text-twilight-text-soft/90">
                                    No tags yet. Each tag gets a page of its tasks.
                                </p>
                            ) : (
                                <div className={`${NAV_GROUP} flex min-w-0 flex-wrap gap-2 p-3`}>
                                    {tags.map((tag) => (
                                        <TagBubble
                                            key={tag.id}
                                            tag={tag}
                                            isActive={activeTagId === tag.id}
                                            onClick={() => openTag(tag.id)}
                                        />
                                    ))}
                                </div>
                            )}
                        </section>

                        {secondaryViews(settings?.tasks, close)}
                    </>
                )}
            </motion.div>
        </UtilitySheet>
    );
}
