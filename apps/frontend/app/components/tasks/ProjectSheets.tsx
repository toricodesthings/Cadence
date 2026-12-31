import { nextSectionOrder } from "../../lib/utils/order-index";
import { useSectionEditing } from "../../hooks/sections/use-section-editing";
import { TaskComposerSheet } from "./TaskComposerSheet";
import { useState } from "react";
import { ArrowDown, ArrowUp, Check, Pencil, Trash2, Columns3 } from "lucide-react";
import { UtilitySheet } from "../shared/UtilitySheet";

import { tasksIn, UNSECTIONED_ID } from "./TaskComposer";
import { Tip } from "../primitives/Tooltip";
import { Button } from "../primitives/Button";

import type { TaskSection } from "@cadence/contracts/section";
import type { Task } from "@cadence/contracts/task";

export { UNSECTIONED_ID };

export function ManageSectionsButton({ onClick, wide = false }: { onClick: () => void; wide?: boolean }) {
    if (!wide)
        return (
            <Tip label="Sections">
                <button
                    type="button"
                    onClick={onClick}
                    aria-label="Sections"
                    className="touch-target surface-control inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-twilight-border/30 text-twilight-text-soft transition-colors hover:text-twilight-text pointer-coarse:rounded-full pointer-coarse:[corner-shape:round]"
                >
                    <Columns3 size={18} aria-hidden="true" />
                </button>
            </Tip>
        );
    return (
        <button
            type="button"
            onClick={onClick}
            className="touch-target flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-twilight-border/60 bg-wash/[0.02] px-4 text-sm font-medium text-twilight-text-soft active:opacity-80"
        >
            <Columns3 size={15} aria-hidden="true" />
            Add or edit sections
        </button>
    );
}

export function ProjectTaskSheet({
    open,
    onClose,
    projectId,
    projectName,
    tasks,
    sectionId,
    onSectionChange,
}: {
    open: boolean;
    onClose: () => void;
    projectId: string;
    projectName: string;
    tasks: Task[];
    sectionId: string;
    onSectionChange: (id: string) => void;
}) {
    return (
        <TaskComposerSheet
            open={open}
            onClose={onClose}
            tasks={tasks}
            project={{ id: projectId, name: projectName, sectionId, onSectionChange }}
        />
    );
}

function SectionRow({
    section,
    count,
    editing,
    onEditingChange,
    onRename,
    onDelete,
    onMove,
    first,
    last,
}: {
    section: TaskSection;
    count: number;
    editing: boolean;
    onEditingChange: (editing: boolean) => void;
    onRename: (name: string) => void;
    onDelete: () => void;
    onMove: (by: -1 | 1) => void;
    first: boolean;
    last: boolean;
}) {
    return (
        <li className="flex min-h-14 items-center gap-2 rounded-2xl border border-twilight-border/40 bg-wash/[0.03] pl-4 pr-1">
            {editing ? (
                <SectionNameForm
                    section={section}
                    onDone={(name) => {
                        if (name && name !== section.name) onRename(name);
                        onEditingChange(false);
                    }}
                />
            ) : (
                <>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="min-w-0 truncate text-[15px] font-medium text-twilight-text">
                            {section.name}
                        </span>
                        <span className="shrink-0 rounded-full bg-panel-raised px-2 py-0.5 text-[12px] font-semibold tabular-nums text-twilight-text-soft">
                            {count}
                        </span>
                    </span>
                    <Tip label="Move up">
                        <button
                            type="button"
                            disabled={first}
                            onClick={() => onMove(-1)}
                            className="mobile-icon-button disabled:opacity-30"
                            aria-label={`Move ${section.name} up`}
                        >
                            <ArrowUp size={16} aria-hidden="true" />
                        </button>
                    </Tip>
                    <Tip label="Move down">
                        <button
                            type="button"
                            disabled={last}
                            onClick={() => onMove(1)}
                            className="mobile-icon-button disabled:opacity-30"
                            aria-label={`Move ${section.name} down`}
                        >
                            <ArrowDown size={16} aria-hidden="true" />
                        </button>
                    </Tip>
                    <Tip label="Rename section">
                        <button
                            type="button"
                            onClick={() => onEditingChange(true)}
                            className="mobile-icon-button"
                            aria-label={`Rename ${section.name}`}
                        >
                            <Pencil size={16} aria-hidden="true" />
                        </button>
                    </Tip>
                    <Tip label="Delete section">
                        <button
                            type="button"
                            onClick={onDelete}
                            className="mobile-icon-button text-feedback-error"
                            aria-label={`Delete ${section.name}`}
                        >
                            <Trash2 size={16} aria-hidden="true" />
                        </button>
                    </Tip>
                </>
            )}
        </li>
    );
}

