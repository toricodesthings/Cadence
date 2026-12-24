pub mod efficiency {
    use tauri::{Runtime, WebviewWindow};
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
    };
    use windows_core::Interface;
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcess, ProcessPowerThrottling, SetProcessInformation,
        PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        PROCESS_POWER_THROTTLING_STATE,
    };

    pub fn set<R: Runtime>(window: &WebviewWindow<R>, on: bool) {
        let state = PROCESS_POWER_THROTTLING_STATE {
            Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
            ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
            StateMask: if on {
                PROCESS_POWER_THROTTLING_EXECUTION_SPEED
            } else {
                0
            },
        };
        // SAFETY: `state` is a valid, stack-allocated `PROCESS_POWER_THROTTLING_STATE` with exact
        // byte size passed for the current process pseudo-handle.
        unsafe {
            SetProcessInformation(
                GetCurrentProcess(),
                ProcessPowerThrottling,
                &state as *const _ as *const _,
                std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
            );
        }
        // SAFETY: `with_webview` runs on the WebView2 UI thread with a live controller handle.
        let _ = window.with_webview(move |webview| unsafe {
            if let Ok(core) = webview.controller().CoreWebView2() {
                if let Ok(core) = core.cast::<ICoreWebView2_19>() {
                    let _ = core.SetMemoryUsageTargetLevel(if on {
                        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                    } else {
                        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                    });
                }
            }
        });
    }
}

pub mod trim {
    use tauri::{Runtime, WebviewWindow};
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Environment8, ICoreWebView2_2,
    };
    use windows_core::Interface;
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::ProcessStatus::EmptyWorkingSet;
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcessId, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SET_QUOTA,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

    pub fn since_last_input() -> std::time::Duration {
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        // SAFETY: `info` is a valid `LASTINPUTINFO` whose `cbSize` is set, as the call requires.
        let millis = unsafe {
            if GetLastInputInfo(&mut info) == 0 {
                return std::time::Duration::ZERO;
            }
            GetTickCount().wrapping_sub(info.dwTime)
        };
        std::time::Duration::from_millis(millis.into())
    }

    // Hands the physical pages of the shell and every WebView2 process back to Windows. Nothing is lost:
    // a page is mapped back in on its next use.
    pub fn run<R: Runtime>(window: &WebviewWindow<R>) {
        let _ = window.with_webview(|webview| {
            // SAFETY: `with_webview` runs on the WebView2 UI thread with a live controller handle.
            let children = unsafe { webview2_pids(&webview.controller()) }.unwrap_or_default();
            // SAFETY: Takes no arguments and cannot fail.
            let shell = unsafe { GetCurrentProcessId() };
            children.into_iter().chain([shell]).for_each(empty);
        });
    }

    // SAFETY: Caller must be on the WebView2 UI thread.
    unsafe fn webview2_pids(
        controller: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Controller,
    ) -> windows_core::Result<Vec<u32>> {
        let environment = controller
            .CoreWebView2()?
            .cast::<ICoreWebView2_2>()?
            .Environment()?;
        let processes = environment
            .cast::<ICoreWebView2Environment8>()?
            .GetProcessInfos()?;
        let mut count = 0;
        processes.Count(&mut count)?;
        (0..count)
            .map(|index| {
                let mut pid = 0;
                processes.GetValueAtIndex(index)?.ProcessId(&mut pid)?;
                Ok(pid as u32)
            })
            .collect()
    }

    fn empty(pid: u32) {
        // SAFETY: The handle is checked for null, used only here and closed once.
        unsafe {
            let process = OpenProcess(
                PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION,
                0,
                pid,
            );
            if !process.is_null() {
                EmptyWorkingSet(process);
                CloseHandle(process);
            }
        }
    }
}

pub mod jump_list {
    use windows::core::{Interface, Result, HSTRING, PCWSTR};
    use windows::Win32::Storage::EnhancedStorage::PKEY_Title;
    use windows::Win32::System::Com::StructuredStorage::{
        PROPVARIANT, PROPVARIANT_0, PROPVARIANT_0_0, PROPVARIANT_0_0_0,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::System::Variant::VT_LPWSTR;
    use windows::Win32::UI::Shell::Common::{IObjectArray, IObjectCollection};
    use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
    use windows::Win32::UI::Shell::{
        DestinationList, EnumerableObjectCollection, ICustomDestinationList, IShellLinkW,
        SHStrDupW, ShellLink,
    };

    const TASKS: [(&str, &str); 2] = [
        ("Quick Capture", "--quick-capture"),
        ("Open Schedule", "--schedule"),
    ];

    // SAFETY: Caller must have initialized COM on the current thread before creating Shell COM objects.
    unsafe fn task(exe: &HSTRING, title: &str, arg: &str) -> Result<IShellLinkW> {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        link.SetPath(exe)?;
        link.SetArguments(&HSTRING::from(arg))?;
        link.SetIconLocation(exe, 0)?;
        // Jump List titles must be VT_LPWSTR; PropVariantClear (Drop) frees the string.
        let title = PROPVARIANT {
            Anonymous: PROPVARIANT_0 {
                Anonymous: std::mem::ManuallyDrop::new(PROPVARIANT_0_0 {
                    vt: VT_LPWSTR,
                    Anonymous: PROPVARIANT_0_0_0 {
                        pwszVal: SHStrDupW(PCWSTR(HSTRING::from(title).as_ptr()))?,
                    },
                    ..Default::default()
                }),
            },
        };
        let store: IPropertyStore = link.cast()?;
        store.SetValue(&PKEY_Title, &title)?;
        store.Commit()?;
        Ok(link)
    }

    pub fn install() -> Result<()> {
        // SAFETY: Initializes STA COM on this thread before creating and committing Shell COM objects.
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let exe = HSTRING::from(std::env::current_exe().unwrap_or_default().as_os_str());
            let list: ICustomDestinationList =
                CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER)?;
            let mut slots = 0u32;
            let _removed: IObjectArray = list.BeginList(&mut slots)?;
            let tasks: IObjectCollection =
                CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;
            for (title, arg) in TASKS {
                tasks.AddObject(&task(&exe, title, arg)?)?;
            }
            list.AddUserTasks(&tasks.cast::<IObjectArray>()?)?;
            list.CommitList()
        }
    }
}
