#[cfg(windows)]
mod win32_ffi;

#[cfg(feature = "dhat")]
#[global_allocator]
static ALLOC: dhat::Alloc = dhat::Alloc;

#[cfg(desktop)]
use tauri::{
    menu::{MenuBuilder, SubmenuBuilder},
    AppHandle, Emitter, Manager, Runtime,
};

#[cfg(any(windows, test))]
use std::time::Duration;
#[cfg(windows)]
use std::time::Instant;

#[cfg(desktop)]
const MAIN_WINDOW_LABEL: &str = "main";
#[cfg(desktop)]
const QUICK_CAPTURE_COMMAND_EVENT: &str = "cadence://desktop-command";

#[cfg(desktop)]
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SingleInstancePayload {
    args: Vec<String>,
    cwd: String,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopCommandPayload {
    command: String,
    value: Option<String>,
}

#[cfg(desktop)]
fn focus_main_window<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(desktop)]
fn emit_desktop_command<R: Runtime>(app: &AppHandle<R>, command: &str, value: Option<&str>) {
    let _ = app.emit_to(
        MAIN_WINDOW_LABEL,
        QUICK_CAPTURE_COMMAND_EVENT,
        DesktopCommandPayload {
            command: command.to_string(),
            value: value.map(str::to_string),
        },
    );
}

fn launch_command(args: &[String]) -> Option<DesktopCommandPayload> {
    args.iter().find_map(|arg| {
        let (command, value) = match arg.as_str() {
            "--quick-capture" => ("open-quick-capture", Some("task")),
            "--schedule" => ("navigate-schedule", None),
            _ => return None,
        };
        Some(DesktopCommandPayload {
            command: command.into(),
            value: value.map(str::to_string),
        })
    })
}

#[derive(Default)]
struct PendingLaunch(std::sync::Mutex<Option<DesktopCommandPayload>>);

#[tauri::command]
fn take_launch_command(state: tauri::State<PendingLaunch>) -> Option<DesktopCommandPayload> {
    state.0.lock().ok()?.take()
}

// Resolves false when the person cancels; the webview gets no path or file access.
#[tauri::command]
async fn save_text_as(
    app: tauri::AppHandle,
    file_name: String,
    contents: String,
) -> Result<bool, String> {
    use tauri_plugin_dialog::DialogExt;
    let Some(path) = app
        .dialog()
        .file()
        .set_file_name(&file_name)
        .add_filter("Markdown", &["md"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    std::fs::write(path, contents).map_err(|e| e.to_string())?;
    Ok(true)
}

#[cfg(desktop)]
fn build_app_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<tauri::menu::Menu<R>> {
    let file_menu = SubmenuBuilder::new(app, "File")
        .text("file.quick_capture", "Quick Capture")
        .text("file.settings", "Settings")
        .text("file.sync_now", "Sync Now")
        .text("file.check_updates", "Check for Updates")
        .separator()
        .text("file.quit", "Quit Cadence")
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, "Edit")
        .undo()
        .redo()
        .separator()
        .cut()
        .copy()
        .paste()
        .select_all()
        .build()?;

    let view_menu = SubmenuBuilder::new(app, "View")
        .text("view.search", "Search")
        .text("view.command_palette", "Command Palette")
        .separator()
        .text("view.sync_inspector", "Sync Inspector")
        .separator()
        .text("view.zoom_in", "Increase Layout Scale")
        .text("view.zoom_out", "Decrease Layout Scale")
        .text("view.zoom_reset", "Reset Layout Scale")
        .build()?;

    let navigate_menu = SubmenuBuilder::new(app, "Navigate")
        .text("navigate.capture", "Capture")
        .text("navigate.schedule", "Schedule")
        .text("navigate.habits", "Routines")
        .text("navigate.weekly_review", "Weekly Review")
        .build()?;

    let window_menu = SubmenuBuilder::new(app, "Window")
        .text("window.focus", "Bring Cadence to Front")
        .text("window.quick_capture", "Focus Quick Capture")
        .build()?;

    let help_menu = SubmenuBuilder::new(app, "Help")
        .text("help.shortcuts", "Keyboard Shortcuts")
        .text("help.about", "About Cadence")
        .text("help.feedback", "Help & Feedback")
        .build()?;

    MenuBuilder::new(app)
        .items(&[
            &file_menu,
            &edit_menu,
            &view_menu,
            &navigate_menu,
            &window_menu,
            &help_menu,
        ])
        .build()
}

#[cfg(any(windows, test))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct StartupBackgroundHost {
    tray_installed_at_startup: bool,
}

