use std::time::Duration;

use tauri::{AppHandle, Manager};
use windows::Win32::System::Registry::{
    HKEY_CURRENT_USER, REG_SZ, RegDeleteKeyValueW, RegSetKeyValueW,
};
use windows::core::HSTRING;

use crate::App;
use crate::error::{AppError, Result};
use crate::model::{BulkRequest, SameServer, Settings};

const RUN_ONCE_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\RunOnce";
const RUN_ONCE_VALUE: &str = "RessenSystemRestart";
const AUTO_RESTART_AT_KEY: &str = "auto_restart_at";
pub const STARTUP_ARG: &str = "--ressen-system-restarted";

fn restart_interval_seconds(hours: u32, minutes: u32) -> Result<u64> {
    if minutes > 59 {
        return Err(AppError::Invalid(tr!(
            "Restart interval minutes must be between 0 and 59."
        )));
    }
    let seconds = u64::from(hours) * 3600 + u64::from(minutes) * 60;
    if seconds < 60 {
        return Err(AppError::Invalid(tr!(
            "The restart interval must be at least one minute."
        )));
    }
    Ok(seconds)
}

fn run_once(enabled: bool) -> Result<()> {
    let key = HSTRING::from(RUN_ONCE_KEY);
    let name = HSTRING::from(RUN_ONCE_VALUE);
    if enabled {
        let exe = std::env::current_exe()?;
        let command = format!("\"{}\" {STARTUP_ARG}", exe.display());
        let data: Vec<u16> = command.encode_utf16().chain([0]).collect();
        // SAFETY: The strings and NUL-terminated command remain live for the call.
        unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                &key,
                windows::core::PCWSTR(name.as_ptr()),
                REG_SZ.0,
                Some(data.as_ptr().cast()),
                (data.len() * 2) as u32,
            )
        }
        .ok()
        .map_err(|e| {
            AppError::Internal(format!(
                "could not register Ressen to start after Windows restarts: {e}"
            ))
        })
    } else {
        // SAFETY: `key` and `name` are live NUL-terminated strings. Missing values are already off.
        let status = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, &key, &name) };
        if status.0 == 0 || status.0 == 2 {
            Ok(())
        } else {
            Err(AppError::Internal(format!(
                "could not remove Ressen's restart startup entry: {}",
                status.0
            )))
        }
    }
}

/// Installs or removes the Windows restart timer and the one-time launch after sign-in.
pub fn configure(app: &AppHandle, settings: &Settings) -> Result<()> {
    let state = app.state::<App>();
    let previous = state.db.setting_value(AUTO_RESTART_AT_KEY)?;
    if settings.auto_restart_system {
        let seconds =
            restart_interval_seconds(settings.auto_restart_hours, settings.auto_restart_minutes)?;
        if !(1..=60).contains(&settings.auto_restart_play_delay_s) {
            return Err(AppError::Invalid(tr!(
                "The close grace must be between 1 and 60 seconds."
            )));
        }
        if state
            .shutdown
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .is_some()
        {
            return Err(AppError::Invalid(tr!(
                "Windows wouldn't schedule the shutdown: {text}",
                text = "another Ressen shutdown is already scheduled."
            )));
        }
        if previous.is_some() {
            let (code, text) = crate::commands::shutdown_exe(&["/a"])?;
            if code != 0 && code != 1116 {
                return Err(AppError::Invalid(tr!(
                    "Windows wouldn't call off the shutdown: {text}",
                    text = text
                )));
            }
        }
        run_once(true)?;
        let (code, text) = crate::commands::shutdown_exe(&["/r", "/t", &seconds.to_string()])?;
        if code != 0 {
            if previous.is_none()
                && let Err(e) = run_once(false)
            {
                log::warn!(
                    "could not remove the restart startup entry after Windows refused the restart: {e}"
                );
            }
            return Err(AppError::Invalid(tr!(
                "Windows wouldn't schedule the shutdown: {text}",
                text = text
            )));
        }
        let deadline = crate::commands::now_ms() + seconds as i64 * 1000;
        if let Err(e) = state
            .db
            .set_setting_value(AUTO_RESTART_AT_KEY, Some(&deadline.to_string()))
        {
            let _ = crate::commands::shutdown_exe(&["/a"]);
            if let Err(cleanup) = run_once(false) {
                log::warn!(
                    "could not remove the restart startup entry after a storage error: {cleanup}"
                );
            }
            return Err(e);
        }
        log::info!("Windows restart scheduled in {seconds} s");
    } else {
        if previous.is_some() {
            let (code, text) = crate::commands::shutdown_exe(&["/a"])?;
            if code != 0 && code != 1116 {
                return Err(AppError::Invalid(tr!(
                    "Windows wouldn't call off the shutdown: {text}",
                    text = text
                )));
            }
        }
        run_once(false)?;
        state.db.set_setting_value(AUTO_RESTART_AT_KEY, None)?;
    }
    Ok(())
}

