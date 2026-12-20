/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import androidx.annotation.VisibleForTesting
import com.doublesymmetry.trackplayer.models.PlayerConfig
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.bridge.ReactApplicationContext
import java.lang.ref.WeakReference
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

internal sealed class RuntimeBootResult {
  data class Completed(val context: ReactApplicationContext? = null) : RuntimeBootResult()
  data class Faulted(val error: Throwable) : RuntimeBootResult()
  object Cancelled : RuntimeBootResult()
}

internal fun interface RuntimeBootDriver {
  fun isSupported(applicationContext: Context): Boolean = true
  fun start(applicationContext: Context, completion: (RuntimeBootResult) -> Unit)
}

internal interface RuntimeBootWakeLockOwner {
  fun acquire(applicationContext: Context, timeoutMs: Long)
  fun release()
}

private class AndroidRuntimeBootWakeLockOwner : RuntimeBootWakeLockOwner {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun acquire(applicationContext: Context, timeoutMs: Long) {
    val lock = wakeLock ?: run {
      val powerManager =
        applicationContext.getSystemService(Context.POWER_SERVICE) as PowerManager
      powerManager
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "trackplayer:ReactRuntimeBoot")
        .also {
          it.setReferenceCounted(false)
          wakeLock = it
        }
    }
    lock.acquire(timeoutMs)
  }

  override fun release() {
    if (wakeLock?.isHeld == true) wakeLock?.release()
  }
}

internal object ReactRuntimeCompat {
  fun reactHost(applicationContext: Context): ReactHost? {
    val application = applicationContext as? ReactApplication ?: return null
    return try {
      application.reactHost
    } catch (_: RuntimeException) {
      null
    }
  }

  fun currentReactContext(applicationContext: Context): ReactApplicationContext? {
    return (reactHost(applicationContext)?.currentReactContext as? ReactApplicationContext)
      ?.takeIf { it.hasActiveReactInstance() }
  }
}

private class ApplicationRuntimeBootDriver(
  private val completionExecutor: ExecutorService = Executors.newSingleThreadExecutor { task ->
    Thread(task, "rntp-react-runtime-boot").apply { isDaemon = true }
  },
) : RuntimeBootDriver {
  override fun isSupported(applicationContext: Context): Boolean =
    ReactRuntimeCompat.reactHost(applicationContext) != null

  override fun start(
    applicationContext: Context,
    completion: (RuntimeBootResult) -> Unit,
  ) {
    val host = checkNotNull(ReactRuntimeCompat.reactHost(applicationContext)) {
      "RNTP cold-start boot requires the bridgeless ReactHost on the Application"
    }
    startReactHost(applicationContext, host, completion)
  }

  private fun startReactHost(
    applicationContext: Context,
    host: ReactHost,
    completion: (RuntimeBootResult) -> Unit,
  ) {
    val task = host.start()
    completionExecutor.execute {
      try {
        task.waitForCompletion()
        when {
          task.isCancelled() -> completion(RuntimeBootResult.Cancelled)
          task.isFaulted() -> completion(
            RuntimeBootResult.Faulted(
              task.getError() ?: IllegalStateException("ReactHost.start() failed"),
            ),
          )
          else -> completion(
            RuntimeBootResult.Completed(
              ReactRuntimeCompat.currentReactContext(applicationContext),
            ),
          )
        }
      } catch (error: InterruptedException) {
        Thread.currentThread().interrupt()
        completion(RuntimeBootResult.Cancelled)
      } catch (error: Exception) {
        completion(RuntimeBootResult.Faulted(error))
      }
    }
  }
}

private sealed class RuntimeBootState {
  object IDLE : RuntimeBootState()
  data class STARTING(val attemptId: Long) : RuntimeBootState()
  data class COOLDOWN(
    val failedAttemptId: Long,
    val eligibleAtMs: Long,
  ) : RuntimeBootState()
  object EXHAUSTED : RuntimeBootState()
}

internal enum class RuntimeBootDemand(val trigger: String) {
  PLAYBACK_EVENT_BACKLOG("event-backlog"),
  LIBRARY_ROOT("library-root"),
}

