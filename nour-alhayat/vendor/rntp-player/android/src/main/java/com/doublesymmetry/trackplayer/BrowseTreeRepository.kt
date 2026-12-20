/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer

import android.content.Context
import android.content.SharedPreferences
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.annotation.VisibleForTesting
import com.doublesymmetry.trackplayer.models.BrowseTree
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

data class BrowseTreeInfo(val isEmpty: Boolean, val revision: Long)

object BrowseTreeRepository {
  internal const val PREFS_NAME = "rntp_browse_tree"
  private const val TREE_KEY = "browse_tree"
  private const val REVISION_KEY = "browse_tree_revision"
  private const val IS_EMPTY_KEY = "browse_tree_is_empty"

  private val mainHandler = Handler(Looper.getMainLooper())
  internal var onCommitted: ((List<Pair<String, Int>>) -> Unit)? = null

  private val snapshotLock = Any()
  private val persistenceLock = Any()
  private var current: BrowseTree? = null
  private var previous: BrowseTree? = null
  private var currentInfo: BrowseTreeInfo? = null
  private var warmUpScheduled = false
  private val writer = Executors.newSingleThreadExecutor { task ->
    Thread(task, "rntp-browse-tree").apply { isDaemon = true }
  }

  @VisibleForTesting
  internal var executor: Executor = writer

  @VisibleForTesting
  internal var decodeCount = 0

  @VisibleForTesting
  internal var commitHook: (SharedPreferences.Editor) -> Boolean = { it.commit() }

  fun warmUp(context: Context) {
    val application = context.applicationContext
    val shouldSchedule = synchronized(snapshotLock) {
      if (current != null || warmUpScheduled) {
        false
      } else {
        warmUpScheduled = true
        true
      }
    }
    if (shouldSchedule) executor.execute { snapshot(application) }
  }

  fun snapshot(context: Context): BrowseTree {
    synchronized(snapshotLock) { current?.let { return it } }
    return synchronized(persistenceLock) {
      synchronized(snapshotLock) { current?.let { return it } }
      val prefs = storedPreferences(context)
      val decoded = decode(prefs.getString(TREE_KEY, null))
      val tree = decoded ?: BrowseTree()
      val info = BrowseTreeInfo(tree.categories.isEmpty(), prefs.getLong(REVISION_KEY, 0))
      synchronized(snapshotLock) {
        current = tree
        currentInfo = info
      }
      if (decoded == null) persist(prefs, Json.encodeToString(tree), info)
      migrate(context, tree, info)
      tree
    }
  }

  fun previousSnapshot(): BrowseTree? = synchronized(snapshotLock) { previous }

  fun update(context: Context, tree: BrowseTree) {
    val application = context.applicationContext
    executor.execute {
      val changes = try {
        synchronized(persistenceLock) {
          val old = snapshot(application)
          val oldInfo = info(application)
          val json = Json.encodeToString(tree)
          val nextInfo = BrowseTreeInfo(
            tree.categories.isEmpty(), oldInfo.revision + 1,
          )
          if (!persist(preferences(application), json, nextInfo)) return@execute
          synchronized(snapshotLock) {
            previous = old
            current = tree
            currentInfo = nextInfo
          }
          old.changedParentCounts(tree, TrackPlayerPlaybackService.BROWSE_ROOT_ID)
        }
      } catch (error: Exception) {
        Log.w("TrackPlayer", "Unable to persist browse tree", error)
        return@execute
      }
      mainHandler.post { onCommitted?.invoke(changes) }
    }
  }

  fun info(context: Context): BrowseTreeInfo {
    synchronized(snapshotLock) { currentInfo?.let { return it } }
    snapshot(context)
    return synchronized(snapshotLock) { checkNotNull(currentInfo) }
  }

  private fun decode(json: String?): BrowseTree? {
    if (json == null) return BrowseTree()
    decodeCount++
    return try {
      Json.decodeFromString<BrowseTree>(json)
    } catch (error: Exception) {
      Log.w("TrackPlayer", "Unable to decode browse tree", error)
      null
    }
  }

  private fun migrate(context: Context, tree: BrowseTree, info: BrowseTreeInfo) {
    val legacy = context.getSharedPreferences(TrackPlayerModule.PLAYER_PREFS_NAME, Context.MODE_PRIVATE)
    if (!legacy.contains(TREE_KEY)) return
    val prefs = preferences(context)
    if (!prefs.contains(TREE_KEY) && !persist(prefs, Json.encodeToString(tree), info)) return
    legacy.edit().remove(TREE_KEY).commit()
  }

  private fun persist(prefs: SharedPreferences, json: String, info: BrowseTreeInfo): Boolean {
    val previousValues = prefs.all
    val editor = prefs.edit()
      .putString(TREE_KEY, json)
      .putLong(REVISION_KEY, info.revision)
      .putBoolean(IS_EMPTY_KEY, info.isEmpty)
    try {
      if (commitHook(editor)) return true
      Log.w("TrackPlayer", "Unable to commit browse tree")
    } catch (error: Exception) {
      Log.w("TrackPlayer", "Unable to persist browse tree", error)
    }

    // SharedPreferences mutates its memory map even when the disk write fails.
    for (key in listOf(TREE_KEY, REVISION_KEY, IS_EMPTY_KEY)) {
      when (val value = previousValues[key]) {
        is String -> editor.putString(key, value)
        is Long -> editor.putLong(key, value)
        is Boolean -> editor.putBoolean(key, value)
        else -> editor.remove(key)
      }
    }
    try {
      if (!editor.commit()) Log.w("TrackPlayer", "Unable to restore browse tree preferences")
    } catch (error: Exception) {
      Log.w("TrackPlayer", "Unable to restore browse tree preferences", error)
    }
    return false
  }

  private fun storedPreferences(context: Context): SharedPreferences {
    val prefs = preferences(context)
    if (prefs.contains(TREE_KEY)) return prefs
    val legacy = context.getSharedPreferences(TrackPlayerModule.PLAYER_PREFS_NAME, Context.MODE_PRIVATE)
    return if (legacy.contains(TREE_KEY)) legacy else prefs
  }

  private fun preferences(context: Context): SharedPreferences =
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  @VisibleForTesting
  internal fun resetForTesting() {
    mainHandler.removeCallbacksAndMessages(null)
    onCommitted = null
    synchronized(persistenceLock) {
      synchronized(snapshotLock) {
        current = null
        previous = null
        currentInfo = null
        warmUpScheduled = false
        decodeCount = 0
      }
      executor = writer
      commitHook = { it.commit() }
    }
  }
}
