#!/usr/bin/env python3
"""Deterministic static check for the Android TurboModule boundary.

This deliberately checks the source-of-truth spec, the C++ declaration and the
implementation. It does not need React Native, Gradle, CMake, or a device.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "specs/NativeProfessionalAudio.ts"
HEADER = ROOT / "shared/NativeProfessionalAudio.h"
CPP = ROOT / "shared/NativeProfessionalAudio.cpp"
ONLOAD = ROOT / "android/app/src/main/jni/OnLoad.cpp"


def split_args(value: str) -> list[str]:
    return [part.strip() for part in value.split(",") if part.strip()]


def ts_methods(text: str) -> dict[str, list[str]]:
    result: dict[str, list[str]] = {}
    pattern = re.compile(r"readonly\s+(\w+)\s*:\s*\((.*?)\)\s*=>", re.S)
    for match in pattern.finditer(text):
        result[match.group(1)] = split_args(match.group(2))
    return result


def cpp_methods(text: str, definitions: bool = False) -> dict[str, list[str]]:
    suffix = r"\s*\{" if definitions else r"\s*;"
    result: dict[str, list[str]] = {}
    for name in ts:
        pattern = re.compile(rf"\b{re.escape(name)}\s*\((.*?)\){suffix}", re.S)
        match = pattern.search(text)
        if match is None:
            continue
        args = split_args(match.group(1))
        if args and args[0].startswith("jsi::Runtime"):
            args = args[1:]
        result[name] = args
    return result


spec_text = SPEC.read_text()
header_text = HEADER.read_text()
cpp_text = CPP.read_text()
ts = ts_methods(spec_text)
declared = cpp_methods(header_text)
implemented = cpp_methods(cpp_text, definitions=True)

if not re.search(r"TurboModuleRegistry\.get\s*<\s*Spec\s*>\s*\(\s*['\"]NativeProfessionalAudio['\"]\s*\)", spec_text):
    raise SystemExit("Codegen spec must contain direct TurboModuleRegistry.get<Spec>('NativeProfessionalAudio')")

expected = set(ts)
for label, actual in (("declarations", declared), ("implementations", implemented)):
    missing = sorted(expected - set(actual))
    extra = sorted(set(actual) - expected)
    if missing or extra:
        raise SystemExit(f"{label}: missing={missing} extra={extra}")

for name, args in ts.items():
    if len(args) != len(declared[name]) or len(args) != len(implemented[name]):
        raise SystemExit(
            f"{name}: TypeScript has {len(args)} args, C++ declaration has "
            f"{len(declared[name])}, implementation has {len(implemented[name])}"
        )

provider = ONLOAD.read_text()
matches = re.findall(r"name\s*==\s*NativeProfessionalAudio::kModuleName", provider)
if len(matches) != 1:
    raise SystemExit(f"Android C++ provider registration count is {len(matches)}, expected 1")

print(f"native-codegen consistency: OK ({len(expected)} methods)")
