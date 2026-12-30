package dev.otherangle.mobile

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.media3.common.util.UnstableApi
import kotlinx.coroutines.delay
import java.util.Locale
import kotlin.math.*

private val Ink = Color(0xFF10101D)
private val Panel = Color(0xFF1C1C30)
private val Edge = Color(0xFF36364C)
private val Lime = Color(0xFFD1FF65)
private val Pale = Color(0xFFF4F3FF)
private val Soft = Color(0xFFB7B6CC)
private val Violet = Color(0xFFB6A9FF)
private val shape = RoundedCornerShape(19.dp)
private val scheme = darkColorScheme(primary = Lime, onPrimary = Ink, secondary = Violet, background = Ink,
    surface = Panel, surfaceVariant = Color(0xFF2E2C44), onSurface = Pale, onBackground = Pale, outline = Edge)

@UnstableApi
class MainActivity : ComponentActivity() {
    private val studio by viewModels<Studio>()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState); enableEdgeToEdge()
        setContent { MaterialTheme(colorScheme = scheme) { StudioApp(studio) } }
        if (savedInstanceState == null) deliverInvite(intent)
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); deliverInvite(intent) }
    internal fun deliverInvite(intent: Intent) {
        val raw = when (intent.action) {
            Intent.ACTION_SEND -> intent.getStringExtra(Intent.EXTRA_TEXT)
            Intent.ACTION_VIEW -> intent.data?.let { uri ->
                if (uri.scheme == "otherangle" && uri.host == "join") uri.fragment else null
            }
            else -> null
        }
        if (raw != null && raw.contains("#join=")) studio.incomingInvite = raw
    }
}

@Composable
private fun Headline(label: String, description: String) {
    Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
        Text(label, color=Pale, fontWeight=FontWeight.Bold, fontSize=31.sp, lineHeight=35.sp, letterSpacing=(-1).sp)
        Text(description, color=Soft, fontSize=15.sp, lineHeight=22.sp)
    }
}
@Composable
private fun Action(text: String, click: () -> Unit, primary: Boolean = false, enabled: Boolean = true, icon: ImageVector? = null) {
    val modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp)
    val content: @Composable RowScope.() -> Unit = {
        if (icon != null) { Icon(icon, null, modifier = Modifier.size(19.dp)); Spacer(Modifier.width(10.dp)) }
        Text(text, fontWeight = FontWeight.SemiBold)
    }
    if (primary) Button(click, modifier, enabled, shape = RoundedCornerShape(13.dp), content=content)
    else OutlinedButton(click, modifier, enabled, shape = RoundedCornerShape(13.dp),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = Pale), border = BorderStroke(1.dp, Edge), content=content)
}
@Composable
private fun Section(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().clip(shape).background(Panel).border(1.dp, Edge, shape).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp), content=content)
}
@Composable
private fun SmallText(text: String) = Text(text, color=Soft, fontSize=13.sp, lineHeight=19.sp)
private fun clock(ms: Int) = String.format(Locale.ROOT, "%02d:%04.1f", ms / 60_000, (ms % 60_000) / 1000.0)

