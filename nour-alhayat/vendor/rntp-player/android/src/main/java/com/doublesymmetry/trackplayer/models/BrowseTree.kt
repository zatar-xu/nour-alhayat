/*
 * Copyright (c) Double Symmetry GmbH
 * Commercial use requires a license. See https://rntp.dev/pricing
 */

package com.doublesymmetry.trackplayer.models

import android.content.Context
import android.net.Uri
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.session.MediaConstants
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.ReadableType
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

@Serializable
data class BrowseChildrenStyle(
  val browsable: String? = null,
  val playable: String? = null,
) {
  fun applyTo(extras: Bundle) {
    contentStyle(browsable)?.let { extras.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_BROWSABLE, it) }
    contentStyle(playable)?.let { extras.putInt(MediaConstants.EXTRAS_KEY_CONTENT_STYLE_PLAYABLE, it) }
  }

  companion object {
    private fun contentStyle(value: String?): Int? = when (value) {
      "list" -> MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_LIST_ITEM
      "grid" -> MediaConstants.EXTRAS_VALUE_CONTENT_STYLE_GRID_ITEM
      else -> null
    }

    fun fromReadableMap(parent: ReadableMap): BrowseChildrenStyle? {
      if (!parent.hasKey("childrenStyle") || parent.getType("childrenStyle") != ReadableType.Map) return null
      val style = parent.getMap("childrenStyle") ?: return null
      val browsable = if (style.hasKey("browsable")) style.getString("browsable") else null
      val playable = if (style.hasKey("playable")) style.getString("playable") else null
      return BrowseChildrenStyle(
        browsable = browsable?.takeIf { contentStyle(it) != null },
        playable = playable?.takeIf { contentStyle(it) != null },
      )
    }
  }
}

@Serializable
data class BrowseCategory(
  val mediaId: String,
  val title: String,
  val items: List<BrowseMediaItem>,
  val childrenStyle: BrowseChildrenStyle? = null,
) {
  fun toMediaItem(): MediaItem = MediaItem.Builder()
    .setMediaId(mediaId)
    .setMediaMetadata(
      MediaMetadata.Builder()
        .setTitle(title)
        .setIsBrowsable(true)
        .setIsPlayable(false)
        .setMediaType(MediaMetadata.MEDIA_TYPE_FOLDER_MIXED)
        .setExtras(childrenStyle?.let { style -> Bundle().apply { style.applyTo(this) } })
        .build()
    )
    .build()
}

@Serializable
data class BrowseMediaItem(
  val mediaId: String,
  val url: String? = null,
  val title: String? = null,
  val artist: String? = null,
  val albumTitle: String? = null,
  val artworkUrl: String? = null,
  val duration: Double? = null,
  val isLive: Boolean? = null,
  val extras: JsonObject? = null,
  val children: List<BrowseMediaItem>? = null,
  val childrenStyle: BrowseChildrenStyle? = null,
) {
  val isPlayable: Boolean get() = url != null
  val isBrowsable: Boolean get() = children != null && url == null

  fun toMediaItem(context: Context? = null): MediaItem {
    val metadataExtras = Bundle()
    duration?.let { metadataExtras.putDouble("duration", it) }
    isLive?.let { metadataExtras.putBoolean("isLive", it) }
    extras?.let {
      MediaItemExtras.attachToMetadataExtras(metadataExtras, MediaItemExtras.jsonToBundle(it))
    }
    if (isBrowsable) childrenStyle?.applyTo(metadataExtras)

    val resolvedArtwork = artworkUrl?.let { aw ->
      context?.let { TrackPlayerMediaItem.resolveAssetUrl(it, aw) } ?: aw
    }
    val resolvedUrl = url?.let { u ->
      context?.let { TrackPlayerMediaItem.resolveAssetUrl(it, u) } ?: u
    }

    val metadata = MediaMetadata.Builder()
      .setTitle(title)
      .setArtist(artist)
      .setAlbumTitle(albumTitle)
      .setArtworkUri(resolvedArtwork?.let { Uri.parse(it) })
      .setIsBrowsable(isBrowsable)
      .setIsPlayable(isPlayable)
      .setMediaType(if (isBrowsable) MediaMetadata.MEDIA_TYPE_FOLDER_MIXED else MediaMetadata.MEDIA_TYPE_MUSIC)
      .setExtras(metadataExtras)
      .build()

    val builder = MediaItem.Builder()
      .setMediaId(mediaId)
      .setMediaMetadata(metadata)

    if (resolvedUrl != null) {
      builder.setUri(resolvedUrl)
    }

    if (isLive == true) {
      builder.setLiveConfiguration(MediaItem.LiveConfiguration.Builder().build())
    }

    return builder.build()
  }
}

