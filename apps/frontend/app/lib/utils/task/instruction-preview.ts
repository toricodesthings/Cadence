import type { InstructionPatch } from "@cadence/domain/task-instruction";
import { formatShortDate, formatShortDateTime } from "../date-format";

interface Named {
    id: string;
    name: string;
}

type Lookups = { projects: Named[]; tags: Named[]; sections?: Named[] };

function timeParts(patch: InstructionPatch): string[] {
    const parts: string[] = [];
    if (patch.state === "WAITING") parts.push("Waiting");
    if (patch.state === "ACTIVE") parts.push("Active");
    if (patch.scheduledStart) parts.push(formatShortDateTime(patch.scheduledStart));
    else if (patch.dueDate) parts.push(formatShortDate(patch.dueDate));
    else if (patch.dueDate === null && patch.scheduledStart === null) parts.push("No day");
    if (patch.durationEstimate) parts.push(`${patch.durationEstimate} min`);
    if (patch.notBefore) parts.push(`Hidden until ${formatShortDate(patch.notBefore)}`);
    if (patch.waitingReminder) parts.push(`Follow up ${formatShortDateTime(patch.waitingReminder)}`);
    return parts;
}

function listPath(patch: InstructionPatch, projects: Named[], sections: Named[]): string {
    const list = patch.projectId ? (projects.find((p) => p.id === patch.projectId)?.name ?? "List") : null;
    const section = patch.sectionId ? sections.find((s) => s.id === patch.sectionId)?.name : null;
    return [list, section].filter(Boolean).join(" › ");
}

function placeParts(patch: InstructionPatch, { projects, tags, sections = [] }: Lookups): string[] {
    const parts: string[] = [];
    if (patch.waitingOn) parts.push(`Waiting on ${patch.waitingOn.trim()}`);
    const path = listPath(patch, projects, sections);
    if (path) parts.push(path);
    for (const id of patch.addTagIds ?? []) parts.push(`#${tags.find((t) => t.id === id)?.name ?? "tag"}`);
    if (patch.priority) parts.push(`P${5 - patch.priority}`);
    return parts;
}

export function previewParts(patch: InstructionPatch, lookups: Lookups): string[] {
    return [...timeParts(patch), ...placeParts(patch, lookups)];
}
