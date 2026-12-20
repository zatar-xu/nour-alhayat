/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * No longer started by the library: [EventBroker] invokes the headless task
 * in-process, which Android's background service-start restrictions cannot
 * reach (#2670). The class and its manifest entry are kept one release for
 * host apps that reference the component; removal will be announced.
 */
@Deprecated("Events are delivered in-process by EventBroker; this service is no longer started.")
class TrackPlayerTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    return intent?.extras?.let {
      HeadlessJsTaskConfig(
        EventBroker.TASK_NAME,
        Arguments.fromBundle(it),
        EventBroker.TASK_TIMEOUT_MS,
        true
      )
    }
  }
}
