/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer.models

internal class RemoteCommandEvent(
  private val id: String,
  private val registration: String,
  private val command: String,
  private val arguments: Array<out Pair<String, Any?>>,
) : EmitEvent {
  override val type = EmitEventType.REMOTE_COMMAND
  override fun pairs(): Array<out Pair<String, Any?>> =
    arrayOf("id" to id, "registration" to registration, "command" to command, *arguments)
}

class RemotePlayEvent : EmitEvent {
  override val type = EmitEventType.REMOTE_PLAY
  override fun pairs(): Array<Pair<String, Any>> = arrayOf()
}

class RemotePauseEvent : EmitEvent {
  override val type = EmitEventType.REMOTE_PAUSE
  override fun pairs(): Array<Pair<String, Any>> = arrayOf()
}

class RemoteNextEvent : EmitEvent {
  override val type = EmitEventType.REMOTE_NEXT
  override fun pairs(): Array<Pair<String, Any>> = arrayOf()
}

class RemotePreviousEvent : EmitEvent {
  override val type = EmitEventType.REMOTE_PREVIOUS
  override fun pairs(): Array<Pair<String, Any>> = arrayOf()
}

class RemoteStopEvent : EmitEvent {
  override val type = EmitEventType.REMOTE_STOP
  override fun pairs(): Array<Pair<String, Any>> = arrayOf()
}

data class RemoteSeekEvent(
  val position: Double, // seconds
) : EmitEvent {
  override val type = EmitEventType.REMOTE_SEEK
  override fun pairs(): Array<Pair<String, Any>> = arrayOf(
    "position" to position
  )
}

data class RemoteSkipForwardEvent(
  val interval: Double, // seconds
) : EmitEvent {
  override val type = EmitEventType.REMOTE_SKIP_FORWARD
  override fun pairs(): Array<Pair<String, Any>> = arrayOf(
    "interval" to interval
  )
}

data class RemoteSkipBackwardEvent(
  val interval: Double, // seconds
) : EmitEvent {
  override val type = EmitEventType.REMOTE_SKIP_BACKWARD
  override fun pairs(): Array<Pair<String, Any>> = arrayOf(
    "interval" to interval
  )
}
