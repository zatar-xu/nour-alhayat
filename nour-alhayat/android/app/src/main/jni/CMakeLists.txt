cmake_minimum_required(VERSION 3.22)
project(appmodules)

include(${REACT_ANDROID_DIR}/cmake-utils/ReactNative-application.cmake)

target_sources(${CMAKE_PROJECT_NAME} PRIVATE
  ../../../../../shared/NativeProfessionalAudio.cpp
  ../../../../../native/audio-core/src/MixerEngine.cpp
  OnLoad.cpp
)
target_include_directories(${CMAKE_PROJECT_NAME} PUBLIC
  ../../../../../shared
  ../../../../../native/audio-core/include
)
