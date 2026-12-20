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
import com.facebook.react.ReactHost
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.LifecycleState
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import com.facebook.react.jstasks.HeadlessJsTaskEventListener
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.doublesymmetry.trackplayer.extensions.writableMapOf
import com.doublesymmetry.trackplayer.models.EmitEvent
import com.doublesymmetry.trackplayer.models.EmitEventType
import java.lang.ref.WeakReference
import java.util.UUID
import java.util.WeakHashMap

/**
 * Single chokepoint for all native → JS event delivery.
 *
 * Every event goes through one serialized main-thread drain that picks exactly
 * one route:
 *  - React context RESUMED → direct [DeviceEventManagerModule.RCTDeviceEventEmitter] emit
 *    (browse refresh requires a headless task to keep JS timers running),
 *  - React context alive but backgrounded → the "TrackPlayerServiceBridge" headless
 *    task, invoked in-process via [HeadlessJsTaskContext] (no Service, so Android's
 *    background service-start restrictions can never apply — the root cause of #2670),
 *  - no React context (cold process) → a small bounded backlog, flushed through the
 *    same drain once a context initializes. When the persisted explicit opt-in is
 *    enabled, accepting a replayable event asks [ReactRuntimeBootCoordinator] to
 *    start the Application-owned runtime.
 *
 * Remote-control requests are never held in the backlog: delivering "the user
 * pressed play" minutes later would act on a stale command, so cold remote events
 * are dropped exactly as they were before the broker existed.
 */
object EventBroker {
  const val TASK_NAME = "TrackPlayerServiceBridge"
  const val TASK_TIMEOUT_MS = 5_000L
  const val BROWSE_REFRESH_TASK_TIMEOUT_MS = 30_000L

  /** Backlog bounds: newest-wins beyond the cap, nothing older than the TTL. */
  private const val BACKLOG_CAP = 64
  private const val BACKLOG_TTL_MS = 5 * 60_000L

  private class PendingEvent(
    val event: EmitEvent,
    val enqueuedAtMs: Long,
    val sequence: Long,
    val recipient: WeakReference<ReactApplicationContext>?,
    val rejected: (() -> Unit)?,
  )

  private val mainHandler = Handler(Looper.getMainLooper())
  private val drain = Runnable { drain() }
  private val queue = ArrayDeque<PendingEvent>()
  private val backlog = ArrayDeque<PendingEvent>()
  private var pendingBrowseRefresh: PendingEvent? = null
  private var nextSequence = 1L
  private var instanceListenerHost: ReactHost? = null
  private var instanceListener: ReactInstanceEventListener? = null
  private var attachedContext: WeakReference<ReactApplicationContext>? = null

  private var appContext: Context? = null
  @VisibleForTesting
  internal var monotonicClock: () -> Long = SystemClock::elapsedRealtime

  private var capEvictionCount = 0L
  private var ttlEvictionCount = 0L

  private var wakeLock: PowerManager.WakeLock? = null
  private class HeadlessTaskRecord : HeadlessJsTaskEventListener {
    val activeTaskDeadlines = mutableMapOf<Int, Long>()
    val taskIdsByToken = mutableMapOf<String, Int>()

    override fun onHeadlessJsTaskStart(taskId: Int) = Unit

    override fun onHeadlessJsTaskFinish(taskId: Int) {
      finishHeadlessTask(this, taskId)
    }
  }
  private val headlessTaskRecords = WeakHashMap<HeadlessJsTaskContext, HeadlessTaskRecord>()

  /**
   * Test seam: [HeadlessJsTaskContext] is final, so its start operation is
   * swappable while preserving the per-context tracker. Returns the RN task id.
   */
  @VisibleForTesting
  internal var headlessTaskStarter: (HeadlessJsTaskContext, HeadlessJsTaskConfig) -> Int =
    { context, config -> context.startTask(config) }

  @VisibleForTesting
  internal var wakeLockAcquirer: (PowerManager.WakeLock, Long) -> Unit =
    { lock, timeoutMs -> lock.acquire(timeoutMs) }

  @VisibleForTesting
  internal var wakeLockReleaser: (PowerManager.WakeLock) -> Unit =
    { lock -> lock.release() }

