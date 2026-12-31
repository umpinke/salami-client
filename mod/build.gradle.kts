plugins {
	// Wendet die passende Loom-Variante an: fabric-loom-remap bis 1.21.11, fabric-loom ab 26.1
	id("dev.kikugie.loom-back-compat")
}

// Läuft einmal pro Minecraft-Version (versions/<version>/), Werte aus stonecutter.properties.toml.
// Eine Jar läuft oft auch auf der kleinen Folgeversion (mod.mc_releases). Dort testen, ohne dafür eine eigene Version
// anzulegen: ./gradlew :26.4:runClientGameTest -PsalamiMinecraft=26.4.1 -PsalamiFabricApi=0.170.1+26.4.1 -PpackMods
val minecraft = providers.gradleProperty("salamiMinecraft").orNull?.takeIf { it.startsWith("${sc.current.version}.") } ?: sc.current.version
val fabricApiVersion = providers.gradleProperty("salamiFabricApi").orNull?.takeIf { minecraft != sc.current.version } ?: sc.properties.get<String>("deps.fabric_api")
version = "${salamiVersion()}+${sc.current.version}"

/**
 * Version von salami-core = Version des Launchers, mit dem die Jar ausgeliefert wird:
 * `-PsalamiVersion=1.8.6` (so baut launcher/scripts/bundle-salami-core.mjs), sonst aus
 * launcher/src-tauri/tauri.conf.json, sonst mod.version aus stonecutter.properties.toml.
 */
fun salamiVersion(): String {
	providers.gradleProperty("salamiVersion").orNull?.trim()?.takeIf { it.isNotEmpty() }?.let { return it }
	val tauriConf = rootProject.layout.projectDirectory.file("../launcher/src-tauri/tauri.conf.json")
	if (tauriConf.asFile.isFile) {
		// über providers gelesen, damit der Konfigurationscache Änderungen an der Datei bemerkt
		val json = providers.fileContents(tauriConf).asText.get()
		@Suppress("UNCHECKED_CAST")
		val launcherVersion = (groovy.json.JsonSlurper().parseText(json) as Map<String, Any?>)["version"] as? String
		if (!launcherVersion.isNullOrBlank()) {
			return launcherVersion
		}
	}
	return sc.properties.get<String>("mod.version")
}
group = sc.properties.get<String>("mod.group")

base {
	archivesName = sc.properties.get<String>("mod.archives_name")
}

// Ab 26.1 verlangt Minecraft Java 25
val requiredJava = if (sc.current.parsed >= "26.1") JavaVersion.VERSION_25 else JavaVersion.VERSION_21

dependencies {
	minecraft("com.mojang:minecraft:$minecraft")
	// Mojang-Mappings bis 1.21.11 – ab 26.x ist Minecraft unverschleiert und hat genau diese Namen.
	loomx.applyMojangMappings()
	// mod… geht auch ab 26.1; loom-back-compat macht daraus implementation
	modImplementation("net.fabricmc:fabric-loader:${sc.properties.get<String>("deps.fabric_loader")}")
	modImplementation("net.fabricmc.fabric-api:fabric-api:$fabricApiVersion")
	// Mod Menu nur zum Kompilieren: der Eintrag „modmenu“ in fabric.mod.json wird nur geladen, wenn
	// Mod Menu installiert ist. Dieselbe Version wie im Salami-Pack (client/core/pack/salami.json).
	// Kurz nach einem Minecraft-Release gibt es oft noch kein Mod Menu: dann reicht zum Kompilieren
	// das der Vorgängerversion (die Schnittstelle ModMenuApi ändert sich nicht).
	val modMenu = packModCoordinate(minecraft, "modmenu")
		?: sc.properties.getOrNull<String>("deps.modmenu_fallback")?.let { packModCoordinate(it, "modmenu") }
		?: error("client/core/pack/salami.json hat kein Mod Menu für Minecraft $minecraft")
	modCompileOnly(modMenu) { isTransitive = false }
	// Opus für Anrufe unter Freunden (docs/CALLS.md): Concentus, reines Java ohne native Dateien, steckt als
	// Jar-in-Jar in der Mod. BSD-Lizenz (wie Opus), Text: licenses/LICENSE_concentus → in der Jar.
	val concentus = "io.github.jaredmdobson:concentus:1.0.2"
	implementation(concentus)
	include(concentus)
}

