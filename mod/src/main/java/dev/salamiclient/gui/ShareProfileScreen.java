package dev.salamiclient.gui;

import com.mojang.blaze3d.platform.InputConstants;
import dev.salamiclient.SalamiClient;
import dev.salamiclient.config.SettingsProfiles;
import dev.salamiclient.friends.Friends;
import dev.salamiclient.friends.ProfileShares;
import dev.salamiclient.friends.ProfileShares.Access;
import dev.salamiclient.friends.ProfileShares.Share;
import dev.salamiclient.gui.skin.Icons;
import dev.salamiclient.gui.skin.Skin;
import dev.salamiclient.gui.skin.TextFit;
import dev.salamiclient.modules.client.GuiScaleModule;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Einstellungs-Profil per Code teilen – oder einen Code eingeben ({@code profile == null}).
 *
 * <p>Teilen: links, wer den Code benutzen darf (alle, Freunde, bestimmte Leute), rechts die eigenen Codes (Klick:
 * Freigabe ändern, ×: löschen), unten der Code. Eingeben: Das Profil landet in der Liste der eigenen Profile und
 * gilt erst, wenn man es dort lädt.
 */
public final class ShareProfileScreen extends Screen {
	private static final int PAD = SalamiWindow.PAD;
	private static final int ROW = 20;
	private static final int CODE_ROW = 26;
	private static final int CHIP = 14;
	private static final int BUTTON = 18;
	private static final int MAX_PEOPLE = 50;
	private static final int CODE_LENGTH = 8;
	private static final Pattern PLAYER_NAME = Pattern.compile("[A-Za-z0-9_]{1,16}");

	private final ProfilesScreen parent;
	private final SettingsProfiles.@Nullable Profile profile;
	private float uiScale = 1f;

	private Access access = Access.EVERYONE;
	private final List<String> people = new ArrayList<>();
	private List<Share> shares = List.of();
	/** Der gerade erstellte oder angeklickte Code. */
	private @Nullable Share current;
	private String input = "";
	private boolean typing;
	private boolean busy;
	private String status = "";
	private boolean statusError;
	private double scroll;

	public ShareProfileScreen(ProfilesScreen parent, SettingsProfiles.@Nullable Profile profile) {
		super(profile != null ? Component.translatable("salami.shares.title", profile.name()) : Component.translatable("salami.shares.redeem.title"));
		this.parent = parent;
		this.profile = profile;
		typing = profile == null;
		if (profile != null) {
			ProfileShares.list(result -> {
				if (result.value() != null) {
					shares = result.value();
				} else {
					fail(result.error());
				}
			});
		}
	}

	@Override
	protected void init() {
		uiScale = GuiScaleModule.clickGuiScale();
	}

	/** Für {@link SalamiClient#isTyping}: die Tastatur gehört dem Eingabefeld. */
	public boolean isTyping() {
		return typing;
	}

	// ------------------------------------------------------------------ Layout

	private int[] frame() {
		return SalamiWindow.frame(Math.round(width / uiScale), Math.round(height / uiScale), 380, profile != null ? 290 : 190);
	}

	private int bottom() {
		return frame()[3] - PAD;
	}

	/** Linke Spalte bis hier, rechts die eigenen Codes. */
	private int split() {
		int[] f = frame();
		return f[0] + PAD + (f[2] - f[0] - 2 * PAD) * 52 / 100;
	}

	private int[] accessRow(int i) {
		int y = SalamiWindow.contentTop(frame()) + 13 + i * (ROW + 3);
		return new int[] {frame()[0] + PAD, y, split() - 6, y + ROW};
	}

	private int[] field() {
		int[] f = frame();
		if (profile == null) {
			int y = SalamiWindow.contentTop(f) + 38;
			return new int[] {f[0] + PAD, y, f[2] - PAD, y + 26};
		}
		int y = accessRow(2)[3] + 6;
		return new int[] {f[0] + PAD, y, split() - 6 - BUTTON - 4, y + BUTTON};
	}

