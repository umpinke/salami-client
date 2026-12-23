package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.modules.hud.MusicModule;
import dev.salamiclient.modules.hud.MusicModule.Tab;
import dev.salamiclient.music.Music;
import dev.salamiclient.music.MusicLibrary;
import dev.salamiclient.music.MusicLinks;
import dev.salamiclient.music.NowPlaying;
import dev.salamiclient.music.Playlist;
import dev.salamiclient.music.PlaylistSource;
import dev.salamiclient.music.SystemMedia;
import dev.salamiclient.music.Track;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.NumberSetting;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;
import net.minecraft.util.FormattedCharSequence;
import org.jetbrains.annotations.Nullable;

import java.util.List;

/**
 * Musik-Player (Modul „Musik“ → „Player öffnen“ oder eigene Taste): drei Reiter für die Quellen – was auf dem PC
 * läuft, importierte Playlists (Link einfügen, „Importieren“) und eigene Dateien – und unten immer der laufende
 * Titel mit Zurück, Pause/Weiter, Nächster und der Lautstärke des eigenen Players.
 *
 * <p>Fenster im Stil der übrigen Salami-Menüs; Zeichnen und Klicken rechnen in denselben skalierten Koordinaten.
 */
public final class MusicScreen extends Screen {
	private static final int PAD = SalamiWindow.PAD;
	private static final int TAB_H = 16;
	private static final int FOOTER = 40;
	private static final int PLAYLIST_ROW = 24;
	private static final int TRACK_ROW = 12;
	private static final int MAX_LINK = 300;

	private final Screen parent;
	private final Music music = Music.get();
	private final MusicModule module = MusicModule.instance();
	private float uiScale = 1f;
	private String link = "";
	private boolean typing;
	private @Nullable String selected;
	private double playlistScroll;
	private double trackScroll;
	private String status = "";
	private boolean statusError;
	private boolean draggingVolume;

	public MusicScreen(Screen parent) {
		super(Component.translatable("salami.music.title"));
		this.parent = parent;
	}

	@Override
	protected void init() {
		uiScale = SalamiWindow.fitScale(width, height, 340, 250);
		music.library().scanFiles();
	}

	/** Für {@code SalamiClient.isTyping}: die Tastatur gehört dem Link-Feld. */
	public boolean isTyping() {
		return typing;
	}

	private Tab tab() {
		return module.tabSetting().get();
	}

	// ------------------------------------------------------------------ Layout

	private int[] frame() {
		return SalamiWindow.frame(Math.round(width / uiScale), Math.round(height / uiScale), 420, 300);
	}

	private int[] tabRect(Tab t) {
		int[] f = frame();
		int n = Tab.values().length;
		int w = (f[2] - f[0] - 2 * PAD - 4 * (n - 1)) / n;
		int x = f[0] + PAD + t.ordinal() * (w + 4);
		int y = SalamiWindow.contentTop(f);
		return new int[] {x, y, x + w, y + TAB_H};
	}

	/** Bereich zwischen Reitern und Fußzeile. */
	private int[] body() {
		int[] f = frame();
		return new int[] {f[0] + PAD, SalamiWindow.contentTop(f) + TAB_H + 6, f[2] - PAD, f[3] - FOOTER - 4};
	}

	private int[] linkField() {
		int[] b = body();
		return new int[] {b[0], b[1], b[2] - 86, b[1] + 18};
	}

	private int[] importButton() {
		int[] b = body();
		return new int[] {b[2] - 80, b[1], b[2], b[1] + 18};
	}

	private int[] playlistList() {
		int[] b = body();
		return new int[] {b[0], b[1] + 24, b[0] + Math.min(140, (b[2] - b[0]) * 2 / 5), b[3] - 12};
	}

	/** Knöpfe über der Titelliste: 0 = Vorschau abspielen / In App öffnen, 1 = In App öffnen (bei Vorschau), 2 = Entfernen. */
	private int[] playlistButton(int index) {
		int[] b = body();
		int x0 = playlistList()[2] + 8;
		int w = (b[2] - x0 - 8) / 3;
		int x = x0 + index * (w + 4);
		return new int[] {x, b[1] + 24, x + w, b[1] + 24 + 16};
	}

	private int[] trackList() {
		int[] b = body();
		Tab t = tab();
		if (t == Tab.FILES) {
			return new int[] {b[0], b[1] + 24, b[2] - 5, b[3] - 12};
		}
		return new int[] {playlistList()[2] + 8, b[1] + 24 + 20, b[2] - 5, b[3] - 12};
	}

