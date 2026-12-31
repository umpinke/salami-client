package dev.salamiclient.modules.visual;

import dev.salamiclient.SalamiClient;
import dev.salamiclient.capes.Rewards;
import dev.salamiclient.capes.SharedCapes;
import dev.salamiclient.cosmetics.BuddyCatalog;
import dev.salamiclient.cosmetics.BuddyFollowers;
import dev.salamiclient.cosmetics.Hat;
import dev.salamiclient.gui.CosmeticsScreen;
import dev.salamiclient.module.Category;
import dev.salamiclient.module.Module;
import dev.salamiclient.module.WorldRenderListener;
import dev.salamiclient.render.WorldContext;
import dev.salamiclient.setting.BoolSetting;
import dev.salamiclient.setting.ModeSetting;
import dev.salamiclient.setting.TextSetting;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.player.Player;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Buddys: kleine Begleiter aus Würfeln (Salami-Kumpel, Tannenbaum, Schneemann …). Wie ein Mini Me
 * hängt ein Buddy an deiner Hand, schwebt über der Schulter, steht auf dem Kopf oder läuft dir
 * hinterher. Welche es gibt, steht im Katalog vom Salami-Server ({@link BuddyCatalog}) – ein neuer
 * Buddy braucht kein Update. Andere Salami-Spieler sehen ihn über den Cape-Server
 * ({@link SharedCapes}). Auswahl unter Cosmetics → Buddys.
 */
public final class BuddyModule extends Module implements WorldRenderListener {
	public enum Place { HAND, SHOULDER, HEAD, FOLLOW }

	/** Wer welchen Buddy wo hat. */
	public record Wish(Hat buddy, Place place) {}

	/** Ein gewählter Buddy; vielleicht gibt es ihn (noch) nicht oder er ist noch nicht verdient. */
	public record Choice(String id, Place place) {
		public Choice {
			id = id.toLowerCase(Locale.ROOT);
		}

		/** {@code drone_buddy:follow} – oder {@code null}, wenn der Text das nicht ist. */
		static @Nullable Choice parse(String raw) {
			int colon = raw.indexOf(':');
			Place place = colon < 0 ? null : placeOf(raw.substring(colon + 1));
			return place == null || !ID.matcher(raw.substring(0, colon)).matches() ? null : new Choice(raw.substring(0, colon), place);
		}

		/** Name des Platzes in Dateien und auf dem Server ({@code follow}). */
		public String placeName() {
			return place.name().toLowerCase(Locale.ROOT);
		}

		@Override
		public String toString() {
			return id + ":" + placeName();
		}
	}

	/** Platz zu seinem Namen in Dateien und auf dem Server ({@code follow}) oder {@code null}. */
	public static @Nullable Place placeOf(String name) {
		for (Place place : Place.values()) {
			if (place.name().toLowerCase(Locale.ROOT).equals(name)) {
				return place;
			}
		}
		return null;
	}

	/** So viele zugleich, wie auf dem Server ({@code MAX_WORN}). */
	public static final int MAX = 3;
	/** Plätze für den nächsten Buddy, der beste zuerst (wie im Launcher). */
	private static final List<Place> PLACE_ORDER = List.of(Place.SHOULDER, Place.FOLLOW, Place.HAND, Place.HEAD);
	private static final Pattern ID = Pattern.compile("[a-z0-9_]{1,24}");

	private static BuddyModule instance;

	/** Name des ersten gewählten Buddys ({@code tree_buddy}) oder leer. Gewählt wird im Cosmetics-Menü. */
	private final TextSetting buddy = add(new TextSetting("buddy", "", 24));
	/** Platz des ersten Buddys. */
	private final ModeSetting<Place> place = add(new ModeSetting<>("place", Place.SHOULDER));
	/** Alle gewählten Buddys mit ihrem Platz ({@code drone_buddy:follow,tree_buddy:hand}), je Platz einer. */
	private final TextSetting buddies = add(new TextSetting("buddies", "", 120));
	private final BoolSetting others = add(new BoolSetting("others", true));
	/** Buddys anderer, die der Katalog (noch) nicht kennt: dafür wurde er schon neu angefragt. */
	private final Set<String> askedFor = new HashSet<>();