	private int[] addButton() {
		int[] r = field();
		return new int[] {r[2] + 4, r[1], r[2] + 4 + BUTTON, r[3]};
	}

	private int codeAreaTop() {
		return bottom() - 30;
	}

	/** Ausgewählte Spieler, danach Vorschläge aus der Freundesliste. */
	private record Chip(String name, boolean chosen, int[] r) {}

	private List<Chip> chips() {
		List<Chip> out = new ArrayList<>();
		if (profile == null || access != Access.PEOPLE) {
			return out;
		}
		List<String> names = new ArrayList<>(people);
		String filter = input.toLowerCase(Locale.ROOT);
		Friends.friends().stream().map(Friends.Friend::name)
			.filter(n -> !chosen(n) && n.toLowerCase(Locale.ROOT).contains(filter)).forEach(names::add);
		int left = field()[0];
		int right = split() - 6;
		int x = left;
		int y = field()[3] + 5;
		for (int i = 0; i < names.size(); i++) {
			int w = Math.min(right - left, TextFit.lineWidth(font, names.get(i)) + 18);
			if (x + w > right && x > left) {
				x = left;
				y += CHIP + 3;
			}
			if (y + CHIP > codeAreaTop() - 14) {
				break;
			}
			out.add(new Chip(names.get(i), i < people.size(), new int[] {x, y, x + w, y + CHIP}));
			x += w + 3;
		}
		return out;
	}

	private int[] listArea() {
		int[] f = frame();
		return new int[] {split() + 6, SalamiWindow.contentTop(f) + 13, f[2] - PAD, codeAreaTop() - 14};
	}

	private int codeRowY(int i) {
		return listArea()[1] + i * (CODE_ROW + 3) - (int) scroll;
	}

	private int[] deleteButton(int i) {
		int right = listArea()[2] - 4;
		int y = codeRowY(i) + 5;
		return new int[] {right - 16, y, right, y + 16};
	}

	/** Knöpfe unten rechts, von rechts nach links. */
	private int[] button(int fromRight) {
		int[] f = frame();
		int w = profile == null ? 130 : 92;
		int right = f[2] - PAD - fromRight * (w + 5);
		return new int[] {right - w, bottom() - BUTTON, right, bottom()};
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
		if (profile == null) {
			drawRedeem(g, skin, ink, mx, my);
		} else {
			drawShare(g, skin, ink, mx, my);
		}
		g.pose().popMatrix();
	}

	private void drawRedeem(GuiGraphics g, Skin skin, Skin.Ink ink, int mx, int my) {
		int[] f = frame();
		int w = f[2] - f[0] - 2 * PAD;
		int y = SalamiWindow.contentTop(f);
		TextFit.draw(g, font, I18n.get("salami.shares.redeem.text"), f[0] + PAD, y + 4, w, ink.text());
		TextFit.draw(g, font, I18n.get("salami.shares.redeem.text2"), f[0] + PAD, y + 18, w, ink.dim());
		int[] r = field();
		Skin.Ink in = skin.ink(Skin.Surface.INPUT);
		skin.input(g, r[0], r[1], r[2] - r[0], r[3] - r[1], typing);
		boolean empty = input.isEmpty();
		bigText(g, empty ? "ABCD-EFGH" : shown(input), (r[0] + r[2]) / 2, r[1] + 5, empty ? in.dim() : in.text(), true);
		statusLine(g, ink, r[3] + 8);
		boolean ready = input.length() == CODE_LENGTH && !busy;
		int[] b = button(0);
		skin.button(g, font, b[0], b[1], b[2] - b[0], b[3] - b[1], I18n.get(busy ? "salami.shares.busy" : "salami.shares.redeem.button"),
			ready ? Skin.ButtonKind.PRIMARY : Skin.ButtonKind.SECONDARY, Skin.UiState.of(SalamiWindow.inside(b, mx, my), ready));
	}

