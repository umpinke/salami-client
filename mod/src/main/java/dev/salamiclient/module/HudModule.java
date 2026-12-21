package dev.salamiclient.module;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.modules.client.GuiScaleModule;
import dev.salamiclient.render.GuiDraw;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ColorSetting;
import dev.salamiclient.setting.NumberSetting;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;

/**
 * Basis für verschiebbare HUD-Elemente (Overlay-System).
 *
 * <p>Position als Anteil der Bildschirmgröße (0..1, linke obere Ecke des Kastens samt Innenabstand),
 * damit sie bei jeder Auflösung und GUI-Skalierung stimmt. Verschoben und vergrößert wird im
 * HUD-Editor; die Positions-Settings sind in den Menüs ausgeblendet.
 *
 * <p>Aussehen: standardmäßig der gemeinsame HUD-Stil aus dem Modul „Oberfläche“ (Clean, Minimal
 * oder Klassisch). Mit „Eigener Stil“ bekommt das Element eigenen Hintergrund, Eckenradius und
 * Textschatten; mit „Eigene Farben“ eigene Akzent- und Textfarbe statt der Theme-Farben.
 */
public abstract class HudModule extends Module {
	public static final double MIN_SCALE = 0.5;
	public static final double MAX_SCALE = 4.0;

	public final NumberSetting x;
	public final NumberSetting y;
	public final NumberSetting scale;
	private final BoolSetting ownStyle;
	private final BoolSetting background;
	private final ColorSetting backgroundColor;
	private final NumberSetting cornerRadius;
	private final BoolSetting textShadow;
	private final BoolSetting customColors;
	private final ColorSetting accentColor;
	private final ColorSetting textColor;
	private final BoolSetting border;
	private final ColorSetting borderColor;
	private final NumberSetting borderWidth;
	private final NumberSetting padding;
	private final BoolSetting hideInF3;
	private final BoolSetting hideInChat;

	/** Stil des gerade gezeichneten Frames (für {@link #shadow()} usw. während {@link #render}). */
	private HudStyle frameStyle;

	protected HudModule(String id, Category category, boolean enabledByDefault, double defaultX, double defaultY) {
		super(id, category, enabledByDefault);
		this.x = add(new NumberSetting("x", defaultX, 0, 1, 0.001));
		this.y = add(new NumberSetting("y", defaultY, 0, 1, 0.001));
		x.hide();
		y.hide();
		this.scale = add(new NumberSetting("scale", 1.0, MIN_SCALE, MAX_SCALE, 0.05));
		scale.appearance();

		ownStyle = add(new BoolSetting("own_style", false));
		ownStyle.appearance();
		background = add(new BoolSetting("background", defaultBackground()));
		background.appearance().showIf(ownStyle::isOn);
		backgroundColor = add(new ColorSetting("background_color", 0x80000000));
		backgroundColor.appearance().showIf(() -> ownStyle.isOn() && background.isOn());
		cornerRadius = add(new NumberSetting("corner_radius", 3, 0, GuiDraw.MAX_RADIUS, 1));
		cornerRadius.appearance().showIf(() -> ownStyle.isOn() && background.isOn());
		border = add(new BoolSetting("border", false));
		border.appearance().showIf(() -> ownStyle.isOn() && background.isOn());
		borderColor = add(new ColorSetting("border_color", 0x40FFFFFF));
		borderColor.appearance().showIf(() -> ownStyle.isOn() && background.isOn() && border.isOn());
		borderWidth = add(new NumberSetting("border_width", 1, 1, 3, 1).unit("px"));
		borderWidth.appearance().showIf(() -> ownStyle.isOn() && background.isOn() && border.isOn());
		padding = add(new NumberSetting("padding", 3, 0, 8, 1).unit("px"));
		padding.appearance().showIf(() -> ownStyle.isOn() && background.isOn() && padded() && !drawsOwnBackground());
		if (!usesBackground()) {
			background.hide();
			backgroundColor.hide();
			cornerRadius.hide();
			border.hide();
			borderColor.hide();
			borderWidth.hide();
			padding.hide();
		}
		textShadow = add(new BoolSetting("text_shadow", defaultShadow()));
		textShadow.appearance().showIf(ownStyle::isOn);
		customColors = add(new BoolSetting("custom_colors", false));
		customColors.appearance();
		accentColor = add(new ColorSetting("accent_color", 0xFFB23A3A));
		accentColor.appearance().showIf(customColors::isOn);
		textColor = add(new ColorSetting("text_color", 0xFFFFFFFF));
		textColor.appearance().showIf(customColors::isOn);
		if (!usesText()) {
			textShadow.hide();
			customColors.hide();
			accentColor.hide();
			textColor.hide();
		}
		if (!usesBackground() && !usesText()) {
			ownStyle.hide();
		}
		hideInF3 = add(new BoolSetting("hide_in_f3", true));
		hideInF3.appearance();
		hideInChat = add(new BoolSetting("hide_in_chat", false));
		hideInChat.appearance();
	}