#[cfg(any(windows, test))]
impl StartupBackgroundHost {
    fn from_startup_preference(enabled_at_startup: bool) -> Self {
        Self {
            tray_installed_at_startup: enabled_at_startup,
        }
    }

    fn should_hide_on_close(self) -> bool {
        self.tray_installed_at_startup
    }

    fn starts_hidden(self, first_run_of_version: bool, autostart_launched: bool) -> bool {
        !first_run_of_version && autostart_launched && self.tray_installed_at_startup
    }
}

#[cfg(windows)]
mod background {
    use super::{emit_desktop_command, focus_main_window, StartupBackgroundHost};
    use tauri::{
        menu::MenuBuilder,
        tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
        App,
    };
    use tauri_plugin_store::StoreExt;

    const PREFERENCES_STORE: &str = "cadence_desktop_preferences.dat";
    const TRAY_ID: &str = "main";
    pub const AUTOSTART_ARG: &str = "--autostart";
    const LAST_VERSION_KEY: &str = "last_launched_version";

    fn requested_at_startup(app: &App) -> bool {
        app.store(PREFERENCES_STORE)
            .ok()
            .and_then(|store| store.get("command_preferences"))
            .and_then(|prefs| prefs.get("backgroundDelivery")?.as_bool())
            .unwrap_or(false)
    }

    pub fn setup(app: &App) -> tauri::Result<StartupBackgroundHost> {
        if !requested_at_startup(app) {
            return Ok(StartupBackgroundHost::from_startup_preference(false));
        }

        let menu = MenuBuilder::new(app)
            .text("tray.open", "Open Cadence")
            .text("tray.capture", "Quick Capture")
            .separator()
            .text("tray.quit", "Quit Cadence")
            .build()?;

        let mut builder = TrayIconBuilder::with_id(TRAY_ID)
            .menu(&menu)
            .tooltip("Cadence")
            .show_menu_on_left_click(false)
            .on_menu_event(|app, event| match event.id().0.as_str() {
                "tray.open" => focus_main_window(app),
                "tray.capture" => emit_desktop_command(app, "open-quick-capture", Some("task")),
                "tray.quit" => app.exit(0),
                _ => {}
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    focus_main_window(tray.app_handle());
                }
            });

        if let Some(icon) = app.default_window_icon() {
            builder = builder.icon(icon.clone());
        }

        builder.build(app)?;
        Ok(StartupBackgroundHost::from_startup_preference(true))
    }

    pub fn starts_hidden(app: &App, host: StartupBackgroundHost) -> bool {
        let first_run_of_version = record_version(app);
        let autostart_launched = std::env::args().any(|arg| arg == AUTOSTART_ARG);
        host.starts_hidden(first_run_of_version, autostart_launched)
    }

    fn record_version(app: &App) -> bool {
        let Ok(store) = app.store(PREFERENCES_STORE) else {
            return true;
        };
        let version = app.package_info().version.to_string();
        if store
            .get(LAST_VERSION_KEY)
            .is_some_and(|v| v.as_str() == Some(version.as_str()))
        {
            return false;
        }
        store.set(LAST_VERSION_KEY, version);
        let _ = store.save();
        true
    }
}

fn store_path(app: &tauri::AppHandle, name: &str) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    if name.is_empty() || name.contains(['/', '\\', '.']) {
        return Err("invalid store name".into());
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(dir.join(format!("{name}.dat")))
}

fn is_valid_json(path: &std::path::Path) -> bool {
    std::fs::read(path).is_ok_and(|b| serde_json::from_slice::<serde_json::Value>(&b).is_ok())
}

// Call before a store loads: the plugin rewrites the file in place, so a crash mid-write can corrupt it.
#[tauri::command]
fn store_restore_if_corrupt(app: tauri::AppHandle, name: String) -> Result<bool, String> {
    restore_if_corrupt(&store_path(&app, &name)?).map_err(|e| e.to_string())
}