	private void drawShare(GuiGraphics g, Skin skin, Skin.Ink ink, int mx, int my) {
		int[] f = frame();
		int top = SalamiWindow.contentTop(f);
		Skin.Ink card = skin.ink(Skin.Surface.CARD);
		skin.heading(g, font, I18n.get("salami.shares.who"), f[0] + PAD, top, ink.accent(), 1f);
		for (Access a : Access.values()) {
			int[] r = accessRow(a.ordinal());
			boolean sel = a == access;
			skin.row(g, r[0], r[1], r[2] - r[0], ROW, sel, Skin.UiState.of(SalamiWindow.inside(r, mx, my)));
			skin.checkbox(g, r[0] + 6, r[1] + 6, 8, sel, Skin.UiState.of(SalamiWindow.inside(r, mx, my)));
			TextFit.draw(g, font, I18n.get("salami.shares.access." + a.id()), r[0] + 20, r[1] + 6, r[2] - r[0] - 26, sel ? card.accent() : card.text());
		}
		if (access == Access.PEOPLE) {
			drawPeople(g, skin, mx, my);
		} else {
			int y = accessRow(2)[3] + 8;
			for (String line : TextFit.wrap(font, I18n.get("salami.shares.access." + access.id() + ".text"), split() - 6 - f[0] - PAD, 3)) {
				TextFit.line(g, font, line, f[0] + PAD, y, ink.dim(), false);
				y += 10;
			}
		}
		drawCodes(g, skin, ink, mx, my);

		statusLine(g, ink, codeAreaTop() - 10);
		int[] first = button(0);
		int[] second = button(1);
		if (current != null) {
			// der Code groß links, daneben Kopieren und (nach dem Anklicken eines Codes) Freigabe speichern
			bigText(g, current.code(), f[0] + PAD, bottom() - 17, ink.accent(), false);
			boolean change = changed();
			skin.button(g, font, first[0], first[1], first[2] - first[0], BUTTON, I18n.get(change ? "salami.shares.save" : "salami.shares.copy"),
				Skin.ButtonKind.PRIMARY, Skin.UiState.of(SalamiWindow.inside(first, mx, my), !busy && (!change || valid())));
			skin.button(g, font, second[0], second[1], second[2] - second[0], BUTTON, I18n.get("salami.shares.new"),
				Skin.ButtonKind.SECONDARY, Skin.UiState.of(SalamiWindow.inside(second, mx, my), !busy));
		} else {
			boolean ready = valid() && !busy;
			skin.button(g, font, first[0], first[1], first[2] - first[0], BUTTON, I18n.get(busy ? "salami.shares.busy" : "salami.shares.create"),
				ready ? Skin.ButtonKind.PRIMARY : Skin.ButtonKind.SECONDARY, Skin.UiState.of(SalamiWindow.inside(first, mx, my), ready));
			TextFit.draw(g, font, I18n.get("salami.shares.private"), f[0] + PAD, bottom() - 13, first[0] - f[0] - PAD - 8, ink.dim());
		}
	}

