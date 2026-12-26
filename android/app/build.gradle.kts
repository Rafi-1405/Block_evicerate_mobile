plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.rafi.blockeviscerate"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.rafi.blockeviscerate"
        minSdk = 24
        targetSdk = 34
        versionCode = 5
        versionName = "1.3.0"
    }

    signingConfigs {
        create("release") {
            storeFile = file(System.getenv("BEM_KEYSTORE_FILE") ?: "bem-sideload.jks")
            storePassword = System.getenv("BEM_KEYSTORE_PASS") ?: "blockeviscerate"
            keyAlias = System.getenv("BEM_KEY_ALIAS") ?: "bem-sideload"
            keyPassword = System.getenv("BEM_KEY_PASS") ?: "blockeviscerate"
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
            signingConfig = signingConfigs.getByName("release")
        }
        debug {
            isMinifyEnabled = false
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

val syncWebAssets by tasks.registering(Sync::class) {
    from(rootProject.file("../www"))
    into(layout.projectDirectory.dir("src/main/assets/www"))
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
}