// Kompatibilitätstest: alle Modrinth-Mods des Salami-Packs (Sodium, Lithium …) mitladen.
// ./gradlew :26.3:runClientGameTest -PpackMods
// Die Jars kommen unverändert in den mods-Ordner des Testlaufs – wie im Launcher, samt eingebetteter
// Bibliotheken; bis 1.21.11 übersetzt Fabric Loader ihre Namen beim Start. Ohne -PpackMods wird der
// Ordner wieder geleert.
val packMods = configurations.create("salamiPackMods") { isTransitive = false }
if (providers.gradleProperty("packMods").isPresent) {
	// Der Test-Screenshot der Gametest-API für 26.1 überspringt GameRenderer.update, wo Sodium sein
	// Gelände vorbereitet ("Global terrain uniforms have not been updated"). Im Spiel läuft es normal.
	val testSkips = if (sc.current.parsed >= "26.1" && sc.current.parsed < "26.2") setOf("sodium") else emptySet()
	for (coordinate in packModCoordinates(minecraft, testSkips)) {
		dependencies.add(packMods.name, coordinate)
	}
}
val syncPackMods = tasks.register<Sync>("syncPackMods") {
	from(packMods)
	into(layout.buildDirectory.dir("run/clientGameTest/mods"))
	// Fabric API leert den Testordner vor jedem Lauf – erst danach die Mods hineinlegen
	mustRunAfter(tasks.matching { it.name == "deleteGameTestRunDir" })
}
// Dateien fremder Mods für diesen Lauf, z. B. config/ (damit keine Einführung über dem Bild liegt) und
// resourcepacks/ (die Gametests schalten Pakete daraus ein): -PsalamiExtraRunFiles=C:/…/ordner
val extraRunFiles = providers.gradleProperty("salamiExtraRunFiles")
val syncExtraRunFiles = tasks.register<Copy>("syncExtraRunFiles") {
	if (extraRunFiles.isPresent) {
		from(extraRunFiles.get())
	}
	into(layout.buildDirectory.dir("run/clientGameTest"))
	mustRunAfter(tasks.matching { it.name == "deleteGameTestRunDir" })
}
tasks.matching { it.name == "runClientGameTest" }.configureEach { dependsOn(syncPackMods, syncExtraRunFiles) }

/**
 * Modrinth-Maven-Koordinaten der Pack-Mods für eine Minecraft-Version (client/core/pack/salami.json).
 * Ohne Fabric API (kommt schon aus dem Build), Dynamic FPS (bremst unfokussierte Testfenster) und
 * ohne [testSkips] (Mods, die nur in der Testumgebung dieser Version nicht laufen).
 */
fun packModCoordinates(minecraft: String, testSkips: Set<String>): List<String> {
	// Eingrenzen bei Problemen: -PpackModsSkip=badoptimizations,scalablelux
	val skipped = providers.gradleProperty("packModsSkip").orNull?.split(",")?.map { it.trim() }.orEmpty()
	val skip = setOf("fabric-api", "dynamic-fps") + skipped + testSkips
	return packModEntries(minecraft).filter { (id, _) -> id !in skip }.map { it.second }
}

/** Maven-Koordinate einer Mod des Salami-Packs für diese Minecraft-Version, oder `null`. */
fun packModCoordinate(minecraft: String, modId: String): String? =
	packModEntries(minecraft).firstOrNull { it.first == modId }?.second

/** Alle Modrinth-Mods des Salami-Packs für eine Minecraft-Version: (id, Maven-Koordinate). */
fun packModEntries(minecraft: String): List<Pair<String, String>> {
	// über providers gelesen, damit der Konfigurationscache Änderungen an der Datei bemerkt
	val json = providers.fileContents(rootProject.layout.projectDirectory.file("../client/core/pack/salami.json")).asText.get()
	@Suppress("UNCHECKED_CAST")
	val mods = (groovy.json.JsonSlurper().parseText(json) as Map<String, Any?>)["mods"] as List<Map<String, Any?>>
	// Projekt und Version stehen in der Adresse: …/data/<Projekt>/versions/<Version>/<Datei>
	val address = Regex("/data/([^/]+)/versions/([^/]+)/")
	return mods.mapNotNull { mod ->
		@Suppress("UNCHECKED_CAST")
		val file = (mod["dateien"] as List<Map<String, Any?>>).firstOrNull { minecraft in (it["minecraft"] as List<*>) }
		val found = ((file?.get("quelle") as Map<*, *>?)?.get("url") as String?)?.let(address::find)
		found?.let { mod["id"].toString() to "maven.modrinth:${it.groupValues[1]}:${it.groupValues[2]}" }
	}
}