	private void drawPeople(GuiGraphics g, Skin skin, int mx, int my) {
		int[] r = field();
		Skin.Ink in = skin.ink(Skin.Surface.INPUT);
		skin.input(g, r[0], r[1], r[2] - r[0], r[3] - r[1], typing);
		if (input.isEmpty()) {
			TextFit.draw(g, font, I18n.get("salami.shares.people.placeholder"), r[0] + 4, r[1] + 5, r[2] - r[0] - 8, in.dim());
		} else {
			TextFit.line(g, font, input, r[0] + 4, r[1] + 5, in.text(), false);
		}
		if (typing && (System.currentTimeMillis() / 500) % 2 == 0) {
			int cx = r[0] + 4 + TextFit.lineWidth(font, input);
			g.fill(cx, r[1] + 4, cx + 1, r[3] - 4, in.text());
		}
		int[] add = addButton();
		boolean ok = PLAYER_NAME.matcher(input).matches() && !chosen(input);
		Skin.ButtonKind addKind = ok ? Skin.ButtonKind.PRIMARY : Skin.ButtonKind.SECONDARY;
		Skin.UiState addState = Skin.UiState.of(SalamiWindow.inside(add, mx, my), ok);
		skin.iconButton(g, add[0], add[1], BUTTON, addKind, addState);
		Icons.plus(g, add[0] + (BUTTON - 7) / 2, add[1] + (BUTTON - 7) / 2, skin.buttonInk(addKind, addState));
		for (Chip chip : chips()) {
			int[] c = chip.r();
			Skin.ButtonKind kind = chip.chosen() ? Skin.ButtonKind.SELECTED : Skin.ButtonKind.SECONDARY;
			skin.button(g, font, c[0], c[1], c[2] - c[0], CHIP, chip.name() + (chip.chosen() ? " ×" : " +"), kind, Skin.UiState.of(SalamiWindow.inside(c, mx, my)));
		}
	}

	private void drawCodes(GuiGraphics g, Skin skin, Skin.Ink ink, int mx, int my) {
		int[] a = listArea();
		skin.heading(g, font, I18n.get("salami.shares.mine"), a[0], SalamiWindow.contentTop(frame()), ink.accent(), 1f);
		if (shares.isEmpty()) {
			TextFit.draw(g, font, I18n.get("salami.shares.none"), a[0], a[1] + 4, a[2] - a[0], ink.dim());
			return;
		}
		clampScroll();
		Skin.Ink card = skin.ink(Skin.Surface.CARD);
		g.enableScissor(a[0] - 2, a[1], a[2] + 2, a[3]);
		for (int i = 0; i < shares.size(); i++) {
			Share share = shares.get(i);
			int y = codeRowY(i);
			if (y + CODE_ROW < a[1] || y > a[3]) {
				continue;
			}
			boolean over = SalamiWindow.inside(a, mx, my) && my >= y && my < y + CODE_ROW;
			boolean sel = current != null && current.code().equals(share.code());
			skin.row(g, a[0], y, a[2] - a[0], CODE_ROW, sel, Skin.UiState.of(over));
			int w = a[2] - a[0] - 32;
			TextFit.line(g, font, share.code(), a[0] + 7, y + 4, sel ? card.accent() : card.text(), false);
			int codeW = TextFit.lineWidth(font, share.code()) + 6;
			TextFit.draw(g, font, share.name(), a[0] + 7 + codeW, y + 4, w - codeW, card.dim());
			String who = share.access() == Access.PEOPLE ? String.join(", ", share.people()) : I18n.get("salami.shares.access." + share.access().id());
			TextFit.draw(g, font, who + " · " + I18n.get("salami.shares.uses", share.uses()), a[0] + 7, y + 15, w, card.dim());
			int[] d = deleteButton(i);
			Skin.UiState state = Skin.UiState.of(over && SalamiWindow.inside(d, mx, my), !busy);
			skin.iconButton(g, d[0], d[1], 16, Skin.ButtonKind.DANGER, state);
			Icons.cross(g, d[0] + 5, d[1] + 5, skin.buttonInk(Skin.ButtonKind.DANGER, state));
		}
		g.disableScissor();
	}

	private void statusLine(GuiGraphics g, Skin.Ink ink, int y) {
		if (!status.isEmpty()) {
			int[] f = frame();
			TextFit.drawCentered(g, font, status, (f[0] + f[2]) / 2, y, f[2] - f[0] - 2 * PAD, statusError ? ink.warning() : ink.accent());
		}
	}