	/** Bei offenem Chat ausblenden? */
	public final boolean hidesInChat() {
		return hideInChat.isOn();
	}

	/** Bei offener F3-Anzeige ausblenden? (Vor dem Update immer.) */
	public final boolean hidesInF3() {
		return hideInF3.isOn();
	}

	// --- Was das Element unterstützt (Konstanten, werden schon im Konstruktor gefragt) ---

	/** Hintergrund bei „Eigener Stil“ standardmäßig an? */
	protected boolean defaultBackground() {
		return true;
	}

	/** Textschatten bei „Eigener Stil“ standardmäßig an? */
	protected boolean defaultShadow() {
		return false;
	}

	/** Gibt es überhaupt einen Hintergrund? */
	protected boolean usesBackground() {
		return true;
	}

	/** Zeichnet das Element seinen Hintergrund selbst (z. B. Keystrokes pro Taste)? */
	protected boolean drawsOwnBackground() {
		return false;
	}

	/**
	 * Braucht das Element Innenabstand um den Inhalt, wenn die Basis den Hintergrund zeichnet?
	 * {@code false}, wenn der Inhalt den Rand schon enthält (einzeilige Textanzeigen).
	 */
	protected boolean padded() {
		return true;
	}

	/** Zeigt das Element Text (sonst keine Text-Einstellungen)? */
	protected boolean usesText() {
		return true;
	}

	// --- Stil und Farben für die Unterklassen ---

	/** Aktueller Stil: eigener oder der gemeinsame aus „Oberfläche“. */
	public final HudStyle style() {
		if (!ownStyle.isOn()) {
			HudStyle global = GuiScaleModule.hudStyle();
			if (!usesBackground() && global.hasBackground()) {
				return new HudStyle(0, global.radius(), 0, true, global.accentLabels(), 0);
			}
			return global;
		}
		boolean bg = usesBackground() && background.isOn();
		int line = bg && border.isOn() ? borderColor.argb() : 0;
		return new HudStyle(bg ? backgroundColor.argb() : 0, cornerRadius.intValue(), line, textShadow.isOn(), false,
			bg ? padding.intValue() : 0, borderWidth.intValue());
	}

	private HudStyle currentStyle() {
		return frameStyle != null ? frameStyle : style();
	}

	/** Hervorhebungen (z. B. hohe Combo, „Bereit“). */
	public final int accentColor() {
		return customColors.isOn() ? accentColor.argb() : SalamiClient.get().theme().accent();
	}

	/** Normaler Text und Werte. */
	public final int textColor() {
		return customColors.isOn() ? textColor.argb() : SalamiClient.get().theme().text();
	}

	/**
	 * Bezeichnungen vor Werten („FPS“, „Ping“): ruhig und etwas blasser als der Wert – oder in der
	 * Akzentfarbe (Stil „Klassisch“, Einstellung „Bezeichnungen in Akzentfarbe“, eigene Farben).
	 */
	public final int labelColor() {
		if (customColors.isOn() || currentStyle().accentLabels()) {
			return accentColor();
		}
		return GuiDraw.fade(textColor(), 0.62F);
	}

	/** Nebensächlicher Text (etwas blasser als {@link #textColor()}). */
	public final int dimColor() {
		if (!customColors.isOn()) {
			return SalamiClient.get().theme().textDim();
		}
		return GuiDraw.fade(textColor.argb(), 0.7F);
	}

	/** Hintergrundfarbe oder 0, wenn das Element keinen Hintergrund hat. */
	public final int backgroundColor() {
		return currentStyle().background();
	}

	public final boolean shadow() {
		return currentStyle().shadow();
	}

	/** Eckenradius des aktuellen Stils (für Elemente, die Flächen selbst zeichnen). */
	public final int cornerRadius() {
		return currentStyle().radius();
	}

	/** Fläche im aktuellen Stil (Hintergrund, Ecken, Rand) – z. B. eine Taste der Keystrokes. */
	protected final void panel(GuiGraphics graphics, int x, int y, int w, int h, int color) {
		HudStyle style = currentStyle();
		GuiDraw.rounded(graphics, x, y, w, h, style.radius(), color);
		if (style.border() != 0) {
			// breitere Ränder: mehrere Ringe nach innen
			for (int i = 0; i < Math.max(1, style.borderWidth()) && 2 * i < Math.min(w, h); i++) {
				GuiDraw.roundedOutline(graphics, x + i, y + i, w - 2 * i, h - 2 * i, Math.max(0, style.radius() - i), style.border());
			}
		}
	}

	/** Breite/Höhe des Inhalts in unskalierten GUI-Pixeln (ohne Innenabstand). */
	public abstract int width();

	public abstract int height();

	/** Innenabstand um den Inhalt im aktuellen Stil. */
	private int padding(HudStyle style) {
		return padded() && usesBackground() && !drawsOwnBackground() && style.hasBackground() ? style.padding() : 0;
	}

