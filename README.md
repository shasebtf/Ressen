<div align="center">Ressen a fork of RoAlt designed to fix some of RoAlt’s issues. This project has nothing to do with RoAlt and is not RoAlt itself</div>

<br>

[**⬇ Download**](https://github.com/inspectsoftware/Ressen/releases/latest) &nbsp;·&nbsp;

## 📥 Install

1. Download **`Ressen-Setup-<version>.exe`** from the [latest release](https://github.com/inspectsoftware/Ressen/releases/latest).
2. Run it. No admin rights needed; it installs to `%LOCALAPPDATA%\Programs\Ressen`.
3. Start Ressen from the Start menu or the desktop icon.

| Requirement | |
|---|---|
| Windows | 10 (1809 or later) or 11, x64 |
| WebView2 Runtime | Built into Windows 11. Setup offers to download it when missing. |
| Roblox | Installed normally (Russen can install or update it for you) |

> [!NOTE]
> The installer isn't code-signed yet, so Windows SmartScreen shows a warning on first run.
> Click **More info → Run anyway** to install.
>
> *(Optional)* To verify the download against `SHA256SUMS.txt` on the release page:
>
> ```powershell
> Get-FileHash .\Ressen-Setup-<version>.exe -Algorithm SHA256
> ```

Your accounts and settings live in `%LOCALAPPDATA%\Ressen`. Uninstalling asks whether to keep them
(a silent uninstall, like winget's, always keeps them). If you moved the data folder in Settings, the
uninstaller leaves that folder alone: delete it yourself.

<br>

## ⚖️ License

[MIT](LICENSE). The license covers the code, not the Ressen name or logo; see [NOTICE](NOTICE.md) before you fork or reuse it.

<br>

## 📜 Disclaimer

Russen is an independent project, not affiliated with or endorsed by Roblox Corporation. Use it only
with accounts you own. Roblox doesn't officially support running several clients at once and may
change how its client behaves at any time.
