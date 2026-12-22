package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.config.SettingsProfiles;
import dev.salamiclient.friends.ProfileShares;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.util.Chat;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.ConfirmScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;

import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;

/**
 * Einstellungs-Profile ({@link SettingsProfiles}): die aktuellen Einstellungen unter einem Namen speichern, ein
 * Profil laden, mit den aktuellen Einstellungen überschreiben, löschen – und eins „überall“ benutzen: dann gilt
 * es in jeder Minecraft-Version und jedem Launcher-Profil und jede Änderung landet darin. Profile lassen sich per
 * Code teilen ({@link ShareProfileScreen}).
 */
public final class ProfilesScreen extends Screen {
	private static final int PAD = SalamiWindow.PAD;
	private static final int ROW = 28;
	private static final int ROW_GAP = 3;

	private final Screen parent;
	private float uiScale = 1f;
	private List<SettingsProfiles.Profile> profiles = List.of();
	private String activeId;
	private String selected;
	private String name = "";
	private boolean typing;
	private double scroll;
	private String status = "";
	private boolean statusError;

	public ProfilesScreen(Screen parent) {
		super(Component.translatable("salami.profiles.title"));
		this.parent = parent;
	}

	@Override
	protected void init() {
		uiScale = GuiScaleModule.clickGuiScale();
		reload();
	}

	private void reload() {
		profiles = SettingsProfiles.list();
		activeId = SettingsProfiles.activeId();
		if (selected != null && profiles.stream().noneMatch(p -> p.id().equals(selected))) {
			selected = null;
		}
	}

	/** Für {@link SalamiClient#isTyping}: die Tastatur gehört dem Namensfeld. */
	public boolean isTyping() {
		return typing;
	}

	// ------------------------------------------------------------------ Layout

	private int[] frame() {
		return SalamiWindow.frame(Math.round(width / uiScale), Math.round(height / uiScale), 380, 320);
	}

	private int[] nameField() {
		int[] f = frame();
		int y = SalamiWindow.contentTop(f) + 14;
		return new int[] {f[0] + PAD, y, f[2] - PAD - 92, y + 18};
	}

	private int[] saveButton() {
		int[] n = nameField();
		return new int[] {n[2] + 6, n[1], frame()[2] - PAD, n[3]};
	}

	private int[] listArea() {
		int[] f = frame();
		return new int[] {f[0] + PAD, nameField()[3] + 8, f[2] - PAD, f[3] - PAD - 2 * 20 - 3 - 14};
	}

	private enum Action {
		LOAD("salami.profiles.load", Skin.ButtonKind.PRIMARY),
		UPDATE("salami.profiles.update", Skin.ButtonKind.SECONDARY),
		EVERYWHERE("salami.profiles.everywhere", Skin.ButtonKind.SECONDARY),
		DELETE("salami.profiles.delete", Skin.ButtonKind.DANGER);

		final String key;
		final Skin.ButtonKind kind;

		Action(String key, Skin.ButtonKind kind) {
			this.key = key;
			this.kind = kind;
		}
	}

	private int[] actionButton(Action a) {
		int[] f = frame();
		int n = Action.values().length;
		int gap = 5;
		int w = (f[2] - f[0] - 2 * PAD - gap * (n - 1)) / n;
		int x = f[0] + PAD + a.ordinal() * (w + gap);
		int y = f[3] - PAD - 2 * 18 - 5;
		return new int[] {x, y, x + w, y + 18};
	}

	/** Zweite Knopfreihe: das gewählte Profil teilen, daneben einen Code eingeben. */
	private int[] shareButton(boolean redeem) {
		int[] f = frame();
		int w = (f[2] - f[0] - 2 * PAD - 5) / 2;
		int x = f[0] + PAD + (redeem ? w + 5 : 0);
		return new int[] {x, f[3] - PAD - 18, x + w, f[3] - PAD};
	}