  /** Entry point for all emit call sites. Safe from any thread. */
  fun submit(applicationContext: Context, event: EmitEvent, recipient: ReactApplicationContext? = null, rejected: (() -> Unit)? = null) {
    mainHandler.post {
      appContext = applicationContext.applicationContext
      if (event.type == EmitEventType.BROWSE_REFRESH_REQUESTED) {
        queue.removeAll {
          (it.event.type == EmitEventType.BROWSE_REFRESH_REQUESTED).also { remove ->
            if (remove) logDrop(it, "drop-coalesced")
          }
        }
      }
      val pending = PendingEvent(event, nowMs(), nextSequence++, recipient?.let(::WeakReference), rejected)
      queue.addLast(pending)
      logRoute(pending, "accepted")
      requestDrain()
    }
  }

  private fun drain() {
    mainHandler.removeCallbacks(drain)
    while (true) {
      val reactContext = currentReactContext()
      if (reactContext != null) {
        expireBacklog()
        queue.addAll(0, backlog)
        backlog.clear()
        pendingBrowseRefresh?.let { refresh ->
          if (queue.any { it.event.type == EmitEventType.BROWSE_REFRESH_REQUESTED }) {
            logDrop(refresh, "drop-coalesced")
          } else {
            queue.addFirst(refresh)
          }
        }
        pendingBrowseRefresh = null
      }
      val pending = queue.removeFirstOrNull() ?: return
      deliver(pending, reactContext)
    }
  }

  private fun deliver(pending: PendingEvent, reactContext: ReactApplicationContext?) {
    if (pending.recipient != null && (pending.recipient.get() !== reactContext || reactContext?.hasActiveReactInstance() != true)) {
      pending.rejected?.invoke()
      return
    }
    if (reactContext == null) {
      toBacklog(pending)
      return
    }
    if (reactContext.lifecycleState == LifecycleState.RESUMED &&
      pending.event.type != EmitEventType.BROWSE_REFRESH_REQUESTED &&
      pending.event.type != EmitEventType.REMOTE_COMMAND) {
      logRoute(pending, "direct")
      emitDirect(reactContext, pending)
    } else {
      logRoute(pending, "headless")
      startHeadlessTask(reactContext, pending)
    }
  }

  private fun emitDirect(reactContext: ReactContext, pending: PendingEvent) {
    reactContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(pending.event.type.value, eventPayload(pending))
  }

  private fun startHeadlessTask(reactContext: ReactContext, pending: PendingEvent) {
    val token = UUID.randomUUID().toString()
    val data = writableMapOf(
      "event" to pending.event.type.value,
      "payload" to eventPayload(pending),
      "rntpTaskToken" to token,
    )
    val timeoutMs = taskTimeoutMs(pending.event)
    val deadlineMs = nowMs() + timeoutMs + 1_000L
    acquireWakeLock(deadlineMs)
    try {
      val headlessContext = HeadlessJsTaskContext.getInstance(reactContext)
      val taskRecord = headlessTaskRecords.getOrPut(headlessContext) {
        HeadlessTaskRecord().also(headlessContext::addTaskEventListener)
      }
      // allowedInForeground = true tolerates the app resuming between our route
      // decision and the task starting; the route itself is decided here, once.
      val taskId = headlessTaskStarter(
        headlessContext,
        HeadlessJsTaskConfig(TASK_NAME, data, timeoutMs, true)
      )
      taskRecord.activeTaskDeadlines[taskId] = deadlineMs
      taskRecord.taskIdsByToken[token] = taskId
      logRoute(pending, "task-start", "taskId=$taskId", timeoutMs)
    } catch (e: IllegalStateException) {
      // Context died between the liveness check and startTask; try again when
      // the next context comes up.
      toBacklog(pending)
      releaseWakeLockIfIdle()
    }
  }

  fun completeHeadlessTask(reactContext: ReactContext, token: String) {
    mainHandler.post {
      val entry = headlessTaskRecords.entries.firstOrNull { token in it.value.taskIdsByToken }
      val taskId = entry?.value?.taskIdsByToken?.remove(token)
      val outcome = when {
        entry == null || taskId == null -> "unknown"
        entry.key.isTaskRunning(taskId) -> {
          entry.key.finishTask(taskId)
          "finished"
        }
        else -> "not-running"
      }
      NativePlaybackDiagnostics.event(
        appContext ?: reactContext.applicationContext,
        ReactRuntimeBootCoordinator.attemptNumberForDiagnostics(),
        0L,
        "complete-token",
        "token=$token outcome=$outcome",
      )
    }
  }

  private fun taskTimeoutMs(event: EmitEvent): Long =
    if (event.type == EmitEventType.BROWSE_REFRESH_REQUESTED) {
      BROWSE_REFRESH_TASK_TIMEOUT_MS
    } else {
      TASK_TIMEOUT_MS
    }

  // region Cold backlog

