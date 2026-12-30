package dev.otherangle.mobile

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.media3.common.util.UnstableApi
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@UnstableApi
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk=[34], qualifiers="w844dp-h390dp-land")
class LandscapeEditorTest {
    @get:Rule val ui=createAndroidComposeRule<MainActivity>()
    @Test fun filmAndTransportFitAlongsideEachOther() {
        val poster=ui.onNodeWithContentDescription(CAMERA_A).assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        val timeline=ui.onNodeWithContentDescription("Timeline playhead").assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        assertTrue("Landscape transport must be alongside footage",timeline.left>=poster.right)
        ui.onNodeWithContentDescription("Play excerpt").assertIsDisplayed()
        ui.onNodeWithText("Match by sound").assertIsDisplayed()
        ui.runOnIdle {
            val root=ui.activity.window.decorView
            val bitmap=Bitmap.createBitmap(root.width,root.height,Bitmap.Config.ARGB_8888)
            root.draw(Canvas(bitmap))
            val output=File("build/reports/other-angle-landscape.png")
            requireNotNull(output.parentFile).mkdirs()
            output.outputStream().use {bitmap.compress(Bitmap.CompressFormat.PNG,100,it)}
            bitmap.recycle()
        }
    }
}