	private int rowY(int index) {
		return listArea()[1] + index * (ROW + ROW_GAP) - (int) scroll;
	}

	private void clampScroll() {
		int[] a = listArea();
		int content = profiles.size() * (ROW + ROW_GAP);
		scroll = Math.max(0, Math.min(scroll, Math.max(0, content - (a[3] - a[1]))));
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
		Skin.Ink ink = skin.ink(Skin.Surface.WINDOW);
		int mx = (int) (mouseX / uiScale);
		int my = (int) (mouseY / uiScale);

		g.pose().pushMatrix();
		g.pose().scale(uiScale, uiScale);
		int[] f = frame();
		SalamiWindow.draw(g, font, f, title.getString(), mx, my, 0);
		String hint = I18n.get(SettingsProfiles.shared() ? "salami.profiles.hint" : "salami.profiles.hint_local");
		TextFit.draw(g, font, hint, f[0] + PAD, SalamiWindow.contentTop(f), f[2] - f[0] - 2 * PAD, ink.dim());

		field(g, skin);
		int[] save = saveButton();
		boolean canSave = !name.isBlank();
		skin.button(g, font, save[0], save[1], save[2] - save[0], save[3] - save[1], I18n.get("salami.profiles.save_new"),
			canSave ? Skin.ButtonKind.PRIMARY : Skin.ButtonKind.SECONDARY, Skin.UiState.of(SalamiWindow.inside(save, mx, my), canSave));

		renderList(g, skin, mx, my);

		boolean has = selected != null;
		for (Action a : Action.values()) {
			int[] r = actionButton(a);
			String label = I18n.get(a == Action.EVERYWHERE && selected != null && selected.equals(activeId) ? "salami.profiles.everywhere_off" : a.key);
			skin.button(g, font, r[0], r[1], r[2] - r[0], r[3] - r[1], label, a.kind, Skin.UiState.of(SalamiWindow.inside(r, mx, my), has));
		}
		int[] share = shareButton(false);
		skin.button(g, font, share[0], share[1], share[2] - share[0], share[3] - share[1], I18n.get("salami.shares.menu"),
			Skin.ButtonKind.SECONDARY, Skin.UiState.of(SalamiWindow.inside(share, mx, my), has && ProfileShares.available()));
		int[] redeem = shareButton(true);
		skin.button(g, font, redeem[0], redeem[1], redeem[2] - redeem[0], redeem[3] - redeem[1], I18n.get("salami.shares.enter"),
			Skin.ButtonKind.SECONDARY, Skin.UiState.of(SalamiWindow.inside(redeem, mx, my), ProfileShares.available()));
		if (!status.isEmpty()) {
			int y = actionButton(Action.LOAD)[1] - 12;
			TextFit.drawCentered(g, font, status, (f[0] + f[2]) / 2, y, f[2] - f[0] - 2 * PAD, statusError ? ink.warning() : ink.accent());
		}
		g.pose().popMatrix();
	}

	private void field(GuiGraphics g, Skin skin) {
		int[] r = nameField();
		Skin.Ink ink = skin.ink(Skin.Surface.INPUT);
		skin.input(g, r[0], r[1], r[2] - r[0], r[3] - r[1], typing);
		int inner = r[2] - r[0] - 8;
		if (name.isEmpty()) {
			TextFit.draw(g, font, I18n.get("salami.profiles.name_placeholder"), r[0] + 4, r[1] + 5, inner, ink.dim());
		} else {
			GuiDraw.text(g, font, font.plainSubstrByWidth(name, inner, true), r[0] + 4, r[1] + 5, ink.text(), false);
		}
		if (typing && (System.currentTimeMillis() / 500) % 2 == 0) {
			int cx = r[0] + 4 + Math.min(font.width(name), inner);
			g.fill(cx, r[1] + 4, cx + 1, r[3] - 4, ink.text());
		}
	}