internal object ReactRuntimeBootCoordinator {
  internal const val BOOT_TIMEOUT_MS = 30_000L
  internal const val COOLDOWN_MS = 30_000L

  private var state: RuntimeBootState = RuntimeBootState.IDLE
  private var nextAttemptId = 1L
  private var pendingLibraryRootDemand = false
  private var exhaustedAtMs: Long? = null
  private var readyContext: WeakReference<ReactApplicationContext>? = null
  private var warnedMissingReactHost = false
  private var lastAttemptNumber = 0
  private var lastDemand: RuntimeBootDemand? = null

  private val mainHandler = Handler(Looper.getMainLooper())

  @VisibleForTesting
  internal var monotonicClock: () -> Long = SystemClock::elapsedRealtime

  @VisibleForTesting
  internal var bootDriver: RuntimeBootDriver = ApplicationRuntimeBootDriver()

  @VisibleForTesting
  internal var wakeLockOwner: RuntimeBootWakeLockOwner = AndroidRuntimeBootWakeLockOwner()

  @VisibleForTesting
  internal var contextProvider: (Context) -> ReactApplicationContext? =
    EventBroker::currentReactContext

  @VisibleForTesting
  internal var optInProvider: (Context) -> Boolean = {
    PlayerConfig().load(it).autoStartJs
  }

  @VisibleForTesting
  internal var freshBacklogProvider: () -> Boolean = EventBroker::hasFreshBacklog

  @VisibleForTesting
  internal var runtimeReady: (ReactApplicationContext) -> Unit =
    EventBroker::onBootRuntimeReady

  fun ensureRuntime(applicationContext: Context) {
    val application = applicationContext.applicationContext
    onMain { ensureRuntimeOnMain(application, RuntimeBootDemand.PLAYBACK_EVENT_BACKLOG) }
  }

  fun requestLibraryRootRuntime(applicationContext: Context) {
    val application = applicationContext.applicationContext
    mainHandler.post {
      ensureRuntimeOnMain(application, RuntimeBootDemand.LIBRARY_ROOT)
    }
  }

  fun onReactContextAvailable(context: ReactApplicationContext) {
    onMain {
      becomeRunning(context)
    }
  }

  private fun ensureRuntimeOnMain(
    applicationContext: Context,
    requestedDemand: RuntimeBootDemand?,
  ) {
    check(Looper.myLooper() == Looper.getMainLooper())
    contextProvider(applicationContext)?.let {
      becomeRunning(it)
      return
    }
    readyContext = null
    if (!optInProvider(applicationContext)) return
    if (requestedDemand == RuntimeBootDemand.LIBRARY_ROOT) {
      pendingLibraryRootDemand = true
    }
    if (effectiveDemand() == null) return

    when (val current = state) {
      RuntimeBootState.IDLE -> startAttempt(applicationContext, 1)
      is RuntimeBootState.COOLDOWN -> {
        if (monotonicClock() >= current.eligibleAtMs) {
          startAttempt(applicationContext, 2)
        }
      }
      RuntimeBootState.EXHAUSTED -> {
        if (requestedDemand == RuntimeBootDemand.LIBRARY_ROOT &&
          exhaustedAtMs?.let { monotonicClock() - it >= COOLDOWN_MS } == true) {
          exhaustedAtMs = null
          startAttempt(applicationContext, 1)
        }
      }
      is RuntimeBootState.STARTING -> Unit
    }
  }

  private fun effectiveDemand(): RuntimeBootDemand? = when {
    pendingLibraryRootDemand -> RuntimeBootDemand.LIBRARY_ROOT
    freshBacklogProvider() -> RuntimeBootDemand.PLAYBACK_EVENT_BACKLOG
    else -> null
  }

