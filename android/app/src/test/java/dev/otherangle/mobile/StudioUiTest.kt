package dev.otherangle.mobile

import android.graphics.Bitmap
import android.graphics.Canvas
import java.io.File
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.media3.common.C
import androidx.media3.exoplayer.ExoPlayer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.Assert.assertTrue
import org.junit.Assert.assertNotNull
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.media3.common.util.UnstableApi
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@UnstableApi
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w390dp-h844dp-port")
class StudioUiTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()

    @Test fun roomBackAndResumeKeepWithdrawalWithinReach() {
        MockWebServer().use { server ->
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest) = MockResponse().setBody("""{"state":"waiting","revision":1}""")
            }
            server.start()
            val studio = ViewModelProvider(ui.activity)[Studio::class.java]
            ui.runOnIdle {
                studio.packet = ByteArray(AudioMatch.BYTES)
                studio.room = Room(server.url("/").toString().trimEnd('/'), "a".repeat(32), "b".repeat(43), "guest")
                studio.page = Page.ROOM
            }
            ui.onNodeWithContentDescription("Go back").performClick()
            ui.onNodeWithText("Withdraw room for both people").assertHasClickAction()
            ui.onNodeWithText("Resume private room").performClick()
            ui.onNodeWithText("Requested angle").assertExists()
            ui.onNodeWithText("Return to home").performScrollTo().performClick()
            ui.onNodeWithText("Withdraw room for both people").assertHasClickAction()
            ui.runOnIdle { assertNotNull(studio.room); studio.clear() }
        }
    }

    private fun capture(name: String) {
        ui.runOnIdle {
            val root = ui.activity.window.decorView
            val bitmap = Bitmap.createBitmap(root.width,root.height,Bitmap.Config.ARGB_8888)
            root.draw(Canvas(bitmap))
            val output = File("build/reports/$name.png")
            requireNotNull(output.parentFile).mkdirs()
            output.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG,100,it) }
            bitmap.recycle()
        }
    }

    @Test fun homeIsAnEditableProjectWithAccessibleFrameAndTimelineControls() {
        ui.onNodeWithText("Import my video").assertIsDisplayed()
        ui.onNodeWithText("Match by sound").assertIsDisplayed()
        ui.onNodeWithText("00:02.334").assertIsDisplayed()
        ui.onNodeWithText("0s").assertIsDisplayed()
        ui.onNodeWithText("5s").assertIsDisplayed()
        for (control in listOf("Previous frame","Play excerpt","Next frame")) {
            ui.onNodeWithContentDescription(control).assertWidthIsAtLeast(48.dp).assertHeightIsAtLeast(48.dp)
        }
        capture("other-angle-home")
        ui.onNodeWithContentDescription("Next frame").performClick()
        ui.onNodeWithText("00:02.367").assertIsDisplayed()
        ui.onNodeWithContentDescription("Previous frame").performClick()
        ui.onNodeWithText("00:02.334").assertIsDisplayed()
        ui.onNodeWithContentDescription("Timeline playhead").performSemanticsAction(SemanticsActions.SetProgress) { it(1300f) }
        ui.onNodeWithText("00:01.300").assertIsDisplayed()
        ui.onNodeWithText(CAMERA_B).performClick()
        ui.onNodeWithText("B · $CAMERA_B").assertIsDisplayed()
        ui.onNodeWithText("Join room").performScrollTo().assertIsDisplayed()
        ui.onNodeWithText("Open .angle").assertExists()
    }

    @Test fun sourceSoundStartsOffAndResetsWhenTheAppLeavesTheForeground() {
        val off=ui.onNodeWithContentDescription("Unmute original audio")
        off.assertIsOff().assertWidthIsAtLeast(48.dp).performClick()
        ui.onNodeWithContentDescription("Mute original audio").assertIsOn().performClick()
        off.assertIsOff().performClick()
        ui.activityRule.scenario.moveToState(Lifecycle.State.STARTED)
        ui.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        off.assertIsOff()
    }

    @Test fun receivedAndReviewWindowsStaySilentAndAngleSwitchPreservesTheCursor() {
        val studio=ViewModelProvider(ui.activity)[Studio::class.java]
        val copy=File(ui.activity.cacheDir,"test-delivery.mp4")
        // Deliberately use an audio-bearing file in the delivery role.
        ui.activity.resources.openRawResource(R.raw.launch_b).use { input -> copy.outputStream().use { input.copyTo(it) } }
        ui.runOnIdle {
            val a=assetAngle(ui.activity,"launch_a")
            val b=assetAngle(ui.activity,"launch_b")
            studio.source=Recording(a,CAMERA_A,6000)
            studio.demoTarget=b
            studio.delivered=copy
            studio.status=Status("ready",1,null,null,copy.length(),"video/mp4",null,8240)
            studio.recordings=listOf(Recording(b,CAMERA_B,14000))
            studio.hit=AudioMatch.Hit(0,7340,.98746071)
            studio.page=Page.REPLAY
        }
        try {
            ui.onNodeWithContentDescription("Unmute original audio").performClick()
            ui.onNodeWithContentDescription("Timeline playhead").performSemanticsAction(SemanticsActions.SetProgress){it(1200f)}
            ui.onNodeWithText("B  Other angle").performClick()
            ui.onNodeWithText("B · Other angle").assertIsDisplayed()
            ui.onNodeWithText("00:08.240").assertIsDisplayed()
            ui.onNodeWithText("Review matched excerpt").assertDoesNotExist()
            ui.onNodeWithText("00:01.200").assertIsDisplayed()
            ui.onNodeWithContentDescription("Unmute original audio").assertDoesNotExist()
            ui.onNodeWithContentDescription("Mute original audio").assertDoesNotExist()
            ui.onNodeWithText("A  $CAMERA_A").performClick()
            ui.onNodeWithText("00:01.200").assertIsDisplayed()
            ui.onNodeWithContentDescription("Unmute original audio").assertIsOff()
            ui.runOnIdle { studio.page=Page.REVIEW }
            ui.onNodeWithContentDescription("Unmute original audio").assertDoesNotExist()
            ui.onNodeWithContentDescription("Mute original audio").assertDoesNotExist()
            ui.runOnIdle { studio.export=copy }
            ui.onNodeWithText("Review the export").assertIsDisplayed()
            ui.onNodeWithContentDescription("Unmute original audio").assertDoesNotExist()
            ui.runOnIdle { studio.source=null; studio.page=Page.REPLAY }
            ui.onNodeWithText("Received angle").assertIsDisplayed()
            ui.onNodeWithText("B · Other angle").assertIsDisplayed()
            ui.onNodeWithText("B · $CAMERA_B").assertDoesNotExist()
            ui.onNodeWithContentDescription("Unmute original audio").assertDoesNotExist()
        } finally { copy.delete() }
    }

    @Test fun importedMatchWithSampleFilenameKeepsItsOwnTrackIdentity() {
        val studio=ViewModelProvider(ui.activity)[Studio::class.java]
        val file=File(ui.activity.cacheDir,"launch_b.mp4")
        ui.activity.resources.openRawResource(R.raw.launch_b).use { input -> file.outputStream().use { input.copyTo(it) } }
        try {
            ui.runOnIdle {
                val a=assetAngle(ui.activity,"launch_a")
                studio.source=Recording(a,CAMERA_A,6000)
                studio.demoTarget=assetAngle(ui.activity,"launch_b")
                studio.recordings=listOf(Recording(android.net.Uri.fromFile(file),"launch_b.mp4",14000))
                studio.hit=AudioMatch.Hit(0,7340,.5)
                studio.page=Page.REPLAY
            }
            ui.onNodeWithText("B  Matched angle").performClick()
            ui.onNodeWithText("B · Matched angle").assertIsDisplayed()
            ui.onNodeWithText("B  $CAMERA_B").assertDoesNotExist()
            ui.onNodeWithText("Matched angles").assertIsDisplayed()
        } finally { file.delete() }
    }

    @Test fun media3SilencesBothTheTrackAndOutputWhenSoundIsDisabled() {
        ui.runOnIdle {
            val player=ExoPlayer.Builder(ui.activity).build()
            try {
                for (enable in listOf(false,true,false)) {
                    player.originalSound(enable)
                    assertEquals(if(enable) 1f else 0f,player.volume,0f)
                    assertEquals(!enable,C.TRACK_TYPE_AUDIO in player.trackSelectionParameters.disabledTrackTypes)
                    assertFalse(player.playWhenReady)
                }
            } finally { player.release() }
        }
    }

    @Test fun timelineHandlesBothTapsAndHorizontalDrags() {
        val track=ui.onNodeWithContentDescription("Timeline playhead")
        fun cursor() = track.fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current
        track.performTouchInput { click(percentOffset(.25f,.65f)) }
        assertTrue("A quarter-track tap should seek to 1.25s",cursor() in 1220f..1280f)
        track.performTouchInput { swipe(percentOffset(.25f,.65f),percentOffset(.75f,.65f),150) }
        assertTrue("A drag should leave the playhead at the release point",cursor() in 3690f..3810f)
    }

    @Test fun syncedViewerKeepsOnePlayheadWhenSwitchingCameras() {
        val studio = ViewModelProvider(ui.activity)[Studio::class.java]
        ui.runOnIdle {
            val a=assetAngle(ui.activity,"launch_a")
            val b=assetAngle(ui.activity,"launch_b")
            studio.source=Recording(a,CAMERA_A,6000)
            studio.demoTarget=b
            studio.recordings=listOf(Recording(b,CAMERA_B,14000))
            studio.hit=AudioMatch.Hit(0,7340,.98746071)
            studio.page=Page.REPLAY
        }
        val timeline=ui.onNodeWithContentDescription("Timeline playhead")
        timeline.performSemanticsAction(SemanticsActions.SetProgress){ it(2334f) }
        ui.onNodeWithText("B  $CAMERA_B").performClick()
        ui.onNodeWithText("00:02.334").assertIsDisplayed()
        ui.onNodeWithText("00:07.340").assertIsDisplayed()
        ui.onNodeWithText("B · $CAMERA_B").assertIsDisplayed()
        capture("other-angle-synced")
        ui.onNodeWithText("A  $CAMERA_A").performClick()
        ui.onNodeWithText("00:02.334").assertIsDisplayed()
    }
}
