package dev.otherangle.mobile

import android.content.Context
import android.net.Uri
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
import java.io.File
import kotlinx.coroutines.*
import kotlin.math.*

data class ViewAngle(val uri: Uri, val startMs: Int, val label: String, val track: Char = 'A',
                     val originalAudio: Boolean = false)

internal fun assetAngle(context: Context, key: String) = Uri.parse("android.resource://${context.packageName}/raw/$key")

/** Match only app-owned copies and packaged resources. A user file can have
 * the same name as a sample without having been recorded by that camera. */
internal fun isSampleCamera(context: Context, uri: Uri, name: String): Boolean {
    val privateCopy=Uri.fromFile(File(context.noBackupFilesDir, "other-angle/$name.mp4"))
    return uri==assetAngle(context,name) || uri==privateCopy
}

private fun bakedPrefix(context: Context, a: ViewAngle): String? {
    if(isSampleCamera(context,a.uri,"launch_a") && a.startMs==0) return "launch_a"
    if(isSampleCamera(context,a.uri,"launch_b")) return when(a.startMs) {
        7340 -> "launch_b"
        0 -> "launch_b_head"
        else -> null
    }
    return null
}

private fun posterId(context: Context, name: String, kind: String) =
    context.resources.getIdentifier("${name}_$kind", "drawable", context.packageName)

@Composable
private fun frames(view: ViewAngle, baked: String?): MediaFrames {
    val context = LocalContext.current
    val fallback = remember(baked, view) {
        if (baked == null) MediaFrames() else {
            // The bundled project is constant 30 fps. Include the frame covering
            // the cut start and then each presentation timestamp strictly inside it.
            val start = view.startMs * 30 / 1000
            val times = (start..start + 153).map { (it * 1_000_000.0 / 30).roundToLong() }
            MediaFrames(frameStops(times, view.startMs))
        }
    }
    val result by produceState(fallback, view, baked) {
        value = fallback
        if (baked == null) value = withContext(Dispatchers.IO) {
            val scope = this
            readFrames(context, view) { scope.ensureActive() }
        }
    }
    return result
}

@Composable
private fun hasOriginalSound(view: ViewAngle, baked: String?): Boolean {
    if (!view.originalAudio) return false
    // These three shipped windows have a measured audible NASA countdown.
    if (baked != null) return true
    val context = LocalContext.current
    val audible by produceState(false, view) {
        value = false
        value = withContext(Dispatchers.IO) {
            val scope = this
            LocalMedia.hasAudibleExcerpt(context, view.uri, view.startMs) { scope.ensureActive() }
        }
    }
    return audible
}

private val playbackAudio = AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build()

@UnstableApi
internal fun ExoPlayer.originalSound(enabled: Boolean) {
    if (!enabled) volume = 0f
    trackSelectionParameters = trackSelectionParameters.buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_AUDIO,!enabled).build()
    setAudioAttributes(playbackAudio, enabled)
    if (enabled) volume = 1f
}

@Composable
private fun SoundButton(enabled: Boolean, toggle: (Boolean) -> Unit) {
    IconToggleButton(checked=enabled, onCheckedChange=toggle,
        modifier=Modifier.size(48.dp).semantics {
            contentDescription = if(enabled) "Mute original audio" else "Unmute original audio"
            stateDescription = if(enabled) "Original audio on" else "Original audio off"
        }) {
        Icon(painterResource(if(enabled) R.drawable.ic_sound_on else R.drawable.ic_sound_off),
            contentDescription=null,modifier=Modifier.size(19.dp),tint=if(enabled) Yellow else Soft)
    }
}

private enum class Symbol { PREVIOUS, PLAY, PAUSE, NEXT }

@Composable
private fun TransportButton(symbol: Symbol, label: String, onClick: () -> Unit) {
    IconButton(onClick, Modifier.size(48.dp).semantics { contentDescription = label }) {
        Canvas(Modifier.size(20.dp)) {
            val w = size.width; val h = size.height
            fun triangle(x1: Float, x2: Float) = drawPath(Path().apply {
                moveTo(w*x1, h*.14f); lineTo(w*x2, h*.5f); lineTo(w*x1,h*.86f); close()
            }, Pale)
            fun bar(x: Float) = drawRect(Pale, Offset(w*x,h*.14f), Size(w*.11f,h*.72f))
            when (symbol) {
                Symbol.PLAY -> triangle(.28f,.85f)
                Symbol.PAUSE -> { bar(.28f); bar(.6f) }
                Symbol.NEXT -> { triangle(.16f,.69f); bar(.76f) }
                Symbol.PREVIOUS -> { triangle(.84f,.31f); bar(.13f) }
            }
        }
    }
}