fn restore_if_corrupt(path: &std::path::Path) -> std::io::Result<bool> {
    let bak = path.with_extension("dat.bak");
    if !path.exists() || is_valid_json(path) || !is_valid_json(&bak) {
        return Ok(false);
    }
    std::fs::copy(&bak, path)?;
    Ok(true)
}

#[tauri::command]
fn store_snapshot(app: tauri::AppHandle, name: String) -> Result<(), String> {
    snapshot(&store_path(&app, &name)?).map_err(|e| e.to_string())
}

fn snapshot(path: &std::path::Path) -> std::io::Result<()> {
    if !is_valid_json(path) {
        return Ok(());
    }
    let tmp = path.with_extension("dat.tmp");
    std::fs::copy(path, &tmp)?;
    std::fs::rename(&tmp, path.with_extension("dat.bak"))
}

#[cfg(desktop)]
const MENU_COMMANDS: &[(&str, &str, Option<&str>)] = &[
    ("file.quick_capture", "open-quick-capture", Some("task")),
    ("window.quick_capture", "open-quick-capture", Some("task")),
    ("file.settings", "show-settings", Some("account")),
    ("file.sync_now", "sync-now", None),
    ("file.check_updates", "show-settings", Some("privacy")),
    ("view.search", "show-search", None),
    ("view.command_palette", "show-command-palette", None),
    ("view.sync_inspector", "show-sync-inspector", None),
    ("view.zoom_in", "layout-scale-increase", None),
    ("view.zoom_out", "layout-scale-decrease", None),
    ("view.zoom_reset", "layout-scale-reset", None),
    ("navigate.capture", "navigate-capture", None),
    ("navigate.schedule", "navigate-schedule", None),
    ("navigate.habits", "navigate-habits", None),
    ("navigate.weekly_review", "navigate-weekly-review", None),
    ("help.shortcuts", "show-shortcuts", None),
    ("help.about", "show-settings", Some("about")),
    ("help.feedback", "show-settings", Some("about")),
];

#[cfg(any(windows, test))]
const UNUSED_AFTER: Duration = Duration::from_secs(60);
#[cfg(any(windows, test))]
const PAUSED_AFTER: Duration = Duration::from_millis(1500);
// The opening scene animates every frame, so nothing is trimmed under it.
#[cfg(windows)]
const OPENING: Duration = Duration::from_secs(20);

#[cfg(any(windows, test))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Trim {
    Helpers,
    Everything,
}

// `unused_for`: time since the last input while a Cadence window had focus.
#[cfg(any(windows, test))]
fn due_trim(
    focused: bool,
    unused_for: Duration,
    trimmed_since_use: bool,
    since_full: Duration,
) -> Option<Trim> {
    if unused_for >= UNUSED_AFTER && since_full >= UNUSED_AFTER {
        Some(Trim::Everything)
    } else if focused && unused_for >= PAUSED_AFTER && !trimmed_since_use {
        Some(Trim::Helpers)
    } else {
        None
    }
}

#[cfg(windows)]
fn any_window_focused<R: Runtime>(app: &AppHandle<R>) -> bool {
    app.webview_windows()
        .values()
        .any(|w| w.is_focused().unwrap_or(false))
}

#[cfg(windows)]
fn trim_when_quiet<R: Runtime>(app: AppHandle<R>) {
    std::thread::spawn(move || {
        std::thread::sleep(OPENING);
        let started = Instant::now();
        let (mut last_used, mut last_trim, mut last_full) = (started, started, started);
        loop {
            std::thread::sleep(PAUSED_AFTER / 3);
            let focused = any_window_focused(&app);
            if focused {
                let input = Instant::now().checked_sub(win32_ffi::trim::since_last_input());
                last_used = last_used.max(input.unwrap_or(started));
            }
            let Some(trim) = due_trim(
                focused,
                last_used.elapsed(),
                last_trim >= last_used,
                last_full.elapsed(),
            ) else {
                continue;
            };
            last_trim = Instant::now();
            if trim == Trim::Everything {
                last_full = last_trim;
            }
            if let Some(main) = app.get_webview_window(MAIN_WINDOW_LABEL) {
                win32_ffi::trim::run(&main, trim);
                if trim == Trim::Helpers {
                    // Maps back what the next frame needs now, so the next click does not wait for it.
                    emit_desktop_command(&app, "draw-frame", None);
                }
            }
        }
    });
}