repositories {
	maven("https://api.modrinth.com/maven") {
		name = "Modrinth"
		content { includeGroup("maven.modrinth") }
	}
}

fabricApi {
	// Client-Gametests: startet Minecraft, prüft UI/Logik automatisch, macht Screenshots.
	// Ausführen: ./gradlew :1.21.11:runClientGameTest  (Screenshots: versions/<version>/build/run/clientGameTest/screenshots)
	configureTests {
		createSourceSet = true
		modId = "salami-gametest"
		enableGameTests = false
		enableClientGameTests = true
		eula = true
	}
}

loom {
	runs {
		configureEach {
			// Utility-Module (Explosionen, Inventar-Klicks) bringen den deterministischen
			// Netzwerk-Synchronizer der Gametests durcheinander; die Tests warten stattdessen
			// mit Zeitfenstern auf das erwartete Ergebnis.
			if (name == "clientGameTest") {
				jvmArguments.add("-Dfabric.client.gametest.disableNetworkSynchronizer=true")
				// Rechner ohne Grafikkarte (Server, CI): ab 26.4 lehnt Minecraft den Software-Renderer
				// (llvmpipe) sonst ab. Mit Grafikkarte ändert der Schalter nichts.
				jvmArguments.add("-Drenderpearl.vulkan.allowcpudevice=true")
				// Fester Speicher statt eines Viertels des Rechners (oder der cgroup): bis 1.21.11 übersetzt Fabric Loader mit
				// -PpackMods erst alle Mods und braucht dafür allein über 1 GB.
				jvmArguments.add("-Xmx2600m")
				// Repo-Ordner, damit Tests Dateien des Launchers finden (z. B. die Cape-Vorlage)
				jvmArguments.add("-Dsalami.repoDir=${rootProject.projectDir.parentFile.absolutePath}")
				// Nur einzelne Tests: -PsalamiTests=Benchmark,Client (Teile des Klassennamens)
				providers.gradleProperty("salamiTests").orNull?.let { jvmArguments.add("-Dsalami.tests=$it") }
				// Mit fremden Mods testen (Verträglichkeit): -PsalamiExtraMods=C:/pfad/a.jar;C:/pfad/b.jar
				// (der Mods-Ordner des Testlaufs wird vor jedem Lauf geleert)
				providers.gradleProperty("salamiExtraMods").orNull?.let { jvmArguments.add("-Dfabric.addMods=$it") }
				// Look der Salami-Menüs: -PsalamiLook=anschnitt|klar|regal|panorama|klassik (alt: theke|werkbank|salumeria)
				providers.gradleProperty("salamiLook").orNull?.let { jvmArguments.add("-Dsalami.testlook=$it") }
				// Auswahl des Designs beim ersten Öffnen des Salami-Menüs: in Tests aus (-PsalamiLookChoice=ask zeigt sie)
				jvmArguments.add("-Dsalami.lookchoice=${providers.gradleProperty("salamiLookChoice").orNull ?: "skip"}")
			}
		}
	}
}