@Serializable
data class BrowseTree(
  val categories: List<BrowseCategory> = emptyList(),
) {
  fun findCategory(mediaId: String): BrowseCategory? =
    categories.find { it.mediaId == mediaId }

  fun findItem(mediaId: String): BrowseMediaItem? =
    categories.flatMap { findItemRecursive(it.items, mediaId) }.firstOrNull()

  fun findPlayableSiblings(mediaId: String): Pair<List<BrowseMediaItem>, Int>? {
    for (category in categories) {
      findPlayableSiblingsInList(category.items, mediaId)?.let { return it }
    }
    return null
  }

  fun changedParentCounts(
    updated: BrowseTree,
    rootId: String,
  ): List<Pair<String, Int>> {
    val changes = mutableListOf<Pair<String, Int>>()
    val oldRoot = categories.map { Triple(it.mediaId, it.title, it.childrenStyle) }
    val newRoot = updated.categories.map { Triple(it.mediaId, it.title, it.childrenStyle) }
    if (oldRoot != newRoot) {
      changes.add(rootId to updated.categories.size)
    }

    val oldParents = parentChildren()
    val newParents = updated.parentChildren()
    val parentIds = LinkedHashSet<String>().apply {
      addAll(oldParents.keys)
      addAll(newParents.keys)
    }
    parentIds.forEach { parentId ->
      if (oldParents[parentId] != newParents[parentId]) {
        changes.add(parentId to (newParents[parentId]?.size ?: 0))
      }
    }
    return changes
  }

  private fun parentChildren(): LinkedHashMap<String, List<BrowseMediaItem>> {
    val parents = linkedMapOf<String, List<BrowseMediaItem>>()
    categories.forEach { category ->
      parents[category.mediaId] = category.items.map { it.descriptor() }
      collectNestedParents(category.items, parents)
    }
    return parents
  }

  private fun collectNestedParents(
    items: List<BrowseMediaItem>,
    parents: LinkedHashMap<String, List<BrowseMediaItem>>,
  ) {
    items.forEach { item ->
      item.children?.let { children ->
        if (!item.isPlayable) {
          parents[item.mediaId] = children.map { it.descriptor() }
          collectNestedParents(children, parents)
        }
      }
    }
  }

  private fun BrowseMediaItem.descriptor() = copy(
    children = if (isBrowsable) emptyList() else null,
    childrenStyle = if (isBrowsable) childrenStyle else null,
  )

  companion object {
    fun fromReadableArray(data: ReadableArray): BrowseTree {
      val categories = mutableListOf<BrowseCategory>()
      for (i in 0 until data.size()) {
        val catMap = data.getMap(i) ?: continue
        val mediaId = catMap.getString("mediaId") ?: continue
        val title = catMap.getString("title") ?: continue
        val itemsArray = catMap.getArray("items") ?: continue

        val items = parseItems(itemsArray)
        categories.add(BrowseCategory(
          mediaId = mediaId, title = title, items = items,
          childrenStyle = BrowseChildrenStyle.fromReadableMap(catMap),
        ))
      }
      return BrowseTree(categories)
    }

    private fun parseItems(data: ReadableArray): List<BrowseMediaItem> {
      val items = mutableListOf<BrowseMediaItem>()
      for (i in 0 until data.size()) {
        val itemMap = data.getMap(i) ?: continue
        val mediaId = itemMap.getString("mediaId") ?: continue

        val children = if (itemMap.hasKey("children")) {
          itemMap.getArray("children")?.let { parseItems(it) }
        } else null

        items.add(BrowseMediaItem(
          mediaId = mediaId,
          url = if (itemMap.hasKey("url")) itemMap.getString("url") else null,
          title = if (itemMap.hasKey("title")) itemMap.getString("title") else null,
          artist = if (itemMap.hasKey("artist")) itemMap.getString("artist") else null,
          albumTitle = if (itemMap.hasKey("albumTitle")) itemMap.getString("albumTitle") else null,
          artworkUrl = if (itemMap.hasKey("artworkUrl")) itemMap.getString("artworkUrl") else null,
          duration = if (itemMap.hasKey("duration")) itemMap.getDouble("duration") else null,
          isLive = if (itemMap.hasKey("isLive")) itemMap.getBoolean("isLive") else null,
          extras = MediaItemExtras.parseJson(itemMap),
          children = children,
          childrenStyle = BrowseChildrenStyle.fromReadableMap(itemMap),
        ))
      }
      return items
    }

    private fun findItemRecursive(items: List<BrowseMediaItem>, mediaId: String): List<BrowseMediaItem> {
      for (item in items) {
        if (item.mediaId == mediaId) return listOf(item)
        val children = item.children
        if (children != null) {
          val found = findItemRecursive(children, mediaId)
          if (found.isNotEmpty()) return found
        }
      }
      return emptyList()
    }

    private fun findPlayableSiblingsInList(
      items: List<BrowseMediaItem>,
      mediaId: String,
    ): Pair<List<BrowseMediaItem>, Int>? {
      val playableSiblings = items.filter { it.isPlayable }
      val startIndex = playableSiblings.indexOfFirst { it.mediaId == mediaId }
      if (startIndex >= 0) {
        return playableSiblings to startIndex
      }
      for (item in items) {
        val children = item.children ?: continue
        findPlayableSiblingsInList(children, mediaId)?.let { return it }
      }
      return null
    }
  }
}