function SectionNameForm({ section, onDone }: { section: TaskSection; onDone: (name: string) => void }) {
    const [name, setName] = useState(section.name);
    return (
        <form
            className="flex min-w-0 flex-1 items-center gap-1"
            onSubmit={(e) => {
                e.preventDefault();
                onDone(name.trim());
            }}
        >
            <input
                autoFocus
                onFocus={(e) => e.currentTarget.select()}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && onDone(section.name)}
                aria-label={`Rename ${section.name}`}
                className="min-w-0 flex-1 border-b border-accent-primary/40 bg-transparent py-1 text-base text-twilight-text "
            />
            <Tip label="Save name">
                <button type="submit" className="mobile-icon-button text-accent-primary" aria-label="Save name">
                    <Check size={18} aria-hidden="true" />
                </button>
            </Tip>
        </form>
    );
}

export function ProjectSectionsSheet({
    open,
    onClose,
    projectId,
    tasks,
    focus,
}: {
    open: boolean;
    onClose: () => void;
    projectId: string;
    tasks: Task[];
    focus?: string | null;
}) {
    const { sections, createSection, updateSection, deleteSection, reorder } = useSectionEditing(projectId);
    const [newName, setNewName] = useState("");
    const [editingId, setEditingId] = useState<string | null>(null);
    const [wasOpen, setWasOpen] = useState(false);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (open) setEditingId(focus || null);
    }

    const add = () => {
        const name = newName.trim();
        if (!name) return;
        const orderIndex = nextSectionOrder(sections);
        createSection.mutate({ name, orderIndex });
        setNewName("");
    };

    return (
        <>
            <UtilitySheet
                title="Sections"
                subtitle="Group this list's tasks"
                open={open}
                onClose={onClose}
                footer={
                    <form
                        className="flex items-center gap-2 border-t border-twilight-border px-4 py-3"
                        onSubmit={(e) => {
                            e.preventDefault();
                            add();
                        }}
                    >
                        <input
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="New section name"
                            aria-label="New section name"
                            className="min-h-12 min-w-0 flex-1 rounded-2xl border border-twilight-border bg-twilight-surface/40 px-4 text-base text-twilight-text placeholder:text-twilight-text-muted/80 focus-visible:outline-2 focus-visible:outline-accent-primary"
                        />
                        <Button type="submit" disabled={!newName.trim()} className="min-h-12 shrink-0 rounded-2xl px-5">
                            Add
                        </Button>
                    </form>
                }
            >
                {sections.length > 0 ? (
                    <ul className="flex flex-col gap-2 pt-3">
                        {sections.map((section, index) => (
                            <SectionRow
                                key={section.id}
                                onMove={(by) => reorder.move(section.id, by)}
                                first={index === 0}
                                last={index === sections.length - 1}
                                section={section}
                                count={tasksIn(tasks, section.id).length}
                                editing={editingId === section.id}
                                onEditingChange={(value) => setEditingId(value ? section.id : null)}
                                onRename={(name) => updateSection.mutate({ id: section.id, name })}
                                onDelete={() => deleteSection.mutate({ id: section.id, name: section.name })}
                            />
                        ))}
                    </ul>
                ) : (
                    <p className="pt-4 text-sm text-twilight-text-soft">
                        No sections yet. Tasks without one stay in Unsectioned.
                    </p>
                )}
            </UtilitySheet>
        </>
    );
}