	private void bigText(GuiGraphics g, String text, int x, int y, int color, boolean centered) {
		g.pose().pushMatrix();
		g.pose().translate(centered ? x - TextFit.lineWidth(font, text) : x, y);
		g.pose().scale(2f, 2f);
		TextFit.line(g, font, text, 0, 0, color, false);
		g.pose().popMatrix();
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
		if (profile == null) {
			typing = SalamiWindow.inside(field(), x, y);
			if (SalamiWindow.inside(button(0), x, y)) {
				redeem();
			}
			return true;
		}
		typing = access == Access.PEOPLE && SalamiWindow.inside(field(), x, y);
		if (typing || busy) {
			return true;
		}
		for (Access a : Access.values()) {
			if (SalamiWindow.inside(accessRow(a.ordinal()), x, y)) {
				access = a;
				typing = a == Access.PEOPLE;
				return true;
			}
		}
		if (access == Access.PEOPLE) {
			if (SalamiWindow.inside(addButton(), x, y)) {
				addPerson(input);
				return true;
			}
			for (Chip chip : chips()) {
				if (SalamiWindow.inside(chip.r(), x, y)) {
					if (chip.chosen()) {
						people.remove(chip.name());
					} else {
						addPerson(chip.name());
					}
					return true;
				}
			}
		}
		if (SalamiWindow.inside(button(0), x, y)) {
			primary();
			return true;
		}
		if (current != null && SalamiWindow.inside(button(1), x, y)) {
			current = null;
			status = "";
			return true;
		}
		if (SalamiWindow.inside(listArea(), x, y)) {
			for (int i = 0; i < shares.size(); i++) {
				int ry = codeRowY(i);
				if (y >= ry && y < ry + CODE_ROW) {
					if (SalamiWindow.inside(deleteButton(i), x, y)) {
						delete(shares.get(i));
					} else {
						select(shares.get(i));
					}
					return true;
				}
			}
		}
		return super.mouseClicked(event, doubleClick);
	}

	@Override
	public boolean mouseScrolled(double mouseX, double mouseY, double scrollX, double scrollY) {
		scroll -= scrollY * (CODE_ROW + 3);
		clampScroll();
		return true;
	}

	private void clampScroll() {
		int[] a = listArea();
		scroll = Math.max(0, Math.min(scroll, Math.max(0, shares.size() * (CODE_ROW + 3) - (a[3] - a[1]))));
	}