  private fun toBacklog(pending: PendingEvent) {
    // Stale remote-control requests must never fire later as if fresh.
    if (pending.event.type.value.startsWith("event.remote-")) {
      pending.rejected?.invoke()
      logDrop(pending, "drop-remote")
      Log.w(
        "TrackPlayer",
        "Dropping ${pending.event.type.value}: no React context; stale remote commands are never replayed.",
      )
      return
    }
    expireBacklog()
    if (pending.event.type == EmitEventType.BROWSE_REFRESH_REQUESTED) {
      pendingBrowseRefresh?.let { logDrop(it, "drop-coalesced") }
      pendingBrowseRefresh = pending
    } else {
      if (pending.event.type == EmitEventType.PLAYBACK_PROGRESS_UPDATED) {
        backlog.removeAll {
          (it.event.type == EmitEventType.PLAYBACK_PROGRESS_UPDATED).also { remove ->
            if (remove) logDrop(it, "drop-coalesced")
          }
        }
      }
      backlog.addLast(pending)
      while (backlog.size > BACKLOG_CAP) {
        logDrop(backlog.removeFirst(), "drop-cap")
        capEvictionCount++
      }
    }
    logRoute(pending, "backlog")
    listenForReactContext()
    appContext?.let(ReactRuntimeBootCoordinator::ensureRuntime)
  }

  private fun expireBacklog() {
    val cutoff = nowMs() - BACKLOG_TTL_MS
    while (backlog.firstOrNull()?.enqueuedAtMs?.let { it < cutoff } == true) {
      logDrop(backlog.removeFirst(), "drop-ttl")
      ttlEvictionCount++
    }
    pendingBrowseRefresh?.takeIf { it.enqueuedAtMs < cutoff }?.let {
      logDrop(it, "drop-ttl")
      ttlEvictionCount++
      pendingBrowseRefresh = null
    }
  }

  /**
   * Passively watch for a React context so the backlog can flush. Runtime boot is
   * separately owned by [ReactRuntimeBootCoordinator].
   */
  private fun listenForReactContext() {
    val context = appContext ?: return
    val host = ReactRuntimeCompat.reactHost(context) ?: return
    if (instanceListenerHost === host) return
    instanceListenerHost = host
    val listener = object : ReactInstanceEventListener {
      override fun onReactContextInitialized(context: ReactContext) {
        onMain {
          if (context is ReactApplicationContext) {
            onReactContextAvailable(context)
          } else {
            stopListeningForReactContext(host, this)
            requestDrain()
          }
        }
      }
    }
    instanceListener = listener
    host.addReactInstanceEventListener(listener)
    // The context may have initialized while the listener was being registered.
    currentReactContext()?.let { context ->
      stopListeningForReactContext(host, listener)
      onReactContextAvailable(context)
    }
  }

  fun onReactContextAvailable(context: ReactApplicationContext) {
    mainHandler.post {
      attachContext(context)
      ReactRuntimeBootCoordinator.onReactContextAvailable(context)
      requestDrain()
    }
  }

  internal fun onBootRuntimeReady(context: ReactApplicationContext) {
    mainHandler.post {
      attachContext(context)
      requestDrain()
    }
  }

  fun onReactContextDetached(context: ReactApplicationContext) {
    mainHandler.post {
      if (attachedContext?.get() === context) attachedContext = null
    }
  }

  private fun attachContext(context: ReactApplicationContext) {
    attachedContext = WeakReference(context)
    currentReactContext()?.let(ControllerOwner::onReactContextAvailable)
    val host = instanceListenerHost
    val listener = instanceListener
    if (host != null && listener != null) stopListeningForReactContext(host, listener)
  }

  private fun requestDrain() {
    mainHandler.post(drain)
  }

