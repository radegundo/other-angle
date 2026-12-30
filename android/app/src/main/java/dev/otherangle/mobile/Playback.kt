package dev.otherangle.mobile

import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.*
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView

data class ViewAngle(val uri: Uri, val startMs: Int, val label: String)

@UnstableApi
@Composable
fun ClipPlayer(angles: List<ViewAngle>, modifier: Modifier = Modifier) {
    if (angles.isEmpty()) return
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val identity = angles.map { it.uri to it.startMs }
    var selected by remember(identity) { mutableIntStateOf(0) }
    var failure by remember(identity) { mutableStateOf("") }
    val player = remember {
        ExoPlayer.Builder(context).build().apply {
            volume = 0f
            trackSelectionParameters = trackSelectionParameters.buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, true).build()
            setSeekParameters(SeekParameters.EXACT)
            repeatMode = Player.REPEAT_MODE_ONE
        }
    }
    DisposableEffect(player, owner) {
        val observer = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_STOP) player.pause() }
        val listener = object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) { failure = "This device could not play the video." }
        }
        owner.lifecycle.addObserver(observer); player.addListener(listener)
        onDispose { owner.lifecycle.removeObserver(observer); player.removeListener(listener); player.release() }
    }
    var previous by remember { mutableStateOf<List<Pair<Uri, Int>>?>(null) }
    LaunchedEffect(identity, selected) {
        val same = previous == identity
        val position = if (same) player.currentPosition.coerceIn(0, 4950) else 0
        val wasPlaying = same && player.playWhenReady
        val a = angles[selected]
        val clip = MediaItem.ClippingConfiguration.Builder().setStartPositionMs(a.startMs.toLong())
            .setEndPositionMs(a.startMs + 5000L).build()
        player.setMediaItem(MediaItem.Builder().setUri(a.uri).setClippingConfiguration(clip).build(), position)
        player.prepare()
        player.playWhenReady = wasPlaying
        previous = identity; failure = ""
    }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        AndroidView(factory = {
            PlayerView(it).apply {
                this.player = player
                useController = true
                setShowPreviousButton(false); setShowNextButton(false)
                setShowFastForwardButton(false); setShowRewindButton(false)
                controllerShowTimeoutMs = 2200
                resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                contentDescription = "Silent five-second video preview"
            }
        }, modifier = Modifier.fillMaxWidth().aspectRatio(16f/9).clip(RoundedCornerShape(16.dp)).background(Color.Black))
        if (angles.size > 1) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                angles.forEachIndexed { index, angle ->
                    FilterChip(selected = selected == index, onClick = { selected = index }, label = { Text(angle.label) })
                }
            }
        }
        if (failure.isNotEmpty()) Text(failure, color = MaterialTheme.colorScheme.error)
    }
}