@Composable
private fun DemoCover(enabled: Boolean, open: () -> Unit) {
    Box(Modifier.fillMaxWidth().height(170.dp).clip(shape).border(1.dp, Edge, shape)
        .clickable(enabled=enabled, onClickLabel="Play the two-camera demo", onClick=open)) {
        Row(Modifier.fillMaxSize()) {
            Image(painterResource(R.drawable.court_a), null, Modifier.weight(.42f).fillMaxHeight(),
                contentScale=ContentScale.Crop)
            Spacer(Modifier.width(2.dp).fillMaxHeight().background(Lime))
            Image(painterResource(R.drawable.court_b), null, Modifier.weight(.58f).fillMaxHeight(),
                contentScale=ContentScale.Crop)
        }
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Transparent, Color(0xDB100F21)))))
        Row(Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(15.dp),
            verticalAlignment=Alignment.CenterVertically, horizontalArrangement=Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(33.dp).background(Lime, RoundedCornerShape(50)),contentAlignment=Alignment.Center) {
                Icon(Icons.Filled.PlayArrow, null, tint=Ink)
            }
            Text("Try the two-camera demo",color=Color.White,fontWeight=FontWeight.Bold,fontSize=16.sp)
        }
    }
}
@UnstableApi
@Composable
fun StudioApp(s: Studio) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current
    var joinOpen by rememberSaveable { mutableStateOf(false) }
    var serverOpen by rememberSaveable { mutableStateOf(false) }
    var confirmClose by rememberSaveable { mutableStateOf(false) }
    var confirmForget by rememberSaveable { mutableStateOf(false) }
    var link by remember { mutableStateOf("") }
    LaunchedEffect(s.incomingInvite) {
        s.incomingInvite?.let { link = it; joinOpen = true; s.incomingInvite = null }
    }
    val sourcePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            if (s.room?.role == "owner") s.reconnectSource(uri) else s.chooseSource(uri)
        }
    }
    val targets = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { if (it.isNotEmpty()) s.search(it) }
    val packetPicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { it?.let(s::importPacket) }
    val packetSaver = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { it?.let(s::savePacket) }
    val excerptSaver = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("video/mp4")) { it?.let(s::saveExcerpt) }
    LaunchedEffect(s.room, lifecycle) {
        if (s.room != null) lifecycle.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            var wait = 2300L
            while (true) { wait = if (s.refresh()) 2300L else (wait*2).coerceAtMost(25_000); delay(wait) }
        }
    }
    fun back() {
        when (s.page) {
            Page.HOME -> Unit
            Page.ROOM -> s.home()
            Page.REPLAY, Page.SEARCH -> if (s.room != null) s.page=Page.ROOM
                else if (s.page==Page.REPLAY && s.hit!=null) s.page=Page.REVIEW
                else if (s.source != null) s.page=Page.SOURCE else s.clear()
            Page.REVIEW -> s.page=Page.SEARCH
            Page.SOURCE -> if (s.room!=null) s.cancelEdit() else s.clear()
        }
    }
    BackHandler(enabled=s.page != Page.HOME) { if (s.busy.isEmpty()) back() }
    val ok = s.busy.isEmpty()
    val scroll = key(s.page) { rememberScrollState() }
    Column(Modifier.fillMaxSize().background(Ink).safeDrawingPadding().verticalScroll(scroll).padding(horizontal=20.dp, vertical=14.dp),
        verticalArrangement=Arrangement.spacedBy(15.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment=Alignment.CenterVertically) {
            if (s.page != Page.HOME) IconButton(onClick={back()},enabled=ok) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Go back",tint=Pale) }
            else {
                Canvas(Modifier.size(29.dp)) {
                    drawLine(Lime,Offset(size.width*.12f,size.height*.8f), Offset(size.width*.52f,size.height*.2f), 5.dp.toPx())
                    drawLine(Lime,Offset(size.width*.46f,size.height*.8f), Offset(size.width*.73f,size.height*.40f), 5.dp.toPx())
                }; Spacer(Modifier.width(9.dp))
            }
            Text("Other Angle", color=Pale, fontWeight=FontWeight.Bold, fontSize=21.sp,letterSpacing=(-.6).sp)
            Spacer(Modifier.weight(1f))
            if (s.room!=null && s.page !in listOf(Page.ROOM, Page.HOME))
                TextButton(onClick={if (s.page==Page.SOURCE) s.cancelEdit() else s.page=Page.ROOM}, enabled=ok){ Text("Room") }
        }
        if (s.busy.isNotEmpty()) {
            LinearProgressIndicator(Modifier.fillMaxWidth(), color=Lime)
            Row(Modifier.fillMaxWidth(), verticalAlignment=Alignment.CenterVertically) {
                Text(s.busy,Modifier.weight(1f),color=Soft,fontSize=13.sp)
                if (s.busy.startsWith("Checking recording") || s.busy.startsWith("Sending approved") || s.busy.startsWith("Rendering"))
                    TextButton(onClick=s::pauseWork) { Text(if(s.transfer!=null) "Pause" else "Cancel") }
            }
        }
        if (s.error.isNotEmpty()) Text(s.error, color=MaterialTheme.colorScheme.error)
        if (s.info.isNotEmpty()) SmallText(s.info)
        when (s.page) {
            Page.HOME -> if (s.room != null) {
                val guest = s.room?.role == "guest"
                Headline("Your room is open", if (guest) "You can return to this request or withdraw the room for both people."
                    else "Return to your request to share the invitation or check for the other angle.")
                Section {
                    Action("Resume private room", {s.page = Page.ROOM}, true, ok)
                    Action(if (guest) "Withdraw room for both people" else "Close room for both people",
                        {confirmClose = true}, enabled = ok)
                }
            } else {
                Headline("Find the other angle.", "Choose five seconds from your video. Someone who filmed the same moment can find their shot by sound.")
                DemoCover(ok, s::demo)
                Action("Choose my video", {sourcePicker.launch(arrayOf("video/*"))}, true, ok, Icons.Filled.PlayArrow)
                Section {
                    Text("Have a request?", color=Pale,fontSize=20.sp,fontWeight=FontWeight.SemiBold)
                    SmallText("Check the recordings you choose. Preview the match before you share it.")
                    Action("Join with an invite link", {joinOpen=true}, enabled=ok)
                    Action("Open an offline .angle file", {packetPicker.launch(arrayOf("*/*"))},enabled=ok)
                }
            }
            Page.SOURCE -> {
                val rec=s.source ?: return@Column
                Headline("Choose your five seconds", rec.name)
                ClipPlayer(listOf(ViewAngle(rec.uri,s.startMs,"Your angle")))
                Section {
                    Text("Excerpt start", color=Pale,fontWeight=FontWeight.SemiBold)
                    var slider by remember(s.startMs) { mutableFloatStateOf(s.startMs.toFloat()) }
                    var exact by remember(s.startMs) { mutableStateOf(String.format(Locale.ROOT,"%.2f", s.startMs/1000.0)) }
                    Text("${clock(slider.toInt())}   –   ${clock(slider.toInt()+5000)}",color=Lime,fontSize=19.sp)
                    if(rec.durationMs>5000) Slider(value=slider, onValueChange={slider=it},
                        onValueChangeFinished={s.setStart(slider.roundToInt())}, valueRange=0f..(rec.durationMs-5000).toFloat(),enabled=ok)
                    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(exact,{exact=it},Modifier.weight(1f),label={Text("Start in seconds")},singleLine=true,
                            keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal))
                        TextButton(onClick={ val v=exact.replace(',','.').toDoubleOrNull()
                            if(v != null && v.isFinite() && v in 0.0..((rec.durationMs-5000)/1000.0)) s.setStart((v*1000).roundToInt())
                            else s.error="Choose a start with five seconds remaining."
                        },enabled=ok){Text("Set start")}
                    }
                }
                s.demoTarget?.let { sample ->
                    Action("Find the play from the other sideline", {s.search(listOf(sample))}, true, ok, Icons.Filled.Search)
                }
                Action(if (s.room==null) "Create invite" else "Update room request",
                    {if(s.room==null)serverOpen=true else s.create()},s.demoTarget==null,ok)
                if(s.room==null) Action("Search videos on this phone",s::compareLocal,enabled=ok)
                Action("Save offline request", {packetSaver.launch("moment.angle")},enabled=ok)
            }
            Page.SEARCH -> {
                Headline("Find this moment", "Select up to 12 videos, each five seconds to five minutes long. Search runs on this phone.")
                val outcome=s.result
                if(outcome!=null) {
                    Section {
                        val title=when(outcome.verdict){AudioMatch.Verdict.FOUND->"Moment found"
                            AudioMatch.Verdict.AMBIGUOUS->"Two possible moments"
                            AudioMatch.Verdict.ABSENT->"No reliable match"}
                        Text(title,fontWeight=FontWeight.Bold,fontSize=23.sp,color=if(outcome.verdict==AudioMatch.Verdict.ABSENT) Pale else Lime)
                        if(outcome.verdict==AudioMatch.Verdict.ABSENT) SmallText("Try different recordings or ask for a more distinctive sound.")
                        else {
                            if(outcome.verdict==AudioMatch.Verdict.AMBIGUOUS) SmallText("The sounds are close. Check both previews and choose the right moment.")
                            val options=if(outcome.verdict==AudioMatch.Verdict.FOUND) outcome.options.take(1) else outcome.options
                            options.forEach { h ->
                                val rec=s.recordings[h.source]
                                Text(rec.name,color=Pale,maxLines=2,overflow=TextOverflow.Ellipsis)
                                SmallText("${clock(h.startMs)}   ·   Sound score ${String.format(Locale.ROOT,"%.2f",h.score)}")
                                Action("Review at ${clock(h.startMs)}",{s.review(h)},enabled=ok)
                            }
                        }
                    }
                }
                Action(if(outcome==null) "Choose recordings to search" else "Choose other recordings",
                    {targets.launch(arrayOf("video/*"))},true,ok,Icons.Filled.Search)
                if(s.room?.role=="guest") Action("Search the demo sideline video",s::searchDemo,enabled=ok)
                if(s.room?.role=="guest") Action("Decline request",s::decline,enabled=ok)
            }
            Page.REVIEW -> {
                val h = s.hit ?: return@Column
                val rec = s.recordings[h.source]
                Headline(if(s.export==null)"Review this angle" else "Review the export",rec.name)
                val ex=s.export
                val view=if(ex!=null) ViewAngle(Uri.fromFile(ex),0,"Export") else ViewAngle(rec.uri,h.startMs,"Matched angle")
                ClipPlayer(listOf(view))
                Section {
                    Text("${clock(h.startMs)}   –   ${clock(h.startMs+5000)}",color=Lime,fontWeight=FontWeight.Bold,fontSize=22.sp)
                    SmallText(if(ex==null)"Check the cut. Only these five seconds are eligible for export."
                    else "Silent H.264 · ${"%.2f".format(Locale.ROOT,ex.length()/1_000_000.0)} MB · location and source tags removed")
                }
                if(ex==null) Action("Prepare five-second excerpt",s::prepare,true,ok)
                else {
                    if(s.room?.role=="guest") Action("Approve and send these five seconds",s::approve,true,ok)
                    Action("Save excerpt to device",{excerptSaver.launch("other-angle.mp4")},primary=s.room==null,enabled=ok)
                }
                if(s.source!=null) Action("Compare both angles",{s.page=Page.REPLAY},enabled=ok)
                Action("Back to search results",{s.page=Page.SEARCH},enabled=ok)
            }
            Page.REPLAY -> {
                val views=buildList {
                    s.source?.let { add(ViewAngle(it.uri,s.startMs,"Your angle")) }
                    s.delivered?.let { add(ViewAngle(Uri.fromFile(it),0,"Other angle")) } ?: s.hit?.let {
                        add(ViewAngle(s.recordings[it.source].uri,it.startMs,"Other angle"))
                    }
                }
                Headline("Replay the moment", "Switch views at the same point in the five-second excerpt.")
                ClipPlayer(views)
            }
            Page.ROOM -> {
                val owner=s.room?.role=="owner"
                val state=s.status?.state
                Headline(if(owner)"Your private room" else "Requested angle",when(state){
                    "ready"-> "The approved five seconds are ready."
                    "declined"-> "The request was declined."
                    "uploading"-> "The approved excerpt is being transferred."
                    else-> if(owner)"Share the invitation with the person who filmed the other view." else "Choose recordings to check, or decline the request."
                })
                if(owner && s.invite.isNotEmpty()) {
                    Section {
                        SmallText("Anyone with the invitation can open the sound request. Sharing opens another app.")
                        Action("Copy invitation",{val c=context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            val clip=ClipData.newPlainText("Other Angle invitation",s.invite)
                            if(android.os.Build.VERSION.SDK_INT>=33) clip.description.extras=android.os.PersistableBundle().apply {
                                putBoolean(android.content.ClipDescription.EXTRA_IS_SENSITIVE,true) }
                            c.setPrimaryClip(clip); s.info="Invitation copied."},enabled=ok)
                        Action("Share invitation…",{context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                            .putExtra(Intent.EXTRA_TEXT,s.invite),"Share invitation"))},enabled=ok)
                    }
                }
                if(owner && state=="ready") Action("Open verified replay",s::receive,true,ok)
                if(owner && state in listOf("waiting","declined") && s.source!=null)
                    Action("Choose a different five seconds",{s.page=Page.SOURCE},enabled=ok)
                if(!owner && state=="waiting" && s.transfer==null) {
                    Action("Search selected recordings",{s.page=Page.SEARCH},true,ok)
                    Action("Decline request",s::decline,enabled=ok)
                }
                if(!owner && s.transfer!=null && state!="ready") Action("Resume approved upload",s::retry,true,ok)
                if (owner) Action("Reconnect original video", {sourcePicker.launch(arrayOf("video/*"))}, enabled=ok)
                Action("Return to home", s::home, enabled=ok)
                Action(if (owner) "Close room for both people" else "Withdraw room for both people",{confirmClose=true},enabled=ok)
                Action("Forget this room on this phone",{confirmForget=true},enabled=ok)
            }
        }
        Spacer(Modifier.height(18.dp))
    }
    if(joinOpen || serverOpen) {
        val joining=joinOpen
        AlertDialog(onDismissRequest={joinOpen=false;serverOpen=false},
            title={Text(if(joining)"Join a private room" else "Connect to a server")},
            text={Column(verticalArrangement=Arrangement.spacedBy(10.dp)){
                SmallText(if(joining)"Paste the complete invitation, including the part after #join=."
                    else "Use the address of your Other Angle server. The invite sends a sound description; your original stays here.")
                if (joining && link.isNotBlank()) {
                    val destination = runCatching { Room.parse(link).base }.getOrNull()
                    if (destination != null) SmallText("Joining will contact $destination. Continue only if you recognize this server.")
                }
                OutlinedTextField(if(joining)link else s.server,{if(joining)link=it else s.server=it},label={Text(if(joining)"Invitation link" else "Server URL")},
                    singleLine=true,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Uri))
            }},
            confirmButton={TextButton(onClick={if(joining)s.join(link) else s.create(); joinOpen=false;serverOpen=false}){Text(if(joining)"Join" else "Create invite")}},
            dismissButton={TextButton(onClick={joinOpen=false;serverOpen=false}){Text("Cancel")}})
    }
    if(confirmClose || confirmForget) AlertDialog(onDismissRequest={confirmClose=false;confirmForget=false},
        title={Text(if(confirmForget)"Forget this room?" else "Close this room?")},
        text={Text(if(confirmForget)"Delete this phone’s room key and private files. The invitation may keep working until expiry. You will lose the ability to close the room from this phone." else
            "Both people lose access. A copy someone already downloaded will stay on their device.")},
        confirmButton={TextButton(onClick={if(confirmForget)s.clear() else s.closeRoom();confirmClose=false;confirmForget=false}){Text(if(confirmForget)"Forget room" else "Close room")}},
        dismissButton={TextButton(onClick={confirmClose=false;confirmForget=false}){Text("Keep room")}})
}