	public BuddyModule() {
		super("buddy", Category.VISUAL, true);
		instance = this;
		buddy.hide();
		buddies.hide();
	}

	public static @Nullable BuddyModule instance() {
		return instance;
	}

	@Override
	public boolean hasScreen() {
		return true;
	}

	/** Cosmetics-Menü, Reiter Buddys. */
	@Override
	public void openScreen() {
		mc().setScreen(new CosmeticsScreen(mc().screen, CosmeticsScreen.Tab.BUDDIES));
	}

	/** Der erste gewählte Buddy oder {@code null} (keiner, oder es gibt ihn nicht mehr). */
	public @Nullable Hat selected() {
		return BuddyCatalog.get(buddy.get());
	}

	/** Name des ersten gewählten Buddys oder leer. */
	public String selectedId() {
		return buddy.get().toLowerCase(Locale.ROOT);
	}

	/**
	 * Alle gewählten Buddys, je Platz einer. {@link #buddy} und {@link #place} gelten für den ersten: der Platz
	 * lässt sich auch im Mods-Menü ändern. Nennen sie einen anderen Buddy als die Liste, hat ihn eine ältere
	 * Version gewählt – dann gilt nur er.
	 */
	public List<Choice> choices() {
		if (!ID.matcher(selectedId()).matches()) {
			return List.of();
		}
		List<Choice> choices = new ArrayList<>();
		Choice first = new Choice(selectedId(), place.get());
		choices.add(first);
		if (buddies.get().startsWith(first.id() + ":")) {
			for (String raw : buddies.get().split(",")) {
				Choice choice = Choice.parse(raw);
				if (choice != null && choices.size() < MAX
					&& choices.stream().noneMatch(other -> other.id().equals(choice.id()) || other.place() == choice.place())) {
					choices.add(choice);
				}
			}
		}
		return choices;
	}

	/** Genau diese Buddys wählen; leer packt alle weg, der Platz bleibt dabei stehen. */
	public void select(List<Choice> choices) {
		buddy.set(choices.isEmpty() ? "" : choices.get(0).id());
		if (!choices.isEmpty()) {
			place.set(choices.get(0).place());
		}
		buddies.set(String.join(",", choices.stream().map(Choice::toString).toList()));
	}

	/** Nur diesen Buddy mitnehmen, am eingestellten Platz; {@code null} oder leer packt alle weg. */
	public void choose(@Nullable String id) {
		select(id == null || id.isEmpty() ? List.of() : List.of(new Choice(id, place.get())));
	}

	/** Buddy dazu mitnehmen (oder umsetzen); wer schon an dem Platz ist, geht, beim vierten der, der am längsten dabei ist. */
	public void putOn(String id, Place where) {
		List<Choice> next = new ArrayList<>(choices());
		next.removeIf(other -> other.id().equals(id) || other.place() == where);
		if (next.size() >= MAX) {
			next.remove(0);
		}
		next.add(new Choice(id, where));
		select(next);
	}

	/** Diesen Buddy umsetzen; wer dort war, bekommt den alten Platz. Auch wer gerade nicht zu sehen ist, bleibt gewählt. */
	public void move(String id, Place where) {
		List<Choice> all = choices();
		Place old = all.stream().filter(choice -> choice.id().equals(id)).map(Choice::place).findFirst().orElse(null);
		if (old != null) {
			select(all.stream().map(choice -> choice.id().equals(id) ? new Choice(id, where)
				: choice.place() == where ? new Choice(choice.id(), old) : choice).toList());
		}
	}

