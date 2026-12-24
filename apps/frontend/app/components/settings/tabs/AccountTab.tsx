import React, { useRef, useState, useTransition } from "react";
import { formatInZone } from "@cadence/domain/time";
import { getUserZone } from "../../../lib/utils/user-zone";
import { Camera, ExternalLink, LogOut, UserRound } from "lucide-react";
import { Button, Input } from "../../primitives";
import { SettingsSection, SettingsRow } from "../layout/SettingsLayout";
import { useMyPicture, useSettings, useUpdateSettings } from "../../../hooks/core/use-settings";
import { useClearProfilePicture, useSetProfilePicture } from "../../../hooks/ui/use-profile-picture";
import { PhotoCropDialog } from "../appearance/PhotoCropDialog";
import { toastError } from "../../../lib/utils/error-toast";
import { useAuthState } from "../../../hooks/auth/use-auth-state";
import * as Dialog from "../../primitives/Dialog";
import { DatePicker } from "../../shared/DatePicker";
import { SETTINGS_DEFAULTS } from "../../../types/settings";
import { ProfileBanner } from "../../shared/ProfileBanner";
import { MISTWOOD_ACCOUNT_URL } from "../../../lib/env";
import { openExternalUrl } from "../../../platform/runtime";

function EditorModal({
    title,
    triggerText = "Edit",
    initialValue,
    onSave,
    onClear,
    saveLabel = "Save",
    field,
}: {
    title: string;
    triggerText?: string;
    initialValue: string;
    onSave: (val: string) => Promise<void>;
    onClear?: () => Promise<void>;
    saveLabel?: string;
    field: (val: string, setVal: (val: string) => void) => React.ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const [val, setVal] = useState(initialValue);
    const [loading, startSave] = useTransition();
    const save = (run: () => Promise<void>) =>
        startSave(async () => {
            await run();
            setOpen(false);
        });

    return (
        <Dialog.Dialog
            open={open}
            onOpenChange={(isOpen) => {
                setOpen(isOpen);
                if (isOpen) setVal(initialValue);
            }}
        >
            <Dialog.DialogTrigger asChild>
                <Button variant="ghost" size="sm" className="min-h-11 min-w-11 opacity-100 transition-opacity">
                    {triggerText}
                </Button>
            </Dialog.DialogTrigger>
            <Dialog.DialogContent>
                <Dialog.DialogHeader>
                    <Dialog.DialogTitle>{title}</Dialog.DialogTitle>
                </Dialog.DialogHeader>
                <div className="py-4 flex flex-col gap-3">{field(val, setVal)}</div>
                <Dialog.DialogFooter>
                    {onClear && (
                        <Button
                            variant="ghost"
                            className="text-feedback-error hover:text-feedback-error mr-auto"
                            onClick={() => save(onClear)}
                            disabled={loading}
                        >
                            Clear
                        </Button>
                    )}
                    <Button variant="ghost" onClick={() => setOpen(false)} disabled={loading}>
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        onClick={() => save(() => onSave(val))}
                        disabled={loading || val === initialValue}
                    >
                        {loading ? "Saving..." : saveLabel}
                    </Button>
                </Dialog.DialogFooter>
            </Dialog.DialogContent>
        </Dialog.Dialog>
    );
}

const textField = (placeholder: string) => (val: string, setVal: (val: string) => void) => (
    <Input type="text" value={val} onChange={(e) => setVal(e.target.value)} placeholder={placeholder} autoFocus />
);

function ProfileFieldRow({ label, value, action }: { label: string; value: string; action?: React.ReactNode }) {
    return (
        <div className="flex justify-between items-center gap-3 group [&>div:first-child]:min-w-0 [&>div:first-child]:break-words">
            <div>
                <p className="text-xs font-semibold text-warm-white/50 uppercase tracking-wider mb-1">{label}</p>
                <p className="text-sm text-warm-white">{value}</p>
            </div>
            {action}
        </div>
    );
}

export function AccountTab() {
    const { session, authReady, completeSignOut } = useAuthState();
    const user = session?.user;
    const picture = useMyPicture();
    const [failedImage, setFailedImage] = useState<string | null>(null);
    const [pendingFile, setPendingFile] = useState<File | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const setPicture = useSetProfilePicture();
    const clearPicture = useClearProfilePicture();

    const { data: settings } = useSettings();
    const updateSettings = useUpdateSettings();

    const profile = { ...SETTINGS_DEFAULTS.profile, ...settings?.profile };
    const displayName = profile.name?.trim() || "";
    const birthday = profile.birthday;

    const setName = (value: string) => {
        const trimmed = value.trim();
        if (!trimmed) return;
        updateSettings.mutate({ profile: { name: trimmed } });
    };
    const setBirthday = (value: string | null) => updateSettings.mutate({ profile: { birthday: value } });
    const setPronouns = (value: string) => updateSettings.mutate({ profile: { pronouns: value } });

    return (
        <div className="flex flex-col gap-10">
            <h2 className="text-2xl font-bold text-twilight-text mb-2">Profile & Security</h2>

            <div className="profile-card-bg rounded-2xl border border-twilight-border overflow-hidden">
                <ProfileBanner>
                    <div className="absolute -bottom-10 left-6 z-10">
                        <button
                            type="button"
                            aria-label="Change your picture in Cadence"
                            disabled={!user || setPicture.isPending}
                            onClick={() => fileInput.current?.click()}
                            className="group w-20 h-20 bg-twilight-base rounded-full border-4 border-twilight-surface flex items-center justify-center overflow-hidden relative cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-primary disabled:cursor-default"
                        >
                            {picture && failedImage !== picture ? (
                                <img
                                    src={picture}
                                    alt={displayName || "User"}
                                    referrerPolicy="no-referrer"
                                    onError={() => setFailedImage(picture)}
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                <UserRound size={32} className="text-twilight-text-muted" aria-hidden="true" />
                            )}
                            <span className="absolute inset-0 flex items-center justify-center bg-twilight-deep/60 text-twilight-text opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-disabled:opacity-0 pointer-coarse:opacity-60">
                                <Camera size={22} aria-hidden="true" />
                            </span>
                        </button>
                        <input
                            ref={fileInput}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            aria-label="Choose your picture"
                            className="hidden"
                            onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.target.value = "";
                                if (file) setPendingFile(file);
                            }}
                        />
                        {pendingFile && (
                            <PhotoCropDialog
                                kind="picture"
                                file={pendingFile}
                                isUploading={setPicture.isPending}
                                onCancel={() => setPendingFile(null)}
                                onConfirm={async (cropped) => {
                                    await setPicture.mutateAsync(cropped);
                                    setPendingFile(null);
                                }}
                            />
                        )}
                    </div>
                </ProfileBanner>
                <div className="pt-14 pb-6 px-6 relative">
                    <div className="flex flex-col gap-1">
                        <h3 className="text-xl font-bold text-warm-white flex flex-wrap items-center gap-2 break-words">
                            {!authReady ? "Loading..." : user ? displayName || "Cadence User" : "Guest User"}
                            {user?.id && (
                                <span className="text-warm-white/40 font-normal text-sm">#{user.id.slice(0, 4)}</span>
                            )}
                        </h3>
                    </div>

                    <div className="mt-8 bg-scrim/20 rounded-xl p-4 flex flex-col gap-4 border border-twilight-border">
                        <ProfileFieldRow
                            label="Username"
                            value={!authReady ? "..." : displayName || "None"}
                            action={
                                <EditorModal
                                    title="Edit Username"
                                    initialValue={displayName}
                                    onSave={(val) => Promise.resolve(setName(val))}
                                    saveLabel="Save Changes"
                                    field={textField("Your name in Cadence")}
                                />
                            }
                        />
                        <ProfileFieldRow
                            label="Pronouns"
                            value={profile.pronouns || "Not set"}
                            action={
                                <EditorModal
                                    title="Add Pronouns"
                                    initialValue={profile.pronouns || ""}
                                    onSave={(val) => Promise.resolve(setPronouns(val))}
                                    saveLabel="Save Changes"
                                    field={textField("they/them")}
                                />
                            }
                        />
                        <ProfileFieldRow
                            label="Picture"
                            value={profile.picture ? "Only in Cadence" : "From your Mistwood account"}
                            action={
                                profile.picture ? (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="min-h-11"
                                        disabled={clearPicture.isPending}
                                        onClick={() =>
                                            clearPicture.mutate(undefined, {
                                                onError: (error) => toastError(error, "Couldn't switch your picture"),
                                            })
                                        }
                                    >
                                        Use Mistwood's
                                    </Button>
                                ) : (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="min-h-11"
                                        disabled={!user}
                                        onClick={() => fileInput.current?.click()}
                                    >
                                        Change
                                    </Button>
                                )
                            }
                        />
                        <ProfileFieldRow
                            label="Email"
                            value={!authReady ? "..." : user?.email || "No email provided"}
                        />
                        <ProfileFieldRow
                            label="Birthday"
                            value={
                                birthday
                                    ? formatInZone(birthday, getUserZone(), {
                                          month: "long",
                                          day: "numeric",
                                          year: "numeric",
                                      })
                                    : "Not set"
                            }
                            action={
                                <EditorModal
                                    title="Set Birthday"
                                    triggerText={birthday ? "Edit" : "Set"}
                                    initialValue={birthday ?? ""}
                                    onSave={(val) => Promise.resolve(setBirthday(val || null))}
                                    onClear={birthday ? () => Promise.resolve(setBirthday(null)) : undefined}
                                    field={(val, setVal) => (
                                        <>
                                            <p className="text-sm text-warm-white/70">
                                                Your birthday will appear as an overlay on the Schedule calendar. You
                                                can clear it at any time.
                                            </p>
                                            <DatePicker
                                                label="Birthday"
                                                yearNav
                                                value={val}
                                                onChange={(date) => date && setVal(date)}
                                            />
                                        </>
                                    )}
                                />
                            }
                        />
                    </div>
                </div>
            </div>

            <SettingsSection title="Mistwood Account">
                <SettingsRow
                    title="Mistwood account"
                    description="Manage your email, photo, sign-in methods, connected apps, or delete your account."
                >
                    <Button
                        variant="secondary"
                        size="sm"
                        className="min-h-11 gap-2"
                        onClick={() => void openExternalUrl(MISTWOOD_ACCOUNT_URL)}
                    >
                        Manage your Mistwood account
                        <ExternalLink size={14} aria-hidden="true" />
                    </Button>
                </SettingsRow>
                <SettingsRow title="Sign out" description="Sign out of Cadence on this device.">
                    <Button variant="ghost" size="sm" className="min-h-11 gap-2" onClick={() => void completeSignOut()}>
                        <LogOut size={14} aria-hidden="true" />
                        Sign out
                    </Button>
                </SettingsRow>
            </SettingsSection>
        </div>
    );
}