  private fun startAttempt(
    applicationContext: Context,
    attemptNumber: Int,
  ) {
    check(Looper.myLooper() == Looper.getMainLooper())
    contextProvider(applicationContext)?.let {
      becomeRunning(it)
      return
    }
    if (!optInProvider(applicationContext)) return
    val demand = effectiveDemand() ?: return
    if (!bootDriver.isSupported(applicationContext)) {
      if (!warnedMissingReactHost) {
        warnedMissingReactHost = true
        Log.w(
          "TrackPlayer",
          "RNTP cold-start boot requires the bridgeless ReactHost on the Application; skipping boot",
        )
      }
      return
    }

    val attemptId = nextAttemptId++
    state = RuntimeBootState.STARTING(attemptId)
    lastAttemptNumber = attemptNumber
    lastDemand = demand
    try {
      wakeLockOwner.acquire(applicationContext, BOOT_TIMEOUT_MS)
    } catch (error: RuntimeException) {
      onAttemptResult(
        applicationContext,
        attemptId,
        attemptNumber,
        demand,
        RuntimeBootResult.Faulted(error),
      )
      return
    }
    NativePlaybackDiagnostics.boot(
      applicationContext,
      attemptNumber,
      "starting",
      demand,
    )
    mainHandler.postDelayed({
      onAttemptTimeout(applicationContext, attemptId, attemptNumber, demand)
    }, BOOT_TIMEOUT_MS)
    try {
      bootDriver.start(applicationContext) { result ->
        onMain {
          onAttemptResult(
            applicationContext,
            attemptId,
            attemptNumber,
            demand,
            result,
          )
        }
      }
    } catch (error: Exception) {
      onAttemptResult(
        applicationContext,
        attemptId,
        attemptNumber,
        demand,
        RuntimeBootResult.Faulted(error),
      )
    }
  }

  private fun onAttemptResult(
    applicationContext: Context,
    attemptId: Long,
    attemptNumber: Int,
    demand: RuntimeBootDemand,
    result: RuntimeBootResult,
  ) {
    check(Looper.myLooper() == Looper.getMainLooper())
    val completedContext = (result as? RuntimeBootResult.Completed)?.context
      ?.takeIf { it.hasActiveReactInstance() }
      ?: contextProvider(applicationContext)
    if (completedContext != null) {
      becomeRunning(completedContext)
      if ((state as? RuntimeBootState.STARTING)?.attemptId == attemptId) state = RuntimeBootState.IDLE
      return
    }
    val current = state as? RuntimeBootState.STARTING
    if (current?.attemptId != attemptId) {
      NativePlaybackDiagnostics.boot(
        applicationContext,
        attemptNumber,
        "stale-callback",
        demand,
      )
      return
    }

    wakeLockOwner.release()
    when (result) {
      is RuntimeBootResult.Completed -> failAttempt(
        applicationContext,
        attemptId,
        attemptNumber,
        demand,
        "no-context",
        null,
      )
      is RuntimeBootResult.Faulted -> failAttempt(
        applicationContext,
        attemptId,
        attemptNumber,
        demand,
        "faulted",
        result.error,
      )
      RuntimeBootResult.Cancelled -> failAttempt(
        applicationContext,
        attemptId,
        attemptNumber,
        demand,
        "cancelled",
        null,
      )
    }
  }

  private fun failAttempt(
    applicationContext: Context,
    attemptId: Long,
    attemptNumber: Int,
    demand: RuntimeBootDemand,
    outcome: String,
    error: Throwable?,
  ) {
    NativePlaybackDiagnostics.boot(applicationContext, attemptNumber, outcome, demand, error)
    if (attemptNumber == 1) {
      val eligibleAtMs = monotonicClock() + COOLDOWN_MS
      state = RuntimeBootState.COOLDOWN(attemptId, eligibleAtMs)
      mainHandler.postDelayed({
        val current = state as? RuntimeBootState.COOLDOWN
        if (current?.failedAttemptId == attemptId) {
          ensureRuntimeOnMain(applicationContext, null)
        }
      }, COOLDOWN_MS)
    } else {
      state = RuntimeBootState.EXHAUSTED
      exhaustedAtMs = monotonicClock()
      NativePlaybackDiagnostics.boot(
        applicationContext,
        attemptNumber,
        "exhausted",
        demand,
      )
    }
  }