@Composable
private fun TrackStrip(data: MediaFrames, baked: String?, modifier: Modifier) {
    val context = LocalContext.current
    val id = remember(baked) { baked?.let { posterId(context,it,"strip") } ?: 0 }
    Box(modifier.background(Raised)) {
        if (id != 0) Image(painterResource(id), null, Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds)
        else Row(Modifier.fillMaxSize()) {
            data.strip.forEach { bitmap ->
                Box(Modifier.weight(1f).fillMaxHeight()) {
                    if (bitmap != null) Image(bitmap.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                }
            }
        }
    }
}

@Composable
private fun CutTimeline(angles: List<ViewAngle>, inspected: List<MediaFrames>, baked: List<String?>, selected: Int,
                        position: Int, changeAngle: (Int) -> Unit, seek: (Int) -> Unit) {
    val onSeek by rememberUpdatedState(seek)
    val rail = 28.dp
    Row(Modifier.fillMaxWidth().padding(horizontal = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Text("Timeline", color = Soft, fontSize = 12.sp, fontWeight = FontWeight.Medium)
        Spacer(Modifier.weight(1f))
        Text("5.000 s", color = Soft, fontSize = 11.sp, fontFamily = FontFamily.Monospace)
    }
    Row(Modifier.fillMaxWidth().padding(start=6.dp,end=12.dp,bottom=9.dp)) {
        Column(Modifier.width(rail)) {
            Spacer(Modifier.height(23.dp))
            angles.forEachIndexed { index, view ->
                val active = index == selected
                Box(Modifier.fillMaxWidth().height(40.dp).semantics { this.selected = active }.clickable(onClickLabel="Select angle ${view.track}") { changeAngle(index) },
                    contentAlignment=Alignment.Center) {
                    Text(view.track.toString(),fontFamily=FontFamily.Monospace,fontWeight=FontWeight.Bold,
                        fontSize=12.sp,color=if(index==selected) Yellow else Blue)
                }
            }
        }
        BoxWithConstraints(Modifier.weight(1f)) {
            val width = maxWidth
            Column(Modifier.fillMaxWidth()) {
                Row(Modifier.fillMaxWidth().height(16.dp), horizontalArrangement=Arrangement.SpaceBetween) {
                    (0..5).forEach { Text("${it}s",color=Soft,fontSize=10.sp,fontFamily=FontFamily.Monospace,lineHeight=12.sp) }
                }
                Canvas(Modifier.fillMaxWidth().height(7.dp)) {
                    for (n in 0..20) {
                        val x=size.width*n/20f; val line=if(n%4==0) size.height else size.height*.45f
                        drawLine(Edge,Offset(x,size.height-line),Offset(x,size.height),1.dp.toPx())
                    }
                }
                angles.forEachIndexed { i,_ ->
                    TrackStrip(inspected[i],baked[i],Modifier.fillMaxWidth().height(40.dp).padding(vertical=2.dp)
                        .clip(RoundedCornerShape(3.dp)).border(if(i==selected) 2.dp else 1.dp,
                            if(i==selected) Yellow else Edge,RoundedCornerShape(3.dp)))
                }
            }
            Box(Modifier.matchParentSize().semantics {
                contentDescription = "Timeline playhead"
                progressBarRangeInfo = ProgressBarRangeInfo(position.toFloat(),0f..CUT_MS.toFloat())
                setProgress { value -> onSeek(value.roundToInt().coerceIn(0,CUT_MS)); true }
            }.pointerInput(Unit) {
                detectTapGestures { point -> onSeek((point.x / size.width * CUT_MS).roundToInt().coerceIn(0,CUT_MS)) }
            }.pointerInput(Unit) {
                detectHorizontalDragGestures(onDragStart = {
                    onSeek((it.x / size.width * CUT_MS).roundToInt().coerceIn(0,CUT_MS))
                }) { touch,_ -> touch.consume(); onSeek((touch.position.x / size.width * CUT_MS).roundToInt().coerceIn(0,CUT_MS)) }
            })
            Canvas(Modifier.offset(x=(width-1.dp)*(position.coerceIn(0,CUT_MS).toFloat()/CUT_MS))
                .width(1.dp).height((19+angles.size*40).dp).align(Alignment.BottomStart)) {
                drawLine(Color.White, Offset(0f,0f), Offset(0f,size.height), 1.3.dp.toPx())
                drawPath(Path().apply {moveTo(-3.dp.toPx(),0f);lineTo(3.dp.toPx(),0f);lineTo(0f,5.dp.toPx());close()},Color.White)
            }
        }
    }
}

@UnstableApi
@Composable
fun ClipPlayer(angles: List<ViewAngle>, modifier: Modifier = Modifier, initialMs: Int = 0, actions: (@Composable () -> Unit)? = null) {
    if (angles.isEmpty()) return
    key(angles) { EditorViewer(angles, modifier, initialMs, actions) }
}

@UnstableApi
@Composable
private fun EditorViewer(angles: List<ViewAngle>, modifier: Modifier, initialMs: Int, actions: (@Composable () -> Unit)?) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    var selected by rememberSaveable { mutableIntStateOf(0) }
    var position by rememberSaveable { mutableIntStateOf(initialMs) }
    val baked = remember(angles){ angles.map { bakedPrefix(context,it) } }
    val inspected = angles.mapIndexed { i, a -> key(a) { frames(a,baked[i]) } }
    val audible=angles.mapIndexed { i,a -> key(a) { hasOriginalSound(a,baked[i]) } }
    val angle = angles[selected]
    var soundOn by remember { mutableStateOf(false) }
    var player by remember { mutableStateOf<ExoPlayer?>(null) }
    var firstFrame by remember { mutableStateOf(false) }
    var playing by remember { mutableStateOf(false) }
    var requestedPlay by remember { mutableStateOf(false) }
    var failure by remember { mutableStateOf("") }

    fun load(p: ExoPlayer, index: Int, at: Int) {
        val view=angles[index]
        firstFrame=false; failure=""
        val clip = MediaItem.ClippingConfiguration.Builder().setStartPositionMs(view.startMs.toLong())
            .setEndPositionMs(view.startMs.toLong()+CUT_MS).build()
        p.setMediaItem(MediaItem.Builder().setUri(view.uri).setClippingConfiguration(clip).build(),at.toLong())
        p.prepare()
    }
    fun transport(): ExoPlayer {
        player?.let { return it }
        return ExoPlayer.Builder(context).setHandleAudioBecomingNoisy(true).build().also { p ->
            p.originalSound(soundOn && audible[selected])
            p.setSeekParameters(SeekParameters.EXACT)
            p.addListener(object:Player.Listener {
                override fun onRenderedFirstFrame() { firstFrame=true }
                override fun onIsPlayingChanged(isPlaying: Boolean) { playing=isPlaying }
                override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) { requestedPlay=playWhenReady }
                override fun onPlaybackStateChanged(state: Int) {
                    if(state==Player.STATE_ENDED) { position=CUT_MS; p.pause() }
                }
                override fun onPlayerError(error: PlaybackException) { failure="This device could not play the video."; p.pause() }
            })
            player=p; load(p,selected,position)
        }
    }
    fun seek(at: Int) {
        val next=at.coerceIn(0,CUT_MS)
        position=next
        player?.let { it.pause(); it.seekTo(next.toLong()) }
    }
    fun switch(i: Int) {
        if (i==selected) return
        val p=player
        val resume=p?.playWhenReady==true && p.playbackState!=Player.STATE_ENDED
        if (p!=null) {
            // currentPosition is relative to the clipped item even while paused
            // or buffering. Snapshot it before resetting the renderer or item.
            position=p.currentPosition.toInt().coerceIn(0,CUT_MS)
            p.originalSound(false)
            p.pause()
        }
        selected=i
        if (!audible[i]) soundOn=false
        if (p==null) firstFrame=false else {
            load(p,i,position)
            p.originalSound(soundOn && audible[i])
            if (resume) p.play()
        }
    }
    DisposableEffect(player,lifecycle) {
        val p=player
        val observer=LifecycleEventObserver { _, event ->
            if(event==Lifecycle.Event.ON_PAUSE || event==Lifecycle.Event.ON_STOP) {
                soundOn=false
                p?.let {
                    position=it.currentPosition.toInt().coerceIn(0,CUT_MS)
                    it.originalSound(false)
                    it.pause()
                }
            }
        }
        lifecycle.lifecycle.addObserver(observer)
        onDispose { lifecycle.lifecycle.removeObserver(observer); p?.release() }
    }
    LaunchedEffect(playing) {
        while(playing) { position=player?.currentPosition?.toInt()?.coerceIn(0,CUT_MS) ?: position; delay(45) }
    }

    val data=inspected[selected]
    val prefix=baked[selected]
    val poster=remember(prefix,position) {
        if (prefix==null) 0 else when (position) {
            0 -> posterId(context,prefix,"preview")
            2334 -> if(prefix=="launch_b_head") posterId(context,prefix,"selected")
                    else context.resources.getIdentifier(prefix,"drawable",context.packageName)
            else -> 0
        }
    }
    val frameTick = if (playing) -1 else position
    var readComplete by remember(angle,frameTick) { mutableStateOf(false) }
    val still by produceState<android.graphics.Bitmap?>(null,angle,frameTick,poster,data.stops) {
        value=null
        if(frameTick>0 && poster==0) {
            delay(65)
            val stops=data.stops
            val found=stops.binarySearch(frameTick.coerceAtMost(CUT_MS-1))
            val at=if(stops.isEmpty()) frameTick.coerceAtMost(CUT_MS-1)
                   else stops[(if(found<0) -found-2 else found).coerceIn(stops.indices)]
            value=withContext(Dispatchers.IO) { readStill(context,angle,at) }
            readComplete=true
        }
    }
    val surface: @Composable (Modifier) -> Unit = { pane ->
        Box(pane.aspectRatio(16f/9).background(Color.Black)) {
            val p=player
            if (p!=null) AndroidView(factory = { PlayerView(it).apply {
                useController=false; resizeMode=AspectRatioFrameLayout.RESIZE_MODE_FIT
                this.player=p
                importantForAccessibility=android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO
            } }, modifier=Modifier.fillMaxSize())
            if (!firstFrame || !playing && (still!=null || poster!=0)) {
                if (poster!=0) Image(painterResource(poster),angle.label,Modifier.fillMaxSize(),contentScale=ContentScale.Fit)
                else {
                    val frame=still ?: data.poster?.takeIf { position==0 }
                    if(frame!=null) Image(frame.asImageBitmap(),angle.label,Modifier.fillMaxSize(),contentScale=ContentScale.Fit)
                    else if(p==null) Text(if(readComplete || position==0 && data.stops.isNotEmpty()) "Press play to preview" else "Loading frame…",
                        Modifier.align(Alignment.Center),color=Soft,fontSize=13.sp)
                }
            }
            Text("${angle.track} · ${angle.label}",Modifier.align(Alignment.BottomStart).padding(8.dp).background(Color(0xDB131314),
                RoundedCornerShape(3.dp)).padding(horizontal=6.dp,vertical=3.dp),color=Pale,fontSize=11.sp,fontWeight=FontWeight.Medium)
        }
    }
    val controls: @Composable (Modifier) -> Unit = { pane ->
        Column(pane.background(Panel)) {
        Row(Modifier.fillMaxWidth().padding(horizontal=10.dp),verticalAlignment=Alignment.CenterVertically) {
            Text(timecode(position),modifier=Modifier.weight(1f),fontFamily=FontFamily.Monospace,color=Pale,fontSize=15.sp,
                fontWeight=FontWeight.Medium,maxLines=1,overflow=TextOverflow.Clip)
            if (audible[selected]) SoundButton(soundOn) { enabled ->
                soundOn=enabled && lifecycle.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
                player?.originalSound(soundOn)
            }
            val exact=data.stops.size>1
            TransportButton(Symbol.PREVIOUS, if(exact) "Previous frame" else "Back 100 milliseconds") { seek(adjacentFrame(data.stops,position,false)) }
            TransportButton(if(requestedPlay) Symbol.PAUSE else Symbol.PLAY, if(requestedPlay) "Pause" else "Play excerpt") {
                val p=transport()
                if(p.playWhenReady && p.playbackState != Player.STATE_ENDED) {
                    position=p.currentPosition.toInt().coerceIn(0,CUT_MS)
                    p.pause()
                }
                else { if(position>=CUT_MS) seek(0); p.play() }
            }
            TransportButton(Symbol.NEXT,if(exact) "Next frame" else "Forward 100 milliseconds") { seek(adjacentFrame(data.stops,position,true)) }
        }
        HorizontalDivider(color=Edge)
        Spacer(Modifier.height(8.dp))
        CutTimeline(angles,inspected,baked,selected,position,::switch,::seek)
        if(angles.size>1) Row(Modifier.fillMaxWidth().padding(horizontal=8.dp), horizontalArrangement=Arrangement.spacedBy(4.dp)) {
            angles.forEachIndexed { i,a ->
                val active=i==selected
                TextButton({switch(i)},Modifier.weight(1f).semantics { this.selected=active }) {
                Text("${a.track}  ${a.label}",color=if(i==selected) Yellow else Soft,
                    maxLines=1,overflow=TextOverflow.Ellipsis,fontSize=12.sp)
            } }
        }
        if(failure.isNotEmpty()) Text(failure,Modifier.padding(8.dp),color=Soft,fontSize=12.sp)
        }
    }
    val config=LocalConfiguration.current
    if(config.screenWidthDp>=650 && config.screenWidthDp>config.screenHeightDp) {
        Row(modifier.fillMaxWidth().background(Panel),verticalAlignment=Alignment.CenterVertically) {
            surface(Modifier.weight(.58f))
            Column(Modifier.weight(.42f)) {
                controls(Modifier.fillMaxWidth())
                if(actions!=null) Box(Modifier.fillMaxWidth().padding(8.dp)) { actions() }
            }
        }
    } else Column(modifier.fillMaxWidth().background(Panel)) {
        surface(Modifier.fillMaxWidth())
        controls(Modifier.fillMaxWidth())
        if(actions!=null) Box(Modifier.fillMaxWidth().background(Ink).padding(top=10.dp)) { actions() }
    }
}
