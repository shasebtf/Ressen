<div align="center">Ressen is an independent fork of RoALT, originally created by inspectsoftware and licensed under the MIT License. It has its own name, branding and direction. Ressen is not RoALT, and is not affiliated with, sponsored by, or endorsed by inspectsoftware or the RoALT project.</div>

<br>

## How to Install

1. Download **`Ressen-Installer-<version>.exe`** from the [latest release](https://github.com/shasebtf/Ressen/releases/latest).
2. Run it then it will install to `%LOCALAPPDATA%\Programs\Ressen`.
3. You can open Ressen from the Start menu or the desktop icon.

| Requirement | |
|---|---|
| Windows | 10 (1809 or later) or 11, x64 |
| WebView2 Runtime | Built into Windows 11. Setup offers to download it when missing. |
| Roblox | Installed normally (Russen can install or update it for you) |

> [!NOTE]
> The installer isn't code-signed yet, so Windows SmartScreen shows a warning on first run.
> Click **More info → Run anyway** to install.

Your accounts and settings live in `%LOCALAPPDATA%\Ressen`. Uninstalling asks whether to keep them
(a silent uninstall, like winget's, always keeps them). If you moved the data folder in Settings, the
uninstaller leaves that folder alone: delete it yourself.

<br>

## License

[MIT](LICENSE). The license covers the code, not the Ressen name or logo.

<br>

## For Developers

If you want to build Ressen yourself.
1. Fork the repository
2. In your repository go to the **Actions** tab and choose **Build Installer** or **Build Portable** depending on your needs
3. Click **Run workflow**. This will build the project and create an artifact called `Ressen-Installer-<version>.exe` or `Ressen-Portable-<version>.zip`.
4. Download the artifact at the bottom of the workflow page.

This is the same as the official release, but you can modify the code and build your own version.
You can also build it locally using Visual Studio.


> [!NOTE]
> Make sure to change the name and branding if you plan to distribute it,
> as the MIT license does not cover the Ressen name or logo.

<br>

## Disclaimer

Russen is an independent project, not affiliated with or endorsed by Roblox Corporation. Use it only
with accounts you own. Roblox doesn't officially support running several clients at once and may
change how its client behaves at any time.
