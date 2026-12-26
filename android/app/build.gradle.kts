import java.awt.AlphaComposite
import java.awt.RenderingHints
import java.awt.geom.Ellipse2D
import java.awt.image.BufferedImage
import javax.imageio.ImageIO

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val docsDir = rootProject.projectDir.resolve("../docs").canonicalFile
val generatedWebAssetsDir = layout.buildDirectory.dir("generated/webAssets")
val generatedLauncherResDir = layout.buildDirectory.dir("generated/launcherRes")

val syncWebAssets by tasks.registering {
    inputs.dir(docsDir)
    outputs.dir(generatedWebAssetsDir)
    doLast {
        val outDir = generatedWebAssetsDir.get().asFile
        outDir.deleteRecursively()
        outDir.mkdirs()

        val rootFiles = listOf(
            "play.html",
            "parents.html",
            "index.html",
            "404.html",
            "fonts.css",
            "three.min.js",
            "og.png",
            "app.webmanifest"
        )
        for (name in rootFiles) {
            val src = docsDir.resolve(name)
            if (src.exists()) {
                src.copyTo(outDir.resolve(name), overwrite = true)
            }
        }
        for (dirName in listOf("fonts", "img")) {
            val srcSub = docsDir.resolve(dirName)
            if (srcSub.isDirectory) {
                srcSub.copyRecursively(outDir.resolve(dirName), overwrite = true)
            }
        }

        val playFile = outDir.resolve("play.html")
        val html = playFile.readText(Charsets.UTF_8)
        val bridgeTag = "<script src=\"gamepad-bridge.js\"></script>\n"
        check(html.contains("</body>")) { "Expected </body> in docs/play.html" }
        if (!html.contains(bridgeTag)) {
            playFile.writeText(html.replaceFirst("</body>", "${bridgeTag}</body>"), Charsets.UTF_8)
        }
    }
}

val generateLauncherIcons by tasks.registering {
    val iconFile = docsDir.resolve("img/icon-512.png")
    inputs.file(iconFile)
    outputs.dir(generatedLauncherResDir)
    doLast {
        val src = ImageIO.read(iconFile)
        val resRoot = generatedLauncherResDir.get().asFile
        resRoot.deleteRecursively()

        fun scaleImage(source: BufferedImage, size: Int): BufferedImage {
            val dst = BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB)
            val g = dst.createGraphics()
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC)
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY)
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
            g.drawImage(source, 0, 0, size, size, null)
            g.dispose()
            return dst
        }

        val densities = mapOf(
            "mdpi" to (48 to 108),
            "hdpi" to (72 to 162),
            "xhdpi" to (96 to 216),
            "xxhdpi" to (144 to 324),
            "xxxhdpi" to (192 to 432)
        )

        for ((density, sizes) in densities) {
            val (legacySz, fgSz) = sizes
            val outDir = resRoot.resolve("mipmap-$density").apply { mkdirs() }

            // Standard square launcher icon
            val sq = scaleImage(src, legacySz)
            ImageIO.write(sq, "png", outDir.resolve("ic_launcher.png"))

            // Circular launcher icon
            val rd = BufferedImage(legacySz, legacySz, BufferedImage.TYPE_INT_ARGB)
            val gr = rd.createGraphics()
            gr.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
            gr.clip = Ellipse2D.Double(0.0, 0.0, legacySz.toDouble(), legacySz.toDouble())
            gr.drawImage(sq, 0, 0, null)
            gr.dispose()
            ImageIO.write(rd, "png", outDir.resolve("ic_launcher_round.png"))

            // Adaptive icon foreground (centered in 68% safe zone)
            val fg = BufferedImage(fgSz, fgSz, BufferedImage.TYPE_INT_ARGB)
            val inner = (fgSz * 0.68).toInt()
            val offset = (fgSz - inner) / 2
            val gf = fg.createGraphics()
            gf.composite = AlphaComposite.SrcOver
            gf.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC)
            gf.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON)
            gf.drawImage(scaleImage(src, inner), offset, offset, null)
            gf.dispose()
            ImageIO.write(fg, "png", outDir.resolve("ic_launcher_foreground.png"))
        }
    }
}

val releaseKeystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
val hasReleaseSigning = !releaseKeystorePath.isNullOrBlank() && file(releaseKeystorePath).exists()

android {
    namespace = "com.fullsteamquest.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.fullsteamquest.app"
        minSdk = 24
        targetSdk = 35
        versionCode = (findProperty("appVersionCode") as String?)?.toIntOrNull() ?: 1
        versionName = (findProperty("appVersionName") as String?) ?: "1.0.0"
    }

    sourceSets {
        getByName("main") {
            assets.srcDir(generatedWebAssetsDir)
            res.srcDir(generatedLauncherResDir)
        }
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(releaseKeystorePath!!)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = if (hasReleaseSigning) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets, generateLauncherIcons)
}

tasks.configureEach {
    if (name.contains("Assets") && name != "syncWebAssets") {
        dependsOn(syncWebAssets)
    }
    if ((name.contains("Resources") || name.contains("SourceSetPaths")) && name != "generateLauncherIcons") {
        dependsOn(generateLauncherIcons)
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