	/** Reiter „Eigene Dateien“: 0 = Ordner öffnen, 1 = Neu einlesen. */
	private int[] fileButton(int index) {
		int[] b = body();
		int w = 86;
		int x = b[2] - (2 - index) * (w + 4) + 4;
		return new int[] {x, b[1], x + w, b[1] + 18};
	}

	private int[] footer() {
		int[] f = frame();
		return new int[] {f[0] + PAD, f[3] - FOOTER, f[2] - PAD, f[3] - 6};
	}

	/** Knöpfe in der Fußzeile: 0 = Zurück, 1 = Pause/Weiter, 2 = Nächster, 3 = Stopp (nur eigener Player). */
	private int[] control(int index) {
		int[] r = footer();
		int size = 18;
		int x = r[2] - 96 - 4 * (size + 3) - 6 + index * (size + 3);
		int y = r[1] + 12;
		return new int[] {x, y, x + size, y + size};
	}

	private int[] volumeSlider() {
		int[] r = footer();
		return new int[] {r[2] - 80, r[1] + 16, r[2], r[1] + 26};
	}

	private @Nullable Playlist selectedPlaylist() {
		List<Playlist> all = music.library().playlists();
		for (Playlist playlist : all) {
			if (playlist.key().equals(selected)) {
				return playlist;
			}
		}
		if (!all.isEmpty()) {
			selected = all.get(0).key();
			return all.get(0);
		}
		selected = null;
		return null;
	}

	private List<Track> shownTracks() {
		if (tab() == Tab.FILES) {
			return music.library().files();
		}
		Playlist playlist = selectedPlaylist();
		return playlist == null ? List.of() : playlist.tracks();
	}

	private void clampScroll() {
		int[] p = playlistList();
		playlistScroll = Math.max(0, Math.min(playlistScroll, Math.max(0, music.library().playlists().size() * PLAYLIST_ROW - (p[3] - p[1]))));
		int[] t = trackList();
		trackScroll = Math.max(0, Math.min(trackScroll, Math.max(0, shownTracks().size() * TRACK_ROW - (t[3] - t[1]))));
	}

	// ------------------------------------------------------------------ Zeichnen

	@Override
	//? if >=26.1 {
	/*public void extractBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		if (!SalamiWindow.seeThrough()) super.extractBackground(graphics, mouseX, mouseY, partialTick);
	*///?} else {
	public void renderBackground(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
		if (!SalamiWindow.seeThrough()) super.renderBackground(graphics, mouseX, mouseY, partialTick);
	//?}
		SalamiWindow.backdrop(graphics, width, height, uiScale);
	}

	@Override
	//? if >=26.1 {
	/*public void extractRenderState(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.extractRenderState(g, mouseX, mouseY, partialTick);
	*///?} else {
	public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
		super.render(g, mouseX, mouseY, partialTick);
	//?}
		TextInput.sync(this, typing);
		Skin skin = SalamiWindow.skin();
		int mx = (int) (mouseX / uiScale);
		int my = (int) (mouseY / uiScale);