  private fun onAttemptTimeout(
    applicationContext: Context,
    attemptId: Long,
    attemptNumber: Int,
    demand: RuntimeBootDemand,
  ) {
    check(Looper.myLooper() == Looper.getMainLooper())
    contextProvider(applicationContext)?.let {
      becomeRunning(it)
      return
    }
    val current = state as? RuntimeBootState.STARTING
    if (current?.attemptId != attemptId) return
    wakeLockOwner.release()
    NativePlaybackDiagnostics.boot(
      applicationContext,
      attemptNumber,
      "stalled",
      demand,
    )
  }

  private fun becomeRunning(context: ReactApplicationContext) {
    check(Looper.myLooper() == Looper.getMainLooper())
    if (!context.hasActiveReactInstance()) return
    if (state is RuntimeBootState.STARTING) {
      wakeLockOwner.release()
    } else {
      state = RuntimeBootState.IDLE
    }
    pendingLibraryRootDemand = false
    exhaustedAtMs = null
    if (readyContext?.get() !== context) {
      readyContext = WeakReference(context)
      runtimeReady(context)
      NativePlaybackDiagnostics.boot(
        context.applicationContext,
        lastAttemptNumber,
        "running",
        lastDemand,
      )
    }
  }

  private fun onMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) block() else mainHandler.post(block)
  }

  internal fun attemptNumberForDiagnostics(): Int = lastAttemptNumber

  @VisibleForTesting
  internal fun resetForTesting() {
    wakeLockOwner.release()
    state = RuntimeBootState.IDLE
    nextAttemptId = 1L
    pendingLibraryRootDemand = false
    lastAttemptNumber = 0
    warnedMissingReactHost = false
    exhaustedAtMs = null
    lastDemand = null
    mainHandler.removeCallbacksAndMessages(null)
    readyContext = null
    monotonicClock = SystemClock::elapsedRealtime
    bootDriver = ApplicationRuntimeBootDriver()
    wakeLockOwner = AndroidRuntimeBootWakeLockOwner()
    contextProvider = EventBroker::currentReactContext
    optInProvider = { PlayerConfig().load(it).autoStartJs }
    freshBacklogProvider = EventBroker::hasFreshBacklog
    runtimeReady = EventBroker::onBootRuntimeReady
  }
}

internal object NativePlaybackDiagnostics {
  private const val TAG = "TrackPlayer"
  private const val RUN_ID_KEY = "RNTPHarnessRunId"

  fun event(
    context: Context?,
    attemptNumber: Int,
    sequence: Long,
    action: String,
    eventType: String,
    timeoutMs: Long? = null,
  ) {
    val runId = runId(context)
    val alwaysLog =
      action == "drop-cap" ||
        action == "drop-ttl" ||
        action == "drop-remote" ||
        action == "native-fallback"
    if (runId == null && !alwaysLog) {
      return
    }
    Log.d(
      TAG,
      "[RNTP-NATIVE] runId=${runId ?: "-"} attempt=$attemptNumber " +
        "seq=$sequence action=$action event=$eventType" +
        (timeoutMs?.let { " timeoutMs=$it" } ?: ""),
    )
  }

  fun boot(
    context: Context,
    attemptNumber: Int,
    outcome: String,
    demand: RuntimeBootDemand?,
    error: Throwable? = null,
  ) {
    val trigger = if (outcome == "starting") " trigger=${demand?.trigger ?: "-"}" else ""
    val message =
      "[RNTP-BOOT] runId=${runId(context) ?: "-"} attempt=$attemptNumber " +
        "outcome=$outcome$trigger"
    if (error == null) Log.d(TAG, message) else Log.e(TAG, message, error)
  }

  internal fun runId(context: Context?): String? {
    if (context == null) return null
    return try {
      context
        .getSharedPreferences(TrackPlayerModule.PLAYER_PREFS_NAME, Context.MODE_PRIVATE)
        ?.getString(RUN_ID_KEY, null)
    } catch (_: RuntimeException) {
      null
    }
  }
}
