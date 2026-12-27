import { lazyDialog } from "../shared/lazy-named";
import { EditListDialog } from "../shared/EditListDialog";
import { ShareListSkeleton } from "../sharing/ShareListSkeleton";
import { PlainNavCount } from "./PlainNavCount";
import { Fragment, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { EllipsisVertical, Pencil, Trash2, Users } from "lucide-react";
import type { Project } from "@cadence/contracts/project";
import { isOwnList } from "../../hooks/sharing/use-list-access";
import * as DropdownMenu from "../primitives/DropdownMenu";
import * as ContextMenu from "../primitives/ContextMenu";
import { useDeleteProject } from "../../hooks/projects/use-delete-project";
import { trackUsageEvent } from "../../lib/api/track-event";

const ShareListDialog = lazyDialog(() => import("../sharing/ShareListDialog"), "ShareListDialog", ShareListSkeleton);

interface ProjectLinkProps {
    id: string;
    label: string;
    color: string;
    href: string;
    emoji?: string | null;
    count?: number;
    project?: Project;
    avatar?: React.ReactNode;
}

function linkName(label: string, count: number | undefined) {
    if (count === undefined) return label;
    return `${label}, ${count} ${count === 1 ? "task" : "tasks"}`;
}

function leadingMark(emoji: string | null | undefined, avatar: React.ReactNode, color: string) {
    if (emoji) return <span className="text-[14px] shrink-0 w-4 pl-0.5">{emoji}</span>;
    return avatar ?? <span className="w-2 h-2 ml-1 rounded-full shrink-0" style={{ backgroundColor: color }} />;
}

function rowTone(active: boolean) {
    return active
        ? "bg-wash/[0.06] text-twilight-text font-medium"
        : "text-twilight-text-soft hover:text-twilight-text hover:bg-wash/[0.03]";
}

export function ProjectLink({ id, label, color, href, emoji, count, project, avatar }: ProjectLinkProps) {
    const location = useLocation();
    const navigate = useNavigate();
    const active = location.pathname === href;
    const deleteProject = useDeleteProject();

    const [renameOpen, setRenameOpen] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    const openRename = () => setRenameOpen(true);
    const openShare = () => setShareOpen(true);
    const owner = !project || isOwnList(project);
    const shareLabel = owner ? "Share…" : "People";

    const handleDelete = () => {
        deleteProject.mutate({ id, name: label });
        if (active) navigate("/");
    };

    const actions = [
        ...(project
            ? [{ key: "share", icon: Users, label: shareLabel, long: shareLabel, run: openShare, danger: false }]
            : []),
        ...(owner
            ? [
                  {
                      key: "rename",
                      icon: Pencil,
                      label: "Rename",
                      long: "Rename / Edit",
                      run: openRename,
                      danger: false,
                  },
                  {
                      key: "delete",
                      icon: Trash2,
                      label: "Delete",
                      long: "Delete list",
                      run: handleDelete,
                      danger: true,
                  },
              ]
            : []),
    ];

    return (
        <>
            {owner && (
                <EditListDialog
                    open={renameOpen}
                    onOpenChange={setRenameOpen}
                    list={{ id, name: label, colorAccent: color, emoji }}
                />
            )}
            {project && <ShareListDialog project={project} open={shareOpen} onOpenChange={setShareOpen} />}

            <ContextMenu.Root
                onOpenChange={(isOpen) => {
                    if (isOpen)
                        trackUsageEvent("project.context_menu_opened", {
                            object_type: "project",
                            input_method: "context_menu",
                        });
                }}
            >
                <ContextMenu.Trigger asChild>
                    <div
                        className={`
                    group flex items-center gap-3 px-3 py-2.5 rounded-xl text-[15px]
                    transition-colors duration-200
                    ${rowTone(active)}
                `}
                    >
                        <Link
                            to={href}
                            prefetch="intent"
                            aria-label={linkName(label, count)}
                            aria-current={active ? "page" : undefined}
                            className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer"
                        >
                            {leadingMark(emoji, avatar, color)}
                            <span className="flex-1 truncate">{label}</span>
                            <PlainNavCount count={count} />
                        </Link>

                        <DropdownMenu.Root>
                            <DropdownMenu.Trigger asChild>
                                <button
                                    aria-label={`Open actions for list ${label}`}
                                    className="btn-icon -my-2 -mr-2 shrink-0 text-twilight-text-muted opacity-0 transition-[opacity,color,background-color] group-hover:opacity-100 touch-reveal hover:bg-wash/[0.05] hover:text-twilight-text focus-visible:opacity-100"
                                    onClick={(e) => e.preventDefault()}
                                >
                                    <EllipsisVertical size={13} aria-hidden="true" />
                                </button>
                            </DropdownMenu.Trigger>
                            <DropdownMenu.Content align="end" side="right">
                                {actions.map(({ key, icon: Icon, label, run, danger }) => (
                                    <Fragment key={key}>
                                        {danger && <DropdownMenu.Separator />}
                                        <DropdownMenu.Item
                                            className={`text-[13px] ${danger ? "text-feedback-error focus:text-feedback-error focus:bg-feedback-error/10" : ""}`}
                                            onSelect={run}
                                        >
                                            <Icon size={12} aria-hidden="true" />
                                            {label}
                                        </DropdownMenu.Item>
                                    </Fragment>
                                ))}
                            </DropdownMenu.Content>
                        </DropdownMenu.Root>
                    </div>
                </ContextMenu.Trigger>
                <ContextMenu.Content>
                    {actions.map(({ key, icon: Icon, long, run, danger }) => (
                        <Fragment key={key}>
                            {danger && <ContextMenu.Separator />}
                            <ContextMenu.Item variant={danger ? "danger" : undefined} onSelect={run}>
                                <div className="flex items-center gap-2">
                                    <Icon size={16} />
                                    <span>{long}</span>
                                </div>
                            </ContextMenu.Item>
                        </Fragment>
                    ))}
                </ContextMenu.Content>
            </ContextMenu.Root>
        </>
    );
}