	private void renderList(GuiGraphics g, Skin skin, int mx, int my) {
		int[] a = listArea();
		Skin.Ink window = skin.ink(Skin.Surface.WINDOW);
		if (profiles.isEmpty()) {
			TextFit.drawCentered(g, font, I18n.get("salami.profiles.empty"), (a[0] + a[2]) / 2, (a[1] + a[3]) / 2 - 4, a[2] - a[0], window.dim());
			return;
		}
		clampScroll();
		Skin.Ink card = skin.ink(Skin.Surface.CARD);
		SimpleDateFormat date = new SimpleDateFormat("dd.MM.yyyy HH:mm");
		g.enableScissor(a[0] - 2, a[1], a[2] + 2, a[3]);
		for (int i = 0; i < profiles.size(); i++) {
			SettingsProfiles.Profile p = profiles.get(i);
			int y = rowY(i);
			if (y + ROW < a[1] || y > a[3]) {
				continue;
			}
			boolean hovered = mx >= a[0] && mx < a[2] && my >= Math.max(y, a[1]) && my < Math.min(y + ROW, a[3]);
			boolean sel = p.id().equals(selected);
			skin.row(g, a[0], y, a[2] - a[0], ROW, sel, Skin.UiState.of(hovered));
			boolean active = p.id().equals(activeId);
			String badge = active ? I18n.get("salami.profiles.active_badge") : "";
			int badgeW = active ? font.width(badge) + 8 : 0;
			TextFit.draw(g, font, p.name(), a[0] + 8, y + 5, a[2] - a[0] - 16 - badgeW, sel ? card.accent() : card.text());
			String sub = I18n.get("salami.profiles.meta", p.mcVersion(), p.savedAt() > 0 ? date.format(new Date(p.savedAt())) : "?");
			if (p.look() != null) {
				sub += " · " + I18n.get("salami.look." + p.look());
			}
			TextFit.draw(g, font, sub, a[0] + 8, y + 16, a[2] - a[0] - 16, card.dim());
			if (active) {
				GuiDraw.text(g, font, badge, a[2] - 4 - font.width(badge), y + 5, card.accent(), false);
			}
		}
		g.disableScissor();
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
		typing = SalamiWindow.inside(nameField(), x, y);
		if (typing) {
			return true;
		}
		if (SalamiWindow.inside(saveButton(), x, y)) {
			saveNew();
			return true;
		}
		for (Action a : Action.values()) {
			if (SalamiWindow.inside(actionButton(a), x, y)) {
				if (selected != null) {
					run(a);
				}
				return true;
			}
		}
		if (ProfileShares.available()) {
			if (SalamiWindow.inside(shareButton(false), x, y)) {
				if (selectedProfile() != null) {
					minecraft.setScreen(new ShareProfileScreen(this, selectedProfile()));
				}
				return true;
			}
			if (SalamiWindow.inside(shareButton(true), x, y)) {
				minecraft.setScreen(new ShareProfileScreen(this, null));
				return true;
			}
		}
		int[] area = listArea();
		if (x >= area[0] && x < area[2] && y >= area[1] && y < area[3]) {
			for (int i = 0; i < profiles.size(); i++) {
				int ry = rowY(i);
				if (y >= ry && y < ry + ROW) {
					selected = profiles.get(i).id();
					if (doubleClick) {
						run(Action.LOAD);
					}
					return true;
				}
			}
		}
		return super.mouseClicked(event, doubleClick);
	}