  private fun onMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) block() else mainHandler.post(block)
  }

  private fun stopListeningForReactContext(
    host: ReactHost,
    listener: ReactInstanceEventListener,
  ) {
    host.removeReactInstanceEventListener(listener)
    if (instanceListenerHost === host && instanceListener === listener) {
      instanceListenerHost = null
      instanceListener = null
    }
  }

  // endregion

  // region Wakelock

  private fun acquireWakeLock(pendingDeadlineMs: Long? = null) {
    val activeDeadlineMs = headlessTaskRecords.values
      .mapNotNull { it.activeTaskDeadlines.values.maxOrNull() }
      .maxOrNull()
    val deadlineMs = maxOf(activeDeadlineMs ?: 0L, pendingDeadlineMs ?: 0L)
    val remainingMs = deadlineMs - nowMs()
    if (remainingMs <= 0) {
      releaseWakeLock()
      return
    }
    val context = appContext ?: return
    val lock = wakeLock ?: run {
      val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "trackplayer:EventBroker")
        .also {
          it.setReferenceCounted(false)
          wakeLock = it
        }
    }
    // Reacquiring a non-reference-counted wakelock replaces its timeout.
    wakeLockAcquirer(lock, remainingMs)
    logRoute(null, "wakelock-acquire", timeoutMs = remainingMs)
  }

  private fun releaseWakeLockIfIdle() {
    val hasActiveTasks = headlessTaskRecords.values.any { it.activeTaskDeadlines.isNotEmpty() }
    if (hasActiveTasks) {
      acquireWakeLock()
    } else {
      releaseWakeLock()
    }
  }

  private fun releaseWakeLock() {
    val lock = wakeLock ?: return
    if (lock.isHeld) {
      wakeLockReleaser(lock)
      logRoute(null, "wakelock-release")
    }
  }

  private fun finishHeadlessTask(record: HeadlessTaskRecord, taskId: Int) {
    onMain {
      record.taskIdsByToken.entries.removeAll { it.value == taskId }
      if (record.activeTaskDeadlines.remove(taskId) != null) {
        logRoute(null, "task-finish", "taskId=$taskId")
        releaseWakeLockIfIdle()
      }
    }
  }

  @VisibleForTesting
  internal fun finishHeadlessTaskForTesting(
    headlessContext: HeadlessJsTaskContext,
    taskId: Int,
  ) {
    headlessTaskRecords[headlessContext]?.onHeadlessJsTaskFinish(taskId)
  }

  // endregion

  private fun currentReactContext(): ReactApplicationContext? =
    appContext?.let(::currentReactContext)

  internal fun currentReactContext(applicationContext: Context): ReactApplicationContext? {
    check(Looper.myLooper() == Looper.getMainLooper())
    ReactRuntimeCompat.currentReactContext(applicationContext)?.let { return it }
    return attachedContext?.get()?.takeIf { it.hasActiveReactInstance() }
  }

  internal fun recordColdRemoteFallback(
    applicationContext: Context,
    event: EmitEvent,
  ) {
    onMain {
      appContext = applicationContext.applicationContext
      NativePlaybackDiagnostics.event(
        appContext,
        ReactRuntimeBootCoordinator.attemptNumberForDiagnostics(),
        nextSequence++,
        "native-fallback",
        event.type.value,
      )
    }
  }

  internal fun hasFreshBacklog(): Boolean {
    check(Looper.myLooper() == Looper.getMainLooper())
    expireBacklog()
    return backlog.isNotEmpty() || pendingBrowseRefresh != null
  }

  private fun logRoute(
    pending: PendingEvent?,
    action: String,
    eventType: String = pending?.event?.type?.value ?: "-",
    timeoutMs: Long? = null,
  ) {
    NativePlaybackDiagnostics.event(
      appContext,
      ReactRuntimeBootCoordinator.attemptNumberForDiagnostics(),
      pending?.sequence ?: 0L,
      action,
      eventType,
      timeoutMs,
    )
  }

  private fun logDrop(pending: PendingEvent, action: String) =
    logRoute(pending, action)

  private fun eventPayload(pending: PendingEvent) =
    NativePlaybackDiagnostics.runId(appContext)?.let { runId ->
      writableMapOf(
        *pending.event.pairs(),
        "__rntpHarnessRunId" to runId,
        "__rntpHarnessSequence" to pending.sequence,
      )
    } ?: writableMapOf(*pending.event.pairs())

  private fun nowMs() = monotonicClock()

  @VisibleForTesting
  internal fun evictionCountsForTesting(): Pair<Long, Long> = capEvictionCount to ttlEvictionCount

  @VisibleForTesting
  internal fun resetForTesting() {
    mainHandler.removeCallbacksAndMessages(null)
    val host = instanceListenerHost
    val listener = instanceListener
    if (host != null && listener != null) stopListeningForReactContext(host, listener)
    releaseWakeLock()
    queue.clear()
    backlog.clear()
    pendingBrowseRefresh = null
    nextSequence = 1L
    attachedContext = null
    appContext = null
    wakeLock = null
    capEvictionCount = 0L
    ttlEvictionCount = 0L
    headlessTaskRecords.clear()
    headlessTaskStarter = { context, config -> context.startTask(config) }
    wakeLockAcquirer = { lock, timeoutMs -> lock.acquire(timeoutMs) }
    wakeLockReleaser = { lock -> lock.release() }
    monotonicClock = SystemClock::elapsedRealtime
  }
}
