/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer.extensions

import android.content.Context
import com.doublesymmetry.trackplayer.EventBroker
import com.doublesymmetry.trackplayer.models.EmitEvent

/** Emit a player event to JS. Routing is handled by [EventBroker]. */
fun Context.emitEvent(event: EmitEvent) {
  EventBroker.submit(applicationContext, event)
}