	/** Breite des ganzen Kastens (Inhalt + Innenabstand) in unskalierten GUI-Pixeln. */
	public final int boxWidth() {
		return width() + 2 * padding(style());
	}

	public final int boxHeight() {
		return height() + 2 * padding(style());
	}

	/** Zeichnet den Inhalt bei (0,0) – Verschiebung, Skalierung und Hintergrund übernimmt {@link #onHud}. */
	protected abstract void render(GuiGraphics graphics, DeltaTracker delta);

	/** Ob das Element gerade etwas anzeigt (Editor zeigt trotzdem einen Rahmen). */
	public boolean hasContent() {
		return true;
	}

	/** Eigene Größe × globale HUD-Größe (Modul „Oberfläche“). */
	public float effectiveScale() {
		return scale.get().floatValue() * GuiScaleModule.hudScale();
	}

	public int screenX(int guiWidth) {
		int w = Math.round(boxWidth() * effectiveScale());
		return Math.max(0, Math.min(guiWidth - w, (int) Math.round(x.get() * guiWidth)));
	}

	public int screenY(int guiHeight) {
		int h = Math.round(boxHeight() * effectiveScale());
		return Math.max(0, Math.min(guiHeight - h, (int) Math.round(y.get() * guiHeight)));
	}

	public void moveTo(int guiX, int guiY, int guiWidth, int guiHeight) {
		x.set((double) guiX / guiWidth);
		y.set((double) guiY / guiHeight);
	}

	/** Position und Größe auf die Standardwerte (HUD-Editor: Taste R). */
	public void resetLayout() {
		x.reset();
		y.reset();
		scale.reset();
	}

	@Override
	public final void onHud(GuiGraphics graphics, DeltaTracker delta) {
		if (!hasContent()) {
			return;
		}
		if (hideInChat.isOn()) {
			net.minecraft.client.Minecraft mc = net.minecraft.client.Minecraft.getInstance();
			if (mc.screen instanceof net.minecraft.client.gui.screens.ChatScreen) {
				return;
			}
		}
		float s = effectiveScale();
		graphics.pose().pushMatrix();
		graphics.pose().translate(screenX(graphics.guiWidth()), screenY(graphics.guiHeight()));
		graphics.pose().scale(s, s);
		drawBox(graphics, delta);
		graphics.pose().popMatrix();
	}

	/** Kasten samt Hintergrund und Inhalt bei (0,0), ohne Verschiebung und Skalierung. */
	private void drawBox(GuiGraphics graphics, DeltaTracker delta) {
		HudStyle style = style();
		frameStyle = style;
		graphics.pose().pushMatrix();
		try {
			int pad = padding(style);
			if (usesBackground() && !drawsOwnBackground() && style.hasBackground()) {
				panel(graphics, 0, 0, width() + 2 * pad, height() + 2 * pad, style.background());
			}
			graphics.pose().translate(pad, pad);
			render(graphics, delta);
		} finally {
			graphics.pose().popMatrix();
			frameStyle = null;
		}
	}

	/** Vorschau nur in einer Welt – vorher haben die meisten Elemente nichts zu zeigen. */
	@Override
	public boolean hasPreview() {
		return Minecraft.getInstance().player != null;
	}

	/**
	 * Live-Vorschau im Einstellungsfenster: das Element vor einem kleinen Himmel mit Wiese (heller und dunkler
	 * Himmel über dunkler Erde), so groß wie eingestellt, notfalls verkleinert.
	 */
	@Override
	public void renderPreview(GuiGraphics g, int x, int y, int width, int height) {
		int ground = y + height * 3 / 4;
		g.fillGradient(x, y, x + width, ground, 0xFF7FA7D6, 0xFFC9DDEF);
		g.fill(x, ground, x + width, ground + 2, 0xFF6DA23F);
		g.fill(x, ground + 2, x + width, y + height, 0xFF8A5A3B);
		Minecraft mc = Minecraft.getInstance();
		if (mc.player == null) {
			return;
		}
		if (!hasContent()) {
			String text = net.minecraft.client.resources.language.I18n.get("salami.settings.preview_empty");
			GuiDraw.centeredText(g, mc.font, text, x + width / 2, y + (height - 8) / 2, 0xFFFFFFFF);
			return;
		}
		int bw = Math.max(1, boxWidth());
		int bh = Math.max(1, boxHeight());
		float scale = Math.min(effectiveScale(), Math.min((width - 16) / (float) bw, (height - 8) / (float) bh));
		if (scale <= 0) {
			return;
		}
		g.pose().pushMatrix();
		g.pose().translate(x + (width - bw * scale) / 2F, y + (height - bh * scale) / 2F);
		g.pose().scale(scale, scale);
		try {
			drawBox(g, mc.getDeltaTracker());
		} catch (RuntimeException e) {
			// Vorschau darf das Menü nie umwerfen
		}
		g.pose().popMatrix();
	}
}
