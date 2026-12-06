import os
import shlex
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import List


@dataclass
class InstalledBrowser:
    name: str
    command: str
    desktop_id: str


KNOWN_BROWSER_BINARIES = [
    ("Firefox", "firefox"),
    ("Firefox ESR", "firefox-esr"),
    ("Chromium", "chromium"),
    ("Google Chrome", "google-chrome"),
    ("Brave Browser", "brave-browser"),
    ("Vivaldi", "vivaldi"),
    ("LibreWolf", "librewolf"),
    ("Falkon", "falkon"),
    ("GNOME Web (Epiphany)", "epiphany"),
    ("Midori", "midori"),
    ("Opera", "opera"),
]


def _parse_desktop_file(path: Path) -> InstalledBrowser | None:
    try:
        text = path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return None

    in_entry = False
    name = ""
    exec_cmd = ""
    categories = ""
    no_display = False

    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("["):
            in_entry = line == "[Desktop Entry]"
            continue
        if not in_entry or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k == "Name" and not name:
            name = v.strip()
        elif k == "Exec" and not exec_cmd:
            exec_cmd = v.strip()
        elif k == "Categories":
            categories = v.strip()
        elif k == "NoDisplay" and v.strip().lower() == "true":
            no_display = True

    if no_display or not name or not exec_cmd:
        return None
    if "WebBrowser" not in categories.split(";"):
        return None

    # Strip freedesktop field codes like %u, %U, %f, %F
    try:
        tokens = [t for t in shlex.split(exec_cmd) if not t.startswith("%")]
    except ValueError:
        return None
    if not tokens:
        return None
    binary = tokens[0]
    if not (os.path.isabs(binary) and os.access(binary, os.X_OK)) and not shutil.which(binary):
        return None

    return InstalledBrowser(name=name, command=shlex.join(tokens), desktop_id=path.name)


def discover_installed_browsers() -> List[InstalledBrowser]:
    search_dirs = [
        Path.home() / ".local" / "share" / "applications",
        Path("/usr/local/share/applications"),
        Path("/usr/share/applications"),
    ]
    found: List[InstalledBrowser] = []
    seen_commands = set()

    for directory in search_dirs:
        if not directory.is_dir():
            continue
        for desktop_file in sorted(directory.glob("*.desktop")):
            parsed = _parse_desktop_file(desktop_file)
            if parsed and parsed.command not in seen_commands:
                seen_commands.add(parsed.command)
                found.append(parsed)

    for label, binary in KNOWN_BROWSER_BINARIES:
        path = shutil.which(binary)
        if path and binary not in seen_commands and path not in seen_commands:
            seen_commands.add(binary)
            found.append(InstalledBrowser(name=label, command=binary, desktop_id=f"{binary}.desktop"))

    return found


def open_url(url: str, browser_command: str | None = None) -> None:
    target = url.strip()
    if not target:
        return
    if "://" not in target:
        target = "https://" + target

    if not browser_command or browser_command == "DEFAULT":
        subprocess.Popen(
            ["xdg-open", target],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
        return

    cmd_parts = shlex.split(browser_command) + [target]
    subprocess.Popen(
        cmd_parts,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