fn on_window_event<R: Runtime>(window: &tauri::Window<R>, event: &tauri::WindowEvent) {
    #[cfg(windows)]
    if let tauri::WindowEvent::Focused(focused) = event {
        let app = window.app_handle();
        let any_focused = *focused || any_window_focused(app);
        if let Some(main) = app.get_webview_window(MAIN_WINDOW_LABEL) {
            win32_ffi::efficiency::set(&main, !any_focused);
        }
    }
    #[cfg(windows)]
    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
        if window.label() == MAIN_WINDOW_LABEL
            && window
                .app_handle()
                .try_state::<StartupBackgroundHost>()
                .is_some_and(|host| host.should_hide_on_close())
        {
            api.prevent_close();
            let _ = window.hide();
        }
    }
    #[cfg(not(windows))]
    let _ = (window, event);
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    app.handle().plugin(
        tauri_plugin_log::Builder::default()
            .level(if cfg!(debug_assertions) {
                log::LevelFilter::Info
            } else {
                log::LevelFilter::Warn
            })
            .build(),
    )?;

    #[cfg(windows)]
    let background_host = {
        let host = background::setup(app)?;
        app.manage(host);
        host
    };

    #[cfg(windows)]
    if let Err(error) = win32_ffi::jump_list::install() {
        log::warn!("jump list: {error}");
    }

    #[cfg(windows)]
    trim_when_quiet(app.handle().clone());

    #[cfg(windows)]
    let show_main = !background::starts_hidden(app, background_host);
    #[cfg(not(windows))]
    let show_main = true;
    if show_main {
        if let Some(main) = app.get_webview_window(MAIN_WINDOW_LABEL) {
            main.show()?;
        }
    }

    #[cfg(desktop)]
    {
        app.handle()
            .plugin(tauri_plugin_global_shortcut::Builder::new().build())?;

        let menu = build_app_menu(app.handle())?;
        app.set_menu(menu)?;

        app.on_menu_event(|app_handle, event| match event.id().0.as_str() {
            "file.quit" => app_handle.exit(0),
            "window.focus" => focus_main_window(app_handle),
            id => {
                if let Some(&(_, command, value)) =
                    MENU_COMMANDS.iter().find(|(item, ..)| *item == id)
                {
                    focus_main_window(app_handle);
                    emit_desktop_command(app_handle, command, value);
                }
            }
        });

        app.handle()
            .plugin(tauri_plugin_updater::Builder::new().build())?;
    }

    Ok(())
}

