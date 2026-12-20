/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.R as Media3R
import com.doublesymmetry.trackplayer.models.PlayerCommand

internal data class MediaButtonLabels(
  val skipBackward: String,
  val skipForward: String,
  val previous: String,
  val next: String,
) {
  companion object {
    fun from(context: Context) = MediaButtonLabels(
      skipBackward = context.getString(Media3R.string.media3_controls_seek_back_description),
      skipForward = context.getString(Media3R.string.media3_controls_seek_forward_description),
      previous = context.getString(Media3R.string.media3_controls_seek_to_previous_description),
      next = context.getString(Media3R.string.media3_controls_seek_to_next_description),
    )
  }
}

internal fun skipBackIcon(incrementMs: Long): Int = when (incrementMs) {
  5_000L -> CommandButton.ICON_SKIP_BACK_5
  10_000L -> CommandButton.ICON_SKIP_BACK_10
  15_000L -> CommandButton.ICON_SKIP_BACK_15
  30_000L -> CommandButton.ICON_SKIP_BACK_30
  else -> CommandButton.ICON_SKIP_BACK
}

internal fun skipForwardIcon(incrementMs: Long): Int = when (incrementMs) {
  5_000L -> CommandButton.ICON_SKIP_FORWARD_5
  10_000L -> CommandButton.ICON_SKIP_FORWARD_10
  15_000L -> CommandButton.ICON_SKIP_FORWARD_15
  30_000L -> CommandButton.ICON_SKIP_FORWARD_30
  else -> CommandButton.ICON_SKIP_FORWARD
}

@OptIn(UnstableApi::class)
internal fun buildMediaButtonPreferences(
  commands: Collection<PlayerCommand>,
  seekBackIncrementMs: Long,
  seekForwardIncrementMs: Long,
  labels: () -> MediaButtonLabels,
): List<CommandButton> {
  val skipBack = PlayerCommand.SKIP_BACKWARD in commands
  val skipForward = PlayerCommand.SKIP_FORWARD in commands
  if (!skipBack && !skipForward) return emptyList()
  val text = labels()
  return buildList {
    if (skipBack) {
      add(commandButton(skipBackIcon(seekBackIncrementMs), Player.COMMAND_SEEK_BACK, text.skipBackward, CommandButton.SLOT_BACK))
    }
    if (skipForward) {
      add(commandButton(skipForwardIcon(seekForwardIncrementMs), Player.COMMAND_SEEK_FORWARD, text.skipForward, CommandButton.SLOT_FORWARD))
    }
    // Media3 fills an unclaimed side with its own Previous/Next, so a copy there would show twice.
    // The side slot comes first so Previous/Next take over when a controller disables the skip button.
    if (skipBack && PlayerCommand.PREVIOUS in commands) {
      add(commandButton(CommandButton.ICON_PREVIOUS, Player.COMMAND_SEEK_TO_PREVIOUS, text.previous, CommandButton.SLOT_BACK, CommandButton.SLOT_OVERFLOW))
    }
    if (skipForward && PlayerCommand.NEXT in commands) {
      add(commandButton(CommandButton.ICON_NEXT, Player.COMMAND_SEEK_TO_NEXT, text.next, CommandButton.SLOT_FORWARD, CommandButton.SLOT_OVERFLOW))
    }
  }
}

@OptIn(UnstableApi::class)
private fun commandButton(icon: Int, playerCommand: Int, displayName: String, vararg slots: Int): CommandButton =
  CommandButton.Builder(icon)
    .setPlayerCommand(playerCommand)
    .setSlots(*slots)
    .setDisplayName(displayName)
    .build()
