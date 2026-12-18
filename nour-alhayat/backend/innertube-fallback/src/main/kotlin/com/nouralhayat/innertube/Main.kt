package com.nouralhayat.innertube

import com.metrolist.innertubex.InnerTube
import com.metrolist.innertubex.extraction.AudioQuality
import com.metrolist.innertubex.extraction.ContentHints
import com.metrolist.innertubex.extraction.InnerTubeExtractor
import com.metrolist.innertubex.extraction.YtConfigParserImpl
import com.metrolist.innertubex.cipher.PlayerConfigRepository
import com.metrolist.innertubex.cipher.RemotePlayerConfigStore
import com.metrolist.innertubex.cipher.YouTubeCipherService
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.server.application.call
import io.ktor.server.application.install
import io.ktor.server.cio.CIO
import io.ktor.server.engine.embeddedServer
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.response.respond
import io.ktor.server.routing.get
import io.ktor.server.routing.routing
import io.ktor.server.request.queryString
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.net.URLDecoder
import java.nio.charset.StandardCharsets

@Serializable
data class ResolvedMedia(val audioUrl: String? = null, val videoUrl: String? = null)

private fun queryParam(uri: String, name: String): String? = uri
    .substringAfter('?', "")
    .split('&')
    .asSequence()
    .map { it.split('=', limit = 2) }
    .firstOrNull { it.firstOrNull() == name }
    ?.getOrNull(1)
    ?.let { URLDecoder.decode(it, StandardCharsets.UTF_8) }

fun main() {
    embeddedServer(CIO, host = "127.0.0.1", port = 4400) {
        install(ContentNegotiation) { json(Json { encodeDefaults = false }) }
        routing {
            get("/resolve") {
                val videoId = queryParam(call.request.queryString(), "videoId")
                if (videoId.isNullOrBlank() || !videoId.matches(Regex("[A-Za-z0-9_-]{6,}"))) {
                    call.respond(ResolvedMedia())
                    return@get
                }
                val wantVideo = queryParam(call.request.queryString(), "type") == "video"
                val http = HttpClient(OkHttp)
                val innerTube = InnerTube(httpClient = http)
                try {
                    val configStore = RemotePlayerConfigStore(
                        httpClient = innerTube.httpClient,
                        repository = PlayerConfigRepository.disabled(),
                    )
                    val cipher = YouTubeCipherService(innerTube.httpClient, configStore)
                    val extractor = InnerTubeExtractor(
                        configParser = YtConfigParserImpl(innerTube.httpClient, innerTube, configStore, cipherService = cipher),
                        cipherService = cipher,
                        innerTube = innerTube,
                    )
                    val stream = extractor.extract(
                        videoId = videoId,
                        hints = ContentHints(wantVideo = wantVideo),
                        audioQuality = AudioQuality.HIGH,
                    )
                    call.respond(ResolvedMedia(stream?.audioUrl, stream?.videoUrl))
                } finally {
                    innerTube.close()
                    http.close()
                }
            }
        }
    }.start(wait = true)
}