/// A RunOnce invocation can be forwarded to an already-running instance by the single-instance plugin.
pub fn start_from_existing(app: &AppHandle) {
    let state = app.state::<App>();
    match state.db.settings() {
        Ok(settings) => {
            *state
                .system_restart_play_at
                .lock()
                .unwrap_or_else(|e| e.into_inner()) =
                play_deadline(&settings, tokio::time::Instant::now(), true);
        }
        Err(e) => log::error!("could not read restart launch settings: {e}"),
    }
    play_after_boot(app);
}

/// Called at start and when the master-password vault is unlocked. Never bypasses a locked vault.
pub fn play_after_boot(app: &AppHandle) {
    let state = app.state::<App>();
    if state.vault.is_locked() {
        return;
    }
    let Some(deadline) = state
        .system_restart_play_at
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .take()
    else {
        return;
    };
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep_until(deadline).await;
        let state = handle.state::<App>();
        if state.vault.is_locked() {
            *state
                .system_restart_play_at
                .lock()
                .unwrap_or_else(|e| e.into_inner()) = Some(tokio::time::Instant::now());
            return;
        }
        let settings = match state.db.settings() {
            Ok(settings) => settings,
            Err(e) => {
                log::error!("could not read restart launch settings: {e}");
                return;
            }
        };
        if !settings.auto_restart_system || !settings.auto_restart_play_after_boot {
            return;
        }
        let Some(target) = settings.auto_restart_target else {
            log::warn!("post-restart launch skipped: no game or server target is configured");
            return;
        };
        let account_ids = settings.auto_restart_account_ids;
        let existing = match state.db.accounts() {
            Ok(accounts) => accounts
                .into_iter()
                .map(|account| account.id)
                .collect::<Vec<_>>(),
            Err(e) => {
                log::error!("could not read restart launch accounts: {e}");
                return;
            }
        };
        let account_ids = account_ids
            .into_iter()
            .filter(|id| existing.contains(id))
            .collect::<Vec<_>>();
        if account_ids.is_empty() {
            log::warn!("post-restart launch skipped: no selected accounts remain");
            return;
        }
        let delay_ms = settings.launch_delay_ms;
        let request = BulkRequest {
            account_ids,
            target,
            delay_ms,
            same_server: SameServer::Off,
            fps_cap: None,
        };
        if let Err(e) = crate::launcher::bulk::start(handle.clone(), request) {
            log::error!("post-restart launch could not start: {e}");
            crate::commands::notice(&handle, true, e.message());
        }
    });
}

pub fn play_deadline(
    settings: &Settings,
    started_at: tokio::time::Instant,
    startup: bool,
) -> Option<tokio::time::Instant> {
    (startup && settings.auto_restart_system && settings.auto_restart_play_after_boot)
        .then(|| started_at + Duration::from_secs(u64::from(settings.auto_restart_play_delay_s)))
}

#[cfg(test)]
mod tests {
    use super::restart_interval_seconds;

    #[test]
    fn system_restart_interval_accepts_days_hours_and_minutes() {
        assert_eq!(restart_interval_seconds(8, 0).unwrap(), 8 * 60 * 60);
        assert_eq!(
            restart_interval_seconds(44, 30).unwrap(),
            24 * 60 * 60 + 20 * 60 * 60 + 30 * 60
        );
        assert_eq!(restart_interval_seconds(0, 1).unwrap(), 60);
        assert!(restart_interval_seconds(0, 0).is_err());
        assert!(restart_interval_seconds(1, 60).is_err());
    }
}