	/** Diesen Buddy wegpacken, die anderen bleiben. */
	public void takeOff(String id) {
		select(choices().stream().filter(other -> !other.id().equals(id)).toList());
	}

	/** Wo der nächste Buddy hinkommt: der erste an den eingestellten Platz, dann ein freier; sind schon alle dabei, der des ersten. */
	public Place nextPlace() {
		List<Choice> choices = choices();
		if (choices.isEmpty()) {
			return place.get();
		}
		if (choices.size() >= MAX) {
			return choices.get(0).place();
		}
		return PLACE_ORDER.stream().filter(free -> choices.stream().noneMatch(taken -> taken.place() == free)).findFirst().orElseThrow();
	}

	public Place place() {
		return place.get();
	}

	public void setPlace(Place value) {
		place.set(value);
	}

	/**
	 * Wer einen Buddy noch als Schulter-Hut trägt (so war es vor den Buddys): der Hut wird zum Buddy
	 * über der Schulter. Liefert, ob dieser Hut jetzt ein Buddy ist.
	 */
	public static boolean adoptHat(String hatId) {
		BuddyModule module = instance;
		if (module == null || !BuddyCatalog.isBuddy(hatId)) {
			return false;
		}
		if (module.selected() == null) {
			module.choose(hatId);
			module.setPlace(Place.SHOULDER);
			if (!module.isEnabled()) {
				SalamiClient.get().modules().setEnabled(module, true);
			}
		}
		SalamiClient.get().config().markDirty();
		return true;
	}

	/** Der erste eigene Buddy oder {@code null} (keiner, oder noch nicht verdient). */
	public static @Nullable Wish own() {
		List<Wish> own = ownAll();
		return own.isEmpty() ? null : own.get(0);
	}

	/** Alle Buddys, die der eigene Spieler wirklich dabeihat: nur, was er (schon) verdient hat – siehe {@link HatsModule#wornAll}. */
	public static List<Wish> ownAll() {
		BuddyModule module = instance;
		if (module == null || !module.isEnabled()) {
			return List.of();
		}
		List<Wish> own = new ArrayList<>();
		for (Choice choice : module.choices()) {
			Hat buddy = BuddyCatalog.get(choice.id());
			if (buddy != null && Rewards.has(buddy.reward())) {
				own.add(new Wish(buddy, choice.place()));
			}
		}
		return own;
	}

	/** Der erste Buddy eines Spielers oder {@code null}, siehe {@link #allOf}. */
	public static @Nullable Wish of(Player player) {
		List<Wish> all = allOf(player);
		return all.isEmpty() ? null : all.get(0);
	}

	/** Buddys eines Spielers: deine nach deiner Auswahl, andere laut Cape-Server. Nur im Render-/Client-Thread. */
	public static List<Wish> allOf(Player player) {
		BuddyModule module = instance;
		if (module == null || !module.isEnabled()) {
			return List.of();
		}
		if (player == Minecraft.getInstance().player) {
			return ownAll();
		}
		if (!module.others.isOn()) {
			return List.of();
		}
		List<Wish> theirs = new ArrayList<>();
		for (SharedCapes.SharedBuddy shared : SharedCapes.buddiesOf(player.getUUID())) {
			Hat buddy = BuddyCatalog.get(shared.id());
			Place place = placeOf(shared.place());
			if (buddy != null && place != null) {
				theirs.add(new Wish(buddy, place));
			} else if (buddy == null && module.askedFor.add(shared.id())) {
				// jemand hat einen Buddy, den es hier noch nicht gibt: Katalog neu holen
				BuddyCatalog.refreshSoon();
			}
		}
		return theirs;
	}

	@Override
	public void onTick() {
		BuddyFollowers.tick(mc());
	}

	@Override
	protected void onDisable() {
		BuddyFollowers.clear();
	}

	@Override
	public void renderWorld(WorldContext context) {
		BuddyFollowers.render(context);
	}
	@Override
	public boolean solid() {
		return true;
	}

}
