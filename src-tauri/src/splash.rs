//! Restores the main window's saved position and size before showing it.

use tauri::{LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};
use tauri_plugin_window_state::{StateFlags, WindowExt};

pub const DEFAULT: (f64, f64) = (1280.0, 800.0);
pub const MIN: (f64, f64) = (960.0, 600.0);

/// The window's outer rectangle in physical pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Rect {
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

/// Restores the saved window state and displays the full window immediately; `hidden` keeps it in the tray.
pub fn start(w: &WebviewWindow, hidden: bool) -> tauri::Result<()> {
    w.restore_state(StateFlags::all() - StateFlags::VISIBLE)?;
    let maximized = w.is_maximized()?;
    if maximized {
        w.unmaximize()?;
    }
    let scale = w.scale_factor()?;
    let (pos, size) = (w.outer_position()?, w.outer_size()?);
    let mut rect = Rect { x: pos.x, y: pos.y, w: size.width as i32, h: size.height as i32 };
    let monitor = w.current_monitor()?.or(w.primary_monitor()?);
    if f64::from(rect.w) < MIN.0 * scale || f64::from(rect.h) < MIN.1 * scale {
        let (width, height) = ((DEFAULT.0 * scale) as i32, (DEFAULT.1 * scale) as i32);
        rect = match &monitor {
            Some(m) => centered(area(m), width, height),
            None => Rect { w: width, h: height, ..rect },
        };
    }
    if maximized && let Some(m) = &monitor {
        rect = area(m);
    }
    w.set_size(PhysicalSize::new(rect.w as u32, rect.h as u32))?;
    w.set_position(PhysicalPosition::new(rect.x, rect.y))?;
    settle(w, maximized && !hidden);
    if !hidden {
        w.show()?;
        let _ = w.set_focus();
    }
    Ok(())
}

fn centered(on: Rect, w: i32, h: i32) -> Rect {
    Rect { x: on.x + (on.w - w) / 2, y: on.y + (on.h - h) / 2, w, h }
}

fn area(m: &tauri::Monitor) -> Rect {
    let a = m.work_area();
    Rect { x: a.position.x, y: a.position.y, w: a.size.width as i32, h: a.size.height as i32 }
}

fn settle(w: &WebviewWindow, maximized: bool) {
    if let Err(e) = w.set_min_size(Some(LogicalSize::new(MIN.0, MIN.1))) {
        log::warn!("main window: could not set the minimum size: {e}");
    }
    if maximized
        && let Err(e) = w.maximize()
    {
        log::warn!("main window: could not maximize: {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::{Rect, centered};

    #[test]
    fn centers_the_default_window_in_the_saved_area() {
        let saved = Rect { x: 320, y: 140, w: 1280, h: 800 };
        assert_eq!(centered(saved, 960, 600), Rect { x: 480, y: 240, w: 960, h: 600 });
    }
}
