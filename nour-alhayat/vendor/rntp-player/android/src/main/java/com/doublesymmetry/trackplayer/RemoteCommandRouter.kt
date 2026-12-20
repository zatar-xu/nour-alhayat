package com.doublesymmetry.trackplayer

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.doublesymmetry.trackplayer.models.EmitEvent
import com.doublesymmetry.trackplayer.models.RemoteCommandEvent
import com.facebook.react.bridge.ReactApplicationContext
import java.lang.ref.WeakReference
import java.util.UUID

internal class RemoteCommandRouter(
  context: ReactApplicationContext,
  private val clock: () -> Long = SystemClock::elapsedRealtime,
) {
  private class Target(val owner: ControllerOwner, val service: TrackPlayerPlaybackService, val epoch: Long)
  private class Press(
    val target: Target,
    val registration: String,
    val revision: Long,
    val expiresAt: Long,
    val action: () -> Unit,
    var claimed: Boolean = false,
  )

  private val context = WeakReference(context)
  private val main = Handler(Looper.getMainLooper())
  private val lock = Any()
  private val presses = mutableMapOf<String, Press>()
  private var target: Target? = null
  private var cancelledGeneration = 0L
  private var registration = ""
  private var revision = 0L
  private var commands = emptySet<String>()

  fun setRegistration(token: String, commands: Set<String>) {
    val pending = synchronized(lock) {
      val pending = presses.values.filter { !it.claimed }
      presses.clear()
      registration = token
      revision++
      this.commands = commands.toSet()
      pending
    }
    pending.forEach(::scheduleDefault)
  }

  fun bind(owner: ControllerOwner, service: TrackPlayerPlaybackService, epoch: Long) {
    synchronized(lock) {
      if (owner.generation <= cancelledGeneration) return
      if (target?.let { it.owner === owner && it.service === service && it.epoch == epoch } == true) return
      presses.clear()
      target = Target(owner, service, epoch)
    }
  }

  fun cancel(owner: ControllerOwner? = null) {
    synchronized(lock) {
      if (owner != null && target?.owner !== owner) return
      cancelledGeneration = maxOf(cancelledGeneration, target?.owner?.generation ?: 0L)
      target = null
      presses.clear()
    }
  }

  fun invalidatePresses() {
    synchronized(lock) {
      presses.clear()
    }
  }

  fun route(command: String, event: EmitEvent, nativeAction: () -> Unit): Boolean {
    check(Looper.myLooper() == Looper.getMainLooper())
    val recipient = context.get() ?: return false
    val current = synchronized(lock) { target } ?: return false
    if (!isCurrent(current)) return false
    val id = UUID.randomUUID().toString()
    val press: Press
    val overloaded: Boolean
    synchronized(lock) {
      if (target !== current || command !in commands) return false
      presses.values.removeAll { clock() >= it.expiresAt }
      press = Press(current, registration, revision, clock() + EventBroker.TASK_TIMEOUT_MS, nativeAction)
      overloaded = presses.size >= 32
      if (!overloaded) presses[id] = press
    }
    if (overloaded) {
      runDefault(press)
    } else {
      EventBroker.submit(
        recipient.applicationContext,
        RemoteCommandEvent(id, press.registration, command, event.pairs()),
        recipient,
        { decline(id) },
      )
    }
    return true
  }

  fun handles(command: String): Boolean {
    check(Looper.myLooper() == Looper.getMainLooper())
    val current = synchronized(lock) { target?.takeIf { command in commands } } ?: return false
    return isCurrent(current)
  }

  fun guardDefault(action: () -> Unit): () -> Boolean {
    val press = synchronized(lock) {
      val current = target ?: return { false }
      Press(current, registration, revision, clock() + EventBroker.TASK_TIMEOUT_MS, action)
    }
    return { runDefault(press) }
  }

  fun accept(id: String, registration: String, accept: Boolean): Boolean {
    val declined = synchronized(lock) {
      val press = presses[id] ?: return false
      if (press.registration != registration || press.claimed) return false
      if (clock() >= press.expiresAt) {
        presses.remove(id)
        return false
      }
      if (accept) {
        press.claimed = true
        return true
      }
      presses.remove(id)
    }
    declined?.let(::scheduleDefault)
    return false
  }

  fun decline(id: String) {
    val press = synchronized(lock) {
      if (presses[id]?.claimed != false) return
      presses.remove(id)
    }
    press?.let(::scheduleDefault)
  }

  fun performDefault(id: String, enqueue: (() -> Unit) -> Unit = { main.post(it) }) {
    val press = synchronized(lock) {
      val press = presses[id] ?: return
      if (!press.claimed || press.registration != registration || press.revision != revision) return
      presses.remove(id)
    }
    if (press != null) enqueue { runDefault(press) }
  }

  fun consume(id: String) {
    synchronized(lock) {
      if (presses[id]?.claimed == true) presses.remove(id)
    }
  }

  private fun scheduleDefault(press: Press) {
    main.post { runDefault(press) }
  }

  private fun runDefault(press: Press): Boolean {
    check(Looper.myLooper() == Looper.getMainLooper())
    val valid = synchronized(lock) {
      press.target === target && clock() < press.expiresAt
    }
    if (!valid || !isCurrent(press.target)) return false
    press.action()
    return true
  }

  private fun isCurrent(target: Target): Boolean =
    target.owner.isUsable(target.service.applicationContext)
}
