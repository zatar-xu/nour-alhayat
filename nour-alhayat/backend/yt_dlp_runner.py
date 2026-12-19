#!/usr/bin/env python3
"""Single yt-dlp entry point for the hymns backend."""
import os
import shlex
import subprocess
import sys
from pathlib import Path
from typing import Any

from yt_dlp import YoutubeDL


def truthy(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    return default if value is None else value.lower() in {"1", "true", "yes", "on"}


def build_opts(argv: list[str]) -> dict[str, Any]:
    output = None
    requested_format = None
    get_url = False
    extract_audio = False
    audio_format = None
    audio_quality = None
    passthrough_url = None
    subtitle_mode = False
    for index, arg in enumerate(argv):
        if arg in {"--output", "-o"} and index + 1 < len(argv):
            output = argv[index + 1]
        elif arg in {"--format", "-f"} and index + 1 < len(argv):
            requested_format = argv[index + 1]
        elif arg == "--get-url":
            get_url = True
        elif arg == "--extract-audio":
            extract_audio = True
        elif arg == "--audio-format" and index + 1 < len(argv):
            audio_format = argv[index + 1]
        elif arg == "--audio-quality" and index + 1 < len(argv):
            audio_quality = argv[index + 1]
        elif arg in {"--write-subs", "--write-auto-subs", "--sub-langs", "--sub-format"}:
            subtitle_mode = True
        elif arg.startswith("http"):
            passthrough_url = arg

    clients = os.getenv("YTDLP_PLAYER_CLIENTS", "web,TV,web_safari")
    opts: dict[str, Any] = {
        "quiet": False,
        "no_warnings": False,
        "noplaylist": True,
        "forceipv4": True,
        "remote_components": ["ejs:github"],
        "js_runtimes": {"node": {}},
        "extractor_args": {
            "youtube": {
                "player_client": [item.strip() for item in clients.split(",") if item.strip()],
                "player_skip": ["webpage"],
            }
        },
        "http_headers": {"User-Agent": os.getenv("YTDLP_USER_AGENT", "Mozilla/5.0")},
    }

    # curl_cffi is yt-dlp's supported impersonation transport.
    if os.getenv("YTDLP_IMPERSONATE", "chrome").lower() not in {"", "off", "none"}:
        try:
            import curl_cffi  # noqa: F401
            opts["impersonate"] = os.getenv("YTDLP_IMPERSONATE", "chrome")
        except ImportError:
            print("curl_cffi is not installed; continuing with yt-dlp default transport", file=sys.stderr)

    cookie_browser = os.getenv("YTDLP_COOKIES_FROM_BROWSER", "chrome")
    cookie_file = os.getenv("YTDLP_COOKIES_FILE", "")
    if cookie_file and Path(cookie_file).is_file():
        opts["cookiefile"] = cookie_file
    elif cookie_browser and cookie_browser.lower() not in {"off", "none", "false"}:
        browser = cookie_browser.split(":", 1)[0]
        profile = os.getenv("YTDLP_BROWSER_PROFILE", "Default")
        opts["cookiesfrombrowser"] = (browser, profile)

    if output:
        opts["outtmpl"] = output
    if requested_format:
        opts["format"] = requested_format
    if extract_audio:
        opts.update({"extractaudio": True, "audioformat": audio_format or "mp3", "audioquality": audio_quality or "0"})
    if get_url:
        opts["skip_download"] = True
    if subtitle_mode:
        opts.update({
            "skip_download": True,
            "writesubtitles": "--write-subs" in argv,
            "writeautomaticsub": "--write-auto-subs" in argv,
            "subtitleslangs": next((argv[i + 1].split(',') for i, item in enumerate(argv[:-1]) if item == "--sub-langs"), ["ar.*", "ar", "en.*", "en"]),
            "subtitlesformat": next((argv[i + 1] for i, item in enumerate(argv[:-1]) if item == "--sub-format"), "vtt"),
        })
    return opts, passthrough_url, get_url


def run_rescue(url: str) -> int:
    command = os.getenv("YTDLP_RESCUE_COMMAND", "").strip()
    if not command:
        return 1
    args = shlex.split(command) + [url]
    return subprocess.run(args, check=False).returncode


def main() -> int:
    opts, url, get_url = build_opts(sys.argv[1:])
    if not url:
        print("yt_dlp_runner: missing URL", file=sys.stderr)
        return 2
    try:
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=not get_url)
            if get_url:
                for item in info.get("requested_formats", [info]):
                    if item.get("url"):
                        print(item["url"])
        return 0
    except Exception as error:
        print(f"yt-dlp with Chrome cookies failed: {error!r}", file=sys.stderr)
        # A fresh Railway container can have Chrome installed but no profile/cookies yet.
        # Keep the Chrome path enabled while allowing public videos to work on first boot.
        if (opts.get("cookiesfrombrowser") or opts.get("cookiefile")) and os.getenv("YTDLP_COOKIES_FALLBACK", "on").lower() in {"1", "true", "yes", "on"}:
            retry_opts = dict(opts)
            retry_opts.pop("cookiesfrombrowser", None)
            retry_opts.pop("cookiefile", None)
            try:
                with YoutubeDL(retry_opts) as ydl:
                    info = ydl.extract_info(url, download=not get_url)
                    if get_url:
                        for item in info.get("requested_formats", [info]):
                            if item.get("url"):
                                print(item["url"])
                return 0
            except Exception as retry_error:
                print(f"yt-dlp without Chrome cookies failed: {retry_error!r}", file=sys.stderr)
        return run_rescue(url)


if __name__ == "__main__":
    raise SystemExit(main())