		g.pose().pushMatrix();
		g.pose().scale(uiScale, uiScale);
		int[] f = frame();
		SalamiWindow.draw(g, font, f, title.getString(), mx, my, 0);
		for (Tab t : Tab.values()) {
			int[] r = tabRect(t);
			String count = t == Tab.PLAYLISTS ? String.valueOf(music.library().playlists().size())
				: t == Tab.FILES ? String.valueOf(music.library().files().size()) : null;
			skin.tab(g, font, r[0], r[1], r[2] - r[0], r[3] - r[1], I18n.get("salami.music.tab." + t.name().toLowerCase(java.util.Locale.ROOT)),
				count, t == tab(), false, SalamiWindow.state(r, mx, my));
		}
		clampScroll();
		switch (tab()) {
			case SYSTEM -> renderSystem(g, skin);
			case PLAYLISTS -> renderPlaylists(g, skin, mx, my);
			case FILES -> renderFiles(g, skin, mx, my);
		}
		int[] b = body();
		String shown = status;
		boolean error = statusError;
		if (music.importing()) {
			shown = I18n.get("salami.music.importing");
			error = false;
		} else if (music.player().error() != null) {
			shown = I18n.get(music.player().error());
			error = true;
		}
		if (!shown.isEmpty()) {
			Skin.Ink ink = skin.ink(Skin.Surface.WINDOW);
			TextFit.drawCentered(g, font, shown, (b[0] + b[2]) / 2, b[3] - 8, b[2] - b[0], error ? ink.warning() : ink.accent());
		}
		renderFooter(g, skin, mx, my);
		g.pose().popMatrix();
	}

	private void renderSystem(GuiGraphics g, Skin skin) {
		Skin.Ink ink = skin.ink(Skin.Surface.WINDOW);
		int[] b = body();
		int y = b[1] + 2;
		for (FormattedCharSequence line : font.split(Component.translatable("salami.music.system.info"), b[2] - b[0])) {
			TextFit.line(g, font, line, b[0], y, ink.dim(), false);
			y += 10;
		}
		y += 8;
		SystemMedia.Support support = music.system().support();
		String key = switch (support) {
			case FULL -> music.system().now() != null || music.internal() ? "salami.music.system.full" : "salami.music.system.ready";
			case KEYS_ONLY -> "salami.music.system.keys_only";
			case NONE -> "salami.music.system.none";
			case UNKNOWN -> "salami.music.system.checking";
		};
		for (FormattedCharSequence line : font.split(Component.translatable(key), b[2] - b[0])) {
			TextFit.line(g, font, line, b[0], y, ink.text(), false);
			y += 10;
		}
		if (music.internal()) {
			y += 8;
			for (FormattedCharSequence line : font.split(Component.translatable("salami.music.system.internal_active"), b[2] - b[0])) {
				TextFit.line(g, font, line, b[0], y, ink.dim(), false);
				y += 10;
			}
		}
	}

	private void renderPlaylists(GuiGraphics g, Skin skin, int mx, int my) {
		Skin.Ink window = skin.ink(Skin.Surface.WINDOW);
		Skin.Ink card = skin.ink(Skin.Surface.CARD);
		int[] field = linkField();
		Skin.Ink input = skin.ink(Skin.Surface.INPUT);
		skin.input(g, field[0], field[1], field[2] - field[0], field[3] - field[1], typing);
		int inner = field[2] - field[0] - 8;
		if (link.isEmpty()) {
			TextFit.draw(g, font, I18n.get("salami.music.link_placeholder"), field[0] + 4, field[1] + 5, inner, input.dim());
		} else {
			TextFit.line(g, font, font.plainSubstrByWidth(link, inner, true), field[0] + 4, field[1] + 5, input.text(), false);
		}
		if (typing && (System.currentTimeMillis() / 500) % 2 == 0) {
			int cx = field[0] + 4 + Math.min(TextFit.lineWidth(font, link), inner);
			g.fill(cx, field[1] + 4, cx + 1, field[3] - 4, input.text());
		}
		int[] imp = importButton();
		boolean canImport = !link.isBlank() && !music.importing();
		skin.button(g, font, imp[0], imp[1], imp[2] - imp[0], imp[3] - imp[1], I18n.get("salami.music.import"),
			canImport ? Skin.ButtonKind.PRIMARY : Skin.ButtonKind.SECONDARY, Skin.UiState.of(SalamiWindow.inside(imp, mx, my), canImport));

		int[] list = playlistList();
		List<Playlist> playlists = music.library().playlists();
		Playlist current = selectedPlaylist();
		if (playlists.isEmpty()) {
			int[] b = body();
			int y = b[1] + 40;
			for (FormattedCharSequence line : font.split(Component.translatable("salami.music.playlists.empty"), b[2] - b[0])) {
				TextFit.line(g, font, line, b[0], y, window.dim(), false);
				y += 10;
			}
			return;
		}
		g.enableScissor(list[0] - 2, list[1], list[2] + 2, list[3]);
		for (int i = 0; i < playlists.size(); i++) {
			Playlist playlist = playlists.get(i);
			int y = list[1] + i * PLAYLIST_ROW - (int) playlistScroll;
			if (y + PLAYLIST_ROW < list[1] || y > list[3]) {
				continue;
			}
			boolean hovered = mx >= list[0] && mx < list[2] && my >= Math.max(y, list[1]) && my < Math.min(y + PLAYLIST_ROW - 2, list[3]);
			boolean sel = current != null && playlist.key().equals(current.key());
			skin.row(g, list[0], y, list[2] - list[0], PLAYLIST_ROW - 2, sel, Skin.UiState.of(hovered));
			TextFit.draw(g, font, playlist.title(), list[0] + 5, y + 3, list[2] - list[0] - 10, sel ? card.accent() : card.text());
			PlaylistSource source = MusicLinks.source(playlist.service());
			String sub = I18n.get("salami.music.playlist.meta", source == null ? playlist.service() : source.displayName(), playlist.tracks().size());
			TextFit.draw(g, font, sub, list[0] + 5, y + 13, list[2] - list[0] - 10, card.dim());
		}
		g.disableScissor();
		if (current == null) {
			return;
		}
		String[] labels = playlistButtonLabels(current);
		for (int i = 0; i < 3; i++) {
			if (labels[i] == null) {
				continue;
			}
			int[] r = playlistButton(i);
			Skin.ButtonKind kind = i == 2 ? Skin.ButtonKind.DANGER : i == 0 ? Skin.ButtonKind.PRIMARY : Skin.ButtonKind.SECONDARY;
			skin.button(g, font, r[0], r[1], r[2] - r[0], r[3] - r[1], labels[i], kind, SalamiWindow.state(r, mx, my));
		}
		renderTracks(g, skin, mx, my, current.tracks(), current.previews());
	}

	private String[] playlistButtonLabels(Playlist playlist) {
		return new String[] {
			playlist.previews() ? I18n.get("salami.music.play_previews") : I18n.get("salami.music.open_in_app"),
			playlist.previews() ? I18n.get("salami.music.open_in_app") : null,
			I18n.get("salami.music.remove")};
	}

	private void renderFiles(GuiGraphics g, Skin skin, int mx, int my) {
		Skin.Ink window = skin.ink(Skin.Surface.WINDOW);
		int[] b = body();
		int room = fileButton(0)[0] - b[0] - 6;
		TextFit.draw(g, font, I18n.get("salami.music.files.info", extensions()), b[0], b[1] + 5, room, window.dim());
		for (int i = 0; i < 2; i++) {
			int[] r = fileButton(i);
			skin.button(g, font, r[0], r[1], r[2] - r[0], r[3] - r[1], I18n.get(i == 0 ? "salami.music.files.open_folder" : "salami.music.files.rescan"),
				Skin.ButtonKind.SECONDARY, SalamiWindow.state(r, mx, my));
		}
		List<Track> files = music.library().files();
		if (files.isEmpty()) {
			int y = b[1] + 40;
			for (FormattedCharSequence line : font.split(Component.translatable("salami.music.files.empty"), b[2] - b[0])) {
				TextFit.line(g, font, line, b[0], y, window.dim(), false);
				y += 10;
			}
			return;
		}
		renderTracks(g, skin, mx, my, files, true);
	}

	private void renderTracks(GuiGraphics g, Skin skin, int mx, int my, List<Track> tracks, boolean playable) {
		Skin.Ink card = skin.ink(Skin.Surface.CARD);
		Skin.Ink window = skin.ink(Skin.Surface.WINDOW);
		int[] list = trackList();
		Track playing = music.player().track();
		int numberW = TextFit.lineWidth(font, String.valueOf(tracks.size())) + 6;
		g.enableScissor(list[0] - 2, list[1], list[2] + 2, list[3]);
		for (int i = 0; i < tracks.size(); i++) {
			Track track = tracks.get(i);
			int y = list[1] + i * TRACK_ROW - (int) trackScroll;
			if (y + TRACK_ROW < list[1] || y > list[3]) {
				continue;
			}
			boolean hovered = mx >= list[0] && mx < list[2] && my >= Math.max(y, list[1]) && my < Math.min(y + TRACK_ROW, list[3]);
			boolean current = playing != null && playing == track;
			skin.row(g, list[0], y, list[2] - list[0], TRACK_ROW, current, Skin.UiState.of(hovered && playable));
			TextFit.line(g, font, String.valueOf(i + 1), list[0] + 3, y + 2, card.dim(), false);
			// eigene Dateien haben keine bekannte Länge: dort steht der Dateityp
			String time = track.seconds() > 0 ? NowPlaying.time(track.seconds() * 1000L) : tab() == Tab.FILES ? MusicLibrary.extension(track.id()) : "";
			int timeW = time.isEmpty() ? 0 : TextFit.lineWidth(font, time) + 6;
			int room = list[2] - list[0] - numberW - timeW - 6;
			int used = TextFit.draw(g, font, GuiDraw.ellipsize(font, track.title(), room), list[0] + numberW, y + 2, room, current ? card.accent() : card.text(), 1f);
			if (!track.artist().isEmpty() && room - used > 30) {
				TextFit.line(g, font, GuiDraw.ellipsize(font, track.artist(), room - used - 8), list[0] + numberW + used + 8, y + 2, card.dim(), false);
			}
			if (!time.isEmpty()) {
				TextFit.line(g, font, time, list[2] - 3 - TextFit.lineWidth(font, time), y + 2, card.dim(), false);
			}
		}
		g.disableScissor();
		int content = tracks.size() * TRACK_ROW;
		int view = list[3] - list[1];
		if (content > view) {
			int thumb = Math.max(12, view * view / content);
			int offset = (int) (trackScroll / (content - view) * (view - thumb));
			skin.scrollbar(g, list[2] + 2, list[1], 3, view, offset, thumb, Skin.UiState.NORMAL);
		}
		if (tracks.isEmpty()) {
			TextFit.drawCentered(g, font, "-", (list[0] + list[2]) / 2, list[1] + 4, list[2] - list[0], window.dim());
		}
	}

	private void renderFooter(GuiGraphics g, Skin skin, int mx, int my) {
		Skin.Ink ink = skin.ink(Skin.Surface.WINDOW);
		int[] r = footer();
		skin.divider(g, r[0], r[1] - 3, r[2] - r[0], Skin.Surface.WINDOW);
		NowPlaying now = music.now();
		int textRoom = control(0)[0] - r[0] - 8;
		if (now != null) {
			TextFit.draw(g, font, now.title().isEmpty() ? I18n.get("salami.music.unknown_title") : now.title(), r[0], r[1] + 2, textRoom, ink.text());
			String detail = now.artist().isEmpty() ? now.app() : now.app().isEmpty() ? now.artist() : now.artist() + " · " + now.app();
			TextFit.draw(g, font, detail, r[0], r[1] + 12, textRoom, ink.dim());
			String time = now.positionNow() < 0 ? "" : now.lengthMs() > 0
				? NowPlaying.time(now.positionNow()) + " / " + NowPlaying.time(now.lengthMs()) : NowPlaying.time(now.positionNow());
			TextFit.line(g, font, time, r[0], r[1] + 23, ink.dim(), false);
			float progress = now.progress();
			int barX = r[0] + TextFit.lineWidth(font, "0:00 / 0:00") + 8;
			if (progress >= 0 && barX < r[0] + textRoom - 10) {
				g.fill(barX, r[1] + 26, r[0] + textRoom, r[1] + 28, ink.line());
				g.fill(barX, r[1] + 26, barX + Math.round((r[0] + textRoom - barX) * progress), r[1] + 28, ink.accent());
			}
		} else if (music.player().loading()) {
			TextFit.draw(g, font, I18n.get("salami.music.loading"), r[0], r[1] + 2, textRoom, ink.text());
		} else {
			TextFit.draw(g, font, I18n.get("salami.music.nothing"), r[0], r[1] + 2, textRoom, ink.text());
			TextFit.draw(g, font, I18n.get(MusicModule.emptyHintKey(music.system().support())), r[0], r[1] + 12, textRoom, ink.dim());
		}
		boolean playing = now != null && now.playing();
		for (int i = 0; i < 4; i++) {
			if (i == 3 && !music.internal()) {
				continue;
			}
			int[] c = control(i);
			Skin.UiState state = SalamiWindow.state(c, mx, my);
			Skin.ButtonKind kind = i == 1 ? Skin.ButtonKind.PRIMARY : Skin.ButtonKind.SECONDARY;
			skin.iconButton(g, c[0], c[1], c[2] - c[0], kind, state);
			int color = skin.buttonInk(kind, state);
			int ix = c[0] + (c[2] - c[0] - 7) / 2;
			int iy = c[1] + (c[3] - c[1] - 7) / 2;
			switch (i) {
				case 0, 2 -> {
					if (!Icons.line(g, i == 0 ? "previous" : "next", ix + 3.5F, iy + 3.5F, 10, color)) {
						MusicModule.skip(g, ix, iy, i == 2, color);
					}
				}
				case 1 -> {
					if (playing) {
						Icons.pause(g, ix, iy, color);
					} else {
						Icons.play(g, ix + 1, iy, color);
					}
				}
				default -> g.fill(ix, iy, ix + 7, iy + 7, color);
			}
		}
		int[] v = volumeSlider();
		NumberSetting volume = module.volumeSetting();
		TextFit.line(g, font, I18n.get("salami.music.volume", volume.display()), v[0], r[1] + 3, ink.dim(), false);
		skin.slider(g, v[0], v[1], v[2] - v[0], v[3] - v[1], (float) volume.fraction(), Skin.UiState.of(SalamiWindow.inside(v, mx, my) || draggingVolume));
	}

	// ------------------------------------------------------------------ Eingabe

	@Override
	public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
		if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) {
			return super.mouseClicked(event, doubleClick);
		}
		double x = event.x() / uiScale;
		double y = event.y() / uiScale;
		if (SalamiWindow.inside(SalamiWindow.backButton(font, frame()), x, y)) {
			onClose();
			return true;
		}
		boolean wasTyping = typing;
		typing = false;
		for (Tab t : Tab.values()) {
			if (SalamiWindow.inside(tabRect(t), x, y)) {
				module.tabSetting().set(t);
				status = "";
				if (t == Tab.FILES) {
					music.library().scanFiles();
				}
				return true;
			}
		}
		if (SalamiWindow.inside(volumeSlider(), x, y)) {
			draggingVolume = true;
			setVolume(x);
			return true;
		}
		for (int i = 0; i < 4; i++) {
			if (SalamiWindow.inside(control(i), x, y)) {
				switch (i) {
					case 0 -> music.previous();
					case 1 -> music.toggle();
					case 2 -> music.next();
					default -> music.stop();
				}
				return true;
			}
		}
		boolean handled = switch (tab()) {
			case SYSTEM -> false;
			case PLAYLISTS -> clickPlaylists(x, y, wasTyping);
			case FILES -> clickFiles(x, y);
		};
		return handled || super.mouseClicked(event, doubleClick);
	}

	private boolean clickPlaylists(double x, double y, boolean wasTyping) {
		if (SalamiWindow.inside(linkField(), x, y)) {
			typing = true;
			return true;
		}
		if (SalamiWindow.inside(importButton(), x, y)) {
			startImport();
			return true;
		}
		int[] list = playlistList();
		List<Playlist> playlists = music.library().playlists();
		if (SalamiWindow.inside(list, x, y)) {
			int index = (int) ((y - list[1] + playlistScroll) / PLAYLIST_ROW);
			if (index >= 0 && index < playlists.size()) {
				selected = playlists.get(index).key();
				trackScroll = 0;
				status = "";
			}
			return true;
		}
		Playlist current = selectedPlaylist();
		if (current == null) {
			return false;
		}
		String[] labels = playlistButtonLabels(current);
		for (int i = 0; i < 3; i++) {
			if (labels[i] != null && SalamiWindow.inside(playlistButton(i), x, y)) {
				if (i == 2) {
					music.library().remove(current.key());
					selected = null;
					report("salami.music.removed", false, current.title());
				} else if (i == 0 && current.previews()) {
					playPreviews(current, 0);
				} else {
					openInApp(current);
				}
				return true;
			}
		}
		int track = trackAt(x, y);
		if (track >= 0) {
			if (current.previews()) {
				playPreviews(current, track);
			} else {
				report("salami.music.no_own_audio", false);
			}
			return true;
		}
		return false;
	}

	private boolean clickFiles(double x, double y) {
		if (SalamiWindow.inside(fileButton(0), x, y)) {
			Music.openExternally(music.library().directory().toAbsolutePath().toString());
			return true;
		}
		if (SalamiWindow.inside(fileButton(1), x, y)) {
			music.library().scanFiles();
			report("salami.music.files.found", false, music.library().files().size());
			return true;
		}
		int track = trackAt(x, y);
		if (track >= 0) {
			music.playFiles(track, I18n.get("salami.music.label.file"));
			status = "";
			return true;
		}
		return false;
	}

	private int trackAt(double x, double y) {
		int[] list = trackList();
		if (!SalamiWindow.inside(list, x, y)) {
			return -1;
		}
		int index = (int) ((y - list[1] + trackScroll) / TRACK_ROW);
		return index >= 0 && index < shownTracks().size() ? index : -1;
	}

	private void playPreviews(Playlist playlist, int start) {
		if (music.playPreviews(playlist, start, I18n.get("salami.music.label.preview"))) {
			report("salami.music.preview_note", false);
		}
	}

	private void openInApp(Playlist playlist) {
		if (Music.openLink(playlist.link())) {
			// ab jetzt steuert „Läuft auf dem PC“
			music.stop();
			report("salami.music.opened", false);
		} else {
			report("salami.music.error.unknown_link", true);
		}
	}

	private void startImport() {
		if (link.isBlank() || music.importing()) {
			typing = link.isBlank();
			return;
		}
		status = "";
		music.importLink(link, result -> {
			if (result.playlist() != null) {
				selected = result.playlist().key();
				trackScroll = 0;
				link = "";
				report("salami.music.imported", false, result.playlist().title(), result.playlist().tracks().size());
			} else {
				report(result.errorKey(), true);
			}
		});
	}

	private void report(String key, boolean error, Object... args) {
		status = I18n.get(key, args);
		statusError = error;
	}

	private void setVolume(double x) {
		int[] v = volumeSlider();
		module.volumeSetting().setFraction((x - v[0] - 2) / Math.max(1, v[2] - v[0] - 4));
	}

	@Override
	public boolean mouseDragged(MouseButtonEvent event, double dragX, double dragY) {
		if (draggingVolume) {
			setVolume(event.x() / uiScale);
			return true;
		}
		return super.mouseDragged(event, dragX, dragY);
	}

	@Override
	public boolean mouseReleased(MouseButtonEvent event) {
		draggingVolume = false;
		return super.mouseReleased(event);
	}

	@Override
	public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
		double x = mouseX / uiScale;
		double y = mouseY / uiScale;
		if (tab() == Tab.PLAYLISTS && SalamiWindow.inside(playlistList(), x, y)) {
			playlistScroll -= scrollY * PLAYLIST_ROW;
		} else {
			trackScroll -= scrollY * TRACK_ROW * 3;
		}
		clampScroll();
		return true;
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		if (SalamiMenuScreen.closeOnMenuKey(minecraft, event, typing)) {
			return true;
		}
		if (event.key() == InputConstants.KEY_ESCAPE) {
			if (typing) {
				typing = false;
				return true;
			}
			return super.keyPressed(event);
		}
		if (!typing) {
			return super.keyPressed(event);
		}
		switch (event.key()) {
			case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> startImport();
			case InputConstants.KEY_BACKSPACE -> {
				if (event.hasControlDown()) {
					link = "";
				} else if (!link.isEmpty()) {
					link = link.substring(0, link.offsetByCodePoints(link.length(), -1));
				}
			}
			case InputConstants.KEY_V -> {
				if (event.hasControlDown()) {
					append(minecraft.keyboardHandler.getClipboard());
				}
			}
			default -> {
				// Zeichen kommen über charTyped
			}
		}
		return true;
	}

	@Override
	public boolean charTyped(CharacterEvent event) {
		if (typing) {
			if (event.isAllowedChatCharacter()) {
				append(event.codepointAsString());
			}
			return true;
		}
		return super.charTyped(event);
	}

	private void append(String text) {
		StringBuilder b = new StringBuilder(link);
		text.codePoints().filter(c -> c > 32 && c != 127 && c != 0xA7).forEach(b::appendCodePoint);
		String next = b.toString();
		link = next.length() > MAX_LINK ? next.substring(0, MAX_LINK) : next;
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	@Override
	public boolean isPauseScreen() {
		return SalamiMenuScreen.pausesGame();
	}

	// ------------------------------------------------------------------ Tests

	/** Für Tests: Link setzen wie eingefügt. */
	public void setLinkForTest(String text) {
		link = "";
		append(text);
	}

	/** Für Tests: Reiter wählen und Playlist markieren. */
	public void showForTest(Tab t, @Nullable String playlistKey) {
		module.tabSetting().set(t);
		selected = playlistKey;
	}

	public String statusForTest() {
		return status;
	}

	/** Für Tests: Mittelpunkt des Knopfs {@code index} der Fußzeile in Bildschirm-Pixeln (GUI). */
	public double[] controlCenterForTest(int index) {
		int[] c = control(index);
		return new double[] {(c[0] + c[2]) / 2.0 * uiScale, (c[1] + c[3]) / 2.0 * uiScale};
	}

	/** Dateitypen, die der Reiter „Eigene Dateien“ nennt. */
	public static String extensions() {
		return String.join(", ", MusicLibrary.EXTENSIONS);
	}
}
