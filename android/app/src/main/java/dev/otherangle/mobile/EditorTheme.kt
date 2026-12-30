package dev.otherangle.mobile

import androidx.compose.material3.darkColorScheme
import androidx.compose.ui.graphics.Color

internal val Ink = Color(0xFF151516)
internal val Panel = Color(0xFF202022)
internal val Raised = Color(0xFF2C2C2E)
internal val Edge = Color(0xFF414145)
internal val Yellow = Color(0xFFFFCC32)
internal val Pale = Color(0xFFF5F5F6)
internal val Soft = Color(0xFFB6B6BB)
internal val Blue = Color(0xFF86BAF9)
internal val editorScheme = darkColorScheme(primary = Yellow, onPrimary = Ink, secondary = Blue,
    background = Ink, surface = Panel, surfaceVariant = Raised, onSurface = Pale, onBackground = Pale, outline = Edge)
