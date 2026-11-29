#!/usr/bin/env python3
"""Patches Capacitor's android/ project with Synco's native yt-dlp/FFmpeg plugin and JitPack repo."""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NATIVE_DIR = ROOT / "android-native"
ANDROID_DIR = ROOT / "android"
JAVA_DIR = ANDROID_DIR / "app" / "src" / "main" / "java" / "com" / "example" / "synco"


def main() -> None:
    JAVA_DIR.mkdir(parents=True, exist_ok=True)
    for java_file in (
        "SyncoApp.java",
        "SyncoForegroundService.java",
        "SyncoDownloaderPlugin.java",
        "MainActivity.java",
    ):
        shutil.copy2(NATIVE_DIR / java_file, JAVA_DIR / java_file)

    shutil.copy2(
        NATIVE_DIR / "AndroidManifest.xml",
        ANDROID_DIR / "app" / "src" / "main" / "AndroidManifest.xml",
    )
    shutil.copy2(
        NATIVE_DIR / "app.build.gradle",
        ANDROID_DIR / "app" / "build.gradle",
    )

    root_gradle = ANDROID_DIR / "build.gradle"
    if root_gradle.exists():
        content = root_gradle.read_text(encoding="utf-8")
        if "https://jitpack.io" not in content:
            target = "allprojects {\n    repositories {"
            replacement = (
                "allprojects {\n    repositories {\n"
                '        maven { url "https://jitpack.io" }'
            )
            if target in content:
                content = content.replace(target, replacement, 1)
            else:
                content = content.replace(
                    "mavenCentral()",
                    'mavenCentral()\n        maven { url "https://jitpack.io" }',
                )
            root_gradle.write_text(content, encoding="utf-8")

    print("Successfully patched Android project with Synco native downloader engine.")


if __name__ == "__main__":
    main()
