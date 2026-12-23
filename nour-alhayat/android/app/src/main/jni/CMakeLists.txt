cmake_minimum_required(VERSION 3.22)

# Keep one native C++ runtime per ABI. React Native and JUCE both consume this
# shared runtime; static runtime selection here would create duplicate symbols
# and can produce packaging conflicts when multiple native modules are present.
set(CMAKE_ANDROID_STL_TYPE c++_shared CACHE STRING "Android C++ runtime" FORCE)

project(appmodules)

include(${REACT_ANDROID_DIR}/cmake-utils/ReactNative-application.cmake)
add_subdirectory(../../../../../third_party/JUCE ${CMAKE_BINARY_DIR}/JUCE)

# React Native adds the NDK cpufeatures C source to this target while also
# applying the C++ standard to the whole target. Override that one C source
# back to C11 so Clang does not reject -std=c++20 for a C translation unit.
set(CPU_FEATURES_SOURCE "${ANDROID_NDK}/sources/android/cpufeatures/cpu-features.c")
set_source_files_properties(${CPU_FEATURES_SOURCE} PROPERTIES COMPILE_OPTIONS "-std=c11")

if(ANDROID_ABI AND NOT ANDROID_ABI MATCHES "^(armeabi-v7a|arm64-v8a|x86|x86_64)$")
  message(FATAL_ERROR "Unsupported Android ABI '${ANDROID_ABI}'. Update reactNativeArchitectures and this allow-list together.")
endif()

target_sources(${CMAKE_PROJECT_NAME} PRIVATE
  ../../../../../shared/NativeProfessionalAudio.cpp
  ../../../../../shared/NourPcmBridge.cpp
  ../../../../../native/audio-core/src/MixerEngine.cpp
  ../../../../../native/audio-core/src/PhaseVocoderProcessor.cpp
  ../../../../../native/audio-core/src/OfflineRenderer.cpp
  ../../../../../native/audio-core/src/ExternalDspReverb.cpp
  ../../../../../native/audio-core/src/ExternalDspRuntimeAdapters.cpp
  OnLoad.cpp
)
target_include_directories(${CMAKE_PROJECT_NAME} PUBLIC
  ../../../../../shared
  ../../../../../native/audio-core/include
)
# React Native's generated CMake uses the legacy/plain target_link_libraries
# signature. Keep this call plain as well; mixing plain and keyword signatures
# makes CMake reject the native target before compilation starts.
target_link_libraries(${CMAKE_PROJECT_NAME}
  juce::juce_audio_devices
  juce::juce_audio_formats
  juce::juce_dsp
  juce::juce_audio_basics
  juce::juce_core
)
