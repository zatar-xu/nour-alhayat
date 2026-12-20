package com.doublesymmetry.trackplayer.models

import android.os.Bundle
import com.facebook.react.bridge.ReadableMap

data class LegacyPolicy(
  val remoteControlHandling: RemoteControlHandling = RemoteControlHandling.NATIVE,
  val perCommandHandling: Map<String, RemoteControlHandling> = emptyMap(),
) {
  fun handlingFor(command: PlayerCommand): RemoteControlHandling =
    if (remoteControlHandling == RemoteControlHandling.HYBRID) {
      perCommandHandling[command.value] ?: RemoteControlHandling.NATIVE
    } else {
      remoteControlHandling
    }

  fun withCommands(commands: ReadableMap): LegacyPolicy {
    val handlingStr = commands.getString("handling")
    val handling = if (handlingStr != null) {
      when (handlingStr) {
        "native" -> RemoteControlHandling.NATIVE
        "js" -> RemoteControlHandling.JS
        "hybrid" -> RemoteControlHandling.HYBRID
        else -> remoteControlHandling
      }
    } else {
      remoteControlHandling
    }

    val newPerCommandHandling = if (handling == RemoteControlHandling.HYBRID && commands.hasKey("perCommandHandling")) {
      val map = mutableMapOf<String, RemoteControlHandling>()
      val perCommand = commands.getMap("perCommandHandling")
      perCommand?.let { pc ->
        val iterator = pc.keySetIterator()
        while (iterator.hasNextKey()) {
          val key = iterator.nextKey()
          val value = pc.getString(key)
          map[key] = when (value) {
            "native" -> RemoteControlHandling.NATIVE
            "js" -> RemoteControlHandling.JS
            else -> RemoteControlHandling.NATIVE
          }
        }
      }
      map
    } else {
      perCommandHandling
    }

    return LegacyPolicy(handling, newPerCommandHandling)
  }

  fun toBundle(): Bundle = Bundle().apply {
    putString("handling", remoteControlHandling.name)
    putBundle("perCommandHandling", Bundle().apply {
      perCommandHandling.forEach { (command, handling) -> putString(command, handling.name) }
    })
  }

  companion object {
    fun fromBundle(bundle: Bundle): LegacyPolicy {
      fun handling(value: String?): RemoteControlHandling =
        RemoteControlHandling.entries.firstOrNull { it.name == value } ?: RemoteControlHandling.NATIVE
      val overrides = bundle.getBundle("perCommandHandling")
      return LegacyPolicy(
        handling(bundle.getString("handling")),
        overrides?.keySet()?.associateWith { handling(overrides.getString(it)) } ?: emptyMap(),
      )
    }
  }
}