	@Override
	public boolean keyPressed(KeyEvent event) {
		if (SalamiMenuScreen.closeOnMenuKey(minecraft, event, typing)) {
			return true;
		}
		if (event.key() == InputConstants.KEY_ESCAPE || !typing) {
			return super.keyPressed(event);
		}
		switch (event.key()) {
			case InputConstants.KEY_RETURN, InputConstants.KEY_NUMPADENTER -> {
				if (profile == null) {
					redeem();
				} else {
					addPerson(input);
				}
			}
			case InputConstants.KEY_BACKSPACE -> input = input.isEmpty() ? "" : input.substring(0, input.length() - 1);
			case InputConstants.KEY_V -> {
				if (event.hasControlDown()) {
					type(minecraft.keyboardHandler.getClipboard());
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
		if (!typing) {
			return super.charTyped(event);
		}
		type(event.codepointAsString());
		return true;
	}

	/** Code: nur Buchstaben und Ziffern, groß, höchstens acht (Bindestrich und Leerzeichen fallen weg). Name: wie bei Minecraft. */
	private void type(String text) {
		StringBuilder b = new StringBuilder(input);
		int max = profile == null ? CODE_LENGTH : 16;
		for (char c : text.toCharArray()) {
			boolean letter = c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9';
			if (b.length() < max && (letter || profile != null && c == '_')) {
				b.append(profile == null ? Character.toUpperCase(c) : c);
			}
		}
		input = b.toString();
		if (profile == null) {
			status = "";
		}
	}

	private static String shown(String code) {
		return code.length() > 4 ? code.substring(0, 4) + "-" + code.substring(4) : code;
	}

	// ------------------------------------------------------------------ Aktionen

	private boolean chosen(String name) {
		return people.stream().anyMatch(p -> p.equalsIgnoreCase(name));
	}

	private void addPerson(String name) {
		if (PLAYER_NAME.matcher(name).matches() && !chosen(name) && people.size() < MAX_PEOPLE) {
			people.add(name);
			input = "";
		}
	}

	private boolean valid() {
		return access != Access.PEOPLE || !people.isEmpty();
	}

	/** Weicht die Auswahl von der Freigabe des offenen Codes ab? */
	private boolean changed() {
		return current != null && (current.access() != access || access == Access.PEOPLE && !List.copyOf(people).equals(current.people()));
	}

	private void select(Share share) {
		current = share;
		access = share.access();
		people.clear();
		people.addAll(share.people());
		status = "";
	}

	private void primary() {
		if (current != null && !changed()) {
			minecraft.keyboardHandler.setClipboard(current.code());
			say("salami.shares.copied");
			return;
		}
		if (!valid()) {
			return;
		}
		busy = true;
		if (current != null) {
			ProfileShares.update(current.code(), access, people, result -> finish(result, "salami.shares.saved"));
			return;
		}
		try {
			ProfileShares.create(profile.name(), SettingsProfiles.exportForShare(profile.id()), access, people, result -> finish(result, "salami.shares.ready"));
		} catch (IOException e) {
			busy = false;
			SalamiClient.LOG.warn("Sharing settings profile failed", e);
			fail(Component.translatable("salami.profiles.failed"));
		}
	}

	private void finish(ProfileShares.Outcome<Share> result, String message) {
		busy = false;
		Share share = result.value();
		if (share == null) {
			fail(result.error());
			return;
		}
		List<Share> next = new ArrayList<>(shares);
		int at = -1;
		for (int i = 0; i < next.size(); i++) {
			if (next.get(i).code().equals(share.code())) {
				at = i;
			}
		}
		if (at >= 0) {
			next.set(at, share);
		} else {
			next.addFirst(share);
		}
		shares = List.copyOf(next);
		select(share);
		say(message);
	}

	private void delete(Share share) {
		busy = true;
		ProfileShares.delete(share.code(), result -> {
			busy = false;
			if (result.error() != null) {
				fail(result.error());
				return;
			}
			shares = shares.stream().filter(s -> !s.code().equals(share.code())).toList();
			if (current != null && current.code().equals(share.code())) {
				current = null;
			}
			say("salami.shares.deleted");
		});
	}

	private void redeem() {
		if (busy || input.length() != CODE_LENGTH) {
			return;
		}
		busy = true;
		status = "";
		ProfileShares.open(input, result -> {
			busy = false;
			ProfileShares.Opened opened = result.value();
			if (opened == null) {
				fail(result.error());
				return;
			}
			try {
				SettingsProfiles.Profile added = SettingsProfiles.importShared(SalamiClient.get().config(), opened.name(), opened.data());
				if (minecraft.screen == this) {
					parent.received(added, opened.from());
					minecraft.setScreen(parent);
				}
			} catch (IOException | RuntimeException e) {
				SalamiClient.LOG.warn("Storing a shared settings profile failed", e);
				fail(Component.translatable("salami.profiles.failed"));
			}
		});
	}

	private void say(String key) {
		status = I18n.get(key);
		statusError = false;
	}

	private void fail(@Nullable Component error) {
		status = error != null ? error.getString() : "";
		statusError = true;
	}

	@Override
	public void onClose() {
		minecraft.setScreen(parent);
	}

	@Override
	public boolean isPauseScreen() {
		return SalamiMenuScreen.pausesGame();
	}

	// ------------------------------------------------------------------ für Tests

	public void typeForTest(String text) {
		type(text);
	}

	public void accessForTest(Access value, String... names) {
		access = value;
		people.clear();
		people.addAll(List.of(names));
	}

	/** Wie ein Klick auf den Hauptknopf. */
	public void submitForTest() {
		if (profile == null) {
			redeem();
		} else {
			primary();
		}
	}

	public @Nullable String codeForTest() {
		return current != null ? current.code() : null;
	}

	public String statusForTest() {
		return status;
	}
}