// On NVIDIA and WSLg GPUs, WebKitGTK stutters when it shares GPU buffers (tauri-apps/tauri#9394) and freezes the page
// while it paints on the GPU. `WEBKIT_DISABLE_DMABUF_RENDERER` is no cure: it turns compositing off, so every moving
// pixel repaints the window. WebKit reads these once, before the webview or any thread starts.
#[cfg(target_os = "linux")]
fn paint_on_cpu_for_affected_gpus() {
    let affected = ["/proc/driver/nvidia", "/dev/dxg"]
        .iter()
        .any(|path| std::path::Path::new(path).exists());
    if !affected {
        return;
    }
    for name in [
        "WEBKIT_DMABUF_RENDERER_FORCE_SHM",
        "WEBKIT_SKIA_ENABLE_CPU_RENDERING",
    ] {
        if std::env::var_os(name).is_none() {
            std::env::set_var(name, "1");
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    paint_on_cpu_for_affected_gpus();

    // Tauri exits via process::exit, so the profiler is dropped on RunEvent::Exit to write dhat-heap.json.
    #[cfg(feature = "dhat")]
    let mut profiler = Some(dhat::Profiler::new_heap());

    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let command = launch_command(&argv);
            let _ = app.emit("single-instance", SingleInstancePayload { args: argv, cwd });
            match command {
                Some(command) if command.command == "open-quick-capture" => {
                    emit_desktop_command(app, &command.command, command.value.as_deref());
                }
                Some(command) => {
                    focus_main_window(app);
                    emit_desktop_command(app, &command.command, command.value.as_deref());
                }
                None => focus_main_window(app),
            }
        }))
        .plugin(tauri_plugin_keyring::init())
        .plugin(tauri_plugin_oauth::init())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .with_denylist(&["quick-capture"])
                .build(),
        );

    #[cfg(windows)]
    let builder = builder.plugin(
        tauri_plugin_autostart::Builder::new()
            .arg(background::AUTOSTART_ARG)
            .build(),
    );

    builder
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(PendingLaunch(std::sync::Mutex::new(launch_command(
            &std::env::args().collect::<Vec<_>>(),
        ))))
        .invoke_handler(tauri::generate_handler![
            take_launch_command,
            save_text_as,
            store_restore_if_corrupt,
            store_snapshot
        ])
        .on_window_event(on_window_event)
        .setup(setup)
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(move |_app, _event| {
            #[cfg(feature = "dhat")]
            if matches!(_event, tauri::RunEvent::Exit) {
                profiler.take();
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{
        due_trim, launch_command, restore_if_corrupt, snapshot, StartupBackgroundHost, Trim,
        PAUSED_AFTER, UNUSED_AFTER,
    };
    use std::time::Duration;

    #[test]
    fn a_torn_store_comes_back_from_its_last_good_copy() {
        let dir = std::env::temp_dir().join(format!("cadence-store-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("cadence_wal.dat");
        let read = || std::fs::read_to_string(&path).unwrap();

        std::fs::write(&path, r#"{"ops":[1]}"#).unwrap();
        snapshot(&path).unwrap();
        assert!(
            !restore_if_corrupt(&path).unwrap(),
            "a valid file is left alone"
        );

        std::fs::write(&path, r#"{"ops":[1,"#).unwrap();
        snapshot(&path).unwrap();
        assert!(restore_if_corrupt(&path).unwrap());
        assert_eq!(read(), r#"{"ops":[1]}"#);

        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn launch_flags_are_allowlisted() {
        let args = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let quick = launch_command(&args(&["cadence.exe", "--quick-capture"])).unwrap();
        assert_eq!(
            (quick.command.as_str(), quick.value.as_deref()),
            ("open-quick-capture", Some("task"))
        );
        let schedule = launch_command(&args(&["cadence.exe", "--schedule"])).unwrap();
        assert_eq!(schedule.command, "navigate-schedule");
        assert!(launch_command(&args(&["cadence.exe", "--sync-now", "--autostart"])).is_none());
        assert!(launch_command(&args(&["cadence.exe", "cadence://navigate-schedule"])).is_none());
    }

    #[test]
    fn a_pause_trims_the_helpers_once_and_only_in_the_focused_app() {
        let long_ago = UNUSED_AFTER * 9;
        let almost = PAUSED_AFTER - Duration::from_millis(1);
        assert_eq!(due_trim(true, almost, false, long_ago), None);
        assert_eq!(
            due_trim(true, PAUSED_AFTER, false, long_ago),
            Some(Trim::Helpers)
        );
        assert_eq!(due_trim(true, PAUSED_AFTER, true, long_ago), None);
        assert_eq!(due_trim(false, PAUSED_AFTER, false, long_ago), None);
    }

    #[test]
    fn everything_is_trimmed_once_a_minute_after_a_minute_without_use() {
        let almost = UNUSED_AFTER - Duration::from_millis(1);
        for focused in [true, false] {
            assert_eq!(due_trim(focused, almost, true, UNUSED_AFTER), None);
            assert_eq!(due_trim(focused, UNUSED_AFTER, true, almost), None);
            assert_eq!(
                due_trim(focused, UNUSED_AFTER, true, UNUSED_AFTER),
                Some(Trim::Everything)
            );
        }
    }

    #[test]
    fn startup_background_host_locks_tray_behavior_at_launch() {
        let disabled = StartupBackgroundHost::from_startup_preference(false);
        assert!(!disabled.should_hide_on_close());
        assert!(!disabled.starts_hidden(false, true));

        let enabled = StartupBackgroundHost::from_startup_preference(true);
        assert!(enabled.should_hide_on_close());
        assert!(enabled.starts_hidden(false, true));
        assert!(!enabled.starts_hidden(true, true));
        assert!(!enabled.starts_hidden(false, false));
    }
}
