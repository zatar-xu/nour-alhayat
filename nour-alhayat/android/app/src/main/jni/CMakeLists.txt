cmake_minimum_required(VERSION 3.22)
project(appmodules)

include(${REACT_ANDROID_DIR}/cmake-utils/ReactNative-application.cmake)
add_subdirectory(../../../../../third_party/JUCE ${CMAKE_BINARY_DIR}/JUCE)

target_sources(${CMAKE_PROJECT_NAME} PRIVATE
  ../../../../../shared/NativeProfessionalAudio.cpp
  ../../../../../native/audio-core/src/MixerEngine.cpp
  OnLoad.cpp
)
target_include_directories(${CMAKE_PROJECT_NAME} PUBLIC
  ../../../../../shared
  ../../../../../native/audio-core/include
)
target_link_libraries(${CMAKE_PROJECT_NAME} PRIVATE
  juce::juce_audio_devices
  juce::juce_audio_formats
  juce::juce_audio_sources
  juce::juce_dsp
  juce::juce_audio_basics
  juce::juce_core
)
