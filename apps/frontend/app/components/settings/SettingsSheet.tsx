import { useEffect, useRef } from "react";
import { Info, type LucideIcon } from "lucide-react";
import { useAuthState } from "../../hooks/auth/use-auth-state";
import { useUtilityNavigation } from "../../hooks/ui/use-utility-navigation";
import { useShellMode } from "../../hooks/ui/use-shell-mode";
import { flushAllPendingSettingsMutations, useMyPicture, useSettings } from "../../hooks/core/use-settings";
import { UtilitySheet } from "../shared/UtilitySheet";
import { NAV_GROUP, NAV_GROUP_LABEL, NavigationRow } from "../layout/NavigationRow";
import { SETTINGS_CATEGORIES, settingsTab } from "./settings-categories";
import { LazySettingsContent } from "./LazySettingsContent";
import { SignOutButton } from "./SignOutButton";
import { AvatarFace } from "../sharing/AvatarFace";

interface MenuGroup {
    label: string;
    items: Array<{ id: string; label: string; icon: LucideIcon }>;
}

function menuGroups(isPhone: boolean): MenuGroup[] {
    const groups: MenuGroup[] = [];
    for (const item of SETTINGS_CATEGORIES) {
        if (item.isHeader) groups.push({ label: item.label, items: [] });
        else if (
            item.id &&
            item.icon &&
            item.id !== "account" &&
            item.id !== "about" &&
            !(isPhone && item.id === "shortcuts")
        ) {
            groups.at(-1)?.items.push({ id: item.id, label: item.label, icon: item.icon });
        }
    }
    return groups.filter((group) => group.items.length > 0);
}

function shownName(saved: ReturnType<typeof useSettings>["data"], account: { name?: string | null } | undefined) {
    return saved?.profile?.name?.trim() || account?.name || "";
}

function AccountRow({
    user,
    displayName,
    picture,
    onClick,
}: {
    user: NonNullable<ReturnType<typeof useAuthState>["session"]>["user"] | undefined;
    displayName: string;
    picture: ReturnType<typeof useMyPicture>;
    onClick: () => void;
}) {
    return (
        <div className={NAV_GROUP}>
            <NavigationRow
                leading={<AvatarFace person={user && { name: displayName || null, image: picture }} size={32} />}
                onClick={onClick}
            >
                {user ? (
                    <span className="flex min-w-0 items-baseline gap-1.5">
                        <span className="truncate font-medium">{displayName || user.email}</span>
                        <span className="shrink-0 text-xs tabular-nums text-twilight-text-soft">
                            #{user.id.slice(0, 4)}
                        </span>
                    </span>
                ) : null}
                <span className="block truncate text-xs text-twilight-text-soft">Profile & Security</span>
            </NavigationRow>
        </div>
    );
}

export function SettingsSheet() {
    const { settings: rawTab, openSettings, close } = useUtilityNavigation();
    const settings = settingsTab(rawTab);
    const { session } = useAuthState();
    const { data: userSettings } = useSettings();
    const shell = useShellMode();
    const user = session?.user;
    const picture = useMyPicture();
    const displayName = shownName(userSettings, user);
    const lastTab = useRef(settings ?? "menu");
    useEffect(() => {
        if (settings) lastTab.current = settings;
    }, [settings]);
    const activeTab = settings ?? lastTab.current;
    const category = SETTINGS_CATEGORIES.find((item) => item.id === activeTab);
    const navigateTo = (tab: string) => {
        void flushAllPendingSettingsMutations();
        openSettings(tab);
    };
    const handleClose = () => {
        void flushAllPendingSettingsMutations();
        close();
    };

    return (
        <UtilitySheet
            open={settings !== null}
            title={category?.label ?? "Settings"}
            onClose={handleClose}
            onBack={category ? () => navigateTo("menu") : undefined}
        >
            {category?.id ? (
                <div className="mobile-settings-content">
                    <LazySettingsContent activeTab={category.id} />
                </div>
            ) : (
                <>
                    <AccountRow
                        user={user}
                        displayName={displayName}
                        picture={picture}
                        onClick={() => navigateTo("account")}
                    />
                    {menuGroups(shell.isPhone).map((group) => (
                        <section key={group.label} className="space-y-1.5">
                            <h3 className={NAV_GROUP_LABEL}>{group.label}</h3>
                            <nav aria-label={group.label} className={NAV_GROUP}>
                                {group.items.map((item) => (
                                    <NavigationRow key={item.id} icon={item.icon} onClick={() => navigateTo(item.id)}>
                                        {item.label}
                                    </NavigationRow>
                                ))}
                            </nav>
                        </section>
                    ))}
                    <div className={NAV_GROUP}>
                        <NavigationRow icon={Info} onClick={() => navigateTo("about")}>
                            About Cadence
                        </NavigationRow>
                    </div>
                    <SignOutButton />
                </>
            )}
        </UtilitySheet>
    );
}
