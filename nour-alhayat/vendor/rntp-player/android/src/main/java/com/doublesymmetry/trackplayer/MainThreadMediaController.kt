/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionError
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.ListenableFuture
import java.util.concurrent.Executor
import java.util.concurrent.FutureTask

class MainThreadMediaController(
  private val mainHandler: Handler = Handler(Looper.getMainLooper()),
  private val onConnectionFailure: (String) -> Unit = {},
) {
  private var controller: MediaController? = null
  private var attempt: Connection? = null
  private val commands = ArrayDeque<Command>()
  private var afterDestroy: ArrayDeque<() -> Unit>? = null
  private var commandRunning = false
  private var playerCommandsPending = false
  private val mainExecutor = Executor { task -> run { task.run() } }
  private val timeout = Runnable { fail("Controller startup timed out") }

  private class Command(val operation: String, val playerCommand: Boolean, val block: (MediaController) -> Unit)

  private class Connection(
    val configure: (MediaController) -> ListenableFuture<SessionResult>,
    val connected: (MediaController) -> Unit,
    val disconnected: () -> Unit,
  ) {
    var future: ListenableFuture<MediaController>? = null
    var controller: MediaController? = null
    var configured = false
    var ready = false
  }

  fun connect(
    connector: (MediaController.Listener) -> ListenableFuture<MediaController>,
    configure: (MediaController) -> ListenableFuture<SessionResult>,
    connected: (MediaController) -> Unit,
    disconnected: () -> Unit,
  ) {
    assertMainThread()
    release()
    val connection = Connection(configure, connected, disconnected)
    attempt = connection
    mainHandler.postDelayed(timeout, 10_000L)
    try {
      val future = connector(object : MediaController.Listener {
        override fun onDisconnected(controller: MediaController) {
          run { if (attempt === connection) fail("Controller disconnected") }
        }
      })
      connection.future = future
      future.addListener({
        try {
          val mc = future.get()
          connection.controller = mc
          if (attempt !== connection) {
            releaseConnection(connection)
          } else {
            controller = mc
            drainCommands()
          }
        } catch (error: Exception) {
          if (attempt === connection) fail("Controller connection failed", error)
        }
      }, mainExecutor)
    } catch (error: Exception) {
      fail("Controller connection failed", error)
    }
  }

  fun release() {
    assertMainThread()
    mainHandler.removeCallbacks(timeout)
    val deferred = afterDestroy
    afterDestroy = null
    val previous = attempt
    attempt = null
    controller = null
    commands.clear()
    commandRunning = false
    playerCommandsPending = false
    if (previous != null) {
      previous.disconnected()
      releaseConnection(previous)
    }
    deferred?.forEach { it() }
  }

  private fun releaseConnection(connection: Connection) {
    connection.controller?.release() ?: connection.future?.cancel(false)
  }

  fun run(block: (MediaController?) -> Unit) {
    if (isMainThread()) block(controller) else mainHandler.post { block(controller) }
  }

  fun runAfterDestroy(block: (MediaController?) -> Unit) {
    run { mc ->
      val deferred = afterDestroy
      if (deferred == null) block(mc) else deferred.addLast { runAfterDestroy(block) }
    }
  }

  fun destroy() {
    runAfterDestroy {
      if (attempt?.ready == true) {
        afterDestroy = ArrayDeque()
        commands.addLast(Command("destroy", false) { release() })
        drainCommands()
      } else release()
    }
  }

  fun enqueue(operation: String, playerCommand: Boolean = false, block: (MediaController) -> Unit) {
    runAfterDestroy {
      val connection = attempt
      if (connection == null) {
        Log.w("TrackPlayer", "Dropping command without a controller connection")
      } else {
        val command = Command(operation, playerCommand, block)
        if (connection.ready && playerCommand) {
          execute(command, checkNotNull(controller))
        } else {
          commands.addLast(command)
          drainCommands()
        }
      }
    }
  }

  private fun drainCommands() {
    val mc = controller ?: return
    val connection = attempt ?: return
    if (commandRunning) return
    if (!connection.configured) {
      commandRunning = true
      try {
        awaitResult(connection, connection.configure(mc), configuring = true) {
          connection.configured = true
          mainHandler.removeCallbacks(timeout)
        }
      } catch (error: Exception) {
        fail("Controller configuration failed", error)
      }
      return
    }
    while (attempt === connection && !commandRunning) {
      val command = commands.firstOrNull()
      if (playerCommandsPending && command?.playerCommand != true && (command != null || !connection.ready)) {
        playerCommandsPending = false
        commandRunning = true
        // Media3 flushes player commands at the end of this looper turn.
        mainHandler.post {
          if (attempt === connection) {
            try {
              awaitResult(connection, mc.sendCustomCommand(
                SessionCommand(TrackPlayerPlaybackService.COMMAND_AWAIT_PLAYER_COMMANDS, Bundle.EMPTY), Bundle.EMPTY,
              ), configuring = false) {}
            } catch (error: Exception) {
              Log.e("TrackPlayer", "Controller awaitPlayerCommands failed", error)
              commandRunning = false
              drainCommands()
            }
          }
        }
        return
      }
      if (command != null) {
        commands.removeFirst()
        execute(command, mc)
      } else {
        if (!connection.ready) {
          connection.ready = true
          connection.connected(mc)
        }
        return
      }
    }
  }

  private fun execute(command: Command, mc: MediaController) {
    if (command.playerCommand) playerCommandsPending = true
    try {
      command.block(mc)
    } catch (error: Exception) {
      Log.e("TrackPlayer", "Controller ${command.operation} failed", error)
    }
  }

  private fun awaitResult(connection: Connection, result: ListenableFuture<SessionResult>, configuring: Boolean, complete: () -> Unit) {
    result.addListener({
      if (attempt === connection) {
        val operation = if (configuring) "configuration" else "awaitPlayerCommands"
        try {
          val code = result.get().resultCode
          if (code == SessionError.ERROR_SESSION_DISCONNECTED) {
            fail("Controller $operation disconnected")
            return@addListener
          }
          check(code == SessionResult.RESULT_SUCCESS) { "Session result: $code" }
        } catch (error: Exception) {
          if (configuring) {
            fail("Controller $operation failed", error)
            return@addListener
          }
          Log.e("TrackPlayer", "Controller $operation failed", error)
        }
        complete()
        commandRunning = false
        drainCommands()
      }
    }, mainExecutor)
  }

  private fun fail(message: String, error: Exception? = null) {
    Log.e("TrackPlayer", message, error)
    release()
    onConnectionFailure(error?.message?.let { "$message: $it" } ?: message)
  }

  fun <T> sync(block: (MediaController?) -> T): T {
    if (isMainThread()) return block(get())
    val task = FutureTask { block(get()) }
    mainHandler.post(task)
    return task.get()
  }

  fun get(): MediaController? {
    assertMainThread()
    return controller.takeIf { attempt?.ready == true }
  }

  private fun isMainThread(): Boolean = Looper.myLooper() == Looper.getMainLooper()

  private fun assertMainThread() {
    check(isMainThread()) { "MediaController must be accessed from the main thread" }
  }
}