	@Override
	public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
		scroll -= scrollY * (ROW + ROW_GAP);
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
			case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> saveNew();
			case InputConstants.KEY_BACKSPACE -> {
				if (!name.isEmpty()) {
					name = name.substring(0, name.offsetByCodePoints(name.length(), -1));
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
		StringBuilder b = new StringBuilder(name);
		text.codePoints().filter(c -> c >= 32 && c != 127 && c != 0xA7).forEach(b::appendCodePoint);
		String next = b.toString();
		if (next.codePointCount(0, next.length()) > SettingsProfiles.MAX_NAME) {
			next = next.substring(0, next.offsetByCodePoints(0, SettingsProfiles.MAX_NAME));
		}
		name = next;
	}

	// ------------------------------------------------------------------ Aktionen

	private void saveNew() {
		if (name.isBlank()) {
			typing = true;
			return;
		}
		try {
			SalamiClient.get().config().saveNow();
			SettingsProfiles.Profile p = SettingsProfiles.create(SalamiClient.get().config(), name);
			selected = p.id();
			name = "";
			typing = false;
			report("salami.profiles.saved", false, p.name());
		} catch (IOException e) {
			SalamiClient.LOG.warn("Saving settings profile failed", e);
			report("salami.profiles.failed", true);
		}
		reload();
	}

	/** Ein geteiltes Profil ist angekommen ({@link ShareProfileScreen}): auswählen, geladen wird es erst auf Klick. */
	void received(SettingsProfiles.Profile added, String from) {
		selected = added.id();
		scroll = 0;
		report("salami.shares.received", false, added.name(), from);
	}

	private SettingsProfiles.Profile selectedProfile() {
		return profiles.stream().filter(p -> p.id().equals(selected)).findFirst().orElse(null);
	}

	private void run(Action action) {
		SettingsProfiles.Profile p = selectedProfile();
		if (p == null) {
			return;
		}
		switch (action) {
			case LOAD -> confirm("salami.profiles.load_question", p.name(), () -> {
				try {
					SettingsProfiles.load(SalamiClient.get().config(), p.id());
					SalamiClient.get().config().saveNow();
					report("salami.profiles.loaded", false, p.name());
				} catch (IOException e) {
					SalamiClient.LOG.warn("Loading settings profile failed", e);
					report("salami.profiles.failed", true);
				}
			});
			case UPDATE -> {
				try {
					SettingsProfiles.overwrite(SalamiClient.get().config(), p.id());
					report("salami.profiles.updated", false, p.name());
				} catch (IOException e) {
					SalamiClient.LOG.warn("Updating settings profile failed", e);
					report("salami.profiles.failed", true);
				}
			}
			case EVERYWHERE -> {
				if (p.id().equals(activeId)) {
					SettingsProfiles.setActive(null);
					report("salami.profiles.everywhere_cleared", false, p.name());
				} else {
					// erst die aktuellen Einstellungen übernehmen? Nein: das Profil gilt – also laden
					try {
						SettingsProfiles.load(SalamiClient.get().config(), p.id());
						SettingsProfiles.setActive(p.id());
						SalamiClient.get().config().saveNow();
						report("salami.profiles.everywhere_set", false, p.name());
					} catch (IOException e) {
						SalamiClient.LOG.warn("Activating settings profile failed", e);
						report("salami.profiles.failed", true);
					}
				}
			}
			case DELETE -> confirm("salami.profiles.delete_question", p.name(), () -> {
				try {
					SettingsProfiles.delete(p.id());
					report("salami.profiles.deleted", false, p.name());
				} catch (IOException e) {
					SalamiClient.LOG.warn("Deleting settings profile failed", e);
					report("salami.profiles.failed", true);
				}
			});
		}
		reload();
	}

	private void confirm(String questionKey, String profileName, Runnable action) {
		minecraft.setScreen(new ConfirmScreen(ok -> {
			if (ok) {
				action.run();
			}
			minecraft.setScreen(this);
		}, title, Component.translatable(questionKey, profileName)));
	}

	private void report(String key, boolean error, Object... args) {
		status = I18n.get(key, args);
		statusError = error;
		if (error) {
			Chat.warn(key, args);
		}
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	@Override
	public boolean isPauseScreen() {
		return SalamiMenuScreen.pausesGame();
	}

	/** Für Tests: Namen setzen und speichern wie per Tastatur. */
	public void saveForTest(String profileName) {
		name = profileName;
		saveNew();
	}
}
