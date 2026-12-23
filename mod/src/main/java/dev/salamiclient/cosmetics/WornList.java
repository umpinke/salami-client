package dev.salamiclient.cosmetics;

import dev.salamiclient.setting.TextSetting;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.function.BiPredicate;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Pattern;

/**
 * Was der Spieler von einer Art Cosmetics gewählt hat, wenn mehrere Teile zugleich gehen: die ids in zwei
 * versteckten Einstellungen. {@code all} ist die ganze Liste, {@code first} ihr erstes Teil – das Feld, das
 * ältere Versionen kennen. Passt es nicht mehr zur Liste, hat es eine ältere Version geändert: dann gilt es allein.
 */
public final class WornList {
	private static final Pattern ID = Pattern.compile("[a-z0-9_]{1,24}");

	private final TextSetting first;
	private final TextSetting all;
	/** So viele Teile zugleich, wie auf dem Server ({@code MAX_WORN}). */
	private final int max;
	/** Zuletzt gelesener Stand der Einstellungen und was er bedeutet – gefragt wird jedes Bild. */
	private @Nullable String readFirst;
	private @Nullable String readAll;
	private List<String> ids = List.of();

	public WornList(TextSetting first, TextSetting all, int max) {
		this.first = first;
		this.all = all;
		this.max = max;
	}

	/** Gewählte ids, das wichtigste Teil zuerst; auch solche, die der Katalog nicht (mehr) kennt. */
	public List<String> ids() {
		if (!first.get().equals(readFirst) || !all.get().equals(readAll)) {
			readFirst = first.get();
			readAll = all.get();
			// ganz alte Einstellungen: groß geschrieben, keines als NONE
			String one = readFirst.toLowerCase(Locale.ROOT);
			if (one.equals("none") || !ID.matcher(one).matches()) {
				ids = List.of();
			} else {
				List<String> list = split(readAll);
				ids = !list.isEmpty() && list.get(0).equals(one) ? list : List.of(one);
			}
		}
		return ids;
	}

	public void set(List<String> ids) {
		first.set(ids.isEmpty() ? "" : ids.get(0));
		all.set(String.join(",", ids));
	}

	private List<String> split(String raw) {
		Set<String> ids = new LinkedHashSet<>();
		for (String id : raw.split(",")) {
			if (ids.size() < max && ID.matcher(id).matches()) {
				ids.add(id);
			}
		}
		return List.copyOf(ids);
	}

	/**
	 * Die ids, wenn {@code item} dazukommt: was sich nicht mit ihm verträgt, fällt weg, bei zu vielen das älteste.
	 * Teile, die der Katalog nicht kennt, bleiben, solange Platz ist.
	 */
	public <T> List<String> with(String id, T item, Function<String, @Nullable T> catalog, BiPredicate<T, T> clash) {
		List<String> next = new ArrayList<>();
		List<String> unknown = new ArrayList<>();
		for (String other : ids()) {
			T worn = catalog.apply(other);
			if (other.equals(id)) {
				continue;
			}
			if (worn == null) {
				unknown.add(other);
			} else if (!clash.test(worn, item)) {
				next.add(other);
			}
		}
		if (next.size() >= max) {
			next.remove(0);
		}
		next.add(id);
		for (String other : unknown) {
			if (next.size() < max) {
				next.add(other);
			}
		}
		return next;
	}

	/** Legt ein Teil ab, die anderen bleiben. */
	public void remove(String id) {
		set(ids().stream().filter(other -> !other.equals(id)).toList());
	}

	/** Die gewählten Teile aus dem Katalog, für die {@code allowed} gilt – je Platz eines. */
	public <T> List<T> items(Function<String, @Nullable T> catalog, Predicate<T> allowed, BiPredicate<T, T> clash) {
		List<T> items = new ArrayList<>();
		for (String id : ids()) {
			T item = catalog.apply(id);
			if (item != null && allowed.test(item) && items.stream().noneMatch(other -> clash.test(other, item))) {
				items.add(item);
			}
		}
		return items;
	}
}