tasks.processResources {
	// Mixins, die es nur in manchen Versionen gibt (die Klasse ist sonst leer)
	val versionMixins = buildList {
		if (sc.current.parsed >= "26.3") add("FirstPersonHandsMixin")
		if (sc.current.parsed < "26.1") add("ItemBlockRenderTypesMixin")
	}
	val props = mapOf(
		"version" to project.version.toString(),
		"minecraft" to sc.properties.get<String>("mod.mc_compat"),
		"java" to requiredJava.majorVersion,
		"versionMixins" to versionMixins.joinToString("") { ",\n\t\t\"$it\"" },
	)
	inputs.properties(props)

	filesMatching(listOf("fabric.mod.json", "salami.mixins.json")) {
		expand(props)
	}

	// Emote-, Hut-, Buddy-, Gürtel- und Flügel-Katalog: dieselben Dateien, die der Cape-Server ausliefert (dort kommt
	// Neues ohne Update dazu), als Notfall-Kopie in die Jar – für Starts ohne Launcher oder wenn der Server
	// nicht erreichbar ist
	from(rootProject.layout.projectDirectory.files("../server/capes/emotes.json", "../server/capes/hats.json", "../server/capes/buddies.json",
		"../server/capes/belts.json", "../server/capes/wings.json")) {
		into("assets/salami")
	}

	// Ab 26.3 werden Shader zu SPIR-V übersetzt (Vulkan): Ein- und Ausgaben brauchen feste Plätze
	val spirvShaders = sc.current.parsed >= "26.3"
	inputs.property("spirvShaders", spirvShaders)
	if (spirvShaders) {
		filesMatching("assets/*/shaders/**/*.fsh") {
			filter { line ->
				when {
					line.startsWith("#version ") -> "$line\n#extension GL_ARB_separate_shader_objects : require"
					line.startsWith("in vec2 texCoord;") -> "layout(location = 0) $line"
					line.startsWith("out vec4 fragColor;") -> "layout(location = 0) $line"
					else -> line
				}
			}
		}
	}

	// 26.4: der Vollbild-Vertex-Shader heißt jetzt core/screentriangle (core/screenquad gibt es nicht mehr)
	val screenTriangle = sc.current.parsed >= "26.4"
	inputs.property("screenTriangle", screenTriangle)
	if (screenTriangle) {
		filesMatching("assets/salami/post_effect/*.json") {
			filter { line -> line.replace("minecraft:core/screenquad", "minecraft:core/screentriangle") }
		}
	}
}

// Mixins der Gametests (Umgehungen für Mods, die nur Testläufe mitladen): Java-Stufe wie die Mod
tasks.matching { it.name == "processGametestResources" }.configureEach {
	val props = mapOf("java" to requiredJava.majorVersion)
	inputs.properties(props)
	(this as ProcessResources).filesMatching("salami-gametest.mixins.json") {
		expand(props)
	}
}

tasks.withType<JavaCompile>().configureEach {
	options.release = requiredJava.majorVersion.toInt()
	options.encoding = "UTF-8"
	// alle Fehler zeigen, nicht nur die ersten 100 (hilft beim Portieren auf eine neue Minecraft-Version)
	options.compilerArgs.addAll(listOf("-Xmaxerrs", "2000"))
}

java {
	sourceCompatibility = requiredJava
	targetCompatibility = requiredJava
}

tasks.jar {
	from(rootProject.file("../LICENSE")) {
		rename { "LICENSE_salami-core" }
	}
	// eingebettete Bibliotheken
	from(rootProject.file("licenses/LICENSE_concentus"))
	// Symbole der Mod-Kacheln (scripts/render_mod_icons.py)
	from(rootProject.file("licenses/LICENSE_lucide"))
}

// Name, unter dem der Launcher die Jar dieser Version erwartet (client/core/pack/salami.json).
val launcherJarName = "salami-core-${sc.current.version}.jar"

// Kopiert die gebaute Jar in den Datenordner des Salami-Launchers, wo das Pack "salami" sie als
// file:dev/salami-core-<version>.jar erwartet. Ohne Versionspfad für alle Versionen:
// ./gradlew installDev   Anderer Ort: ./gradlew installDev -PlauncherDir=<pfad>
val launcherDir = providers.gradleProperty("launcherDir").orElse(
	providers.environmentVariable("APPDATA").map { "$it/salamiclient/SalamiClient" }
		.orElse(providers.systemProperty("user.home").map { "$it/.local/share/salamiclient" })
)

tasks.register<Copy>("installDev") {
	group = "salami"
	description = "Builds salami-core and copies it into the Salami launcher (dev pack)."
	val jarName = launcherJarName // lokale Kopie: der Konfigurationscache kann keine Skript-Variablen speichern
	from(loomx.modJar.flatMap { it.archiveFile })
	into(launcherDir.map { "$it/dev" })
	rename { jarName }
}

// Fester Ordner für den Launcher-Installer (bundle.resources in tauri.release-local.json):
// der Installer legt die Jars als mods/salami-core-<version>.jar neben die Launcher-Exe.
tasks.register<Copy>("launcherBundle") {
	group = "salami"
	description = "Builds salami-core and stages it for the launcher installer."
	val jarName = launcherJarName
	from(loomx.modJar.flatMap { it.archiveFile })
	into(rootProject.layout.buildDirectory.dir("launcher"))
	rename { jarName }
}
