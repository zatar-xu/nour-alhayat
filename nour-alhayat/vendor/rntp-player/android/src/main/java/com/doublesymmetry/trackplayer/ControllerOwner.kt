package com.doublesymmetry.trackplayer

import android.os.Bundle
import com.facebook.react.bridge.ReactApplicationContext
import java.lang.ref.WeakReference
import java.util.UUID

internal class ControllerOwner(context: ReactApplicationContext, val remoteCommands: RemoteCommandRouter? = null) {
  private val token = UUID.randomUUID().toString()
  private val context = WeakReference(context)
  val generation = ++nextGeneration
  val hints: Bundle get() = Bundle().apply { putString(HINT, token) }
  var ready = false

  init {
    owners[token] = this
  }

  fun isUsable(applicationContext: android.content.Context): Boolean =
    ready && owners[token] === this &&
      context.get()?.let { it === EventBroker.currentReactContext(applicationContext) } == true

  fun revoke() {
    remoteCommands?.cancel(this)
    ready = false
    owners.remove(token)
  }

  companion object {
    private const val HINT = "com.doublesymmetry.trackplayer.controller"
    private var nextGeneration = 0L
    private val owners = mutableMapOf<String, ControllerOwner>()

    fun from(hints: Bundle): ControllerOwner? = owners[hints.getString(HINT)]

    fun onReactContextAvailable(context: ReactApplicationContext) {
      owners.values.filter { it.context.get() !== context }.forEach { it.remoteCommands?.invalidatePresses() }
    }
  }
}
