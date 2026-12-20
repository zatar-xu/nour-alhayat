/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer.extensions

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap

fun writableMapOf(vararg values: Pair<String, *>): WritableMap {
  val map = Arguments.createMap()
  for ((key, value) in values) {
    when (value) {
      null -> map.putNull(key)
      is Boolean -> map.putBoolean(key, value)
      is Double -> map.putDouble(key, value)
      is Float -> map.putDouble(key, value.toDouble())
      is Long -> map.putDouble(key, value.toDouble())
      is Int -> map.putInt(key, value)
      is String -> map.putString(key, value)
      is WritableMap -> map.putMap(key, value)
      is WritableArray -> map.putArray(key, value)
      else -> throw IllegalArgumentException("Unsupported value type ${value::class.java.name} for key [$key]")
    }
  }
  return map
}
