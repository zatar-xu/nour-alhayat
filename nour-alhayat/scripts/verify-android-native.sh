#!/usr/bin/env bash
set -euo pipefail

# Static validation only. This script deliberately does not invoke Gradle,
# CMake, an emulator, EAS, or an APK build.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROPS="$ROOT/android/gradle.properties"
CMAKE="$ROOT/android/app/src/main/jni/CMakeLists.txt"

fail() { echo "android-native validation: $*" >&2; exit 1; }

[[ -f "$PROPS" ]] || fail "missing android/gradle.properties"
[[ -f "$CMAKE" ]] || fail "missing Android CMakeLists.txt"
[[ -f "$ROOT/third_party/JUCE/modules/juce_core/juce_core.h" ]] || \
  fail "JUCE is missing; run scripts/fetch-juce.sh first"

architectures="$(awk -F= '$1 == "reactNativeArchitectures" {print $2}' "$PROPS" | tr -d '[:space:]')"
[[ -n "$architectures" ]] || fail "reactNativeArchitectures is empty"

declare -A seen=()
IFS=',' read -ra abi_list <<< "$architectures"
for abi in "${abi_list[@]}"; do
  [[ -n "$abi" ]] || fail "reactNativeArchitectures contains an empty ABI"
  [[ "$abi" =~ ^(armeabi-v7a|arm64-v8a|x86|x86_64)$ ]] || fail "unsupported ABI: $abi"
  [[ -z "${seen[$abi]:-}" ]] || fail "duplicate ABI: $abi"
  seen[$abi]=1
done

grep -q 'CMAKE_ANDROID_STL_TYPE c++_shared' "$CMAKE" || \
  fail "CMake must select one shared libc++ runtime"
grep -q 'juce::juce_core' "$CMAKE" || fail "JUCE core is not linked"
grep -q 'NativeProfessionalAudio.cpp' "$CMAKE" || fail "native provider is not compiled"

# A manually supplied jniLibs tree must not contain multiple libc++ providers.
# Gradle's merged output is intentionally excluded: it is a generated result,
# not a second source of the runtime.
declare -A libcxx_by_abi=()
while IFS= read -r -d '' lib; do
  rel="${lib#$ROOT/}"
  abi=""
  for candidate in armeabi-v7a arm64-v8a x86 x86_64; do
    if [[ "/$rel" == */"$candidate"/* ]]; then abi="$candidate"; break; fi
  done
  [[ -n "$abi" ]] || fail "libc++_shared.so is outside a recognized ABI directory: $rel"
  previous="${libcxx_by_abi[$abi]:-}"
  [[ -z "$previous" ]] || fail "duplicate libc++_shared.so providers for $abi: $previous and $rel"
  libcxx_by_abi[$abi]="$rel"
done < <(find "$ROOT/android/app/src/main/jniLibs" "$ROOT/node_modules" \
  -type f -name 'libc++_shared.so' -print0 2>/dev/null)

echo "android-native validation: OK"
echo "  ABIs: ${abi_list[*]}"
echo "  C++ runtime: c++_shared (single provider per ABI)"
echo "  JUCE: pinned source present"
