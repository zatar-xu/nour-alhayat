cmake_minimum_required(VERSION 3.22)
project(NourAudioCore VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

set(JUCE_DIR "${CMAKE_CURRENT_LIST_DIR}/../../third_party/JUCE" CACHE PATH "JUCE checkout")
if(NOT EXISTS "${JUCE_DIR}/modules/juce_dsp/juce_dsp.h")
  message(FATAL_ERROR "JUCE is missing. Run scripts/fetch-juce.sh first.")
endif()

add_subdirectory("${JUCE_DIR}" "${CMAKE_BINARY_DIR}/JUCE")

add_library(nour_audio_core STATIC
  src/MixerEngine.cpp
  src/PhaseVocoderProcessor.cpp
  src/OfflineRenderer.cpp
  src/ExternalDspReverb.cpp
  src/ExternalDspRuntimeAdapters.cpp
)
target_include_directories(nour_audio_core PUBLIC include)
target_link_libraries(nour_audio_core PUBLIC
  juce::juce_dsp
  juce::juce_audio_basics
  juce::juce_audio_formats
  juce::juce_audio_devices
  juce::juce_core
)
target_compile_definitions(nour_audio_core PUBLIC
  JUCE_WEB_BROWSER=0
  JUCE_USE_CURL=0
)

option(NOUR_AUDIO_CORE_TESTS "Build deterministic DSP tests" ON)
if(NOUR_AUDIO_CORE_TESTS)
  enable_testing()
  add_executable(nour_audio_core_tests tests/MixerEngineTests.cpp)
  target_link_libraries(nour_audio_core_tests PRIVATE nour_audio_core)
  add_test(NAME nour_audio_core_tests COMMAND nour_audio_core_tests)
  add_executable(nour_offline_renderer_tests tests/OfflineRendererTests.cpp)
  target_link_libraries(nour_offline_renderer_tests PRIVATE nour_audio_core)
  add_test(NAME nour_offline_renderer_tests COMMAND nour_offline_renderer_tests)
endif()

option(NOUR_EXTERNAL_DSP_PROBE "Compile probes against fetched realtime DSP providers" OFF)
if(NOUR_EXTERNAL_DSP_PROBE)
  if(NOT NOUR_EXTERNAL_DSP_ROOT)
    message(FATAL_ERROR "NOUR_EXTERNAL_DSP_ROOT is required when NOUR_EXTERNAL_DSP_PROBE=ON")
  endif()
  add_executable(nour_external_dsp_probe tests/ExternalDspCompileProbe.cpp
    "${NOUR_EXTERNAL_DSP_ROOT}/fftconvolver/FFTConvolver.cpp"
    "${NOUR_EXTERNAL_DSP_ROOT}/fftconvolver/AudioFFT.cpp"
    "${NOUR_EXTERNAL_DSP_ROOT}/fftconvolver/Utilities.cpp")
  target_include_directories(nour_external_dsp_probe PRIVATE
    "${NOUR_EXTERNAL_DSP_ROOT}/signalsmith-stretch"
    "${NOUR_EXTERNAL_DSP_ROOT}/signalsmith-linear/include"
    "${NOUR_EXTERNAL_DSP_ROOT}/signalsmith-linear"
    "${NOUR_EXTERNAL_DSP_ROOT}/fftconvolver")
  target_compile_definitions(nour_external_dsp_probe PRIVATE NOUR_EXTERNAL_DSP_ROOT=1)
  add_test(NAME nour_external_dsp_probe COMMAND nour_external_dsp_probe)
endif()

option(NOUR_EXTERNAL_DSP_RUNTIME "Enable fetched provider adapters in the native mixer" OFF)
option(NOUR_ENABLE_EXPERIMENTAL_PROVIDER_DSP "Enable providers that require compiler/version-specific SIMD headers" OFF)
if(NOUR_EXTERNAL_DSP_RUNTIME)
  if(NOT NOUR_EXTERNAL_DSP_ROOT OR NOT EXISTS "${NOUR_EXTERNAL_DSP_ROOT}/daisysp/CMakeLists.txt")
    message(FATAL_ERROR "NOUR_EXTERNAL_DSP_ROOT/daisysp is required when NOUR_EXTERNAL_DSP_RUNTIME=ON")
  endif()
  add_subdirectory("${NOUR_EXTERNAL_DSP_ROOT}/daisysp" "${CMAKE_BINARY_DIR}/DaisySP")
  target_link_libraries(nour_audio_core PUBLIC DaisySP)
  target_compile_definitions(nour_audio_core PUBLIC NOUR_HAS_DAISYSP=1)
  target_include_directories(nour_audio_core PUBLIC "${NOUR_EXTERNAL_DSP_ROOT}/daisysp/Source")
  if(NOT EXISTS "${NOUR_EXTERNAL_DSP_ROOT}/fftconvolver/FFTConvolver.cpp")
    message(FATAL_ERROR "NOUR_EXTERNAL_DSP_ROOT/fftconvolver is required when NOUR_EXTERNAL_DSP_RUNTIME=ON")
  endif()
  target_sources(nour_audio_core PRIVATE
    "${NOUR_EXTERNAL_DSP_ROOT}/fftconvolver/FFTConvolver.cpp"
    "${NOUR_EXTERNAL_DSP_ROOT}/fftconvolver/AudioFFT.cpp"
    "${NOUR_EXTERNAL_DSP_ROOT}/fftconvolver/Utilities.cpp")
  target_include_directories(nour_audio_core PUBLIC "${NOUR_EXTERNAL_DSP_ROOT}/fftconvolver")
  target_compile_definitions(nour_audio_core PUBLIC NOUR_HAS_FFTCONVOLVER=1)
  if(NOT EXISTS "${NOUR_EXTERNAL_DSP_ROOT}/signalsmith-stretch/signalsmith-stretch.h")
    message(FATAL_ERROR "NOUR_EXTERNAL_DSP_ROOT/signalsmith-stretch is required when NOUR_EXTERNAL_DSP_RUNTIME=ON")
  endif()
  target_include_directories(nour_audio_core PUBLIC
    "${NOUR_EXTERNAL_DSP_ROOT}/signalsmith-stretch"
    "${NOUR_EXTERNAL_DSP_ROOT}/signalsmith-linear/include"
    "${NOUR_EXTERNAL_DSP_ROOT}/signalsmith-linear")
  target_compile_definitions(nour_audio_core PUBLIC NOUR_HAS_SIGNALSMITH=1)
  if(NOT EXISTS "${NOUR_EXTERNAL_DSP_ROOT}/soundtouch/include/SoundTouch.h")
    message(FATAL_ERROR "NOUR_EXTERNAL_DSP_ROOT/soundtouch is required when NOUR_EXTERNAL_DSP_RUNTIME=ON")
  endif()
  file(GLOB NOUR_SOUNDTOUCH_SOURCES "${NOUR_EXTERNAL_DSP_ROOT}/soundtouch/source/SoundTouch/*.cpp")
  target_sources(nour_audio_core PRIVATE ${NOUR_SOUNDTOUCH_SOURCES})
  target_include_directories(nour_audio_core PUBLIC "${NOUR_EXTERNAL_DSP_ROOT}/soundtouch/include")
  target_compile_definitions(nour_audio_core PUBLIC NOUR_HAS_SOUNDTOUCH=1)
  # ChowDSP's current checkout requires its generated JUCE module include graph;
  # enabling it with only the waveshaper directory produces BufferView/Power
  # errors and can make the native build unusable. Keep the adapter in source
  # for supported builds, but require an explicit opt-in until the provider is
  # pinned with its complete module dependencies.
  if(NOUR_ENABLE_EXPERIMENTAL_PROVIDER_DSP AND EXISTS "${NOUR_EXTERNAL_DSP_ROOT}/chowdsp-utils/modules/dsp/chowdsp_waveshapers/chowdsp_waveshapers.h")
    target_include_directories(nour_audio_core PUBLIC "${NOUR_EXTERNAL_DSP_ROOT}/chowdsp-utils/modules/dsp")
    target_compile_definitions(nour_audio_core PUBLIC NOUR_HAS_CHOWDSP=1)
  endif()
  # KFR 7's SIMD headers currently fail on the GitHub runner compiler with
  # non-constant alignas expressions. It is optional for the mixer; the native
  # engine has a JUCE RMS path that is realtime-safe and portable.
  if(NOUR_ENABLE_EXPERIMENTAL_PROVIDER_DSP AND EXISTS "${NOUR_EXTERNAL_DSP_ROOT}/kfr/include/kfr/all.hpp")
    # KFR 7.x uses C++20 concepts. Keep the project default at C++17 for JUCE,
    # but raise the native target only when the optional KFR adapter is enabled.
    target_compile_features(nour_audio_core PUBLIC cxx_std_20)
    target_include_directories(nour_audio_core PUBLIC "${NOUR_EXTERNAL_DSP_ROOT}/kfr/include")
    target_compile_definitions(nour_audio_core PUBLIC NOUR_HAS_KFR=1)
  endif()
  if(EXISTS "${NOUR_EXTERNAL_DSP_ROOT}/lsp-dsp-units/include/lsp-plug.in/dsp-units/util/Depopper.h"
     AND EXISTS "${NOUR_EXTERNAL_DSP_ROOT}/lsp-common-lib/include/lsp-plug.in/common/types.h"
     AND EXISTS "${NOUR_EXTERNAL_DSP_ROOT}/lsp-dsp-lib/include/lsp-plug.in/dsp/dsp.h")
    target_include_directories(nour_audio_core PUBLIC
      "${NOUR_EXTERNAL_DSP_ROOT}/lsp-dsp-units/include"
      "${NOUR_EXTERNAL_DSP_ROOT}/lsp-common-lib/include"
      "${NOUR_EXTERNAL_DSP_ROOT}/lsp-dsp-lib/include")
    target_sources(nour_audio_core PRIVATE "${NOUR_EXTERNAL_DSP_ROOT}/lsp-dsp-units/src/main/util/Depopper.cpp")
    target_compile_definitions(nour_audio_core PUBLIC NOUR_HAS_LSP_DSP_UNITS=1)
  endif()
endif()
